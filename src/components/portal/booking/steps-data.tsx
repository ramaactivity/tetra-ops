"use client";

/** Layar wizard fase 4 — nama cetakan, kontak, verifikasi, cek & kirim. */
import {
	Calendar as CalIcon,
	Check,
	ChevronRight,
	CirclePlus,
	House,
	Info,
	Mail,
	MapPin,
	MessageCircle,
	ShieldCheck,
	Sparkles,
	Store,
	Ticket,
	type Type,
	User,
} from "lucide-react";
import { QRCodeSVG } from "qrcode.react";
import {
	type CSSProperties,
	type KeyboardEvent,
	type ReactNode,
	useState,
} from "react";
import { noBackdrop, parseInstagram } from "@/lib/portal/core";
import { FMTS, SYARAT, SYARAT_LINKS } from "./content";
import type { Draft } from "./logic";
import { Label, Numbered } from "./steps-acara";
import {
	col,
	group,
	groupRow,
	H,
	inputStyle,
	link,
	R,
	sub13,
	T,
} from "./steps-kit";
import {
	B,
	Dot,
	ErrLine,
	IconChip,
	INK,
	mono,
	PrintPreview,
	Sheet,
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
		<div style={col(12, { padding: "8px 16px 140px" })}>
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
						height: 52,
						border: `1.5px solid ${err ? "#9A5536" : "#E1E4DE"}`,
						borderRadius: R.grup,
						background: "#fcfcfa",
						padding: "0 64px 0 14px",
						fontSize: 17,
						fontWeight: 600,
						width: "100%",
					}}
				/>
				<span
					style={{
						position: "absolute",
						right: 14,
						top: 18,
						...mono,
						fontSize: 12,
						color: "#5A6166",
					}}
				>
					{s.title.length}/40
				</span>
			</div>
			{err && <ErrLine text={err} size={14} />}
			<div className="only-m">
				<div
					style={{
						border: B,
						borderRadius: R.kartu,
						background: "#F7E7DD",
						overflow: "hidden",
					}}
				>
					<div
						style={{
							height: 300,
							display: "flex",
							alignItems: "center",
							justifyContent: "center",
						}}
					>
						<div key={x.pvKey} className={x.bumpCls}>
							<PrintPreview
								{...x.pv}
								fmt={x.pvTitleFmt}
								zoom={0.8}
								rot="-2deg"
							/>
						</div>
					</div>
					<div
						style={{
							display: "flex",
							borderTop: B,
							background: "#fcfcfa",
							height: 40,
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
									fontWeight: x.pvTitleFmt === k ? 600 : 500,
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
					borderRadius: R.grup,
					background: "#fcfcfa",
					padding: "4px 14px",
				})}
			>
				<span style={{ ...T.kecil, color: "#5A6166", padding: "8px 0 6px" }}>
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
						<Dot size={22} font={11} mono bg={r.bg}>
							{r.n}
						</Dot>
						<span style={col(2)}>
							<span style={{ ...T.isi, fontWeight: 600 }}>{r.t}</span>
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
	h = H.isian,
	r = R.grup,
	fs = 16,
	fw = 400,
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
					fontWeight: 500,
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
	const tc = x.touched;
	const fErr = (k: "name" | "wa" | "email", msg: string) =>
		tc[k] && !v[k] ? msg : "";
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
			<div style={col(6, { padding: "8px 16px 0" })}>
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
					<span style={{ ...T.kecil, fontWeight: 400, color: "#5A6166" }}>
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
						borderRadius: R.grup,
						background: "#EEF0EB",
						...T.sub,
						color: INK,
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
			<div style={col(10, { padding: "24px 16px 140px" })}>
				<div style={col(2, { padding: "0 2px" })}>
					<span
						style={{
							display: "flex",
							justifyContent: "space-between",
							alignItems: "baseline",
						}}
					>
						<span style={T.bagian}>Kamu memesan sebagai…</span>
						<span style={{ ...T.kecil, color: "#5A6166" }}>Opsional</span>
					</span>
				</div>
				<div style={group}>
					{(
						[
							{
								k: "no",
								label: "Pemilik acara / keluarga",
								sub: "Aku sendiri yang punya acara.",
								icon: House,
							},
							{
								k: "yes",
								label: "WO / vendor",
								sub: "Memesan untuk klien.",
								icon: Store,
							},
						] as const
					).map((o, i) => {
						const on = s.wo === o.k;
						return (
							<button
								key={o.k}
								type="button"
								aria-pressed={on}
								onClick={() => x.set({ wo: on ? null : o.k })}
								style={{
									...groupRow(on, i === 0),
									minHeight: 64,
									padding: "10px 12px",
								}}
							>
								<IconChip icon={o.icon} tint="#F7E7DD" />
								<span style={col(2, { flex: 1, minWidth: 0 })}>
									<span style={T.baris}>{o.label}</span>
									<span style={T.sub}>{o.sub}</span>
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
				{s.wo === "yes" && (
					<div
						className="pop"
						style={col(14, {
							marginTop: 4,
							padding: 14,
							border: B,
							borderRadius: R.grup,
							background: "#fcfcfa",
						})}
					>
						<div style={col(8)}>
							<label htmlFor="bk-wo-name" style={{ ...T.isi, fontWeight: 600 }}>
								Nama usaha WO / vendor
							</label>
							<input
								id="bk-wo-name"
								className="in"
								value={s.woName}
								maxLength={120}
								onChange={(e) => x.set({ woName: e.target.value })}
								placeholder="Contoh: Bahagia Organizer"
								style={inputStyle()}
							/>
						</div>
						<div style={col(8)}>
							<span style={{ ...T.isi, fontWeight: 600 }}>
								WhatsApp klien / pengantin
							</span>
							<WaInput
								value={s.woWa}
								onChange={(woWa) => x.set({ woWa })}
								extra={{ "aria-label": "WhatsApp klien" }}
							/>
							<span style={T.sub}>Klien ikut dikabari soal booking ini.</span>
						</div>
					</div>
				)}
				{x.kirimRincian && (
					<div
						style={{
							display: "flex",
							gap: 12,
							alignItems: "flex-start",
							marginTop: 14,
							padding: 14,
							border: B,
							borderRadius: R.kartu,
							background: "#fcfcfa",
						}}
					>
						<IconChip icon={MessageCircle} tint="#D9E8DF" radius={999} />
						<div style={col(8, { flex: 1, minWidth: 0 })}>
							<div style={col(2)}>
								<span style={T.baris}>Belum siap isi data?</span>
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
		<div style={col(14, { padding: "8px 16px 140px" })}>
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
								height: 52,
								border: `1.5px solid ${o.state === "wrong" ? "#9A5536" : "#E1E4DE"}`,
								borderRadius: 12,
								background: "#fcfcfa",
								boxShadow:
									i === Math.min(o.typed.length, 5) && o.state !== "ok"
										? "0 0 0 3px #C3DACB"
										: "none",
								...mono,
								fontSize: 22,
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
								height: 52,
								border: B,
								borderRadius: 12,
								background: "#fcfcfa",
								...mono,
								fontSize: 22,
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
						borderRadius: R.grup,
						background: "#F1D6C6",
						...T.isi,
					}}
				>
					<span style={{ flex: 1 }}>Kodenya sudah kedaluwarsa.</span>
					<button
						type="button"
						onClick={x.resend}
						style={{
							flex: "none",
							height: H.chip,
							padding: "0 14px",
							border: B,
							borderRadius: 999,
							background: "#fcfcfa",
							fontSize: 14,
							fontWeight: 500,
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
						borderRadius: R.grup,
						background: "#D9E8DF",
						...T.baris,
					}}
				>
					<Dot size={22} font={11} ok />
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
					borderRadius: R.grup,
					background: "#fcfcfa",
				}}
			>
				<IconChip icon={emailMode ? Mail : MessageCircle} tint="#D9E8DF" />
				<span style={{ ...T.sub, color: INK }}>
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
					borderRadius: R.grup,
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
					<span style={T.baris}>WhatsApp-nya di HP?</span>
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
							height: H.chip,
							padding: "0 14px",
							border: B,
							borderRadius: 999,
							background: copied ? "#D9E8DF" : "#fcfcfa",
							fontSize: 14,
							fontWeight: 500,
						}}
					>
						{copied ? "Pesan tersalin" : "Salin pesan"}
					</button>
				</span>
			</div>
		</div>
	);
}

