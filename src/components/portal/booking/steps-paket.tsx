"use client";

/** Layar wizard fase 2–3 — paket, durasi, format + backdrop, tambahan. */
import { Plus } from "lucide-react";
import { type CSSProperties, Fragment } from "react";
import { noBackdrop } from "@/lib/portal/core";
import {
	BACKDROPS,
	BD_COLORS,
	FMT_SCALE,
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
	return (
		<>
			<div style={col(10, { padding: "20px 16px 0" })}>
				<div className="only-m">
					<div
						style={col(10, {
							border: B,
							borderRadius: 18,
							background: "#fcfcfa",
							padding: "14px 14px 12px",
							marginBottom: 4,
						})}
					>
						<span style={{ fontSize: 13, fontWeight: 600 }}>
							Bandingkan ukuran asli
						</span>
						<div
							style={{
								position: "relative",
								display: "flex",
								alignItems: "flex-end",
								justifyContent: "center",
								gap: 14,
								paddingLeft: 24,
							}}
						>
							<Ruler h={330 * 0.42} bottom={24} size={10} />
							<span
								aria-hidden
								style={{
									position: "absolute",
									left: 24,
									right: 0,
									bottom: 24,
									borderTop: B,
								}}
							/>
							{FMTS.map(([k], i) => (
								<div
									key={k}
									className="drop"
									style={
										{
											"--i": i,
											opacity: x.fmtOp(k),
											transition: "opacity 200ms",
											display: "flex",
											flexDirection: "column",
											alignItems: "center",
											gap: 8,
										} as CSSProperties
									}
								>
									<PrintPreview
										{...x.pv}
										fmt={k}
										zoom={0.42 * FMT_SCALE[k]}
										rot="0deg"
									/>
									<span
										style={{
											...mono,
											fontSize: 11,
											lineHeight: "16px",
											whiteSpace: "nowrap",
										}}
									>
										{FMTD[k][0]}
									</span>
								</div>
							))}
						</div>
					</div>
				</div>
				<div
					style={{
						display: "grid",
						gridTemplateColumns: "repeat(3,minmax(0,1fr))",
						gap: 10,
					}}
				>
					{FMTS.map(([k, label]) => (
						<button
							key={k}
							type="button"
							className="shrink"
							aria-pressed={s.fmt === k}
							onClick={() => x.set({ fmt: k })}
							style={
								{
									"--s": ".96",
									display: "flex",
									flexDirection: "column",
									padding: 0,
									border: B,
									borderRadius: 18,
									overflow: "hidden",
									...opt(s.fmt === k),
								} as CSSProperties
							}
						>
							<span
								style={{
									height: 156,
									width: "100%",
									display: "flex",
									alignItems: "center",
									justifyContent: "center",
									borderBottom: B,
									background: "#F7E7DD",
								}}
							>
								<PrintPreview {...x.pv} fmt={k} zoom={0.38} rot="0deg" />
							</span>
							<span
								style={{
									padding: "12px 6px",
									fontSize: 15,
									fontWeight: 600,
									textAlign: "center",
									width: "100%",
								}}
							>
								{label}
							</span>
						</button>
					))}
				</div>
				{s.fmt && s.fmt !== "later" && (
					<div
						className="pop"
						style={{
							padding: "12px 14px",
							border: B,
							borderRadius: 16,
							background: "#FCFCFA",
							fontSize: 14,
							lineHeight: 1.5,
						}}
					>
						<b>
							{FMTS.find((f) => f[0] === s.fmt)?.[1]} · {FMTD[s.fmt as Fmt][0]}
						</b>{" "}
						· {FMTD[s.fmt as Fmt][1]}
					</div>
				)}
				<button
					type="button"
					aria-pressed={s.fmt === "later"}
					onClick={() => x.set({ fmt: "later" })}
					style={{
						display: "flex",
						alignItems: "center",
						justifyContent: "center",
						height: 56,
						border: B,
						borderRadius: 999,
						...opt(s.fmt === "later"),
						fontSize: 15,
						fontWeight: 600,
					}}
				>
					Belum tahu, nanti saja
				</button>
				<span style={{ fontSize: 13, color: "#5A6166", textAlign: "center" }}>
					{x.polaroidExtra
						? `Strip 2R dan 4R harga sama. Polaroid tambah ${x.polaroidExtra} (Layout Polaroid).`
						: "Harga tidak berubah. Harga mengikuti durasi."}
				</span>
			</div>
			{noBackdrop(s.pkg) ? (
				<div style={{ height: 140 }} />
			) : (
				<BackdropBlock x={x} />
			)}
		</>
	);
}

/** Penggaris 15 cm di kiri perbandingan ukuran: garis bertanda + label tegak (tidak tertutup cetakan). */
export function Ruler({
	h,
	bottom,
	size,
}: {
	/** Tinggi 15 cm dalam px (330 × zoom). */
	h: number;
	bottom: number;
	size: number;
}) {
	return (
		<span
			aria-hidden
			style={{
				position: "absolute",
				left: 0,
				bottom,
				height: h,
				display: "flex",
				gap: 3,
			}}
		>
			<span
				style={{
					writingMode: "vertical-rl",
					transform: "rotate(180deg)",
					textAlign: "center",
					...mono,
					fontSize: size,
					color: "#5A6166",
				}}
			>
				15 cm
			</span>
			<span
				style={{
					width: 5,
					borderTop: RULE,
					borderBottom: RULE,
					borderLeft: RULE,
				}}
			/>
		</span>
	);
}
const RULE = "1px solid #9AA19D";

export function BackdropBlock({
	x,
	standalone,
}: {
	x: Ctx;
	standalone?: boolean;
}) {
	const s = x.s;
	const bdName = BD_COLORS.find((c) => c[0] === s.bdColor)?.[1];
	return (
		<div style={col(10, { padding: "22px 16px 140px" })}>
			{!standalone && (
				<div
					style={col(2, {
						padding: "14px 4px 2px",
						borderTop: "1px solid #E1E4DE",
					})}
				>
					<span style={{ fontSize: 17, fontWeight: 600 }}>Backdrop</span>
					<span style={{ fontSize: 13, color: "#3D4347" }}>
						Latar di belakang booth. Pakai punya siapa?
					</span>
				</div>
			)}
			{BACKDROPS.map((b) => (
				<Fragment key={b.k}>
					<button
						type="button"
						className="shrink"
						aria-pressed={s.backdrop === b.k}
						onClick={() =>
							x.pick({ backdrop: b.k }, !!standalone && b.k !== "tetra")
						}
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
								{BD_COLORS.map(([k, label, hex]) => {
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
					// biome-ignore lint/a11y/noStaticElementInteractions: hover hanya mengganti penjelasan di panel kiri desktop; tombol "Apa ini?" setara untuk keyboard.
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
							<span style={{ fontSize: 15, fontWeight: 600 }}>{a.c.name}</span>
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
								<button
									type="button"
									aria-expanded={open}
									onClick={() => {
										x.setAddOpen(open ? null : a.id);
										x.setAddFocus(a.id);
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
		// biome-ignore lint/a11y/noStaticElementInteractions: hover hanya mengganti penjelasan di panel kiri desktop; tombol "Apa ini?" setara untuk keyboard.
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
