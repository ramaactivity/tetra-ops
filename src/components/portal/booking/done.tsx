"use client";

/**
 * Layar sukses = "Menunggu pembayaran" ala Shopee/Tokopedia (Jakob): kode booking
 * bisa disalin, nominal DP besar, batas bayar, lalu langkah berikutnya seperti
 * lacak pesanan. Puncak = cetakan bernama acaranya, akhir = satu tombol (Peak-End).
 */
import { Check, Copy, FileCheck, Lock, Upload } from "lucide-react";
import { useRef, useState } from "react";
import "./booking.css";
import { Logo } from "./intro";
import { proofError, sendDpProof } from "./proof";
import { col, R, T } from "./steps-kit";
import { B, Cta, Dot, ErrLine, INK, mono, PrintPreview, Rekening } from "./ui";
import type { Ctx } from "./use-booking";

// ── Sukses ──────────────────────────────────────────────────────────────────

export function Done({ x }: { x: Ctx }) {
	const [sent, setSent] = useState(false);
	return (
		<>
			<div className="only-m">
				<div
					className="noscroll"
					style={{
						flex: 1,
						minHeight: 0,
						overflowY: "auto",
						background: "#F2F3EF",
						padding: "24px 16px 170px",
					}}
				>
					<Body x={x} sent={sent} />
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
						zIndex: 3,
					}}
				>
					<Actions x={x} sent={sent} onSent={() => setSent(true)} />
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
					{/* Kartu cetakan tenang (tanpa printer): kenang-kenangan, bukan fokus. */}
					<div
						style={{
							position: "relative",
							overflow: "hidden",
							borderRight: B,
							background: "#D9E8DF",
							display: "flex",
							flexDirection: "column",
							alignItems: "center",
							justifyContent: "center",
							gap: 14,
						}}
					>
						<div style={{ position: "absolute", left: 56, top: 28 }}>
							<Logo h={24} />
						</div>
						<div className="emerge">
							<PrintPreview {...x.pv} zoom={1.1} rot="-2deg" />
						</div>
						<span style={{ ...T.kecil, color: "#3C705B" }}>
							Contoh cetakan acaramu
						</span>
					</div>
					<div
						className="step-f"
						style={{
							padding: "40px 0",
							overflowY: "auto",
							display: "flex",
							flexDirection: "column",
							justifyContent: "center",
							alignItems: "center",
							background: "#F2F3EF",
						}}
					>
						<div style={col(16, { width: "100%", maxWidth: 480 })}>
							<Body x={x} sent={sent} />
							<Actions x={x} sent={sent} onSent={() => setSent(true)} />
						</div>
					</div>
				</div>
			</div>
		</>
	);
}

const SESI_HABIS = "Sesi berakhir. Masuk lagi, ya.";

/**
 * Tombol bawah ala BadminFun: Upload bukti transfer → pratinjau file → Kirim.
 * Bukti masuk antrean admin yang sama dengan halaman akun (proof.ts).
 */
