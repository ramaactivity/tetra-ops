"use client";

/** Layar wizard fase 1 — acara: jenis, tanggal + jam, lokasi. */
import {
	Clock,
	ExternalLink,
	Link as LinkIcon,
	Map as MapIcon,
	MapPin,
	Minus,
	Plus,
} from "lucide-react";
import type { CSSProperties, ReactNode } from "react";
import { CITIES, TIMES } from "./content";
import type { YMD } from "./logic";
import { col, inputStyle, link, sub13 } from "./steps-kit";
import {
	B,
	Dot,
	ErrLine,
	IconChip,
	INK,
	mono,
	Notice,
	opt,
	SEL,
	SOFT,
} from "./ui";
import type { Ctx } from "./use-booking";

// ── 1a Jenis acara ──────────────────────────────────────────────────────────

export function TypeStep({ x }: { x: Ctx }) {
	return (
		<div
			style={{
				padding: "20px 16px 168px",
				display: "grid",
				gridTemplateColumns: "repeat(2,minmax(0,1fr))",
				gap: 10,
			}}
		>
			{x.events.map((e) => {
				const sel = x.s.event === e.id;
				return (
					<button
						key={e.id}
						type="button"
						className="shrink"
						aria-pressed={sel}
						onClick={() => x.pick({ event: e.id })}
						style={
							{
								"--s": ".96",
								position: "relative",
								display: "flex",
								flexDirection: "column",
								justifyContent: "space-between",
								gap: 16,
								minHeight: 112,
								...(e.id === "other"
									? {
											gridColumn: "1 / -1",
											minHeight: 76,
											flexDirection: "row",
											alignItems: "center",
											justifyContent: "flex-start",
										}
									: {}),
								padding: 14,
								border: B,
								borderRadius: 18,
								...opt(sel),
								textAlign: "left",
							} as CSSProperties
						}
					>
						<IconChip icon={e.icon} tint={e.tint} />
						<span style={{ fontSize: 15, fontWeight: 600, lineHeight: 1.25 }}>
							{e.label}
						</span>
						{sel && (
							<span style={{ position: "absolute", right: 10, top: 10 }}>
								<Dot size={26} font={13} ok />
							</span>
						)}
					</button>
				);
			})}
		</div>
	);
}

// ── 1b Tanggal + jam ────────────────────────────────────────────────────────

