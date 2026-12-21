"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { ensureVenue } from "@/lib/actions/venues";
import { getCurrentUser } from "@/lib/auth/get-user";
import { syncInboxFromDocument } from "@/lib/booking-inbox/client-docs";
import { defaultClientMessage } from "@/lib/documents/approval";
import { isDraftNumber } from "@/lib/documents/bot-invoice";
import {
	type InfoKurang,
	infoKurang,
	kalimatTanyaInfo,
	pasangKalimatTanya,
} from "@/lib/documents/info-kurang";
import {
	allocateNumber,
	findActiveDoc,
	getOrCreateInvoice,
	issuePaidDocCore,
	issueReceiptCore,
	linkInvoiceToEvent,
	resmikanNomor,
	syncDocClientsFromEvent,
} from "@/lib/documents/invoice";
import { loadDocument, loadEventForPdfById } from "@/lib/documents/load";
import { closePendingSends } from "@/lib/documents/pending-approval";
import {
	type InfoPenerima,
	infoPenerima,
	nomorPermintaanTerbuka,
} from "@/lib/documents/penerima";
import { sapaKlien } from "@/lib/documents/pesan-klien";
import { sendDocumentCore } from "@/lib/documents/send";
import {
	addDays,
	BILL_TO_MODES,
	DOC_STATUSES,
	type DocClient,
	defaultTerms,
	GROSS_UP_RATE_DEFAULT,
	GROSS_UP_VIEWS,
} from "@/lib/documents/types";
import { splitVenueRoom, venueWithRoom } from "@/lib/format";
import { createClient } from "@/lib/supabase/server";

type Supabase = Awaited<ReturnType<typeof createClient>>;

async function requireOwnerLevel() {
	const me = await getCurrentUser();
	if (!me) throw new Error("Unauthorized");
	if (me.profile.role !== "super_admin" && me.profile.role !== "owner") {
		throw new Error("Forbidden — owner-level only");
	}
	return me;
}

const nullishStr = (max: number) =>
	z
		.string()
		.trim()
		.max(max)
		.nullish()
		.transform((v) => (v ? v : null));

const ClientSchema = z.object({
	name: z.string().trim().min(1, "Nama klien wajib diisi").max(160),
	org: nullishStr(160),
	attn: nullishStr(160),
	phone: nullishStr(40),
	email: nullishStr(160),
	address: nullishStr(400),
});

const EventInfoSchema = z.object({
	title: nullishStr(160),
	date: nullishStr(10),
	time: nullishStr(80),
	venue: nullishStr(200),
	city: nullishStr(100),
});

const ItemSchema = z.object({
	name: z.string().trim().min(1, "Nama item kosong").max(200),
	includes: z.array(z.string().trim().max(200)).max(30).default([]),
	qty: z.coerce.number().min(0).max(9999),
	unit_price: z.coerce.number().int().min(0),
	package_id: z.string().uuid().nullish(),
	addon_id: z.string().uuid().nullish(),
	needs_admin_price: z.boolean().nullish(),
});

const DraftSchema = z.object({
	id: z.string().uuid().nullish(),
	doc_type: z.enum(["quotation", "invoice"]),
	event_id: z.string().uuid().nullish(),
	source_document_id: z.string().uuid().nullish(),
	client: ClientSchema,
	/** Dokumen tertaut event: pilihan "Ditujukan kepada" (disimpan di event). */
	bill_to: z
		.object({
			mode: z.enum(BILL_TO_MODES),
			name: nullishStr(160),
			attn: nullishStr(160),
		})
		.nullish(),
	event_info: EventInfoSchema,
	items: z.array(ItemSchema).min(1, "Minimal satu item").max(50),
	discount: z.coerce.number().int().min(0).default(0),
	dp_amount: z.coerce.number().int().min(1).nullish(),
	gross_up_enabled: z.boolean().default(false),
	gross_up_rate: z.coerce
		.number()
		.min(0)
		.max(99)
		.default(GROSS_UP_RATE_DEFAULT),
	meterai_enabled: z.boolean().default(false),
	gross_up_view: z.enum(GROSS_UP_VIEWS).default("tambah"),
	notes: nullishStr(2000),
	terms: nullishStr(4000),
	signer_id: z.string().uuid().nullish(),
	signer_name: nullishStr(120),
	signer_position: nullishStr(120),
	issued_at: z.iso.date("Tanggal terbit tidak valid"),
	due_date: nullishStr(10),
	valid_until: nullishStr(10),
	status: z.enum(DOC_STATUSES).default("draft"),
	/** Rincian kesepakatan (quotation / invoice DP) — lihat DocDeal. */
	deal: z
		.object({
			channel: z.enum(["direct", "vendor"]),
			vendor_name: nullishStr(120),
			vendor_pic_name: nullishStr(120),
			vendor_contact: nullishStr(40),
			vendor_commission_mode: z.enum(["commission", "upfront_cut"]).nullish(),
			vendor_commission_value_type: z.enum(["percent", "flat"]).nullish(),
			vendor_commission_value: z.coerce.number().min(0).nullish(),
			vendor_cut: z.coerce.number().int().min(0).nullish(),
			discount_type: nullishStr(40),
		})
		.nullish(),
	/** Usulan diskon agent; null = sudah diterapkan/diabaikan owner. */
	proposed_discount: z
		.object({
			persen: z.number().nullish(),
			nominal: z.number().nullish(),
			alasan: z.string().max(300),
		})
		.nullish(),
});

