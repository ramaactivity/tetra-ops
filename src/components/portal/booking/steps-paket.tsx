"use client";

/** Layar wizard fase 2–3 — paket, durasi, ukuran cetak, backdrop, tambahan. */
import { Check, Plus } from "lucide-react";
import { type CSSProperties, Fragment, useState } from "react";
import {
	BACKDROPS,
	BD_COLORS,
	FMT_CM,
	FMT_DB,
	FMTD,
	FMTS,
	type Fmt,
	PKG_CARD,
	PKG_GROUPS,
	PKG_VARIANTS,
} from "./content";
import { col, group, groupRow, H, link, R, sub13, T } from "./steps-kit";
import {
	B,
	Cta,
	IconChip,
	INK,
	mono,
	PrintPreview,
	Sheet,
	Stepper,
} from "./ui";
import type { Ctx } from "./use-booking";

// ── 2a Paket + durasi (lembar varian) ─────────────────────────────────────

type PkgVar = { p: Ctx["pkgs"][number]; label: string };
type PkgCardData = { k: string; vs: PkgVar[] };

/**
 * Menu paket pola GoFood (Jakob): chip kategori menempel di atas, satu baris per
 * paket (nama · 1 baris keterangan · harga · tombol Pilih), detail & durasi di
 * lembar varian ala "Pilih variasi" Shopee. Satu keputusan per lapis (Hick).
 */
export function PkgStep({ x }: { x: Ctx }) {
	const [open, setOpen] = useState<PkgCardData | null>(null);
	const [active, setActive] = useState(PKG_GROUPS[0][0]);
	if (x.loadingPkgs)
		return (
			<div style={col(8, { padding: "8px 16px 140px" })}>
				{[0, 1, 2, 3].map((i) => (
					<div
						key={i}
						style={{ height: 96, borderRadius: R.grup, background: "#EEF0EB" }}
					/>
				))}
			</div>
		);
	const byCat = new Map(x.pkgs.map((p) => [p.category, p]));
	const groups = PKG_GROUPS.map(([title, keys]) => ({
		title,
		cards: keys.flatMap((k): PkgCardData[] => {
			const vs = (PKG_VARIANTS[k] ?? [[k, ""]]).flatMap(([cat, label]) => {
				const p = byCat.get(cat);
				return p ? [{ p, label }] : [];
			});
			return vs.length ? [{ k, vs }] : [];
		}),
	})).filter((g) => g.cards.length);
	const jump = (title: string) => {
		setActive(title);
		document
			.getElementById(`pk-${title}`)
			?.scrollIntoView({ behavior: "smooth", block: "start" });
	};
	return (
		<div style={{ padding: "0 0 140px" }}>
			<div
				className="noscroll"
				style={{
					position: "sticky",
					top: 0,
					zIndex: 2,
					display: "flex",
					gap: 8,
					overflowX: "auto",
					padding: "4px 16px 10px",
					background: "#F2F3EF",
				}}
			>
				{groups.map((g) => {
					const on = active === g.title;
					return (
						<button
							key={g.title}
							type="button"
							aria-pressed={on}
							onClick={() => jump(g.title)}
							style={{
								flex: "none",
								height: 32,
								padding: "0 14px",
								border: on ? `1.5px solid ${INK}` : B,
								borderRadius: 999,
								background: on ? INK : "#FCFCFA",
								color: on ? "#FCFCFA" : INK,
								fontSize: 13,
								fontWeight: on ? 600 : 500,
								transition: "background 150ms,color 150ms",
							}}
						>
							{g.title}
						</button>
					);
				})}
			</div>
			<div style={col(20, { padding: "6px 16px 0" })}>
				{groups.map((g) => (
					<section
						key={g.title}
						id={`pk-${g.title}`}
						aria-label={g.title}
						style={col(8, { scrollMarginTop: 52 })}
					>
						<h2 style={{ margin: "0 2px", ...T.bagian }}>{g.title}</h2>
						<div style={group}>
							{g.cards.map((c, i) => (
								<PkgRow
									key={c.k}
									x={x}
									c={c}
									first={i === 0}
									onOpen={() => setOpen(c)}
								/>
							))}
						</div>
					</section>
				))}
			</div>
			{open && (
				<PkgSheet key={open.k} x={x} c={open} onClose={() => setOpen(null)} />
			)}
		</div>
	);
}

const minPrice = (vs: PkgVar[]) =>
	Math.min(...vs.flatMap((v) => v.p.options.map((o) => o.price)));