/** Kalender bulan + tanda penuh. Dipakai langkah tanggal & "Cek tanggal" di pembuka. */
export function MonthCal({
	x,
	onPick,
}: {
	x: Ctx;
	onPick: (d: YMD & { full: boolean }) => void;
}) {
	const s = x.s;
	const { y, m } = s.cal;
	const lead = (new Date(y, m, 1).getDay() + 6) % 7;
	const nd = new Date(y, m + 1, 0).getDate();
	const atMin = y < x.today.y || (y === x.today.y && m <= x.today.m);
	// Tanggal penuh bulan ini belum termuat → jangan bisa dipilih (nanti terbaca "tersedia" padahal penuh).
	const wait = !x.calReady && !x.calFailed;
	return (
		<>
			<div
				style={col(4, {
					background: "#fcfcfa",
					border: B,
					borderRadius: 20,
					padding: "8px 10px 12px",
				})}
			>
				<div
					style={{
						display: "flex",
						alignItems: "center",
						justifyContent: "space-between",
					}}
				>
					<button
						type="button"
						aria-label="Bulan sebelumnya"
						disabled={atMin}
						onClick={() =>
							x.set({ cal: m ? { y, m: m - 1 } : { y: y - 1, m: 11 } })
						}
						style={calNav(atMin ? 0.25 : 1)}
					>
						‹
					</button>
					<span style={{ fontSize: 16, fontWeight: 600 }}>
						{x.monthName(m)} {y}
					</span>
					<button
						type="button"
						aria-label="Bulan berikutnya"
						onClick={() =>
							x.set({
								cal: m === 11 ? { y: y + 1, m: 0 } : { y, m: m + 1 },
							})
						}
						style={calNav(1)}
					>
						›
					</button>
				</div>
				<div
					aria-hidden
					style={{
						display: "grid",
						gridTemplateColumns: "repeat(7,minmax(0,1fr))",
						textAlign: "center",
						fontSize: 12,
						fontWeight: 600,
						color: "#5A6166",
						height: 24,
						alignItems: "center",
					}}
				>
					{["Sen", "Sel", "Rab", "Kam", "Jum", "Sab", "Min"].map((d) => (
						<span key={d}>{d}</span>
					))}
				</div>
				<div
					style={{
						display: "grid",
						gridTemplateColumns: "repeat(7,minmax(0,1fr))",
						gap: 3,
					}}
				>
					{Array.from({ length: lead }, (_, i) => (
						// biome-ignore lint/suspicious/noArrayIndexKey: sel kosong pengisi awal bulan.
						<span key={`l${i}`} />
					))}
					{Array.from({ length: nd }, (_, i) => {
						const d = i + 1;
						const past = x.isPast(y, m, d);
						const full = !past && x.isFull(y, m, d);
						const sel = s.date?.y === y && s.date.m === m && s.date.d === d;
						return (
							<button
								key={d}
								type="button"
								disabled={past || wait}
								aria-pressed={sel}
								aria-label={`${d} ${x.monthName(m)}${full ? ", penuh" : ""}`}
								onClick={() => onPick({ y, m, d, full })}
								style={{
									height: 44,
									padding: 0,
									border: sel ? B : "1.5px solid transparent",
									borderRadius: 999,
									background: sel
										? full
											? "#F1D6C6"
											: "#C3DACB"
										: "transparent",
									color: past ? "#C5CAC3" : full ? "#8A9095" : INK,
									textDecoration: full ? "line-through" : "none",
									...mono,
									fontSize: 15,
									fontWeight: sel ? 800 : 500,
									transition: "background 120ms",
								}}
							>
								{d}
							</button>
						);
					})}
				</div>
			</div>
			<div
				style={{
					display: "flex",
					gap: 14,
					fontSize: 12,
					fontWeight: 600,
					color: "#5A6166",
					padding: "0 4px",
				}}
			>
				<span style={{ display: "flex", gap: 6, alignItems: "center" }}>
					<span
						style={{
							width: 12,
							height: 12,
							borderRadius: 4,
							background: "#C3DACB",
							border: B,
						}}
					/>
					Pilihanmu
				</span>
				<span style={{ display: "flex", gap: 6, alignItems: "center" }}>
					<span style={{ textDecoration: "line-through", ...mono }}>17</span>
					Penuh
				</span>
			</div>
			{x.calFailed && (
				<span style={{ fontSize: 13, lineHeight: 1.45, color: "#3D4347" }}>
					Ketersediaan bulan ini belum bisa dicek. Tanggal tetap bisa dipilih,
					admin yang memastikan.
				</span>
			)}
		</>
	);
}

export function DateStep({ x }: { x: Ctx }) {
	const s = x.s;
	const ok = !!s.date && !s.date.full;
	const calOpen = !(s.calShut && ok);
	return (
		<>
			<div
				style={col(14, {
					padding: `16px 16px ${ok ? "0" : "140px"}`,
				})}
			>
				{s.calShut && ok && (
					<div
						className="pop"
						style={{
							display: "flex",
							gap: 12,
							alignItems: "center",
							padding: "12px 14px",
							border: B,
							borderRadius: 16,
							background: "#D9E8DF",
							boxShadow: SEL,
						}}
					>
						<Dot size={30} font={14} ok />
						<span style={col(1, { flex: 1 })}>
							<span style={{ fontSize: 15, fontWeight: 600 }}>
								{x.dateLong}
							</span>
							<span style={{ fontSize: 13 }}>Tanggal masih tersedia</span>
						</span>
						<button
							type="button"
							onClick={() => x.set({ calShut: false })}
							style={{
								flex: "none",
								height: 40,
								padding: "0 12px",
								border: B,
								borderRadius: 999,
								background: "#fcfcfa",
								fontSize: 13,
								fontWeight: 600,
							}}
						>
							Ubah
						</button>
					</div>
				)}
				{calOpen && <MonthCal x={x} onPick={x.pickDate} />}
				{ok && !s.calShut && (
					<Notice kind="ok" shadow>
						<b>{x.dateLong}</b> masih tersedia!
					</Notice>
				)}
				{s.date?.full && (
					<Notice kind="bad">
						<b>{x.dateLong}</b> sudah penuh. Coba tanggal lain, ya.
					</Notice>
				)}
			</div>
			{ok && <TimeBlock x={x} />}
		</>
	);
}

