"use client";

/** Layar wizard fase 4–5 — nama cetakan, desain, dashboard, kontak, verifikasi, cek & kirim. */
import {
	AtSign,
	Calendar as CalIcon,
	CirclePlus,
	House,
	Image as ImageIco,
	Images,
	Info,
	LayoutTemplate,
	ListChecks,
	LockKeyhole,
	Mail,
	MapPin,
	MessageCircle,
	Package,
	Palette,
	ShieldCheck,
	Sparkles,
	Store,
	Type,
	User,
	Wallet,
} from "lucide-react";
import { QRCodeSVG } from "qrcode.react";
import { type CSSProperties, type KeyboardEvent, useState } from "react";
import { parseInstagram } from "@/lib/portal/core";
import { FMTS, PRIVACY_URL, REFUND_URL, TERMS_URL, THEMES } from "./content";
import type { Draft } from "./logic";
import { Label, Numbered } from "./steps-acara";
import { col, inputStyle, link, sub13 } from "./steps-kit";
import {
	B,
	Dot,
	ErrLine,
	IconChip,
	INK,
	mono,
	opt,
	PrintPreview,
	SOFT,
} from "./ui";
import type { Ctx } from "./use-booking";

// ── 4a Nama di cetakan ──────────────────────────────────────────────────────

export function TitleStep({ x }: { x: Ctx }) {
	const s = x.s;
	const err =
		x.touched.title && s.title.trim().length < 2
			? "Isi nama yang mau tercetak, ya."
			: "";
	return (
		<div style={col(14, { padding: "20px 16px 140px" })}>
			<div style={{ position: "relative" }}>
				<input
					className="in"
					data-auto
					value={s.title}
					onChange={(e) => x.set({ title: e.target.value })}
					onBlur={() => x.touch("title")}
					onKeyDown={x.onEnter}
					maxLength={40}
					enterKeyHint="next"
					placeholder={x.ev ? `Contoh: ${x.ev.ph}` : "Contoh: Rina & Dimas"}
					aria-label="Nama di cetakan"
					aria-invalid={!!err}
					style={{
						height: 60,
						border: `1.5px solid ${err ? "#9A5536" : "#E1E4DE"}`,
						borderRadius: 16,
						background: "#fcfcfa",
						padding: "0 64px 0 16px",
						fontSize: 19,
						fontWeight: 600,
						width: "100%",
					}}
				/>
				<span
					style={{
						position: "absolute",
						right: 14,
						top: 21,
						...mono,
						fontSize: 12,
						color: "#5A6166",
					}}
				>
					{s.title.length}/40
				</span>
			</div>
			{err && <ErrLine text={err} size={14} />}
			<div
				style={{
					display: "flex",
					flexWrap: "wrap",
					gap: 8,
					alignItems: "center",
				}}
			>
				<span style={{ fontSize: 13, fontWeight: 600, color: "#5A6166" }}>
					Contoh:
				</span>
				{(x.ev?.ideas ?? ["Rina & Dimas", "The Wedding of R & D"]).map((t) => (
					<button
						key={t}
						type="button"
						onClick={() => x.set({ title: t })}
						style={{
							height: 38,
							padding: "0 14px",
							border: "1.5px solid #E1E4DE",
							borderRadius: 999,
							background: "#fcfcfa",
							fontSize: 13,
							fontWeight: 600,
							whiteSpace: "nowrap",
						}}
					>
						{t}
					</button>
				))}
			</div>
			<div className="only-m">
				<div
					style={{
						marginTop: 4,
						border: B,
						borderRadius: 22,
						background: "#F7E7DD",
						overflow: "hidden",
					}}
				>
					<div
						style={{
							height: 350,
							display: "flex",
							alignItems: "center",
							justifyContent: "center",
						}}
					>
						<div key={x.pvKey} className={x.bumpCls}>
							<PrintPreview
								{...x.pv}
								fmt={x.pvTitleFmt}
								zoom={0.94}
								rot="-2deg"
							/>
						</div>
					</div>
					<div
						style={{
							display: "flex",
							borderTop: B,
							background: "#fcfcfa",
							height: 46,
						}}
					>
						{FMTS.map(([k, l], j) => (
							<button
								key={k}
								type="button"
								aria-pressed={x.pvTitleFmt === k}
								onClick={() => x.setPvAlt(k)}
								style={{
									flex: 1,
									border: 0,
									borderLeft: j ? B : "0",
									background: x.pvTitleFmt === k ? "#F7E7DD" : "#FCFCFA",
									fontSize: 13,
									fontWeight: 600,
								}}
							>
								{l}
							</button>
						))}
					</div>
				</div>
			</div>
			<div
				style={col(0, {
					border: B,
					borderRadius: 18,
					background: "#fcfcfa",
					padding: "6px 14px",
				})}
			>
				<span style={{ fontSize: 13, fontWeight: 600, padding: "8px 0 4px" }}>
					Yang tercetak di frame
				</span>
				{[
					{
						n: "1",
						bg: "#EFE3BF",
						t: "Nama acara",
						s: s.title
							? `“${s.title}”, dari isian ini.`
							: "Dari isian di atas.",
					},
					{
						n: "2",
						bg: "#F7E7DD",
						t: "Tanggal",
						s: x.dShort
							? `Otomatis: ${x.dShort}.`
							: "Otomatis dari langkah Acaramu.",
					},
					{
						n: "3",
						bg: "#EEF0EB",
						t: "Desain frame",
						s: "Warna dan ornamen dibuat tim Tetra sesuai temamu.",
					},
				].map((r) => (
					<div
						key={r.n}
						style={{
							display: "flex",
							gap: 12,
							alignItems: "flex-start",
							padding: "10px 0",
							borderTop: "1px solid #E1E4DE",
						}}
					>
						<Dot size={24} font={11} mono bg={r.bg}>
							{r.n}
						</Dot>
						<span style={col(2)}>
							<span style={{ fontSize: 14, fontWeight: 600 }}>{r.t}</span>
							<span style={sub13}>{r.s}</span>
						</span>
					</div>
				))}
			</div>
		</div>
	);
}

