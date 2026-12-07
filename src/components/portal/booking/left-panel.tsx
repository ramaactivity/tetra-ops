"use client";

/** Panel kiri desktop (≥1024px): konteks per langkah, ringkasan, tiket. */
import { Calendar, LockKeyhole } from "lucide-react";
import type { CSSProperties } from "react";
import "./booking.css";
import { FMT_SCALE, FMTD, FMTS, PHASES, THEMES } from "./content";
import { Logo } from "./intro";
import { dig, rp, type Screen, waFmt } from "./logic";
import { DASH_TILES, Ruler, sortTemplates } from "./steps";
import { B, Dot, IconChip, INK, mono, PrintPreview, SEL, SOFT } from "./ui";
import type { Ctx } from "./use-booking";
// ── Panel kiri desktop ──────────────────────────────────────────────────────

export function LeftPanel({ x, ph }: { x: Ctx; ph: number }) {
	const s = x.s;
	const [t, h] = questions(x);
	const sc = s.screen;
	// Satu baris contoh (Miller/Hick): kolom ikut bentuk frame yang tampil duluan.
	const firstRatio = sortTemplates(x)[0]?.ratio;
	const tplCols = firstRatio === "1 / 3" ? 6 : firstRatio === "3 / 2" ? 3 : 4;
	const stagePrint = ![
		"pkg",
		"dur",
		"add",
		"fmt",
		"contact",
		"otp",
		"title",
		"design",
		"dash",
	].includes(sc);
	const fp = x.pk ?? x.pkgs[0];
	const fa = x.adds.find((a) => a.id === x.addFocus) ?? x.adds[0];
	const chat = x.askAdmin;
	return (
		<>
			<div
				style={{
					display: "flex",
					alignItems: "center",
					justifyContent: "space-between",
				}}
			>
				<Logo h={24} />
				{chat && (
					<a
						href={chat}
						target="_blank"
						rel="noopener noreferrer"
						style={{ fontSize: 14 }}
					>
						Tanya admin
					</a>
				)}
			</div>
			<div
				aria-hidden
				style={{ display: "flex", alignItems: "center", marginTop: 36 }}
			>
				{PHASES.map((l, i) => (
					<div key={l} style={{ display: "flex", alignItems: "center" }}>
						{i > 0 && (
							<span
								style={{
									width: 26,
									borderTop: `2px solid ${i <= ph ? "#3C705B" : "#E1E4DE"}`,
									margin: "0 8px",
								}}
							/>
						)}
						<span style={{ display: "flex", alignItems: "center", gap: 7 }}>
							<Dot
								size={26}
								font={11}
								mono
								ok={i < ph}
								bg={i < ph ? "#3C705B" : i === ph ? INK : "#FCFCFA"}
								fg={i <= ph ? "#FCFCFA" : INK}
							>
								{i + 1}
							</Dot>
							<span style={{ fontSize: 13, fontWeight: i === ph ? 800 : 600 }}>
								{l}
							</span>
						</span>
					</div>
				))}
			</div>
			<div
				key={sc}
				className={x.dir > 0 ? "step-f" : "step-b"}
				style={{
					display: "flex",
					flexDirection: "column",
					gap: 12,
					marginTop: 40,
				}}
			>
				<button
					type="button"
					onClick={x.back}
					style={{
						alignSelf: "flex-start",
						height: 32,
						padding: 0,
						border: 0,
						background: "transparent",
						fontSize: 14,
						fontWeight: 600,
					}}
				>
					← Kembali
				</button>
				<h1
					style={{
						margin: 0,
						fontSize: 44,
						lineHeight: 1.05,
						fontWeight: 600,
						letterSpacing: "-.04em",
						textWrap: "balance",
					}}
				>
					{t}
				</h1>
				{h && (
					<p
						style={{
							margin: 0,
							fontSize: 17,
							lineHeight: 1.45,
							color: "#3D4347",
						}}
					>
						{h}
					</p>
				)}
			</div>
			<div
				style={{
					// Tidak dijepit: layar pendek → panel kiri yang scroll.
					flex: "1 0 auto",
					display: "flex",
					alignItems: "center",
					justifyContent: "center",
					padding: "16px 0",
				}}
			>
				{stagePrint && (
					<div key={x.pvKey} className={x.bumpCls}>
						<PrintPreview {...x.pv} zoom={0.8} rot="3deg" />
					</div>
				)}
				{(sc === "pkg" || sc === "dur") && fp && (
					<Card>
						<div style={{ display: "flex", gap: 14, alignItems: "center" }}>
							<IconChip
								icon={fp.c.icon}
								tint={fp.c.tint}
								size={56}
								radius={15}
								iconSize={28}
							/>
							<span
								style={{ display: "flex", flexDirection: "column", gap: 3 }}
							>
								<span
									style={{
										fontSize: 12,
										fontWeight: 600,
										letterSpacing: ".04em",
										color: "#5A6166",
									}}
								>
									{x.pk ? "PAKET PILIHANMU" : "REKOMENDASI"}
								</span>
								<span
									style={{
										fontSize: 24,
										fontWeight: 600,
										letterSpacing: "-.02em",
										lineHeight: 1.15,
									}}
								>
									{fp.c.name}
								</span>
							</span>
						</div>
						<span style={{ fontSize: 16, lineHeight: 1.55 }}>{fp.c.desc}</span>
						<div
							style={{
								display: "flex",
								flexDirection: "column",
								gap: 6,
								paddingTop: 12,
								borderTop: "1px solid #E1E4DE",
							}}
						>
							{fp.c.points.map((pt) => (
								<span
									key={pt}
									style={{
										display: "flex",
										gap: 10,
										fontSize: 14,
										lineHeight: 1.4,
									}}
								>
									<span style={{ flex: "none", fontWeight: 600 }}>✓</span>
									{pt}
								</span>
							))}
						</div>
						<div
							style={{
								display: "flex",
								justifyContent: "space-between",
								gap: 16,
								alignItems: "flex-end",
								paddingTop: 12,
								borderTop: "1px solid #E1E4DE",
							}}
						>
							<span
								style={{
									fontSize: 14,
									lineHeight: 1.45,
									color: "#3D4347",
									maxWidth: 280,
								}}
							>
								<b style={{ color: INK }}>Cocok untuk:</b> {fp.c.fit}
							</span>
							<span
								style={{
									...mono,
									fontSize: 15,
									fontWeight: 600,
									whiteSpace: "nowrap",
								}}
							>
								mulai {rp(Math.min(...fp.options.map((o) => o.price)))}
							</span>
						</div>
					</Card>
				)}
				{sc === "fmt" && (
					<div
						style={{
							width: "100%",
							display: "flex",
							flexDirection: "column",
							gap: 16,
						}}
					>
						<div
							style={{
								position: "relative",
								display: "flex",
								alignItems: "flex-end",
								justifyContent: "center",
								gap: 16,
								height: 226,
								borderBottom: B,
								padding: "0 0 12px 30px",
							}}
						>
							<Ruler h={330 * 0.6} bottom={12} size={12} />
							{FMTS.map(([k], i) => (
								<div
									key={k}
									className="drop"
									style={
										{
											"--i": i,
											opacity: x.fmtOp(k),
											transition: "opacity 200ms",
										} as CSSProperties
									}
								>
									<PrintPreview
										{...x.pv}
										fmt={k}
										zoom={0.6 * FMT_SCALE[k]}
										rot="0deg"
									/>
								</div>
							))}
						</div>
						<div
							style={{
								display: "grid",
								gridTemplateColumns: "repeat(3,minmax(0,1fr))",
								gap: 14,
							}}
						>
							{FMTS.map(([k, label]) => (
								<div
									key={k}
									style={{
										display: "flex",
										flexDirection: "column",
										gap: 4,
										opacity: x.fmtOp(k),
										transition: "opacity 200ms",
									}}
								>
									<span style={{ fontSize: 15, fontWeight: 600 }}>{label}</span>
									<span style={{ ...mono, fontSize: 12 }}>{FMTD[k][0]}</span>
									<span
										style={{ fontSize: 13, lineHeight: 1.45, color: "#3D4347" }}
									>
										{FMTD[k][1]}
									</span>
								</div>
							))}
						</div>
					</div>
				)}
				{sc === "title" && (
					<div
						style={{
							display: "flex",
							flexDirection: "column",
							alignItems: "center",
							gap: 18,
							paddingTop: 12,
						}}
					>
						<div key={x.pvKey} className={x.bumpCls}>
							<PrintPreview {...x.pv} fmt={x.pvTitleFmt} zoom={1} rot="-2deg" />
						</div>
						<div
							style={{
								display: "flex",
								border: B,
								borderRadius: 12,
								overflow: "hidden",
								height: 40,
								background: "rgba(255,255,255,.5)",
							}}
						>
							{FMTS.map(([k, l], j) => (
								<button
									key={k}
									type="button"
									aria-pressed={x.pvTitleFmt === k}
									onClick={() => x.setPvAlt(k)}
									style={{
										width: 104,
										border: 0,
										borderLeft: j ? B : "0",
										background: x.pvTitleFmt === k ? "#FCFCFA" : "transparent",
										fontSize: 13,
										fontWeight: 600,
									}}
								>
									{l}
								</button>
							))}
						</div>
					</div>
				)}
				{sc === "design" && (
					<div
						style={{
							width: "100%",
							display: "flex",
							flexDirection: "column",
							gap: 14,
						}}
					>
						<div
							style={{
								display: "grid",
								gridTemplateColumns: x.templates.length
									? `repeat(${tplCols},minmax(0,1fr))`
									: "repeat(3,minmax(0,1fr))",
								gap: 12,
							}}
						>
							{x.templates.length > 0
								? sortTemplates(x)
										.slice(0, tplCols)
										.map((t) => (
											<a
												key={t.id}
												href={t.url ?? "#"}
												target="_blank"
												rel="noopener noreferrer"
												style={{
													display: "flex",
													flexDirection: "column",
													alignItems: "center",
													gap: 6,
													padding: "8px 6px",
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
														width: "100%",
														aspectRatio: t.ratio,
														objectFit: "contain",
														// Seperti foto cetak: sudut nyaris siku, tidak memotong desain.
														borderRadius: 2,
														boxShadow: "0 1px 3px rgba(20,24,20,0.14)",
													}}
												/>
												<span
													style={{
														fontSize: 12,
														fontWeight: 600,
														textAlign: "center",
														lineHeight: 1.2,
													}}
												>
													{t.name}
												</span>
											</a>
										))
								: THEMES.map(([k, l]) => (
										<button
											key={k}
											type="button"
											aria-pressed={s.theme === k}
											onClick={() => x.set({ theme: k })}
											style={{
												display: "flex",
												flexDirection: "column",
												alignItems: "center",
												gap: 6,
												padding: "10px 6px 8px",
												border: B,
												borderRadius: 16,
												background: s.theme === k ? "#FCFCFA" : "transparent",
												boxShadow: s.theme === k ? SEL : "none",
												transition: "background 150ms",
											}}
										>
											<PrintPreview
												{...x.pv}
												fmt={x.pvTitleFmt}
												theme={k}
												zoom={0.38}
												rot="0deg"
											/>
											<span style={{ fontSize: 13, fontWeight: 600 }}>{l}</span>
										</button>
									))}
						</div>
						<span
							style={{
								display: "flex",
								gap: 8,
								alignItems: "center",
								justifyContent: "center",
								fontSize: 13,
								fontWeight: 600,
							}}
						>
							<LockKeyhole size={16} strokeWidth={2} />
							{x.templates.length > 0
								? "Katalog template Tetra. Pilihan final setelah DP."
								: "Contoh katalog. Pilihan final setelah DP."}
						</span>
					</div>
				)}
				{sc === "dash" && (
					<div
						className="pop"
						style={{
							width: "100%",
							border: B,
							borderRadius: 22,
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
								padding: "16px 20px",
								background: "#F7E7DD",
								borderBottom: B,
							}}
						>
							<span
								style={{ display: "flex", flexDirection: "column", gap: 2 }}
							>
								<span
									style={{
										fontSize: 11,
										fontWeight: 600,
										letterSpacing: ".06em",
									}}
								>
									DASHBOARD BOOKING
								</span>
								<span
									style={{
										fontSize: 20,
										fontWeight: 600,
										letterSpacing: "-.02em",
									}}
								>
									{x.dashTitle}
								</span>
							</span>
							<span
								style={{
									...mono,
									fontSize: 12,
									padding: "4px 10px",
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
								gap: 10,
								padding: 14,
							}}
						>
							{DASH_TILES.map((tl) => (
								<div
									key={tl.t}
									style={{
										display: "flex",
										flexDirection: "column",
										gap: 14,
										padding: 14,
										border: B,
										borderRadius: 14,
										background: tl.bg,
										minHeight: 104,
									}}
								>
									<span
										style={{
											display: "flex",
											justifyContent: "space-between",
											alignItems: "center",
										}}
									>
										<IconChip
											icon={tl.icon}
											tint="#fcfcfa"
											size={34}
											radius={10}
											iconSize={17}
										/>
										<span
											style={{
												fontSize: 11,
												fontWeight: 600,
												padding: "2px 8px",
												border: B,
												borderRadius: 999,
												background: "#fcfcfa",
											}}
										>
											{tl.badge}
										</span>
									</span>
									<span style={{ fontSize: 15, fontWeight: 600 }}>{tl.t}</span>
								</div>
							))}
						</div>
						<div
							style={{
								display: "flex",
								gap: 10,
								alignItems: "center",
								margin: "0 14px 14px",
								padding: "12px 14px",
								border: "1.5px solid #E1E4DE",
								borderRadius: 12,
								fontSize: 13,
							}}
						>
							<span
								style={{
									width: 10,
									height: 10,
									borderRadius: 5,
									background: "#3C705B",
									border: B,
								}}
							/>
							Status: Draf · tanggal terkunci setelah DP
						</div>
					</div>
				)}
				{(sc === "contact" || sc === "otp") && <Ticket x={x} />}
				{sc === "add" && fa && (
					<Card>
						<div style={{ display: "flex", gap: 14, alignItems: "center" }}>
							<IconChip
								icon={fa.c.icon}
								tint={fa.c.tint}
								size={56}
								radius={15}
								iconSize={28}
							/>
							<span
								style={{ display: "flex", flexDirection: "column", gap: 3 }}
							>
								<span
									style={{
										fontSize: 12,
										fontWeight: 600,
										letterSpacing: ".04em",
										color: "#5A6166",
									}}
								>
									APA INI?
								</span>
								<span
									style={{
										fontSize: 24,
										fontWeight: 600,
										letterSpacing: "-.02em",
									}}
								>
									{fa.c.name}
								</span>
							</span>
						</div>
						<span style={{ fontSize: 16, lineHeight: 1.55 }}>{fa.c.desc}</span>
						<span
							style={{
								...mono,
								fontSize: 15,
								fontWeight: 600,
								paddingTop: 12,
								borderTop: "1px solid #E1E4DE",
							}}
						>
							{fa.priceLine}
						</span>
					</Card>
				)}
			</div>
			{x.total > 0 && (
				<div
					style={{
						display: "flex",
						justifyContent: "space-between",
						alignItems: "center",
						padding: "14px 18px",
						border: B,
						borderRadius: 16,
						background: "#fcfcfa",
						boxShadow: SOFT,
					}}
				>
					<span style={{ display: "flex", flexDirection: "column", gap: 2 }}>
						<span style={{ fontSize: 12, fontWeight: 600, color: "#5A6166" }}>
							Total
						</span>
						<span
							style={{
								...mono,
								fontSize: 24,
								fontWeight: 600,
								letterSpacing: "-.02em",
							}}
						>
							{x.totalShown}
						</span>
					</span>
					<span
						style={{
							display: "flex",
							flexDirection: "column",
							gap: 2,
							textAlign: "right",
						}}
					>
						<span style={{ fontSize: 12, fontWeight: 600, color: "#5A6166" }}>
							DP minimal
						</span>
						<span style={{ ...mono, fontSize: 16, fontWeight: 600 }}>
							{x.dpStr}
						</span>
					</span>
				</div>
			)}
		</>
	);
}

