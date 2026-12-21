import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { after } from "next/server";
import { resolveOwnerActorId } from "@/lib/auth/owner-actor";
import { inboxForDocs, loadClientDocs } from "@/lib/booking-inbox/client-docs";
import { pickPrimaryDoc } from "@/lib/booking-inbox/klien-data";
import { todayWIB } from "@/lib/dates";
import {
	defaultClientMessage,
	ownerGroupChatId,
} from "@/lib/documents/approval";
import { sendDocumentCore } from "@/lib/documents/send";
import { computeTotals } from "@/lib/documents/totals";
import type { DocItem, DocumentRow } from "@/lib/documents/types";
import { cocokNomor } from "@/lib/events/penerima";
import {
	checkPayment,
	issuePaymentDocs,
	logPaymentCore,
	offerPaymentDocsToOwner,
	type PaymentType,
} from "@/lib/finance/payment-core";
import {
	type HasilTempel,
	tempelDraftKeWeb,
} from "@/lib/portal/tempel-web-server";
import { phoneTail } from "@/lib/portal/vendor-signup-core";
import { r2Put } from "@/lib/storage/r2";
import { createAdminClient } from "@/lib/supabase/admin";
import {
	isTelegramConfigured,
	sendTelegramMessage,
} from "@/lib/telegram/client";
import { tgEscape } from "@/lib/telegram/format";
import {
	autoConfirmGates,
	type BankLite,
	BotDraftSchema,
	type DraftRow,
	JENIS_BAYAR_LABEL,
	jenisBayar,
	planDraftUpsert,
} from "./core";

/**
 * Draft bukti DP (DR-055) — I/O: cari tagihan klien, hitung sisa, simpan
 * bukti privat di Drive, upsert draft. Posting ke buku terjadi terpisah
 * (saat event ada), bukan di sini.
 */

export type DraftTarget = {
	booking_inbox_id: string | null;
	document_id: string | null;
	event_id: string | null;
};

const EVENT_PHONE_SELECT =
	"id, project_id, client_name, event_date, client_wa, klien_wa, pic_wa, channel, vendor_contact, extra_pics, booker_contact:contacts!events_booker_contact_id_fkey(name, phone), pic_contact:contacts!events_pic_contact_id_fkey(phone)";

export type EventByPhone = {
	id: string;
	project_id: string;
	client_name: string;
	event_date: string;
	booker: string | null;
};

/**
 * Acara mendatang yang nomornya cocok — aturan yang sama dengan
 * /api/bot/klien (cocokNomor: vendor → client_wa → PIC → pemesan → PIC
 * cadangan). Kasus Shella 25 Nov: invoice masih memuat nomor pemesan, padahal
 * nomor klien di event sudah dibetulkan.
 */
export async function upcomingEventsByPhone(
	admin: SupabaseClient,
	phone: string | null,
): Promise<EventByPhone[]> {
	const tail = phoneTail(phone);
	return (await upcomingEventsForPhones(admin, [phone])).get(tail) ?? [];
}

/** Banyak nomor sekaligus (daftar Booking Masuk) — kunci = 9 digit terakhir. */
export async function upcomingEventsForPhones(
	admin: SupabaseClient,
	phones: Array<string | null>,
): Promise<Map<string, EventByPhone[]>> {
	const tails = [
		...new Set(phones.map((p) => phoneTail(p)).filter((t) => t.length === 9)),
	];
	const out = new Map<string, EventByPhone[]>();
	if (!tails.length) return out;
	// ponytail: semua acara mendatang dimuat lalu disaring (puluhan baris) —
	// sama dengan /api/bot/klien; pindah ke RPC berindeks kalau sudah ribuan.
	const { data, error } = await admin
		.from("events")
		.select(EVENT_PHONE_SELECT)
		.is("deleted_at", null)
		.eq("is_demo", false)
		.neq("status", "cancelled")
		.gte("event_date", todayWIB())
		.order("event_date");
	if (error) throw new Error(`events: ${error.message}`);
	for (const e of data ?? []) {
		const b = (
			Array.isArray(e.booker_contact) ? e.booker_contact[0] : e.booker_contact
		) as { name?: string | null } | null;
		const row: EventByPhone = {
			id: e.id as string,
			project_id: e.project_id as string,
			client_name: e.client_name as string,
			event_date: e.event_date as string,
			booker: b?.name ?? null,
		};
		for (const t of tails)
			if (cocokNomor(e as Parameters<typeof cocokNomor>[0], t))
				out.set(t, [...(out.get(t) ?? []), row]);
	}
	return out;
}

/**
 * Target untuk event tertentu (event_id dari bot atau pilihan owner): event +
 * invoice aktifnya + Booking Masuk yang sudah jadi event itu. null = event
 * tidak ada / dihapus / dibatalkan.
 */
export async function targetForEvent(
	admin: SupabaseClient,
	eventId: string,
): Promise<DraftTarget | null> {
	const [{ data: ev }, { data: inv }, { data: ib }] = await Promise.all([
		admin
			.from("events")
			.select("id, status, deleted_at")
			.eq("id", eventId)
			.maybeSingle(),
		admin
			.from("documents")
			.select("id")
			.eq("event_id", eventId)
			.eq("doc_type", "invoice")
			.neq("status", "void")
			.order("created_at", { ascending: false })
			.limit(1)
			.maybeSingle(),
		admin
			.from("booking_inbox")
			.select("id")
			.eq("event_id", eventId)
			.limit(1)
			.maybeSingle(),
	]);
	// Event selesai/di-settle tetap boleh menerima pelunasan (checkPayment).
	if (!ev || ev.deleted_at || ev.status === "cancelled") return null;
	return {
		booking_inbox_id: (ib?.id as string | undefined) ?? null,
		document_id: (inv?.id as string | undefined) ?? null,
		event_id: eventId,
	};
}