// ── 4b Intip desain ─────────────────────────────────────────────────────────

/** Template asli: yang ukurannya cocok dengan format pilihan klien tampil duluan. */
export function sortTemplates(x: Ctx) {
	const want =
		x.s.fmt === "strip"
			? "2R"
			: x.s.fmt === "4r"
				? "4R"
				: x.s.fmt === "polaroid"
					? "polaroid"
					: null;
	return [...x.templates].sort(
		(a, b) => Number(b.frame === want) - Number(a.frame === want),
	);
}

export function DesignStep({ x }: { x: Ctx }) {
	return (
		<div style={col(14, { padding: "20px 16px 140px" })}>
			<div className="only-m">
				<div style={col(8)}>
					<span style={{ fontSize: 13, fontWeight: 600 }}>
						Intip katalog template
					</span>
					<div
						className="noscroll"
						style={{
							display: "flex",
							gap: 10,
							overflowX: "auto",
							margin: "0 -16px",
							padding: "2px 16px 8px",
						}}
					>
						{x.templates.length > 0
							? sortTemplates(x).map((t) => (
									<a
										key={t.id}
										href={t.url ?? "#"}
										target="_blank"
										rel="noopener noreferrer"
										style={{
											flex: "none",
											display: "flex",
											flexDirection: "column",
											alignItems: "center",
											// Alas kartu: frame utuh di dalam, sudut membulat hanya di kartu.
											padding: "8px 8px 0",
											border: B,
											borderRadius: 16,
											background: "#fcfcfa",
											textDecoration: "none",
										}}
									>
										{/* biome-ignore lint/performance/noImgElement: pratinjau template bertanda tangan R2. */}
										<img
											src={t.url ?? ""}
											loading="lazy"
											decoding="async"
											alt={t.name}
											style={{
												// Tinggi tetap, lebar ikut rasio kanvas: kartu mengikuti frame.
												height: 180,
												width: "auto",
												aspectRatio: t.ratio,
												objectFit: "contain",
												display: "block",
												borderRadius: 2,
												boxShadow: "0 1px 3px rgba(20,24,20,0.14)",
											}}
										/>
										<span
											style={{
												padding: "8px 6px",
												fontSize: 12,
												fontWeight: 600,
												textAlign: "center",
												lineHeight: 1.25,
											}}
										>
											{t.name}
											<span
												style={{
													display: "block",
													...mono,
													fontSize: 10,
													fontWeight: 600,
													color: "#5A6166",
												}}
											>
												{t.frame}
											</span>
										</span>
									</a>
								))
							: THEMES.map(([k, l]) => (
									<button
										key={k}
										type="button"
										aria-pressed={x.s.theme === k}
										onClick={() => x.set({ theme: k })}
										style={{
											flex: "none",
											width: 112,
											display: "flex",
											flexDirection: "column",
											padding: 0,
											border: B,
											borderRadius: 16,
											overflow: "hidden",
											...opt(x.s.theme === k),
										}}
									>
										<span
											style={{
												height: 150,
												width: "100%",
												display: "flex",
												alignItems: "center",
												justifyContent: "center",
												background: "#F2F3EF",
												borderBottom: B,
											}}
										>
											<PrintPreview
												{...x.pv}
												fmt={x.pvTitleFmt}
												theme={k}
												zoom={0.38}
												rot="0deg"
											/>
										</span>
										<span
											style={{
												padding: "9px 6px",
												fontSize: 13,
												fontWeight: 600,
												textAlign: "center",
												width: "100%",
											}}
										>
											{l}
										</span>
									</button>
								))}
					</div>
				</div>
			</div>
			<div style={col(10)}>
				<InfoCard
					icon={LayoutTemplate}
					tint="#F7E7DD"
					t="Pilih dari katalog"
					s="Template siap pakai. Tinggal pilih, nama dan tanggalmu otomatis masuk."
				/>
				<InfoCard
					icon={Palette}
					tint="#F7E7DD"
					t="Desain custom"
					s="Ceritakan tema, warna, atau kirim referensi. Tim desain Tetra yang membuatkan."
				/>
			</div>
			<div
				style={{
					display: "flex",
					gap: 12,
					alignItems: "center",
					padding: "12px 14px",
					border: B,
					borderRadius: 16,
					background: "#EFE3BF",
				}}
			>
				<LockKeyhole size={20} strokeWidth={2} style={{ flex: "none" }} />
				<span style={{ fontSize: 13, lineHeight: 1.45 }}>
					<b>Terbuka setelah DP.</b> Diatur dari dashboard booking kamu.
				</span>
			</div>
		</div>
	);
}

function InfoCard({
	icon,
	tint,
	t,
	s,
}: {
	icon: typeof Palette;
	tint: string;
	t: string;
	s: string;
}) {
	return (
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
			<IconChip icon={icon} tint={tint} />
			<span style={col(3)}>
				<span style={{ fontSize: 15, fontWeight: 600 }}>{t}</span>
				<span style={{ fontSize: 13, lineHeight: 1.45, color: "#3D4347" }}>
					{s}
				</span>
			</span>
		</div>
	);
}

// ── 4e Intip dashboard ──────────────────────────────────────────────────────

export const DASH_TILES = [
	{
		icon: Palette,
		badge: "Setelah DP",
		t: "Pilih desain frame",
		bg: "#F7E7DD",
	},
	{ icon: ListChecks, badge: "0/3", t: "Lengkapi data", bg: "#FCFCFA" },
	{ icon: Wallet, badge: "DP", t: "Pembayaran", bg: "#EFE3BF" },
	{ icon: Images, badge: "H+1", t: "Galeri foto acara", bg: "#EEF0EB" },
];

