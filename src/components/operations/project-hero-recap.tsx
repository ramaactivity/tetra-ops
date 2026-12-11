import {
	CalculatorIcon,
	CalendarDays,
	ClipboardList,
	Clock,
	ExternalLink,
	Frame,
	HardDrive,
	MapPin,
	Package,
	Package2,
	Receipt,
	StickyNote,
	Users,
} from "lucide-react";
import type * as React from "react";
import { buttonVariants } from "@/components/ui/button";
import Link from "@/components/ui/intent-link";
import { CHANNEL_TYPE_LABELS, formatDateID, formatRupiah } from "@/lib/format";
import {
	formatScheduleInline,
	hasBreak,
	parseSegments,
} from "@/lib/schedule/segments";
import { cn } from "@/lib/utils";

/**
 * <ProjectHeroRecap /> — single-glance event recap at the top of the
 * project detail page. Three columns on desktop:
 *
 *   1. Event Info     — date, time, venue, package, backdrop, category
 *   2. Crew incharge  — list of assigned crew with role + fee
 *   3. Financial      — grand total, paid, outstanding, P&L if settled
 *
 * Header strip carries quick-action links (Manage payments, Manage crew,
 * Equipment, Rekap). Footer rendered only when there's a decisive action
 * available (Settle Event when status is in_progress / awaiting_settlement).
 */

type SettlementSummary = {
	revenue_net: number;
	hpp_total: number;
	opex_total: number;
	net_profit: number;
	margin_percentage: number;
	is_loss: boolean;
	/** Acara compliment (hadiah dari Tetra) — rugi bukan alarm. */
	is_compliment?: boolean;
	/** Pengeluaran − pemasukan lain yang tertaut event (jurnal manual + antrean),
	 *  sama dengan kartu Hitungan untung. */
	lain_net?: number;
} | null;

type CrewEntry = {
	name: string;
	role: string;
	tier: string | null;
	fee: number;
};

interface ProjectHeroRecapProps {
	projectId: string;
	clientName: string;
	channel: string;
	eventCategory: string | null;
	eventCategoryLabel: string | null;
	eventDate: string;
	startTime: string | null;
	endTime: string | null;
	/** Raw events.session_segments JSONB — drives the multi-sesi (jeda) display. */
	sessionSegments?: unknown;
	/** venue_name boleh kosong (venue menyusul) — jangan anggap selalu terisi. */
	venueName: string | null;
	venueCity: string | null;
	venueAddress: string | null;
	packageName: string | null;
	packageDurationHours: number | null;
	frameSize: string | null;
	backdropName: string | null;
	includeFlashdiskPouch: boolean | null;
	/** events.crew_notes — instruksi khusus hari-H. Owner ikut melihatnya di
	    recap supaya tidak lupa mengingatkan crew. */
	crewNotes?: string | null;
	crewAssignments: CrewEntry[];
	/** Interactive slot assigner (CrewSlotAssign). When provided, replaces the
	    read-only crew list so assignment happens inline in the recap. */
	crewSlot?: React.ReactNode;
	/** Rencana transport (EventTransportPlan) — di bawah daftar crew. */
	transportSlot?: React.ReactNode;
	grandTotal: number;
	totalPaid: number;
	remainingBalance: number;
	/** Potongan langsung vendor (mode upfront_cut) — dipotong di muka dari
	    payment flow, jadi kas yang ditunggu = grandTotal − vendorCutAmount
	    ("Tetra terima"). 0 untuk mode komisi / non-vendor. */
	vendorCutAmount?: number;
	settlement: SettlementSummary;
	canSettle: boolean;
	equipmentCount: number;
	rekapSubmitted: boolean;
	driveFolderUrl: string | null;
}

const ROLE_LABELS: Record<string, string> = {
	lead: "Lead",
	asisten: "Asisten",
	crew_c: "Crew C",
};

function formatTime(t: string | null): string {
	return t ? t.slice(0, 5) : "—";
}

function formatDayDate(iso: string): string {
	const day = new Date(iso).toLocaleDateString("id-ID", { weekday: "long" });
	return `${day}, ${formatDateID(iso)}`;
}