/** Tagihan klien: invoice/quotation acuan + Booking Masuk + event-nya. */
export async function resolveDraftTarget(
	admin: SupabaseClient,
	q: {
		client_wa: string | null;
		wa_jid: string | null;
		invoice_no: string | null;
		event_id?: string | null;
	},
): Promise<DraftTarget> {
	if (q.event_id) {
		const t = await targetForEvent(admin, q.event_id);
		if (t) return t;
	}
	const allDocs = await loadClientDocs(admin, {
		jid: q.wa_jid,
		wa: q.client_wa,
	});
	const allInbox = await inboxForDocs(admin, allDocs, q.client_wa);
	// Acara yang sudah lunas bukan tujuan bukti baru — tanpa ini nomor pemesan
	// acara lama ikut menyedot bukti acara lain (Dea/Primera 10 Des: bukti Riky
	// & Ita tertaut ke Hidayat & Uci, Agustus, lunas). Kosong → owner memilih.
	const evIds = [
		...new Set(
			[...allDocs, ...allInbox]
				.map((x) => x.event_id)
				.filter((id): id is string => Boolean(id)),
		),
	];
	const { data: paid, error: paidErr } = evIds.length
		? await admin
				.from("events")
				.select("id")
				.in("id", evIds)
				.eq("payment_status", "paid")
		: { data: [], error: null };
	if (paidErr) throw new Error(`events: ${paidErr.message}`);
	const lunas = new Set((paid ?? []).map((e) => e.id as string));
	const open = <T extends { event_id?: string | null }>(x: T) =>
		!x.event_id || !lunas.has(x.event_id);
	const docs = allDocs.filter(open);
	let doc = q.invoice_no
		? (docs.find((d) => d.doc_number === q.invoice_no) ?? null)
		: null;
	if (!doc && q.invoice_no) {
		const { data } = await admin
			.from("documents")
			.select("id, event_id")
			.eq("doc_number", q.invoice_no)
			.neq("status", "void")
			.maybeSingle();
		if (data)
			return {
				booking_inbox_id: null,
				document_id: data.id as string,
				event_id: (data.event_id as string | null) ?? null,
			};
	}
	doc = doc ?? pickPrimaryDoc(docs);
	const inbox = allInbox.filter(open)[0] ?? null;
	// Tidak ada dokumen yang cocok → cari acara mendatang lewat nomor. Satu =
	// target; lebih dari satu = owner memilih. Ada Booking Masuk baru tanpa
	// event = bisa jadi booking kedua → juga owner yang memilih (kartu
	// "Klien sudah punya event" di Booking Masuk), jangan ditebak.
	if (!doc && !inbox) {
		const evs = await upcomingEventsByPhone(admin, q.client_wa).catch((e) => {
			console.error("[payment-drafts] cari event lewat nomor:", e);
			return [];
		});
		if (evs.length === 1) {
			const t = await targetForEvent(admin, evs[0].id);
			if (t) return t;
		}
	}
	return {
		booking_inbox_id: inbox?.id ?? null,
		document_id: doc?.id ?? null,
		event_id: doc?.event_id ?? inbox?.event_id ?? null,
	};
}

/**
 * Tagihan yang masih boleh dibayar: event (aturan checkPayment) atau total
 * invoice/quotation lepas, dikurangi draft lain yang sudah disetujui tapi
 * belum masuk buku. `terbayar` = sudah masuk buku + draft disetujui itu
 * (dasar jenis DP/Cicilan/Pelunasan). null = tagihan tidak ditemukan.
 */
export async function tagihanDraft(
	admin: SupabaseClient,
	t: DraftTarget,
	excludeDraftId?: string,
): Promise<{ sisa: number; terbayar: number } | null> {
	let base: number | null = null;
	let masukBuku = 0;
	if (t.event_id) {
		const g = await checkPayment(admin, {
			eventId: t.event_id,
			amount: 0,
			paymentDate: todayWIB(),
		});
		if (g.ok) {
			base = g.sisaSebelum;
			masukBuku = g.billable - g.sisaSebelum;
		}
	} else if (t.document_id) {
		const { data: d } = await admin
			.from("documents")
			.select("items, discount, gross_up_enabled, gross_up_rate, status")
			.eq("id", t.document_id)
			.maybeSingle();
		if (d && d.status !== "void")
			base = computeTotals(
				(d.items ?? []) as DocItem[],
				Number(d.discount) || 0,
				{
					enabled: Boolean(d.gross_up_enabled),
					ratePct: Number(d.gross_up_rate) || 0,
				},
			).total;
	}
	if (base == null) return null;
	const col = t.event_id ? "event_id" : "document_id";
	const id = t.event_id ?? t.document_id;
	const { data: pending } = await admin
		.from("payment_drafts")
		.select("id, nominal")
		.eq(col, id)
		.eq("status", "disetujui");
	const held = (pending ?? [])
		.filter((p) => p.id !== excludeDraftId)
		.reduce((s, p) => s + (Number(p.nominal) || 0), 0);
	return { sisa: Math.max(0, base - held), terbayar: masukBuku + held };
}

/** Sisa tagihan saja (lihat tagihanDraft). */
export async function sisaTagihan(
	admin: SupabaseClient,
	t: DraftTarget,
	excludeDraftId?: string,
): Promise<number | null> {
	return (await tagihanDraft(admin, t, excludeDraftId))?.sisa ?? null;
}

/**
 * Bukti/pembayaran lain bernominal sama untuk klien/tagihan ini dalam 24 jam
 * (screenshot yang sama dikirim dua kali). Dipakai gerbang konfirmasi otomatis
 * dan peringatan Konfirmasi. Gagal membaca = dianggap dobel (aman: menunggu).
 */
export async function hasDuplicate(
	admin: SupabaseClient,
	q: {
		draftId?: string | null;
		nominal: number | null;
		target: DraftTarget;
		client_wa: string | null;
	},
): Promise<boolean> {
	if (!q.nominal) return false;
	const since = new Date(Date.now() - 24 * 3600_000).toISOString();
	const ors: string[] = [];
	if (q.target.document_id) ors.push(`document_id.eq.${q.target.document_id}`);
	if (q.target.booking_inbox_id)
		ors.push(`booking_inbox_id.eq.${q.target.booking_inbox_id}`);
	if (q.target.event_id) ors.push(`event_id.eq.${q.target.event_id}`);
	const tail = phoneTail(q.client_wa);
	if (tail.length === 9) ors.push(`client_wa.like.*${tail}`);
	try {
		if (ors.length) {
			let dq = admin
				.from("payment_drafts")
				.select("id")
				.eq("nominal", q.nominal)
				.in("status", ["disetujui", "tercatat"])
				.gte("created_at", since)
				.or(ors.join(","));
			if (q.draftId) dq = dq.neq("id", q.draftId);
			const { data, error } = await dq.limit(1);
			if (error) throw new Error(error.message);
			if (data?.length) return true;
		}
		if (q.target.event_id) {
			const { data, error } = await admin
				.from("payments")
				.select("id")
				.eq("event_id", q.target.event_id)
				.eq("amount", q.nominal)
				.eq("is_reversed", false)
				.gte("created_at", since)
				.limit(1);
			if (error) throw new Error(error.message);
			if (data?.length) return true;
		}
		return false;
	} catch (e) {
		console.error("[payment-drafts] cek dobel:", e);
		return true;
	}
}

export async function receivingBanks(
	admin: SupabaseClient,
): Promise<BankLite[]> {
	const { data, error } = await admin
		.from("bank_accounts")
		.select("id, account_number")
		.eq("is_active", true)
		.neq("account_kind", "emoney");
	if (error) throw new Error(`bank_accounts: ${error.message}`);
	return (data ?? []) as BankLite[];
}

/**
 * Simpan bukti transfer PRIVAT di Cloudflare R2 (DR-065 — Drive Tetra penuh).
 * Tanpa link publik: dibuka owner lewat /api/payment-drafts/<id>/bukti.
 * `bukti_file_id` = path objek R2, `bukti_url` = route ber-sesi itu (dipakai
 * sebagai bukti pembayaran saat masuk buku).
 */
