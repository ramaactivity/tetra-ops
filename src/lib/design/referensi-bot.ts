import "server-only";

import { z } from "zod";
import { isoDateWIB, todayWIB } from "@/lib/dates";
import { phoneTail } from "@/lib/leads/contacts";
import { DESIGN_FILE_MIME, STAGE_LABEL, type Stage } from "@/lib/portal/design";
import { notifyDesigner } from "@/lib/portal/design-server";
import { r2Put } from "@/lib/storage/r2";
import { createAdminClient } from "@/lib/supabase/admin";
import { pastikanPermintaanDesain } from "./frame-design-server";

/**
 * Referensi desain dari bot WA (DR-090, kontrak Hermes t_6c485d90).
 * Idempoten per wa_msg_id (satu gambar = satu POST). Acara diketahui →
 * langsung design_files; tahap booking (event_id null) → tertahan di kartu
 * Booking Masuk nomor itu, dipindah saat kartu jadi event. Tidak pernah
 * membuat acara, tidak membuka ulang desain yang sudah ACC.
 */
export const ReferensiBotSchema = z.object({
	phone: z.string().trim().min(8).max(40),
	event_id: z.uuid().nullish(),
	/** Base64 tanpa prefix data:. Bot mengecilkan gambar > 3 MB. */
	gambar: z.string().min(1).max(5_800_000),
	gambar_mime: z.string().trim().max(60),
	caption: z.string().max(2000).nullish(),
	/** Diawali jenisnya: "inspirasi: …" | "logo: …" | "desain_final: …". */
	isi: z.string().max(1000).nullish(),
	waktu_pesan: z.iso.datetime({ offset: true }).nullish(),
	wa_msg_id: z.string().trim().min(3).max(200),
});
export type ReferensiBot = z.output<typeof ReferensiBotSchema>;
export type HasilReferensi = {
	ok: true;
	tersimpan: boolean;
	id: string | null;
	alasan?: string;
};

const JENIS_LABEL: Record<string, string> = {
	inspirasi: "Inspirasi",
	logo: "Logo",
	desain_final: "Desain final klien",
};
const jenisDari = (isi: string | null | undefined) =>
	/^(inspirasi|logo|desain_final)\s*:/i.exec(isi ?? "")?.[1].toLowerCase() ??
	"inspirasi";

const tolak = (alasan: string): HasilReferensi => ({
	ok: true,
	tersimpan: false,
	id: null,
	alasan,
});

/** Baris tertahan → design_files acara itu (kalau belum). */
async function tempelKeAcara(
	row: {
		id: string;
		path: string;
		isi: string | null;
		caption: string | null;
		waktu_pesan: string | null;
	},
	eventId: string,
): Promise<void> {
	const admin = createAdminClient();
	const req = await pastikanPermintaanDesain(eventId);
	if ("error" in req) throw new Error(req.error);
	const jenis = jenisDari(row.isi);
	const { data: f, error } = await admin
		.from("design_files")
		.insert({
			request_id: req.id,
			kind: jenis === "logo" ? "logo" : "referensi",
			path: row.path,
			file_name: `${JENIS_LABEL[jenis]} dari WA${row.waktu_pesan ? ` ${isoDateWIB(new Date(row.waktu_pesan))}` : ""}`,
			keterangan: (row.isi || row.caption || "").slice(0, 1000) || null,
		})
		.select("id")
		.single();
	if (error) throw new Error(`design_files: ${error.message}`);
	await admin
		.from("design_referensi_bot")
		.update({ event_id: eventId, design_file_id: f.id })
		.eq("id", row.id);
	// Desainer sudah jalan → kabari; desain yang sudah ACC tidak dibuka ulang.
	if (req.stage !== "brief")
		await notifyDesigner(
			eventId,
			"Referensi baru dari klien",
			`${JENIS_LABEL[jenis]} masuk saat desain "${STAGE_LABEL[req.stage as Stage] ?? req.stage}" — cek di Antrean Desain.`,
		);
}