/** Baris menu: teks kiri, gambar kanan dengan tombol Pilih menumpang (pola GoFood). */
function PkgRow({
	x,
	c,
	first,
	onOpen,
}: {
	x: Ctx;
	c: PkgCardData;
	first: boolean;
	onOpen: () => void;
}) {
	const cur = c.vs.find((v) => v.p.category === x.s.pkg);
	const p = (cur ?? c.vs[0]).p;
	const card = PKG_CARD[c.k];
	const rec = c.vs.some((v) => v.p.category === x.recCat);
	const durTxt =
		cur && x.s.pkg !== "guest_cam" && x.s.dur
			? `${x.s.dur} jam${x.s.units > 1 ? ` · ${x.s.units} booth` : ""}`
			: "";
	return (
		<button
			type="button"
			onClick={onOpen}
			aria-label={`${card?.name ?? p.c.name}${cur ? ", dipilih" : ""}. Lihat detail`}
			style={{
				...groupRow(!!cur, first),
				alignItems: "flex-start",
				gap: 14,
				padding: "14px 14px 16px",
			}}
		>
			<span style={col(3, { flex: 1, minWidth: 0 })}>
				{rec && (
					<span
						style={{
							alignSelf: "flex-start",
							height: 20,
							marginBottom: 2,
							padding: "0 8px",
							borderRadius: 999,
							background: "#EFE3BF",
							...T.mini,
							display: "flex",
							alignItems: "center",
						}}
					>
						{x.recLabel}
					</span>
				)}
				<span style={T.baris}>{card?.name ?? p.c.name}</span>
				<span
					style={{
						...T.sub,
						overflow: "hidden",
						textOverflow: "ellipsis",
						display: "-webkit-box",
						WebkitLineClamp: 2,
						WebkitBoxOrient: "vertical",
					}}
				>
					{cur ? p.c.hook : (card?.hook ?? p.c.hook)}
				</span>
				<span
					style={{
						marginTop: 6,
						display: "flex",
						alignItems: "baseline",
						gap: 6,
						flexWrap: "wrap",
					}}
				>
					{cur && durTxt ? (
						<>
							<span style={{ ...mono, fontSize: 15, fontWeight: 600 }}>
								{x.rp(
									(p.options.find((o) => o.hours === x.s.dur)?.price ?? 0) *
										x.s.units,
								)}
							</span>
							<span style={T.sub}>{durTxt}</span>
						</>
					) : (
						<>
							<span style={{ ...T.kecil, color: "#5A6166" }}>mulai</span>
							<span style={{ ...mono, fontSize: 15, fontWeight: 600 }}>
								{p.category === "guest_cam"
									? p.from.split(" · ")[0].replace(/^mulai /, "")
									: x.rp(minPrice(c.vs))}
							</span>
						</>
					)}
				</span>
			</span>
			<span
				style={{
					position: "relative",
					flex: "none",
					width: 88,
					paddingBottom: 14,
				}}
			>
				<PkgThumb c={p.c} />
				<span
					style={{
						position: "absolute",
						left: 10,
						right: 10,
						bottom: 0,
						height: 30,
						borderRadius: 999,
						border: cur ? 0 : `1.5px solid #3C705B`,
						background: cur ? "#3C705B" : "#FCFCFA",
						color: cur ? "#FCFCFA" : "#2F5A48",
						fontSize: 13,
						fontWeight: 600,
						display: "flex",
						alignItems: "center",
						justifyContent: "center",
						gap: 4,
						boxShadow: "0 2px 6px -2px rgb(35 45 40 / 0.2)",
					}}
				>
					{cur && <Check size={14} strokeWidth={3} aria-hidden />}
					{cur ? "Dipilih" : "Pilih"}
				</span>
			</span>
		</button>
	);
}

/** Gambar menu dari ikon: ubin pastel, ikon utama di kartu putih + satu lencana pengiring. */
function PkgThumb({
	c,
	size = 88,
}: {
	c: Ctx["pkgs"][number]["c"];
	size?: number;
}) {
	const [Main, A] = c.art;
	const tile = Math.round(size * 0.52);
	return (
		<span
			aria-hidden
			style={{
				position: "relative",
				display: "block",
				width: size,
				height: size,
				borderRadius: R.grup,
				overflow: "hidden",
				background: c.tint,
			}}
		>
			<span
				style={{
					position: "absolute",
					inset: "18%",
					borderRadius: 999,
					background: "rgb(255 255 255 / 0.35)",
				}}
			/>
			<span
				style={{
					position: "absolute",
					left: "50%",
					top: "46%",
					width: tile,
					height: tile,
					marginLeft: -tile / 2,
					marginTop: -tile / 2,
					borderRadius: 12,
					background: "#FCFCFA",
					boxShadow:
						"0 1px 2px rgb(35 45 40 / 0.06), 0 8px 18px -8px rgb(35 45 40 / 0.25)",
					display: "flex",
					alignItems: "center",
					justifyContent: "center",
				}}
			>
				<Main size={Math.round(size * 0.27)} strokeWidth={1.75} />
			</span>
			<span
				style={{
					position: "absolute",
					right: size * 0.09,
					top: size * 0.09,
					width: 24,
					height: 24,
					borderRadius: 999,
					background: "#FCFCFA",
					display: "flex",
					alignItems: "center",
					justifyContent: "center",
					transform: "rotate(8deg)",
				}}
			>
				<A size={13} strokeWidth={2} />
			</span>
		</span>
	);
}