export async function uploadBuktiPrivat(
	body: Buffer,
	mime: string,
	draftId: string,
): Promise<{
	bukti_file_id: string;
	bukti_url: string;
	bukti_storage: "r2";
}> {
	const bulan = new Date(Date.now() + 7 * 3600_000).toISOString().slice(0, 7);
	const ext =
		mime === "image/png" ? "png" : mime === "image/webp" ? "webp" : "jpg";
	const path = `bukti-bayar/${bulan}/${draftId}.${ext}`;
	await r2Put(path, new Uint8Array(body), mime);
	const app = (process.env.NEXT_PUBLIC_APP_URL ?? "").replace(/\/$/, "");
	return {
		bukti_file_id: path,
		bukti_url: `${app}/api/payment-drafts/${draftId}/bukti`,
		bukti_storage: "r2",
	};
}

export function draftUrl(
	appUrl: string,
	d: Pick<DraftRow, "booking_inbox_id" | "document_id">,
) {
	const base = appUrl.replace(/\/$/, "");
	if (d.booking_inbox_id)
		return `${base}/operations/booking-masuk/${d.booking_inbox_id}`;
	if (d.document_id) return `${base}/finance/dokumen/${d.document_id}`;
	// Tertaut langsung ke event (event_id dari bot) atau belum tertaut sama
	// sekali → dikonfirmasi di Uang Masuk.
	return `${base}/billing/uang-masuk`;
}

export type BotDraftResponse = {
	status: number;
	body:
		| ({
				ok: true;
				id: string;
				status: DraftRow["status"];
				url: string;
				gerbang: string[];
				/** Foto bukti sudah ada di R2 — bot menghapus salinan lokalnya hanya kalau true (25 Nov, Shella). */
				bukti_tersimpan: boolean;
		  } & Partial<HasilTempel>)
		| { ok: false; error: string; issues?: unknown };
};

/**
 * POST /api/bot/pembayaran/draft — idempoten per pesan_id_wa. Dengan `kode_web` draft ditempel ke booking web
 * (src/lib/portal/tempel-web-server.ts); jawabannya ikut di body (`digabung_ke_web`, `kode_web`, `alasan_web`).
 */
export async function handleBotDraft(
	json: unknown,
	appUrl: string,
): Promise<BotDraftResponse> {
	const res = await simpanDraftBot(json, appUrl);
	const kode = (json as { kode_web?: unknown } | null)?.kode_web;
	if (!res.body.ok || typeof kode !== "string" || !kode.trim()) return res;
	const admin = createAdminClient();
	const { data } = await admin
		.from("payment_drafts")
		.select("*")
		.eq("id", res.body.id)
		.single();
	const hasil = await tempelDraftKeWeb(admin, data as DraftRow, kode).catch(
		(e): HasilTempel => {
			console.error("[payment-drafts] tempel ke web:", e);
			return {
				digabung_ke_web: false,
				kode_web: null,
				alasan_web: "gagal menempel ke booking web — dicek owner",
			};
		},
	);
	return {
		status: res.status,
		body: {
			...res.body,
			...(hasil.digabung_ke_web ? { status: "dibatalkan" as const } : {}),
			...hasil,
		},
	};
}

async function simpanDraftBot(
	json: unknown,
	appUrl: string,
): Promise<BotDraftResponse> {
	const parsed = BotDraftSchema.safeParse(json);
	if (!parsed.success)
		return {
			status: 400,
			body: {
				ok: false,
				error: "Body tidak valid",
				issues: parsed.error.issues,
			},
		};
	// kode_web: bukti diputuskan lewat Terima DP di kartu web — jangan disetujui otomatis di jalur WA.
	const body = parsed.data.kode_web
		? { ...parsed.data, auto_confirm: false }
		: parsed.data;
	const admin = createAdminClient();
	const { data: found } = await admin
		.from("payment_drafts")
		.select("*")
		.eq("pesan_id_wa", body.pesan_id_wa)
		.maybeSingle();
	const existing = found as DraftRow | null;
	// event_id dari bot menang atas tebakan lama yang belum punya event
	// (Shella 25 Nov: draft tertaut ke Booking Masuk palsu tanpa event).
	const fromBot =
		body.event_id && !existing?.event_id
			? await targetForEvent(admin, body.event_id)
			: null;
	const target: DraftTarget = fromBot
		? {
				booking_inbox_id:
					existing?.booking_inbox_id ?? fromBot.booking_inbox_id,
				document_id: existing?.document_id ?? fromBot.document_id,
				event_id: fromBot.event_id,
			}
		: existing?.document_id || existing?.booking_inbox_id
			? {
					booking_inbox_id: existing.booking_inbox_id,
					document_id: existing.document_id,
					event_id: existing.event_id,
				}
			: await resolveDraftTarget(admin, body);
	const plan = planDraftUpsert(existing, body, {
		banks: await receivingBanks(admin),
		sisa: await sisaTagihan(admin, target, existing?.id),
		duplicate: await hasDuplicate(admin, {
			draftId: existing?.id,
			nominal: existing?.nominal ?? body.nominal,
			target,
			client_wa: existing?.client_wa ?? body.client_wa,
		}),
		target,
		now: new Date().toISOString(),
	});
	const reply = (r: DraftRow) => ({
		status: 200,
		body: {
			ok: true as const,
			id: r.id,
			status: r.status,
			url: draftUrl(appUrl, r),
			gerbang: r.gerbang ?? [],
			bukti_tersimpan: Boolean(r.bukti_file_id),
		},
	});
	// Bukti: unggah sekali (R2, DR-065). Gagal unggah ≠ gagal simpan — bot
	// boleh kirim ulang pesan yang sama; draft tanpa foto (mis. dibuat saat
	// Drive penuh) terisi dari kiriman ulang itu, juga yang sudah tercatat.
	const draftId = existing?.id ?? crypto.randomUUID();
	let bukti: Awaited<ReturnType<typeof uploadBuktiPrivat>> | null = null;
	const mime = body.gambar_mime ?? body.mime;
	if (body.gambar && mime && !existing?.bukti_file_id) {
		try {
			bukti = await uploadBuktiPrivat(
				Buffer.from(body.gambar, "base64"),
				mime,
				draftId,
			);
		} catch (e) {
			console.error("[payment-drafts] unggah bukti:", e);
		}
	}

	if (plan.action === "ignore" && existing) {
		if (!bukti) return reply(existing);
		const { data } = await admin
			.from("payment_drafts")
			.update(bukti)
			.eq("id", existing.id)
			.is("bukti_file_id", null)
			.select("*")
			.maybeSingle();
		// Ditempel ke booking web tanpa foto → pengajuan DP web-nya ikut terisi.
		if (data && existing.portal_submission_id)
			await admin
				.from("payment_submissions")
				.update({ proof_path: bukti.bukti_file_id })
				.eq("id", existing.portal_submission_id)
				.is("proof_path", null);
		// Sudah masuk buku tanpa foto → bukti pembayarannya ikut terisi.
		if (data && existing.payment_id)
			await admin
				.from("payments")
				.update({ proof_url: bukti.bukti_url })
				.eq("id", existing.payment_id)
				.is("proof_url", null);
		return reply((data ?? existing) as DraftRow);
	}

	if (plan.action === "insert") {
		const { data, error } = await admin
			.from("payment_drafts")
			.insert({ id: draftId, ...plan.row, ...bukti })
			.select("*")
			.single();
		// Dua kiriman bot balapan: yang kalah membaca baris pemenang.
		if (error?.code === "23505") return simpanDraftBot(json, appUrl);
		if (error) throw new Error(error.message);
		const row = await afterApproval(admin, data as DraftRow);
		// Bukti baru → kartu Telegram + lonceng owner, tanpa menahan balasan bot.
		// Yang ditempel ke booking web (kode_web) tidak ditawarkan: diputuskan di kartu web.
		after(async () => {
			const { data: kini } = await admin
				.from("payment_drafts")
				.select("portal_submission_id")
				.eq("id", row.id)
				.maybeSingle();
			if (kini?.portal_submission_id) return;
			await offerDraftToOwner(row).catch((e) =>
				console.error("[payment-drafts] kartu owner:", e),
			);
		});
		return reply(row);
	}
	const { data, error } = await admin
		.from("payment_drafts")
		.update({ ...(plan.action === "update" ? plan.patch : {}), ...bukti })
		.eq("id", (existing as DraftRow).id)
		.in("status", ["menunggu", "disetujui"])
		.select("*")
		.maybeSingle();
	if (error) throw new Error(error.message);
	return reply(await afterApproval(admin, (data ?? existing) as DraftRow));
}

