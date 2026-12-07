"use client";

/**
 * Wizard booking publik v4 (docs/design/booking-v4, "Booking Tetra v4.dc.html").
 * HP: header warna fase + langkah + bar bawah. Desktop ≥1024px: panel kiri
 * kontekstual 600px + langkah di kanan. Satu state draf (logic.ts), autosave ke
 * localStorage; harga & slot dicek ulang server saat kirim (createDraftBooking).
 * State & aksi ada di use-booking.tsx; layar di steps*.tsx, intro.tsx, done.tsx, left-panel.tsx.
 */
import { MessageCircle } from "lucide-react";
import "./booking.css";
import { PCOL, PHASES } from "./content";
import { Done } from "./done";
import { Intro } from "./intro";
import { LeftPanel, questions } from "./left-panel";
import { PHASE } from "./logic";
import { Steps } from "./steps";
import { B, Cta, INK, PrintPreview } from "./ui";
import { type Ctx, type Props, useBooking } from "./use-booking";

export type { Ctx } from "./use-booking";

// ── Komponen utama ──────────────────────────────────────────────────────────

export function BookingWizard(props: Props) {
	const x = useBooking(props);
	const s = x.s;
	const ph = PHASE[s.screen] ?? 0;
	const stageBg = PCOL[ph];
	const bg =
		s.screen === "intro"
			? "#F2F3EF"
			: s.screen === "done"
				? "#D9E8DF"
				: stageBg;
	return (
		<div className="bk bk-app" style={{ background: bg }}>
			{x.offline && (
				<div
					role="status"
					style={{
						flex: "none",
						margin: "6px 12px",
						padding: "10px 14px",
						border: "1.5px solid #E1E4DE",
						borderRadius: 12,
						background: "#EEF0EB",
						fontSize: 13,
						lineHeight: 1.4,
						fontWeight: 600,
						position: "relative",
						zIndex: 4,
					}}
				>
					Koneksi terputus. Isianmu tersimpan, lanjutkan saat sinyal kembali.
				</div>
			)}
			{s.screen === "intro" ? (
				<Intro x={x} />
			) : s.screen === "done" ? (
				<Done x={x} />
			) : (
				<div className="bk-grid">
					<aside className="bk-left" style={{ background: stageBg }}>
						<LeftPanel x={x} ph={ph} />
					</aside>
					<div className="only-m">
						<MobileHeader x={x} ph={ph} />
					</div>
					<div className="bk-right">
						<div className="bk-right-inner">
							<div className="bk-scroll noscroll">
								<div key={s.screen} className={x.dir > 0 ? "step-f" : "step-b"}>
									<Steps x={x} />
								</div>
							</div>
							<BottomBar x={x} />
						</div>
					</div>
				</div>
			)}
		</div>
	);
}

