"use client";

/** Layar pembuka wizard: hero, cek tanggal (DateCheck), tombol Tanya admin melayang. */
import { CalendarSearch, LogIn, MessageCircle, X } from "lucide-react";
import { type CSSProperties, useEffect, useRef } from "react";
import "./booking.css";
import { EVENTS, MON3, PKG } from "./content";
import type { Draft } from "./logic";
import { MonthCal } from "./steps";
import { B, Cta, Notice, PrintPreview, SOFT } from "./ui";
import { type Ctx, LS } from "./use-booking";

// ── Pembuka ─────────────────────────────────────────────────────────────────

function Circle({ style }: { style: CSSProperties }) {
	return (
		<div
			aria-hidden
			style={{ position: "absolute", borderRadius: "50%", ...style }}
		/>
	);
}

function resumeLine(r: Draft): string {
	const e = EVENTS.find((x) => x.id === r.event);
	const k = r.pkg ? PKG[r.pkg] : null;
	return (
		[e?.label, r.date && `${r.date.d} ${MON3[r.date.m]} ${r.date.y}`, k?.name]
			.filter(Boolean)
			.join(" · ") || "Booking belum selesai"
	);
}

export function Intro({ x }: { x: Ctx }) {
	const r = x.resume;
	const doResume = () => {
		if (!r) return;
		x.set({
			...r,
			calShut: !!r.date && !r.date.full,
			// Kode dari link ?promo= menang atas draf lama.
			promo: x.s.promo || r.promo || "",
		});
		x.setResume(null);
		history.pushState({ bk: r.screen }, "");
	};
	const fresh = () => {
		try {
			localStorage.removeItem(LS);
		} catch {}
		x.setResume(null);
		x.go("type");
	};
	const pv = { title: "Nama acaramu", date: "TANGGAL ACARAMU" };
	return (
		<>
			<DateCheck x={x} />
			{/* HP */}
			<div className="only-m">
				<Circle
					style={{
						right: -70,
						top: -96,
						width: 280,
						height: 280,
						background: "#C3DACB",
					}}
				/>
				<Circle
					style={{
						left: -60,
						top: 284,
						width: 170,
						height: 170,
						background: "#F7E7DD",
					}}
				/>
				<div
					className="step-f"
					style={{
						flex: 1,
						minHeight: 0,
						position: "relative",
						display: "flex",
						flexDirection: "column",
						padding: "6px 24px 0",
					}}
				>
					<div
						style={{
							display: "flex",
							alignItems: "center",
							justifyContent: "space-between",
							position: "relative",
							zIndex: 3,
						}}
					>
						<Logo h={22} />
						<a
							href="/akun"
							style={{
								height: 40,
								padding: "0 14px",
								display: "flex",
								alignItems: "center",
								gap: 6,
								borderRadius: 999,
								background: "#fcfcfa",
								boxShadow: SOFT,
								fontSize: 14,
								fontWeight: 600,
								textDecoration: "none",
							}}
						>
							<LogIn size={16} strokeWidth={2} aria-hidden />
							Masuk
						</a>
					</div>
					<div style={{ height: 380, flex: "none", position: "relative" }}>
						<div
							className="rise"
							style={
								{
									"--i": 0,
									position: "absolute",
									left: 18,
									top: 46,
									zIndex: 1,
								} as CSSProperties
							}
						>
							<PrintPreview fmt="strip" {...pv} zoom={0.86} rot="-9deg" />
						</div>
						<div
							className="rise"
							style={
								{
									"--i": 2,
									position: "absolute",
									right: 6,
									top: 70,
									zIndex: 1,
								} as CSSProperties
							}
						>
							<PrintPreview fmt="4r" {...pv} zoom={0.7} rot="8deg" />
						</div>
						<div
							className="rise"
							style={
								{
									"--i": 1,
									position: "absolute",
									left: 84,
									top: 28,
									zIndex: 2,
								} as CSSProperties
							}
						>
							<PrintPreview fmt="polaroid" {...pv} zoom={0.78} rot="2deg" />
						</div>
					</div>
					<div
						style={{
							display: "flex",
							flexDirection: "column",
							gap: 10,
							position: "relative",
							zIndex: 2,
						}}
					>
						<h1
							style={{
								margin: 0,
								fontSize: 34,
								lineHeight: 1.04,
								fontWeight: 600,
								letterSpacing: "-.045em",
								textWrap: "balance",
							}}
						>
							Amankan tanggalmu. Kenangannya kami yang cetak.
						</h1>
						<p style={{ margin: 0, fontSize: 15, color: "#3D4347" }}>
							Sekitar 2 menit. Tanggal terkunci setelah DP.
						</p>
					</div>
				</div>
				<div
					style={{
						position: "absolute",
						left: 0,
						right: 0,
						bottom: 0,
						padding:
							"16px 18px max(30px, calc(12px + env(safe-area-inset-bottom)))",
						display: "flex",
						flexDirection: "column",
						gap: 10,
						zIndex: 3,
					}}
				>
					{r ? (
						<div
							style={{
								display: "flex",
								flexDirection: "column",
								gap: 12,
								padding: 16,
								border: B,
								borderRadius: 18,
								background: "#fcfcfa",
								boxShadow: SOFT,
							}}
						>
							<span
								style={{ display: "flex", flexDirection: "column", gap: 3 }}
							>
								<span style={{ fontSize: 16, fontWeight: 600 }}>
									Lanjutkan draf booking kamu?
								</span>
								<span style={{ fontSize: 13, color: "#3D4347" }}>
									{resumeLine(r)}
								</span>
							</span>
							<Cta onClick={doResume} style={{ height: 52, fontSize: 16 }}>
								Lanjutkan
							</Cta>
							<button
								type="button"
								onClick={fresh}
								style={{
									height: 32,
									border: 0,
									background: "transparent",
									fontSize: 14,
									fontWeight: 600,
									textDecoration: "underline",
									textUnderlineOffset: 3,
								}}
							>
								Mulai dari awal
							</button>
							<a
								href="/akun"
								style={{
									height: 40,
									display: "flex",
									alignItems: "center",
									justifyContent: "center",
									gap: 8,
									borderTop: "1px solid #E1E4DE",
									paddingTop: 8,
									fontSize: 14,
									fontWeight: 600,
									textDecoration: "none",
								}}
							>
								<LogIn size={16} strokeWidth={2} />
								Sudah booking? Masuk ke dashboard
							</a>
						</div>
					) : x.fromLink ? (
						<>
							<span style={{ fontSize: 14, color: "#3D4347" }}>
								Data acaramu dari chat sudah kami isi. Tinggal cek, lalu pilih
								tambahan.
							</span>
							<Cta
								onClick={() => x.go(x.linkGap)}
								style={{ height: 58, fontSize: 17 }}
							>
								Lanjutkan booking
							</Cta>
						</>
					) : (
						<>
							<Cta
								onClick={() => x.setHeroCal(true)}
								style={{
									height: 58,
									display: "flex",
									alignItems: "center",
									justifyContent: "center",
									gap: 10,
								}}
							>
								<CalendarSearch size={20} strokeWidth={2} aria-hidden />
								Cek tanggal acaramu
							</Cta>
							<button
								type="button"
								className="press"
								onClick={() => x.go("type")}
								style={{
									height: 48,
									border: B,
									borderRadius: 999,
									background: "#fcfcfa",
									fontSize: 15,
									fontWeight: 600,
								}}
							>
								Belum tahu tanggalnya? Mulai booking
							</button>
						</>
					)}
				</div>
			</div>
			{/* Desktop */}
			<div className="only-d">
				<Circle
					style={{
						right: -120,
						top: -140,
						width: 520,
						height: 520,
						background: "#C3DACB",
					}}
				/>
				<Circle
					style={{
						left: -110,
						bottom: -130,
						width: 380,
						height: 380,
						background: "#F7E7DD",
					}}
				/>
				<div
					style={{
						position: "relative",
						zIndex: 2,
						height: 72,
						flex: "none",
						display: "flex",
						alignItems: "center",
						justifyContent: "space-between",
						padding: "0 48px",
					}}
				>
					<Logo h={26} />
					<a
						href="/akun"
						className="press"
						style={
							{
								"--o": "4px",
								height: 46,
								padding: "0 18px",
								display: "flex",
								alignItems: "center",
								gap: 8,
								border: B,
								borderRadius: 999,
								background: "#fcfcfa",
								boxShadow: SOFT,
								fontSize: 15,
								fontWeight: 600,
								textDecoration: "none",
							} as CSSProperties
						}
					>
						<LogIn size={18} strokeWidth={2} />
						Sudah booking? Masuk ke dashboard
					</a>
				</div>
				<div
					className="step-f"
					style={{
						position: "relative",
						zIndex: 2,
						flex: 1,
						minHeight: 0,
						display: "grid",
						gridTemplateColumns: "minmax(0,1fr) minmax(0,1fr)",
						alignItems: "center",
						padding: "0 48px 0 120px",
						gap: 40,
					}}
				>
					<div style={{ display: "flex", flexDirection: "column", gap: 22 }}>
						<h1
							style={{
								margin: 0,
								fontSize: 76,
								lineHeight: 0.98,
								fontWeight: 600,
								letterSpacing: "-.05em",
								textWrap: "balance",
							}}
						>
							Amankan tanggalmu. Kenangannya kami yang cetak.
						</h1>
						<p
							style={{
								margin: 0,
								fontSize: 19,
								lineHeight: 1.5,
								color: "#3D4347",
								maxWidth: 440,
							}}
						>
							Sekitar 2 menit. Tanggal terkunci setelah DP.
						</p>
						{r ? (
							<div
								style={{
									width: 440,
									display: "flex",
									flexDirection: "column",
									gap: 12,
									padding: 18,
									border: B,
									borderRadius: 18,
									background: "#fcfcfa",
									boxShadow: SOFT,
								}}
							>
								<span
									style={{ display: "flex", flexDirection: "column", gap: 3 }}
								>
									<span style={{ fontSize: 17, fontWeight: 600 }}>
										Lanjutkan draf booking kamu?
									</span>
									<span style={{ fontSize: 14, color: "#3D4347" }}>
										{resumeLine(r)}
									</span>
								</span>
								<div style={{ display: "flex", alignItems: "center", gap: 18 }}>
									<Cta
										onClick={doResume}
										style={{ flex: 1, height: 52, fontSize: 16 }}
									>
										Lanjutkan
									</Cta>
									<button
										type="button"
										onClick={fresh}
										style={{
											border: 0,
											background: "transparent",
											fontSize: 14,
											fontWeight: 600,
											textDecoration: "underline",
											textUnderlineOffset: 3,
										}}
									>
										Mulai dari awal
									</button>
								</div>
							</div>
						) : x.fromLink ? (
							<div
								style={{ display: "flex", flexDirection: "column", gap: 14 }}
							>
								<span style={{ fontSize: 17, color: "#3D4347" }}>
									Data acaramu dari chat sudah kami isi. Tinggal cek, lalu pilih
									tambahan.
								</span>
								<Cta
									onClick={() => x.go(x.linkGap)}
									style={{
										alignSelf: "flex-start",
										whiteSpace: "nowrap",
										height: 64,
										padding: "0 32px",
										fontSize: 19,
									}}
								>
									Lanjutkan booking
								</Cta>
							</div>
						) : (
							<div
								style={{
									display: "flex",
									alignItems: "center",
									gap: 24,
									flexWrap: "wrap",
								}}
							>
								<Cta
									onClick={() => x.setHeroCal(true)}
									style={{
										whiteSpace: "nowrap",
										height: 64,
										padding: "0 30px 0 26px",
										fontSize: 19,
										display: "flex",
										alignItems: "center",
										gap: 12,
									}}
								>
									<CalendarSearch size={22} strokeWidth={2} aria-hidden />
									Cek tanggal acaramu
								</Cta>
								<button
									type="button"
									onClick={() => x.go("type")}
									style={{
										border: 0,
										padding: "8px 0",
										background: "transparent",
										fontSize: 16,
										fontWeight: 600,
										textDecoration: "underline",
										textDecorationColor: "#C3DACB",
										textDecorationThickness: 2,
										textUnderlineOffset: 4,
									}}
								>
									Belum tahu tanggalnya? Mulai booking
								</button>
							</div>
						)}
					</div>
					<div style={{ position: "relative", height: 600 }}>
						<div
							className="rise"
							style={
								{
									"--i": 0,
									position: "absolute",
									left: 30,
									top: 120,
								} as CSSProperties
							}
						>
							<PrintPreview fmt="strip" {...pv} zoom={1.3} rot="-9deg" />
						</div>
						<div
							className="rise"
							style={
								{
									"--i": 2,
									position: "absolute",
									right: 20,
									top: 150,
								} as CSSProperties
							}
						>
							<PrintPreview fmt="4r" {...pv} zoom={1.1} rot="8deg" />
						</div>
						<div
							className="rise"
							style={
								{
									"--i": 1,
									position: "absolute",
									left: 150,
									top: 60,
								} as CSSProperties
							}
						>
							<PrintPreview fmt="polaroid" {...pv} zoom={1.25} rot="2deg" />
						</div>
					</div>
				</div>
			</div>
		</>
	);
}

