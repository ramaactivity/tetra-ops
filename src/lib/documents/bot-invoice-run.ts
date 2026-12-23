import "server-only";
import { randomBytes } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { syncInboxFromDocument } from "@/lib/booking-inbox/client-docs";
import { todayWIB } from "@/lib/dates";
import { formatDateID, formatRupiah } from "@/lib/format";
import { tgEscape } from "@/lib/telegram/client";
import { editorUrl, offerSendToOwner } from "./approval";
import {
	BotInvoiceSchema,
	DRAFT_PREFIX,
	invoiceTerkunci,
	pilihQuotation,
	quotationView,
	rencanaInvoice,
} from "./bot-invoice";
import { closePendingSends } from "./pending-approval";
import { addDays, type DocumentRow, defaultTerms } from "./types";

type Res = { status: number; body: Record<string, unknown> };
const QUO_COLS =
	"id, doc_number, status, client, event_info, items, discount, gross_up_enabled, gross_up_rate, notes, origin, delivered_at, created_at, signer_id, signer_name, signer_position";
const INV_COLS = "id, doc_number, status, delivered_at, source_document_id";

async function invoiceDari(supabase: SupabaseClient, quotationId: string) {
	const { data } = await supabase
		.from("documents")
		.select(INV_COLS)
		.eq("source_document_id", quotationId)
		.eq("doc_type", "invoice")
		.neq("status", "void")
		.order("created_at", { ascending: false })
		.limit(1)
		.maybeSingle();
	return data as Parameters<typeof quotationView>[1];
}

/** GET /api/bot/quotation?wa=&doc= — quotation dasar invoice (keputusan Hermes §2a). */
export async function bacaQuotationBot(
	supabase: SupabaseClient,
	q: { wa: string | null; jid: string | null; doc: string | null },
): Promise<Res> {
	if (!q.doc && !q.jid && (q.wa ?? "").replace(/\D/g, "").length < 9)
		return { status: 400, body: { alasan: "wa/doc wajib" } };
	// ponytail: nomor WA tersimpan di jsonb dengan format bebas → saring 300 quotation terbaru di JS; indeks kolom kalau lambat.
	const { data, error } = await supabase
		.from("documents")
		.select(QUO_COLS)
		.eq("doc_type", "quotation")
		.neq("status", "void")
		.order("created_at", { ascending: false })
		.limit(300);
	if (error) return { status: 500, body: { error: error.message } };
	const quo = pilihQuotation(
		(data ?? []) as unknown as Parameters<typeof pilihQuotation>[0],
		q,
	);
	if (!quo) return { status: 404, body: { alasan: "belum ada quotation" } };
	return {
		status: 200,
		body: quotationView(quo, await invoiceDari(supabase, quo.id)),
	};
}

function ringkas(
	docNumber: string,
	r: Extract<ReturnType<typeof rencanaInvoice>, { ok: true }>,
	baru: boolean,
) {
	return {
		doc_number: docNumber,
		status: "draft",
		diperbarui: !baru,
		total: r.total,
		dp: r.dp_amount,
		sisa: r.dp_amount ? r.total - r.dp_amount : r.total,
		items: r.items.map((i) => i.name),
		dibuang: r.dibuang,
		tbc: r.tbc,
	};
}

function kartuOwner(
	docNumber: string,
	quoNumber: string,
	r: Extract<ReturnType<typeof rencanaInvoice>, { ok: true }>,
	baru: boolean,
) {
	const a = r.event_info;
	return [
		`🧾 <b>Draft invoice ${tgEscape(docNumber)}</b> dari bot WA${baru ? "" : " (diperbarui)"}`,
		`Dari ${tgEscape(quoNumber)}${r.dibuang.length ? ` · tanpa ${tgEscape(r.dibuang.join(", "))}` : ""}`,
		"",
		`👤 ${tgEscape(r.client.name)}${r.client.attn ? ` · u.p. ${tgEscape(r.client.attn)}` : ""}`,
		`🎉 ${tgEscape([a.title, a.date ? formatDateID(a.date) : "tanggal ?", a.time, a.venue ?? a.city].filter(Boolean).join(" · "))}`,
		`💰 Total ${formatRupiah(r.total)}${r.dp_amount ? ` · Uang muka ${formatRupiah(r.dp_amount)}` : " · uang muka belum diisi"}`,
		r.tbc.length ? `⚠️ Belum ada: ${tgEscape(r.tbc.join(", "))}` : "",
		"",
		"Nomor resmi INV diberikan saat disetujui (kirim / “Setujui & beri nomor” di editor).",
	]
		.filter((l, i, arr) => l || arr[i - 1])
		.join("\n");
}

