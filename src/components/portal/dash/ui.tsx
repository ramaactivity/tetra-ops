/**
 * Komponen dashboard klien (server-safe), pola visual admin Tetra Booth:
 * kartu putih hairline + bayangan lembut (v4 "Lembut"), status dalam baris, bukan grid kartu angka.
 */
import {
	ArrowRight,
	CalendarDays,
	Check,
	ChevronLeft,
	ChevronRight,
	ExternalLink,
	Images,
	type LucideIcon,
	MessageCircle,
	Palette,
	Wallet,
} from "lucide-react";
import type { CSSProperties, ReactNode } from "react";

const INK = "#23272B";
const B = "1.5px solid #E1E4DE";
export const mono: CSSProperties = {
	fontVariantNumeric: "tabular-nums",
	letterSpacing: "0.02em",
};
const SOFT =
	"0 1px 2px rgb(35 45 40 / 0.05), 0 12px 32px -12px rgb(35 45 40 / 0.14)";
export const btn = (bg: string, fg = INK): CSSProperties => ({
	display: "inline-flex",
	alignItems: "center",
	gap: 8,
	height: 42,
	padding: "0 16px",
	borderRadius: 999,
	border: bg === INK ? 0 : B,
	background: bg,
	color: fg,
	fontSize: 14,
	fontWeight: 600,
	textDecoration: "none",
	whiteSpace: "nowrap",
});

export function PageHead({
	back,
	title,
	meta,
	chip,
	code,
	actions,
}: {
	back?: { href: string; label: string };
	title: string;
	meta?: string;
	chip?: { label: string; bg: string };
	code?: string;
	actions?: ReactNode;
}) {
	return (
		<div
			style={{
				display: "flex",
				flexWrap: "wrap",
				alignItems: "flex-end",
				justifyContent: "space-between",
				gap: 16,
			}}
		>
			<div style={{ minWidth: 0 }}>
				{back && (
					<a
						href={back.href}
						style={{
							marginLeft: -4,
							display: "inline-flex",
							alignItems: "center",
							gap: 2,
							fontSize: 13,
							fontWeight: 600,
							color: "#5A6166",
							textDecoration: "none",
						}}
					>
						<ChevronLeft aria-hidden size={16} strokeWidth={2} />
						{back.label}
					</a>
				)}
				<h1
					style={{
						margin: "4px 0 0",
						fontSize: 28,
						fontWeight: 600,
						letterSpacing: "-0.03em",
						lineHeight: 1.1,
					}}
				>
					{title}
				</h1>
				<p
					style={{
						margin: "10px 0 0",
						display: "flex",
						flexWrap: "wrap",
						alignItems: "center",
						gap: 8,
						fontSize: 13,
						color: "#3D4347",
					}}
				>
					{meta}
					{chip && (
						<span
							style={{
								borderRadius: 8,
								border: B,
								background: chip.bg,
								padding: "2px 10px",
								fontSize: 12,
								fontWeight: 600,
								color: INK,
							}}
						>
							{chip.label}
						</span>
					)}
					{code && (
						<span style={{ ...mono, fontSize: 12, color: "#5A6166" }}>
							{code}
						</span>
					)}
				</p>
			</div>
			{actions && (
				<div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
					{actions}
				</div>
			)}
		</div>
	);
}

export type NextStep = {
	title: string;
	body: string;
	cta?: { label: string; href: string; external?: boolean };
	/** Tautan teks kedua di bawah isi (mis. "Pesan lagi" di samping "Lihat galeri"). */
	link?: { label: string; href: string };
	tone: "butter" | "mint" | "sky" | "coral";
	/** Indeks tahap aktif di garis status 0..5 (Booking → Galeri). */
	stage: number;
};
const STAGES = ["Booking", "DP", "Desain", "Lunas", "Hari H", "Galeri"];

