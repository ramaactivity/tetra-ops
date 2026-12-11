import { ArrowUpRight, MessageCircle } from "lucide-react";
import { notFound } from "next/navigation";
import type {
	BackdropOption,
	BookingFormDefaults,
	PackageOption,
} from "@/components/booking/booking-form";
import {
	InboxAckButton,
	InboxOpenActions,
	InboxRefreshButton,
} from "@/components/booking-inbox/inbox-actions";
import { InboxExistingEventBanner } from "@/components/booking-inbox/inbox-existing-event-banner";
import { InboxStatusBadge } from "@/components/booking-inbox/inbox-status-badge";
import { BotUpdatesPanel } from "@/components/events/bot-updates-panel";
import { Container } from "@/components/layout/container";
import { TopbarEntityPortal } from "@/components/layouts/topbar-entity-portal";
import { DpDraftsSection } from "@/components/payment-drafts/dp-drafts-section";
import Link from "@/components/ui/intent-link";
import { loadClientDocs } from "@/lib/booking-inbox/client-docs";
import {
	INBOX_DATA_KEYS,
	INBOX_DATA_LABEL,
	INBOX_REQUIRED,
	type InboxRow,
	inboxJudul,
	inboxKlien,
} from "@/lib/booking-inbox/core";
import {
	inboxAddonLine,
	inboxToBookingDefaults,
} from "@/lib/booking-inbox/defaults";
import { openSourceDoc } from "@/lib/booking-inbox/klien-data";
import { referensiTertahan } from "@/lib/design/referensi-bot";
import { formatDateID, formatPhoneLocal, formatRupiah } from "@/lib/format";
import {
	loadDraftsForBooking,
	upcomingEventsByPhone,
} from "@/lib/payment-drafts/server";
import { draftViewsAndBanks } from "@/lib/payment-drafts/view";
import { signedUrls } from "@/lib/portal/design-server";
import { createClient } from "@/lib/supabase/server";
import { cn } from "@/lib/utils";
import { whatsappUrl } from "@/lib/whatsapp";

export const dynamic = "force-dynamic";

const CARD =
	"rounded-[16px] border border-border-subtle bg-card p-4 shadow-[var(--shadow-level-1)]";

type EventSnap = {
	project_id: string;
	event_date: string;
	start_time: string | null;
	end_time: string | null;
	venue_name: string | null;
	package_id: string | null;
	frame_size: string | null;
	backdrop_id: string | null;
	pic_name: string | null;
	pic_wa: string | null;
	unit_count: number | null;
};