/** Lembar varian ala "Pilih variasi": fitur, pilihan (Photo Stage), durasi, jumlah booth, harga di tombol. */
function PkgSheet({
	x,
	c,
	onClose,
}: {
	x: Ctx;
	c: PkgCardData;
	onClose: () => void;
}) {
	const start = c.vs.find((v) => v.p.category === x.s.pkg) ?? c.vs[0];
	const same = start.p.category === x.s.pkg;
	const [cat, setCat] = useState(start.p.category);
	const [dur, setDur] = useState<number | null>(same ? x.s.dur : null);
	const [units, setUnits] = useState(same ? x.s.units : 1);
	const p = (c.vs.find((v) => v.p.category === cat) ?? start).p;
	const cam = cat === "guest_cam";
	const price = p.options.find((o) => o.hours === dur)?.price ?? null;
	const total = price !== null ? price * units : null;
	const name = PKG_CARD[c.k]?.name ?? p.c.name;
	const pickVar = (k: string) => {
		setCat(k);
		const q = c.vs.find((v) => v.p.category === k)?.p;
		if (q && !q.options.some((o) => o.hours === dur)) setDur(null);
	};
	return (
		<Sheet id="paket-detail" title={name} open onClose={onClose}>
			<div style={{ display: "flex", gap: 14, alignItems: "center" }}>
				<PkgThumb c={p.c} size={64} />
				<span style={col(2, { minWidth: 0 })}>
					<span style={{ ...mono, fontSize: 20, fontWeight: 600 }}>
						{cam
							? p.from.split(" · ")[0]
							: total !== null
								? x.rp(total)
								: `mulai ${x.rp(minPrice([{ p, label: "" }]))}`}
					</span>
					<span style={T.sub}>
						{cam
							? "Jumlah tamu dipilih setelah ini"
							: dur
								? `${dur} jam · ${units} booth`
								: p.c.hook}
					</span>
				</span>
			</div>
			<div
				style={{
					display: "grid",
					gridTemplateColumns: `repeat(${p.c.feats.length},minmax(0,1fr))`,
					gap: 6,
					padding: "12px 4px",
					borderTop: "1px solid #E1E4DE",
					borderBottom: "1px solid #E1E4DE",
				}}
			>
				{p.c.feats.map(([Ico, label]) => (
					<span
						key={label}
						style={{
							display: "flex",
							flexDirection: "column",
							alignItems: "center",
							gap: 6,
							textAlign: "center",
						}}
					>
						<span
							style={{
								width: 36,
								height: 36,
								borderRadius: 999,
								background: "#FCFCFA",
								border: B,
								display: "flex",
								alignItems: "center",
								justifyContent: "center",
							}}
						>
							<Ico size={17} strokeWidth={2} aria-hidden />
						</span>
						<span style={T.kecil}>{label}</span>
					</span>
				))}
			</div>
			{c.vs.length > 1 && (
				<VarChips
					label="Pilihan"
					items={c.vs.map((v) => [v.p.category, v.label])}
					value={cat}
					onPick={pickVar}
					cols={2}
				/>
			)}
			{!cam && (
				<VarChips
					label="Durasi"
					items={p.options.map((o) => [String(o.hours), `${o.hours} jam`])}
					value={dur === null ? null : String(dur)}
					onPick={(v) => setDur(Number(v))}
					cols={3}
				/>
			)}
			{!cam && (
				<div style={{ display: "flex", alignItems: "center", gap: 12 }}>
					<span style={col(2, { flex: 1 })}>
						<span style={T.baris}>Jumlah booth</span>
						<span style={T.sub}>Untuk acara besar, maks 3.</span>
					</span>
					<Stepper
						label="jumlah booth"
						value={units}
						onDec={() => setUnits(Math.max(1, units - 1))}
						onInc={() => setUnits(Math.min(3, units + 1))}
						decOff={units <= 1}
						incOff={units >= 3}
					/>
				</div>
			)}
			<Cta
				disabled={!cam && total === null}
				onClick={() => {
					onClose();
					x.choosePkg(cat, dur, units);
				}}
				style={{ marginTop: 4 }}
			>
				{cam
					? "Pilih paket"
					: total === null
						? "Pilih durasi dulu"
						: `Pilih paket · ${x.rp(total)}`}
			</Cta>
		</Sheet>
	);
}

/** Chip varian ala marketplace: garis tipis, terpilih = garis + isian sage. */
function VarChips({
	label,
	items,
	value,
	onPick,
	cols,
}: {
	label: string;
	items: Array<[string, string]>;
	value: string | null;
	onPick: (v: string) => void;
	cols: number;
}) {
	return (
		<fieldset
			style={{
				minWidth: 0,
				margin: 0,
				padding: 0,
				border: 0,
				display: "flex",
				flexDirection: "column",
				gap: 8,
			}}
		>
			<legend style={{ ...T.baris, padding: 0, marginBottom: 8 }}>
				{label}
			</legend>
			<div
				style={{
					display: "grid",
					gridTemplateColumns: `repeat(${cols},minmax(0,1fr))`,
					gap: 8,
				}}
			>
				{items.map(([v, l]) => {
					const on = v === value;
					return (
						<button
							key={v}
							type="button"
							aria-pressed={on}
							onClick={() => onPick(v)}
							style={{
								height: 40,
								padding: "0 8px",
								border: on ? "1.5px solid #3C705B" : B,
								borderRadius: 12,
								background: on ? "#D9E8DF" : "#FCFCFA",
								fontSize: 14,
								fontWeight: on ? 600 : 500,
								transition: "background 150ms,border-color 150ms",
							}}
						>
							{l}
						</button>
					);
				})}
			</div>
		</fieldset>
	);
}