const calNav = (op: number): CSSProperties => ({
	width: 44,
	height: 44,
	border: 0,
	borderRadius: 12,
	background: "transparent",
	fontSize: 20,
	opacity: op,
});

function TimeBlock({ x }: { x: Ctx }) {
	const s = x.s;
	const manualUsed = !!s.time && s.time !== "unsure" && !TIMES.includes(s.time);
	const pad = (n: number) => String(n).padStart(2, "0");
	const manualVal = `${pad(x.mH)}:${pad(x.mM)}`;
	const spin = (label: string, v: number, dec: () => void, inc: () => void) => (
		<span style={col(4, { alignItems: "center" })}>
			<span style={{ fontSize: 11, fontWeight: 600, color: "#5A6166" }}>
				{label}
			</span>
			<span
				style={{
					display: "flex",
					alignItems: "center",
					border: B,
					borderRadius: 12,
					overflow: "hidden",
					background: "#fcfcfa",
					height: 52,
				}}
			>
				<button
					className="ico"
					type="button"
					onClick={dec}
					aria-label={`Kurangi ${label}`}
					style={{
						width: 42,
						height: "100%",
						border: 0,
						background: "#fcfcfa",
						fontSize: 18,
						fontWeight: 600,
					}}
				>
					<Minus size={18} strokeWidth={2.5} aria-hidden />
				</button>
				<span
					style={{
						width: 46,
						textAlign: "center",
						...mono,
						fontSize: 22,
						fontWeight: 600,
					}}
				>
					{pad(v)}
				</span>
				<button
					className="ico"
					type="button"
					onClick={inc}
					aria-label={`Tambah ${label}`}
					style={{
						width: 42,
						height: "100%",
						border: 0,
						borderLeft: B,
						background: "#C3DACB",
						fontSize: 18,
						fontWeight: 600,
					}}
				>
					<Plus size={18} strokeWidth={2.5} aria-hidden />
				</button>
			</span>
		</span>
	);
	return (
		<div className="pop" style={col(10, { padding: "4px 16px 140px" })}>
			<div
				style={{
					display: "flex",
					justifyContent: "space-between",
					alignItems: "baseline",
					padding: "0 4px",
				}}
			>
				<span style={{ fontSize: 17, fontWeight: 600 }}>Jam mulai</span>
				<span style={{ fontSize: 12, color: "#3D4347" }}>
					Kami cek slot booth-nya
				</span>
			</div>
			<div
				style={{
					display: "grid",
					gridTemplateColumns: "repeat(4,minmax(0,1fr))",
					gap: 8,
				}}
			>
				{TIMES.map((t) => (
					<button
						key={t}
						type="button"
						className="shrink"
						aria-pressed={s.time === t}
						onClick={() => x.set({ time: t })}
						style={
							{
								"--s": ".95",
								height: 48,
								border: B,
								borderRadius: 14,
								...opt(s.time === t),
								...mono,
								fontSize: 16,
								fontWeight: 600,
							} as CSSProperties
						}
					>
						{t}
					</button>
				))}
				<button
					type="button"
					onClick={() => x.setManual(true)}
					style={{
						height: 48,
						border: "1.5px solid #E1E4DE",
						borderRadius: 999,
						background: manualUsed ? "#D9E8DF" : "transparent",
						fontSize: 13,
						fontWeight: 600,
						whiteSpace: "nowrap",
					}}
				>
					{manualUsed ? `${s.time} ✓` : "Jam lain"}
				</button>
			</div>
			{x.manual && (
				<div
					className="pop"
					style={col(12, {
						padding: 14,
						border: B,
						borderRadius: 16,
						background: "#fcfcfa",
					})}
				>
					<div
						style={{
							display: "flex",
							justifyContent: "space-between",
							alignItems: "center",
						}}
					>
						<span style={{ fontSize: 15, fontWeight: 600 }}>
							Atur jam sendiri
						</span>
						<button
							type="button"
							onClick={() => x.setManual(false)}
							style={link}
						>
							Tutup
						</button>
					</div>
					<div
						style={{
							display: "flex",
							alignItems: "flex-end",
							justifyContent: "center",
							gap: 10,
						}}
					>
						{spin(
							"Jam",
							x.mH,
							() => x.setMT((x.mH + 23) % 24, x.mM),
							() => x.setMT((x.mH + 1) % 24, x.mM),
						)}
						<span
							style={{
								...mono,
								fontSize: 24,
								fontWeight: 600,
								paddingBottom: 12,
							}}
						>
							:
						</span>
						{spin(
							"Menit",
							x.mM,
							() => x.setMT(x.mH, (x.mM + 45) % 60),
							() => x.setMT(x.mH, (x.mM + 15) % 60),
						)}
					</div>
					<button
						type="button"
						onClick={() => {
							x.set({ time: manualVal });
							x.setManual(false);
						}}
						style={{
							height: 48,
							border: B,
							borderRadius: 999,
							background: "#D9E8DF",
							fontSize: 15,
							fontWeight: 600,
						}}
					>
						Pakai jam {manualVal}
					</button>
				</div>
			)}
			<button
				type="button"
				aria-pressed={s.time === "unsure"}
				onClick={() => x.set({ time: "unsure" })}
				style={{
					display: "flex",
					alignItems: "center",
					gap: 12,
					height: 48,
					padding: "0 14px",
					border: B,
					borderRadius: 999,
					...opt(s.time === "unsure"),
					fontSize: 15,
					fontWeight: 600,
					textAlign: "left",
				}}
			>
				<Clock size={20} strokeWidth={2} />
				Jam belum pasti, nanti dikabari
			</button>
			{x.busy && (
				<Notice kind="bad">
					Slot jam <b>{s.time}</b> sudah terisi di tanggal ini. Pilih jam lain
					atau "Jam belum pasti".
				</Notice>
			)}
		</div>
	);
}