export type DocumentDraftInput = z.input<typeof DraftSchema>;

export type SaveDocumentResult =
	| { ok: true; id: string; doc_number: string }
	| { ok: false; error: string; fieldErrors?: Record<string, string[]> };

function revalidateDocs(projectId?: string | null) {
	revalidatePath("/finance/dokumen");
	revalidatePath("/billing");
	if (projectId) {
		revalidatePath(`/operations/${projectId}`);
		revalidatePath(`/operations/${projectId}/payments`);
	}
}

async function projectIdOf(supabase: Supabase, eventId: string | null) {
	if (!eventId) return null;
	const { data } = await supabase
		.from("events")
		.select("project_id")
		.eq("id", eventId)
		.maybeSingle();
	return (data?.project_id as string | undefined) ?? null;
}

/** Simpan draft editor (buat baru → alokasi nomor; ubah → nomor tetap). */
export async function saveDocument(
	input: DocumentDraftInput,
): Promise<SaveDocumentResult> {
	const me = await requireOwnerLevel();
	const parsed = DraftSchema.safeParse(input);
	if (!parsed.success) {
		const flat = parsed.error.flatten();
		return {
			ok: false,
			error:
				flat.formErrors[0] ??
				Object.values(flat.fieldErrors).flat()[0] ??
				"Data tidak valid",
			fieldErrors: flat.fieldErrors as Record<string, string[]>,
		};
	}
	const d = parsed.data;
	if (d.doc_type === "quotation" && d.event_id) {
		return { ok: false, error: "Quotation tidak tertaut ke event." };
	}

	const supabase = await createClient();
	// Venue quotation yang baru diketik masuk master venue (sama seperti form
	// booking), supaya bisa dipilih lagi berikutnya. Gagal tidak memblokir simpan.
	// Quotation & invoice DP (belum ada event) mengetik venue sendiri.
	if (!d.event_id && d.event_info.venue) {
		await ensureVenue({
			// Master venue = gedungnya saja; ruangan ("— Kayu Manis Room") tidak.
			name: splitVenueRoom(d.event_info.venue).venue_name,
			address: null,
			city: d.event_info.city,
			province: null,
			google_maps_url: null,
		}).catch(() => null);
	}
	const payload = {
		doc_type: d.doc_type,
		event_id: d.event_id ?? null,
		source_document_id: d.source_document_id ?? null,
		client: d.client,
		event_info: d.event_info,
		items: d.items,
		discount: d.discount,
		dp_amount: d.doc_type === "invoice" ? (d.dp_amount ?? null) : null,
		gross_up_enabled: d.gross_up_enabled,
		gross_up_rate: d.gross_up_rate,
		meterai_enabled: d.meterai_enabled,
		gross_up_view: d.gross_up_enabled ? d.gross_up_view : "tambah",
		notes: d.notes,
		terms: d.terms,
		signer_id: d.signer_id ?? null,
		signer_name: d.signer_name,
		signer_position: d.signer_position,
		issued_at: d.issued_at,
		due_date: d.due_date,
		valid_until: d.valid_until,
		status: d.status,
		// Dokumen tertaut event: rincian ada di event (form booking).
		deal: d.event_id ? null : (d.deal ?? null),
		// Hanya disentuh kalau editor mengirimnya (terapkan/abaikan usulan).
		...(d.proposed_discount !== undefined
			? { proposed_discount: d.proposed_discount }
			: {}),
	};

	try {
		if (d.id) {
			// Tanggal terbit diubah → tanggal di nomor ikut (QUO-TP-12-23092026 →
			// QUO-TP-12-25092026). Urutan dipertahankan dalam bulan yang sama;
			// pindah bulan = nomor urut baru di bulan itu (urutan reset per bulan).
			const { data: before } = await supabase
				.from("documents")
				.select("doc_number, issued_at")
				.eq("id", d.id)
				.single();
			let docNumber: string | undefined;
			// Nomor DRAF- (draft bot) belum punya tanggal; nomor resmi diberikan saat owner menyetujui.
			if (
				before &&
				before.issued_at !== d.issued_at &&
				!isDraftNumber(before.doc_number as string)
			) {
				docNumber =
					String(before.issued_at).slice(0, 7) === d.issued_at.slice(0, 7)
						? renumberDate(before.doc_number as string, d.issued_at)
						: await allocateNumber(supabase, d.doc_type, d.issued_at);
			}
			const { data, error } = await supabase
				.from("documents")
				.update(docNumber ? { ...payload, doc_number: docNumber } : payload)
				.eq("id", d.id)
				.select("id, doc_number")
				.single();
			if (error) return { ok: false, error: error.message };
			await syncEventDueDate(supabase, d);
			await syncEventBillTo(supabase, d);
			await syncInboxFromDocument(data.id as string);
			revalidateDocs(await projectIdOf(supabase, d.event_id ?? null));
			return {
				ok: true,
				id: data.id as string,
				doc_number: data.doc_number as string,
			};
		}

		const docNumber = await allocateNumber(supabase, d.doc_type, d.issued_at);
		const { data, error } = await supabase
			.from("documents")
			.insert({ ...payload, doc_number: docNumber, created_by: me.profile.id })
			.select("id, doc_number")
			.single();
		if (error) {
			if (error.code === "23505" && d.doc_type === "invoice") {
				return { ok: false, error: "Event ini sudah punya invoice aktif." };
			}
			return { ok: false, error: error.message };
		}
		await syncEventDueDate(supabase, d);
		await syncInboxFromDocument(data.id as string);
		revalidateDocs(await projectIdOf(supabase, d.event_id ?? null));
		return {
			ok: true,
			id: data.id as string,
			doc_number: data.doc_number as string,
		};
	} catch (e) {
		return {
			ok: false,
			error: e instanceof Error ? e.message : "Gagal menyimpan",
		};
	}
}