function Card({ children }: { children: React.ReactNode }) {
	return (
		<div
			className="pop"
			style={{
				width: "100%",
				display: "flex",
				flexDirection: "column",
				gap: 14,
				padding: 22,
				border: B,
				borderRadius: 22,
				background: "#fcfcfa",
				boxShadow: SOFT,
			}}
		>
			{children}
		</div>
	);
}

export function Ticket({ x }: { x: Ctx }) {
	const s = x.s;
	const v = x.v;
	const rows = [
		{
			icon: x.ev?.icon,
			k: "Acara",
			v: [x.ev?.label, s.title].filter(Boolean).join(" · ") || "—",
		},
		{
			icon: undefined,
			k: "Tanggal",
			v:
				[x.dShort, s.time === "unsure" ? "jam belum pasti" : s.time]
					.filter(Boolean)
					.join(" · ") || "—",
		},
		{
			icon: x.pk?.c.icon,
			k: "Paket",
			v: x.pk ? `${x.pk.c.name} · ${s.dur ?? "—"} jam` : "—",
		},
	];
	const contact = [
		{ k: "Nama", v: s.name || "…", on: !!s.name, ok: v.name },
		{
			k: "WhatsApp",
			v: s.wa ? `+62 ${s.wa}` : "…",
			on: !!s.wa,
			ok: x.verifiedNow,
		},
		{
			k: "Email",
			v: s.email || "opsional",
			on: !!s.email,
			ok: !!s.email && v.email,
		},
		{
			k: "Lewat WO",
			v: s.wo === "yes" ? s.woName || "…" : s.wo === "no" ? "Tidak" : "—",
			on: !!s.wo,
			ok: s.wo === "no" || (s.wo === "yes" && v.woName && v.woWa),
		},
	];
	return (
		<div
			className="pop"
			style={{
				width: "100%",
				border: B,
				borderRadius: 22,
				background: "#fcfcfa",
				boxShadow: SOFT,
				overflow: "hidden",
			}}
		>
			<div
				style={{
					display: "flex",
					justifyContent: "space-between",
					alignItems: "center",
					padding: "16px 22px",
					background: "#EFE3BF",
					borderBottom: B,
				}}
			>
				<span style={{ fontSize: 13, fontWeight: 600, letterSpacing: ".06em" }}>
					TIKET BOOKING
				</span>
				<span
					style={{
						...mono,
						fontSize: 12,
						fontWeight: 600,
						padding: "3px 8px",
						border: B,
						borderRadius: 999,
						background: "#fcfcfa",
					}}
				>
					DRAF
				</span>
			</div>
			<div
				style={{
					padding: "8px 22px 12px",
					display: "flex",
					flexDirection: "column",
				}}
			>
				{rows.map((r) => {
					const I = r.icon;
					return (
						<div
							key={r.k}
							style={{
								display: "flex",
								gap: 12,
								alignItems: "center",
								padding: "9px 0",
							}}
						>
							<span
								style={{
									width: 18,
									flex: "none",
									opacity: 0.8,
									display: "flex",
								}}
							>
								{I ? (
									<I size={18} strokeWidth={2} />
								) : (
									<Calendar size={18} strokeWidth={2} />
								)}
							</span>
							<span
								style={{
									width: 70,
									flex: "none",
									fontSize: 13,
									color: "#5A6166",
								}}
							>
								{r.k}
							</span>
							<span
								style={{ flex: 1, minWidth: 0, fontSize: 14, fontWeight: 600 }}
							>
								{r.v}
							</span>
						</div>
					);
				})}
			</div>
			<div
				style={{
					position: "relative",
					height: 0,
					borderTop: "1px solid #E1E4DE",
				}}
			>
				<span
					style={{
						position: "absolute",
						left: -12,
						top: -12,
						width: 22,
						height: 22,
						borderRadius: 11,
						background: "#D9E8DF",
						border: B,
					}}
				/>
				<span
					style={{
						position: "absolute",
						right: -12,
						top: -12,
						width: 22,
						height: 22,
						borderRadius: 11,
						background: "#D9E8DF",
						border: B,
					}}
				/>
			</div>
			<div
				style={{
					padding: "14px 22px 18px",
					display: "flex",
					flexDirection: "column",
				}}
			>
				<span
					style={{
						fontSize: 12,
						fontWeight: 600,
						letterSpacing: ".06em",
						color: "#5A6166",
						paddingBottom: 4,
					}}
				>
					PEMESAN
				</span>
				{contact.map((r) => (
					<div
						key={r.k}
						style={{
							display: "flex",
							gap: 12,
							alignItems: "center",
							padding: "8px 0",
						}}
					>
						<Dot
							size={20}
							font={10}
							ok={!!r.ok}
							ring={r.ok ? "#3C705B" : "#E1E4DE"}
						/>
						<span
							style={{
								width: 74,
								flex: "none",
								fontSize: 13,
								color: "#5A6166",
							}}
						>
							{r.k}
						</span>
						<span
							style={{
								flex: 1,
								minWidth: 0,
								fontSize: 15,
								fontWeight: 600,
								color: r.on ? INK : "#8A9095",
								overflow: "hidden",
								textOverflow: "ellipsis",
								whiteSpace: "nowrap",
							}}
						>
							{r.v}
						</span>
					</div>
				))}
			</div>
		</div>
	);
}