export function ProjectHeroRecap(props: ProjectHeroRecapProps) {
	const {
		projectId,
		eventDate,
		startTime,
		endTime,
		sessionSegments,
		venueName,
		venueCity,
		venueAddress,
		packageName,
		packageDurationHours,
		backdropName,
		includeFlashdiskPouch,
		crewNotes,
		channel,
		eventCategoryLabel,
		crewAssignments,
		crewSlot,
		transportSlot,
		grandTotal,
		totalPaid,
		remainingBalance,
		vendorCutAmount = 0,
		settlement,
		canSettle,
		equipmentCount,
		rekapSubmitted,
		driveFolderUrl,
	} = props;

	// Tagihan efektif — potongan langsung vendor tidak pernah masuk kas Tetra,
	// jadi progress pembayaran diukur terhadap "Tetra terima".
	const billableTotal = Math.max(0, grandTotal - vendorCutAmount);
	const paidPct =
		billableTotal > 0
			? Math.min(100, Math.round((totalPaid / billableTotal) * 100))
			: 0;
	const channelLabel = CHANNEL_TYPE_LABELS[channel] ?? channel;
	const venueDetail = [venueCity, venueAddress].filter(Boolean).join(" · ");
	const segments = parseSegments(sessionSegments);
	const scheduleHasBreak = hasBreak(segments);

	return (
		<div className="overflow-hidden rounded-[16px] border border-border-default bg-card">
			{/* HEADER STRIP — title + quick actions */}
			<div className="flex flex-wrap items-center justify-between gap-3 border-b border-border-subtle px-5 py-4">
				<div className="min-w-0">
					<h2 className="text-[15px] font-semibold leading-tight tracking-[-0.01em] text-foreground">
						Ringkasan acara
					</h2>
				</div>
				<div className="flex flex-wrap items-center gap-1.5">
					<Link
						href={`/operations/${projectId}/payments`}
						className={buttonVariants({ variant: "outline", size: "sm" })}
					>
						<Receipt className="size-3.5" aria-hidden strokeWidth={2} />
						Pembayaran
					</Link>
					<Link
						href={`/operations/${projectId}/crew`}
						className={buttonVariants({ variant: "outline", size: "sm" })}
					>
						<Users className="size-3.5" aria-hidden strokeWidth={2} />
						Crew
					</Link>
					<Link
						href={`/operations/${projectId}/equipment`}
						className={buttonVariants({ variant: "outline", size: "sm" })}
					>
						<Package className="size-3.5" aria-hidden strokeWidth={2} />
						Alat
						{equipmentCount > 0 && (
							<span className="tabular rounded-full bg-secondary px-1.5 text-[10.5px] font-bold">
								{equipmentCount}
							</span>
						)}
					</Link>
					<Link
						href={`/operations/${projectId}/rekap`}
						className={buttonVariants({ variant: "outline", size: "sm" })}
					>
						<ClipboardList className="size-3.5" aria-hidden strokeWidth={2} />
						Rekap
						{rekapSubmitted && (
							<span className="tabular rounded-full bg-emerald-500/15 px-1.5 text-[10.5px] font-bold text-emerald-700 dark:text-emerald-400">
								✓
							</span>
						)}
					</Link>
				</div>
			</div>

			{/* 3-COLUMN BODY */}
			<div className="grid grid-cols-1 divide-y divide-border-subtle md:grid-cols-3 md:divide-x md:divide-y-0">
				{/* ── Event Info ── */}
				<section className="px-5 py-5">
					<SectionHead>Info acara</SectionHead>

					{/* When — the anchor of this column */}
					<div className="mt-3.5">
						<div className="flex items-center gap-2 text-[14px] font-semibold leading-tight text-foreground">
							<CalendarDays
								className="size-4 shrink-0 text-muted-foreground/70"
								aria-hidden
								strokeWidth={2.2}
							/>
							{formatDayDate(eventDate)}
						</div>
						{startTime && (
							<div className="mt-1 flex items-start gap-1.5 pl-6 text-[12px] text-muted-foreground">
								<Clock className="mt-0.5 size-3 shrink-0" aria-hidden />
								<span className="tabular">
									{scheduleHasBreak ? (
										<>
											{formatScheduleInline(startTime, endTime, segments)}
											{packageDurationHours
												? ` · ${packageDurationHours} jam`
												: ""}
										</>
									) : (
										<>
											{formatTime(startTime)}
											{endTime ? ` – ${formatTime(endTime)}` : ""}
											{packageDurationHours
												? ` · ${packageDurationHours} jam`
												: ""}
										</>
									)}
								</span>
							</div>
						)}
					</div>

					{/* Where & what */}
					<div className="mt-4 space-y-2.5 border-t border-border-subtle pt-4">
						<RecapLine
							icon={MapPin}
							primary={venueName || "Venue belum diisi"}
							secondary={venueDetail || null}
							muted={!venueName}
						/>
						<RecapLine icon={Package2} primary={packageName ?? "—"} />
						<RecapLine
							icon={Frame}
							primary={backdropName ?? "Backdrop belum ditentukan"}
							muted={!backdropName}
						/>
						<RecapLine
							icon={HardDrive}
							primary={
								includeFlashdiskPouch ? "Flashdisk Pouch" : "Tanpa Flashdisk"
							}
							accent={includeFlashdiskPouch ? "emerald" : undefined}
							muted={!includeFlashdiskPouch}
						/>
					</div>

					{crewNotes?.trim() ? (
						<div className="mt-4 rounded-lg border border-amber-300/60 bg-amber-50/60 p-3 dark:border-amber-900/70 dark:bg-amber-950/20">
							<span className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.04em] text-amber-700 dark:text-amber-400">
								<StickyNote className="size-3.5" aria-hidden />
								Catatan untuk crew
							</span>
							<p className="mt-1 whitespace-pre-line text-[12.5px] leading-relaxed text-foreground">
								{crewNotes.trim()}
							</p>
						</div>
					) : null}

					{/* Meta tags */}
					<div className="mt-4 flex flex-wrap items-center gap-1.5 border-t border-border-subtle pt-3.5">
						{eventCategoryLabel && <MetaTag>{eventCategoryLabel}</MetaTag>}
						<MetaTag>{channelLabel}</MetaTag>
						<span className="text-[11px] text-muted-foreground/60">
							Sales channel
						</span>
					</div>
				</section>

				{/* ── Crew incharge ── */}
				<section id="crew" className="scroll-mt-24 px-5 py-5">
					<SectionHead
						action={
							crewSlot ? undefined : (
								<HeadLink href="#crew-manage">Kelola ↓</HeadLink>
							)
						}
					>
						Crew bertugas
					</SectionHead>

					{crewSlot ? (
						crewSlot
					) : crewAssignments.length === 0 ? (
						<div className="mt-3.5 rounded-lg border border-dashed border-border-default px-4 py-6 text-center">
							<Users
								className="mx-auto size-5 text-muted-foreground/50"
								aria-hidden
							/>
							<p className="mt-2 text-[12px] text-muted-foreground">
								Belum ada crew di-assign
							</p>
						</div>
					) : (
						<ul className="mt-3.5 space-y-3">
							{crewAssignments.map((c) => (
								<li
									key={`${c.role}-${c.name}`}
									className="flex items-center gap-3"
								>
									<span
										className="grid size-8 shrink-0 place-items-center rounded-full bg-secondary text-[11px] font-semibold text-muted-foreground"
										aria-hidden
									>
										{initials(c.name)}
									</span>
									<div className="min-w-0 flex-1">
										<div className="truncate text-[13px] font-medium leading-tight text-foreground">
											{c.name}
										</div>
										<div className="mt-0.5 text-[11px] leading-tight text-muted-foreground">
											<span className="font-semibold uppercase tracking-[0.04em] text-[10px]">
												{ROLE_LABELS[c.role] ?? c.role}
											</span>
											{c.tier && (
												<span className="capitalize">
													{" · "}
													{c.tier}
												</span>
											)}
										</div>
									</div>
									<span className="tabular shrink-0 text-[12.5px] font-medium text-foreground">
										{formatRupiah(c.fee)}
									</span>
								</li>
							))}
						</ul>
					)}
				</section>

				{/* ── Financial ── */}
				<section className="px-5 py-5">
					<SectionHead
						action={
							<HeadLink href={`/operations/${projectId}/payments`}>
								Kelola →
							</HeadLink>
						}
					>
						Pembayaran
					</SectionHead>

					{/* Grand total — anchor number */}
					<div className="mt-3.5">
						<div className="text-[10.5px] font-medium uppercase tracking-[0.05em] text-muted-foreground">
							Total tagihan
						</div>
						<div className="tabular mt-1 text-[20px] font-semibold leading-none tracking-[-0.01em] text-foreground">
							{formatRupiah(grandTotal)}
						</div>
					</div>

					{vendorCutAmount > 0 && (
						<div className="mt-3 space-y-2 border-t border-border-subtle pt-3.5">
							<MoneyLine
								label="Potongan vendor"
								value={-vendorCutAmount}
								tone="negative"
							/>
							<MoneyLine
								label="Tetra terima"
								value={billableTotal}
								tone="positive"
								strong
							/>
						</div>
					)}

					<div className="mt-4 space-y-2 border-t border-border-subtle pt-3.5">
						<MoneyLine
							label="Sudah dibayar"
							value={totalPaid}
							tone="positive"
						/>
						<MoneyLine
							label="Sisa tagihan"
							value={remainingBalance}
							tone={remainingBalance > 0 ? "negative" : "default"}
							strong
						/>
					</div>

					{billableTotal > 0 && (
						<div className="mt-3.5 space-y-1.5">
							<div className="flex items-baseline justify-between text-[11px] text-muted-foreground">
								<span>Progress pembayaran</span>
								<span className="tabular font-semibold text-foreground">
									{paidPct}%
								</span>
							</div>
							<div className="h-1.5 overflow-hidden rounded-full bg-secondary">
								<div
									className={cn(
										"h-full rounded-full transition-all",
										paidPct >= 100
											? "bg-emerald-500"
											: paidPct >= 50
												? "bg-[#0070f3]"
												: "bg-amber-500",
									)}
									style={{ width: `${paidPct}%` }}
								/>
							</div>
						</div>
					)}

					{settlement &&
						(() => {
							// Untung setelah pengeluaran/pemasukan lain — satu angka dengan
							// kartu Hitungan untung (dulu 945rb vs 912rb di halaman yang sama).
							const lain = settlement.lain_net ?? 0;
							const untung = settlement.net_profit - lain;
							const rugi = untung <= 0;
							const persen =
								settlement.revenue_net > 0
									? Math.round((untung / settlement.revenue_net) * 10000) / 100
									: 0;
							return (
								<div className="mt-4 space-y-2 border-t border-border-subtle pt-3.5">
									<div className="flex items-baseline justify-between">
										<span className="eyebrow">Untung / rugi</span>
										<span
											className={cn(
												"tabular text-[11px] font-semibold",
												settlement.is_compliment
													? "text-muted-foreground"
													: settlement.is_loss
														? "text-rose-600 dark:text-rose-400"
														: "text-emerald-700 dark:text-emerald-400",
											)}
										>
											{settlement.is_compliment
												? "COMPLIMENT"
												: rugi
													? "RUGI"
													: "UNTUNG"}
											{" · "}
											{persen}%
										</span>
									</div>
									<MoneyLine
										label="Uang masuk"
										value={settlement.revenue_net}
									/>
									<MoneyLine
										label="Bahan cetak & souvenir"
										value={-settlement.hpp_total}
										tone="negative"
									/>
									<MoneyLine
										label="Crew, jalan & komisi"
										value={-settlement.opex_total}
										tone="negative"
									/>
									{lain !== 0 && (
										<MoneyLine
											label={lain > 0 ? "Pengeluaran lain" : "Pemasukan lain"}
											value={-lain}
											tone={lain > 0 ? "negative" : "positive"}
										/>
									)}
									<MoneyLine
										label="Untung bersih"
										value={untung}
										tone={rugi ? "negative" : "positive"}
										strong
									/>
								</div>
							);
						})()}
				</section>
			</div>

			{/* Biaya lapangan — selebar halaman (transport, uang jalan, pengeluaran) */}
			{transportSlot && (
				<section className="border-t border-border-subtle px-5 py-5">
					<SectionHead>Biaya lapangan</SectionHead>
					{transportSlot}
				</section>
			)}

			{/* FOOTER — decisive action */}
			{(canSettle || driveFolderUrl) && (
				<div className="flex flex-wrap items-center justify-between gap-3 border-t border-border-subtle bg-secondary/40 px-5 py-3.5">
					<div className="flex items-center gap-1.5 text-[12px] text-muted-foreground">
						{driveFolderUrl && (
							<a
								href={driveFolderUrl}
								target="_blank"
								rel="noopener noreferrer"
								className="inline-flex items-center gap-1.5 font-medium text-[#0070f3] hover:underline"
							>
								<ExternalLink className="size-3" aria-hidden />
								Drive folder
							</a>
						)}
					</div>
					{canSettle && (
						<Link
							href={`/operations/${projectId}/rekap`}
							className={buttonVariants({ variant: "default", size: "lg" })}
						>
							<CalculatorIcon className="size-4" aria-hidden strokeWidth={2} />
							Settle Event
						</Link>
					)}
				</div>
			)}
		</div>
	);
}