/**
 * "Ditujukan kepada" disimpan di event lalu disebar ke semua dokumen event itu
 * (invoice, nota, BAST, kuitansi) — satu pilihan, dokumen seragam.
 */
async function syncEventBillTo(
	supabase: Supabase,
	d: {
		event_id?: string | null;
		bill_to?: {
			mode: string;
			name?: string | null;
			attn?: string | null;
		} | null;
	},
) {
	if (!d.event_id || !d.bill_to) return;
	const custom = d.bill_to.mode === "custom";
	const { error } = await supabase
		.from("events")
		.update({
			bill_to_mode: d.bill_to.mode === "auto" ? null : d.bill_to.mode,
			bill_to_name: custom ? d.bill_to.name || null : null,
			bill_to_attn: custom ? d.bill_to.attn || null : null,
		})
		.eq("id", d.event_id);
	if (error)
		throw new Error(`Gagal menyimpan "Ditujukan kepada": ${error.message}`);
	await syncDocClientsFromEvent(supabase, d.event_id);
}

/** Ganti bagian tanggal (DDMMYYYY) di akhir nomor dokumen. */
function renumberDate(docNumber: string, issuedAt: string): string {
	const [y, m, dd] = issuedAt.split("-");
	return docNumber.replace(/\d{8}$/, `${dd}${m}${y}`);
}

/**
 * Jatuh tempo invoice yang tertaut = tenggat pelunasan event (satu sumber,
 * dibaca Billing & agent pengingat). Mengubah salah satunya mengubah keduanya.
 */
