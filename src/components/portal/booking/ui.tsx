"use client";

/**
 * Primitif booking v4: contoh cetakan (Print Preview), chip ikon, stepper,
 * baris error, tombol berlapis. Nilai px persis prototipe docs/design/booking-v4.
 */
import { Check, Copy, type LucideIcon, Minus, Plus, X } from "lucide-react";
import {
	type CSSProperties,
	type ReactNode,
	type TextareaHTMLAttributes,
	useEffect,
	useLayoutEffect,
	useRef,
	useState,
} from "react";
import type { Fmt } from "./content";
import { col, T } from "./steps-kit";

export const INK = "#23272B";
/** Booth v4 "Lembut": terpilih = isian sage + cincin dalam sage-deep; garis hairline; bayangan lembut. */
export const SEL = "inset 0 0 0 2px #3C705B";
export const B = "1.5px solid #E1E4DE";
export const SOFT =
	"0 1px 2px rgb(35 45 40 / 0.05), 0 12px 32px -12px rgb(35 45 40 / 0.14)";
export const opt = (sel: boolean) => ({
	background: sel ? "#D9E8DF" : "#FCFCFA",
	boxShadow: sel ? SEL : "none",
});
export const mono: CSSProperties = {
	fontVariantNumeric: "tabular-nums",
	letterSpacing: "0.02em",
};

// ── Print Preview ───────────────────────────────────────────────────────────

const THEME: Record<
	string,
	{ bg: string; s1: string; s2: string; s3: string }
> = {
	klasik: { bg: "#FCFCFA", s1: "#F7E7DD", s2: "#F7E7DD", s3: "#EEF0EB" },
	garden: { bg: "#D9E8DF", s1: "#FCFCFA", s2: "#C3DACB", s3: "#FCFCFA" },
	butter: { bg: "#EFE3BF", s1: "#FCFCFA", s2: "#F7E7DD", s3: "#FCFCFA" },
	lavender: { bg: "#F7E7DD", s1: "#FCFCFA", s2: "#EEF0EB", s3: "#FCFCFA" },
	sky: { bg: "#EEF0EB", s1: "#FCFCFA", s2: "#F7E7DD", s3: "#FCFCFA" },
	peach: { bg: "#F7E7DD", s1: "#FCFCFA", s2: "#F1D6C6", s3: "#FCFCFA" },
};

export type PvProps = {
	fmt: Fmt;
	title?: string;
	date?: string;
	kicker?: string;
	theme?: string;
	zoom?: number;
	rot?: string;
};

/** Contoh cetakan berisi foto booth asli Tetra (klien sudah setuju, 5 Des 2026; sumber galeri tetraphoto.com). */
export function PrintPreview({
	fmt,
	title,
	date,
	kicker,
	theme = "klasik",
	zoom = 1,
	rot = "-2deg",
}: PvProps) {
	const t = THEME[theme] ?? THEME.klasik;
	const name = title || "Nama acaramu";
	const when = date || "TANGGAL ACARA";
	const frame: CSSProperties = {
		height: 330,
		background: t.bg,
		border: B,
		boxShadow: SOFT,
		transform: `rotate(${rot})`,
		display: "flex",
		flexDirection: "column",
	};
	const slot = (h: number, bg: string, src: string, r: number) => (
		// biome-ignore lint/performance/noImgElement: foto contoh kecil statis (≤30 KB), tanpa optimasi.
		<img
			src={src}
			alt=""
			style={{
				height: h,
				width: "100%",
				flex: "none",
				borderRadius: r,
				background: bg,
				objectFit: "cover",
			}}
		/>
	);
	const caption = (k: number, tz: number, dz: number, gap: number) => (
		<div
			style={{
				flex: 1,
				display: "flex",
				flexDirection: "column",
				alignItems: "center",
				justifyContent: "center",
				gap,
				textAlign: "center",
			}}
		>
			{kicker && (
				<span style={{ fontSize: k, letterSpacing: ".2em", fontWeight: 600 }}>
					{kicker}
				</span>
			)}
			<span
				style={{
					fontSize: tz,
					fontWeight: 600,
					lineHeight: fmt === "strip" ? 1.15 : 1.1,
					letterSpacing: "-.01em",
					overflowWrap: "anywhere",
				}}
			>
				{name}
			</span>
			<span style={{ ...mono, fontSize: dz }}>{when}</span>
			{fmt === "strip" && (
				// biome-ignore lint/performance/noImgElement: logo kecil statis, tanpa optimasi.
				<img
					src="/portal/tetra-logo.png"
					alt=""
					style={{
						height: 8,
						width: "auto",
						aspectRatio: "900 / 454",
						alignSelf: "center",
						filter: "invert(1)",
						marginTop: 6,
					}}
				/>
			)}
		</div>
	);
	return (
		<div
			aria-hidden
			style={{
				zoom,
				display: "flex",
				justifyContent: "center",
				alignItems: "center",
			}}
		>
			{fmt === "strip" && (
				<div style={{ ...frame, width: 110, padding: 7, gap: 5 }}>
					{slot(66, t.s1, "/portal/contoh/strip-1.webp", 3)}
					{slot(66, t.s2, "/portal/contoh/strip-2.webp", 3)}
					{slot(66, t.s3, "/portal/contoh/strip-3.webp", 3)}
					{caption(5.5, 11.5, 6.5, 4)}
				</div>
			)}
			{fmt === "4r" && (
				<div style={{ ...frame, width: 220, padding: 9, gap: 6 }}>
					{slot(126, t.s1, "/portal/contoh/4r-1.webp", 4)}
					{slot(126, t.s2, "/portal/contoh/4r-2.webp", 4)}
					{caption(6, 14, 7.5, 3)}
				</div>
			)}
			{fmt === "polaroid" && (
				<div style={{ ...frame, width: 246, padding: "12px 12px 0" }}>
					{slot(240, t.s1, "/portal/contoh/polaroid.webp", 3)}
					{caption(6, 17, 8, 3)}
				</div>
			)}
		</div>
	);
}