/** Disetujui lewat WA + booking sudah punya event → langsung masuk buku. */
async function afterApproval(
	admin: SupabaseClient,
	r: DraftRow,
): Promise<DraftRow> {
	if (r.status !== "disetujui") return r;
	if (!(await postIfEventExists(admin, r, null))) return r;
	const { data } = await admin
		.from("payment_drafts")
		.select("*")
		.eq("id", r.id)
		.maybeSingle();
	return (data as DraftRow | null) ?? r;
}

const wibDate = (iso: string) =>
	new Date(new Date(iso).getTime() + 7 * 3600_000).toISOString().slice(0, 10);

/** Event yang sekarang memiliki draft: miliknya, Booking Masuk-nya, atau dokumennya. */
export async function eventOfDraft(
	admin: SupabaseClient,
	d: Pick<DraftRow, "event_id" | "booking_inbox_id" | "document_id">,
): Promise<string | null> {
	if (d.event_id) return d.event_id;
	if (d.booking_inbox_id) {
		const { data } = await admin
			.from("booking_inbox")
			.select("event_id")
			.eq("id", d.booking_inbox_id)
			.maybeSingle();
		if (data?.event_id) return data.event_id as string;
	}
	if (d.document_id) {
		const { data } = await admin
			.from("documents")
			.select("event_id")
			.eq("id", d.document_id)
			.maybeSingle();
		if (data?.event_id) return data.event_id as string;
	}
	return null;
}

/**
 * Draft yang DISETUJUI milik event ini (langsung, lewat Booking Masuk, atau
 * lewat invoice/quotation-nya) → masuk buku lewat logPaymentCore — semua guard
 * ikut (cutoff, lebih bayar, jurnal atomik). Dipanggil saat event dibuat dan
 * saat draft disetujui untuk booking yang sudah punya event (DR-055).
 * Gagal = draft tetap disetujui + alasan di catatan_posting.
 */
/**
 * `kirimLangsung` (tombol "Konfirmasi & kirim terima kasih", owner 19 Nov
 * 2026): setelah masuk buku, kuitansi — atau nota lunas kalau lunas — langsung
 * terkirim ke pengirim bukti transfer dengan pesan bawaan.
 */
export type PostOpts = {
	kirimLangsung?: boolean;
	/**
	 * App (Rama 10 Des): owner mau menyunting pesan dulu di dialog kirim yang
	 * sama dengan invoice/quotation. Terisi → dokumen terima kasih tiap bukti
	 * yang masuk buku dikumpulkan di sini; tidak dikirim & tidak ditawarkan.
	 */
	editDulu?: KirimDoc[];
};

export type KirimDoc = { docId: string; nomor: string | null };

/** Dokumen untuk ucapan terima kasih: nota lunas kalau lunas, selain itu kuitansi. */
function dokumenTerimaKasih(res: Pick<Posted, "lunas" | "docs">) {
	return (
		(res.lunas && res.docs.find((x) => x.docType === "nota_lunas")) ||
		res.docs.find((x) => x.docType === "receipt") ||
		null
	);
}

export async function postApprovedDrafts(
	eventId: string,
	actorId: string,
	opts: PostOpts = {},
): Promise<{ posted: number; failed: string[] }> {
	const admin = createAdminClient();
	const [{ data: docs }, { data: inbox }] = await Promise.all([
		admin
			.from("documents")
			.select("id, source_document_id")
			.eq("event_id", eventId),
		admin.from("booking_inbox").select("id").eq("event_id", eventId),
	]);
	const docIds = [
		...new Set(
			(docs ?? [])
				.flatMap((d) => [d.id as string, d.source_document_id as string | null])
				.filter((x): x is string => Boolean(x)),
		),
	];
	const inboxIds = (inbox ?? []).map((r) => r.id as string);
	const ors = [`event_id.eq.${eventId}`];
	if (docIds.length) ors.push(`document_id.in.(${docIds.join(",")})`);
	if (inboxIds.length) ors.push(`booking_inbox_id.in.(${inboxIds.join(",")})`);
	const { data, error } = await admin
		.from("payment_drafts")
		.select("*")
		.eq("status", "disetujui")
		.or(ors.join(","))
		.order("created_at");
	if (error) {
		console.error("[payment-drafts] posting:", error.message);
		return { posted: 0, failed: [error.message] };
	}
	let posted = 0;
	const failed: string[] = [];
	for (const d of (data ?? []) as DraftRow[]) {
		const r = await postDraft(admin, d, eventId, actorId, opts);
		if (r === "posted") posted++;
		else if (r !== "skip") failed.push(r);
	}
	return { posted, failed };
}

