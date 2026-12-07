"use client";

/**
 * Halaman booking klien v4 (docs/design/booking-v4 §7): header peach, gerbang
 * 3 data sebelum DP, kartu Bayar DP (upload bukti ke R2), dan "Boleh menyusul"
 * (accordion, autosave). Bagian lain (pelunasan, desain, dokumen, anggota,
 * ubah jadwal) dirender server dan masuk lewat `children`.
 */
import {
	AtSign,
	ChevronDown,
	Cloud,
	FileCheck,
	ListOrdered,
	Map as MapIcon,
	MessageSquare,
	Phone,
	Upload,
	UserCheck,
	Users,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { type ReactNode, useRef, useState } from "react";
import { RupiahInput } from "@/components/ui/rupiah-input";
import { saveBookingDetail } from "@/lib/actions/portal-booking";
import { type Detail, parseInstagram } from "@/lib/portal/core";
import "./booking.css";
import { GUESTS } from "./content";
import { dig, waFmt } from "./logic";
import { proofError, sendDpProof } from "./proof";
import { R, T } from "./steps-kit";
import {
	B,
	Cta,
	Dot,
	ErrLine,
	IconChip,
	INK,
	mono,
	Rekening,
	SOFT,
	TextArea,
} from "./ui";

export type BankInfo = {
	id: string;
	bank_name: string;
	account_number: string;
	account_holder: string;
} | null;

const rp = (n: number) => `Rp${Math.round(n).toLocaleString("id-ID")}`;

/**
 * Data acara di dashboard klien: 3 data wajib sebelum DP (= missingForDp di
 * server) + "Boleh menyusul" (accordion, autosave per kolom).
 */
export function DataAcara(p: {
	code: string;
	detail: Detail;
	readOnly: boolean;
	stageGroups: boolean;
	/** Draf → judul "Sebelum bayar DP" + penghitung n/3. */
	beforeDp: boolean;
}) {
	const router = useRouter();
	const [d, setD] = useState<Detail>(p.detail);
	const saved = useRef<Detail>(p.detail);
	const [saveErr, setSaveErr] = useState(false);

	async function save<K extends keyof Detail>(key: K, value: Detail[K]) {
		if (
			JSON.stringify(value ?? "") === JSON.stringify(saved.current[key] ?? "")
		)
			return;
		const r = await saveBookingDetail(p.code, { [key]: value ?? "" }).catch(
			() => null,
		);
		if (r?.ok) {
			saved.current = { ...saved.current, [key]: value };
			setSaveErr(false);
			router.refresh();
		} else setSaveErr(true);
	}
	const setF = <K extends keyof Detail>(k: K, v: Detail[K]) =>
		setD((x) => ({ ...x, [k]: v }));

	const gate: Array<[keyof Detail, string, string]> = [
		["nama_acara", "Nama acara", "Nama acara"],
		["pemilik_nama", "Nama pemilik acara", "Nama pemilik acara"],
		["venue_nama", "Nama tempat acara (venue)", "Contoh: Gedung Kirana, Bogor"],
	];
	const okGate = (k: keyof Detail) => String(d[k] ?? "").trim().length >= 2;
	const gateCount = gate.filter(([k]) => okGate(k)).length;

	return (
		<div
			className="bk"
			style={{
				display: "flex",
				flexDirection: "column",
				gap: 20,
				background: "transparent",
			}}
		>
			<div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
				<div
					style={{
						display: "flex",
						justifyContent: "space-between",
						alignItems: "center",
					}}
				>
					<span style={{ fontSize: 15, fontWeight: 600 }}>
						{p.beforeDp ? "Sebelum bayar DP" : "Data utama"}
					</span>
					{p.beforeDp && (
						<span
							style={{
								height: 28,
								padding: "0 10px",
								border: B,
								borderRadius: 999,
								background: gateCount === 3 ? "#D9E8DF" : "#FCFCFA",
								...mono,
								fontSize: 13,
								fontWeight: 600,
								display: "flex",
								alignItems: "center",
							}}
						>
							{gateCount}/3
						</span>
					)}
				</div>
				<div
					style={{
						border: B,
						borderRadius: 18,
						background: "#fcfcfa",
						padding: "4px 14px",
					}}
				>
					{gate.map(([k, label, ph], i) => (
						<div
							key={k}
							style={{
								display: "flex",
								flexDirection: "column",
								gap: 6,
								padding: "12px 0",
								borderBottom: i < 2 ? "1px solid #E1E4DE" : "0",
							}}
						>
							<span
								style={{
									display: "flex",
									justifyContent: "space-between",
									alignItems: "center",
									gap: 10,
								}}
							>
								<label
									htmlFor={`g-${k}`}
									style={{ fontSize: 13, fontWeight: 600 }}
								>
									{label}
								</label>
								<Dot
									size={22}
									font={11}
									ok={okGate(k)}
									ring={okGate(k) ? "#3C705B" : "#E1E4DE"}
								/>
							</span>
							<input
								id={`g-${k}`}
								className="in"
								value={String(d[k] ?? "")}
								onChange={(e) => setF(k, e.target.value as never)}
								onBlur={() => save(k, String(d[k] ?? "").trim() as never)}
								placeholder={ph}
								maxLength={120}
								disabled={p.readOnly}
								style={{
									height: 48,
									border: B,
									borderRadius: 12,
									background: "#fcfcfa",
									padding: "0 12px",
									fontSize: 16,
									fontWeight: 600,
									width: "100%",
								}}
							/>
						</div>
					))}
				</div>
			</div>
			<Later
				d={d}
				setF={setF}
				save={save}
				readOnly={p.readOnly}
				stageGroups={p.stageGroups}
				saveErr={saveErr}
			/>
		</div>
	);
}

export function DpCard({
	code,
	kind = "dp",
	dp,
	bank,
	gateOpen,
	gateLeft,
	sent,
	rejectReason,
}: {
	code: string;
	/** dp = DP pertama (gerbang data wajib); pelunasan = sisa tagihan, boleh dicicil. */
	kind?: "dp" | "pelunasan";
	/** DP minimal, atau sisa tagihan untuk pelunasan. */
	dp: number;
	bank: BankInfo;
	gateOpen: boolean;
	gateLeft: number;
	sent: boolean;
	rejectReason: string | null;
}) {
	const router = useRouter();
	const isDp = kind === "dp";
	const fileRef = useRef<HTMLInputElement>(null);
	const [file, setFile] = useState<File | null>(null);
	const [amount, setAmount] = useState(dp);
	const [fileErr, setFileErr] = useState("");
	const [busy, setBusy] = useState(false);
	const [done, setDone] = useState(sent);
	const amountErr =
		!isDp && (amount < 1 || amount > dp)
			? `Isi nominal antara Rp1 dan ${rp(dp)}.`
			: "";

	function pick(f: File | undefined) {
		if (fileRef.current) fileRef.current.value = "";
		if (!f) return;
		const err = proofError(f);
		setFileErr(err ?? "");
		if (!err) setFile(f);
	}

	async function send() {
		if (!file || !bank || amountErr) return;
		setBusy(true);
		setFileErr("");
		try {
			await sendDpProof(code, file, isDp ? dp : amount, bank.id, kind);
			setDone(true);
			router.refresh();
		} catch (e) {
			setFileErr(
				e instanceof Error ? e.message : "Gagal mengirim. Coba lagi, ya.",
			);
		}
		setBusy(false);
	}

	const locked = isDp && !gateOpen;
	return (
		<div
			style={{
				display: "flex",
				flexDirection: "column",
				border: B,
				borderRadius: R.kartu,
				background: locked ? "#F2F3EF" : "#FCFCFA",
				boxShadow: locked ? "none" : SOFT,
				overflow: "hidden",
			}}
		>
			<input
				ref={fileRef}
				type="file"
				accept="image/*,application/pdf"
				hidden
				onChange={(e) => pick(e.target.files?.[0])}
			/>
			{/* Nominal ala "Menunggu pembayaran": satu angka besar. */}
			<div
				style={{
					display: "flex",
					flexDirection: "column",
					gap: 4,
					padding: 14,
					background: locked ? "transparent" : "#F7E7DD",
				}}
			>
				<span style={{ ...T.kecil, color: "#5A6166" }}>
					{isDp ? "Bayar DP minimal" : "Sisa tagihan"}
				</span>
				<span
					style={{ ...mono, fontSize: 24, lineHeight: "30px", fontWeight: 600 }}
				>
					{rp(dp)}
				</span>
			</div>
			{rejectReason && !done && (
				<div
					style={{
						padding: "10px 14px",
						borderTop: "1px solid #E9ECE6",
						background: "#F1D6C6",
						...T.sub,
						color: INK,
					}}
				>
					Bukti sebelumnya belum bisa kami terima: {rejectReason}
				</div>
			)}
			{locked && !done && (
				<div
					style={{
						display: "flex",
						flexDirection: "column",
						gap: 12,
						padding: 14,
						borderTop: "1px solid #E9ECE6",
					}}
				>
					<span style={T.sub}>
						Lengkapi {gateLeft} data acara wajib dulu, lalu kirim bukti DP di
						sini.
					</span>
					<Cta disabled>Upload bukti transfer</Cta>
				</div>
			)}
			{!locked && !done && (
				<>
					{bank ? (
						<div style={{ borderTop: "1px solid #E9ECE6" }}>
							<Rekening
								bank={{
									bank: bank.bank_name,
									number: bank.account_number,
									holder: bank.account_holder,
								}}
							/>
						</div>
					) : (
						<span
							style={{
								...T.sub,
								padding: "10px 14px",
								borderTop: "1px solid #E9ECE6",
							}}
						>
							Rekening tujuan belum diatur. Chat admin, ya.
						</span>
					)}
					<div
						style={{
							display: "flex",
							flexDirection: "column",
							gap: 10,
							padding: 14,
							borderTop: "1px solid #E9ECE6",
						}}
					>
						{!isDp && (
							<div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
								<label
									htmlFor="bayar-nominal"
									style={{ ...T.kecil, color: "#5A6166" }}
								>
									Nominal yang kamu transfer · boleh dicicil
								</label>
								<RupiahInput
									id="bayar-nominal"
									value={amount}
									onValueChange={setAmount}
									style={{ height: 48, borderRadius: 14, fontSize: 16 }}
								/>
							</div>
						)}
						{file && (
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
						{(fileErr || (file && amountErr)) && (
							<ErrLine text={fileErr || amountErr} />
						)}
						{file && bank ? (
							<Cta onClick={send} disabled={busy || !!amountErr}>
								{busy
									? "Mengirim bukti…"
									: `Kirim bukti · ${rp(isDp ? dp : amount)}`}
							</Cta>
						) : (
							<Cta onClick={() => fileRef.current?.click()} disabled={!bank}>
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
						<span style={{ ...T.kecil, color: "#5A6166" }}>
							{isDp
								? "Foto atau PDF, maks 10 MB. Tanggalmu dikunci begitu admin memverifikasi DP."
								: "Foto atau PDF, maks 10 MB. Kuitansi terbit di halaman ini setelah admin cek."}
						</span>
					</div>
				</>
			)}
			{done && (
				<div
					role="status"
					style={{
						display: "flex",
						gap: 10,
						alignItems: "center",
						padding: 14,
						borderTop: "1px solid #E9ECE6",
						background: "#D9E8DF",
						...T.sub,
						color: INK,
					}}
				>
					<Dot size={26} font={12} ok />
					Bukti terkirim, tinggal dicek admin.
				</div>
			)}
		</div>
	);
}

// ── Boleh menyusul ──────────────────────────────────────────────────────────

type Row = { jam: string; acara: string };

function Later({
	d,
	setF,
	save,
	readOnly,
	stageGroups,
	saveErr,
}: {
	d: Detail;
	setF: <K extends keyof Detail>(k: K, v: Detail[K]) => void;
	save: <K extends keyof Detail>(k: K, v: Detail[K]) => Promise<void>;
	readOnly: boolean;
	stageGroups: boolean;
	saveErr: boolean;
}) {
	const [open, setOpen] = useState<string | null>(null);
	const [rows, setRows] = useState<Row[]>(d.rundown?.length ? d.rundown : []);
	const [groups, setGroups] = useState((d.stage_groups ?? []).join("\n"));
	const [igText, setIgText] = useState(
		(d.instagram ?? []).map((h) => `@${h}`).join(" "),
	);
	const igList = parseInstagram(igText);
	const saveRows = (next: Row[]) =>
		save(
			"rundown",
			next.filter((r) => r.jam.trim() || r.acara.trim()),
		);
	const parseGroups = (t: string) =>
		t
			.split("\n")
			.map((l) => l.trim().slice(0, 120))
			.filter(Boolean)
			.slice(0, 300);
	const inp = {
		height: 48,
		border: B,
		borderRadius: 12,
		padding: "0 12px",
		fontSize: 16,
		fontWeight: 600,
		width: "100%",
		background: "#fcfcfa",
	} as const;
	const ta = {
		border: B,
		borderRadius: 12,
		padding: "10px 12px",
		fontSize: 16,
		fontWeight: 500,
		width: "100%",
		resize: "none",
		background: "#fcfcfa",
	} as const;
	const ownerWa = d.pemilik_wa ? waFmt(dig(d.pemilik_wa)) : "";
	const items: Array<{
		k: string;
		label: string;
		icon: typeof Phone;
		tint: string;
		sub: string;
		body: ReactNode;
	}> = [
		{
			k: "ownerWa",
			label: "WA pemilik acara",
			icon: Phone,
			tint: "#EEF0EB",
			sub: ownerWa ? `+62 ${ownerWa}` : "Kalau beda dari pemesan",
			body: (
				<div style={{ position: "relative" }}>
					<span
						style={{
							position: "absolute",
							left: 0,
							top: 0,
							bottom: 0,
							width: 58,
							display: "flex",
							alignItems: "center",
							justifyContent: "center",
							...mono,
							fontSize: 15,
							fontWeight: 600,
							borderRight: "1.5px solid #E1E4DE",
						}}
					>
						+62
					</span>
					<input
						className="in"
						type="tel"
						inputMode="tel"
						aria-label="WA pemilik acara"
						placeholder="WA pemilik acara"
						value={d.pemilik_wa ?? ""}
						onChange={(e) => setF("pemilik_wa", e.target.value)}
						onBlur={() =>
							save(
								"pemilik_wa",
								dig(d.pemilik_wa ?? "") ? `0${dig(d.pemilik_wa ?? "")}` : "",
							)
						}
						style={{ ...inp, padding: "0 12px 0 70px", ...mono }}
					/>
				</div>
			),
		},
		{
			k: "addr",
			label: "Alamat venue & Google Maps",
			icon: MapIcon,
			tint: "#F7E7DD",
			sub: d.venue_alamat || (d.maps_url ? "Link Maps tersimpan" : "Opsional"),
			body: (
				<div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
					<TextArea
						className="in"
						rows={2}
						aria-label="Alamat venue"
						placeholder="Alamat lengkap venue"
						value={d.venue_alamat ?? ""}
						maxLength={255}
						onChange={(e) => setF("venue_alamat", e.target.value)}
						onBlur={() => save("venue_alamat", (d.venue_alamat ?? "").trim())}
						style={ta}
					/>
					<input
						className="in"
						type="url"
						inputMode="url"
						aria-label="Link Google Maps"
						placeholder="Link Google Maps"
						value={d.maps_url ?? ""}
						maxLength={500}
						onChange={(e) => setF("maps_url", e.target.value)}
						onBlur={() => save("maps_url", (d.maps_url ?? "").trim())}
						style={{ ...inp, fontWeight: 500 }}
					/>
				</div>
			),
		},
		{
			k: "pic",
			label: "PIC di hari H",
			icon: UserCheck,
			tint: "#D9E8DF",
			sub: d.pic_nama
				? [d.pic_nama, d.pic_wa].filter(Boolean).join(" · ")
				: "Opsional",
			body: (
				<div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
					<input
						className="in"
						aria-label="Nama PIC hari H"
						placeholder="Nama PIC hari H"
						value={d.pic_nama ?? ""}
						maxLength={120}
						onChange={(e) => setF("pic_nama", e.target.value)}
						onBlur={() => save("pic_nama", (d.pic_nama ?? "").trim())}
						style={inp}
					/>
					<input
						className="in"
						type="tel"
						inputMode="tel"
						aria-label="WA PIC"
						placeholder="WA PIC (08…)"
						value={d.pic_wa ?? ""}
						maxLength={20}
						onChange={(e) => setF("pic_wa", e.target.value)}
						onBlur={() => save("pic_wa", (d.pic_wa ?? "").trim())}
						style={{ ...inp, ...mono }}
					/>
				</div>
			),
		},
		{
			k: "guests",
			label: "Perkiraan jumlah tamu",
			icon: Users,
			tint: "#F7E7DD",
			sub: d.jumlah_tamu ? `${d.jumlah_tamu} tamu` : "Opsional",
			body: (
				<div
					style={{
						display: "grid",
						gridTemplateColumns: "repeat(4,minmax(0,1fr))",
						gap: 6,
					}}
				>
					{GUESTS.map((g) => (
						<button
							key={g}
							type="button"
							aria-pressed={d.jumlah_tamu === g}
							disabled={readOnly}
							onClick={() => {
								const v = d.jumlah_tamu === g ? "" : g;
								setF("jumlah_tamu", v);
								save("jumlah_tamu", v);
							}}
							style={{
								height: 44,
								border: B,
								borderRadius: 999,
								background: d.jumlah_tamu === g ? "#C3DACB" : "#FCFCFA",
								...mono,
								fontSize: 13,
								fontWeight: 600,
							}}
						>
							{g}
						</button>
					))}
				</div>
			),
		},
		{
			k: "rundown",
			label: "Rundown acara",
			icon: ListOrdered,
			tint: "#F7E7DD",
			sub: rows.filter((r) => r.jam || r.acara).length
				? `${rows.filter((r) => r.jam || r.acara).length} baris`
				: "Opsional",
			body: (
				<div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
					{rows.map((r, i) => (
						// biome-ignore lint/suspicious/noArrayIndexKey: baris rundown tanpa id; urutan = identitas.
						<div key={i} style={{ display: "flex", gap: 6 }}>
							<input
								className="in"
								inputMode="numeric"
								placeholder="18:00"
								aria-label={`Jam baris ${i + 1}`}
								maxLength={5}
								value={r.jam}
								onChange={(e) =>
									setRows(
										rows.map((x, j) =>
											j === i ? { ...x, jam: e.target.value } : x,
										),
									)
								}
								onBlur={() => saveRows(rows)}
								style={{
									flex: "none",
									width: 104,
									height: 46,
									border: B,
									borderRadius: 12,
									padding: "0 8px",
									...mono,
									fontSize: 15,
									background: "#fcfcfa",
								}}
							/>
							<input
								className="in"
								placeholder="Kegiatan"
								aria-label={`Kegiatan baris ${i + 1}`}
								maxLength={120}
								value={r.acara}
								onChange={(e) =>
									setRows(
										rows.map((x, j) =>
											j === i ? { ...x, acara: e.target.value } : x,
										),
									)
								}
								onBlur={() => saveRows(rows)}
								style={{
									flex: 1,
									minWidth: 0,
									height: 46,
									border: B,
									borderRadius: 12,
									padding: "0 10px",
									fontSize: 16,
									fontWeight: 500,
									background: "#fcfcfa",
								}}
							/>
							<button
								type="button"
								aria-label="Hapus baris"
								onClick={() => {
									const next = rows.filter((_, j) => j !== i);
									setRows(next);
									saveRows(next);
								}}
								style={{
									flex: "none",
									width: 40,
									height: 46,
									border: 0,
									background: "transparent",
									fontSize: 18,
								}}
							>
								×
							</button>
						</div>
					))}
					{rows.length < 30 && (
						<button
							type="button"
							onClick={() => setRows([...rows, { jam: "", acara: "" }])}
							style={{
								height: 44,
								border: "1.5px solid #E1E4DE",
								borderRadius: 999,
								background: "transparent",
								fontSize: 14,
								fontWeight: 600,
							}}
						>
							+ Tambah baris{" "}
							<span style={{ ...mono, fontWeight: 500, color: "#5A6166" }}>
								{rows.length}/30
							</span>
						</button>
					)}
				</div>
			),
		},
		...(stageGroups
			? [
					{
						k: "groups",
						label: "Grup foto pelaminan",
						icon: Users,
						tint: "#D9E8DF",
						sub: parseGroups(groups).length
							? `${parseGroups(groups).length} grup`
							: "Opsional",
						body: (
							<div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
								<TextArea
									className="in"
									rows={5}
									aria-label="Grup foto pelaminan, satu per baris"
									placeholder={
										"Keluarga inti pengantin wanita\nKeluarga inti pengantin pria\nSahabat SMA"
									}
									value={groups}
									onChange={(e) => setGroups(e.target.value)}
									onBlur={() => save("stage_groups", parseGroups(groups))}
									style={ta}
								/>
								<span style={{ fontSize: 12, color: "#5A6166" }}>
									Satu grup per baris, sesuai urutan dipanggil fotografer.
								</span>
							</div>
						),
					},
				]
			: []),
		{
			k: "instagram",
			label: "Instagram kamu (boleh lebih dari satu)",
			icon: AtSign,
			tint: "#F1D6C6",
			sub: d.instagram?.length
				? d.instagram.map((h) => `@${h}`).join(" · ")
				: "Biar tamu bisa tag kamu",
			body: (
				<div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
					<span style={{ fontSize: 13, lineHeight: 1.5, color: "#3D4347" }}>
						Isi IG pengantin, perusahaan/acara, atau WO/EO. Di halaman foto,
						tamu akan diarahkan untuk <b>follow dan tag akun ini</b> saat upload
						foto ke story, jadi acaramu ikut ramai di Instagram.
					</span>
					<input
						className="in"
						aria-label="Akun Instagram"
						placeholder="@rinadimas @bahagia.organizer"
						value={igText}
						onChange={(e) => setIgText(e.target.value)}
						onBlur={() => {
							setIgText(igList.map((h) => `@${h}`).join(" "));
							save("instagram", igList);
						}}
						style={{ ...inp, ...mono }}
					/>
					{igList.length > 0 && (
						<div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
							{igList.map((h) => (
								<span
									key={h}
									style={{
										height: 28,
										padding: "0 10px",
										border: B,
										borderRadius: 999,
										background: "#fcfcfa",
										display: "inline-flex",
										alignItems: "center",
										...mono,
										fontSize: 13,
										fontWeight: 600,
									}}
								>
									@{h}
								</span>
							))}
						</div>
					)}
					<span style={{ fontSize: 12, color: "#5A6166" }}>
						Maks. 6 akun, pisahkan dengan spasi. Akun ini ditampilkan di halaman
						foto tamu.
					</span>
				</div>
			),
		},
		{
			k: "note",
			label: "Catatan untuk tim",
			icon: MessageSquare,
			tint: "#EEF0EB",
			sub: d.catatan || "Opsional",
			body: (
				<TextArea
					className="in"
					rows={3}
					aria-label="Catatan untuk tim"
					placeholder="Tema warna, akses loading barang, dsb."
					value={d.catatan ?? ""}
					maxLength={1000}
					onChange={(e) => setF("catatan", e.target.value)}
					onBlur={() => save("catatan", (d.catatan ?? "").trim())}
					style={ta}
				/>
			),
		},
	];
	return (
		<div
			id="boleh-menyusul"
			style={{ display: "flex", flexDirection: "column", gap: 12 }}
		>
			<div style={{ display: "flex", flexDirection: "column", gap: 2 }}>
				<span style={{ fontSize: 17, fontWeight: 600 }}>Boleh menyusul</span>
				<span style={{ fontSize: 13, color: "#5A6166" }}>
					Tidak menghalangi apa pun. Isi kapan saja.
				</span>
			</div>
			<fieldset
				disabled={readOnly}
				style={{
					margin: 0,
					padding: 0,
					border: B,
					borderRadius: 18,
					background: "#fcfcfa",
					overflow: "hidden",
					// fieldset bawaan browser: min-width = isi terpanjang → kartu
					// melebar 30px melewati layar HP (terpotong di kanan).
					minWidth: 0,
				}}
			>
				{items.map((it, i) => {
					const on = open === it.k;
					const muted =
						it.sub === "Opsional" || it.sub === "Kalau beda dari pemesan";
					return (
						<div
							key={it.k}
							style={{
								borderBottom: i < items.length - 1 ? "1px solid #E1E4DE" : "0",
							}}
						>
							<button
								type="button"
								aria-expanded={on}
								onClick={() => setOpen(on ? null : it.k)}
								style={{
									display: "flex",
									alignItems: "center",
									gap: 12,
									width: "100%",
									minHeight: 60,
									padding: "10px 14px",
									border: 0,
									background: "transparent",
									textAlign: "left",
								}}
							>
								<IconChip
									icon={it.icon}
									tint={it.tint}
									size={38}
									radius={11}
									iconSize={18}
								/>
								<span
									style={{
										flex: 1,
										minWidth: 0,
										display: "flex",
										flexDirection: "column",
										gap: 1,
									}}
								>
									<span style={{ fontSize: 15, fontWeight: 600 }}>
										{it.label}
									</span>
									<span
										style={{
											fontSize: 12,
											color: muted ? "#5A6166" : INK,
											overflow: "hidden",
											textOverflow: "ellipsis",
											whiteSpace: "nowrap",
										}}
									>
										{it.sub}
									</span>
								</span>
								<ChevronDown
									size={18}
									strokeWidth={2}
									style={{
										flex: "none",
										transform: `rotate(${on ? 180 : 0}deg)`,
										transition: "transform 150ms",
									}}
								/>
							</button>
							{on && <div style={{ padding: "0 14px 14px" }}>{it.body}</div>}
						</div>
					);
				})}
			</fieldset>
			{saveErr ? (
				<ErrLine
					text="Gagal menyimpan. Cek koneksi lalu coba lagi."
					size={12}
				/>
			) : (
				<span
					style={{
						fontSize: 12,
						color: "#5A6166",
						display: "flex",
						gap: 6,
						alignItems: "center",
					}}
				>
					<Cloud size={14} strokeWidth={2} />
					Tersimpan otomatis
				</span>
			)}
		</div>
	);
}