export default async function BookingMasukDetailPage({
	params,
}: {
	params: Promise<{ id: string }>;
}) {
	const { id } = await params;
	const supabase = await createClient();
	const { data } = await supabase
		.from("booking_inbox")
		.select("*")
		.eq("id", id)
		.maybeSingle();
	if (!data) notFound();
	const item = data as InboxRow;
	const d = item.data ?? {};
	const open = item.status === "baru" || item.status === "diproses";
	// Ditempel ke booking web (kode_web) yang masih terbuka → DP diputuskan di kartu web; Buat Event dikunci
	// supaya tidak lahir event kedua. Booking web kedaluwarsa/ditolak → kartu kembali bisa dipakai.
	const { data: webRow } =
		open && item.client_booking_id
			? await supabase
					.from("client_bookings")
					.select("public_code, status, event_id")
					.eq("id", item.client_booking_id)
					.maybeSingle()
			: { data: null };
	const web =
		webRow &&
		!webRow.event_id &&
		(webRow.status === "draft" || webRow.status === "menunggu_konfirmasi")
			? (webRow.public_code as string)
			: null;

	const { data: ev } = item.event_id
		? await supabase
				.from("events")
				.select(
					"project_id, event_date, start_time, end_time, venue_name, package_id, frame_size, backdrop_id, pic_name, pic_wa, unit_count",
				)
				.eq("id", item.event_id)
				.maybeSingle()
		: { data: null };
	const event = ev as EventSnap | null;

	// Invoice/quotation klien yang belum punya event → dasar "Buat Event"
	// (harga + add-on dari dokumen, jam/PIC dari chat). Gagal baca = tombol
	// biasa (tanpa dokumen), dicatat.
	const src = open
		? openSourceDoc(
				await loadClientDocs(supabase, {
					jid: item.wa_jid,
					wa: item.client_wa,
				}).catch((e) => {
					console.error("[booking-masuk] dokumen klien:", e);
					return [];
				}),
				d.tanggal_iso ?? null,
			)
		: null;
	const sourceDoc = src
		? { id: src.id, type: src.doc_type, number: src.doc_number }
		: null;

	// Bukti DP dari WA (DR-055) + rekening penerima untuk tombol Konfirmasi.
	const drafts = await loadDraftsForBooking(supabase, item.id);
	const { views: draftViews, banks: bankOptions } = await draftViewsAndBanks(
		supabase,
		drafts,
	);

	// Kiriman yang sudah lewat aturan isi-otomatis/usulan (panel "Info dari chat
	// klien") tidak ditampilkan lagi sebagai tabel beda — satu fakta satu tempat.
	const { count: botUpdates } = item.event_id
		? await supabase
				.from("event_bot_updates")
				.select("id", { count: "exact", head: true })
				.eq("event_id", item.event_id)
		: { count: 0 };
	const showDiff = Boolean(event && item.berubah_setelah_event && !botUpdates);
	const diffs = showDiff && event ? await diffWithEvent(item, event) : [];

	// Kartu dari bot untuk klien yang sudah punya acara mendatang (hermes-ff
	// 25 Nov) → tawarkan Gabungkan / Batalkan. Gagal baca = tanpa tawaran, dicatat.
	const eventLain =
		open && !item.event_id
			? await upcomingEventsByPhone(supabase, item.client_wa).catch((e) => {
					console.error("[booking-masuk] event klien:", e);
					return [];
				})
			: [];
	const jenisLapor =
		eventLain.length > 0
			? "Bukti transfer"
			: (draftViews.find((v) => v.jenis)?.jenis ?? "DP");

	const title = inboxJudul(item);
	const klien = inboxKlien(
		item,
		drafts.map((x) => x.nama_klien),
	);
	const waLink = item.client_wa
		? whatsappUrl(item.client_wa, `Halo ${item.client_name ?? ""}`.trim())
		: null;

	return (
		<Container size="lg" className="space-y-3 pb-6">
			<TopbarEntityPortal name={title} />

			<section className={cn(CARD, "space-y-3")}>
				<div className="flex items-start justify-between gap-3">
					<div className="min-w-0">
						<p className="text-[12px] font-semibold uppercase tracking-[0.12em] text-muted-foreground">
							Booking masuk · bot WA
						</p>
						<h1 className="mt-1 break-words text-[22px] font-bold leading-tight tracking-[-0.02em]">
							{title}
						</h1>
						<p className="mt-1 text-[13px] text-muted-foreground">
							{klien}
							{item.client_wa &&
							!klien.includes(formatPhoneLocal(item.client_wa))
								? ` · ${formatPhoneLocal(item.client_wa)}`
								: ""}
							{item.dp_dilaporkan_at
								? ` · ${jenisLapor} dilaporkan ${formatDateID(item.dp_dilaporkan_at)}`
								: ""}
							{item.sumber === "admin" ? " (dikonfirmasi admin)" : ""}
						</p>
					</div>
					<InboxStatusBadge status={item.status} />
				</div>

				{eventLain.length > 0 ? (
					<InboxExistingEventBanner
						inboxId={item.id}
						events={eventLain.map((e) => ({
							id: e.id,
							project_id: e.project_id,
							label: `${e.client_name} · ${formatDateID(e.event_date)}`,
						}))}
					/>
				) : null}

				{web ? (
					<p className="rounded-xl bg-sky-50 px-4 py-3 text-[13px] text-sky-900">
						Kartu ini ditempel ke booking web <b>{web}</b>. DP diterima lewat
						kartu web di{" "}
						<Link
							href="/operations/booking-masuk"
							className="font-medium underline"
						>
							Booking Masuk
						</Link>
						; event dibuat dari sana dan kartu ini ikut jadi event yang sama.
					</p>
				) : null}
				<div className="flex flex-wrap items-center gap-2">
					{open && !web ? (
						<InboxOpenActions id={item.id} sourceDoc={sourceDoc} />
					) : null}
					{item.status !== "dibatalkan" ? (
						<InboxRefreshButton id={item.id} />
					) : null}
					{event ? (
						<Link
							href={`/operations/${event.project_id}`}
							className="inline-flex h-9 items-center gap-1.5 rounded-full bg-secondary px-3.5 text-[13px] font-medium hover:bg-secondary/70"
						>
							Buka event {event.project_id}
							<ArrowUpRight className="size-3.5" />
						</Link>
					) : null}
					{waLink ? (
						<a
							href={waLink}
							target="_blank"
							rel="noreferrer"
							className="inline-flex h-9 items-center gap-1.5 rounded-full bg-secondary px-3.5 text-[13px] font-medium hover:bg-secondary/70"
						>
							<MessageCircle className="size-3.5" /> Chat klien
						</a>
					) : null}
				</div>
			</section>

			{item.event_id && event ? (
				<BotUpdatesPanel eventId={item.event_id} projectId={event.project_id} />
			) : null}

			{showDiff ? (
				<section
					className={cn(CARD, "space-y-3 border-orange-200 bg-orange-50/60")}
				>
					<div className="flex flex-wrap items-center justify-between gap-2">
						<div>
							<h2 className="text-[15px] font-semibold">
								Klien mengubah isian setelah event dibuat
							</h2>
							<p className="text-[12.5px] text-muted-foreground">
								Event tidak diubah otomatis. Sesuaikan di event bila perlu.
							</p>
						</div>
						<InboxAckButton id={item.id} />
					</div>
					{diffs.length > 0 ? (
						<div className="overflow-x-auto">
							<table className="w-full text-[13px]">
								<thead>
									<tr className="text-left text-[12px] text-muted-foreground">
										<th className="py-1 pr-3 font-medium">Kolom</th>
										<th className="py-1 pr-3 font-medium">Di event</th>
										<th className="py-1 font-medium">Isian terbaru</th>
									</tr>
								</thead>
								<tbody>
									{diffs.map((r) => (
										<tr key={r.label} className="border-t border-orange-200/70">
											<td className="py-1.5 pr-3 font-medium">{r.label}</td>
											<td className="py-1.5 pr-3 text-muted-foreground">
												{r.event || "—"}
											</td>
											<td className="py-1.5 font-medium">{r.inbox}</td>
										</tr>
									))}
								</tbody>
							</table>
						</div>
					) : (
						<p className="text-[13px] text-muted-foreground">
							Perubahan ada di kolom yang tidak tersimpan di event (mis.
							catatan, desain frame) — lihat isian di bawah.
						</p>
					)}
				</section>
			) : null}

			<section className={cn(CARD, "space-y-2")}>
				<h2 className="text-[15px] font-semibold">Isian klien</h2>
				<dl className="grid grid-cols-2 gap-x-4 gap-y-2.5">
					{INBOX_DATA_KEYS.filter((k) => k !== "tanggal_iso").map((k) => {
						const v = d[k];
						const required = INBOX_REQUIRED.includes(k) && k !== "nama_acara";
						return (
							<div key={k} className="min-w-0">
								<dt className="text-[12px] text-muted-foreground">
									{INBOX_DATA_LABEL[k]}
								</dt>
								<dd
									className={cn(
										"break-words text-[14px]",
										!v && "text-muted-foreground/60",
										!v && required && open && "text-amber-700",
									)}
								>
									{k === "maps" && v && /^https?:/.test(v) ? (
										<a
											href={v}
											target="_blank"
											rel="noreferrer"
											className="text-link hover:underline"
										>
											Buka peta
										</a>
									) : (
										(v ?? (required && open ? "Belum diisi" : "—"))
									)}
								</dd>
							</div>
						);
					})}
				</dl>
			</section>

			{item.addons?.length ? <InboxAddons item={item} /> : null}

			<ReferensiDesain inboxId={item.id} />

			{draftViews.length > 0 ? (
				<DpDraftsSection
					drafts={draftViews}
					banks={bankOptions}
					hasEvent={Boolean(item.event_id)}
				/>
			) : null}

			<section className={cn(CARD, "space-y-2")}>
				<h2 className="text-[15px] font-semibold">Bukti transfer</h2>
				{item.bukti_url ? (
					<a href={item.bukti_url} target="_blank" rel="noreferrer">
						{/* biome-ignore lint/performance/noImgElement: URL eksternal dari bot, ukuran tak diketahui */}
						<img
							src={item.bukti_url}
							alt="Bukti transfer DP"
							className="max-h-[420px] rounded-xl border border-border-subtle"
						/>
					</a>
				) : (
					<p className="text-[13px] text-muted-foreground">
						Foto bukti dikirim bot ke WA owner. Cek mutasi rekening sebelum
						mencatat DP di event.
					</p>
				)}
			</section>
		</Container>
	);
}