async function postDraft(
	admin: SupabaseClient,
	d: DraftRow,
	eventId: string,
	actorId: string,
	opts: PostOpts,
): Promise<"posted" | "skip" | string> {
	const note = async (msg: string) => {
		await admin
			.from("payment_drafts")
			.update({ catatan_posting: msg, event_id: eventId })
			.eq("id", d.id)
			.eq("status", "disetujui");
		return msg;
	};
	if (!d.nominal) return note("Nominal kosong.");
	if (!d.bank_account_id) return note("Rekening tujuan belum dipilih.");
	const paymentDate = wibDate(
		d.waktu_transfer ?? d.waktu_pesan ?? d.created_at,
	);
	const g = await checkPayment(admin, {
		eventId,
		amount: d.nominal,
		paymentDate,
	});
	if (!g.ok) return note(g.error);
	// Klaim atomik: hanya satu jalur (buat event / konfirmasi / bot) yang memposting.
	const { data: claimed } = await admin
		.from("payment_drafts")
		.update({ status: "tercatat", event_id: eventId, catatan_posting: null })
		.eq("id", d.id)
		.eq("status", "disetujui")
		.select("id")
		.maybeSingle();
	if (!claimed) return "skip";
	const paymentType: PaymentType = jenisBayar({
		terbayar: g.billable - g.sisaSebelum,
		sisa: g.sisaSebelum,
		nominal: d.nominal,
		pilihan: d.jenis_bayar,
	});
	try {
		const res = await logPaymentCore(
			admin,
			{
				eventId,
				amount: d.nominal,
				paymentDate,
				bankAccountId: d.bank_account_id,
				paymentType,
				proofUrl: d.bukti_url,
				notes: "Dari bukti transfer WA",
				senderName: d.nama_pengirim,
			},
			actorId,
			// Tawaran kirim disusun setelah posting (tawarkanKeOwner / kirimTerimaKasih).
			{ skipOwnerOffer: true },
		);
		if (!res.ok) {
			await admin
				.from("payment_drafts")
				.update({ status: "disetujui", catatan_posting: res.error })
				.eq("id", d.id);
			return res.error;
		}
		await admin
			.from("payment_drafts")
			.update({ payment_id: res.paymentId })
			.eq("id", d.id);
		const posted = { ...res, paymentType, nominal: d.nominal };
		const pick = opts.editDulu ? dokumenTerimaKasih(posted) : null;
		if (opts.editDulu && pick) {
			opts.editDulu.push({ docId: pick.id, nomor: d.client_wa });
			return "posted";
		}
		// Satu jalur (DR-063): kuitansi/nota lunas selalu lewat Tetra Ops —
		// langsung terkirim (tombol "kirim terima kasih") atau ditawarkan ke
		// owner. Penerima = pengirim bukti transfer, bukan nomor yang tersalin
		// di dokumen (Shella 25 Nov: nota lunas terkirim ke WO).
		after(() =>
			(opts.kirimLangsung
				? kirimTerimaKasih(eventId, posted, actorId, d.client_wa)
				: tawarkanKeOwner(d, eventId, posted)
			).catch((e) => console.error("[payment-drafts] setelah posting:", e)),
		);
		return "posted";
	} catch (e) {
		// Tidak tahu apakah jurnal sudah tertulis → JANGAN dikembalikan ke
		// disetujui (bisa tercatat dobel); tandai untuk dicek owner.
		const msg = `Error saat mencatat — cek pembayaran event sebelum mengulang: ${e instanceof Error ? e.message : String(e)}`;
		console.error("[payment-drafts] posting:", e);
		await admin
			.from("payment_drafts")
			.update({ catatan_posting: msg })
			.eq("id", d.id);
		return msg;
	}
}

export type KonfirmasiResult =
	| {
			ok: true;
			tercatat?: boolean;
			kirimDoc?: KirimDoc;
			/** Ref pembayaran yang sudah dicatat manual — bukti cuma ditautkan. */
			sudahAda?: string;
	  }
	| { ok: false; error: string; warning?: undefined }
	| { ok: false; warning: string; error?: undefined };

const rpx = (n: number) => `Rp${n.toLocaleString("id-ID")}`;

/**
 * Pembayaran event bernominal sama, ±3 hari dari waktu transfer, yang belum
 * ditautkan ke bukti WA mana pun = uang yang sama yang sudah dicatat manual.
 */
async function pembayaranManualSama(
	admin: SupabaseClient,
	d: DraftRow,
	eventId: string,
): Promise<{ id: string; ref_id: string } | null> {
	const t = new Date(d.waktu_transfer ?? d.waktu_pesan ?? d.created_at);
	const iso = (ms: number) => new Date(t.getTime() + ms).toISOString();
	const { data: pays, error } = await admin
		.from("payments")
		.select("id, ref_id")
		.eq("event_id", eventId)
		.eq("amount", d.nominal)
		.eq("is_reversed", false)
		.gte("created_at", iso(-3 * 86_400_000))
		.lte("created_at", iso(3 * 86_400_000))
		.order("created_at");
	if (error || !pays?.length) return null;
	const { data: taken } = await admin
		.from("payment_drafts")
		.select("payment_id")
		.in(
			"payment_id",
			pays.map((p) => p.id),
		);
	const used = new Set((taken ?? []).map((r) => r.payment_id as string));
	return (
		(pays.find((p) => !used.has(p.id as string)) as {
			id: string;
			ref_id: string;
		}) ?? null
	);
}

/**
 * Owner menyetujui bukti (app: Uang Masuk/Booking Masuk, atau tap kartu
 * Telegram). Lebih bayar ditahan (keputusan Rama); nominal sama dalam 24 jam =
 * peringatan (`force` untuk tetap lanjut). `kirim` = langsung kirim kuitansi +
 * terima kasih setelah masuk buku (DR-059).
 */
