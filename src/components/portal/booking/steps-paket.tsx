"use client";

/** Layar wizard fase 2–3 — paket, durasi, ukuran cetak, backdrop, tambahan. */
import { Plus, X } from "lucide-react";
import {
	type CSSProperties,
	Fragment,
	useEffect,
	useRef,
	useState,
} from "react";
import {
	BACKDROPS,
	BD_COLORS,
	FMT_CM,
	FMT_DB,
	FMTD,
	FMTS,
	type Fmt,
} from "./content";
import { col, link, sub13 } from "./steps-kit";
import {
	B,
	Dot,
	IconChip,
	INK,
	mono,
	opt,
	PrintPreview,
	SEL,
	Stepper,
} from "./ui";
import type { Ctx } from "./use-booking";

// ── 2a Paket ────────────────────────────────────────────────────────────────

export function PkgStep({ x }: { x: Ctx }) {
	return (
		<div style={col(10, { padding: "20px 16px 140px" })}>
			{x.loadingPkgs
				? [0, 1, 2, 3].map((i) => (
						<div
							key={i}
							style={{ height: 84, borderRadius: 18, background: "#EEF0EB" }}
						/>
					))
				: x.pkgs.map((p, i) => {
						const sel = x.s.pkg === p.category;
						return (
							<div
								key={p.category}
								style={{
									border: B,
									borderRadius: 18,
									...opt(sel),
									overflow: "hidden",
									transition: "background 150ms,box-shadow 150ms",
								}}
							>
								<button
									type="button"
									className="shrink"
									aria-expanded={sel}
									onClick={() => x.pickPkg(p.category)}
									style={{
										display: "flex",
										alignItems: "center",
										gap: 14,
										width: "100%",
										minHeight: 84,
										padding: "12px 14px",
										border: 0,
										background: "transparent",
										textAlign: "left",
									}}
								>
									<IconChip
										icon={p.c.icon}
										tint={p.c.tint}
										size={50}
										radius={14}
										iconSize={24}
									/>
									<span style={col(4, { flex: 1, minWidth: 0 })}>
										{i === 0 && (
											<span
												style={{
													alignSelf: "flex-start",
													height: 22,
													padding: "0 8px",
													border: B,
													borderRadius: 999,
													background: "#EFE3BF",
													fontSize: 11,
													fontWeight: 600,
													display: "flex",
													alignItems: "center",
													whiteSpace: "nowrap",
												}}
											>
												{x.recLabel}
											</span>
										)}
										<span
											style={{
												fontSize: 16,
												fontWeight: 600,
												lineHeight: 1.25,
											}}
										>
											{p.c.name}
										</span>
										<span style={{ ...mono, fontSize: 13, color: "#3D4347" }}>
											{p.from}
										</span>
									</span>
									<Dot
										size={24}
										font={12}
										ok={sel}
										ring={sel ? "#3C705B" : "#E1E4DE"}
									/>
								</button>
								{sel && (
									<div className="only-m">
										<div
											className="pop"
											style={col(10, { padding: "0 14px 16px" })}
										>
											<div style={{ borderTop: "1px solid #E1E4DE" }} />
											<span style={{ fontSize: 14, lineHeight: 1.5 }}>
												{p.c.desc}
											</span>
											<Points points={p.c.points} />
											<span style={{ fontSize: 13, color: "#3D4347" }}>
												<b>Cocok untuk:</b> {p.c.fit}
											</span>
										</div>
									</div>
								)}
							</div>
						);
					})}
		</div>
	);
}

function Points({
	points,
	size = 13,
	gap = 4,
}: {
	points: string[];
	size?: number;
	gap?: number;
}) {
	return (
		<div style={col(gap)}>
			{points.map((pt) => (
				<span
					key={pt}
					style={{
						display: "flex",
						gap: 8,
						fontSize: size,
						lineHeight: 1.4,
						color: "#3D4347",
					}}
				>
					<span style={{ flex: "none", color: INK, fontWeight: 600 }}>✓</span>
					{pt}
				</span>
			))}
		</div>
	);
}