// ── 2c Format cetak + backdrop ──────────────────────────────────────────────

export function FmtStep({ x }: { x: Ctx }) {
	const s = x.s;
	const sel = s.fmt && s.fmt !== "later" ? s.fmt : null;
	const [sheet, setSheet] = useState(false);
	const label = sel ? FMTS.find((f) => f[0] === sel)?.[1] : "";
	const n = sel ? x.templates.filter((t) => t.frame === FMT_DB[sel]).length : 0;
	return (
		<div style={col(10, { padding: "16px 16px 140px" })}>
			<div className="only-m">
				<SizeStage x={x} cm={16} />
			</div>
			{/* Kontrol bersegmen ala iOS (Jakob): ganti ukuran = cetakan di alas ikut berubah. */}
			<fieldset
				aria-label="Ukuran cetak"
				style={{
					minWidth: 0,
					margin: "4px 0 0",
					border: 0,
					display: "grid",
					gridTemplateColumns: "repeat(3,minmax(0,1fr))",
					gap: 2,
					padding: 3,
					borderRadius: 999,
					background: "#E7EAE4",
				}}
			>
				{FMTS.map(([k, l]) => {
					const on = s.fmt === k;
					return (
						<button
							key={k}
							type="button"
							aria-pressed={on}
							className="shrink"
							onClick={() => x.set({ fmt: k })}
							style={{
								height: H.chip,
								border: 0,
								borderRadius: 999,
								background: on ? "#FCFCFA" : "transparent",
								boxShadow: on
									? "0 1px 2px rgb(35 45 40 / 0.08), 0 4px 12px -4px rgb(35 45 40 / 0.2)"
									: "none",
								fontSize: 14,
								fontWeight: on ? 600 : 500,
								transition: "background 150ms, box-shadow 150ms",
							}}
						>
							{l}
						</button>
					);
				})}
			</fieldset>
			<p
				aria-live="polite"
				style={{
					margin: "4px 0 0",
					minHeight: 18,
					textAlign: "center",
					...T.sub,
				}}
			>
				{sel ? (
					<>
						<span style={{ ...mono, fontWeight: 600, color: INK }}>
							{FMTD[sel][0]}
						</span>{" "}
						· {FMTD[sel][1]}
					</>
				) : s.fmt === "later" ? (
					"Oke, ukurannya diputuskan nanti bersama tim."
				) : (
					"Ketuk ukuran untuk melihat cetakannya di alas."
				)}
			</p>
			{sel && n > 0 && (
				<button
					type="button"
					onClick={() => setSheet(true)}
					style={{ ...link, alignSelf: "center", minHeight: 44, fontSize: 14 }}
				>
					Lihat {n} contoh desain {label}
				</button>
			)}
			<button
				type="button"
				aria-pressed={s.fmt === "later"}
				onClick={() => x.pick({ fmt: "later" })}
				style={{
					...link,
					alignSelf: "center",
					minHeight: 44,
					fontSize: 14,
					color: "#5A6166",
				}}
			>
				Belum tahu, nanti saja
			</button>
			{sel && (
				<TemplateSheet
					x={x}
					fmt={sel}
					open={sheet}
					onClose={() => setSheet(false)}
				/>
			)}
		</div>
	);
}

/** Alas potong bergaris cm (lebar × tinggi). Pojok kiri bawah = titik 0, semua cetakan bertumpu di sana. */
const MAT: [number, number] = [12, 15.5];
const AX = 22;
const cmTxt = (v: number) => String(v).replace(".", ",");

/**
 * Panggung ukuran cetak: cetakan terpilih digambar skala asli di pojok alas
 * bergaris cm, dua ukuran lain jadi garis putus-putus dari pojok yang sama.
 * Angka cm terbaca langsung di sumbu (Jakob: kebiasaan meja potong/kertas milimeter).
 */
