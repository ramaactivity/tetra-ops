/**
 * Draft invoice dari quotation yang diambil sebagian — keputusan Hermes t_386b9db7
 * (tetra-wa-bot docs/KEPUTUSAN-INVOICE-DARI-QUOTATION.md §2), owner 4 Des (kasus Hani:
 * quotation photobooth + backdrop custom, klien hanya ambil photobooth).
 *
 * Bagian murni (tanpa I/O): memilih quotation dasar, bentuk respons GET, dan rencana
 * invoice dengan aturan server §2b. Harga disalin dari baris quotation (bukan katalog),
 * potongan nominal tidak boleh dibawa ke invoice yang itemnya dibuang.
 */
import { z } from "zod";
import { computeTotals } from "./totals";
import type { DocClient, DocEventInfo, DocItem, DocumentRow } from "./types";

/** Nomor sementara draft bot. Nomor resmi INV-TP-… diberikan saat owner menyetujui (owner 4 Des). */
export const DRAFT_PREFIX = "DRAF-";
export const isDraftNumber = (n: string | null | undefined) =>
	Boolean(n?.startsWith(DRAFT_PREFIX));

type QuotationRow = Pick<
	DocumentRow,
	| "id"
	| "doc_number"
	| "status"
	| "client"
	| "event_info"
	| "items"
	| "discount"
	| "gross_up_enabled"
	| "gross_up_rate"
	| "notes"
	| "origin"
	| "delivered_at"
	| "created_at"
>;
type InvoiceRow = Pick<
	DocumentRow,
	"id" | "doc_number" | "status" | "delivered_at" | "source_document_id"
>;

const digits = (s: string | null | undefined) => (s ?? "").replace(/\D/g, "");
const waOf = (phone: string | null | undefined) => {
	const d = digits(phone);
	return d.startsWith("0")
		? `62${d.slice(1)}`
		: d.startsWith("8")
			? `62${d}`
			: d;
};

/** Quotation terbaru untuk kontak ini (nomor WA klien di dokumen atau JID asal bot); `doc` mengunci nomor dokumen. */
export function pilihQuotation(
	rows: QuotationRow[],
	q: { wa?: string | null; jid?: string | null; doc?: string | null },
): QuotationRow | null {
	const wa = waOf(q.wa);
	const cocok = rows
		.filter((r) => r.status !== "void")
		.filter((r) =>
			q.doc
				? r.doc_number === q.doc
				: (wa.length >= 9 && waOf(r.client?.phone) === wa) ||
					(Boolean(q.jid) && r.origin?.wa_jid === q.jid),
		);
	return (
		cocok.sort((a, b) => b.created_at.localeCompare(a.created_at))[0] ?? null
	);
}

/** Quotation boleh jadi dasar invoice: sudah sampai ke klien atau disetujui; draft belum disetujui owner. */
export const quotationSah = (
	q: Pick<QuotationRow, "status" | "delivered_at">,
) => q.status === "sent" || q.status === "accepted" || Boolean(q.delivered_at);

/** Invoice sudah resmi/terkirim → tidak direvisi otomatis. */
export const invoiceTerkunci = (i: InvoiceRow) =>
	!isDraftNumber(i.doc_number) ||
	i.status !== "draft" ||
	Boolean(i.delivered_at);

const jam = (t: string | null | undefined) => {
	const m = /^(\d{1,2})[:.](\d{2})/.exec(t ?? "");
	return m ? `${m[1].padStart(2, "0")}:${m[2]}` : null;
};
/** "17:00–21:00" (format quotation) → jam mulai/selesai. */
function pecahJam(time: string | null | undefined) {
	const [a, b] = (time ?? "").split(/[–-]/);
	return { jam_mulai: jam(a), jam_selesai: jam(b) };
}

export function quotationView(q: QuotationRow, invoice: InvoiceRow | null) {
	const t = computeTotals(q.items, q.discount, {
		enabled: q.gross_up_enabled,
		ratePct: q.gross_up_rate,
	});
	return {
		doc_number: q.doc_number,
		status: quotationSah(q) ? "terkirim" : "draft",
		dibuat: q.created_at.slice(0, 10),
		klien: {
			nama: q.client?.name ?? null,
			attn: q.client?.attn ?? null,
			wa: waOf(q.client?.phone) || null,
			email: q.client?.email ?? null,
		},
		acara: {
			judul: q.event_info?.title ?? null,
			tanggal: q.event_info?.date ?? null,
			...pecahJam(q.event_info?.time),
			venue: q.event_info?.venue ?? null,
			kota: q.event_info?.city ?? null,
		},
		items: q.items.map((i, index) => ({
			index,
			nama: i.name,
			qty: i.qty,
			harga_satuan: i.unit_price,
			subtotal: Math.round(i.qty * i.unit_price),
		})),
		// documents.discount selalu nominal (Rp): diskon persen tidak disimpan terpisah.
		potongan_nominal: t.discount > 0 ? t.discount : null,
		gross_up: q.gross_up_enabled,
		total: t.total,
		invoice: invoice
			? {
					doc_number: invoice.doc_number,
					status: invoiceTerkunci(invoice) ? "terkirim" : "draft",
				}
			: null,
	};
}

