import { Brush } from "lucide-react";
import { Container } from "@/components/layout/container";
import {
	DesignerPanel,
	ReferensiFiles,
} from "@/components/portal/designer-panel";
import { EmptyState } from "@/components/ui/empty-state";
import Link from "@/components/ui/intent-link";
import { BRIEF_KEYS, BRIEF_LABEL } from "@/lib/design/frame-form";
import { formatDateID } from "@/lib/format";
import { STAGE_LABEL, type Stage } from "@/lib/portal/design";
import {
	type DesignRequestView,
	loadDesignState,
	signedUrls,
} from "@/lib/portal/design-server";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

const ORDER: Stage[] = [
	"revisi",
	"dikerjakan",
	"menunggu_review",
	"brief",
	"acc",
];
const TONE: Record<Stage, string> = {
	revisi: "bg-orange-100 text-orange-800",
	dikerjakan: "bg-sky-100 text-sky-800",
	menunggu_review: "bg-amber-100 text-amber-800",
	brief: "bg-secondary text-muted-foreground",
	acc: "bg-emerald-100 text-emerald-800",
};

/**
 * Antrean desain dari portal klien (DR-031): brief, revisi, review, ACC.
 * Urutan: yang harus dikerjakan designer di atas. ACC 14 hari terakhir ikut
 * tampil supaya designer tahu yang sudah beres.
 */
export default async function DesignQueuePage() {
	const supabase = await createClient();
	const since = new Date(Date.now() - 14 * 86_400_000).toISOString();
	const { data, error } = await supabase
		.from("design_requests")
		.select(
			"id, event_id, stage, approved_at, mode, template:design_templates(name, kode, frame_size, orientation, preview_path, preview_url), event:events(project_id, client_name, event_title, event_date), booking:client_bookings(public_code)",
		)
		.or(`stage.neq.acc,approved_at.gte.${since}`)
		.order("updated_at", { ascending: false })
		.limit(100);
	type Row = {
		id: string;
		event_id: string;
		stage: Stage;
		mode: string | null;
		template: {
			name: string;
			kode: string | null;
			frame_size: string;
			orientation: string;
			preview_path: string | null;
			preview_url: string | null;
		} | null;
		event: {
			project_id: string;
			client_name: string | null;
			event_title: string | null;
			event_date: string;
		} | null;
		booking: { public_code: string } | null;
	};
	const rows = ((data ?? []) as unknown as Row[]).sort(
		(a, b) =>
			ORDER.indexOf(a.stage) - ORDER.indexOf(b.stage) ||
			(a.event?.event_date ?? "").localeCompare(b.event?.event_date ?? ""),
	);
	const previews = await signedUrls(
		rows.flatMap((r) =>
			r.template?.preview_path && !r.template.preview_url
				? [r.template.preview_path]
				: [],
		),
	);
	// ponytail: satu loadDesignState per event (N kecil, ±8 event/bulan); gabungkan kalau antrean membesar.
	const states = new Map<string, DesignRequestView[]>();
	for (const id of new Set(rows.map((r) => r.event_id)))
		states.set(id, await loadDesignState(id));

	return (
		<Container size="lg" className="space-y-3 pb-6">
			<div className="flex flex-wrap items-end justify-between gap-2">
				<div>
					<h1 className="text-[20px] font-semibold tracking-[-0.01em]">
						Antrean Desain
					</h1>
					<p className="text-[13px] text-muted-foreground">
						Desain frame dari portal klien. Upload PNG overlay (Canva/Photoshop)
						— ukuran dicek otomatis, klien dikabari lewat WA.
					</p>
				</div>
				<Link
					href="/design/templates"
					className="text-[13px] font-medium underline"
				>
					Kelola template frame
				</Link>
			</div>
			{error && (
				<p className="rounded-xl bg-rose-50 px-4 py-3 text-[13px] text-rose-800">
					Gagal memuat: {error.message}
				</p>
			)}
			{rows.length === 0 ? (
				<EmptyState
					icon={Brush}
					title="Antrean kosong"
					description="Brief desain dari portal klien muncul di sini."
				/>
			) : (
				<ul className="space-y-2">
					{rows.map((row) => {
						const r = states.get(row.event_id)?.find((x) => x.id === row.id);
						if (!r || !row.event) return null;
						const latest = r.versions[0];
						return (
							<li
								key={row.id}
								className="space-y-3 rounded-[16px] border border-border-subtle bg-card p-4"
							>
								<div className="flex flex-wrap items-start justify-between gap-2">
									<div className="min-w-0">
										<p className="truncate text-[15px] font-semibold">
											{row.event.event_title || row.event.client_name}
											{r.spot_no > 1 ? ` · spot ${r.spot_no}` : ""}
										</p>
										<p className="text-[12.5px] text-muted-foreground">
											{formatDateID(row.event.event_date)} · pesanan{" "}
											{r.size ?? "ukuran menyusul"} ·{" "}
											<Link
												href={`/design/${row.event.project_id}`}
												className="underline"
											>
												{row.event.project_id}
											</Link>{" "}
											· revisi {r.revision_count}
										</p>
									</div>
									<span
										className={`inline-flex h-6 items-center rounded-full px-2.5 text-[12px] font-semibold ${TONE[r.stage]}`}
									>
										{STAGE_LABEL[r.stage]}
									</span>
								</div>

								<div className="grid gap-1.5 text-[13px]">
									<p className="font-semibold">
										{r.mode === "template"
											? "Template katalog"
											: r.mode === "custom"
												? "Custom"
												: r.mode === "upload"
													? "Desain dari klien — cek sebelum dipasang di Booth"
													: Object.values(r.brief).some(Boolean) ||
															r.files.length
														? "Jenis desain belum dipilih"
														: "Brief belum dikirim"}
									</p>
									{row.template && r.mode !== "upload" && (
										<TemplateRef
											t={row.template}
											url={
												row.template.preview_url ??
												(row.template.preview_path
													? (previews.get(row.template.preview_path) ?? null)
													: null)
											}
											pesanan={r.size}
											rujukan={r.mode === "custom"}
										/>
									)}
									{r.brief.ubahan && (
										<p className="whitespace-pre-line font-medium">
											<b>Ubahan klien:</b> {r.brief.ubahan}
										</p>
									)}
									{briefRows(r.brief).map(([k, label, v]) => (
										<p key={k} className="whitespace-pre-line">
											<span className="text-muted-foreground">{label}:</span>{" "}
											{v}
										</p>
									))}
								</div>
								<ReferensiFiles r={r} />

								{latest && (
									<div className="flex gap-3">
										{latest.url && (
											// biome-ignore lint/performance/noImgElement: signed URL privat.
											<img
												src={latest.url}
												alt={`v${latest.version_no}`}
												className="h-28 rounded-lg border border-border-subtle object-contain"
											/>
										)}
										<div className="text-[12.5px] text-muted-foreground">
											<p className="font-medium text-foreground">
												v{latest.version_no}
											</p>
											<p>
												{latest.frame_size} {latest.orientation} ·{" "}
												{latest.width}×{latest.height}
											</p>
											<p>
												{latest.has_transparency
													? "Ada area transparan"
													: "Tanpa area transparan"}
											</p>
										</div>
									</div>
								)}

								{r.comments.length > 0 && (
									<div className="space-y-1 text-[13px]">
										{r.comments.slice(-4).map((c) => (
											<p
												key={c.id}
												className={
													c.is_revision_request
														? "font-medium text-orange-800"
														: ""
												}
											>
												<span className="text-muted-foreground">
													{c.author}:
												</span>{" "}
												{c.body}
											</p>
										))}
									</div>
								)}
								<DesignerPanel r={r} />
							</li>
						);
					})}
				</ul>
			)}
		</Container>
	);
}

