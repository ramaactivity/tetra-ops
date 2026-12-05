import "server-only";

import { ensureDesignRequests } from "@/lib/portal/design-server";
import {
	EVENT_BOOKING_SELECT,
	type EventForBooking,
	ensureEventBooking,
} from "@/lib/portal/event-booking";
import { createAdminClient } from "@/lib/supabase/admin";
import {
	FRAME_BOT_KEYS,
	type FrameBotData,
	type FrameDesign,
	type FrameDesignDefaults,
	frameDesignFromBot,
	frameDesignKosong,
	gabungBrief,
	gabungDesainChat,
	type TemplateOption,
} from "./frame-form";

/**
 * Desain frame event (DR-088) = design_requests spot 1 — sistem yang sama
 * dengan portal klien & Antrean Desain. Event tanpa portal mendapat booking
 * portal (ensureEventBooking, pola event vendor) supaya jalur file/ACC tetap.
 */

/** Template aktif untuk pilihan form: berkode dulu (urut kode), lalu nama. */
export async function loadTemplateOptions(): Promise<TemplateOption[]> {
	const { data, error } = await createAdminClient()
		.from("design_templates")
		.select("id, kode, name, frame_size")
		.eq("is_active", true)
		.eq("booth_archived", false)
		.order("kode", { ascending: true, nullsFirst: false })
		.order("name");
	if (error) throw new Error(`design_templates: ${error.message}`);
	return (data ?? []) as TemplateOption[];
}

export async function loadFrameDesign(
	eventId: string,
): Promise<FrameDesignDefaults | null> {
	const { data, error } = await createAdminClient()
		.from("design_requests")
		.select("mode, template_id, brief, stage")
		.eq("event_id", eventId)
		.eq("spot_no", 1)
		.maybeSingle();
	if (error) throw new Error(`design_requests: ${error.message}`);
	if (!data) return null;
	return {
		mode: (data.mode as FrameDesign["mode"]) ?? null,
		template_id: (data.template_id as string | null) ?? null,
		brief: (data.brief ?? {}) as FrameDesign["brief"],
		locked: data.stage !== "brief",
	};
}

/**
 * Permintaan desain spot 1 sebuah event; dibuat (beserta booking portal, pola
 * event vendor) kalau belum ada.
 */
export async function pastikanPermintaanDesain(
	eventId: string,
): Promise<
	{ id: string; booking_id: string; stage: string } | { error: string }
> {
	const admin = createAdminClient();
	const cari = () =>
		admin
			.from("design_requests")
			.select("id, booking_id, stage")
			.eq("event_id", eventId)
			.eq("spot_no", 1)
			.maybeSingle();
	const { data: ada } = await cari();
	if (ada) return ada as { id: string; booking_id: string; stage: string };
	const { data: ev } = await admin
		.from("events")
		.select(EVENT_BOOKING_SELECT)
		.eq("id", eventId)
		.maybeSingle();
	if (!ev) return { error: "Event tidak ditemukan." };
	const b = await ensureEventBooking(ev as unknown as EventForBooking, null);
	if (!b) return { error: "Gagal menyiapkan dashboard desain." };
	await ensureDesignRequests(b.id, eventId);
	const { data: baru } = await cari();
	return baru
		? (baru as { id: string; booking_id: string; stage: string })
		: { error: "Gagal membuat permintaan desain." };
}

/**
 * Simpan desain dari form. Desainer sudah mulai (stage ≠ brief) → tidak
 * ditimpa, pemanggil memberi tahu owner. Gagal tidak membatalkan booking.
 */
export async function simpanDesainFrame(
	eventId: string,
	d: FrameDesign,
): Promise<{ ok: true; note?: string } | { ok: false; error: string }> {
	const admin = createAdminClient();
	const { data: req } = await admin
		.from("design_requests")
		.select("id, stage, brief")
		.eq("event_id", eventId)
		.eq("spot_no", 1)
		.maybeSingle();
	// Belum ada permintaan & form kosong → jangan buat booking portal kosong.
	if (!req && frameDesignKosong(d)) return { ok: true };
	if (req && req.stage !== "brief")
		return {
			ok: true,
			note: "Desain frame tidak diubah — desainer sudah mulai. Ubah lewat Antrean Desain.",
		};
	if (d.template_id) {
		const { data: t } = await admin
			.from("design_templates")
			.select("id")
			.eq("id", d.template_id)
			.maybeSingle();
		if (!t) return { ok: false, error: "Template frame tidak ditemukan." };
	}
	let id = req?.id as string | undefined;
	if (!id) {
		const baru = await pastikanPermintaanDesain(eventId);
		if ("error" in baru) return { ok: false, error: baru.error };
		id = baru.id;
	}
	const { error } = await admin
		.from("design_requests")
		.update({
			mode: d.mode,
			template_id: d.template_id,
			brief: gabungBrief(
				(req?.brief as Record<string, unknown> | null) ?? null,
				d.brief,
			),
		})
		.eq("id", id)
		.eq("stage", "brief");
	return error ? { ok: false, error: error.message } : { ok: true };
}

/**
 * Info frame dari chat ke event yang sudah ada (bot-updates, DR-088). Isian
 * kosong diisi, yang berbeda dicatat untuk desainer (tidak ditimpa).
 * `ditangani` = kunci frame yang sudah masuk desain → tidak jadi catatan crew.
 * Desainer sudah mulai / event tanpa cetak / gagal → kosong (jatuh ke catatan
 * crew seperti sebelumnya, tidak ada yang hilang).
 */
export async function isiDesainDariChat(
	eventId: string,
	kiriman: FrameBotData,
	frameSize: string | null,
	tanggal: string,
): Promise<{ ditangani: string[]; peringatan: string | null }> {
	const kosong = { ditangani: [], peringatan: null };
	const keys = FRAME_BOT_KEYS.filter((k) => kiriman[k]?.trim());
	if (!keys.length || frameSize === "none") return kosong;
	const { design, peringatan } = frameDesignFromBot(
		kiriman,
		await loadTemplateOptions(),
	);
	if (!design) return kosong;
	const cur = await loadFrameDesign(eventId);
	if (cur?.locked) return kosong;
	const next = cur ? gabungDesainChat(cur, design, tanggal) : design;
	if (cur && !("berubah" in next && next.berubah))
		return { ditangani: keys, peringatan };
	// Brief hasil gabung sudah lengkap → jangan sampai kunci lama terhapus.
	const res = await simpanDesainFrame(eventId, {
		mode: next.mode,
		template_id: next.template_id,
		brief: next.brief,
	});
	if (!res.ok) {
		console.error("[desain-frame] dari chat:", res.error);
		return kosong;
	}
	return { ditangani: keys, peringatan };
}