function Actions({
	x,
	sent,
	onSent,
}: {
	x: Ctx;
	sent: boolean;
	onSent: () => void;
}) {
	const fileRef = useRef<HTMLInputElement>(null);
	const [file, setFile] = useState<File | null>(null);
	const [err, setErr] = useState("");
	const [busy, setBusy] = useState(false);
	const open = () => x.router.push(`/akun/booking/${x.code}`);
	const chat = x.adminWa
		? `https://wa.me/${x.adminWa}?text=${encodeURIComponent(`Halo Tetra, saya baru booking dengan kode ${x.code}.`)}`
		: null;
	const pick = (f: File | undefined) => {
		if (fileRef.current) fileRef.current.value = "";
		if (!f) return;
		const e = proofError(f);
		setErr(e ?? "");
		if (!e) setFile(f);
	};
	const send = async () => {
		if (!file || !x.bank || !x.code) return;
		setBusy(true);
		setErr("");
		try {
			await sendDpProof(x.code, file, x.dp, x.bank.id);
			onSent();
		} catch (e) {
			setErr(e instanceof Error ? e.message : "Gagal mengirim. Coba lagi, ya.");
		}
		setBusy(false);
	};
	return (
		<div style={col(8)}>
			<input
				ref={fileRef}
				type="file"
				accept="image/*,application/pdf"
				hidden
				onChange={(e) => pick(e.target.files?.[0])}
			/>
			{file && !sent && (
				<div
					style={{
						display: "flex",
						alignItems: "center",
						gap: 10,
						padding: "8px 8px 8px 12px",
						border: B,
						borderRadius: R.grup,
						background: "#FCFCFA",
					}}
				>
					<FileCheck size={18} strokeWidth={2} aria-hidden />
					<span
						style={{
							...T.sub,
							color: INK,
							flex: 1,
							minWidth: 0,
							overflow: "hidden",
							textOverflow: "ellipsis",
							whiteSpace: "nowrap",
						}}
					>
						{file.name}
					</span>
					<button
						type="button"
						onClick={() => fileRef.current?.click()}
						disabled={busy}
						style={{
							height: 36,
							padding: "0 14px",
							border: B,
							borderRadius: 999,
							background: "#FCFCFA",
							fontSize: 13,
							fontWeight: 500,
						}}
					>
						Ganti
					</button>
				</div>
			)}
			{err && (
				<ErrLine
					text={
						err === SESI_HABIS
							? "Masuk dulu pakai nomor WhatsApp-mu, lalu kirim buktinya dari halaman booking."
							: err
					}
				/>
			)}
			{sent || !x.bank ? (
				<Cta onClick={open}>
					{sent ? "Lihat booking saya" : "Lengkapi data & kirim bukti DP"}
				</Cta>
			) : err === SESI_HABIS ? (
				<Cta onClick={open}>Masuk untuk kirim bukti</Cta>
			) : file ? (
				<Cta onClick={send} disabled={busy}>
					{busy ? "Mengirim bukti…" : `Kirim bukti · ${x.dpStr}`}
				</Cta>
			) : (
				<Cta onClick={() => fileRef.current?.click()}>
					<span
						style={{
							display: "inline-flex",
							alignItems: "center",
							gap: 8,
						}}
					>
						<Upload size={18} strokeWidth={2} aria-hidden />
						Upload bukti transfer
					</span>
				</Cta>
			)}
			{chat && (
				<a
					href={chat}
					target="_blank"
					rel="noopener noreferrer"
					style={{
						height: 40,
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
	);
}

function Body({ x, sent }: { x: Ctx; sent: boolean }) {
	const [copied, setCopied] = useState(false);
	const copy = () => {
		navigator.clipboard?.writeText(x.code ?? "").then(() => {
			setCopied(true);
			setTimeout(() => setCopied(false), 1500);
		});
	};
	const steps = [
		{
			t: "Booking terkirim",
			s: "Draf tersimpan, tim Tetra sudah menerima.",
			done: true,
		},
		{
			t: "Transfer DP & kirim bukti",
			s: sent
				? "Bukti terkirim, tinggal dicek admin."
				: "Transfer ke rekening di atas, lalu upload buktinya di sini.",
			done: sent,
			now: !sent,
		},
		{
			t: "Tanggal terkunci",
			s: sent
				? "Admin sedang mengecek. Kabarnya lewat WhatsApp."
				: "Begitu admin memverifikasi DP kamu.",
			now: sent,
		},
		{
			t: "Lunasi sebelum acara",
			s: x.lunasStr
				? `Paling lambat ${x.lunasStr}.`
				: "Paling lambat 1 hari sebelum acara.",
		},
	];
	return (
		<div style={col(16)}>
			<div style={{ display: "flex", alignItems: "center", gap: 12 }}>
				<span className="checkpop">
					<Dot size={32} font={15} ok />
				</span>
				<span style={col(2)}>
					<h1 style={{ margin: 0, ...T.judul }}>Booking terkirim!</h1>
					<span style={T.sub}>
						{sent
							? "Bukti DP terkirim · tinggal dicek admin"
							: "Menunggu pembayaran DP"}
					</span>
				</span>
			</div>
			{/* Kartu bayar ala "Menunggu Pembayaran": kode + nominal + batas (Miller: 3 kelompok). */}
			<div
				style={{
					border: B,
					borderRadius: R.kartu,
					background: "#FCFCFA",
					overflow: "hidden",
				}}
			>
				<div
					style={{
						display: "flex",
						alignItems: "center",
						justifyContent: "space-between",
						gap: 12,
						padding: "12px 14px",
					}}
				>
					<span style={col(2)}>
						<span style={{ ...T.kecil, color: "#5A6166" }}>Kode booking</span>
						<span style={{ ...mono, fontSize: 17, fontWeight: 600 }}>
							{x.code}
						</span>
					</span>
					<button
						type="button"
						onClick={copy}
						aria-live="polite"
						style={{
							display: "inline-flex",
							alignItems: "center",
							gap: 6,
							height: 36,
							padding: "0 14px",
							border: B,
							borderRadius: 999,
							background: copied ? "#D9E8DF" : "#FCFCFA",
							fontSize: 13,
							fontWeight: 500,
							transition: "background 150ms",
						}}
					>
						{copied ? (
							<Check size={14} strokeWidth={2.5} aria-hidden />
						) : (
							<Copy size={14} strokeWidth={2} aria-hidden />
						)}
						{copied ? "Tersalin" : "Salin"}
					</button>
				</div>
				<div
					style={col(4, {
						padding: "14px",
						borderTop: "1px solid #E9ECE6",
						background: "#F7E7DD",
					})}
				>
					<span style={{ ...T.kecil, color: "#5A6166" }}>Bayar DP minimal</span>
					<span
						style={{
							...mono,
							fontSize: 24,
							lineHeight: "30px",
							fontWeight: 600,
						}}
					>
						{x.dpStr}
					</span>
				</div>
				{x.bank && (
					<div style={{ borderTop: "1px solid #E9ECE6" }}>
						<Rekening bank={x.bank} />
					</div>
				)}
				<div
					style={{
						display: "flex",
						gap: 10,
						alignItems: "flex-start",
						padding: "10px 14px",
						borderTop: "1px solid #E9ECE6",
						...T.sub,
						color: INK,
					}}
				>
					<Lock
						size={16}
						strokeWidth={2}
						aria-hidden
						style={{ flex: "none", marginTop: 1 }}
					/>
					<span>
						<b style={{ fontWeight: 600 }}>
							Tanggal acaramu dikunci begitu DP masuk.
						</b>{" "}
						Sebelum itu, tanggal ini masih bisa dipesan orang lain.
					</span>
				</div>
			</div>
			{/* Langkah berikutnya ala lacak pesanan. */}
			<div style={col(10)}>
				<span style={T.bagian}>Langkah berikutnya</span>
				<div style={col(0)}>
					{steps.map((n, i) => (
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
								{i < steps.length - 1 && (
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
			</div>
		</div>
	);
}