async function syncEventDueDate(
	supabase: Supabase,
	d: { doc_type: string; event_id?: string | null; due_date?: string | null },
) {
	if (d.doc_type !== "invoice" || !d.event_id || !d.due_date) return;
	await supabase
		.from("events")
		.update({ due_date: d.due_date })
		.eq("id", d.event_id);
}

export type LinkableEvent = {
	id: string;
	project_id: string;
	client_name: string;
	event_date: string;
};

/** Event yang belum punya invoice aktif — kandidat untuk ditautkan invoice DP. */
export async function listLinkableEvents(): Promise<LinkableEvent[]> {
	await requireOwnerLevel();
	const supabase = await createClient();
	const [{ data: events }, { data: linked }] = await Promise.all([
		supabase
			.from("events")
			.select("id, project_id, client_name, event_date")
			.is("deleted_at", null)
			.eq("is_migrated_legacy", false)
			.order("event_date", { ascending: false })
			.limit(200),
		supabase
			.from("documents")
			.select("event_id")
			.eq("doc_type", "invoice")
			.neq("status", "void")
			.not("event_id", "is", null),
	]);
	const taken = new Set((linked ?? []).map((d) => d.event_id as string));
	return ((events ?? []) as LinkableEvent[]).filter((e) => !taken.has(e.id));
}

/** Tautkan invoice DP ke event yang sudah ada (dari editor invoice). */
export async function linkInvoice(
	invoiceId: string,
	eventId: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
	await requireOwnerLevel();
	const supabase = await createClient();
	const res = await linkInvoiceToEvent(supabase, invoiceId, eventId);
	if (res.ok) {
		revalidateDocs(await projectIdOf(supabase, eventId));
		revalidatePath(`/finance/dokumen/${invoiceId}`);
	}
	return res;
}

export async function setDocumentStatus(
	id: string,
	status: (typeof DOC_STATUSES)[number],
): Promise<{ ok: true } | { ok: false; error: string }> {
	await requireOwnerLevel();
	const supabase = await createClient();
	const { data, error } = await supabase
		.from("documents")
		.update({ status })
		.eq("id", id)
		.select("event_id")
		.single();
	if (error) return { ok: false, error: error.message };
	revalidateDocs(await projectIdOf(supabase, data.event_id as string | null));
	return { ok: true };
}

/** Kuitansi / nota lunas (tidak lewat editor): sakelar ruang e-meterai. */
export async function setDocumentMeterai(
	id: string,
	enabled: boolean,
): Promise<{ ok: true } | { ok: false; error: string }> {
	await requireOwnerLevel();
	const supabase = await createClient();
	const { data, error } = await supabase
		.from("documents")
		.update({ meterai_enabled: enabled })
		.eq("id", id)
		.select("event_id")
		.single();
	if (error) return { ok: false, error: error.message };
	revalidateDocs(await projectIdOf(supabase, data.event_id as string | null));
	return { ok: true };
}

// ---------------------------------------------------------------------------
// Get-or-create per event / pembayaran
// ---------------------------------------------------------------------------

type IssueResult =
	| { ok: true; id: string; created: boolean; docNumber?: string }
	| { ok: false; error: string };

/** Invoice event: buka yang ada, atau buat dari data event. */
export async function ensureInvoiceForEvent(
	eventId: string,
): Promise<IssueResult> {
	const me = await requireOwnerLevel();
	const supabase = await createClient();
	const res = await getOrCreateInvoice(
		supabase,
		eventId,
		me.profile.id,
		todayISO(),
	);
	if (!res.ok) return res;
	if (res.created) revalidateDocs(res.projectId);
	return { ok: true, id: res.id, created: res.created };
}

/** Kuitansi untuk satu pembayaran — nomor tetap kalau diminta ulang. */
export async function issueReceipt(paymentId: string): Promise<IssueResult> {
	const me = await requireOwnerLevel();
	const supabase = await createClient();
	const res = await issueReceiptCore(
		supabase,
		paymentId,
		me.profile.id,
		todayISO(),
	);
	if (!res.ok) return res;
	if (res.created) revalidateDocs(res.projectId);
	return { ok: true, id: res.id, created: res.created };
}