export function SizeStage({ x, cm }: { x: Ctx; cm: number }) {
	const s = x.s;
	const sel = s.fmt && s.fmt !== "later" ? s.fmt : null;
	const [mw, mh] = [MAT[0] * cm, MAT[1] * cm];
	const e = sel ? FMT_CM[sel] : null;
	// Angka sumbu: kelipatan 5 + ukuran terpilih; angka 5-an yang terlalu dekat dibuang supaya tidak bertumpuk.
	const ticks = (base: number[], v?: number) =>
		[...base.filter((b) => v === undefined || Math.abs(b - v) >= 1.2), v]
			.filter((t): t is number => t !== undefined)
			.map((t) => ({ t, on: t === v }));
	const desc = sel
		? `${FMTS.find((f) => f[0] === sel)?.[1]} ${FMTD[sel][0]}, dibandingkan dengan ukuran lain di alas bergaris sentimeter`
		: "Perbandingan ukuran Strip 2R, 4R, dan Polaroid di alas bergaris sentimeter";
	const num = (on: boolean): CSSProperties => ({
		position: "absolute",
		...mono,
		fontSize: 10,
		lineHeight: "12px",
		color: on ? INK : "#7A8185",
		fontWeight: on ? 700 : 500,
		whiteSpace: "nowrap",
	});
	return (
		<div
			role="img"
			aria-label={desc}
			style={{
				position: "relative",
				width: AX + mw,
				height: mh + AX,
				margin: "0 auto",
				flex: "none",
			}}
		>
			<span
				aria-hidden
				style={{
					position: "absolute",
					left: AX,
					top: 0,
					width: mw,
					height: mh,
					borderRadius: "0 12px 0 0",
					borderLeft: "1.5px solid #8C958F",
					borderBottom: "1.5px solid #8C958F",
					backgroundColor: "#E3EDE6",
					backgroundImage: `linear-gradient(to right, rgb(60 112 91 / 0.3) 1px, transparent 1px), linear-gradient(to top, rgb(60 112 91 / 0.3) 1px, transparent 1px), linear-gradient(to right, rgb(60 112 91 / 0.12) 1px, transparent 1px), linear-gradient(to top, rgb(60 112 91 / 0.12) 1px, transparent 1px)`,
					backgroundSize: `${cm * 5}px ${cm * 5}px, ${cm * 5}px ${cm * 5}px, ${cm}px ${cm}px, ${cm}px ${cm}px`,
					backgroundPosition: "left bottom",
				}}
			/>
			{ticks([5, 10, 15], e?.[1]).map(({ t, on }) => (
				<span
					key={`y${t}`}
					style={{
						...num(on),
						right: mw + 5,
						bottom: AX + t * cm - 6,
					}}
				>
					{cmTxt(t)}
				</span>
			))}
			{ticks([0, 5, 10], e?.[0]).map(({ t, on }) => (
				<span
					key={`x${t}`}
					style={{
						...num(on),
						left: AX + t * cm,
						top: mh + 5,
						transform: "translateX(-50%)",
					}}
				>
					{cmTxt(t)}
				</span>
			))}
			<span
				style={{
					...num(false),
					left: AX + mw,
					top: mh + 5,
					transform: "translateX(-100%)",
				}}
			>
				cm
			</span>
			{/* Garis ukuran lain di BAWAH cetakan: yang seluruhnya tertutup cetakan terpilih tidak ditampilkan. */}
			{FMTS.filter(
				([k]) =>
					k !== sel && !(e && FMT_CM[k][0] <= e[0] && FMT_CM[k][1] <= e[1]),
			).map(([k]) => {
				const [w, h] = FMT_CM[k];
				return (
					<Fragment key={k}>
						<span
							aria-hidden
							style={{
								position: "absolute",
								left: AX,
								bottom: AX,
								width: w * cm,
								height: h * cm,
								borderTop: "1.5px dashed rgb(35 39 43 / 0.55)",
								borderRight: "1.5px dashed rgb(35 39 43 / 0.55)",
								pointerEvents: "none",
							}}
						/>
						<span
							aria-hidden
							style={{
								position: "absolute",
								left: AX + w * cm + 4,
								bottom: AX + h * cm - 19,
								padding: "1px 6px",
								borderRadius: 999,
								background: "#FCFCFA",
								border: "1px solid #D5DAD3",
								fontSize: 10,
								lineHeight: "14px",
								fontWeight: 600,
								whiteSpace: "nowrap",
							}}
						>
							{k === "strip" ? "2R" : k === "4r" ? "4R" : "Polaroid"}
						</span>
					</Fragment>
				);
			})}
			{sel && (
				<div
					key={sel}
					className="bk-print-in"
					style={{ position: "absolute", left: AX, bottom: AX, lineHeight: 0 }}
				>
					<PrintPreview
						{...x.pv}
						fmt={sel}
						zoom={(FMT_CM[sel][1] * cm) / 330}
						rot="0deg"
					/>
				</div>
			)}
		</div>
	);
}

/** Lembar contoh desain per ukuran — tetap di halaman, geser kiri-kanan (Jakob), bukan tab baru. */
function TemplateSheet({
	x,
	fmt,
	open,
	onClose,
}: {
	x: Ctx;
	fmt: Fmt;
	open: boolean;
	onClose: () => void;
}) {
	const label = FMTS.find((f) => f[0] === fmt)?.[1];
	const list = x.templates.filter((t) => t.frame === FMT_DB[fmt]);
	return (
		<Sheet
			id="contoh-desain"
			title={`Contoh desain ${label}`}
			open={open}
			onClose={onClose}
		>
			<p style={{ ...sub13, margin: 0 }}>
				Desain final dipilih setelah DP: dari katalog ini, atau dibuatkan custom
				oleh tim Tetra.
			</p>
			<div
				className="noscroll"
				style={{
					display: "flex",
					gap: 12,
					overflowX: "auto",
					scrollSnapType: "x mandatory",
					margin: "0 -16px",
					padding: "4px 16px 8px",
				}}
			>
				{open &&
					list.map((t) => (
						<figure
							key={t.id}
							style={{
								flex: "none",
								margin: 0,
								scrollSnapAlign: "center",
								display: "flex",
								flexDirection: "column",
								alignItems: "center",
								gap: 8,
							}}
						>
							{/* biome-ignore lint/performance/noImgElement: pratinjau template bertanda tangan R2. */}
							<img
								src={t.url ?? ""}
								alt={t.name}
								decoding="async"
								style={{
									height: "min(52dvh, 400px)",
									width: "auto",
									aspectRatio: t.ratio,
									objectFit: "contain",
									display: "block",
									borderRadius: 2,
									boxShadow: "0 1px 3px rgb(20 24 20 / 0.14)",
									background: "#fcfcfa",
								}}
							/>
							<figcaption
								style={{ fontSize: 13, fontWeight: 600, textAlign: "center" }}
							>
								{t.name}
							</figcaption>
						</figure>
					))}
			</div>
		</Sheet>
	);
}