/** Isian kode promo di ringkasan (kode dari link ?promo= sudah terisi & dicek). */
function PromoBox({ x, startOpen }: { x: Ctx; startOpen?: boolean }) {
	const r = x.promoRes;
	const [text, setText] = useState(x.s.promo);
	const [open, setOpen] = useState(!!x.s.promo || !!startOpen);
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
			style={
				startOpen
					? col(10)
					: col(10, {
							padding: 14,
							border: B,
							borderRadius: R.grup,
							background: "#fcfcfa",
						})
			}
		>
			{!startOpen && <span style={T.baris}>Kode promo</span>}
			{r.status === "ok" ? (
				<div
					className="pop"
					style={{ display: "flex", gap: 12, alignItems: "center" }}
				>
					<Dot size={22} font={11} ok />
					<span style={col(2, { flex: 1, minWidth: 0 })}>
						<span style={T.baris}>{r.label}</span>
						<span style={T.sub}>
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
							...inputStyle(r.status === "err" ? "#9A5536" : "#E1E4DE"),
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
							height: H.isian,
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

/** Baris checkout: label kiri, nilai kanan, chevron = bisa diubah (pola Shopee/Tokopedia). */
function CkRow({
	label,
	value,
	onClick,
	first,
	icon: Ico,
	strong,
}: {
	label: string;
	value?: ReactNode;
	onClick?: () => void;
	first?: boolean;
	icon?: typeof Type;
	strong?: boolean;
}) {
	const inner = (
		<>
			{Ico && (
				<Ico
					size={18}
					strokeWidth={2}
					aria-hidden
					style={{ flex: "none", color: "#5A6166" }}
				/>
			)}
			<span
				style={{
					...T.isi,
					flex: 1,
					minWidth: 0,
					fontWeight: strong ? 600 : 500,
				}}
			>
				{label}
			</span>
			{value !== undefined && (
				<span
					style={{
						...T.isi,
						color: strong ? INK : "#3D4347",
						textAlign: "right",
						maxWidth: "58%",
					}}
				>
					{value}
				</span>
			)}
			{onClick && (
				<ChevronRight
					size={16}
					strokeWidth={2}
					aria-hidden
					style={{ flex: "none", color: "#8A9095" }}
				/>
			)}
		</>
	);
	const st: CSSProperties = {
		...groupRow(false, !!first),
		minHeight: 48,
		padding: "10px 12px 10px 14px",
		gap: 10,
	};
	return onClick ? (
		<button type="button" className="rowbtn" onClick={onClick} style={st}>
			{inner}
		</button>
	) : (
		<div style={st}>{inner}</div>
	);
}

const ckHead: CSSProperties = {
	margin: 0,
	padding: "12px 14px 8px",
	...T.baris,
};

// ── 5 Cek & kirim (checkout) ────────────────────────────────────────────────

/**
 * Ringkasan = halaman Checkout ala Shopee/Tokopedia (Jakob): detail acara seperti
 * kartu alamat, pesanan, voucher/kode promo, rincian pembayaran, cara bayar.
 * Tiap kelompok satu blok (Miller), tiap baris yang bisa diubah punya chevron (Fitts).
 */
export function ReviewStep({ x }: { x: Ctx }) {
	const s = x.s;
	const [promo, setPromo] = useState(false);
	const ed = (to: Draft["screen"]) => () => x.editTo(to);
	const igs = parseInstagram(s.ig).map((h) => `@${h}`);
	const kontak = [
		s.email || null,
		igs.length ? igs.join(" ") : null,
		s.wo === "yes" ? `WO ${s.woName}` : null,
	].filter(Boolean);
	const showBd = !noBackdrop(s.pkg) && s.pkg !== "guest_cam";
	const [syarat, setSyarat] = useState(false);
	const box = (on: boolean): CSSProperties => ({
		flex: "none",
		width: 22,
		height: 22,
		marginTop: 1,
		borderRadius: 7,
		border: on ? "1.5px solid #3C705B" : B,
		background: on ? "#3C705B" : "#FCFCFA",
		color: "#fcfcfa",
		display: "flex",
		alignItems: "center",
		justifyContent: "center",
		transition: "background 150ms",
	});
	const check = (on: boolean) =>
		on ? <Check size={14} strokeWidth={3} aria-hidden /> : null;
	return (
		<div style={col(12, { padding: "8px 16px 140px" })}>
			{/* 1. Detail acara: kartu "alamat" dengan garis warna di bawah (penanda yang dikenal dari checkout marketplace). */}
			<section aria-label="Detail acara" style={group}>
				<h2 style={ckHead}>Detail acara</h2>
				<CkRow
					first
					icon={x.ev?.icon ?? Sparkles}
					label={x.ev?.label ?? "Jenis acara"}
					onClick={ed("type")}
				/>
				<CkRow
					icon={CalIcon}
					label={
						[x.dShort || "—", s.time === "unsure" ? "jam belum pasti" : s.time]
							.filter(Boolean)
							.join(" · ") || "—"
					}
					onClick={ed("date")}
				/>
				<CkRow
					icon={MapPin}
					label={[s.venue || "Venue menyusul", s.city]
						.filter(Boolean)
						.join(", ")}
					value={s.mapsUrl ? "Maps tersimpan" : undefined}
					onClick={ed("city")}
				/>
				<button
					type="button"
					className="rowbtn"
					onClick={ed("contact")}
					style={{
						...groupRow(false, false),
						minHeight: 48,
						padding: "10px 12px 10px 14px",
						gap: 10,
					}}
				>
					<User
						size={18}
						strokeWidth={2}
						aria-hidden
						style={{ flex: "none", color: "#5A6166" }}
					/>
					<span style={col(1, { flex: 1, minWidth: 0 })}>
						<span style={{ ...T.isi, fontWeight: 500 }}>
							{[s.name, s.wa && `+62 ${s.wa}`].filter(Boolean).join(" · ") ||
								"—"}
						</span>
						<span style={{ ...T.sub, overflowWrap: "anywhere" }}>
							{kontak.length
								? kontak.join(" · ")
								: "Email & Instagram tidak diisi"}
						</span>
					</span>
					<ChevronRight
						size={16}
						strokeWidth={2}
						aria-hidden
						style={{ flex: "none", color: "#8A9095" }}
					/>
				</button>
				<span
					aria-hidden
					style={{
						display: "block",
						height: 4,
						background:
							"repeating-linear-gradient(135deg,#9CC3AC 0 14px,transparent 14px 20px,#E8B9A0 20px 34px,transparent 34px 40px)",
					}}
				/>
			</section>

			{/* 2. Pesanan: item utama + varian + tambahan. */}
			<section aria-label="Pesanan" style={group}>
				<h2 style={ckHead}>Pesanan</h2>
				<button
					type="button"
					className="rowbtn"
					onClick={ed("pkg")}
					style={{
						...groupRow(false, true),
						padding: "12px 12px 12px 14px",
						gap: 12,
					}}
				>
					{x.pk && (
						<IconChip
							icon={x.pk.c.icon}
							tint={x.pk.c.tint}
							size={48}
							radius={12}
							iconSize={22}
						/>
					)}
					<span style={col(2, { flex: 1, minWidth: 0 })}>
						<span style={T.baris}>{x.pk?.c.name ?? "Paket"}</span>
						<span style={T.sub}>
							{s.pkg === "guest_cam"
								? "Tanpa booth"
								: `${s.dur} jam · ${s.units} booth`}
						</span>
					</span>
					<span style={{ ...mono, fontSize: 15, fontWeight: 600 }}>
						{x.rp(x.pkgSum)}
					</span>
					<ChevronRight
						size={16}
						strokeWidth={2}
						aria-hidden
						style={{ flex: "none", color: "#8A9095" }}
					/>
				</button>
				{x.hasFmt && (
					<CkRow
						label="Ukuran cetak"
						value={x.fmtTxt || "—"}
						onClick={ed("fmt")}
					/>
				)}
				{showBd && (
					<CkRow label="Backdrop" value={x.bdLine} onClick={ed("backdrop")} />
				)}
				<CkRow
					label="Nama di cetakan"
					value={s.title || "—"}
					onClick={ed("title")}
				/>
				{x.chosenAdds.length ? (
					x.chosenAdds.map((a) => (
						<CkRow
							key={a.id}
							icon={a.icon}
							label={a.qty > 1 ? `${a.name} ×${a.qty}` : a.name}
							value={
								<span style={{ ...mono, color: INK }}>
									{a.sub > 0 ? x.rp(a.sub) : "Dikonfirmasi admin"}
								</span>
							}
							onClick={ed("add")}
						/>
					))
				) : (
					<CkRow
						icon={CirclePlus}
						label="Tambahan"
						value="Tidak ada"
						onClick={ed("add")}
					/>
				)}
			</section>

			{/* 3. Kode promo = baris voucher. */}
			<div style={group}>
				<CkRow
					first
					icon={Ticket}
					label="Kode promo"
					value={
						x.promoRes.status === "ok" ? (
							<span style={{ ...mono, color: "#2F5A48", fontWeight: 600 }}>
								{x.promoOff > 0 ? `−${x.rp(x.promoOff)}` : x.promoRes.label}
							</span>
						) : (
							"Pakai kode"
						)
					}
					onClick={() => setPromo(true)}
				/>
			</div>

			{/* 4. Rincian pembayaran (angka per baris = angka yang dijumlah). */}
			<section aria-label="Rincian pembayaran" style={group}>
				<h2 style={ckHead}>Rincian pembayaran</h2>
				<CkRow
					first
					label="Subtotal paket"
					value={<span style={mono}>{x.rp(x.pkgSum)}</span>}
				/>
				{x.addTotal > 0 && (
					<CkRow
						label="Subtotal tambahan"
						value={<span style={mono}>{x.rp(x.addTotal)}</span>}
					/>
				)}
				{x.promoOff > 0 && (
					<CkRow
						label="Potongan promo"
						value={
							<span style={{ ...mono, color: "#2F5A48" }}>
								−{x.rp(x.promoOff)}
							</span>
						}
					/>
				)}
				<div
					style={{
						display: "flex",
						justifyContent: "space-between",
						alignItems: "center",
						gap: 12,
						padding: "12px 14px",
						borderTop: "1px solid #E9ECE6",
						background: "#F7E7DD",
					}}
				>
					<span style={T.bagian}>Total</span>
					<span style={{ ...mono, fontSize: 17, fontWeight: 600 }}>
						{x.totalShown}
					</span>
				</div>
			</section>

			{/* 5. Cara bayar. */}
			<section aria-label="Cara bayar" style={group}>
				<h2 style={ckHead}>Cara bayar</h2>
				<div
					style={{
						...groupRow(false, true),
						minHeight: 52,
						justifyContent: "space-between",
					}}
				>
					<span style={col(1)}>
						<span style={{ ...T.isi, fontWeight: 600 }}>DP minimal</span>
						<span style={T.sub}>Mengunci tanggalmu</span>
					</span>
					<span style={{ ...mono, fontSize: 15, fontWeight: 600 }}>
						{x.dpStr}
					</span>
				</div>
				<div
					style={{
						...groupRow(false, false),
						minHeight: 52,
						justifyContent: "space-between",
					}}
				>
					<span style={col(1)}>
						<span style={{ ...T.isi, fontWeight: 600 }}>Pelunasan</span>
						<span style={T.sub}>Paling lambat H-1 acara</span>
					</span>
					<span style={{ ...T.isi, fontWeight: 600, whiteSpace: "nowrap" }}>
						{x.lunasStr || "H-1 acara"}
					</span>
				</div>
			</section>
			<Sheet
				id="kode-promo"
				title="Kode promo"
				open={promo}
				onClose={() => setPromo(false)}
			>
				<PromoBox x={x} startOpen />
			</Sheet>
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
					padding: "12px 14px",
					border:
						x.flash && !s.consent
							? "1.5px solid #9A5536"
							: "1.5px solid #E1E4DE",
					borderRadius: R.grup,
					background: x.flash && !s.consent ? "#F1D6C6" : "transparent",
					textAlign: "left",
				}}
			>
				<span style={box(s.consent)}>{check(s.consent)}</span>
				<span style={T.isi}>
					Aku setuju dengan syarat booking dan data booking ini diolah Tetra.{" "}
					<span style={{ color: "#5A6166" }}>Wajib.</span>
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
					padding: "12px 14px",
					border: "1.5px solid #E1E4DE",
					borderRadius: R.grup,
					background: "transparent",
					textAlign: "left",
				}}
			>
				<span style={box(s.portfolio)}>{check(s.portfolio)}</span>
				<span style={T.isi}>
					Boleh, beberapa foto dari acaraku ikut ditampilkan di Instagram dan
					galeri Tetra Photobooth.{" "}
					<span style={{ color: "#5A6166" }}>Opsional.</span>
				</span>
			</button>
			<button
				type="button"
				onClick={() => setSyarat(true)}
				style={{
					...link,
					alignSelf: "flex-start",
					minHeight: 44,
					fontSize: 14,
				}}
			>
				Baca syarat booking
			</button>
			<div
				style={{
					display: "flex",
					gap: 10,
					alignItems: "flex-start",
					padding: "12px 14px",
					border: "1.5px solid #E1E4DE",
					borderRadius: R.grup,
					background: "#EEF0EB",
					...T.sub,
					color: INK,
				}}
			>
				<Info
					size={18}
					strokeWidth={2}
					aria-hidden
					style={{ flex: "none", marginTop: 0 }}
				/>
				<span>
					Booking dikirim sebagai <b>draf</b>. Tanggalmu baru terkunci setelah
					DP dibayar.
				</span>
			</div>
			{x.submitErr && <ErrLine text={x.submitErr} size={14} />}
			<Sheet
				id="syarat-booking"
				title="Syarat booking"
				open={syarat}
				onClose={() => setSyarat(false)}
			>
				<p style={{ ...T.sub, margin: 0 }}>
					Ringkasan dari halaman resmi Tetra Photobooth. Yang berlaku adalah isi
					lengkapnya.
				</p>
				{SYARAT.map(([title, items]) => (
					<section key={title} style={col(6)}>
						<h3 style={{ margin: 0, ...T.baris }}>{title}</h3>
						<ul
							style={{
								margin: 0,
								paddingLeft: 18,
								listStyle: "disc",
								display: "grid",
								gap: 4,
								...T.isi,
							}}
						>
							{items.map((t) => (
								<li key={t}>{t}</li>
							))}
						</ul>
					</section>
				))}
				<div style={{ display: "flex", flexWrap: "wrap", gap: "0 16px" }}>
					{SYARAT_LINKS.map(([label, href]) => (
						<a
							key={href}
							href={href}
							target="_blank"
							rel="noopener noreferrer"
							style={{
								...link,
								display: "inline-flex",
								alignItems: "center",
								minHeight: 44,
								fontSize: 14,
							}}
						>
							{label}
						</a>
					))}
				</div>
			</Sheet>
		</div>
	);
}

export type EnterHandler = (e: KeyboardEvent<HTMLInputElement>) => void;