async function issuePaidDoc(
	eventId: string,
	docType: "nota_lunas" | "bast",
): Promise<IssueResult> {
	const me = await requireOwnerLevel();
	const supabase = await createClient();
	const res = await issuePaidDocCore(
		supabase,
		eventId,
		docType,
		me.profile.id,
		todayISO(),
	);
	if (!res.ok) return res;
	if (res.created) revalidateDocs(res.projectId);
	return {
		ok: true,
		id: res.id,
		created: res.created,
		docNumber: res.docNumber,
	};
}

export async function issueNotaLunas(eventId: string) {
	return issuePaidDoc(eventId, "nota_lunas");
}
export async function issueBast(eventId: string) {
	return issuePaidDoc(eventId, "bast");
}

// ---------------------------------------------------------------------------
// Quotation ⇄ Invoice
// ---------------------------------------------------------------------------

/**
 * Quotation → invoice. Item/klien/gross-up disalin, quotation ditandai
 * Disetujui. Dua jalan:
 *   - eventId diisi (Deal dari createBooking): invoice tertaut event baru.
 *     Kalau quotation ini sudah pernah dijadikan invoice lepas, invoice itu
 *     yang DITAUTKAN (nomor tetap) — tidak dibuat dobel.
 *   - eventId null ("Jadikan invoice"): invoice lepas untuk menagih DP;
 *     booking dibuat belakangan dari panel invoice lepas (?fromInvoice).
 */
export async function createInvoiceFromQuotation(
	quotationId: string,
	eventId: string | null,
): Promise<IssueResult> {
	const me = await requireOwnerLevel();
	const supabase = await createClient();
	const q = await loadDocument(quotationId);
	if (!q || q.doc_type !== "quotation") {
		return { ok: false, error: "Quotation tidak ditemukan." };
	}
	if (eventId) {
		const existing = await findActiveDoc(supabase, eventId, "invoice");
		if (existing) return { ok: true, id: existing.id, created: false };
	}
	const { data: prior } = await supabase
		.from("documents")
		.select("id, event_id")
		.eq("source_document_id", q.id)
		.eq("doc_type", "invoice")
		.neq("status", "void")
		.order("created_at", { ascending: false })
		.limit(1)
		.maybeSingle();
	if (prior && !eventId) return { ok: true, id: prior.id, created: false };
	if (prior && eventId && !prior.event_id) {
		const res = await linkInvoiceToEvent(supabase, prior.id, eventId);
		if (!res.ok) return res;
		return { ok: true, id: prior.id, created: false };
	}

	let ev: {
		project_id: string | null;
		event_date: string | null;
		due_date: string | null;
	} | null = null;
	if (eventId) {
		const { data } = await supabase
			.from("events")
			.select("project_id, event_date, due_date")
			.eq("id", eventId)
			.maybeSingle();
		if (!data) return { ok: false, error: "Event tidak ditemukan." };
		ev = data;
	}
	const eventDate = ev ? ev.event_date : (q.event_info.date ?? null);

	try {
		const issuedAt = todayISO();
		const docNumber = await allocateNumber(supabase, "invoice", issuedAt);
		const { data, error } = await supabase
			.from("documents")
			.insert({
				doc_type: "invoice",
				doc_number: docNumber,
				event_id: eventId,
				source_document_id: q.id,
				client: q.client,
				// Invoice lepas belum punya event → info acara dari quotation.
				event_info: eventId ? {} : q.event_info,
				items: q.items,
				discount: q.discount,
				gross_up_enabled: q.gross_up_enabled,
				gross_up_rate: q.gross_up_rate,
				meterai_enabled: q.meterai_enabled ?? false,
				gross_up_view: q.gross_up_view ?? "tambah",
				deal: q.deal ?? null,
				notes: q.notes,
				terms: defaultTerms("invoice", q.gross_up_enabled),
				signer_id: q.signer_id,
				signer_name: q.signer_name,
				signer_position: q.signer_position,
				issued_at: issuedAt,
				// Tenggat pelunasan ikut event (form booking); cadangan H-1.
				due_date: ev?.due_date ?? (eventDate ? addDays(eventDate, -1) : null),
				status: eventId ? "sent" : "draft",
				created_by: me.profile.id,
			})
			.select("id")
			.single();
		if (error) return { ok: false, error: error.message };
		// Deal langsung ke event: samakan angka invoice dengan event.
		if (eventId) {
			const linked = await linkInvoiceToEvent(supabase, data.id, eventId);
			if (!linked.ok) return linked;
		}
		await supabase
			.from("documents")
			.update({ status: "accepted" })
			.eq("id", q.id);
		// Quotation sudah jadi invoice → keluar dari antrean persetujuan.
		await closePendingSends(q.id, "superseded", me.profile.id);
		await syncInboxFromDocument(data.id as string);
		revalidateDocs(ev?.project_id);
		return { ok: true, id: data.id as string, created: true };
	} catch (e) {
		return { ok: false, error: e instanceof Error ? e.message : "Gagal" };
	}
}