type TemplateInfo = {
	name: string;
	kode: string | null;
	frame_size: string;
	orientation: string;
};

/** Template katalog yang dipilih / dirujuk + tanda kalau ukuran pesanan beda. */
function TemplateRef({
	t,
	url,
	pesanan,
	rujukan,
}: {
	t: TemplateInfo;
	url: string | null;
	pesanan: string | null;
	rujukan: boolean;
}) {
	const beda = pesanan && pesanan.toLowerCase() !== t.frame_size.toLowerCase();
	return (
		<div className="flex items-center gap-3">
			{url && (
				// biome-ignore lint/performance/noImgElement: signed URL privat.
				<img
					src={url}
					alt={t.name}
					width={64}
					height={80}
					className="h-20 w-16 rounded-lg border border-border-subtle object-contain"
				/>
			)}
			<div className="min-w-0">
				<p className="truncate">
					{rujukan && <span className="text-muted-foreground">Rujukan: </span>}
					{t.kode && <b className="tabular">{t.kode}</b>}
					{t.kode ? " · " : ""}
					{t.name}
				</p>
				<p className="text-[12.5px] text-muted-foreground">
					{t.frame_size} {t.orientation}
				</p>
				{beda && (
					<p className="text-[12.5px] font-semibold text-amber-800">
						Template {t.kode ?? t.frame_size} → dibuat ukuran {pesanan}
					</p>
				)}
			</div>
		</div>
	);
}

/** Brief untuk desainer: urutan & label baku, ubahan tampil terpisah. */
function briefRows(brief: Record<string, string>): [string, string, string][] {
	const baku = BRIEF_KEYS.filter((k) => k !== "ubahan" && brief[k]).map(
		(k): [string, string, string] => [k, BRIEF_LABEL[k], brief[k]],
	);
	const lain = Object.entries(brief)
		.filter(
			([k, v]) =>
				v && typeof v === "string" && !(BRIEF_KEYS as string[]).includes(k),
		)
		.map(([k, v]): [string, string, string] => [k, k.replaceAll("_", " "), v]);
	return [...baku, ...lain];
}