export function questions(x: Ctx): [string, string] {
	const s = x.s;
	const first = x.first;
	const pk = x.pk;
	const Q: Partial<Record<Screen, [string, string]>> = {
		type: ["Hai! Acara apa yang mau kamu rayakan?", ""],
		date: [
			x.ev ? `${x.ev.label}! Kapan hari H-nya?` : "Kapan hari H-nya?",
			"Pilih tanggal, lalu jam mulainya.",
		],
		city: [
			"Di mana acaranya?",
			"Kota wajib. Venue dan link Maps boleh menyusul.",
		],
		pkg: ["Mau booth yang mana?", "Ketuk paket untuk lihat penjelasannya."],
		dur: [pk ? `Berapa jam ${pk.c.name}?` : "Berapa jam?", ""],
		fmt: x.polaroidExtra
			? [
					"Hasil cetak",
					`Bandingkan ukurannya. Polaroid tambah ${x.polaroidExtra}.`,
				]
			: [
					"Hasil cetak & backdrop",
					"Bandingkan ukurannya. Harga tidak berubah.",
				],
		backdrop: [
			"Backdrop-nya pakai punya siapa?",
			"Backdrop = latar di belakang booth.",
		],
		add:
			s.pkg === "guest_cam"
				? [
						"Berapa tamu yang ikut memotret?",
						"Pilih satu paket Snapbook, lalu tambahan kalau perlu.",
					]
				: ["Mau tambah sesuatu?", "Opsional, boleh dilewati."],
		title: [
			"Nama apa yang tercetak di frame?",
			"Ini yang tercetak di frame foto.",
		],
		design: [
			"Desain frame-nya kamu pilih nanti",
			"Dari katalog template atau custom. Ketuk template untuk intip.",
		],
		dash: [
			first ? `${first}, ini dashboard kamu nanti` : "Ini dashboard kamu nanti",
			"Setelah kirim booking, semua diatur dari sini.",
		],
		contact: [
			first ? `Hai ${first}! Tinggal data kontak` : "Kenalan dulu, ya",
			"Sekali isi: nama, WhatsApp, email, Instagram, dan info WO. Yang opsional boleh dikosongkan.",
		],
		otp:
			x.otp.mode === "email"
				? ["Cek email kamu", `Kode 6 digit dikirim ke ${s.email.trim()}.`]
				: [
						"Kirim kode ke WhatsApp Tetra",
						`Kirim dari nomor +62 ${waFmt(dig(s.wa))}, ya.`,
					],
		review: [
			first ? `Ini booking kamu, ${first}` : "Ini booking kamu",
			"Ketuk baris mana saja untuk mengubah.",
		],
	};
	return Q[s.screen] ?? ["", ""];
}