// ── Primitif ────────────────────────────────────────────────────────────────

/** Kotak ikon border putus-putus berisi pastel. */
export function IconChip({
	icon: Icon,
	tint,
	size = 36,
	radius = 11,
	iconSize = 18,
}: {
	icon: LucideIcon;
	tint: string;
	size?: number;
	radius?: number;
	iconSize?: number;
}) {
	return (
		<span
			style={{
				flex: "none",
				width: size,
				height: size,
				borderRadius: radius,
				border: "1.5px solid #E1E4DE",
				background: tint,
				display: "flex",
				alignItems: "center",
				justifyContent: "center",
			}}
		>
			<Icon size={iconSize} strokeWidth={2} />
		</span>
	);
}

/** Lingkaran ✓ hijau / angka / kosong. */
export function Dot({
	size,
	ok,
	children,
	bg,
	fg,
	ring,
	font = 12,
	mono: isMono,
}: {
	size: number;
	ok?: boolean;
	children?: ReactNode;
	bg?: string;
	fg?: string;
	ring?: string;
	font?: number;
	mono?: boolean;
}) {
	return (
		<span
			style={{
				flex: "none",
				width: size,
				height: size,
				borderRadius: size / 2,
				border: `1.5px solid ${ring ?? bg ?? (ok ? "#3C705B" : "#E1E4DE")}`,
				background: bg ?? (ok ? "#3C705B" : "#FCFCFA"),
				color: fg ?? (ok ? "#fcfcfa" : INK),
				fontSize: font,
				fontWeight: 600,
				...(isMono ? mono : {}),
				display: "flex",
				alignItems: "center",
				justifyContent: "center",
				transition: "background 200ms",
			}}
		>
			{ok ? "✓" : children}
		</span>
	);
}

/** Pesan error: titik coral 8px + teks 13–14/600. */
/**
 * Kotak tulisan klien: tumbuh mengikuti isi (tanpa gagang resize) + hitungan karakter mendekati batas.
 * Pengganti <textarea> polos di portal (audit P3 #20); gaya tetap dari className/style pemanggil.
 */
export function TextArea({
	value,
	maxLength,
	style,
	...rest
}: Omit<TextareaHTMLAttributes<HTMLTextAreaElement>, "value"> & {
	value: string;
}) {
	const ref = useRef<HTMLTextAreaElement>(null);
	// biome-ignore lint/correctness/useExhaustiveDependencies: ukur ulang tiap isi berubah
	useLayoutEffect(() => {
		const el = ref.current;
		if (!el) return;
		el.style.height = "auto";
		el.style.height = `${el.scrollHeight + 2}px`;
	}, [value]);
	const dekat = maxLength != null && value.length >= maxLength * 0.8;
	return (
		<span style={{ display: "block" }}>
			<textarea
				ref={ref}
				value={value}
				maxLength={maxLength}
				style={{ resize: "none", overflow: "hidden", ...style }}
				{...rest}
			/>
			{dekat ? (
				<span
					style={{
						display: "block",
						textAlign: "right",
						fontSize: 12,
						marginTop: 4,
						color: "#5A6166",
						fontVariantNumeric: "tabular-nums",
					}}
				>
					{value.length}/{maxLength}
				</span>
			) : null}
		</span>
	);
}