/** Section header: eyebrow label + optional right-aligned action. */
function SectionHead({
	children,
	action,
}: {
	children: React.ReactNode;
	action?: React.ReactNode;
}) {
	return (
		<div className="flex items-center justify-between gap-2">
			<span className="eyebrow">{children}</span>
			{action}
		</div>
	);
}

function HeadLink({
	href,
	children,
}: {
	href: string;
	children: React.ReactNode;
}) {
	const cls =
		"text-[11.5px] font-medium text-[#0070f3] transition-colors hover:underline";
	return href.startsWith("#") ? (
		<a href={href} className={cls}>
			{children}
		</a>
	) : (
		<Link href={href} className={cls}>
			{children}
		</Link>
	);
}

function MetaTag({ children }: { children: React.ReactNode }) {
	return (
		<span className="rounded-md bg-secondary px-1.5 py-0.5 text-[10.5px] font-medium text-foreground/70">
			{children}
		</span>
	);
}

function initials(name: string): string {
	const parts = name.trim().split(/\s+/).filter(Boolean);
	if (parts.length === 0) return "?";
	if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
	return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

type IconCmp = React.ComponentType<{
	className?: string;
	"aria-hidden"?: boolean;
	strokeWidth?: number;
}>;

function RecapLine({
	icon: Icon,
	primary,
	secondary,
	muted = false,
	accent,
}: {
	icon: IconCmp;
	primary: string;
	secondary?: string | null;
	muted?: boolean;
	accent?: "emerald";
}) {
	const tint =
		accent === "emerald"
			? "text-emerald-700 dark:text-emerald-400"
			: muted
				? "text-muted-foreground"
				: "text-foreground";
	const iconTint =
		accent === "emerald"
			? "text-emerald-700/80 dark:text-emerald-400/80"
			: "text-muted-foreground/60";
	return (
		<div className="flex min-w-0 items-start gap-2.5 leading-snug">
			<Icon
				className={cn("mt-px size-3.5 shrink-0", iconTint)}
				aria-hidden
				strokeWidth={2}
			/>
			<div className="min-w-0 flex-1">
				<div
					className={cn(
						"text-[13px]",
						// Event multi-unit: satu baris per spot.
						primary.includes("\n") ? "whitespace-pre-line" : "truncate",
						tint,
					)}
				>
					{primary}
				</div>
				{secondary ? (
					<div className="mt-0.5 truncate text-[11.5px] text-muted-foreground">
						{secondary}
					</div>
				) : null}
			</div>
		</div>
	);
}

function MoneyLine({
	label,
	value,
	tone = "default",
	strong = false,
}: {
	label: string;
	value: number;
	tone?: "default" | "positive" | "negative";
	strong?: boolean;
}) {
	const toneCls =
		tone === "positive"
			? "text-emerald-700 dark:text-emerald-400"
			: tone === "negative"
				? "text-rose-600 dark:text-rose-400"
				: "text-foreground";
	const sign = value < 0 ? "−" : "";
	const absRupiah = formatRupiah(Math.abs(value));
	return (
		<div className="flex items-baseline justify-between gap-3 leading-snug">
			<span
				className={cn(
					"text-[12px] text-muted-foreground",
					strong && "font-medium",
				)}
			>
				{label}
			</span>
			<span
				className={cn(
					"tabular shrink-0",
					strong ? "text-[13.5px] font-semibold" : "text-[12.5px]",
					toneCls,
				)}
			>
				{sign}
				{absRupiah}
			</span>
		</div>
	);
}

export type { CrewEntry as ProjectHeroRecapCrew };