export function DashStep({ x }: { x: Ctx }) {
	const list = [
		{
			icon: Palette,
			tint: "#F7E7DD",
			t: "Desain frame",
			s: "Pilih template atau ajukan desain custom, lalu setujui hasilnya.",
			badge: "Setelah DP",
			badgeBg: "#EFE3BF",
		},
		{
			icon: ListChecks,
			tint: "#D9E8DF",
			t: "Lengkapi data acara",
			s: "Venue, PIC hari H, rundown. Isi bertahap, tersimpan otomatis.",
			badge: "Langsung",
			badgeBg: "#D9E8DF",
		},
		{
			icon: Wallet,
			tint: "#F7E7DD",
			t: "DP & pelunasan",
			s: "Lihat tagihan dan unggah bukti transfer.",
			badge: "Langsung",
			badgeBg: "#D9E8DF",
		},
		{
			icon: Images,
			tint: "#EEF0EB",
			t: "Galeri foto acara",
			s: "Semua foto booth bisa dilihat dan diunduh setelah acara.",
			badge: "Setelah acara",
			badgeBg: "#FCFCFA",
		},
	];
	return (
		<div style={col(14, { padding: "20px 16px 140px" })}>
			<div className="only-m">
				<div
					style={{
						border: B,
						borderRadius: 20,
						background: "#fcfcfa",
						overflow: "hidden",
						boxShadow: SOFT,
					}}
				>
					<div
						style={{
							display: "flex",
							justifyContent: "space-between",
							alignItems: "center",
							padding: "12px 14px",
							background: "#F7E7DD",
							borderBottom: B,
						}}
					>
						<span style={col(1)}>
							<span style={{ fontSize: 11, fontWeight: 600, color: "#3D4347" }}>
								DASHBOARD BOOKING
							</span>
							<span style={{ fontSize: 15, fontWeight: 600 }}>
								{x.dashTitle}
							</span>
						</span>
						<span
							style={{
								flex: "none",
								...mono,
								fontSize: 11,
								padding: "3px 8px",
								border: B,
								borderRadius: 999,
								background: "#fcfcfa",
								whiteSpace: "nowrap",
							}}
						>
							{x.dashCountdown}
						</span>
					</div>
					<div
						style={{
							display: "grid",
							gridTemplateColumns: "repeat(2,minmax(0,1fr))",
							gap: 8,
							padding: 10,
						}}
					>
						{DASH_TILES.map((t) => (
							<div
								key={t.t}
								style={col(8, {
									padding: 10,
									border: B,
									borderRadius: 12,
									background: t.bg,
								})}
							>
								<span
									style={{
										display: "flex",
										justifyContent: "space-between",
										alignItems: "center",
									}}
								>
									<t.icon size={18} strokeWidth={2} />
									<span style={{ fontSize: 10, fontWeight: 600 }}>
										{t.badge}
									</span>
								</span>
								<span
									style={{ fontSize: 13, fontWeight: 600, lineHeight: 1.25 }}
								>
									{t.t}
								</span>
							</div>
						))}
					</div>
				</div>
			</div>
			<div
				style={col(0, {
					border: B,
					borderRadius: 18,
					background: "#fcfcfa",
					padding: "4px 14px",
				})}
			>
				{list.map((r, i) => (
					<div
						key={r.t}
						style={{
							display: "flex",
							gap: 12,
							alignItems: "flex-start",
							padding: "12px 0",
							borderBottom: i < list.length - 1 ? "1px solid #E1E4DE" : "0",
						}}
					>
						<IconChip
							icon={r.icon}
							tint={r.tint}
							size={38}
							radius={11}
							iconSize={18}
						/>
						<span style={col(2, { flex: 1 })}>
							<span
								style={{
									display: "flex",
									justifyContent: "space-between",
									gap: 8,
									alignItems: "center",
								}}
							>
								<span style={{ fontSize: 15, fontWeight: 600 }}>{r.t}</span>
								<span
									style={{
										flex: "none",
										fontSize: 11,
										fontWeight: 600,
										padding: "2px 8px",
										border: B,
										borderRadius: 999,
										background: r.badgeBg,
										whiteSpace: "nowrap",
									}}
								>
									{r.badge}
								</span>
							</span>
							<span style={sub13}>{r.s}</span>
						</span>
					</div>
				))}
			</div>
		</div>
	);
}

// ── 4c Kontak + WO ──────────────────────────────────────────────────────────

function WaInput({
	value,
	onChange,
	onBlur,
	bc = INK,
	h = 54,
	r = 14,
	fs = 17,
	fw = 700,
	extra,
}: {
	value: string;
	onChange: (v: string) => void;
	onBlur?: () => void;
	bc?: string;
	h?: number;
	r?: number;
	fs?: number;
	fw?: number;
	extra?: Record<string, unknown>;
}) {
	return (
		<div style={{ position: "relative" }}>
			<span
				style={{
					position: "absolute",
					left: 0,
					top: 0,
					bottom: 0,
					width: 62,
					display: "flex",
					alignItems: "center",
					justifyContent: "center",
					...mono,
					fontSize: 16,
					fontWeight: 600,
					borderRight: "1.5px solid #E1E4DE",
					pointerEvents: "none",
				}}
			>
				+62
			</span>
			<input
				className="in"
				type="tel"
				inputMode="tel"
				value={value}
				onChange={(e) => onChange(e.target.value)}
				onBlur={onBlur}
				placeholder="812 3456 7890"
				{...extra}
				style={{
					height: h,
					border: `1.5px solid ${bc}`,
					borderRadius: r,
					background: "#fcfcfa",
					padding: "0 14px 0 76px",
					...mono,
					fontSize: fs,
					fontWeight: fw,
					width: "100%",
				}}
			/>
		</div>
	);
}

