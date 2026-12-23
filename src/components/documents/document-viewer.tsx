"use client";

import {
	Download,
	ExternalLink,
	FileText,
	MessageCircle,
	X,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { useConfirm } from "@/components/ui/confirm-dialog";
import Link from "@/components/ui/intent-link";
import { toast } from "@/components/ui/toaster";
import { setDocumentMeterai, setDocumentStatus } from "@/lib/actions/documents";
import { teksDokumen } from "@/lib/documents/pesan-klien";
import {
	DOC_TYPE_LABEL,
	type DocumentRow,
	pendingAdminItems,
} from "@/lib/documents/types";
import { formatDateID } from "@/lib/format";
import { whatsappUrl } from "@/lib/whatsapp";
import { DocStatusBadge } from "./document-status-badge";
import { MeteraiToggle } from "./meterai-toggle";
import {
	ApprovalBanner,
	DeliveredInfo,
	SendToClientButton,
} from "./send-to-client";

/**
 * Dokumen turunan (kuitansi / nota lunas / BAST) tidak diedit — isinya
 * potret event & pembayaran saat terbit. Halaman ini cuma: lihat, unduh,
 * kirim WA, batalkan.
 */
export function DocumentViewer({
	doc,
	eventProjectId,
	approval,
	meteraiAmount = null,
}: {
	doc: DocumentRow;
	eventProjectId: string | null;
	/** Nilai di dokumen (kuitansi/nota lunas) → sakelar e-meterai; null = tanpa. */
	meteraiAmount?: number | null;
	/** Ada permintaan kirim yang menunggu persetujuan owner. */
	approval?: { fromBot: boolean; catatan?: string | null } | null;
}) {
	const router = useRouter();
	const confirm = useConfirm();
	const [pending, start] = useTransition();
	const label = DOC_TYPE_LABEL[doc.doc_type];
	const pdf = `/api/pdf/document/${doc.id}`;
	const [meterai, setMeterai] = useState(Boolean(doc.meterai_enabled));

	function toggleMeterai(next: boolean) {
		setMeterai(next);
		start(async () => {
			const res = await setDocumentMeterai(doc.id, next);
			if (!res.ok) {
				setMeterai(!next);
				toast.error(res.error);
				return;
			}
			toast.success(
				next ? "Ruang e-meterai ditambahkan" : "Ruang e-meterai dihapus",
			);
		});
	}

	function sendWa() {
		const msg = teksDokumen({
			client: doc.client,
			jenis: label,
			tanggalAcara: doc.event_info?.date
				? formatDateID(doc.event_info.date)
				: null,
		});
		window.open(`${pdf}?download=1`, "_blank");
		if (doc.client.phone)
			window.open(whatsappUrl(doc.client.phone, msg), "_blank");
		else toast.info("Nomor WA klien kosong — PDF diunduh.");
	}

	async function voidDoc() {
		const ok = await confirm({
			title: `Batalkan ${label.toLowerCase()} ini?`,
			description: `Nomor ${doc.doc_number} tetap tercatat. Kalau dibuat ulang nanti, nomornya baru.`,
			confirmLabel: "Batalkan",
			variant: "destructive",
		});
		if (!ok) return;
		start(async () => {
			const res = await setDocumentStatus(doc.id, "void");
			if (!res.ok) {
				toast.error(res.error);
				return;
			}
			toast.success("Dokumen dibatalkan");
			router.refresh();
		});
	}

	return (
		<div className="space-y-3">
			<div className="flex flex-wrap items-center gap-2 rounded-2xl border border-border-subtle bg-card px-3 py-2 shadow-[var(--shadow-level-2)]">
				<FileText className="size-4 text-muted-foreground" />
				<div className="min-w-0 flex-1">
					<div className="flex flex-wrap items-center gap-1.5">
						<span className="text-[14px] font-semibold">{doc.doc_number}</span>
						<DocStatusBadge status={doc.status} />
						<DeliveredInfo
							documentId={doc.status === "void" ? null : doc.id}
							deliveredAt={doc.delivered_at}
							deliveredVia={doc.delivered_via}
						/>
					</div>
					<p className="truncate text-[12px] text-muted-foreground">
						{label} · {doc.client.name} · terbit {formatDateID(doc.issued_at)}
						{eventProjectId ? (
							<>
								{" · "}
								<Link
									href={`/operations/${eventProjectId}`}
									className="text-link hover:underline"
								>
									{eventProjectId}
								</Link>
							</>
						) : null}
					</p>
				</div>
				<div className="flex flex-wrap items-center gap-1.5">
					<Button
						variant="outline"
						size="sm"
						onClick={() => window.open(`${pdf}?download=1`, "_blank")}
					>
						<Download /> PDF
					</Button>
					<Button variant="outline" size="sm" onClick={sendWa}>
						<MessageCircle /> WA
					</Button>
					<SendToClientButton
						documentId={doc.id}
						blockedBy={pendingAdminItems(doc.items)}
						disabled={doc.status === "void"}
					/>
					{doc.status !== "void" ? (
						<Button
							variant="ghost"
							size="sm"
							onClick={voidDoc}
							disabled={pending}
							className="text-rose-700"
						>
							<X /> Batalkan
						</Button>
					) : null}
				</div>
			</div>
			{approval ? (
				<ApprovalBanner
					documentId={doc.id}
					fromBot={approval.fromBot}
					catatan={approval.catatan}
					blockedBy={pendingAdminItems(doc.items)}
				/>
			) : null}
			{meteraiAmount !== null && doc.status !== "void" ? (
				<div className="rounded-2xl border border-border-subtle bg-card px-4 py-3 shadow-[var(--shadow-level-2)]">
					<MeteraiToggle
						amount={meteraiAmount}
						checked={meterai}
						onChange={toggleMeterai}
						disabled={pending}
					/>
				</div>
			) : null}
			<div className="overflow-hidden rounded-2xl border border-border-subtle bg-[#5b5b57] shadow-[var(--shadow-level-2)]">
				<iframe
					// Muat ulang PDF setelah sakelar e-meterai berganti.
					key={String(meterai)}
					title={`${label} ${doc.doc_number}`}
					src={`${pdf}#toolbar=0&navpanes=0&view=FitH`}
					className="aspect-[210/297] w-full max-h-[85vh]"
				/>
			</div>
			<a
				href={pdf}
				target="_blank"
				rel="noreferrer"
				className="inline-flex items-center gap-1 text-[13px] text-link hover:underline"
			>
				<ExternalLink className="size-3.5" /> Buka di tab baru
			</a>
		</div>
	);
}