export function BackdropStep({ x }: { x: Ctx }) {
	const s = x.s;
	const bdName = BD_COLORS.find((c) => c[0] === s.bdColor)?.[3];
	return (
		<div style={col(16, { padding: "8px 16px 140px" })}>
			{/* Satu grup daftar (Jakob); warna kain terbuka di bawah grup, bukan kotak di dalam kotak. */}
			<div style={group}>
				{BACKDROPS.map((b, i) => {
					const on = s.backdrop === b.k;
					return (
						<button
							key={b.k}
							type="button"
							aria-pressed={on}
							onClick={() => x.pick({ backdrop: b.k }, b.k !== "tetra")}
							style={{
								...groupRow(on, i === 0),
								minHeight: 64,
								padding: "10px 12px",
							}}
						>
							<IconChip icon={b.icon} tint={b.tint} />
							<span style={col(2, { flex: 1, minWidth: 0 })}>
								<span style={T.baris}>{b.label}</span>
								<span style={T.sub}>{b.sub}</span>
							</span>
							<span
								style={{
									width: 18,
									display: "flex",
									justifyContent: "flex-end",
								}}
							>
								{on && (
									<Check
										size={18}
										strokeWidth={2.5}
										aria-hidden
										color="#3C705B"
									/>
								)}
							</span>
						</button>
					);
				})}
			</div>
			{s.backdrop === "tetra" && (
				<section className="pop" aria-label="Warna kain" style={col(10)}>
					<span
						style={{
							display: "flex",
							justifyContent: "space-between",
							alignItems: "baseline",
							gap: 8,
						}}
					>
						<span style={T.bagian}>Warna kain</span>
						<span style={{ ...T.sub, color: bdName ? INK : "#5A6166" }}>
							{bdName ?? "Belum dipilih"}
						</span>
					</span>
					<div
						style={{
							display: "grid",
							gridTemplateColumns: "repeat(3,minmax(0,1fr))",
							gap: "12px 8px",
						}}
					>
						{BD_COLORS.map(([k, , hex, label]) => {
							const sel = s.bdColor === k;
							const light = ["white", "silver", "gold"].includes(k);
							return (
								<button
									key={k}
									type="button"
									aria-label={label}
									aria-pressed={sel}
									onClick={() => x.set({ bdColor: k })}
									style={{
										display: "flex",
										flexDirection: "column",
										alignItems: "center",
										gap: 6,
										padding: 0,
										border: 0,
										background: "transparent",
									}}
								>
									<span
										style={{
											width: "100%",
											height: 44,
											borderRadius: 12,
											border: B,
											background: `repeating-linear-gradient(90deg,rgba(0,0,0,0) 0 9px,rgba(0,0,0,.10) 9px 13px,rgba(255,255,255,.14) 13px 16px),${hex}`,
											boxShadow: sel
												? "0 0 0 2px #F2F3EF,0 0 0 3.5px #23272B"
												: "none",
											transition: "box-shadow 150ms",
											display: "flex",
											alignItems: "center",
											justifyContent: "center",
											color: light ? INK : "#FCFCFA",
										}}
									>
										{sel && <Check size={18} strokeWidth={2.5} aria-hidden />}
									</span>
									<span
										style={{
											...T.kecil,
											fontWeight: sel ? 600 : 500,
											textAlign: "center",
										}}
									>
										{label}
									</span>
								</button>
							);
						})}
					</div>
					<span style={{ ...T.kecil, fontWeight: 400, color: "#5A6166" }}>
						Warna di layar bisa sedikit berbeda dengan kain aslinya.
					</span>
				</section>
			)}
		</div>
	);
}

// ── 3 Tambahan ──────────────────────────────────────────────────────────────

export function AddStep({ x }: { x: Ctx }) {
	// Pola menu GoFood: satu daftar, baris teks kiri + gambar ikon kanan dengan
	// tombol Tambah yang berubah jadi stepper. Snapbook = satu baris + lembar varian.
	const tiers = x.adds.filter((a) => a.addon_group === "guest_cam");
	const rows = x.adds.filter(
		(a) => a.addon_group !== "guest_cam" || a.id === tiers[0]?.id,
	);
	const sheet = x.addOpen;
	const close = () => x.setAddOpen(null);
	const opened = x.adds.find((a) => a.id === sheet) ?? null;
	return (
		<div style={col(8, { padding: "8px 16px 140px" })}>
			<div style={group}>
				{rows.map((a, i) =>
					a.addon_group === "guest_cam" ? (
						<SnapbookRow key={a.id} x={x} tiers={tiers} first={i === 0} />
					) : (
						<AddRow key={a.id} x={x} a={a} first={i === 0} />
					),
				)}
			</div>
			{sheet === "snapbook" && tiers.length > 0 && (
				<SnapbookSheet x={x} tiers={tiers} onClose={close} />
			)}
			{opened && opened.addon_group !== "guest_cam" && (
				<AddSheet x={x} a={opened} onClose={close} />
			)}
		</div>
	);
}