/**
 * Referensi desain dari chat (DR-090) yang tertahan di kartu ini — ikut ke
 * Antrean Desain begitu kartu jadi event.
 */
async function ReferensiDesain({ inboxId }: { inboxId: string }) {
	const rows = await referensiTertahan(inboxId);
	if (!rows.length) return null;
	const urls = await signedUrls(rows.map((r) => r.path));
	return (
		<section className={cn(CARD, "space-y-2")}>
			<h2 className="text-[15px] font-semibold">
				Referensi desain dari chat · {rows.length}
			</h2>
			<p className="text-[13px] text-muted-foreground">
				Ikut masuk Antrean Desain setelah kartu ini dibuat jadi event.
			</p>
			<div className="flex flex-wrap gap-2">
				{rows.map((r) => (
					<a
						key={r.id}
						href={urls.get(r.path)}
						target="_blank"
						rel="noopener"
						title={r.isi ?? undefined}
						className="size-24 overflow-hidden rounded-xl border border-border-subtle bg-secondary"
					>
						{/* biome-ignore lint/performance/noImgElement: signed URL privat. */}
						<img
							src={urls.get(r.path)}
							alt={r.isi ?? "Referensi desain"}
							width={96}
							height={96}
							className="size-full object-cover"
						/>
					</a>
				))}
			</div>
		</section>
	);
}