function MobileHeader({ x, ph }: { x: Ctx; ph: number }) {
	const [t, h] = questions(x);
	return (
		<div style={{ flex: "none", padding: "0 8px 16px", borderBottom: B }}>
			<div
				style={{
					display: "grid",
					// Tanya admin di kanan atas (sama dengan desktop) — tidak menutupi konten.
					gridTemplateColumns: "minmax(0,1fr) auto minmax(0,1fr)",
					alignItems: "center",
					height: 48,
				}}
			>
				<button
					type="button"
					onClick={x.back}
					aria-label="Kembali"
					style={{
						width: 44,
						height: 44,
						border: 0,
						borderRadius: 999,
						background: "transparent",
						fontSize: 22,
					}}
				>
					←
				</button>
				<div
					role="img"
					aria-label={`Langkah ${ph + 1} dari 4`}
					style={{ display: "flex", justifyContent: "center", gap: 5 }}
				>
					{PHASES.map((l, i) => (
						<span
							key={l}
							style={{
								height: 8,
								width: i === ph ? 34 : 8,
								borderRadius: 4,
								border: B,
								background: i <= ph ? INK : "#FCFCFA",
								transition: "width 250ms,background 250ms",
							}}
						/>
					))}
				</div>
				{x.askAdmin && x.s.screen !== "otp" ? (
					<a
						href={x.askAdmin}
						target="_blank"
						rel="noopener noreferrer"
						className="press"
						style={{
							justifySelf: "end",
							height: 44,
							padding: "0 12px 0 10px",
							display: "flex",
							alignItems: "center",
							gap: 6,
							borderRadius: 999,
							fontSize: 13,
							fontWeight: 600,
							color: INK,
							textDecoration: "none",
						}}
					>
						<MessageCircle size={16} strokeWidth={2} aria-hidden />
						Tanya admin
					</a>
				) : (
					<span style={{ justifySelf: "end", width: 44 }} />
				)}
			</div>
			<div
				style={{
					display: "flex",
					gap: 12,
					alignItems: "center",
					padding: "6px 12px 0",
					minHeight: 122,
				}}
			>
				<div
					key={x.s.screen}
					className={x.dir > 0 ? "step-f" : "step-b"}
					style={{
						flex: 1,
						minWidth: 0,
						display: "flex",
						flexDirection: "column",
						gap: 6,
					}}
				>
					<span
						style={{ fontSize: 12, fontWeight: 600, letterSpacing: ".04em" }}
					>
						{PHASES[ph].toUpperCase()}
					</span>
					<h1
						style={{
							margin: 0,
							fontSize: 25,
							lineHeight: 1.12,
							fontWeight: 600,
							letterSpacing: "-.035em",
							textWrap: "balance",
						}}
					>
						{t}
					</h1>
					{h && (
						<p
							style={{
								margin: 0,
								fontSize: 14,
								lineHeight: 1.4,
								color: "#3D4347",
							}}
						>
							{h}
						</p>
					)}
				</div>
				{/* Layar ukuran cetak sudah punya panggungnya sendiri: jangan tampil dobel. */}
				{x.s.screen !== "fmt" && (
					<div
						style={{
							flex: "none",
							width: 100,
							display: "flex",
							justifyContent: "center",
						}}
					>
						<div key={x.pvKey} className={x.bumpCls}>
							<PrintPreview {...x.pv} zoom={0.34} rot="4deg" />
						</div>
					</div>
				)}
			</div>
		</div>
	);
}

function BottomBar({ x }: { x: Ctx }) {
	const b = x.bar;
	if (!b.show) return null;
	const consentHint =
		x.s.screen === "review" && !x.s.consent && !x.offline && !b.on;
	return (
		<div
			className="bk-bar"
			style={{ flexDirection: "column", alignItems: "stretch", gap: 8 }}
		>
			{x.total > 0 && x.s.screen !== "review" && (
				<div className="only-m">
					<div
						style={{
							display: "flex",
							justifyContent: "space-between",
							alignItems: "baseline",
							fontSize: 13,
							padding: "0 2px",
						}}
					>
						<span>
							Total{" "}
							<b className="mono" style={{ fontWeight: 600 }}>
								{x.totalShown}
							</b>
						</span>
						<span style={{ color: "#5A6166" }}>
							DP minimal <span className="mono">{x.dpStr}</span>
						</span>
					</div>
				</div>
			)}
			<div style={{ display: "flex", gap: 10, alignItems: "center" }}>
				{b.on ? (
					<Cta onClick={x.barGo} style={{ flex: 1 }}>
						{b.label}
					</Cta>
				) : (
					<button
						type="button"
						// Persetujuan ada di bawah ringkasan: ketuk tombol → scroll ke sana.
						disabled={!consentHint}
						aria-disabled={!consentHint}
						onClick={() => {
							const el = document.getElementById("bk-consent");
							el?.scrollIntoView({ behavior: "smooth", block: "center" });
							x.setFlash((n) => n + 1);
							el?.focus({ preventScroll: true });
						}}
						style={{
							flex: 1,
							height: 56,
							border: "1.5px solid #E1E4DE",
							borderRadius: 999,
							background: "#EEF0EB",
							color: "#8A9095",
							fontSize: 16,
							fontWeight: 600,
						}}
					>
						{b.label}
					</button>
				)}
			</div>
		</div>
	);
}