type Add = Ctx["adds"][number];

/** Gambar menu tambahan: ubin pastel + ikon di kartu putih (tanpa foto). */
function AddThumb({ a, size = 72 }: { a: Add; size?: number }) {
	const Icon = a.c.icon;
	return (
		<span
			aria-hidden
			style={{
				width: size,
				height: size,
				flex: "none",
				borderRadius: R.grup,
				background: a.c.tint,
				display: "flex",
				alignItems: "center",
				justifyContent: "center",
			}}
		>
			<span
				style={{
					width: Math.round(size * 0.56),
					height: Math.round(size * 0.56),
					borderRadius: 12,
					background: "#FCFCFA",
					boxShadow: "0 2px 8px -3px rgb(35 45 40 / 0.25)",
					display: "flex",
					alignItems: "center",
					justifyContent: "center",
				}}
			>
				<Icon size={Math.round(size * 0.3)} strokeWidth={1.8} />
			</span>
		</span>
	);
}

/** Pil di bawah gambar: Tambah → stepper (seperti topping GoFood). */
const pill = (on: boolean): CSSProperties => ({
	height: 32,
	padding: "0 14px",
	borderRadius: 999,
	border: on ? 0 : "1.5px solid #3C705B",
	background: on ? "#3C705B" : "#FCFCFA",
	color: on ? "#FCFCFA" : "#2F5A48",
	fontSize: 13,
	fontWeight: 600,
	display: "inline-flex",
	alignItems: "center",
	gap: 4,
	boxShadow: "0 2px 6px -2px rgb(35 45 40 / 0.2)",
});

function RowText({
	name,
	sub,
	price,
	onOpen,
	label,
}: {
	name: string;
	sub: string;
	price: string;
	onOpen: () => void;
	label: string;
}) {
	return (
		<button
			type="button"
			onClick={onOpen}
			aria-label={label}
			style={{
				flex: 1,
				minWidth: 0,
				display: "flex",
				flexDirection: "column",
				alignItems: "flex-start",
				gap: 3,
				padding: 0,
				border: 0,
				background: "transparent",
				color: "inherit",
				textAlign: "left",
				minHeight: 44,
			}}
		>
			<span style={T.baris}>{name}</span>
			<span
				style={{
					...T.sub,
					overflow: "hidden",
					display: "-webkit-box",
					WebkitLineClamp: 2,
					WebkitBoxOrient: "vertical",
				}}
			>
				{sub}
			</span>
			<span style={{ ...mono, fontSize: 14, fontWeight: 600, marginTop: 4 }}>
				{price}
			</span>
		</button>
	);
}

function AddRow({ x, a, first }: { x: Ctx; a: Add; first: boolean }) {
	const n = x.s.adds[a.id] ?? 0;
	const open = () => {
		x.setAddOpen(a.id);
		x.setAddFocus(a.id);
	};
	return (
		// biome-ignore lint/a11y/noStaticElementInteractions: hover hanya mengganti penjelasan di panel kiri desktop; teks baris = tombol setara untuk keyboard.
		<div
			onMouseEnter={() => x.setAddFocus(a.id)}
			style={{
				...groupRow(n > 0, first),
				alignItems: "flex-start",
				gap: 14,
				padding: "14px 14px 16px",
			}}
		>
			<RowText
				name={a.c.name}
				sub={a.c.benefit}
				price={a.priceLine}
				onOpen={open}
				label={`${a.c.name}. Lihat penjelasan`}
			/>
			<span
				style={{
					flex: "none",
					width: 112,
					display: "flex",
					flexDirection: "column",
					alignItems: "center",
				}}
			>
				<AddThumb a={a} />
				<span style={{ marginTop: -14 }}>
					{n === 0 ? (
						<button
							type="button"
							className="shrink"
							aria-label={`Tambah ${a.c.name}`}
							onClick={() => x.setAdd(a.id, a.min)}
							style={pill(false)}
						>
							<Plus size={14} strokeWidth={2.5} aria-hidden />
							Tambah
						</button>
					) : (
						<span
							style={{
								display: "inline-flex",
								borderRadius: 999,
								background: "#FCFCFA",
								boxShadow: "0 2px 6px -2px rgb(35 45 40 / 0.2)",
							}}
						>
							<Stepper
								label={a.c.name}
								value={n}
								w={34}
								numW={n >= 100 ? 36 : 24}
								onDec={() =>
									x.setAdd(a.id, n - a.step < a.min ? 0 : n - a.step)
								}
								onInc={() => x.setAdd(a.id, n + a.step)}
								incOff={a.max !== null && n >= a.max}
							/>
						</span>
					)}
				</span>
			</span>
		</div>
	);
}