/** Salin isi dokumen menjadi quotation baru (dari invoice atau quotation lama). */
export async function copyAsQuotation(sourceId: string): Promise<IssueResult> {
	const me = await requireOwnerLevel();
	const supabase = await createClient();
	const src = await loadDocument(sourceId);
	if (!src) return { ok: false, error: "Dokumen tidak ditemukan." };

	let eventInfo = src.event_info;
	if (src.event_id) {
		const ev = await loadEventForPdfById(supabase, src.event_id);
		if (ev) {
			eventInfo = {
				date: ev.event_date,
				time: null,
				venue: venueWithRoom(ev.venue_name, ev.venue_room),
				city: ev.venue_city,
			};
		}
	}
	try {
		const issuedAt = todayISO();
		const docNumber = await allocateNumber(supabase, "quotation", issuedAt);
		const { data, error } = await supabase
			.from("documents")
			.insert({
				doc_type: "quotation",
				doc_number: docNumber,
				source_document_id: src.id,
				client: src.client,
				event_info: eventInfo,
				items: src.items,
				discount: src.discount,
				gross_up_enabled: src.gross_up_enabled,
				gross_up_rate: src.gross_up_rate,
				meterai_enabled: src.meterai_enabled ?? false,
				gross_up_view: src.gross_up_view ?? "tambah",
				deal: src.deal ?? null,
				notes: src.notes,
				terms: defaultTerms("quotation", src.gross_up_enabled),
				signer_id: src.signer_id,
				signer_name: src.signer_name,
				signer_position: src.signer_position,
				issued_at: issuedAt,
				valid_until: addDays(issuedAt, 7),
				status: "draft",
				created_by: me.profile.id,
			})
			.select("id")
			.single();
		if (error) return { ok: false, error: error.message };
		revalidateDocs();
		return { ok: true, id: data.id as string, created: true };
	} catch (e) {
		return { ok: false, error: e instanceof Error ? e.message : "Gagal" };
	}
}

// ---------------------------------------------------------------------------
// Pencarian klien (contacts + kontak bot WA + klien dokumen sebelumnya)
// ---------------------------------------------------------------------------

export type ClientSuggestion = DocClient & { source: string };

export async function searchClients(q: string): Promise<ClientSuggestion[]> {
	await requireOwnerLevel();
	const term = q.trim();
	if (term.length < 2) return [];
	const supabase = await createClient();
	const like = `%${term.replace(/[%_]/g, "")}%`;
	const [{ data: contacts }, { data: bot }, { data: docs }] = await Promise.all(
		[
			supabase
				.from("contacts")
				.select("name, phone, email, company_address, type")
				.eq("is_active", true)
				.ilike("name", like)
				.limit(6),
			supabase
				.from("whatsapp_bot_contacts")
				.select("name, phone, org_name")
				.or(`name.ilike.${like},org_name.ilike.${like}`)
				.limit(6),
			supabase
				.from("documents")
				.select("client")
				.or(`client->>name.ilike.${like},client->>org.ilike.${like}`)
				.order("created_at", { ascending: false })
				.limit(6),
		],
	);

	const out: ClientSuggestion[] = [];
	const seen = new Set<string>();
	const push = (c: ClientSuggestion) => {
		const key = `${c.name.toLowerCase()}|${c.phone ?? ""}`;
		if (!c.name || seen.has(key)) return;
		seen.add(key);
		out.push(c);
	};
	for (const d of docs ?? []) {
		const c = d.client as DocClient;
		push({ ...c, source: "Dokumen sebelumnya" });
	}
	for (const c of contacts ?? []) {
		push({
			name: c.name as string,
			org: null,
			phone: (c.phone as string | null) ?? null,
			email: (c.email as string | null) ?? null,
			address: (c.company_address as string | null) ?? null,
			source: "Kontak",
		});
	}
	for (const c of bot ?? []) {
		push({
			name: (c.name as string | null) ?? (c.org_name as string) ?? "",
			org: (c.org_name as string | null) ?? null,
			phone: (c.phone as string | null) ?? null,
			email: null,
			address: null,
			source: "WhatsApp",
		});
	}
	return out.slice(0, 10);
}