export async function konfirmasiCore(
	admin: SupabaseClient,
	d: DraftRow,
	bankAccountId: string,
	actorId: string,
	opts: { force?: boolean; kirim?: boolean; editDulu?: boolean } = {},
): Promise<KonfirmasiResult> {
	if (d.status === "disetujui") return { ok: true };
	// Hanya bukti yang menunggu: tercatat/dibatalkan/dipindah ke booking web tidak boleh sampai ke posting.
	if (d.status !== "menunggu")
		return {
			ok: false,
			error: d.portal_submission_id
				? "Bukti ini sudah dipindah ke booking web — terima DP lewat kartu web di Booking Masuk."
				: `Bukti ini sudah ${d.status === "tercatat" ? "tercatat" : "dibatalkan"}.`,
		};
	if (!d.nominal) return { ok: false, error: "Isi nominal yang masuk dulu." };
	const banks = await receivingBanks(admin);
	if (!banks.some((b) => b.id === bankAccountId))
		return { ok: false, error: "Pilih rekening tujuan yang menerima uang." };
	// Event dibaca juga lewat Booking Masuk/dokumen: draft yang tertaut ke kartu
	// yang kemudian jadi event belum tentu punya event_id sendiri.
	const evId = await eventOfDraft(admin, d);
	const target = {
		booking_inbox_id: d.booking_inbox_id,
		document_id: d.document_id,
		event_id: evId,
	};
	const sisa = await sisaTagihan(admin, target, d.id);
	// Booking Masuk yang belum jadi event belum punya tagihan untuk dicek →
	// tetap boleh disetujui; masuk buku saat event dibuat lewat logPaymentCore
	// (guard lebih bayar & cutoff jalan di sana). Yeki 2 Des: tombol mentok.
	const tungguEvent = sisa == null && Boolean(d.booking_inbox_id) && !evId;
	if (sisa == null && !tungguEvent)
		return {
			ok: false,
			error:
				"Bukti ini belum tertaut ke klien mana pun. Klik Ubah lalu pilih event-nya, atau buat event / invoice untuk klien ini dulu.",
		};
	if (sisa != null && d.nominal > sisa) {
		// Jamkrindo 20 Des: owner sudah mencatat pelunasan manual 4 detik
		// sebelum bukti WA yang sama masuk → tagihan habis, Konfirmasi mentok.
		// Pembayaran event bernominal sama yang belum punya bukti WA = uang yang
		// sama: tautkan saja, jangan dicatat lagi.
		const sama = evId ? await pembayaranManualSama(admin, d, evId) : null;
		if (sama) {
			const { data: linked } = await admin
				.from("payment_drafts")
				.update({
					status: "tercatat",
					event_id: evId,
					payment_id: sama.id,
					bank_account_id: bankAccountId,
					disetujui_at: new Date().toISOString(),
					disetujui_via: "app",
					disetujui_oleh: actorId,
					updated_by: actorId,
					catatan_posting: null,
				})
				.eq("id", d.id)
				.eq("status", "menunggu")
				.select("id");
			if (linked?.length) {
				await resolveDraftNotifications(admin, d.id);
				return { ok: true, tercatat: true, sudahAda: sama.ref_id };
			}
		}
		return {
			ok: false,
			error: `Nominal ${rpx(d.nominal)} melebihi sisa tagihan ${rpx(sisa)}. Koreksi nominal atau tagihannya dulu.`,
		};
	}
	if (
		!opts.force &&
		(await hasDuplicate(admin, {
			draftId: d.id,
			nominal: d.nominal,
			target,
			client_wa: d.client_wa,
		}))
	)
		return {
			ok: false,
			warning: `Sudah ada bukti/pembayaran ${rpx(d.nominal)} untuk klien ini dalam 24 jam terakhir. Mungkin bukti yang sama terkirim dua kali.`,
		};
	const { data, error } = await admin
		.from("payment_drafts")
		.update({
			status: "disetujui",
			bank_account_id: bankAccountId,
			disetujui_at: new Date().toISOString(),
			disetujui_via: "app",
			disetujui_oleh: actorId,
			updated_by: actorId,
		})
		.eq("id", d.id)
		.eq("status", "menunggu")
		.select("id");
	if (error) return { ok: false, error: error.message };
	// Status berubah di antara baca & tulis (dipindah ke web, dibatalkan, owner lain) → jangan posting.
	if (!data?.length)
		return {
			ok: false,
			error: "Bukti ini baru saja diproses di tempat lain. Muat ulang halaman.",
		};
	// Booking sudah punya event → langsung masuk buku (DR-055).
	const edit: KirimDoc[] | undefined = opts.editDulu ? [] : undefined;
	const tercatat = await postIfEventExists(admin, d, actorId, {
		kirimLangsung: opts.kirim,
		editDulu: edit,
	});
	await resolveDraftNotifications(admin, d.id);
	return {
		ok: true,
		tercatat,
		kirimDoc: edit?.find((k) => k.nomor === d.client_wa) ?? edit?.[0],
	};
}

/** Tolak/batalkan bukti — tetap tersimpan sebagai jejak, tidak masuk buku. */
export async function batalCore(
	admin: SupabaseClient,
	d: DraftRow,
	actorId: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
	const { error } = await admin
		.from("payment_drafts")
		.update({
			status: "dibatalkan",
			dibatalkan_at: new Date().toISOString(),
			dibatalkan_oleh: actorId,
			updated_by: actorId,
		})
		.eq("id", d.id)
		.in("status", ["menunggu", "disetujui"]);
	if (error) return { ok: false, error: error.message };
	await resolveDraftNotifications(admin, d.id);
	return { ok: true };
}

/** Lonceng "bukti transfer masuk" selesai begitu bukti ditangani. */
export async function resolveDraftNotifications(
	admin: SupabaseClient,
	draftId: string,
) {
	const now = new Date().toISOString();
	const { error } = await admin
		.from("notifications")
		.update({
			is_read: true,
			read_at: now,
			is_resolved: true,
			resolved_at: now,
		})
		.eq("entity_type", "payment_draft")
		.eq("entity_id", draftId)
		.eq("is_resolved", false);
	if (error) console.error("[payment-drafts] resolve notif:", error.message);
}

/**
 * Bukti transfer baru dari bot → kartu di grup owner Telegram + lonceng app
 * (DR-059). Tombol: catat & kirim terima kasih / catat saja / tolak — diproses
 * `handleDraftTap` (hanya owner terdaftar). Yang sudah tercatat otomatis cukup
 * dikabarkan.
 */