/** POST /api/bot/invoice — buat/perbarui draft invoice dari quotation (keputusan Hermes §2b). */
export async function buatDraftInvoiceBot(
	supabase: SupabaseClient,
	json: unknown,
): Promise<Res> {
	const parsed = BotInvoiceSchema.safeParse(json);
	if (!parsed.success)
		return {
			status: 400,
			body: { alasan: "body tidak valid", issues: parsed.error.issues },
		};
	const req = parsed.data;

	const { data: ex } = await supabase
		.from("documents")
		.select("id, doc_number")
		.eq("external_id", req.external_id)
		.maybeSingle();
	if (ex)
		return {
			status: 200,
			body: {
				doc_number: ex.doc_number,
				status: "sudah_ada",
				url_editor: editorUrl(ex.id),
			},
		};

	const { data: qd } = await supabase
		.from("documents")
		.select(QUO_COLS)
		.eq("doc_type", "quotation")
		.eq("doc_number", req.quotation)
		.neq("status", "void")
		.maybeSingle();
	const q = qd as unknown as
		| (Parameters<typeof rencanaInvoice>[0] &
				Pick<DocumentRow, "signer_id" | "signer_name" | "signer_position">)
		| null;
	if (!q) return { status: 404, body: { alasan: "belum ada quotation" } };

	const prior = await invoiceDari(supabase, q.id);
	if (prior && invoiceTerkunci(prior))
		return {
			status: 409,
			body: { alasan: "invoice sudah terkirim", doc_number: prior.doc_number },
		};

	const r = rencanaInvoice(q, req);
	if (!r.ok) return { status: r.status, body: { alasan: r.alasan } };

	const fields = {
		client: r.client,
		event_info: r.event_info,
		items: r.items,
		discount: r.discount,
		dp_amount: r.dp_amount,
		gross_up_enabled: q.gross_up_enabled,
		gross_up_rate: q.gross_up_rate,
		notes: r.notes,
		due_date: r.event_info.date ? addDays(r.event_info.date, -1) : null,
		origin: {
			jenis: "wa_bot",
			wa_jid: req.sumber.wa_jid ?? null,
			dp_sumber: req.dp?.sumber ?? null,
			catatan: r.catatan_bot,
		},
		external_id: req.external_id,
	};

	let id: string;
	let docNumber: string;
	if (prior) {
		const { error } = await supabase
			.from("documents")
			.update(fields)
			.eq("id", prior.id);
		if (error) return { status: 500, body: { error: error.message } };
		id = prior.id;
		docNumber = prior.doc_number;
		// Kartu lama memuat isi lama → diganti kartu baru.
		await closePendingSends(id, "superseded", null);
	} else {
		docNumber = `${DRAFT_PREFIX}INV-${randomBytes(3).toString("hex").toUpperCase()}`;
		const { data, error } = await supabase
			.from("documents")
			.insert({
				...fields,
				doc_type: "invoice",
				doc_number: docNumber,
				event_id: null,
				source_document_id: q.id,
				terms: defaultTerms("invoice", q.gross_up_enabled),
				signer_id: q.signer_id,
				signer_name: q.signer_name,
				signer_position: q.signer_position,
				issued_at: todayWIB(),
				status: "draft",
				created_by: null,
			})
			.select("id")
			.single();
		if (error) {
			// Balapan dua panggilan bot dengan external_id sama → yang kedua membaca hasil pertama.
			if (error.code === "23505") return buatDraftInvoiceBot(supabase, json);
			return { status: 500, body: { error: error.message } };
		}
		id = data.id as string;
	}
	await syncInboxFromDocument(id);
	await offerSendToOwner(supabase, {
		documentIds: [id],
		headerHtml: kartuOwner(docNumber, q.doc_number, r, !prior),
	});
	return {
		status: prior ? 200 : 201,
		body: { ...ringkas(docNumber, r, !prior), url_editor: editorUrl(id) },
	};
}
