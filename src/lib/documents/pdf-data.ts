/**
 * View-model PDF: satu bentuk data untuk semua jenis dokumen. Dibangun dari
 * baris `documents` + konteks (event, pembayaran, penanda tangan, rekening).
 * Murni (tanpa I/O) supaya bisa dipakai route unduh DAN preview draft.
 */

import { portalBase } from "@/lib/app-url";
import { venueWithRoom } from "@/lib/format";
import type { EventForPdf } from "@/lib/pdf/event-data";
import { buildDeliverables } from "@/lib/pdf/event-data";
import { bisaBukaDashboard } from "@/lib/portal/core";
import {
	formatScheduleInline,
	hasBreak,
	parseSegments,
} from "@/lib/schedule/segments";
import type { BrandKey } from "./brand";
import { computeTotals, type DocTotals, grossedItems } from "./totals";
import type {
	DocClient,
	DocItem,
	DocType,
	DocumentRow,
	DocumentSigner,
	GrossUpView,
} from "./types";
import { defaultTerms } from "./types";

export type PdfPaymentLine = {
	date: string;
	type: string;
	amount: number;
	ref: string;
	bank: string | null;
};

export type PdfDocData = {
	/** Merek kop & teks (DR-067). Kosong = Tetra Photobooth. */
	brand?: BrandKey;
	docType: DocType;
	docNumber: string;
	/** Nomor invoice event — "Referensi" di kuitansi, nota lunas & BAST. */
	refNumber: string | null;
	issuedAt: string;
	dueDate: string | null;
	validUntil: string | null;
	client: DocClient;
	event: {
		projectId: string | null;
		title: string | null;
		date: string | null;
		time: string | null;
		venue: string | null;
		address: string | null;
		city: string | null;
	};
	items: DocItem[];
	totals: DocTotals;
	grossUpRate: number;
	/**
	 * Cara tampil gross-up. Selain "tambah", `items`/`totals.subtotal`/
	 * `totals.discount` sudah bruto; "potong" → `totals.total` = netto (yang
	 * ditransfer klien), "lebur" → `totals.total` = bruto.
	 */
	grossUpView?: GrossUpView;
	/** Invoice & Nota Lunas: angka bayar live dari event. */
	payment: {
		totalPaid: number;
		remaining: number;
		history: PdfPaymentLine[];
	} | null;
	/** Invoice yang belum dibayar sama sekali: uang muka yang ditagih dulu (owner 4 Des). */
	uangMuka: number | null;
	/** Kuitansi: satu pembayaran. */
	receipt: {
		amount: number;
		paymentType: string;
		date: string;
		bank: string | null;
		paidBefore: number;
		remainingAfter: number;
		billable: number;
		/** Pemilik rekening pengirim (DR-055) → "transfer dari rek. a.n. …". */
		transferFrom: string | null;
	} | null;
	/** BAST */
	bast: {
		deliverables: Array<{ label: string; quantity: number; notes?: string }>;
		crewLead: string | null;
		picName: string | null;
	} | null;
	bank: {
		bankName: string;
		accountHolder: string;
		accountNumber: string | null;
	} | null;
	notes: string | null;
	terms: string | null;
	signer: { name: string; position: string; signatureData: string | null };
	/** Ruang e-meterai di kiri tanda tangan (documents.meterai_enabled). */
	meterai?: boolean;
	/** Dashboard klien (DR-091 P2 #12) — hanya dokumen tertaut event, selain quotation. */
	portalUrl: string | null;
};

export type PdfBuildContext = {
	event: EventForPdf | null;
	payments: PdfPaymentLine[];
	receiptPayment: {
		amount: number;
		payment_type: string;
		payment_date: string;
		bank: string | null;
		/** total terbayar SETELAH pembayaran ini (termasuk) */
		paidThrough: number;
		/** payments.sender_name — pemilik rekening pengirim. */
		sender?: string | null;
	} | null;
	signer: Pick<DocumentSigner, "name" | "position" | "signature_data"> | null;
	/** Nomor invoice aktif event ini (untuk referensi dokumen turunan). */
	invoiceNumber?: string | null;
	bank: {
		bank_name: string;
		account_holder: string | null;
		account_name: string;
		account_number: string | null;
	} | null;
};

export const PAYMENT_TYPE_LABEL_PDF: Record<string, string> = {
	dp: "DP",
	partial: "Cicilan",
	pelunasan: "Pelunasan",
};

/** Jam acara dari event: "Setup 08:00 · 10:00–14:00" (multi-sesi ikut). */
export function eventTimeLabel(ev: EventForPdf): string | null {
	const segments = parseSegments(ev.session_segments);
	const t = (s: string | null) => (s ? s.slice(0, 5) : null);
	const session = hasBreak(segments)
		? formatScheduleInline(ev.start_time, ev.end_time, segments)
		: t(ev.start_time) && t(ev.end_time)
			? `${t(ev.start_time)}–${t(ev.end_time)}`
			: (t(ev.start_time) ?? null);
	const parts = [
		t(ev.setup_time) ? `Setup ${t(ev.setup_time)}` : null,
		session,
	].filter(Boolean);
	return parts.length ? parts.join(" · ") : null;
}