export function ContactStep({ x }: { x: Ctx }) {
	const igList = parseInstagram(x.s.ig);
	const s = x.s;
	const v = x.v;
	const T = x.touched;
	const fErr = (k: "name" | "wa" | "email", msg: string) =>
		T[k] && !v[k] ? msg : "";
	const nameErr = fErr("name", "Nama belum diisi.");
	const waErr = fErr("wa", "Nomor WhatsApp belum valid. Contoh: 812 3456 7890");
	const emailErr = fErr(
		"email",
		"Format email belum benar. Contoh: nama@email.com",
	);
	const waLock = !v.name;
	const emailLock = !(v.name && v.wa);
	return (
		<>
			<div style={col(6, { padding: "22px 16px 0" })}>
				<Numbered n={1} ok={v.name}>
					<Label text="Nama kamu" />
					<span style={{ ...sub13, marginTop: -4 }}>
						Pemesan sekaligus pemilik acara.
					</span>
					<input
						className="in"
						data-auto
						data-field="name"
						autoComplete="name"
						enterKeyHint="next"
						placeholder="Nama lengkap"
						aria-label="Nama kamu"
						aria-invalid={!!nameErr}
						value={s.name}
						maxLength={80}
						onChange={(e) => x.set({ name: e.target.value })}
						onBlur={() => x.touch("name")}
						onKeyDown={x.onEnter}
						style={inputStyle(nameErr ? "#9A5536" : "#E1E4DE")}
					/>
					{nameErr && <ErrLine text={nameErr} />}
				</Numbered>
				<Numbered n={2} ok={v.wa} lock={waLock}>
					<Label
						text="Nomor WhatsApp"
						right={x.verifiedNow ? "✓ Terverifikasi" : undefined}
						rightMuted={false}
					/>
					<span style={{ ...sub13, marginTop: -4 }}>
						Kode verifikasi dan semua kabar booking dikirim ke sini.
					</span>
					<WaInput
						value={s.wa}
						onChange={(wa) => x.set({ wa })}
						onBlur={() => x.touch("wa")}
						bc={waErr ? "#9A5536" : "#E1E4DE"}
						extra={{
							"data-field": "wa",
							autoComplete: "tel-national",
							enterKeyHint: "next",
							disabled: waLock,
							onKeyDown: x.onEnter,
							"aria-label": "Nomor WhatsApp",
							"aria-invalid": !!waErr,
						}}
					/>
					{waErr && <ErrLine text={waErr} />}
				</Numbered>
				<Numbered n={3} ok={!!s.email.trim() && v.email} lock={emailLock}>
					<Label text="Email" right="Opsional" />
					<span style={{ ...sub13, marginTop: -4 }}>
						Untuk kirim invoice dan kuitansi.
					</span>
					<input
						className="in"
						data-field="email"
						type="email"
						inputMode="email"
						autoComplete="email"
						enterKeyHint="next"
						placeholder="nama@email.com"
						aria-label="Email"
						aria-invalid={!!emailErr}
						disabled={emailLock}
						value={s.email}
						maxLength={120}
						onChange={(e) => x.set({ email: e.target.value })}
						onBlur={() => x.touch("email")}
						onKeyDown={x.onEnter}
						style={inputStyle(emailErr ? "#9A5536" : "#E1E4DE")}
					/>
					{emailErr && <ErrLine text={emailErr} />}
				</Numbered>
				<Numbered n={4} ok={igList.length > 0} lock={emailLock} last pb={4}>
					<Label text="Instagram" right="Opsional" />
					<span style={{ ...sub13, marginTop: -4 }}>
						IG pengantin, perusahaan/acara, atau WO/EO. Di halaman foto, tamu
						diarahkan untuk <b>follow dan tag akun ini</b> saat upload ke story,
						jadi acaramu ikut ramai di Instagram.
					</span>
					<input
						className="in"
						data-field="ig"
						autoComplete="off"
						autoCapitalize="none"
						enterKeyHint="done"
						placeholder="@rinadimas @bahagia.organizer"
						aria-label="Instagram"
						disabled={emailLock}
						value={s.ig}
						maxLength={240}
						onChange={(e) => x.set({ ig: e.target.value })}
						onBlur={() => x.set({ ig: igList.map((h) => `@${h}`).join(" ") })}
						onKeyDown={x.onEnter}
						style={{ ...inputStyle(), ...mono, fontSize: 16 }}
					/>
					<span style={{ fontSize: 12, color: "#5A6166" }}>
						Boleh lebih dari satu (maks. 6). Akun ini ditampilkan di halaman
						foto tamu.
					</span>
				</Numbered>
				<div
					style={{
						display: "flex",
						gap: 10,
						alignItems: "flex-start",
						marginTop: 10,
						padding: "12px 14px",
						border: "1.5px solid #E1E4DE",
						borderRadius: 14,
						background: "#EEF0EB",
						fontSize: 13,
						lineHeight: 1.45,
					}}
				>
					<ShieldCheck
						size={18}
						strokeWidth={2}
						style={{ flex: "none", marginTop: 1 }}
					/>
					<span>
						Nomor & email hanya dipakai untuk booking ini. Tidak ada spam.
					</span>
				</div>
				{x.verifyErr && <ErrLine text={x.verifyErr} size={14} />}
			</div>
			<div style={col(10, { padding: "20px 16px 140px" })}>
				<div
					style={col(2, {
						padding: "14px 4px 2px",
						borderTop: "1px solid #E1E4DE",
					})}
				>
					<span
						style={{
							display: "flex",
							justifyContent: "space-between",
							alignItems: "baseline",
						}}
					>
						<span style={{ fontSize: 17, fontWeight: 600 }}>
							Kamu memesan sebagai…
						</span>
						<span style={{ fontSize: 12, fontWeight: 600, color: "#5A6166" }}>
							Opsional
						</span>
					</span>
				</div>
				{(
					[
						{
							k: "no",
							label: "Pemilik acara / keluarga",
							sub: "Aku sendiri yang punya acara.",
							icon: House,
							tint: "#F7E7DD",
						},
						{
							k: "yes",
							label: "WO / vendor",
							sub: "Memesan untuk klien.",
							icon: Store,
							tint: "#F7E7DD",
						},
					] as const
				).map((o) => (
					<button
						key={o.k}
						type="button"
						aria-pressed={s.wo === o.k}
						onClick={() => x.set({ wo: s.wo === o.k ? null : o.k })}
						style={{
							display: "flex",
							alignItems: "center",
							gap: 14,
							minHeight: 72,
							padding: "12px 14px",
							border: B,
							borderRadius: 18,
							...opt(s.wo === o.k),
							textAlign: "left",
							transition: "background 150ms,box-shadow 150ms",
						}}
					>
						<IconChip icon={o.icon} tint={o.tint} />
						<span style={col(2, { flex: 1 })}>
							<span style={{ fontSize: 15, fontWeight: 600 }}>{o.label}</span>
							<span style={{ fontSize: 13, color: "#3D4347" }}>{o.sub}</span>
						</span>
					</button>
				))}
				{s.wo === "yes" && (
					<div
						className="pop"
						style={col(14, {
							marginTop: 6,
							padding: 16,
							border: B,
							borderRadius: 18,
							background: "#fcfcfa",
						})}
					>
						<div style={col(8)}>
							<label
								htmlFor="bk-wo-name"
								style={{ fontSize: 14, fontWeight: 600 }}
							>
								Nama usaha WO / vendor
							</label>
							<input
								id="bk-wo-name"
								className="in"
								value={s.woName}
								maxLength={120}
								onChange={(e) => x.set({ woName: e.target.value })}
								placeholder="Contoh: Bahagia Organizer"
								style={{
									height: 52,
									border: B,
									borderRadius: 12,
									background: "#fcfcfa",
									padding: "0 14px",
									fontSize: 16,
									fontWeight: 600,
									width: "100%",
								}}
							/>
						</div>
						<div style={col(8)}>
							<span style={{ fontSize: 14, fontWeight: 600 }}>
								WhatsApp klien / pengantin
							</span>
							<WaInput
								value={s.woWa}
								onChange={(woWa) => x.set({ woWa })}
								h={52}
								r={12}
								fs={16}
								fw={600}
								extra={{ "aria-label": "WhatsApp klien" }}
							/>
							<span style={{ fontSize: 13, color: "#5A6166" }}>
								Klien ikut dikabari soal booking ini.
							</span>
						</div>
					</div>
				)}
				{x.kirimRincian && (
					<div
						style={{
							display: "flex",
							gap: 12,
							alignItems: "flex-start",
							marginTop: 18,
							padding: "14px 16px",
							border: B,
							borderRadius: 20,
							background: "#fcfcfa",
						}}
					>
						<IconChip
							icon={MessageCircle}
							tint="#D9E8DF"
							size={40}
							radius={999}
							iconSize={18}
						/>
						<div style={col(8, { flex: 1, minWidth: 0 })}>
							<div style={col(2)}>
								<span style={{ fontSize: 15, fontWeight: 600 }}>
									Belum siap isi data?
								</span>
								<span style={sub13}>
									Kirim rincian pilihanmu ke admin lewat WhatsApp. Admin bantu
									cek jadwal dan lanjutkan bookingnya.
								</span>
							</div>
							<a
								href={x.kirimRincian}
								target="_blank"
								rel="noopener noreferrer"
								onClick={() => x.lapor("rincian")}
								className="press"
								style={{
									alignSelf: "flex-start",
									display: "inline-flex",
									alignItems: "center",
									gap: 8,
									height: 44,
									padding: "0 18px",
									borderRadius: 999,
									boxShadow: "inset 0 0 0 1.5px #E1E4DE",
									background: "#fcfcfa",
									color: INK,
									fontSize: 14,
									fontWeight: 600,
									textDecoration: "none",
								}}
							>
								Kirim rincian ke admin
							</a>
						</div>
					</div>
				)}
			</div>
		</>
	);
}