const s = (max: number) => z.string().trim().max(max).nullish();
export const BotInvoiceSchema = z
	.object({
		quotation: z.string().trim().min(3).max(60),
		simpan: z.array(z.number().int().min(0)).max(50),
		perubahan: z
			.object({
				acara: z
					.object({
						judul: s(160),
						tanggal: z.iso.date().nullish(),
						jam_mulai: s(5),
						jam_selesai: s(5),
						venue: s(200),
						kota: s(100),
						jumlah_tamu: z.number().int().min(1).max(100000).nullish(),
					})
					.strict()
					.nullish(),
				klien: z
					.object({ nama: s(160), attn: s(160), email: s(160) })
					.strict()
					.nullish(),
				catatan: s(500),
			})
			.strict()
			.nullish(),
		dp: z
			.object({
				nominal: z.number().int().min(1).nullish(),
				sumber: z.enum(["admin", "minimum_faq"]).nullish(),
			})
			.nullish(),
		gross_up: z.boolean().nullish(),
		external_id: z.string().trim().min(3).max(200),
		sumber: z.object({ jenis: z.literal("wa_bot"), wa_jid: s(200) }),
	})
	// Item di luar quotation tidak punya harga yang disepakati (§2b.5): field asing ditolak.
	.strict();
export type BotInvoiceRequest = z.output<typeof BotInvoiceSchema>;

export type RencanaInvoice =
	| {
			ok: true;
			items: DocItem[];
			dibuang: string[];
			discount: number;
			client: DocClient;
			event_info: DocEventInfo;
			notes: string | null;
			/** Catatan bot untuk owner — ke origin, tidak dicetak (23 Des). */
			catatan_bot: string | null;
			dp_amount: number | null;
			total: number;
			tbc: string[];
	  }
	| { ok: false; status: 409 | 422; alasan: string };

/** Aturan server §2b.1–5 + detail terbaru dari chat (§3.4: field kosong tetap dari quotation). */
export function rencanaInvoice(
	q: QuotationRow,
	r: BotInvoiceRequest,
): RencanaInvoice {
	if (!quotationSah(q))
		return { ok: false, status: 409, alasan: "quotation masih draft" };
	const simpan = [...new Set(r.simpan)].sort((a, b) => a - b);
	if (!simpan.length)
		return { ok: false, status: 422, alasan: "tidak ada item" };
	if (simpan.some((i) => i >= q.items.length))
		return { ok: false, status: 422, alasan: "index item di luar quotation" };
	if (r.gross_up != null && r.gross_up !== q.gross_up_enabled)
		return { ok: false, status: 422, alasan: "pajak berbeda dari quotation" };
	const semua = simpan.length === q.items.length;
	if (q.discount > 0 && !semua)
		return {
			ok: false,
			status: 422,
			alasan: "potongan nominal / harga kesepakatan paket penuh",
		};
	const items = simpan.map((i) => ({ ...q.items[i] }));
	const dibuang = q.items
		.filter((_, i) => !simpan.includes(i))
		.map((i) => i.name);
	const p = r.perubahan ?? {};
	const a = p.acara ?? {};
	const k = p.klien ?? {};
	const pakai = <T>(baru: T | null | undefined, lama: T | null | undefined) =>
		baru ?? lama ?? null;
	const lamaJam = pecahJam(q.event_info?.time);
	const mulai = pakai(jam(a.jam_mulai), lamaJam.jam_mulai);
	const selesai = pakai(jam(a.jam_selesai), lamaJam.jam_selesai);
	const client: DocClient = {
		...q.client,
		name: pakai(k.nama, q.client.name) ?? q.client.name,
		attn: pakai(k.attn, q.client.attn),
		email: pakai(k.email, q.client.email),
	};
	const event_info: DocEventInfo = {
		title: pakai(a.judul, q.event_info?.title),
		date: pakai(a.tanggal, q.event_info?.date),
		time: [mulai, selesai].filter(Boolean).join("–") || null,
		venue: pakai(a.venue, q.event_info?.venue),
		city: pakai(a.kota, q.event_info?.city),
	};
	const notes =
		[q.notes, a.jumlah_tamu ? `Perkiraan tamu: ${a.jumlah_tamu} orang` : null]
			.filter(Boolean)
			.join("\n") || null;
	const discount = semua ? q.discount : 0;
	const total = computeTotals(items, discount, {
		enabled: q.gross_up_enabled,
		ratePct: q.gross_up_rate,
	}).total;
	const dp = r.dp?.nominal ?? null;
	const tbc = [
		!event_info.date && "tanggal",
		!event_info.time && "jam",
		!(event_info.venue || event_info.city) && "lokasi",
		!event_info.title && "nama acara",
		!client.attn && "u.p.",
	].filter((x): x is string => Boolean(x));
	return {
		ok: true,
		items,
		dibuang,
		discount,
		client,
		event_info,
		notes,
		catatan_bot: p.catatan || null,
		// Uang muka melebihi total = salah ketik/salah tangkap → tidak dicetak, owner mengisi.
		dp_amount: dp && dp < total ? dp : null,
		total,
		tbc,
	};
}