export function buildPdfData(
	doc: Omit<DocumentRow, "id" | "created_at" | "updated_at">,
	ctx: PdfBuildContext,
): PdfDocData {
	const ev = ctx.event;
	const gross = computeTotals(doc.items, doc.discount, {
		enabled: doc.gross_up_enabled,
		ratePct: doc.gross_up_rate,
	});
	// Selain "tambah": harga ditulis bruto (lihat GROSS_UP_VIEWS).
	const gView: GrossUpView =
		gross.grossUp > 0 ? (doc.gross_up_view ?? "tambah") : "tambah";
	const view = gView !== "tambah" ? grossedItems(doc.items, gross) : null;
	const items = view ? view.items : doc.items;
	const totals: DocTotals = view
		? {
				subtotal: gross.total + view.discount,
				discount: view.discount,
				net: gross.net,
				grossUp: gross.grossUp,
				total: gView === "potong" ? gross.net : gross.total,
			}
		: gross;

	const eventBlock = ev
		? {
				projectId: ev.project_id,
				title: ev.event_title,
				date: ev.event_date,
				time: eventTimeLabel(ev),
				venue: venueWithRoom(ev.venue_name, ev.venue_room) || null,
				address: ev.venue_address,
				city: ev.venue_city,
			}
		: {
				projectId: null,
				title: doc.event_info.title ?? null,
				date: doc.event_info.date ?? null,
				time: doc.event_info.time ?? null,
				venue: doc.event_info.venue ?? null,
				address: null,
				city: doc.event_info.city ?? null,
			};

	// Tampilan "Dipotong klien" sudah mengurangkan PPh di Total → riwayat &
	// "Sudah dibayar" cukup uang yang masuk, supaya tidak terhitung dua kali.
	const pphInTotal = gView === "potong" ? (ev?.pph_dipotong ?? 0) : 0;
	const totalPaid = (ev?.total_paid ?? 0) - pphInTotal;
	const payment =
		ev && (doc.doc_type === "invoice" || doc.doc_type === "nota_lunas")
			? {
					totalPaid,
					// Sisa dihitung terhadap total dokumen supaya PDF konsisten
					// dengan dirinya sendiri; editor memperingatkan bila total
					// dokumen ≠ tagihan event.
					remaining: Math.max(0, totals.total - totalPaid),
					history: pphInTotal
						? ctx.payments.filter((p) => p.type !== "pph")
						: ctx.payments,
				}
			: null;

	const rp = ctx.receiptPayment;
	const receipt =
		doc.doc_type === "receipt" && rp
			? {
					amount: rp.amount,
					paymentType:
						PAYMENT_TYPE_LABEL_PDF[rp.payment_type] ?? rp.payment_type,
					date: rp.payment_date,
					bank: rp.bank,
					paidBefore: Math.max(0, rp.paidThrough - rp.amount),
					billable: ev?.billable_total ?? totals.total,
					remainingAfter: Math.max(
						0,
						(ev?.billable_total ?? totals.total) -
							rp.paidThrough -
							// PPh dipotong klien (DR-115) yang tercatat s/d tanggal ini.
							(ev?.pph_dipotong &&
							(ev.pph_dipotong_date ?? "") <= rp.payment_date
								? ev.pph_dipotong
								: 0),
					),
					transferFrom: rp.sender ?? null,
				}
			: null;

	const bast =
		doc.doc_type === "bast" && ev
			? {
					deliverables: buildDeliverables(ev),
					crewLead: ev.crew_lead?.full_name ?? null,
					picName: ev.pic_contact?.name ?? ev.pic_name ?? doc.client.name,
				}
			: null;

	return {
		docType: doc.doc_type,
		docNumber: doc.doc_number,
		refNumber: doc.doc_type === "invoice" ? null : (ctx.invoiceNumber ?? null),
		issuedAt: doc.issued_at,
		// Kuitansi tidak menyimpan jatuh tempo sendiri → pakai tenggat event.
		dueDate: doc.due_date ?? ev?.due_date ?? null,
		validUntil: doc.valid_until,
		client: doc.client,
		event: eventBlock,
		items,
		totals,
		grossUpRate: doc.gross_up_rate,
		grossUpView: gView,
		payment,
		uangMuka:
			doc.doc_type === "invoice" &&
			doc.dp_amount &&
			doc.dp_amount < totals.total &&
			totalPaid === 0
				? doc.dp_amount
				: null,
		receipt,
		bast,
		bank: ctx.bank
			? {
					bankName: ctx.bank.bank_name,
					accountHolder: ctx.bank.account_holder ?? ctx.bank.account_name,
					accountNumber: ctx.bank.account_number,
				}
			: null,
		notes: doc.notes,
		// Kuitansi & nota lunas tak punya S&K sendiri → pakai S&K invoice
		// (sama dengan referensi desain Swiss). BAST tetap tanpa ketentuan.
		terms:
			(doc.doc_type === "receipt" || doc.doc_type === "nota_lunas") &&
			!doc.terms?.trim()
				? defaultTerms("invoice", doc.gross_up_enabled)
				: (doc.terms ?? defaultTerms(doc.doc_type, doc.gross_up_enabled)),
		signer: {
			name: doc.signer_name ?? ctx.signer?.name ?? "Tetra Photobooth",
			position: doc.signer_position ?? ctx.signer?.position ?? "Owner",
			signatureData: ctx.signer?.signature_data ?? null,
		},
		meterai: Boolean(doc.meterai_enabled),
		// Hanya kalau penerima dokumen = nomor klien utama; WO/PIC login dapat dashboard kosong (DR-087).
		portalUrl:
			ev &&
			doc.doc_type !== "quotation" &&
			bisaBukaDashboard(ev, doc.client.phone)
				? `${portalBase()}/akun`
				: null,
	};
}