// ── 4d Verifikasi (klien mengirim kode ke WA Tetra — DR-027) ────────────────

export function OtpStep({ x }: { x: Ctx }) {
	const o = x.otp;
	const chars = (o.code ?? "")
		.replace(/^TP-/, "")
		.padEnd(6, " ")
		.slice(0, 6)
		.split("");
	const emailMode = o.mode === "email";
	return (
		<div style={col(16, { padding: "20px 16px 140px" })}>
			{emailMode ? (
				<label
					style={{
						position: "relative",
						display: "grid",
						gridTemplateColumns: "repeat(6,minmax(0,1fr))",
						gap: 8,
						cursor: "text",
					}}
				>
					{Array.from({ length: 6 }, (_, i) => (
						<span
							// biome-ignore lint/suspicious/noArrayIndexKey: 6 kotak kode tetap.
							key={i}
							style={{
								height: 60,
								border: `1.5px solid ${o.state === "wrong" ? "#9A5536" : "#E1E4DE"}`,
								borderRadius: 14,
								background: "#fcfcfa",
								boxShadow:
									i === Math.min(o.typed.length, 5) && o.state !== "ok"
										? "0 0 0 3px #C3DACB"
										: "none",
								...mono,
								fontSize: 24,
								fontWeight: 600,
								display: "flex",
								alignItems: "center",
								justifyContent: "center",
								transition: "box-shadow 120ms",
							}}
						>
							{o.typed[i] ?? ""}
						</span>
					))}
					<input
						data-auto
						value={o.typed}
						onChange={(e) => x.onEmailCode(e.target.value)}
						inputMode="numeric"
						autoComplete="one-time-code"
						maxLength={6}
						aria-label="Kode verifikasi"
						style={{
							position: "absolute",
							inset: 0,
							opacity: 0,
							fontSize: 16,
							width: "100%",
						}}
					/>
				</label>
			) : (
				<output
					aria-label={`Kode verifikasi ${o.code ?? ""}`}
					style={{
						display: "grid",
						gridTemplateColumns: "repeat(6,minmax(0,1fr))",
						gap: 8,
					}}
				>
					{chars.map((ch, i) => (
						<span
							// biome-ignore lint/suspicious/noArrayIndexKey: 6 kotak kode tetap.
							key={i}
							style={{
								height: 60,
								border: B,
								borderRadius: 14,
								background: "#fcfcfa",
								...mono,
								fontSize: 24,
								fontWeight: 600,
								display: "flex",
								alignItems: "center",
								justifyContent: "center",
							}}
						>
							{ch.trim()}
						</span>
					))}
				</output>
			)}
			{o.state === "wrong" && (
				<ErrLine
					text="Kodenya belum cocok. Cek lagi pesan WhatsApp-nya."
					size={14}
				/>
			)}
			{o.state === "expired" && (
				<div
					style={{
						display: "flex",
						gap: 12,
						alignItems: "center",
						padding: "12px 14px",
						border: B,
						borderRadius: 16,
						background: "#F1D6C6",
						fontSize: 14,
						lineHeight: 1.4,
					}}
				>
					<span style={{ flex: 1 }}>Kodenya sudah kedaluwarsa.</span>
					<button
						type="button"
						onClick={x.resend}
						style={{
							flex: "none",
							height: 40,
							padding: "0 14px",
							border: B,
							borderRadius: 999,
							background: "#fcfcfa",
							fontSize: 14,
							fontWeight: 600,
						}}
					>
						Kirim kode baru
					</button>
				</div>
			)}
			{o.state === "ok" && (
				<div
					className="pop"
					role="status"
					style={{
						display: "flex",
						gap: 12,
						alignItems: "center",
						padding: "12px 14px",
						border: B,
						borderRadius: 16,
						background: "#D9E8DF",
						fontSize: 15,
						fontWeight: 600,
					}}
				>
					<Dot size={28} font={13} ok />
					Nomor terverifikasi
				</div>
			)}
			{o.error && <ErrLine text={o.error} size={14} />}
			<div
				style={{
					display: "flex",
					justifyContent: "space-between",
					alignItems: "center",
					fontSize: 14,
					gap: 12,
					flexWrap: "wrap",
				}}
			>
				{o.state !== "ok" &&
					o.state !== "expired" &&
					(o.wait > 0 ? (
						<span style={{ color: "#5A6166" }}>
							Kirim ulang dalam{" "}
							<span style={{ ...mono, color: INK }}>
								00:{String(o.wait).padStart(2, "0")}
							</span>
						</span>
					) : (
						<button
							type="button"
							onClick={x.resend}
							style={{
								...link,
								padding: "6px 0",
								fontSize: 14,
								textUnderlineOffset: 3,
							}}
						>
							Kirim ulang kode
						</button>
					))}
				<button
					type="button"
					onClick={x.editWa}
					style={{
						...link,
						padding: "6px 0",
						fontSize: 14,
						textUnderlineOffset: 3,
					}}
				>
					Ganti nomor
				</button>
			</div>
			<div
				style={{
					display: "flex",
					gap: 12,
					alignItems: "center",
					padding: 14,
					border: B,
					borderRadius: 16,
					background: "#fcfcfa",
				}}
			>
				<IconChip
					icon={emailMode ? Mail : MessageCircle}
					tint="#D9E8DF"
					size={42}
					radius={12}
					iconSize={20}
				/>
				<span style={{ fontSize: 13, lineHeight: 1.45 }}>
					{emailMode ? (
						<>
							Buka email <b>{x.s.email}</b>, cari pesan dari{" "}
							<b>Tetra Photobooth</b>, lalu ketik 6 angka di atas.
						</>
					) : (
						<>
							Tekan <b>Buka WhatsApp</b>, lalu kirim pesan berisi kode ini ke{" "}
							<b>Tetra Photobooth</b>. Halaman ini lanjut sendiri setelah
							pesannya masuk.
						</>
					)}
				</span>
			</div>
			{!emailMode && o.waUrl && <DesktopWa url={o.waUrl} />}
			{!emailMode && x.s.email.trim() && x.v.email && (
				<button
					type="button"
					onClick={x.toEmail}
					style={{
						...link,
						alignSelf: "flex-start",
						fontSize: 14,
						textUnderlineOffset: 3,
					}}
				>
					WhatsApp tidak bisa? Kirim kode ke email
				</button>
			)}
		</div>
	);
}