// ── 1c Lokasi ───────────────────────────────────────────────────────────────

/** Isian bernomor vertikal: lingkaran 30px + garis putus-putus. */
export function Numbered({
	n,
	ok,
	lock,
	last,
	children,
	pb = 18,
}: {
	n: number;
	ok: boolean;
	lock?: boolean;
	last?: boolean;
	children: ReactNode;
	pb?: number;
}) {
	return (
		<div
			style={{
				display: "flex",
				gap: 14,
				opacity: lock ? 0.4 : 1,
				transition: "opacity 200ms",
			}}
		>
			<div
				style={col(6, { flex: "none", alignItems: "center", paddingTop: 2 })}
			>
				<Dot
					size={30}
					mono
					ok={ok}
					bg={ok ? "#3C705B" : lock ? "#FCFCFA" : INK}
					fg={ok || !lock ? "#FCFCFA" : INK}
				>
					{n}
				</Dot>
				{!last && (
					<span
						style={{
							flex: 1,
							borderLeft: "1px solid #E1E4DE",
							minHeight: 20,
						}}
					/>
				)}
			</div>
			<div style={col(8, { flex: 1, minWidth: 0, paddingBottom: pb })}>
				{children}
			</div>
		</div>
	);
}

export function Label({
	text,
	right,
	rightMuted = true,
}: {
	text: string;
	right?: ReactNode;
	rightMuted?: boolean;
}) {
	return (
		<span
			style={{
				display: "flex",
				justifyContent: "space-between",
				alignItems: "baseline",
				gap: 8,
			}}
		>
			<span style={{ fontSize: 15, fontWeight: 600 }}>{text}</span>
			{right && (
				<span
					style={{
						fontSize: 12,
						fontWeight: 600,
						color: rightMuted ? "#5A6166" : INK,
						whiteSpace: "nowrap",
					}}
				>
					{right}
				</span>
			)}
		</span>
	);
}