/** Hari ini di WIB (UTC+7) — dokumen yang terbit dini hari tidak mundur sehari. */
function todayISO() {
	return new Date(Date.now() + 7 * 3600_000).toISOString().slice(0, 10);
}

// ---------------------------------------------------------------------------
// Kirim ke klien (B1) & tanda terkirim manual (A4)
// ---------------------------------------------------------------------------

/** Pesan WA standar untuk dialog "Kirim ke klien via WA". */
export async function defaultSendMessage(id: string): Promise<{
	pesan: string;
	kurang: InfoKurang[];
	tanya: string[];
	kalimat: string;
}> {
	await requireOwnerLevel();
	const supabase = await createClient();
	const doc = await loadDocument(id);
	if (!doc) return { pesan: "", kurang: [], tanya: [], kalimat: "" };
	// Chip "Tanyakan sekalian" hanya untuk dokumen sebelum acara (quotation/invoice), bukan kuitansi/nota/BAST.
	const kurang =
		doc.doc_type === "quotation" || doc.doc_type === "invoice"
			? infoKurang(doc)
			: [];
	// Owner 4 Des (Magenta Organizer): sapaan jatuh ke "Kak" polos = belum tahu nama orang yang chat → chip "Nama Kakak" langsung dipilih.
	const tanya =
		kurang.some((k) => k.kunci === "nama") && sapaKlien(doc.client) === "Kak"
			? ["nama"]
			: [];
	const kalimat = kalimatTanyaInfo(
		kurang.filter((k) => tanya.includes(k.kunci)).map((k) => k.frasa),
	);
	const pesan = pasangKalimatTanya(
		await defaultClientMessage(supabase, doc),
		"",
		kalimat,
	);
	return { pesan, kurang, tanya, kalimat };
}

export type SendToClientResult =
	| { ok: true; status: "terkirim" | "gagal" | "antre"; message: string }
	| { ok: false; error: string };

/** Tombol editor "Kirim ke klien via WA" — owner sendiri yang menekan. */
export async function sendDocumentToClient(
	id: string,
	pesan: string,
	nomor?: string | null,
): Promise<SendToClientResult> {
	const me = await requireOwnerLevel();
	const supabase = await createClient();
	const res = await sendDocumentCore(
		supabase,
		{ documentId: id, pesan, nomor },
		{ actorId: me.profile.id, pollRounds: 6 },
	);
	if ("error" in res) return { ok: false, error: res.error };
	revalidatePath(`/finance/dokumen/${id}`);
	revalidatePath("/finance/dokumen");
	return {
		ok: true,
		status: res.status,
		message:
			res.status === "terkirim"
				? `${res.doc_number} terkirim ke klien.`
				: res.status === "gagal"
					? `Bot gagal mengirim: ${String(res.hasil ?? "")}`
					: "Bot belum memproses (mungkin reconnect). Perintah tetap di antrean.",
	};
}

/** Owner mengirim sendiri (WA pribadi/email) → catat sudah sampai ke klien. */
export async function markDeliveredManual(
	id: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
	const me = await requireOwnerLevel();
	const supabase = await createClient();
	const doc = await loadDocument(id);
	if (doc) await resmikanNomor(supabase, doc);
	const { error } = await supabase
		.from("documents")
		.update({ delivered_at: new Date().toISOString(), delivered_via: "manual" })
		.eq("id", id)
		.neq("status", "void");
	if (error) return { ok: false, error: error.message };
	await closePendingSends(id, "manual", me.profile.id);
	revalidatePath(`/finance/dokumen/${id}`);
	revalidatePath("/finance/dokumen");
	return { ok: true };
}