export async function terimaReferensiBot(
	b: ReferensiBot,
): Promise<HasilReferensi> {
	const admin = createAdminClient();
	type Baris = {
		id: string;
		path: string;
		isi: string | null;
		caption: string | null;
		waktu_pesan: string | null;
		event_id: string | null;
		design_file_id: string | null;
	};
	const sudah = async () =>
		(
			await admin
				.from("design_referensi_bot")
				.select("id, path, isi, caption, waktu_pesan, event_id, design_file_id")
				.eq("wa_msg_id", b.wa_msg_id)
				.maybeSingle()
		).data as Baris | null;
	const ada = await sudah();
	if (ada) {
		// Kiriman ulang setelah gagal menempel ke acara → coba tempel lagi.
		if (ada.event_id && !ada.design_file_id)
			await tempelKeAcara(ada, ada.event_id);
		return { ok: true, tersimpan: true, id: ada.id };
	}

	const ext = b.gambar_mime.startsWith("image/")
		? DESIGN_FILE_MIME[b.gambar_mime]
		: undefined;
	if (!ext) return tolak(`format ${b.gambar_mime} tidak didukung`);
	const bytes = Buffer.from(b.gambar, "base64");
	if (!bytes.byteLength) return tolak("gambar kosong");

	// Tujuan: acara yang disebut bot, atau kartu Booking Masuk nomor itu.
	const today = todayWIB();
	let eventId: string | null = null;
	let inboxId: string | null = null;
	if (b.event_id) {
		const { data: ev } = await admin
			.from("events")
			.select("id, event_date, status, deleted_at")
			.eq("id", b.event_id)
			.maybeSingle();
		if (
			!ev ||
			ev.deleted_at ||
			ev.status === "cancelled" ||
			(ev.event_date as string) < today
		)
			return tolak("event_id tidak dikenal");
		eventId = ev.id as string;
	} else {
		const tail = phoneTail(b.phone);
		if (!tail) return tolak("nomor tidak valid");
		const { data: kartu } = await admin
			.from("booking_inbox")
			.select(
				"id, status, event_id, event:events(event_date, status, deleted_at)",
			)
			.like("client_wa", `%${tail}`)
			.in("status", ["baru", "diproses", "jadi_event"])
			.order("updated_at", { ascending: false })
			.limit(1)
			.maybeSingle();
		if (!kartu) return tolak("Booking Masuk nomor ini tidak ditemukan");
		const ev = kartu.event as unknown as {
			event_date: string;
			status: string;
			deleted_at: string | null;
		} | null;
		if (kartu.status === "jadi_event") {
			if (
				!ev ||
				ev.deleted_at ||
				ev.status === "cancelled" ||
				ev.event_date < today
			)
				return tolak("acara nomor ini sudah lewat / dibatalkan");
			eventId = kartu.event_id as string;
		} else inboxId = kartu.id as string;
	}

	const path = eventId
		? `referensi-bot/event/${eventId}/${crypto.randomUUID()}.${ext}`
		: `referensi-bot/inbox/${inboxId}/${crypto.randomUUID()}.${ext}`;
	await r2Put(path, new Uint8Array(bytes), b.gambar_mime);
	const { data: row, error } = await admin
		.from("design_referensi_bot")
		.insert({
			wa_msg_id: b.wa_msg_id,
			phone: b.phone,
			event_id: eventId,
			booking_inbox_id: inboxId,
			path,
			mime: b.gambar_mime,
			caption: b.caption ?? null,
			isi: b.isi ?? null,
			waktu_pesan: b.waktu_pesan ?? null,
		})
		.select("id, path, isi, caption, waktu_pesan")
		.single();
	if (error) {
		// Dua POST balapan dengan wa_msg_id sama → yang kalah ikut sukses.
		const menang = error.code === "23505" ? await sudah() : null;
		if (menang) return { ok: true, tersimpan: true, id: menang.id };
		throw new Error(`design_referensi_bot: ${error.message}`);
	}
	if (eventId) await tempelKeAcara(row, eventId);
	return { ok: true, tersimpan: true, id: row.id as string };
}

/**
 * Kartu Booking Masuk jadi event (Buat booking / Gabungkan) → referensi yang
 * tertahan ikut ke Antrean Desain. Gagal hanya dicatat; baris tetap tertahan
 * dan bisa dipindah ulang.
 */
export async function pindahkanReferensiInbox(
	inboxId: string,
	eventId: string,
): Promise<void> {
	const { data, error } = await createAdminClient()
		.from("design_referensi_bot")
		.select("id, path, isi, caption, waktu_pesan")
		.eq("booking_inbox_id", inboxId)
		.is("design_file_id", null)
		.order("created_at");
	if (error) {
		console.error("[referensi-bot] pindah:", error.message);
		return;
	}
	for (const row of data ?? [])
		await tempelKeAcara(row, eventId).catch((e) =>
			console.error("[referensi-bot] pindah:", e),
		);
}

/** Referensi yang masih tertahan di kartu Booking Masuk (untuk ditampilkan). */
export async function referensiTertahan(
	inboxId: string,
): Promise<{ id: string; path: string; isi: string | null }[]> {
	const { data } = await createAdminClient()
		.from("design_referensi_bot")
		.select("id, path, isi")
		.eq("booking_inbox_id", inboxId)
		.is("design_file_id", null)
		.order("created_at");
	return (data ?? []) as { id: string; path: string; isi: string | null }[];
}