export function NextStepCard({ s }: { s: NextStep }) {
	return (
		<section
			id="ringkasan"
			className="dash-sec"
			style={{
				display: "flex",
				flexDirection: "column",
				gap: 14,
				borderRadius: 16,
				border: B,
				background: "#fcfcfa",
				padding: "18px 20px",
				boxShadow: SOFT,
			}}
		>
			<div
				style={{
					display: "flex",
					flexWrap: "wrap",
					alignItems: "center",
					justifyContent: "space-between",
					gap: 14,
				}}
			>
				<div style={{ minWidth: 0, flex: "1 1 280px" }}>
					<div
						style={{
							fontSize: 12,
							fontWeight: 600,
							letterSpacing: "0.04em",
							color: "#5A6166",
						}}
					>
						LANGKAH BERIKUTNYA
					</div>
					<div
						style={{
							marginTop: 4,
							fontSize: 20,
							fontWeight: 600,
							letterSpacing: "-0.02em",
						}}
					>
						{s.title}
					</div>
					<div
						style={{
							marginTop: 4,
							fontSize: 14,
							lineHeight: 1.45,
							color: "#3D4347",
						}}
					>
						{s.body}
					</div>
					{s.link && (
						<a
							href={s.link.href}
							style={{
								display: "inline-block",
								marginTop: 8,
								fontSize: 14,
								fontWeight: 600,
								color: INK,
								textUnderlineOffset: 3,
							}}
						>
							{s.link.label}
						</a>
					)}
				</div>
				{s.cta && (
					<a
						href={s.cta.href}
						{...(s.cta.external
							? { target: "_blank", rel: "noopener noreferrer" }
							: {})}
						style={{ ...btn(INK, "#fcfcfa"), height: 46, padding: "0 18px" }}
					>
						{s.cta.label}
						{s.cta.external ? (
							<ExternalLink aria-hidden size={16} strokeWidth={2} />
						) : (
							<ArrowRight aria-hidden size={16} strokeWidth={2} />
						)}
					</a>
				)}
			</div>
			{s.tone !== "coral" && (
				<ol
					aria-label="Tahapan booking"
					style={{
						listStyle: "none",
						margin: 0,
						padding: 0,
						display: "grid",
						gridTemplateColumns: `repeat(${STAGES.length},minmax(0,1fr))`,
					}}
				>
					{STAGES.map((l, i) => {
						const done = i < s.stage;
						const now = i === s.stage;
						return (
							<li
								key={l}
								aria-current={now ? "step" : undefined}
								style={{
									position: "relative",
									display: "flex",
									flexDirection: "column",
									alignItems: "center",
									gap: 6,
								}}
							>
								{i > 0 && (
									<span
										aria-hidden
										style={{
											position: "absolute",
											top: 11,
											right: "50%",
											width: "100%",
											height: 2,
											background: i <= s.stage ? "#3C705B" : "#E1E4DE",
										}}
									/>
								)}
								<span
									style={{
										position: "relative",
										zIndex: 1,
										display: "grid",
										placeItems: "center",
										width: 24,
										height: 24,
										borderRadius: 999,
										background: done ? "#3C705B" : now ? "#D9E8DF" : "#FCFCFA",
										boxShadow: done
											? "none"
											: now
												? "inset 0 0 0 2px #3C705B"
												: "inset 0 0 0 1.5px #E1E4DE",
										color: "#FCFCFA",
									}}
								>
									{done ? (
										<Check aria-hidden size={14} strokeWidth={2.5} />
									) : now ? (
										<span
											style={{
												width: 8,
												height: 8,
												borderRadius: 999,
												background: "#3C705B",
											}}
										/>
									) : null}
								</span>
								<span
									style={{
										fontSize: 12,
										fontWeight: now ? 700 : 500,
										color: done || now ? INK : "#8A9095",
										whiteSpace: "nowrap",
									}}
								>
									{done && <span className="sr-only">Selesai: </span>}
									{l}
								</span>
							</li>
						);
					})}
				</ol>
			)}
		</section>
	);
}

const STAT_ICON = {
	cal: CalendarDays,
	pay: Wallet,
	design: Palette,
	gallery: Images,
} as const;

/** Ringkasan status per bagian sebagai baris (bukan grid kartu angka): label kiri, nilai kanan, ketuk = buka tab. */
export function StatGrid({
	items,
}: {
	items: Array<{
		k: keyof typeof STAT_ICON;
		label: string;
		value: string;
		sub?: string;
		href: string;
	}>;
}) {
	return (
		<ul
			className="dash-sec"
			style={{
				listStyle: "none",
				margin: 0,
				padding: "4px 20px",
				borderRadius: 16,
				border: B,
				background: "#fcfcfa",
				boxShadow: SOFT,
			}}
		>
			{items.map((s, i) => {
				const I: LucideIcon = STAT_ICON[s.k];
				return (
					<li key={s.label} style={{ borderTop: i ? B : 0 }}>
						<a
							href={s.href}
							className="dash-row"
							style={{
								display: "flex",
								alignItems: "center",
								gap: 12,
								minHeight: 60,
								padding: "10px 0",
								color: INK,
								textDecoration: "none",
							}}
						>
							<I
								aria-hidden
								size={18}
								strokeWidth={2}
								style={{ flex: "none", color: "#5A6166" }}
							/>
							<span
								style={{ flex: 1, minWidth: 0, fontSize: 14, color: "#3D4347" }}
							>
								{s.label}
							</span>
							<span
								style={{
									display: "flex",
									flexDirection: "column",
									alignItems: "flex-end",
									textAlign: "right",
									minWidth: 0,
								}}
							>
								<span
									className="dash-row-v"
									style={{ ...mono, fontSize: 15, fontWeight: 600 }}
								>
									{s.value}
								</span>
								{s.sub && (
									<span style={{ fontSize: 12, color: "#5A6166" }}>
										{s.sub}
									</span>
								)}
							</span>
							<ChevronRight
								aria-hidden
								size={16}
								strokeWidth={2}
								style={{ flex: "none", color: "#8A9095" }}
							/>
						</a>
					</li>
				);
			})}
		</ul>
	);
}