export function ErrLine({ text, size = 13 }: { text: string; size?: number }) {
	return (
		<span
			role="alert"
			style={{
				display: "flex",
				gap: 8,
				alignItems: "center",
				fontSize: size,
				fontWeight: 600,
			}}
		>
			<span
				style={{
					flex: "none",
					width: 8,
					height: 8,
					borderRadius: 4,
					background: "#9A5536",
				}}
			/>
			{text}
		</span>
	);
}

/** − n + (border tinta, tombol + mint). */
export function Stepper({
	value,
	onDec,
	onInc,
	decOff,
	incOff,
	w = 40,
	numW = 28,
	label,
}: {
	value: ReactNode;
	onDec: () => void;
	onInc: () => void;
	decOff?: boolean;
	incOff?: boolean;
	w?: number;
	numW?: number;
	label?: string;
}) {
	return (
		<span
			style={{
				flex: "none",
				display: "flex",
				alignItems: "center",
				border: B,
				borderRadius: 999,
				overflow: "hidden",
				background: "#fcfcfa",
				height: 36,
			}}
		>
			<button
				className="ico"
				type="button"
				onClick={onDec}
				aria-label={label ? `Kurangi ${label}` : "Kurangi"}
				style={{
					width: w,
					height: "100%",
					border: 0,
					background: "#fcfcfa",
					fontSize: 18,
					fontWeight: 600,
					opacity: decOff ? 0.3 : 1,
				}}
			>
				<Minus size={16} strokeWidth={2.25} aria-hidden />
			</button>
			<span
				style={{
					width: numW,
					textAlign: "center",
					...mono,
					fontSize: 15,
					fontWeight: 600,
				}}
			>
				{value}
			</span>
			<button
				className="ico"
				type="button"
				onClick={onInc}
				aria-label={label ? `Tambah ${label}` : "Tambah"}
				style={{
					width: w,
					height: "100%",
					border: 0,
					borderLeft: B,
					background: "#C3DACB",
					fontSize: 18,
					fontWeight: 600,
					opacity: incOff ? 0.3 : 1,
				}}
			>
				<Plus size={16} strokeWidth={2.25} aria-hidden />
			</button>
		</span>
	);
}

/** Kartu notifikasi ✓ (mint-soft) / ✕ (coral). */
export function Notice({
	kind,
	children,
	shadow,
}: {
	kind: "ok" | "bad";
	children: ReactNode;
	shadow?: boolean;
}) {
	const ok = kind === "ok";
	return (
		<div
			className="pop"
			role={ok ? "status" : "alert"}
			style={{
				display: "flex",
				gap: 12,
				alignItems: "center",
				padding: "10px 12px",
				border: B,
				borderRadius: 14,
				background: ok ? "#D9E8DF" : "#F1D6C6",
				boxShadow: shadow ? SEL : undefined,
			}}
		>
			<Dot size={24} font={12} ok={ok}>
				✕
			</Dot>
			<span style={{ fontSize: 14, lineHeight: "20px" }}>{children}</span>
		</div>
	);
}

/** Tombol utama v4: pill graphite, teks #F6F7F3, tekan = scale .97. */
export function Cta({
	children,
	onClick,
	style,
	disabled,
	type = "button",
}: {
	children: ReactNode;
	onClick?: () => void;
	style?: CSSProperties;
	disabled?: boolean;
	type?: "button" | "submit";
}) {
	return (
		<button
			type={type}
			className="press"
			disabled={disabled}
			onClick={onClick}
			style={{
				height: 48,
				border: 0,
				background: disabled ? "#EEF0EB" : "#23272B",
				color: disabled ? "#8A9095" : "#F6F7F3",
				fontSize: 15,
				fontWeight: 600,
				...style,
				borderRadius: 999,
			}}
		>
			{children}
		</button>
	);
}

/** Lembar bawah (HP) / dialog tengah (desktop) dari <dialog> native: fokus & Esc diurus browser. */
export function Sheet({
	id,
	title,
	open,
	onClose,
	children,
}: {
	id: string;
	title: string;
	open: boolean;
	onClose: () => void;
	children: ReactNode;
}) {
	const ref = useRef<HTMLDialogElement>(null);
	useEffect(() => {
		const d = ref.current;
		if (!d) return;
		if (open && !d.open) d.showModal();
		if (!open && d.open) d.close();
	}, [open]);
	return (
		<dialog
			ref={ref}
			className="bk-sheet"
			aria-labelledby={id}
			onClose={onClose}
		>
			<div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
				<div
					style={{
						display: "flex",
						alignItems: "center",
						justifyContent: "space-between",
						gap: 12,
					}}
				>
					<h2 id={id} style={{ margin: 0, ...T.bagian }}>
						{title}
					</h2>
					<button
						type="button"
						className="ico shrink"
						aria-label="Tutup"
						onClick={onClose}
						style={{
							flex: "none",
							width: 44,
							height: 44,
							border: 0,
							borderRadius: 999,
							background: "#EEF0EB",
						}}
					>
						<X size={18} strokeWidth={2} aria-hidden />
					</button>
				</div>
				{children}
			</div>
		</dialog>
	);
}