/** Tombol "Tanya admin" mengambang di layar langkah (HP); pesan WA membawa ringkasan pilihan. */
export function AskAdminFab({ x }: { x: Ctx }) {
	// Kontak punya kartu "Kirim rincian"; OTP sudah mengarah ke WA.
	if (!x.askAdmin || x.s.screen === "otp" || x.s.screen === "contact")
		return null;
	return (
		<div className="only-m">
			<a
				href={x.askAdmin}
				target="_blank"
				rel="noopener noreferrer"
				className="press"
				style={{
					position: "absolute",
					right: 16,
					bottom: x.bar.show ? 108 : 24,
					zIndex: 4,
					height: 44,
					padding: "0 16px 0 12px",
					display: "flex",
					alignItems: "center",
					gap: 8,
					borderRadius: 999,
					background: "#fcfcfa",
					boxShadow:
						"0 2px 6px rgb(35 45 40 / 0.08), 0 16px 32px -12px rgb(35 45 40 / 0.28)",
					fontSize: 14,
					fontWeight: 600,
					textDecoration: "none",
				}}
			>
				<MessageCircle size={18} strokeWidth={2} aria-hidden />
				Tanya admin
			</a>
		</div>
	);
}

/** "Cek tanggal acaramu" di pembuka: kalender ketersediaan → booking tanggal itu (DR-091 P3 #18). */
function DateCheck({ x }: { x: Ctx }) {
	const ref = useRef<HTMLDialogElement>(null);
	useEffect(() => {
		const d = ref.current;
		if (!d) return;
		if (x.heroCal && !d.open) d.showModal();
		if (!x.heroCal && d.open) d.close();
	}, [x.heroCal]);
	const d = x.s.date;
	const ok = !!d && !d.full;
	const go = () => {
		x.set({ calShut: true });
		x.setHeroCal(false);
		x.go("type");
	};
	return (
		<dialog
			ref={ref}
			className="bk-sheet"
			aria-labelledby="cek-tanggal"
			onClose={() => x.setHeroCal(false)}
		>
			<div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
				<div
					style={{
						display: "flex",
						alignItems: "center",
						justifyContent: "space-between",
						gap: 12,
					}}
				>
					<h2
						id="cek-tanggal"
						style={{ margin: 0, fontSize: 20, fontWeight: 600 }}
					>
						Cek tanggal acaramu
					</h2>
					<button
						type="button"
						className="ico shrink"
						aria-label="Tutup"
						onClick={() => x.setHeroCal(false)}
						style={{
							width: 40,
							height: 40,
							border: 0,
							borderRadius: 999,
							background: "#EEF0EB",
						}}
					>
						<X size={18} strokeWidth={2} aria-hidden />
					</button>
				</div>
				<MonthCal x={x} onPick={(v) => x.set({ date: v, calShut: false })} />
				{d && ok && (
					<>
						<Notice kind="ok">
							<b>{x.dateLong}</b> masih tersedia.
						</Notice>
						<Cta onClick={go} style={{ height: 54, fontSize: 16 }}>
							Booking tanggal ini
						</Cta>
					</>
				)}
				{d?.full && (
					<>
						<Notice kind="bad">
							<b>{x.dateLong}</b> sudah penuh. Coba tanggal lain, ya.
						</Notice>
						{x.askAdmin && (
							<a
								href={x.askAdmin}
								target="_blank"
								rel="noopener noreferrer"
								style={{ alignSelf: "center", fontSize: 14 }}
							>
								Tanya admin
							</a>
						)}
					</>
				)}
				{!d && (
					<p style={{ margin: 0, fontSize: 13, color: "#5A6166" }}>
						Tanggal yang dicoret sudah penuh. Tanggal baru terkunci setelah DP.
					</p>
				)}
			</div>
		</dialog>
	);
}

export function Logo({ h }: { h: number }) {
	return (
		// biome-ignore lint/performance/noImgElement: logo statis kecil.
		<img
			src="/portal/tetra-logo.png"
			alt="tetra"
			style={{
				height: h,
				width: "max-content",
				filter: "invert(1)",
				position: "relative",
				zIndex: 2,
			}}
		/>
	);
}