/** Kartu bagian: putih, border tinta, radius 16, judul 15/800. `bare` = tanpa kartu (isi sudah berkartu). */
export function Section({
	id,
	title,
	right,
	bare,
	children,
}: {
	id: string;
	title: string;
	right?: ReactNode;
	bare?: boolean;
	children: ReactNode;
}) {
	const head = (
		<div
			style={{
				display: "flex",
				flexWrap: "wrap",
				alignItems: "baseline",
				justifyContent: "space-between",
				gap: 8,
			}}
		>
			<h2 style={{ margin: 0, fontSize: 15, fontWeight: 600 }}>{title}</h2>
			{right}
		</div>
	);
	return bare ? (
		<section
			id={id}
			className="dash-sec"
			style={{ display: "flex", flexDirection: "column", gap: 12 }}
		>
			{head}
			{children}
		</section>
	) : (
		<section
			id={id}
			className="dash-sec"
			style={{
				display: "flex",
				flexDirection: "column",
				gap: 14,
				borderRadius: 16,
				border: B,
				background: "#fcfcfa",
				padding: "16px 20px",
			}}
		>
			{head}
			{children}
		</section>
	);
}

/** Galeri foto dari Tetra Booth (kontrak §5): sampul + thumbnail kalau Booth mengirim, jumlah foto, masa aktif. */
export function GalleryCard({
	ev,
	today,
}: {
	ev: {
		name: string;
		gallery_url: string | null;
		photo_count?: number;
		client_expires_at: string | null;
		phase?: string;
		cover_url?: string | null;
		thumbs?: Array<{ url: string }>;
	};
	today: string;
}) {
	const left = ev.client_expires_at
		? Math.max(
				0,
				Math.ceil(
					(Date.parse(ev.client_expires_at) -
						Date.parse(`${today}T00:00:00+07:00`)) /
						864e5,
				),
			)
		: null;
	const until = ev.client_expires_at
		? new Intl.DateTimeFormat("id-ID", {
				day: "numeric",
				month: "short",
				year: "numeric",
				timeZone: "Asia/Jakarta",
			}).format(new Date(ev.client_expires_at))
		: null;
	return (
		<div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
			<div style={{ display: "flex", gap: 14, alignItems: "center" }}>
				<div
					style={{
						flex: "none",
						width: 84,
						height: 84,
						borderRadius: 14,
						border: B,
						overflow: "hidden",
						background:
							"repeating-linear-gradient(45deg,#EEF0EB 0 8px,#fcfcfa 8px 16px)",
					}}
				>
					{ev.cover_url && (
						// biome-ignore lint/performance/noImgElement: URL presigned R2 dari Booth, tanpa optimasi Next.
						<img
							src={ev.cover_url}
							alt=""
							style={{ width: "100%", height: "100%", objectFit: "cover" }}
						/>
					)}
				</div>
				<div style={{ minWidth: 0, flex: 1 }}>
					<div style={{ fontSize: 15, fontWeight: 600 }}>{ev.name}</div>
					<div style={{ marginTop: 2, fontSize: 13, color: "#3D4347" }}>
						{typeof ev.photo_count === "number"
							? `${ev.photo_count} foto`
							: "Foto acara"}
						{until ? ` · tersedia s/d ${until}` : ""}
					</div>
					{left !== null && (
						<span
							style={{
								marginTop: 8,
								display: "inline-flex",
								alignItems: "center",
								height: 26,
								padding: "0 10px",
								borderRadius: 999,
								border: B,
								background: "#F7E7DD",
								fontSize: 12,
								fontWeight: 600,
							}}
						>
							Tersedia {left} hari lagi
						</span>
					)}
				</div>
			</div>
			{!!ev.thumbs?.length && (
				<div
					style={{
						display: "grid",
						gridTemplateColumns: "repeat(6,minmax(0,1fr))",
						gap: 6,
					}}
				>
					{ev.thumbs.slice(0, 6).map((t) => (
						// biome-ignore lint/performance/noImgElement: thumbnail presigned dari Booth.
						<img
							key={t.url}
							src={t.url}
							alt=""
							style={{
								width: "100%",
								aspectRatio: "1",
								objectFit: "cover",
								borderRadius: 10,
								border: B,
							}}
						/>
					))}
				</div>
			)}
			{ev.gallery_url && (
				<a
					href={ev.gallery_url}
					target="_blank"
					rel="noopener noreferrer"
					style={{
						...btn("#23272B", "#F6F7F3"),
						alignSelf: "flex-start",
						height: 46,
						boxShadow: SOFT,
					}}
				>
					<Images aria-hidden size={18} strokeWidth={2} />
					Buka galeri
					<ExternalLink aria-hidden size={15} strokeWidth={2} />
				</a>
			)}
		</div>
	);
}

export function ChatButton({ href }: { href: string }) {
	return (
		<a
			href={href}
			target="_blank"
			rel="noopener noreferrer"
			style={btn("#fcfcfa")}
		>
			<MessageCircle aria-hidden size={16} strokeWidth={2} />
			Chat admin
		</a>
	);
}