/** Desktop: WA biasanya di HP atau sudah terbuka di tab lain — QR + salin pesan. */
function DesktopWa({ url }: { url: string }) {
	const [copied, setCopied] = useState(false);
	const u = new URL(url);
	const num = u.pathname.replace(/\D/g, "");
	const text = u.searchParams.get("text") ?? "";
	const shown =
		`+${num.slice(0, 2)} ${num.slice(2, 5)} ${num.slice(5, 9)} ${num.slice(9)}`.trim();
	return (
		<div className="only-d">
			<div
				style={{
					display: "flex",
					gap: 16,
					alignItems: "center",
					padding: 14,
					border: B,
					borderRadius: 16,
					background: "#fcfcfa",
				}}
			>
				<span
					style={{
						flex: "none",
						padding: 6,
						border: B,
						borderRadius: 12,
						background: "#fcfcfa",
						display: "flex",
					}}
				>
					<QRCodeSVG value={url} size={108} fgColor={INK} />
				</span>
				<span style={col(8, { minWidth: 0 })}>
					<span style={{ fontSize: 14, fontWeight: 600 }}>
						WhatsApp-nya di HP?
					</span>
					<span style={sub13}>
						Scan QR ini dengan kamera HP. Pesannya sudah terisi, tinggal kirim.
					</span>
					<span style={sub13}>
						Atau salin pesannya, lalu kirim ke <b style={mono}>{shown}</b> dari
						WhatsApp Web yang sudah terbuka.
					</span>
					<button
						type="button"
						onClick={() => {
							navigator.clipboard?.writeText(text).then(() => setCopied(true));
							setTimeout(() => setCopied(false), 1500);
						}}
						style={{
							alignSelf: "flex-start",
							height: 40,
							padding: "0 14px",
							border: B,
							borderRadius: 999,
							background: copied ? "#D9E8DF" : "#fcfcfa",
							fontSize: 14,
							fontWeight: 600,
						}}
					>
						{copied ? "Pesan tersalin ✓" : "Salin pesan"}
					</button>
				</span>
			</div>
		</div>
	);
}