export async function offerDraftToOwner(d: DraftRow): Promise<void> {
	if (d.status === "dibatalkan") return;
	const admin = createAdminClient();
	const evId = await eventOfDraft(admin, d);
	const [{ data: ev }, { data: ib }] = await Promise.all([
		evId
			? admin
					.from("events")
					.select("project_id, client_name")
					.eq("id", evId)
					.maybeSingle()
			: Promise.resolve({ data: null }),
		d.booking_inbox_id
			? admin
					.from("booking_inbox")
					.select("client_name")
					.eq("id", d.booking_inbox_id)
					.maybeSingle()
			: Promise.resolve({ data: null }),
	]);
	const klien =
		(ev?.client_name as string | undefined) ??
		(ib?.client_name as string | undefined) ??
		d.nama_klien ??
		"klien belum dikenali";
	const tagihan =
		d.status === "menunggu"
			? await tagihanDraft(
					admin,
					{
						booking_inbox_id: d.booking_inbox_id,
						document_id: d.document_id,
						event_id: evId,
					},
					d.id,
				)
			: null;
	const sisa = tagihan?.sisa ?? null;
	const jenis = tagihan
		? JENIS_BAYAR_LABEL[
				jenisBayar({ ...tagihan, nominal: d.nominal, pilihan: d.jenis_bayar })
			]
		: "transfer";
	const nominal = d.nominal ? rpx(d.nominal) : "nominal belum terbaca";
	const bank =
		[d.bank_pengirim, d.bank_tujuan].filter(Boolean).join(" → ") || "bank ?";
	const lines = [
		`💸 <b>Bukti ${jenis} masuk</b> — ${tgEscape(klien)}${ev ? ` (${ev.project_id})` : ""}`,
		`<b>${nominal}</b> · ${tgEscape(bank)}`,
		`Pengirim: ${tgEscape(d.nama_pengirim ?? "—")}`,
	];
	if (sisa != null && d.nominal)
		lines.push(
			`Sisa tagihan: ${rpx(sisa)} → ${sisa - d.nominal <= 0 ? "lunas" : rpx(sisa - d.nominal)}`,
		);
	lines.push(
		d.status === "tercatat"
			? "✅ Sudah tercatat otomatis (admin konfirmasi di WA + syarat lolos)."
			: d.status === "disetujui"
				? "✅ Disetujui otomatis — masuk buku saat event dibuat."
				: evId
					? "Cocokkan dengan mutasi bank, lalu pilih:"
					: "Event belum dibuat — yang disetujui masuk buku saat event dibuat.",
	);

	const app = (process.env.NEXT_PUBLIC_APP_URL ?? "").replace(/\/$/, "");
	type Btn = { text: string; callback_data?: string; url?: string };
	const rows: Btn[][] = [];
	if (d.status === "menunggu" && d.nominal) {
		if (evId) {
			rows.push([
				{
					text: "✅ Masuk — catat & kirim terima kasih",
					callback_data: `dp:k:${d.id}`,
				},
			]);
			rows.push([
				{ text: "📝 Catat saja", callback_data: `dp:c:${d.id}` },
				{ text: "❌ Tolak", callback_data: `dp:x:${d.id}` },
			]);
		} else
			rows.push([
				{ text: "✅ Setujui", callback_data: `dp:c:${d.id}` },
				{ text: "❌ Tolak", callback_data: `dp:x:${d.id}` },
			]);
	}
	if (app.startsWith("https://"))
		rows.push([
			...(d.bukti_file_id
				? [
						{
							text: "🧾 Lihat bukti",
							url: `${app}/api/payment-drafts/${d.id}/bukti`,
						},
					]
				: []),
			{ text: "Buka Uang Masuk", url: `${app}/billing/uang-masuk` },
		]);

	if (isTelegramConfigured()) {
		const { chatId } = await ownerGroupChatId(admin);
		if (chatId)
			await sendTelegramMessage(chatId, lines.join("\n"), {
				replyMarkup: rows as never,
			});
	}
	if (d.status !== "menunggu") return;
	const { data: owners } = await admin
		.from("users")
		.select("id")
		.eq("is_active", true)
		.is("deleted_at", null)
		.in("role", ["owner", "super_admin"]);
	if (!owners?.length) return;
	const { error } = await admin.from("notifications").insert(
		owners.map((u) => ({
			user_id: u.id,
			severity: "warning",
			category: "financial",
			title: `Bukti ${jenis} masuk: ${nominal} dari ${klien}`,
			body: "Cocokkan dengan mutasi bank, lalu konfirmasi di Uang Masuk.",
			entity_type: "payment_draft",
			entity_id: d.id,
			action_url: "/billing/uang-masuk",
		})),
	);
	if (error) console.error("[payment-drafts] notif:", error.message);
}

/** Disetujui untuk booking yang sudah punya event → langsung posting. */
export async function postIfEventExists(
	admin: SupabaseClient,
	d: Pick<DraftRow, "event_id" | "booking_inbox_id" | "document_id">,
	actorId: string | null,
	opts: PostOpts = {},
): Promise<boolean> {
	const ev = await eventOfDraft(admin, d);
	if (!ev) return false;
	const actor = actorId ?? (await resolveOwnerActorId(admin));
	if (!actor) {
		console.error("[payment-drafts] posting: owner pelaku tidak ditemukan");
		return false;
	}
	return (await postApprovedDrafts(ev, actor, opts)).posted > 0;
}

/**
 * Bukti transfer yang masuk SEBELUM kartu Booking Masuk-nya terbentuk tidak
 * pernah tertaut — resolveDraftTarget hanya jalan saat bukti masuk (Yeki 2 Des:
 * bukti 21:31:35, kartu 21:31:45). Dipanggil tiap kali bot membuat/memperbarui
 * kartu: bukti `menunggu` tanpa tujuan sama sekali, milik klien yang sama
 * (jid / 9 digit nomor), ≤7 hari → ditautkan ke kartu ini, syarat dihitung
 * ulang. Klien yang sudah punya acara mendatang dilewati (bisa jadi pelunasan
 * acara lama — owner yang memilih lewat Ubah). Hasil = jumlah yang ditautkan.
 */
export async function linkOrphanDrafts(
	admin: SupabaseClient,
	inboxId: string,
): Promise<number> {
	const { data: ib, error: ibErr } = await admin
		.from("booking_inbox")
		.select("id, wa_jid, client_wa, event_id")
		.eq("id", inboxId)
		.maybeSingle();
	if (ibErr) throw new Error(`booking_inbox: ${ibErr.message}`);
	if (!ib) return 0;
	const tail = phoneTail(ib.client_wa as string | null);
	const ors: string[] = [];
	if (ib.wa_jid) ors.push(`wa_jid.eq."${ib.wa_jid}"`);
	if (tail.length === 9) ors.push(`client_wa.like.*${tail}`);
	if (!ors.length) return 0;
	const { data, error } = await admin
		.from("payment_drafts")
		.select("*")
		.eq("status", "menunggu")
		.is("booking_inbox_id", null)
		.is("event_id", null)
		.is("document_id", null)
		.gte("created_at", new Date(Date.now() - 7 * 86400_000).toISOString())
		.or(ors.join(","));
	if (error) throw new Error(`payment_drafts: ${error.message}`);
	const drafts = (data ?? []) as DraftRow[];
	if (!drafts.length) return 0;
	const evId = (ib.event_id as string | null) ?? null;
	if (
		!evId &&
		(await upcomingEventsByPhone(admin, ib.client_wa as string | null)).length
	)
		return 0;
	const target: DraftTarget = {
		...((evId && (await targetForEvent(admin, evId))) || {
			document_id: null,
			event_id: null,
		}),
		booking_inbox_id: ib.id as string,
	};
	let linked = 0;
	for (const d of drafts) {
		const gerbang = autoConfirmGates({
			nominal: d.nominal,
			bankMatched: Boolean(d.bank_account_id),
			sisa: await sisaTagihan(admin, target, d.id),
			confidence: d.confidence,
			duplicate: await hasDuplicate(admin, {
				draftId: d.id,
				nominal: d.nominal,
				target,
				client_wa: d.client_wa,
			}),
		});
		const { data: up, error: upErr } = await admin
			.from("payment_drafts")
			.update({ ...target, gerbang })
			.eq("id", d.id)
			.eq("status", "menunggu")
			.is("booking_inbox_id", null)
			.select("id")
			.maybeSingle();
		if (upErr) throw new Error(`payment_drafts: ${upErr.message}`);
		if (up) linked++;
	}
	return linked;
}

/** Draft milik satu Booking Masuk (terbaru dulu). `supabase` ber-RLS owner. */
export async function loadDraftsForBooking(
	supabase: SupabaseClient,
	bookingId: string,
): Promise<DraftRow[]> {
	const { data, error } = await supabase
		.from("payment_drafts")
		.select("*")
		.eq("booking_inbox_id", bookingId)
		.order("created_at", { ascending: false });
	if (error) throw new Error(`payment_drafts: ${error.message}`);
	return (data ?? []) as DraftRow[];
}

export type SenderHit = {
	key: string;
	nama: string;
	klien: string;
	nominal: number | null;
	tanggal: string;
	keterangan: string;
	href: string;
};