// ── 2b Durasi + unit ────────────────────────────────────────────────────────

export function DurStep({ x }: { x: Ctx }) {
	const s = x.s;
	const p = x.pk;
	if (!p) return null;
	return (
		<div style={col(16, { padding: "20px 16px 140px" })}>
			<div
				style={{
					display: "flex",
					gap: 14,
					alignItems: "flex-start",
					padding: 14,
					border: B,
					borderRadius: 18,
					background: "#fcfcfa",
				}}
			>
				<IconChip icon={p.c.icon} tint={p.c.tint} />
				<div style={col(6, { minWidth: 0 })}>
					<span style={{ fontSize: 16, fontWeight: 600 }}>{p.c.name}</span>
					<Points points={p.c.points} gap={6} />
				</div>
			</div>
			<div style={col(8)}>
				{p.options.map((o) => (
					<button
						key={o.hours}
						type="button"
						className="shrink"
						aria-pressed={s.dur === o.hours}
						onClick={() => x.set({ dur: o.hours })}
						style={{
							display: "flex",
							alignItems: "center",
							justifyContent: "space-between",
							gap: 14,
							height: 58,
							padding: "0 16px",
							border: B,
							borderRadius: 999,
							...opt(s.dur === o.hours),
						}}
					>
						<span style={{ fontSize: 16, fontWeight: 600 }}>{o.hours} jam</span>
						<span style={{ ...mono, fontSize: 16, fontWeight: 600 }}>
							{x.rp(o.price * s.units)}
						</span>
					</button>
				))}
			</div>
			<div
				style={{
					display: "flex",
					alignItems: "center",
					gap: 12,
					padding: "12px 14px",
					border: "1.5px solid #E1E4DE",
					borderRadius: 16,
				}}
			>
				<span style={col(2, { flex: 1 })}>
					<span style={{ fontSize: 15, fontWeight: 600 }}>Jumlah booth</span>
					<span style={{ fontSize: 13, color: "#3D4347" }}>
						Untuk acara besar, maks 3 spot.
					</span>
				</span>
				<Stepper
					label="jumlah booth"
					value={s.units}
					onDec={() => x.set({ units: Math.max(1, s.units - 1) })}
					onInc={() => x.set({ units: Math.min(3, s.units + 1) })}
					decOff={s.units <= 1}
					incOff={s.units >= 3}
				/>
			</div>
		</div>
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
					gap: 4,
					padding: 4,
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
								height: 48,
								border: 0,
								borderRadius: 999,
								background: on ? "#FCFCFA" : "transparent",
								boxShadow: on
									? "0 1px 2px rgb(35 45 40 / 0.08), 0 4px 12px -4px rgb(35 45 40 / 0.2)"
									: "none",
								fontSize: 15,
								fontWeight: on ? 700 : 600,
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
					minHeight: 21,
					textAlign: "center",
					fontSize: 14,
					lineHeight: 1.45,
					color: "#3D4347",
				}}
			>
				{sel ? (
					<>
						<b style={{ ...mono, color: INK }}>{FMTD[sel][0]}</b> ·{" "}
						{FMTD[sel][1]}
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
	const ref = useRef<HTMLDialogElement>(null);
	useEffect(() => {
		const d = ref.current;
		if (!d) return;
		if (open && !d.open) d.showModal();
		if (!open && d.open) d.close();
	}, [open]);
	const label = FMTS.find((f) => f[0] === fmt)?.[1];
	const list = x.templates.filter((t) => t.frame === FMT_DB[fmt]);
	return (
		<dialog
			ref={ref}
			className="bk-sheet"
			aria-labelledby="contoh-desain"
			onClose={onClose}
		>
			<div style={col(12)}>
				<div
					style={{
						display: "flex",
						alignItems: "center",
						justifyContent: "space-between",
						gap: 12,
					}}
				>
					<h2
						id="contoh-desain"
						style={{ margin: 0, fontSize: 20, fontWeight: 600 }}
					>
						Contoh desain {label}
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
				<p style={{ ...sub13, margin: 0 }}>
					Desain final dipilih setelah DP: dari katalog ini, atau dibuatkan
					custom oleh tim Tetra.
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
			</div>
		</dialog>
	);
}

export function BackdropStep({ x }: { x: Ctx }) {
	const s = x.s;
	const bdName = BD_COLORS.find((c) => c[0] === s.bdColor)?.[3];
	return (
		<div style={col(10, { padding: "20px 16px 140px" })}>
			{BACKDROPS.map((b) => (
				<Fragment key={b.k}>
					<button
						type="button"
						className="shrink"
						aria-pressed={s.backdrop === b.k}
						onClick={() => x.pick({ backdrop: b.k }, b.k !== "tetra")}
						style={{
							display: "flex",
							alignItems: "center",
							gap: 14,
							minHeight: 76,
							padding: "12px 14px",
							border: B,
							borderRadius: 18,
							...opt(s.backdrop === b.k),
							textAlign: "left",
						}}
					>
						<IconChip icon={b.icon} tint={b.tint} />
						<span style={col(2, { flex: 1 })}>
							<span style={{ fontSize: 15, fontWeight: 600 }}>{b.label}</span>
							<span style={sub13}>{b.sub}</span>
						</span>
					</button>
					{b.k === "tetra" && s.backdrop === "tetra" && (
						<div
							className="pop"
							style={col(12, {
								padding: 14,
								border: B,
								borderRadius: 18,
								background: "#fcfcfa",
							})}
						>
							<span
								style={{
									display: "flex",
									justifyContent: "space-between",
									alignItems: "baseline",
									gap: 8,
								}}
							>
								<span style={{ fontSize: 15, fontWeight: 600 }}>
									Warna kain
								</span>
								<span style={{ fontSize: 13, fontWeight: 600 }}>
									{bdName ?? "Belum dipilih"}
								</span>
							</span>
							<div
								style={{
									display: "grid",
									gridTemplateColumns: "repeat(3,minmax(0,1fr))",
									gap: 10,
								}}
							>
								{BD_COLORS.map(([k, , hex, label]) => {
									const sel = s.bdColor === k;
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
													position: "relative",
													width: "100%",
													height: 64,
													borderRadius: 12,
													border: B,
													background: `repeating-linear-gradient(90deg,rgba(0,0,0,0) 0 9px,rgba(0,0,0,.10) 9px 13px,rgba(255,255,255,.14) 13px 16px),${hex}`,
													boxShadow: sel
														? "0 0 0 3px #F2F3EF,0 0 0 4.5px #23272B"
														: "none",
													transition: "box-shadow 150ms",
													display: "flex",
													alignItems: "center",
													justifyContent: "center",
													color: ["white", "silver", "gold"].includes(k)
														? INK
														: "#FCFCFA",
													fontSize: 18,
													fontWeight: 600,
												}}
											>
												{sel ? "✓" : ""}
											</span>
											<span
												style={{
													fontSize: 12,
													fontWeight: sel ? 800 : 600,
													textAlign: "center",
													lineHeight: 1.2,
												}}
											>
												{label}
											</span>
										</button>
									);
								})}
							</div>
							<span style={{ fontSize: 12, lineHeight: 1.4, color: "#3D4347" }}>
								Warna di layar bisa sedikit berbeda dengan kain aslinya.
							</span>
						</div>
					)}
				</Fragment>
			))}
		</div>
	);
}

