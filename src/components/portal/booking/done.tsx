"use client";

/** Layar sukses setelah booking terkirim. */
import { LockOpen } from "lucide-react";
import "./booking.css";
import { Logo } from "./intro";
import { R, T } from "./steps-kit";
import { B, Cta, Dot, INK, mono, PrintPreview } from "./ui";
import type { Ctx } from "./use-booking";
// ── Sukses ──────────────────────────────────────────────────────────────────

export function Done({ x }: { x: Ctx }) {
	const steps = [
		{
			n: "1",
			dark: true,
			t: "Lengkapi 3 data",
			s: "Nama acara, pemilik acara, dan venue.",
			line: true,
		},
		{
			n: "2",
			dark: false,
			t: `Bayar DP ${x.dpStr}`,
			s: "Transfer, lalu unggah buktinya.",
			line: true,
		},
		{
			n: "3",
			dark: false,
			t: "Tanggal terkunci",
			s: "Setelah admin memverifikasi DP.",
			line: true,
		},
		{
			n: "4",
			dark: false,
			t: "Lunasi sebelum acara",
			s: x.lunasStr
				? `Paling lambat ${x.lunasStr}.`
				: "Paling lambat 1 hari sebelum acara.",
			line: false,
		},
	];
	const open = () => x.router.push(`/akun/booking/${x.code}`);
	const chat = x.adminWa
		? `https://wa.me/${x.adminWa}?text=${encodeURIComponent(`Halo Tetra, saya baru booking dengan kode ${x.code}.`)}`
		: null;
	const nextList = (big: boolean) => (
		<div
			style={{
				display: "flex",
				flexDirection: "column",
				maxWidth: big ? 520 : undefined,
			}}
		>
			{steps.map((n) => (
				<div key={n.n} style={{ display: "flex", gap: big ? 16 : 14 }}>
					<div
						style={{
							display: "flex",
							flexDirection: "column",
							alignItems: "center",
							flex: "none",
						}}
					>
						<Dot
							size={big ? 30 : 24}
							font={big ? 13 : 11}
							mono
							bg={n.dark ? INK : "#fcfcfa"}
							fg={n.dark ? "#fcfcfa" : INK}
						>
							{n.n}
						</Dot>
						{n.line && (
							<span
								style={{
									flex: 1,
									borderLeft: "1px solid #E1E4DE",
									minHeight: big ? 14 : 12,
								}}
							/>
						)}
					</div>
					<div
						style={{
							display: "flex",
							flexDirection: "column",
							gap: 2,
							padding: big ? "5px 0 14px" : "2px 0 12px",
						}}
					>
						<span style={big ? { fontSize: 16, fontWeight: 600 } : T.baris}>
							{n.t}
						</span>
						<span style={big ? { fontSize: 14, color: "#3D4347" } : T.sub}>
							{n.s}
						</span>
					</div>
				</div>
			))}
		</div>
	);
	return (
		<>
			<div className="only-m">
				<div
					className="noscroll"
					style={{
						flex: 1,
						minHeight: 0,
						overflowY: "auto",
						display: "flex",
						flexDirection: "column",
						background: "#F2F3EF",
					}}
				>
					<div
						style={{
							height: 290,
							flex: "none",
							background: "#D9E8DF",
							position: "relative",
							overflow: "hidden",
							borderBottom: B,
						}}
					>
						<div
							style={{
								position: "absolute",
								left: 40,
								right: 40,
								top: 14,
								height: 16,
								borderRadius: 8,
								background: INK,
								zIndex: 2,
							}}
						/>
						<div
							style={{
								position: "absolute",
								left: 0,
								right: 0,
								top: 22,
								bottom: 0,
								overflow: "hidden",
								display: "flex",
								justifyContent: "center",
							}}
						>
							<div className="emerge">
								<PrintPreview {...x.pv} zoom={0.78} rot="0deg" />
							</div>
						</div>
					</div>
					<div
						style={{
							display: "flex",
							flexDirection: "column",
							gap: 16,
							padding: "20px 16px 150px",
							background: "#F2F3EF",
							flex: 1,
						}}
					>
						<div style={{ display: "flex", alignItems: "center", gap: 12 }}>
							<span className="checkpop">
								<Dot size={32} font={15} ok />
							</span>
							<h1 style={{ margin: 0, ...T.judul, fontSize: 24 }}>
								Booking terkirim!
							</h1>
						</div>
						<div
							style={{
								display: "flex",
								gap: 10,
								alignItems: "flex-start",
								padding: "12px 14px",
								border: B,
								borderRadius: R.grup,
								background: "#F7E7DD",
								...T.isi,
							}}
						>
							<LockOpen
								size={18}
								strokeWidth={2}
								style={{ flex: "none", marginTop: 1 }}
							/>
							<span>
								Kode <span style={{ ...mono, fontWeight: 600 }}>{x.code}</span>.
								Status masih <b>draf</b>, jadi <b>tanggalmu belum terkunci</b>.
								Tanggal terkunci setelah DP dibayar.
							</span>
						</div>
						{nextList(false)}
					</div>
				</div>
				<div
					style={{
						position: "absolute",
						left: 0,
						right: 0,
						bottom: 0,
						padding:
							"10px 16px max(16px, calc(8px + env(safe-area-inset-bottom)))",
						background: "#F2F3EF",
						borderTop: B,
						display: "flex",
						flexDirection: "column",
						gap: 8,
						zIndex: 3,
					}}
				>
					<Cta onClick={open}>Lengkapi data booking</Cta>
					{chat && (
						<a
							href={chat}
							target="_blank"
							rel="noopener noreferrer"
							style={{
								height: 44,
								display: "flex",
								alignItems: "center",
								justifyContent: "center",
								fontSize: 14,
								fontWeight: 500,
							}}
						>
							Chat admin di WhatsApp
						</a>
					)}
				</div>
			</div>
			<div className="only-d">
				<div
					style={{
						flex: 1,
						minHeight: 0,
						display: "grid",
						gridTemplateColumns: "600px minmax(0,1fr)",
					}}
				>
					<div
						style={{
							position: "relative",
							overflow: "hidden",
							borderRight: B,
							background: "#D9E8DF",
						}}
					>
						<div style={{ position: "absolute", left: 56, top: 28, zIndex: 3 }}>
							<Logo h={24} />
						</div>
						<div
							style={{
								position: "absolute",
								left: 90,
								right: 90,
								top: 130,
								height: 20,
								borderRadius: 10,
								background: INK,
								zIndex: 2,
							}}
						/>
						<div
							style={{
								position: "absolute",
								left: 0,
								right: 0,
								top: 140,
								bottom: 0,
								overflow: "hidden",
								display: "flex",
								justifyContent: "center",
							}}
						>
							<div className="emerge">
								<PrintPreview {...x.pv} zoom={1.35} rot="0deg" />
							</div>
						</div>
					</div>
					<div
						className="step-f"
						style={{
							padding: "0 110px",
							display: "flex",
							flexDirection: "column",
							justifyContent: "center",
							gap: 24,
							background: "#F2F3EF",
						}}
					>
						<div style={{ display: "flex", alignItems: "center", gap: 14 }}>
							<span className="checkpop">
								<Dot size={52} font={24} ok />
							</span>
							<h1
								style={{
									margin: 0,
									fontSize: 48,
									fontWeight: 600,
									letterSpacing: "-.045em",
								}}
							>
								Booking terkirim!
							</h1>
						</div>
						<div
							style={{
								display: "flex",
								gap: 12,
								alignItems: "flex-start",
								padding: "14px 16px",
								border: B,
								borderRadius: 16,
								background: "#F7E7DD",
								fontSize: 15,
								lineHeight: 1.5,
								maxWidth: 520,
							}}
						>
							<LockOpen
								size={20}
								strokeWidth={2}
								style={{ flex: "none", marginTop: 2 }}
							/>
							<span>
								Kode <span style={{ ...mono, fontWeight: 600 }}>{x.code}</span>.
								Status masih <b>draf</b>, jadi <b>tanggalmu belum terkunci</b>.
								Tanggal terkunci setelah DP dibayar.
							</span>
						</div>
						{nextList(true)}
						<div style={{ display: "flex", gap: 24, alignItems: "center" }}>
							<Cta
								onClick={open}
								style={{
									flex: "none",
									whiteSpace: "nowrap",
									height: 58,
									padding: "0 30px",
									borderRadius: 999,
								}}
							>
								Lengkapi data booking
							</Cta>
							{chat && (
								<a
									href={chat}
									target="_blank"
									rel="noopener noreferrer"
									style={{ fontSize: 15 }}
								>
									Chat admin di WhatsApp
								</a>
							)}
						</div>
					</div>
				</div>
			</div>
		</>
	);
}
