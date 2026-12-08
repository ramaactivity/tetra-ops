"use client";

import { CalendarDays, Clock, MapPin, User2, Wallet } from "lucide-react";
import type { ReactNode } from "react";
import {
	type NavItem,
	SectionNav,
} from "@/components/booking/_shared/section-nav";
import { formatRupiah, groupPhone } from "@/lib/format";
import { cn } from "@/lib/utils";

export interface AddonLine {
	name: string;
	qty: number;
	total: number;
}

/**
 * <SummaryRail /> — sticky right rail for operations-cluster sub-pages.
 *
 * Shows live event summary + pricing breakdown + optional section
 * progress nav + save/action footer. Desktop only (≥lg); mobile/tablet
 * consumers should keep their existing sticky bottom bar.
 *
 * `width` prop maps to two operations-cluster widths:
 *   - "sm" → 280px (booking form — less content on the rail)
 *   - "md" → 320px (richer summaries — payments, rekap)
 *
 * Renamed from the original <SummaryPanel> at
 * src/components/booking/_shared/summary-panel.tsx — that file now
 * re-exports from here for back-compat until consumers migrate.
 */

export interface SummaryRailProps {
	/** Event facts (omit blocks when not yet filled). */
	eventDate?: string;
	eventTimeRange?: string;
	eventTimeline?: {
		setup?: string;
		start?: string;
		end?: string;
	};
	venueName?: string;
	venueCity?: string;
	clientName?: string;
	/** EO/WO yang booking (channel vendor) — beda dengan klien pemilik acara. */
	eoName?: string;
	picName?: string;
	picContact?: string;

	/** Pricing — always shown when basePrice > 0. */
	basePrice: number;
	addonsTotal: number;
	addonLines?: AddonLine[];
	backdropContribution: number;
	discount: number;
	grossUp: number;
	grandTotal: number;

	/** Vendor commission summary (only rendered when present). */
	vendor?: {
		mode: "commission" | "upfront_cut";
		valueType: "percent" | "flat";
		value: number;
		amount: number;
	};

	/** Progress nav. */
	navItems: NavItem[];

	/** Save action. */
	pending: boolean;
	submitLabel: string;
	onCancel: () => void;
	className?: string;

	/** Outer width preset — "sm" (280px) default for booking, "md" (320px) for richer pages. */
	width?: "sm" | "md";
}

const WIDTH_CLASS: Record<NonNullable<SummaryRailProps["width"]>, string> = {
	sm: "w-[280px]",
	md: "w-[320px]",
};