export function CityStep({ x }: { x: Ctx }) {
	const s = x.s;
	const q = [s.venue, s.city].filter(Boolean);
	return (
		<div style={col(6, { padding: "22px 16px 140px" })}>
			<Numbered n={1} ok={s.city.trim().length >= 3}>
				<Label text="Kota" right="Wajib" rightMuted={false} />
				<input
					className="in"
					data-auto
					value={s.city}
					onChange={(e) => x.set({ city: e.target.value })}
					onKeyDown={x.onEnter}
					autoComplete="address-level2"
					enterKeyHint="next"
					placeholder="Contoh: Bogor"
					aria-label="Kota"
					style={inputStyle()}
				/>
				<div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
					{CITIES.map((c) => (
						<button
							key={c}
							type="button"
							onClick={() => x.set({ city: c })}
							style={{
								height: 36,
								padding: "0 12px",
								border: B,
								borderRadius: 999,
								background: s.city === c ? "#C3DACB" : "#FCFCFA",
								fontSize: 13,
								fontWeight: 600,
								transition: "background 120ms",
							}}
						>
							{c}
						</button>
					))}
				</div>
			</Numbered>
			<Numbered n={2} ok={!!s.venue.trim()}>
				<Label text="Nama venue" right="Boleh menyusul" />
				<span style={{ ...sub13, marginTop: -4 }}>
					Nama yang biasa kamu sebut, mis. "Gedung Kirana".
				</span>
				<input
					className="in"
					value={s.venue}
					onChange={(e) => x.set({ venue: e.target.value })}
					onKeyDown={x.onEnter}
					enterKeyHint="next"
					placeholder="Nama gedung, hotel, atau rumah"
					aria-label="Nama venue"
					maxLength={120}
					style={inputStyle()}
				/>
			</Numbered>
			<Numbered n={3} ok={!!s.mapsUrl} last pb={0}>
				<Label text="Lokasi di Google Maps" right="Boleh menyusul" />
				<span style={{ ...sub13, marginTop: -4 }}>
					Nama di Maps kadang beda. Link ini membantu tim kami menemukan
					lokasinya.
				</span>
				{!s.mapsUrl && (
					<>
						<a
							href={x.mapsSearch}
							target="_blank"
							rel="noopener noreferrer"
							style={{
								display: "flex",
								alignItems: "center",
								gap: 10,
								height: 50,
								padding: "0 14px",
								border: B,
								borderRadius: 999,
								background: "#D9E8DF",
								fontSize: 15,
								fontWeight: 400,
								textDecoration: "none",
								boxShadow: SOFT,
							}}
						>
							<MapIcon size={18} strokeWidth={2} />
							<span style={{ flex: 1 }}>
								{q.length
									? `Cari "${q.join(", ")}" di Maps`
									: "Cari di Google Maps"}
							</span>
							<ExternalLink size={16} strokeWidth={2} />
						</a>
						<div style={{ position: "relative" }}>
							<LinkIcon
								size={18}
								strokeWidth={2}
								style={{ position: "absolute", left: 14, top: 17 }}
							/>
							<input
								className="in"
								value={x.mapsIn}
								onChange={(e) => x.onMapsIn(e.target.value)}
								type="url"
								inputMode="url"
								placeholder="Tempel link dari tombol Bagikan"
								aria-label="Link Google Maps"
								style={{
									height: 52,
									border: "1.5px solid #E1E4DE",
									borderRadius: 14,
									background: "#fcfcfa",
									padding: "0 14px 0 42px",
									fontSize: 16,
									fontWeight: 600,
									width: "100%",
								}}
							/>
						</div>
						{x.mapsErr && (
							<ErrLine text="Itu bukan link Google Maps. Salin dari tombol Bagikan di Maps." />
						)}
					</>
				)}
				{!!s.mapsUrl && (
					<div
						className="pop"
						style={{
							display: "flex",
							gap: 12,
							alignItems: "center",
							padding: "10px 12px",
							border: B,
							borderRadius: 14,
							background: "#fcfcfa",
						}}
					>
						<span
							style={{
								flex: "none",
								width: 44,
								height: 44,
								borderRadius: 10,
								border: B,
								background:
									"repeating-linear-gradient(0deg,transparent 0 9px,#E1E4DE 9px 10px),repeating-linear-gradient(90deg,#D9E8DF 0 9px,#E1E4DE 9px 10px)",
								display: "flex",
								alignItems: "center",
								justifyContent: "center",
							}}
						>
							<MapPin size={18} strokeWidth={2} />
						</span>
						<span style={col(1, { flex: 1, minWidth: 0 })}>
							<span style={{ fontSize: 14, fontWeight: 600 }}>
								✓ Link Maps tersimpan
							</span>
							<span
								style={{
									...mono,
									fontSize: 11,
									color: "#3D4347",
									overflow: "hidden",
									textOverflow: "ellipsis",
									whiteSpace: "nowrap",
								}}
							>
								{s.mapsUrl}
							</span>
						</span>
						<button
							type="button"
							onClick={() => x.set({ mapsUrl: "" })}
							style={{ ...link, flex: "none" }}
						>
							Ganti
						</button>
					</div>
				)}
			</Numbered>
		</div>
	);
}