/** Add-on dari chat: harga kesepakatan vs katalog (ditandai, bukan diblokir). */
async function InboxAddons({ item }: { item: InboxRow }) {
	const supabase = await createClient();
	const { data } = await supabase
		.from("addons")
		.select("id, name, price")
		.eq("is_active", true)
		.is("deleted_at", null);
	const catalog = (data ?? []).map((a) => ({
		id: a.id as string,
		name: a.name as string,
		price: Number(a.price),
	}));
	return (
		<section className={cn(CARD, "space-y-2")}>
			<h2 className="text-[15px] font-semibold">Add-on dari chat</h2>
			<ul className="divide-y divide-border-subtle">
				{item.addons.map((a) => {
					const r = inboxAddonLine(a, catalog);
					const total =
						"error" in r
							? a.harga_sepakat
							: r.line.quantity * (r.line.unit_price ?? r.addon.price);
					return (
						<li key={a.nama} className="py-2 first:pt-0 last:pb-0">
							<div className="flex items-baseline justify-between gap-3">
								<p className="min-w-0 text-[14px]">
									<span className="font-medium">
										{"error" in r ? a.nama : r.addon.name}
									</span>{" "}
									<span className="text-muted-foreground">
										{"error" in r
											? (a.jumlah ?? "")
											: `${r.line.quantity} × ${formatRupiah(r.line.unit_price ?? r.addon.price)}`}
									</span>
								</p>
								{total != null ? (
									<span className="tabular shrink-0 text-[14px] font-medium">
										{formatRupiah(total)}
									</span>
								) : null}
							</div>
							{"error" in r ? (
								<p className="text-[12.5px] text-amber-800">
									Belum ada di katalog — tambahkan manual di form.
								</p>
							) : r.selisih ? (
								<p className="text-[12.5px] text-amber-800">
									Selisih: {r.selisih}
									{a.disetujui_oleh ? ` · disetujui ${a.disetujui_oleh}` : ""}
								</p>
							) : null}
							{a.kutipan ? (
								<p className="truncate text-[12.5px] italic text-muted-foreground">
									“{a.kutipan}”
								</p>
							) : null}
						</li>
					);
				})}
			</ul>
		</section>
	);
}