export function SummaryRail({
	eventDate,
	eventTimeRange,
	eventTimeline,
	venueName,
	venueCity,
	clientName,
	eoName,
	picName,
	picContact,
	basePrice,
	addonsTotal,
	addonLines,
	backdropContribution,
	discount,
	grossUp,
	grandTotal,
	vendor,
	navItems,
	pending,
	submitLabel,
	onCancel,
	className,
	width = "sm",
}: SummaryRailProps) {
	const hasEvent = Boolean(eventDate || venueName);
	const hasClient = Boolean(clientName || eoName || picName);
	const hasPricing = basePrice > 0;
	const hasTimeline = Boolean(
		eventTimeline &&
			(eventTimeline.setup || eventTimeline.start || eventTimeline.end),
	);

	return (
		<aside
			data-slot="summary-rail"
			className={cn(
				// top-20 (80px) mengosongkan topbar sticky (md:top-3 + tinggi header
				// ~60px) — sama dgn konvensi scroll-mt-20 section anchor, jadi saat
				// dipin rail-nya rata atas dengan section teratas & tak ketutup.
				// max-h + overflow: rail tinggi (semua section terisi) tetap bisa
				// di-scroll internal supaya tombol Save selalu kejangkau.
				"sticky top-20 flex max-h-[calc(100dvh-6rem)] flex-col gap-5 overflow-y-auto rounded-lg border border-border-default bg-card p-5",
				WIDTH_CLASS[width],
				className,
			)}
		>
			{hasEvent ? (
				<div className="space-y-2">
					<p className="eyebrow flex items-center gap-1.5">
						<CalendarDays className="size-3" aria-hidden strokeWidth={2.25} />
						Event
					</p>
					{eventDate ? (
						<p className="tabular text-[13px] font-medium text-foreground">
							{eventDate}
							{!hasTimeline && eventTimeRange ? (
								<span className="text-muted-foreground">
									{" "}
									· {eventTimeRange}
								</span>
							) : null}
						</p>
					) : null}
					{hasTimeline ? (
						<ol className="space-y-1 rounded-md border border-border-default/60 bg-secondary/40 p-2.5 text-[11.5px]">
							{eventTimeline?.setup ? (
								<TimelineRow
									icon={<Clock className="size-3" aria-hidden />}
									label="Setup"
									time={eventTimeline.setup}
								/>
							) : null}
							{eventTimeline?.start ? (
								<TimelineRow
									label="Mulai"
									time={eventTimeline.start}
									emphasis
								/>
							) : null}
							{eventTimeline?.end ? (
								<TimelineRow label="Selesai" time={eventTimeline.end} />
							) : null}
						</ol>
					) : null}
					{venueName ? (
						<p className="flex items-start gap-1 text-[12px] text-muted-foreground">
							<MapPin
								className="mt-[2px] size-3 shrink-0"
								aria-hidden
								strokeWidth={2}
							/>
							<span>
								{venueName}
								{venueCity ? <span> · {venueCity}</span> : null}
							</span>
						</p>
					) : null}
				</div>
			) : null}

			{hasClient ? (
				<div className="space-y-1.5">
					<p className="eyebrow flex items-center gap-1.5">
						<User2 className="size-3" aria-hidden strokeWidth={2.25} />
						Klien
					</p>
					{clientName ? (
						<p className="text-[13px] font-medium text-foreground">
							{clientName}
						</p>
					) : null}
					{eoName && !clientName ? (
						<p className="text-[13px] font-medium text-amber-700 dark:text-amber-300">
							Klien belum diisi
						</p>
					) : null}
					{eoName ? (
						<p className="text-[12px] text-muted-foreground">
							Dibooking EO: {eoName}
						</p>
					) : null}
					{picName ? (
						<p className="text-[12px] text-muted-foreground">
							PIC lokasi: {picName}
							{picContact ? (
								<span className="tabular"> · {groupPhone(picContact)}</span>
							) : null}
						</p>
					) : null}
				</div>
			) : null}

			{hasPricing ? (
				<div className="space-y-2">
					<p className="eyebrow flex items-center gap-1.5">
						<Wallet className="size-3" aria-hidden strokeWidth={2.25} />
						Harga
					</p>
					<dl className="space-y-1 text-[12.5px]">
						<Row label="Harga paket" value={basePrice} />
						{backdropContribution > 0 ? (
							<Row label="Backdrop" value={backdropContribution} />
						) : null}
						{addonsTotal > 0 ? (
							<>
								<Row label="Add-ons" value={addonsTotal} />
								{addonLines && addonLines.length > 0 ? (
									<div className="space-y-0.5 pl-2 text-[11.5px] text-muted-foreground">
										{addonLines.slice(0, 4).map((line) => (
											<div
												key={line.name}
												className="flex items-baseline justify-between gap-2"
											>
												<span className="truncate">
													{line.name}
													{line.qty > 1 ? ` × ${line.qty}` : ""}
												</span>
												<span className="tabular shrink-0">
													{formatRupiah(line.total)}
												</span>
											</div>
										))}
										{addonLines.length > 4 ? (
											<div className="italic text-muted-foreground/70">
												+ {addonLines.length - 4} item lainnya
											</div>
										) : null}
									</div>
								) : null}
							</>
						) : null}
						{discount > 0 ? (
							<Row label="Diskon" value={-discount} muted />
						) : null}
						{grossUp > 0 ? <Row label="Gross-up PPh" value={grossUp} /> : null}
						<div className="flex items-baseline justify-between gap-3 border-t border-border-default pt-1.5">
							<dt className="text-[13px] font-medium text-foreground">
								Grand Total
							</dt>
							<dd className="tabular text-[14px] font-semibold text-foreground">
								{formatRupiah(grandTotal)}
							</dd>
						</div>
					</dl>
				</div>
			) : null}

			{vendor && vendor.value > 0 ? (
				<div className="space-y-1.5 rounded-md bg-secondary/60 p-3">
					<p className="eyebrow">Vendor</p>
					{vendor.mode === "upfront_cut" ? (
						<>
							<div className="flex items-baseline justify-between gap-3 text-[12.5px]">
								<dt className="text-muted-foreground">
									Potongan vendor
									{vendor.valueType === "percent" ? ` (${vendor.value}%)` : ""}
								</dt>
								<dd className="tabular font-medium text-rose-600 dark:text-rose-400">
									− {formatRupiah(vendor.amount)}
								</dd>
							</div>
							<div className="flex items-baseline justify-between gap-3 text-[12.5px]">
								<dt className="font-medium text-foreground">Tetra terima</dt>
								<dd className="tabular font-semibold text-emerald-600 dark:text-emerald-400">
									{formatRupiah(Math.max(0, grandTotal - vendor.amount))}
								</dd>
							</div>
						</>
					) : (
						<>
							<div className="flex items-baseline justify-between gap-3 text-[12.5px]">
								<dt className="text-muted-foreground">
									Komisi vendor
									{vendor.valueType === "percent" ? ` (${vendor.value}%)` : ""}
								</dt>
								<dd className="tabular font-medium text-foreground">
									{formatRupiah(vendor.amount)}
								</dd>
							</div>
							<p className="text-[10.5px] text-muted-foreground">
								Tetra bayar ke vendor setelah event.
							</p>
						</>
					)}
				</div>
			) : null}

			{navItems.length > 0 ? <SectionNav items={navItems} /> : null}

			<div className="flex flex-col gap-2 border-t border-border-default pt-4">
				<button
					type="submit"
					form="booking-form"
					disabled={pending}
					className="press-down inline-flex h-10 items-center justify-center rounded-md bg-[#059669] dark:bg-[#0b9e6a] px-4 text-[13px] font-medium text-white transition-colors hover:bg-[#047857] dark:hover:bg-[#059669] disabled:opacity-60"
				>
					{pending ? "Menyimpan…" : submitLabel}
				</button>
				<button
					type="button"
					onClick={onCancel}
					className="inline-flex h-10 items-center justify-center rounded-md border border-border-default bg-card px-4 text-[13px] font-medium text-foreground transition-colors hover:bg-secondary"
				>
					Batal
				</button>
			</div>
		</aside>
	);
}

function TimelineRow({
	icon,
	label,
	time,
	emphasis = false,
}: {
	icon?: ReactNode;
	label: string;
	time: string;
	emphasis?: boolean;
}) {
	return (
		<li className="flex items-center justify-between gap-2">
			<span className="flex items-center gap-1.5 text-muted-foreground">
				{icon}
				<span className={cn(emphasis && "font-medium text-foreground")}>
					{label}
				</span>
			</span>
			<span
				className={cn(
					"tabular",
					emphasis
						? "font-semibold text-foreground"
						: "font-medium text-foreground/80",
				)}
			>
				{time}
			</span>
		</li>
	);
}

function Row({
	label,
	value,
	muted = false,
}: {
	label: string;
	value: number;
	muted?: boolean;
}) {
	const isNegative = value < 0;
	return (
		<div className="flex items-baseline justify-between gap-3">
			<dt className="text-muted-foreground">{label}</dt>
			<dd
				className={cn(
					"tabular font-medium",
					isNegative
						? "text-rose-600 dark:text-rose-400"
						: muted
							? "text-muted-foreground"
							: "text-foreground",
				)}
			>
				{isNegative ? "− " : ""}
				{formatRupiah(Math.abs(value))}
			</dd>
		</div>
	);
}