/** 0954965224 → "095 496 5224"; panjang lain dikelompokkan per 4 (mudah dicocokkan, Miller). */
export const formatRek = (n: string) => {
	const d = n.replace(/\D/g, "");
	return d.length === 10
		? `${d.slice(0, 3)} ${d.slice(3, 6)} ${d.slice(6)}`
		: d.replace(/(\d{4})(?=\d)/g, "$1 ");
};

/**
 * Rekening tujuan + Salin (pola BadminFun: nomor besar, tombol pill 44px).
 * Satu tampilan untuk layar sukses dan halaman bayar DP.
 */
export function Rekening({
	bank,
}: {
	bank: { bank: string; number: string; holder: string };
}) {
	const [copied, setCopied] = useState(false);
	const salin = () =>
		navigator.clipboard?.writeText(bank.number.replace(/\D/g, "")).then(() => {
			setCopied(true);
			setTimeout(() => setCopied(false), 1500);
		});
	return (
		<div
			style={{
				display: "flex",
				alignItems: "center",
				gap: 12,
				padding: "10px 10px 10px 14px",
			}}
		>
			<span
				style={{
					display: "flex",
					flexDirection: "column",
					gap: 2,
					minWidth: 0,
					flex: 1,
				}}
			>
				<span style={{ ...T.kecil, color: "#5A6166" }}>
					{bank.bank} a.n. {bank.holder}
				</span>
				<span
					style={{
						...mono,
						fontSize: 20,
						lineHeight: "28px",
						fontWeight: 700,
						letterSpacing: "0.02em",
						userSelect: "all",
					}}
				>
					{formatRek(bank.number)}
				</span>
			</span>
			<button
				type="button"
				onClick={salin}
				aria-label={`Salin nomor rekening ${bank.bank}`}
				aria-live="polite"
				className="press"
				style={{
					display: "inline-flex",
					alignItems: "center",
					gap: 6,
					flex: "none",
					height: 44,
					padding: "0 16px",
					border: 0,
					borderRadius: 999,
					background: copied ? "#3C705B" : INK,
					color: "#fff",
					fontSize: 14,
					fontWeight: 600,
					transition: "background 150ms",
				}}
			>
				{copied ? (
					<Check size={16} strokeWidth={2.5} aria-hidden />
				) : (
					<Copy size={16} strokeWidth={2} aria-hidden />
				)}
				{copied ? "Tersalin" : "Salin"}
			</button>
		</div>
	);
}

export type TrackItem = { t: string; s: string; done?: boolean; now?: boolean };

/** Linimasa ala lacak pesanan (selesai = hijau, sekarang = hitam, nanti = garis putus). */
export function Track({ items }: { items: TrackItem[] }) {
	return (
		<div style={col(0)}>
			{items.map((n, i) => (
				<div key={n.t} style={{ display: "flex", gap: 12 }}>
					<div
						style={{
							display: "flex",
							flexDirection: "column",
							alignItems: "center",
							flex: "none",
							width: 22,
						}}
					>
						<span
							style={{
								width: n.done ? 22 : 14,
								height: n.done ? 22 : 14,
								marginTop: n.done ? 0 : 4,
								borderRadius: 999,
								background: n.done ? "#3C705B" : n.now ? INK : "#FCFCFA",
								border: n.done || n.now ? 0 : B,
								color: "#FCFCFA",
								display: "flex",
								alignItems: "center",
								justifyContent: "center",
								flex: "none",
							}}
						>
							{n.done && <Check size={13} strokeWidth={3} aria-hidden />}
						</span>
						{i < items.length - 1 && (
							<span
								style={{
									flex: 1,
									minHeight: 14,
									borderLeft: `1.5px ${n.done ? "solid #3C705B" : "dashed #C9CEC6"}`,
								}}
							/>
						)}
					</div>
					<div style={col(2, { padding: "1px 0 14px" })}>
						<span
							style={{
								...T.baris,
								color: n.done || n.now ? INK : "#5A6166",
							}}
						>
							{n.t}
						</span>
						<span style={T.sub}>{n.s}</span>
					</div>
				</div>
			))}
		</div>
	);
}