/** Lembar detail ala GoFood: gambar, harga, penjelasan, satu tombol. */
function AddSheet({ x, a, onClose }: { x: Ctx; a: Add; onClose: () => void }) {
	const n = x.s.adds[a.id] ?? 0;
	return (
		<Sheet id="tambahan-detail" title={a.c.name} open onClose={onClose}>
			<div style={{ display: "flex", gap: 14, alignItems: "center" }}>
				<AddThumb a={a} size={64} />
				<span style={col(2, { minWidth: 0 })}>
					<span style={{ ...mono, fontSize: 17, fontWeight: 600 }}>
						{a.priceLine}
					</span>
					<span style={T.sub}>{a.c.benefit}</span>
				</span>
			</div>
			<p style={{ margin: 0, ...T.isi }}>{a.c.desc}</p>
			{n > 0 ? (
				<div style={col(8)}>
					<Cta onClick={onClose}>Selesai · {n} dipilih</Cta>
					<button
						type="button"
						onClick={() => {
							x.setAdd(a.id, 0);
							onClose();
						}}
						style={{ ...link, height: 40, fontSize: 14 }}
					>
						Hapus dari pesanan
					</button>
				</div>
			) : (
				<Cta
					onClick={() => {
						x.setAdd(a.id, a.min);
						onClose();
					}}
				>
					Tambah{a.price > 0 ? ` · ${x.rp(a.price * a.min)}` : ""}
				</Cta>
			)}
		</Sheet>
	);
}

const tamu = (t: Add) =>
	t.max_guests ? `${t.max_guests} tamu` : "Tak terbatas";

/** Snapbook: satu baris; jumlah tamu dipilih di lembar varian (satu tier saja, aturan pickAddon). */
function SnapbookRow({
	x,
	tiers,
	first,
}: {
	x: Ctx;
	tiers: Add[];
	first: boolean;
}) {
	const on = tiers.find((t) => (x.s.adds[t.id] ?? 0) > 0) ?? null;
	const open = () => {
		x.setAddOpen("snapbook");
		x.setAddFocus((on ?? tiers[0]).id);
	};
	return (
		// biome-ignore lint/a11y/noStaticElementInteractions: hover hanya mengganti penjelasan di panel kiri desktop; teks baris = tombol setara untuk keyboard.
		<div
			onMouseEnter={() => x.setAddFocus((on ?? tiers[0]).id)}
			style={{
				...groupRow(!!on, first),
				alignItems: "flex-start",
				gap: 14,
				padding: "14px 14px 16px",
			}}
		>
			<RowText
				name="Snapbook"
				sub={on ? `${tamu(on)} · ${tiers[0].c.benefit}` : tiers[0].c.benefit}
				price={
					on
						? x.rp(on.price)
						: `mulai ${x.rp(Math.min(...tiers.map((t) => t.price)))}`
				}
				onOpen={open}
				label="Snapbook. Pilih jumlah tamu"
			/>
			<span
				style={{
					flex: "none",
					width: 112,
					display: "flex",
					flexDirection: "column",
					alignItems: "center",
				}}
			>
				<AddThumb a={tiers[0]} />
				<button
					type="button"
					className="shrink"
					onClick={open}
					aria-label={on ? `Snapbook ${tamu(on)}, ubah` : "Pilih Snapbook"}
					style={{ ...pill(!!on), marginTop: -14 }}
				>
					{on && <Check size={14} strokeWidth={3} aria-hidden />}
					{on ? "Dipilih" : "Pilih"}
				</button>
			</span>
		</div>
	);
}

function SnapbookSheet({
	x,
	tiers,
	onClose,
}: {
	x: Ctx;
	tiers: Add[];
	onClose: () => void;
}) {
	const on = tiers.find((t) => (x.s.adds[t.id] ?? 0) > 0) ?? null;
	const [pick, setPick] = useState<string | null>(on?.id ?? null);
	const t = tiers.find((v) => v.id === pick) ?? null;
	const apply = () => {
		// Satu panggilan: pickAddon mengnolkan tier saudara (beberapa setAdd beruntun saling timpa).
		if (pick) {
			x.setAdd(pick, 1);
			x.setAddFocus(pick);
		}
		onClose();
	};
	return (
		<Sheet id="snapbook-detail" title="Snapbook" open onClose={onClose}>
			<div style={{ display: "flex", gap: 14, alignItems: "center" }}>
				<AddThumb a={tiers[0]} size={64} />
				<span style={col(2, { minWidth: 0 })}>
					<span style={{ ...mono, fontSize: 17, fontWeight: 600 }}>
						{t
							? x.rp(t.price)
							: `mulai ${x.rp(Math.min(...tiers.map((v) => v.price)))}`}
					</span>
					<span style={T.sub}>{tiers[0].c.benefit}</span>
				</span>
			</div>
			<p style={{ margin: 0, ...T.isi }}>{(t ?? tiers[0]).c.desc}</p>
			<VarChips
				label="Jumlah tamu"
				items={tiers.map((v) => [v.id, tamu(v)] as [string, string])}
				value={pick}
				onPick={setPick}
				cols={3}
			/>
			<div style={col(8)}>
				<Cta onClick={apply} disabled={!pick}>
					{t ? `Pakai Snapbook · ${x.rp(t.price)}` : "Pilih jumlah tamu dulu"}
				</Cta>
				{on && (
					<button
						type="button"
						onClick={() => {
							x.setAdd(on.id, 0);
							onClose();
						}}
						style={{ ...link, height: 40, fontSize: 14 }}
					>
						Hapus Snapbook
					</button>
				)}
			</div>
		</Sheet>
	);
}