/** Isian kode promo di ringkasan (kode dari link ?promo= sudah terisi & dicek). */
function PromoBox({ x }: { x: Ctx }) {
	const r = x.promoRes;
	const [text, setText] = useState(x.s.promo);
	const [open, setOpen] = useState(!!x.s.promo);
	if (!open)
		return (
			<button
				type="button"
				onClick={() => setOpen(true)}
				style={{
					...link,
					alignSelf: "flex-start",
					fontSize: 14,
					textUnderlineOffset: 3,
				}}
			>
				Punya kode promo?
			</button>
		);
	const apply = () => {
		x.set({ promo: text.trim().toUpperCase() });
		x.applyPromo(text, x.gross);
	};
	return (
		<div
			style={col(10, {
				padding: 14,
				border: B,
				borderRadius: 16,
				background: "#fcfcfa",
			})}
		>
			<span style={{ fontSize: 15, fontWeight: 600 }}>Kode promo</span>
			{r.status === "ok" ? (
				<div
					className="pop"
					style={{ display: "flex", gap: 12, alignItems: "center" }}
				>
					<Dot size={28} font={13} ok />
					<span style={col(2, { flex: 1, minWidth: 0 })}>
						<span style={{ fontSize: 15, fontWeight: 600 }}>{r.label}</span>
						<span style={{ fontSize: 13, color: "#3D4347" }}>
							<span style={mono}>{r.code}</span>
							{r.discountIdr > 0
								? ` · hemat ${x.rp(r.discountIdr)}`
								: r.item
									? ` · bonus ${r.item}`
									: ""}
						</span>
					</span>
					<button
						type="button"
						onClick={() => {
							x.set({ promo: "" });
							x.applyPromo("", 0);
							setText("");
						}}
						style={{ ...link, flex: "none" }}
					>
						Hapus
					</button>
				</div>
			) : (
				<div style={{ display: "flex", gap: 8 }}>
					<input
						className="in"
						aria-label="Kode promo"
						placeholder="TAMU-7KQ2M"
						autoCapitalize="characters"
						autoComplete="off"
						value={text}
						maxLength={30}
						onChange={(e) => setText(e.target.value.toUpperCase())}
						onKeyDown={(e) => {
							if (e.key === "Enter") {
								e.preventDefault();
								apply();
							}
						}}
						style={{
							...inputStyle(r.status === "err" ? "#9A5536" : "#E1E4DE", {
								height: 50,
							}),
							...mono,
							fontSize: 16,
							flex: 1,
							minWidth: 0,
						}}
					/>
					<button
						type="button"
						disabled={!text.trim() || r.status === "checking"}
						onClick={apply}
						style={{
							flex: "none",
							height: 50,
							padding: "0 18px",
							border: B,
							borderRadius: 999,
							background: "#fcfcfa",
							fontSize: 15,
							fontWeight: 600,
							opacity: !text.trim() ? 0.5 : 1,
						}}
					>
						{r.status === "checking" ? "Mengecek…" : "Pakai"}
					</button>
				</div>
			)}
			{r.status === "err" && <ErrLine text={r.error} />}
		</div>
	);
}

// ── 5 Cek & kirim ───────────────────────────────────────────────────────────