/** Kolom event vs isian terbaru bot (hanya yang bot isi dan berbeda). */
async function diffWithEvent(item: InboxRow, ev: EventSnap) {
	const supabase = await createClient();
	const [{ data: packages }, { data: backdrops }] = await Promise.all([
		supabase
			.from("packages")
			.select("id, name, category, frame_size, duration_hours, base_price")
			.is("deleted_at", null),
		supabase.from("backdrops").select("id, code, name, type, rental_price"),
	]);
	const pkgs = (packages ?? []) as PackageOption[];
	const bds = (backdrops ?? []) as BackdropOption[];
	const want: BookingFormDefaults = inboxToBookingDefaults(item, pkgs, bds);
	// Event multi-unit: data bot hanya satu booth → dibandingkan dengan spot 1.
	const spot1 = (ev.unit_count ?? 1) > 1 ? " (spot 1)" : "";
	const pkgName = (id?: string | null) =>
		pkgs.find((p) => p.id === id)?.name ?? "";
	const bdName = (id?: string | null) =>
		bds.find((b) => b.id === id)?.name ?? "";
	const hhmm = (t?: string | null) => (t ?? "").slice(0, 5);

	const rows: Array<{ label: string; event: string; inbox: string }> = [
		{
			label: "Tanggal",
			event: ev.event_date ? formatDateID(ev.event_date) : "",
			inbox: want.event_date ? formatDateID(want.event_date) : "",
		},
		{
			label: "Jam mulai",
			event: hhmm(ev.start_time),
			inbox: want.start_time ?? "",
		},
		{
			label: "Jam selesai",
			event: hhmm(ev.end_time),
			inbox: want.end_time ?? "",
		},
		{
			label: "Venue",
			event: ev.venue_name ?? "",
			inbox: want.venue_name ?? "",
		},
		{
			label: "Paket",
			event: pkgName(ev.package_id),
			inbox: pkgName(want.package_id),
		},
		{
			label: "Jumlah unit",
			event: String(ev.unit_count ?? 1),
			inbox: item.data?.jumlah_unit ? String(want.unit_count ?? 1) : "",
		},
		{
			label: `Ukuran frame${spot1}`,
			event: ev.frame_size ?? "",
			inbox: want.frame_size ?? "",
		},
		{
			label: `Backdrop${spot1}`,
			event: bdName(ev.backdrop_id),
			inbox: bdName(want.backdrop_id),
		},
		{ label: "PIC", event: ev.pic_name ?? "", inbox: want.pic_name ?? "" },
		{
			label: "WA PIC",
			event: ev.pic_wa ? formatPhoneLocal(ev.pic_wa) : "",
			inbox: want.pic_wa ?? "",
		},
	];
	return rows.filter(
		(r) => r.inbox && r.inbox.toLowerCase() !== r.event.toLowerCase(),
	);
}