/**
 * Cari nama pemilik rekening pengirim (mutasi bank → klien mana). Draft yang
 * belum masuk buku + pembayaran tercatat (sender_name / payer_name).
 */
export async function searchSender(
	supabase: SupabaseClient,
	raw: string,
): Promise<SenderHit[]> {
	const q = raw.replace(/[,()*%\\]/g, " ").trim();
	if (q.length < 3) return [];
	const [drafts, pays] = await Promise.all([
		supabase
			.from("payment_drafts")
			.select(
				"id, nama_pengirim, nama_klien, nominal, status, created_at, waktu_transfer, booking_inbox_id, booking:booking_inbox(client_name)",
			)
			.ilike("nama_pengirim", `%${q}%`)
			.neq("status", "tercatat")
			.order("created_at", { ascending: false })
			.limit(20),
		supabase
			.from("payments")
			.select(
				"id, amount, payment_date, sender_name, payer_name, event:events(project_id, client_name)",
			)
			.or(`sender_name.ilike.*${q}*,payer_name.ilike.*${q}*`)
			.eq("is_reversed", false)
			.order("payment_date", { ascending: false })
			.limit(20),
	]);
	if (drafts.error) throw new Error(`payment_drafts: ${drafts.error.message}`);
	if (pays.error) throw new Error(`payments: ${pays.error.message}`);
	const out: SenderHit[] = [];
	for (const d of drafts.data ?? []) {
		// to-one embed = objek.
		const b = d.booking as { client_name?: string | null } | null;
		out.push({
			key: `d-${d.id}`,
			nama: d.nama_pengirim as string,
			klien:
				b?.client_name ||
				(d.nama_klien as string | null) ||
				"Klien belum diketahui",
			nominal: (d.nominal as number | null) ?? null,
			tanggal: ((d.waktu_transfer ?? d.created_at) as string).slice(0, 10),
			keterangan:
				d.status === "dibatalkan"
					? "Bukti DP dibatalkan"
					: "Bukti DP belum masuk buku",
			href: d.booking_inbox_id
				? `/operations/booking-masuk/${d.booking_inbox_id}`
				: "/operations/booking-masuk",
		});
	}
	for (const p of pays.data ?? []) {
		const ev = p.event as { project_id?: string; client_name?: string } | null;
		out.push({
			key: `p-${p.id}`,
			nama: ((p.sender_name ?? p.payer_name) as string) || q,
			klien: ev?.client_name ?? "—",
			nominal: p.amount as number,
			tanggal: p.payment_date as string,
			keterangan: "Pembayaran tercatat",
			href: ev?.project_id
				? `/operations/${ev.project_id}/payments`
				: "/billing",
		});
	}
	return out.sort((a, b) => b.tanggal.localeCompare(a.tanggal));
}

type Posted = {
	paymentId: string;
	docs: Array<{ id: string; docType: string; docNumber: string }>;
	lunas: boolean;
	sisaSesudah: number;
	paymentType: PaymentType;
	nominal: number;
};

/**
 * Owner menekan "Konfirmasi & kirim terima kasih": nota lunas (kalau lunas)
 * atau kuitansi terkirim dengan pesan bawaan ("terima kasih, pembayaran sudah
 * kami terima"). Gagal kirim → cadangan tawaran 1-tap ke grup owner.
 */
async function kirimTerimaKasih(
	eventId: string,
	res: Posted,
	actorId: string,
	/** Pengirim bukti transfer — tujuan WA, bukan nomor di dokumen. */
	nomor: string | null,
) {
	const admin = createAdminClient();
	const pick = dokumenTerimaKasih(res);
	let sent = false;
	if (pick) {
		const { data: doc } = await admin
			.from("documents")
			.select("*")
			.eq("id", pick.id)
			.maybeSingle();
		if (doc) {
			const r = await sendDocumentCore(
				admin,
				{
					documentId: pick.id,
					pesan: await defaultClientMessage(admin, doc as DocumentRow),
					nomor,
				},
				{ actorId },
			);
			sent = !("error" in r) && r.status !== "gagal";
			if (!sent)
				console.error(
					"[payment-drafts] kirim terima kasih:",
					JSON.stringify(r),
				);
		}
	}
	if (!sent && res.docs.length > 0)
		await offerPaymentDocsToOwner(
			eventId,
			{
				docs: res.docs as Parameters<typeof offerPaymentDocsToOwner>[1]["docs"],
				lunas: res.lunas,
				remaining: res.sisaSesudah,
			},
			res.paymentType,
			res.nominal,
			nomor,
		);
}

/**
 * Dialog kirim "Konfirmasi & kirim" ditutup tanpa terkirim → dokumen bukti
 * yang sudah tercatat ditawarkan ke owner, supaya kuitansi/nota lunas tidak
 * menggantung tanpa terkirim maupun masuk Perlu persetujuan (Filbert 11 Des).
 */
export async function tawarkanDokumenDraft(
	draftId: string,
	actorId: string,
): Promise<boolean> {
	const admin = createAdminClient();
	const { data } = await admin
		.from("payment_drafts")
		.select("*")
		.eq("id", draftId)
		.maybeSingle();
	const d = data as DraftRow | null;
	if (!d?.payment_id || d.status !== "tercatat") return false;
	const { data: p } = await admin
		.from("payments")
		.select("event_id, payment_type")
		.eq("id", d.payment_id)
		.maybeSingle();
	if (!p?.event_id) return false;
	// Idempoten: mengembalikan dokumen yang sudah terbit saat posting.
	const issued = await issuePaymentDocs(p.event_id, d.payment_id, actorId);
	await tawarkanKeOwner(d, p.event_id, {
		paymentId: d.payment_id,
		docs: issued.docs,
		lunas: issued.lunas,
		sisaSesudah: issued.remaining,
		paymentType: p.payment_type as PaymentType,
		nominal: d.nominal ?? 0,
	});
	return issued.docs.length > 0;
}

/**
 * Dokumen pembayaran ditawarkan ke owner (Perlu persetujuan + Telegram) dengan
 * tujuan = pengirim bukti. Tidak pernah terkirim ke klien dari sini.
 */
async function tawarkanKeOwner(d: DraftRow, eventId: string, res: Posted) {
	const admin = createAdminClient();
	if (res.docs.length === 0) {
		await admin
			.from("payment_drafts")
			.update({
				kuitansi_status: "belum_disiapkan",
				kuitansi_catatan:
					"Kuitansi tidak terbit — terbitkan dari halaman pembayaran event.",
			})
			.eq("id", d.id);
		return;
	}
	await offerPaymentDocsToOwner(
		eventId,
		{
			docs: res.docs as Parameters<typeof offerPaymentDocsToOwner>[1]["docs"],
			lunas: res.lunas,
			remaining: res.sisaSesudah,
		},
		res.paymentType,
		res.nominal,
		d.client_wa,
	);
	await admin
		.from("payment_drafts")
		.update({ kuitansi_status: "ditawarkan_ke_owner", kuitansi_catatan: null })
		.eq("id", d.id);
}