// ── 3 Tambahan ──────────────────────────────────────────────────────────────

export function AddStep({ x }: { x: Ctx }) {
	// Snapbook: tier jumlah tamu = satu kartu + pilih varian (DR-091 P3 #18), bukan 5 kartu.
	const tiers = x.adds.filter((a) => a.addon_group === "guest_cam");
	return (
		<div style={col(10, { padding: "20px 16px 140px" })}>
			{x.adds.map((a) => {
				if (a.addon_group === "guest_cam")
					return a.id === tiers[0].id ? (
						<SnapbookCard key={a.id} x={x} tiers={tiers} />
					) : null;
				const n = x.s.adds[a.id] ?? 0;
				const open = x.addOpen === a.id;
				return (
					// biome-ignore lint/a11y/noStaticElementInteractions: hover hanya mengganti penjelasan di panel kiri desktop; tombol teks kartu setara untuk keyboard.
					<div
						key={a.id}
						onMouseEnter={() => x.setAddFocus(a.id)}
						style={{
							display: "flex",
							gap: 12,
							alignItems: "flex-start",
							padding: 12,
							border: B,
							borderRadius: 18,
							background: n ? "#D9E8DF" : "#FCFCFA",
							boxShadow: n ? SEL : "none",
							transition: "background 150ms,box-shadow 150ms",
						}}
					>
						<IconChip
							icon={a.c.icon}
							tint={a.c.tint}
							size={44}
							radius={12}
							iconSize={21}
						/>
						<span style={col(2, { flex: 1, minWidth: 0 })}>
							{/* Seluruh teks kartu = satu target ketuk untuk penjelasan (Fitts), bukan tautan kecil. */}
							<button
								type="button"
								aria-expanded={open}
								onClick={() => {
									x.setAddOpen(open ? null : a.id);
									x.setAddFocus(a.id);
								}}
								style={{
									display: "flex",
									flexDirection: "column",
									alignItems: "flex-start",
									gap: 2,
									minHeight: 44,
									width: "100%",
									padding: 0,
									border: 0,
									background: "transparent",
									color: "inherit",
									textAlign: "left",
								}}
							>
								<span style={{ fontSize: 15, fontWeight: 600 }}>
									{a.c.name}
								</span>
								<span
									style={{ fontSize: 13, lineHeight: 1.35, color: "#3D4347" }}
								>
									{a.c.benefit}
								</span>
								<span
									style={{
										display: "flex",
										gap: "4px 10px",
										alignItems: "center",
										flexWrap: "wrap",
										marginTop: 2,
									}}
								>
									<span style={{ ...mono, fontSize: 12 }}>{a.priceLine}</span>
									<span
										style={{
											fontSize: 12,
											fontWeight: 600,
											textDecoration: "underline",
											textUnderlineOffset: 2,
										}}
									>
										{open ? "Tutup" : "Apa ini?"}
									</span>
								</span>
							</button>
							{open && (
								<span
									className="pop"
									style={{
										marginTop: 6,
										padding: "10px 12px",
										border: "1.5px solid #E1E4DE",
										borderRadius: 12,
										background: "#fcfcfa",
										fontSize: 13,
										lineHeight: 1.5,
									}}
								>
									{a.c.desc}
								</span>
							)}
						</span>
						{n === 0 ? (
							<button
								type="button"
								className="ico shrink"
								aria-label={`Tambah ${a.c.name}`}
								onClick={() => x.setAdd(a.id, a.min)}
								style={
									{
										"--s": ".92",
										flex: "none",
										width: 44,
										height: 44,
										border: B,
										borderRadius: 12,
										background: "#fcfcfa",
										fontSize: 20,
										fontWeight: 600,
									} as CSSProperties
								}
							>
								<Plus size={18} strokeWidth={2.5} aria-hidden />
							</button>
						) : (
							<Stepper
								label={a.c.name}
								value={n}
								w={36}
								numW={n >= 100 ? 40 : 24}
								onDec={() =>
									x.setAdd(a.id, n - a.step < a.min ? 0 : n - a.step)
								}
								onInc={() => x.setAdd(a.id, n + a.step)}
								incOff={a.max !== null && n >= a.max}
							/>
						)}
					</div>
				);
			})}
		</div>
	);
}

