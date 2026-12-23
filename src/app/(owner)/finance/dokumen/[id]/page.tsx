import { notFound } from "next/navigation";
import {
	DocumentEditor,
	type EditorDoc,
	type LinkedEvent,
} from "@/components/documents/document-editor";
import { DocumentViewer } from "@/components/documents/document-viewer";
import { InvoicePaymentsPanel } from "@/components/documents/invoice-payments-panel";
import { Container } from "@/components/layout/container";
import { TopbarEntityPortal } from "@/components/layouts/topbar-entity-portal";
import { loadEditorData } from "@/lib/documents/editor-data";
import {
	discountFromEvent,
	itemsFromEvent,
	loadDocument,
	loadEventForPdfById,
} from "@/lib/documents/load";
import { loadPendingApprovals } from "@/lib/documents/pending-approval";
import { computeTotals } from "@/lib/documents/totals";
import type { BillToMode } from "@/lib/documents/types";
import { formatPhoneLocal } from "@/lib/format";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export default async function DocumentPage({
	params,
}: {
	params: Promise<{ id: string }>;
}) {
	const { id } = await params;
	const doc = await loadDocument(id);
	if (!doc) notFound();

	const supabase = await createClient();
	const [ev, pendingApproval] = await Promise.all([
		doc.event_id ? loadEventForPdfById(supabase, doc.event_id) : null,
		loadPendingApprovals(supabase, doc.id),
	]);
	const approval =
		pendingApproval.length > 0
			? {
					fromBot: doc.origin?.jenis === "wa_bot",
					catatan:
						typeof doc.origin?.catatan === "string" ? doc.origin.catatan : null,
				}
			: null;

	// Kuitansi / Nota Lunas / BAST = potret saat terbit — tidak diedit.
	if (doc.doc_type !== "quotation" && doc.doc_type !== "invoice") {
		// Nilai yang tertulis di dokumen, untuk pengingat e-meterai. BAST tanpa
		// nominal (dan tata letak tanda tangannya sendiri) → tanpa sakelar.
		let meteraiAmount: number | null = null;
		if (doc.doc_type === "receipt" && doc.payment_id) {
			const { data: pay } = await supabase
				.from("payments")
				.select("amount")
				.eq("id", doc.payment_id)
				.maybeSingle();
			meteraiAmount = Number(pay?.amount ?? 0);
		} else if (doc.doc_type === "nota_lunas") {
			meteraiAmount = computeTotals(doc.items, doc.discount, {
				enabled: doc.gross_up_enabled,
				ratePct: Number(doc.gross_up_rate),
			}).total;
		}
		return (
			<Container size="lg" className="space-y-3 pb-6">
				<TopbarEntityPortal name={doc.doc_number} />
				<DocumentViewer
					doc={doc}
					eventProjectId={ev?.project_id ?? null}
					approval={approval}
					meteraiAmount={meteraiAmount}
				/>
			</Container>
		);
	}

	const {
		packages,
		addons,
		signers,
		grossupRate,
		venues,
		vendors,
		bannerPricing,
	} = await loadEditorData();

	const initial: EditorDoc = {
		id: doc.id,
		doc_number: doc.doc_number,
		doc_type: doc.doc_type,
		status: doc.status,
		proposed_discount: doc.proposed_discount ?? null,
		dp_amount: doc.dp_amount ?? null,
		event_id: doc.event_id,
		source_document_id: doc.source_document_id,
		client: {
			name: doc.client.name ?? "",
			org: doc.client.org ?? "",
			attn: doc.client.attn ?? "",
			// Dokumen lama menyimpan nomor tanpa 0 di depan — rapikan saat dimuat.
			phone: doc.client.phone ? formatPhoneLocal(doc.client.phone) : "",
			email: doc.client.email ?? "",
			address: doc.client.address ?? "",
		},
		bill_to: ev
			? {
					mode: (ev.bill_to_mode ?? "auto") as BillToMode,
					name: ev.bill_to_name ?? "",
					attn: ev.bill_to_attn ?? "",
				}
			: null,
		event_info: {
			title: doc.event_info.title ?? "",
			date: doc.event_info.date ?? "",
			time: doc.event_info.time ?? "",
			venue: doc.event_info.venue ?? "",
			city: doc.event_info.city ?? "",
		},
		items: doc.items,
		discount: doc.discount,
		gross_up_enabled: doc.gross_up_enabled,
		gross_up_rate: Number(doc.gross_up_rate),
		meterai_enabled: Boolean(doc.meterai_enabled),
		gross_up_view: doc.gross_up_view ?? "tambah",
		deal: doc.deal ?? null,
		notes: doc.notes ?? "",
		terms: doc.terms ?? "",
		signer_id: doc.signer_id,
		signer_name: doc.signer_name ?? "",
		signer_position: doc.signer_position ?? "",
		issued_at: doc.issued_at,
		due_date: doc.due_date,
		valid_until: doc.valid_until,
	};

	const linkedEvent: LinkedEvent | null = ev
		? {
				id: ev.id,
				project_id: ev.project_id,
				client_name: ev.client_name,
				event_date: ev.event_date,
				event_title: ev.event_title,
				billToSource: {
					client_name: ev.client_name,
					client_org: ev.client_org,
					booker_name: ev.booker_name,
					event_category: ev.event_category,
					bill_to_mode: ev.bill_to_mode,
					bill_to_name: ev.bill_to_name,
					bill_to_attn: ev.bill_to_attn,
					client_wa: ev.client_wa,
					vendor_name: ev.vendor_name,
					vendor_pic_name: ev.vendor_pic_name,
					vendor_contact: ev.vendor_contact,
				},
				venue_name: ev.venue_name,
				billable_total: ev.billable_total,
				total_paid: ev.total_paid,
				remaining_balance: ev.remaining_balance,
				payment_status: "",
				fromEvent: {
					items: itemsFromEvent(ev),
					discount: discountFromEvent(ev),
					gross_up_enabled: ev.gross_up_pph_amount > 0,
				},
			}
		: null;

	return (
		<Container size="xl" className="space-y-3 pb-6">
			<TopbarEntityPortal name={doc.doc_number} />
			<DocumentEditor
				initial={initial}
				packages={packages}
				addons={addons}
				signers={signers}
				venues={venues}
				vendors={vendors}
				grossupRate={grossupRate}
				bannerPricing={bannerPricing}
				linkedEvent={linkedEvent}
				delivery={{
					at: doc.delivered_at ?? null,
					via: doc.delivered_via ?? null,
				}}
				approval={approval}
				paymentsPanel={
					doc.doc_type === "invoice" && doc.event_id ? (
						<InvoicePaymentsPanel eventId={doc.event_id} />
					) : doc.doc_type === "invoice" && doc.tambahan_event_id ? (
						// Invoice tambahan: pembayarannya dicatat di event asal.
						<InvoicePaymentsPanel eventId={doc.tambahan_event_id} />
					) : null
				}
			/>
		</Container>
	);
}