/** Editor "Setujui & beri nomor" untuk draft bot (DRAF-…): nomor resmi tanpa mengirim apa pun. */
export async function beriNomorResmi(
	id: string,
): Promise<{ ok: true; doc_number: string } | { ok: false; error: string }> {
	await requireOwnerLevel();
	const supabase = await createClient();
	const doc = await loadDocument(id);
	if (!doc) return { ok: false, error: "Dokumen tidak ditemukan." };
	try {
		const doc_number = await resmikanNomor(supabase, doc);
		revalidatePath(`/finance/dokumen/${id}`);
		revalidatePath("/finance/dokumen");
		return { ok: true, doc_number };
	} catch (e) {
		return { ok: false, error: e instanceof Error ? e.message : "Gagal" };
	}
}

/** "Abaikan" di antrean persetujuan: dokumen tidak perlu dikirim bot. */
export async function dismissSendApproval(id: string): Promise<{ ok: true }> {
	const me = await requireOwnerLevel();
	await closePendingSends(id, "dismissed", me.profile.id);
	revalidatePath(`/finance/dokumen/${id}`);
	revalidatePath("/finance/dokumen");
	return { ok: true };
}

/** "Abaikan semua" di Dokumen › Perlu persetujuan (Rama 21 Des). */
export async function dismissAllSendApprovals(
	ids: string[],
): Promise<{ ok: true; count: number }> {
	const me = await requireOwnerLevel();
	const valid = z.array(z.uuid()).max(200).parse(ids);
	// Berurutan: satu permintaan kirim bisa memuat beberapa dokumen sekaligus.
	for (const id of valid)
		await closePendingSends(id, "dismissed", me.profile.id);
	revalidatePath("/finance/dokumen");
	return { ok: true, count: valid.length };
}

/**
 * Penerima untuk dialog kirim (owner 25 Nov 2026): tujuan bawaan (permintaan
 * kirim → mis. pengirim bukti transfer, atau nomor di dokumen), pilihan lain
 * dari event, dan peringatan kalau bukan nomor klien.
 */
/** `nomorAwal` = tujuan bawaan dari pemanggil (mis. pengirim bukti transfer). */
export async function penerimaKirim(
	id: string,
	nomorAwal?: string | null,
): Promise<InfoPenerima> {
	await requireOwnerLevel();
	const supabase = await createClient();
	return infoPenerima(
		supabase,
		id,
		nomorAwal || (await nomorPermintaanTerbuka(supabase, id)),
	);
}

/**
 * "Samakan nomor" — nomor klien di dokumen ini dan dokumen aktif lain dari
 * event yang sama (yang masih memuat nomor lama) diganti nomor klien di
 * event. Owner yang memutuskan; tidak mengirim apa pun.
 */
export async function samakanNomorDokumen(
	id: string,
): Promise<{ ok: true; jumlah: number } | { ok: false; error: string }> {
	await requireOwnerLevel();
	const supabase = await createClient();
	const info = await infoPenerima(supabase, id);
	const beda = info.nomorDokumenBeda;
	if (!beda) return { ok: false, error: "Nomor di dokumen sudah sama." };
	const { data: doc } = await supabase
		.from("documents")
		.select("event_id")
		.eq("id", id)
		.maybeSingle();
	if (!doc?.event_id)
		return { ok: false, error: "Dokumen tidak tertaut event." };
	const { data: rows, error } = await supabase
		.from("documents")
		.select("id, client")
		.eq("event_id", doc.event_id as string)
		.neq("status", "void");
	if (error) return { ok: false, error: error.message };
	const tail = (n: string) => n.replace(/\D/g, "").slice(-9);
	const kena = (rows ?? []).filter(
		(r) =>
			tail(String((r.client as { phone?: string } | null)?.phone ?? "")) ===
			tail(beda.lama),
	);
	for (const r of kena) {
		const { error: upErr } = await supabase
			.from("documents")
			.update({
				client: { ...(r.client as object), phone: beda.baru },
			})
			.eq("id", r.id);
		if (upErr) return { ok: false, error: upErr.message };
	}
	revalidatePath(`/finance/dokumen/${id}`);
	revalidatePath("/finance/dokumen");
	return { ok: true, jumlah: kena.length };
}