/** Satu kartu Snapbook; jumlah tamu dipilih sebagai varian (satu tier saja, aturan pickAddon). */
function SnapbookCard({ x, tiers }: { x: Ctx; tiers: Ctx["adds"] }) {
	const on = tiers.find((t) => (x.s.adds[t.id] ?? 0) > 0) ?? null;
	const open = x.addOpen === "snapbook";
	const focus = (on ?? tiers[0]).id;
	const label = (t: (typeof tiers)[number]) =>
		t.max_guests ? `${t.max_guests} tamu` : "Tak terbatas";
	return (
		// biome-ignore lint/a11y/noStaticElementInteractions: hover hanya mengganti penjelasan di panel kiri desktop; tombol teks kartu setara untuk keyboard.
		<div
			onMouseEnter={() => x.setAddFocus(focus)}
			style={{
				display: "flex",
				flexDirection: "column",
				gap: 12,
				padding: 12,
				border: B,
				borderRadius: 18,
				background: on ? "#D9E8DF" : "#FCFCFA",
				boxShadow: on ? SEL : "none",
				transition: "background 150ms,box-shadow 150ms",
			}}
		>
			<div style={{ display: "flex", gap: 12, alignItems: "flex-start" }}>
				<IconChip
					icon={tiers[0].c.icon}
					tint={tiers[0].c.tint}
					size={44}
					radius={12}
					iconSize={21}
				/>
				<span style={col(2, { flex: 1, minWidth: 0 })}>
					<span style={{ fontSize: 15, fontWeight: 600 }}>Snapbook</span>
					<span style={{ fontSize: 13, lineHeight: 1.35, color: "#3D4347" }}>
						{tiers[0].c.benefit}
					</span>
					<span
						style={{
							display: "flex",
							gap: "4px 10px",
							alignItems: "center",
							flexWrap: "wrap",
							marginTop: 2,
						}}
					>
						<span style={{ ...mono, fontSize: 12 }}>
							{on
								? on.priceLine
								: `mulai ${x.rp(Math.min(...tiers.map((t) => t.price)))}`}
						</span>
						<button
							type="button"
							aria-expanded={open}
							onClick={() => {
								x.setAddOpen(open ? null : "snapbook");
								x.setAddFocus(focus);
							}}
							style={{
								...link,
								whiteSpace: "nowrap",
								padding: "4px 0",
								fontSize: 12,
								textUnderlineOffset: 2,
							}}
						>
							{open ? "Tutup" : "Apa ini?"}
						</button>
					</span>
				</span>
			</div>
			{open && (
				<span
					className="pop"
					style={{
						padding: "10px 12px",
						border: "1.5px solid #E1E4DE",
						borderRadius: 12,
						background: "#fcfcfa",
						fontSize: 13,
						lineHeight: 1.5,
					}}
				>
					{(on ?? tiers[0]).c.desc}
				</span>
			)}
			<fieldset
				aria-label="Jumlah tamu Snapbook"
				style={{
					border: 0,
					margin: 0,
					padding: 0,
					minWidth: 0,
					display: "grid",
					gridTemplateColumns: "repeat(auto-fill,minmax(100px,1fr))",
					gap: 8,
				}}
			>
				{tiers.map((t) => {
					const sel = on?.id === t.id;
					return (
						<button
							key={t.id}
							type="button"
							aria-pressed={sel}
							onClick={() => {
								x.setAdd(t.id, sel ? 0 : 1);
								x.setAddFocus(t.id);
							}}
							className="shrink"
							style={{
								display: "flex",
								flexDirection: "column",
								alignItems: "flex-start",
								gap: 2,
								padding: "10px 10px",
								border: B,
								borderRadius: 14,
								textAlign: "left",
								...opt(sel),
							}}
						>
							<span
								style={{ fontSize: 14, fontWeight: 600, whiteSpace: "nowrap" }}
							>
								{label(t)}
							</span>
							<span style={{ ...mono, fontSize: 12, color: "#5A6166" }}>
								{x.rp(t.price)}
							</span>
						</button>
					);
				})}
			</fieldset>
		</div>
	);
}