export function ReviewStep({ x }: { x: Ctx }) {
	const s = x.s;
	const rows: Array<{
		icon: typeof Type;
		k: string;
		v: string;
		to: Draft["screen"];
	}> = [
		{
			icon: x.ev?.icon ?? Sparkles,
			k: "Acara",
			v: x.ev?.label ?? "—",
			to: "type",
		},
		{
			icon: CalIcon,
			k: "Tanggal & jam",
			v: [x.dShort || "—", s.time === "unsure" ? "jam belum pasti" : s.time]
				.filter(Boolean)
				.join(" · "),
			to: "date",
		},
		{
			icon: MapPin,
			k: "Lokasi",
			v:
				[s.venue || "Venue menyusul", s.city].filter(Boolean).join(" · ") +
				(s.mapsUrl ? " · Maps ✓" : ""),
			to: "city",
		},
		{ icon: x.pk?.c.icon ?? Package, k: "Paket", v: x.pkgLine, to: "pkg" },
		{
			icon: ImageIco,
			k: "Backdrop",
			v: x.bdLine,
			to: x.hasFmt ? "fmt" : "backdrop",
		},
		{ icon: CirclePlus, k: "Tambahan", v: x.addLine || "Tidak ada", to: "add" },
		{ icon: Type, k: "Nama di cetakan", v: s.title || "—", to: "title" },
		{
			icon: User,
			k: "Pemesan",
			v:
				[s.name, s.wa && `+62 ${s.wa}${x.verifiedNow ? " ✓" : ""}`]
					.filter(Boolean)
					.join(" · ") || "—",
			to: "contact",
		},
		{ icon: Mail, k: "Email", v: s.email || "Tidak diisi", to: "contact" },
		{
			icon: AtSign,
			k: "Instagram",
			v:
				parseInstagram(s.ig)
					.map((h) => `@${h}`)
					.join(" ") || "Tidak diisi",
			to: "contact",
		},
		{
			icon: Store,
			k: "Lewat WO",
			v: s.wo === "yes" ? `${s.woName} · klien +62 ${s.woWa}` : "Tidak",
			to: "contact",
		},
	];
	const box = (on: boolean): CSSProperties => ({
		flex: "none",
		width: 24,
		height: 24,
		borderRadius: 7,
		border: B,
		background: on ? "#3C705B" : "#FCFCFA",
		color: "#fcfcfa",
		fontSize: 13,
		fontWeight: 600,
		display: "flex",
		alignItems: "center",
		justifyContent: "center",
	});
	return (
		<div style={col(14, { padding: "20px 16px 140px" })}>
			<div
				style={{
					border: B,
					borderRadius: 18,
					background: "#fcfcfa",
					overflow: "hidden",
				}}
			>
				{rows.map((r) => (
					<button
						key={r.k}
						type="button"
						className="rowbtn"
						onClick={() => x.editTo(r.to)}
						style={{
							display: "flex",
							alignItems: "center",
							gap: 12,
							width: "100%",
							padding: "11px 14px",
							border: 0,
							borderBottom: "1px solid #E1E4DE",
							background: "#fcfcfa",
							textAlign: "left",
						}}
					>
						<r.icon
							size={18}
							strokeWidth={2}
							style={{ flex: "none", opacity: 0.85 }}
						/>
						<span style={col(1, { flex: 1, minWidth: 0 })}>
							<span style={{ fontSize: 12, fontWeight: 600, color: "#5A6166" }}>
								{r.k}
							</span>
							<span style={{ fontSize: 14, fontWeight: 600, lineHeight: 1.35 }}>
								{r.v}
							</span>
						</span>
						<span
							style={{
								flex: "none",
								fontSize: 13,
								fontWeight: 600,
								textDecoration: "underline",
								textUnderlineOffset: 3,
							}}
						>
							Ubah
						</span>
					</button>
				))}
				{x.promoRes.status === "ok" && (
					<div
						style={{
							display: "flex",
							justifyContent: "space-between",
							alignItems: "center",
							gap: 12,
							padding: "10px 14px",
							borderTop: "1px solid #E1E4DE",
							background: "#D9E8DF",
						}}
					>
						<span style={{ fontSize: 14, fontWeight: 600 }}>
							Promo · {x.promoRes.label}
							{x.promoRes.item ? ` (bonus ${x.promoRes.item})` : ""}
						</span>
						<span style={{ ...mono, fontSize: 15, fontWeight: 600 }}>
							{x.promoOff > 0 ? `−${x.rp(x.promoOff)}` : "Rp0"}
						</span>
					</div>
				)}
				<div
					style={{
						display: "flex",
						justifyContent: "space-between",
						alignItems: "center",
						padding: 14,
						background: "#F7E7DD",
						borderTop: B,
					}}
				>
					<span style={{ fontSize: 16, fontWeight: 600 }}>Total</span>
					<span
						style={{
							...mono,
							fontSize: 20,
							fontWeight: 600,
							letterSpacing: "-.02em",
						}}
					>
						{x.totalShown}
					</span>
				</div>
				<div
					style={{
						display: "flex",
						justifyContent: "space-between",
						alignItems: "center",
						padding: "12px 14px",
						borderTop: "1px solid #E1E4DE",
					}}
				>
					<span style={{ fontSize: 14, fontWeight: 600 }}>DP minimal</span>
					<span style={{ ...mono, fontSize: 16, fontWeight: 600 }}>
						{x.dpStr}
					</span>
				</div>
			</div>
			<PromoBox x={x} />
			{/* biome-ignore lint/a11y/useSemanticElements: centang kustom sesuai desain v4; role + aria-checked setara checkbox. */}
			<button
				id="bk-consent"
				key={`consent-${x.flash}`}
				type="button"
				role="checkbox"
				aria-checked={s.consent}
				className={x.flash && !s.consent ? "pop" : undefined}
				onClick={() => x.set({ consent: !s.consent })}
				style={{
					display: "flex",
					gap: 12,
					alignItems: "flex-start",
					padding: 14,
					border:
						x.flash && !s.consent
							? "1.5px solid #9A5536"
							: "1.5px solid #E1E4DE",
					borderRadius: 16,
					background: x.flash && !s.consent ? "#F1D6C6" : "transparent",
					textAlign: "left",
				}}
			>
				<span style={box(s.consent)}>{s.consent ? "✓" : ""}</span>
				<span style={{ fontSize: 14, lineHeight: 1.45 }}>
					Aku setuju data booking ini diolah Tetra sesuai{" "}
					<a
						href={PRIVACY_URL}
						target="_blank"
						rel="noopener noreferrer"
						onClick={(e) => e.stopPropagation()}
					>
						kebijakan privasi
					</a>{" "}
					dan{" "}
					<a
						href={TERMS_URL}
						target="_blank"
						rel="noopener noreferrer"
						onClick={(e) => e.stopPropagation()}
					>
						syarat & ketentuan
					</a>
					. <span style={{ color: "#5A6166" }}>Wajib.</span>
				</span>
			</button>
			{/* biome-ignore lint/a11y/useSemanticElements: centang kustom sesuai desain v4; role + aria-checked setara checkbox. */}
			<button
				type="button"
				role="checkbox"
				aria-checked={s.portfolio}
				onClick={() => x.set({ portfolio: !s.portfolio })}
				style={{
					display: "flex",
					gap: 12,
					alignItems: "flex-start",
					padding: 14,
					border: "1.5px solid #E1E4DE",
					borderRadius: 16,
					background: "transparent",
					textAlign: "left",
				}}
			>
				<span style={box(s.portfolio)}>{s.portfolio ? "✓" : ""}</span>
				<span style={{ fontSize: 14, lineHeight: 1.45 }}>
					Boleh, Tetra memakai foto dari acaraku untuk portofolio.{" "}
					<span style={{ color: "#5A6166" }}>Opsional.</span>
				</span>
			</button>
			<div
				style={{
					display: "flex",
					gap: 10,
					alignItems: "flex-start",
					padding: "12px 14px",
					border: "1.5px solid #E1E4DE",
					borderRadius: 14,
					background: "#EEF0EB",
					fontSize: 13,
					lineHeight: 1.45,
				}}
			>
				<Info
					size={18}
					strokeWidth={2}
					style={{ flex: "none", marginTop: 1 }}
				/>
				<span>
					Booking dikirim sebagai <b>draf</b>. Tanggalmu baru terkunci setelah
					DP dibayar.{" "}
					<a href={REFUND_URL} target="_blank" rel="noopener noreferrer">
						Kebijakan refund
					</a>
				</span>
			</div>
			{x.submitErr && <ErrLine text={x.submitErr} size={14} />}
		</div>
	);
}

export type EnterHandler = (e: KeyboardEvent<HTMLInputElement>) => void;
