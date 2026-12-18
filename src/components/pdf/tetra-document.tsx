/**
 * Satu komponen PDF untuk semua dokumen klien — gaya Swiss. Varian per
 * `docType`:
 *   quotation / invoice / nota_lunas → tabel harga + total + angka besar
 *   receipt                          → kuitansi satu pembayaran (terbilang)
 *   bast                             → paragraf serah terima + tabel + 2 ttd
 *
 * Susunan tiap halaman (atas → bawah): letterhead + judul raksasa · meta row ·
 * pihak & acara · isi · angka besar merah · blok bawah menempel di dasar ·
 * footer tetap.
 */

import { Document, Page, Text, View } from "@react-pdf/renderer";
import { BRANDS } from "@/lib/documents/brand";
import type { PdfDocData } from "@/lib/documents/pdf-data";
import { DOC_TITLE, type DocType, splitIncludes } from "@/lib/documents/types";
import { formatPhoneLocal } from "@/lib/format";
import { terbilangRupiah } from "@/lib/terbilang";
import {
	BigFigure,
	Col,
	FS,
	formatDateDots,
	formatDateForPdf,
	formatDateLongForPdf,
	formatNumberForPdf,
	formatRupiahForPdf,
	GRID,
	type HeaderVariant,
	LabelBlock,
	MetaRow,
	Numbered,
	PDF_COLORS,
	PDF_STYLES,
	PdfBottom,
	PdfContinuation,
	PdfFooter,
	PdfHeader,
	PdfPageNumber,
	PdfSignature,
	PinnedBottom,
	Row,
} from "./document-base";

const S = PDF_STYLES;
const C = PDF_COLORS;
const n = formatNumberForPdf;

/** Judul raksasa per dokumen (bukan DOC_TITLE — itu untuk nama file & UI). */
const SWISS_TITLE: Record<DocType, string> = {
	invoice: "Invoice",
	quotation: "Quotation",
	nota_lunas: "Nota",
	receipt: "Kuitansi",
	bast: "BAST",
};

const THANKS: Record<DocType, string> = {
	invoice: "Terima kasih atas kepercayaannya.",
	quotation: "Terima kasih atas kesempatannya.",
	nota_lunas: "Terima kasih atas kepercayaannya.",
	receipt: "Terima kasih atas pembayarannya.",
	bast: "Terima kasih atas kepercayaannya.",
};

function labelType(t: string) {
	return t === "dp"
		? "DP"
		: t === "partial"
			? "Cicilan"
			: t === "pelunasan"
				? "Pelunasan"
				: t === "pph"
					? "PPh dipotong klien"
					: t;
}

function isPaid(d: PdfDocData) {
	return Boolean(
		d.payment && d.payment.totalPaid > 0 && d.payment.remaining <= 0,
	);
}

function termLines(d: PdfDocData) {
	return (d.terms ?? "")
		.split("\n")
		.map((l) => l.trim())
		.filter(Boolean);
}

function formatRate(r: number) {
	return (
		Number.isInteger(r) ? String(r) : r.toFixed(2).replace(/\.?0+$/, "")
	).replace(".", ",");
}

/** "Transfer BCA" / "Tunai" dari nama bank pembayaran. */
function methodLabel(bank: string | null) {
	if (!bank) return "—";
	return /cash|tunai|kas/i.test(bank) ? "Tunai" : `Transfer ${bank}`;
}

/* ───────────────────────── blok bersama ───────────────────────── */

/** Pihak (kiri) & Acara (kanan), dua kolom span 3. */
function PartyRow({
	d,
	label,
	compact = false,
}: {
	d: PdfDocData;
	label: string;
	compact?: boolean;
}) {
	const c = d.client;
	const venue = [d.event.venue, d.event.city].filter(Boolean).join(", ");
	const title =
		d.event.title && d.event.title !== c.name ? d.event.title : null;
	const hasEvent = Boolean(title || d.event.date || venue);
	return (
		<Row
			style={[
				S.ruleThin,
				{ marginTop: compact ? 9 : 13.5, paddingTop: compact ? 6 : 7.5 },
			]}
		>
			<Col span={3}>
				<LabelBlock
					label={label}
					lines={[
						c.name,
						c.org && c.org !== c.name ? c.org : null,
						c.attn ? `u.p. ${c.attn}` : null,
						c.address,
						c.phone ? `WA ${formatPhoneLocal(c.phone)}` : null,
						c.email,
					]}
				/>
			</Col>
			<Col span={3}>
				{hasEvent ? (
					<LabelBlock
						label="Acara"
						lines={[
							title,
							d.event.date ? formatDateLongForPdf(d.event.date) : null,
							venue ||
								(d.docType === "quotation" && d.event.date
									? "Lokasi: menyusul"
									: null),
						]}
					/>
				) : null}
			</Col>
		</Row>
	);
}

/** Header tabel: garis bawah tipis, tebal. */
function TableHead({
	cells,
}: {
	cells: Array<{ t: string; span: 1 | 2 | 3; right?: boolean }>;
}) {
	return (
		<Row
			style={[
				S.bold,
				{
					paddingBottom: 6,
					borderBottomWidth: 0.75,
					borderBottomColor: C.ink,
				},
			]}
		>
			{cells.map((c) => (
				<Col key={c.t} span={c.span}>
					<Text style={c.right ? S.num : undefined}>{c.t}</Text>
				</Col>
			))}
		</Row>
	);
}

const rowLine = {
	paddingTop: 6,
	paddingBottom: 6.75,
	borderBottomWidth: 0.75,
	borderBottomColor: C.hairline,
};

/**
 * Nama item + rincian dengan nomor urut. Rincian satu poin per baris (dulu
 * disambung " · " jadi paragraf padat); poin "Menyusul: …" dipisah ke
 * "Belum ditentukan" supaya klien tahu mana yang sudah pasti.
 */
function ItemDesc({
	i,
	name,
	includes,
	compact = false,
}: {
	i: number;
	name: string;
	includes: readonly string[];
	compact?: boolean;
}) {
	const { fixed, pending } = splitIncludes(includes);
	return (
		<Numbered n={i + 1}>
			<Text>{name}</Text>
			<Bullets lines={fixed} compact={compact} />
			{pending.length > 0 ? (
				<View style={{ marginTop: compact ? 2.5 : 4 }}>
					<Text style={[S.bold, { color: C.warn }]}>Belum ditentukan</Text>
					<Bullets lines={pending} compact={compact} />
				</View>
			) : null}
		</Numbered>
	);
}

/** Poin rincian, satu per baris. */
function Bullets({
	lines,
	compact = false,
}: {
	lines: readonly string[];
	compact?: boolean;
}) {
	return (
		<>
			{lines.map((s, k) => (
				<Text
					// biome-ignore lint/suspicious/noArrayIndexKey: urutan rincian stabil
					key={k}
					style={[
						S.muted,
						{ paddingLeft: 7, textIndent: -7 },
						// fontSize wajib di node yang sama: react-pdf menghitung
						// lineHeight tanpa satuan dari fontSize node ini (default 18).
						compact ? { fontSize: FS.body, lineHeight: 1.3 } : {},
					]}
				>
					{`– ${s}`}
				</Text>
			))}
		</>
	);
}

function PriceTable({
	d,
	compact = false,
}: {
	d: PdfDocData;
	compact?: boolean;
}) {
	return (
		<View style={{ marginTop: compact ? 14 : 21 }}>
			<TableHead
				cells={[
					{ t: "Deskripsi", span: 3 },
					{ t: "Harga (Rp)", span: 1 },
					{ t: "Qty", span: 1 },
					{ t: "Jumlah (Rp)", span: 1, right: true },
				]}
			/>
			{d.items.map((it, i) => {
				const noPrice = it.needs_admin_price && !(it.unit_price > 0);
				// Rp0 yang sudah diputuskan (mis. karpet gratis dari vendor) → "Termasuk".
				const included = !noPrice && it.unit_price === 0;
				return (
					<Row
						// biome-ignore lint/suspicious/noArrayIndexKey: urutan item stabil saat render
						key={i}
						style={
							compact
								? { ...rowLine, paddingTop: 4, paddingBottom: 4.5 }
								: rowLine
						}
						wrap={false}
					>
						<Col span={3}>
							<ItemDesc
								i={i}
								name={it.name}
								includes={it.includes}
								compact={compact}
							/>
						</Col>
						<Col span={1}>
							{/* Draft: harga belum diisi admin — dokumen tak bisa dikirim. */}
							<Text style={noPrice ? { color: C.warn } : undefined}>
								{noPrice
									? "Diisi admin"
									: included
										? "Termasuk"
										: n(it.unit_price)}
							</Text>
						</Col>
						<Col span={1}>
							<Text>{it.qty}</Text>
						</Col>
						<Col span={1}>
							<Text style={[S.num, noPrice ? { color: C.warn } : {}]}>
								{noPrice
									? "—"
									: included
										? "Termasuk"
										: n(it.qty * it.unit_price)}
							</Text>
						</Col>
					</Row>
				);
			})}
		</View>
	);
}

type TotalLine = {
	k: string;
	v: string;
	bold?: boolean;
	/** Hairline di atas baris — memisahkan kelompok pembayaran dari Total. */
	rule?: boolean;
};

/**
 * Totals: label kolom 4 (span 2), nilai kolom 6 rata kanan. Catatan
 * quotation/invoice mengisi kolom 1–3 di sebelahnya (sejajar Deskripsi) —
 * dulu baris sendiri di bawah: tampak mengambang dan mendorong blok
 * Pembayaran/Ketentuan ke halaman 2.
 */
function Totals({
	lines,
	notes,
}: {
	lines: TotalLine[];
	notes?: string | null;
}) {
	const note = notes?.trim();
	// Catatan absolut → jaga tinggi blok minimal setinggi catatan (±60
	// karakter per baris di 3 kolom, ±11,5pt per baris) supaya tak menimpa
	// angka besar di bawahnya.
	const noteLines = note
		? 1 +
			note
				.split("\n")
				.reduce((s, l) => s + Math.max(1, Math.ceil(l.length / 60)), 0)
		: 0;
	return (
		<View
			style={{ paddingTop: 6, minHeight: noteLines ? 9 + noteLines * 11.5 : 0 }}
			wrap={false}
		>
			{note ? (
				<View
					style={{
						position: "absolute",
						left: 0,
						top: 7.7,
						width: GRID.span[3],
					}}
				>
					<LabelBlock label="Catatan" lines={note.split("\n")} />
				</View>
			) : null}
			{lines.map((l, i) => (
				// Ritme baris ≈ lineHeight 1.85 handoff (padding, bukan lineHeight:
				// react-pdf melipatgandakan tinggi baris multi-View).
				<Row
					// Indeks: dua pembayaran sejenis di tanggal sama = label kembar.
					// biome-ignore lint/suspicious/noArrayIndexKey: urutan baris stabil
					key={i}
					style={[
						{ paddingVertical: 1.7 },
						l.bold ? S.bold : {},
						// Garis hanya selebar kolom 4–6 (area total), bukan selebar halaman.
						l.rule
							? {
									marginLeft: GRID.span[3] + GRID.gap,
									marginTop: 4,
									paddingTop: 5.7,
									borderTopWidth: 0.75,
									borderTopColor: C.hairline,
								}
							: {},
					]}
				>
					<Col span={2} start={l.rule ? undefined : 4}>
						<Text>{l.k}</Text>
					</Col>
					<Col span={1}>
						<Text style={S.num}>{l.v}</Text>
					</Col>
				</Row>
			))}
		</View>
	);
}

function billingTotals(d: PdfDocData): TotalLine[] {
	const t = d.totals;
	const view = d.grossUpView ?? "tambah";
	// "lebur" tanpa diskon: subtotal = total → cukup satu baris Total.
	const lines: TotalLine[] =
		view === "lebur" && t.discount <= 0
			? []
			: [{ k: "Subtotal", v: n(t.subtotal) }];
	if (view === "lebur") {
		if (t.discount > 0) lines.push({ k: "Diskon", v: n(-t.discount) });
	} else if (view === "potong") {
		// Format potong (klien korporat, mis. PT Ruang Raya 18 Des 2026):
		// harga sudah bruto, PPh dipotong klien, Total = yang ditransfer.
		if (t.discount > 0) lines.push({ k: "Diskon", v: n(-t.discount) });
		lines.push({
			k: `PPh ${formatRate(d.grossUpRate)}% (dipotong klien)`,
			v: `(${n(t.grossUp)})`,
		});
	} else {
		if (t.grossUp > 0)
			lines.push({
				k: `Gross-up PPh ${formatRate(d.grossUpRate)}%`,
				v: n(t.grossUp),
			});
		if (t.discount > 0) lines.push({ k: "Diskon", v: n(-t.discount) });
	}
	lines.push({ k: "Total", v: n(t.total), bold: true });
	if (d.uangMuka)
		lines.push({
			k: "Uang Muka (DP)",
			v: n(d.uangMuka),
			bold: true,
			rule: true,
		});
	// Riwayat pembayaran (urut tanggal): satu baris per pembayaran, pola yang
	// sama dengan nota lunas. Invoice menutupnya dengan jumlah "Sudah dibayar".
	// Kelompok ini diawali hairline supaya tidak terbaca sebagai biaya tambahan.
	const paidStart = lines.length;
	for (const p of d.payment?.history ?? [])
		lines.push({
			k: `${labelType(p.type)} · ${formatDateDots(p.date)}`,
			v: n(p.amount),
		});
	if (d.docType === "invoice" && d.payment)
		lines.push({ k: "Sudah dibayar", v: n(d.payment.totalPaid), bold: true });
	if (lines[paidStart]) lines[paidStart].rule = true;
	return lines;
}

/** Catatan kuitansi/BAST — sejajar baris label/isi di atasnya. */
function NotesRow({ notes }: { notes: string | null }) {
	if (!notes?.trim()) return null;
	return (
		<Row style={{ marginTop: 13.5 }} wrap={false}>
			<Col span={2}>
				<Text style={S.bold}>Catatan</Text>
			</Col>
			<Col span={4}>
				<Text>{notes.trim()}</Text>
			</Col>
		</Row>
	);
}

/**
 * Kerangka halaman. `bottom` (blok bawah yang menempel di dasar) sengaja anak
 * langsung <Page>, di luar pembungkus lineHeight — spacer flexGrow-nya hanya
 * bekerja terhadap tinggi halaman, bukan View pembungkus.
 */
function Shell({
	d,
	variant,
	children,
	bottom,
	compact = false,
}: {
	d: PdfDocData;
	variant: HeaderVariant;
	children: React.ReactNode;
	bottom: React.ReactNode;
	compact?: boolean;
}) {
	return (
		<Page size="A4" style={S.page}>
			<View style={S.content}>
				<PdfHeader
					brand={BRANDS[d.brand ?? "tetra_photobooth"]}
					title={SWISS_TITLE[d.docType]}
					variant={variant}
					compact={compact}
				/>
				{children}
			</View>
			{bottom}
			<PdfFooter thanks={THANKS[d.docType]} portalUrl={d.portalUrl} />
			<PdfPageNumber docNumber={d.docNumber} />
			<PdfContinuation
				label={`${DOC_TITLE[d.docType]} ${d.docNumber} · ${d.client.name}`}
			/>
		</Page>
	);
}

/* ───────────────────────── halaman ───────────────────────── */

function BillingPage({
	d,
	variant,
	flow,
	compact,
}: {
	d: PdfDocData;
	variant: HeaderVariant;
	flow: boolean;
	compact: boolean;
}) {
	const paid = isPaid(d);
	const payment = d.payment;
	const status = !payment
		? "Belum dibayar"
		: paid
			? "Lunas"
			: payment.totalPaid > 0
				? "DP diterima"
				: "Belum dibayar";

	const meta: Array<{ k: string; v: string; span: 1 | 2 | 3 | 4 }> =
		d.docType === "quotation"
			? [
					{ k: "No.", v: d.docNumber, span: 2 },
					{ k: "Terbit", v: formatDateDots(d.issuedAt), span: 1 },
					{ k: "Berlaku s.d.", v: formatDateDots(d.validUntil), span: 1 },
					{ k: "Status", v: "Penawaran", span: 2 },
				]
			: d.docType === "nota_lunas"
				? [
						{ k: "No.", v: d.docNumber, span: 2 },
						{ k: "Tanggal", v: formatDateDots(d.issuedAt), span: 1 },
						{ k: "Referensi", v: d.refNumber ?? "—", span: 3 },
					]
				: [
						{ k: "No.", v: d.docNumber, span: 2 },
						{ k: "Terbit", v: formatDateDots(d.issuedAt), span: 1 },
						{ k: "Jatuh tempo", v: formatDateDots(d.dueDate), span: 1 },
						{ k: "Status", v: status, span: 2 },
					];

	const big =
		d.docType === "quotation"
			? {
					label: "Estimasi total (Rp)",
					sub: d.validUntil
						? `Berlaku hingga ${formatDateForPdf(d.validUntil)}`
						: null,
					value: n(d.totals.total),
				}
			: d.docType === "nota_lunas" || paid
				? {
						label: "Status pembayaran",
						sub: `Diterima ${formatRupiahForPdf(payment?.totalPaid ?? d.totals.total)}`,
						value: "Lunas",
					}
				: d.uangMuka
					? {
							label: "Uang muka / DP (Rp)",
							sub: `Total ${formatRupiahForPdf(d.totals.total)}, sisanya dilunasi sebelum acara`,
							value: n(d.uangMuka),
						}
					: {
							label: "Sisa tagihan (Rp)",
							sub: d.dueDate
								? `Jatuh tempo ${formatDateForPdf(d.dueDate)}`
								: null,
							value: n(payment?.remaining ?? d.totals.total),
						};

	// Rekening selalu tampil (owner, 30 Sep 2026) — juga saat lunas & di
	// quotation, sama dengan preview Claude Design.

	const totals = <Totals lines={billingTotals(d)} notes={d.notes} />;
	const bigFigure = (
		<BigFigure
			label={big.label}
			sub={big.sub}
			value={big.value}
			compact={compact}
		/>
	);
	const bottom = (
		<PdfBottom
			brand={BRANDS[d.brand ?? "tetra_photobooth"]}
			bank={d.bank}
			terms={termLines(d)}
			signer={d.signer}
			meterai={d.meterai}
			flow={flow}
			compact={compact}
		/>
	);
	// Mode alir (dokumen 2 halaman): Subtotal/Total tetap menempel di bawah
	// tabel; angka total besar ikut blok bawah sebagai pembuka halaman 2,
	// supaya halaman 2 tidak berisi blok pembayaran sendirian.
	return (
		<Shell
			d={d}
			variant={variant}
			compact={compact}
			bottom={
				flow ? (
					<View wrap={false}>
						{bigFigure}
						{bottom}
					</View>
				) : (
					bottom
				)
			}
		>
			<MetaRow cells={meta} compact={compact} />
			<PartyRow
				d={d}
				label={d.docType === "quotation" ? "Untuk" : "Kepada"}
				compact={compact}
			/>
			<PriceTable d={d} compact={compact} />
			{totals}
			{flow ? null : bigFigure}
		</Shell>
	);
}

function ReceiptPage({
	d,
	variant,
	flow,
}: {
	d: PdfDocData;
	variant: HeaderVariant;
	flow: boolean;
}) {
	const r = d.receipt;
	if (!r) return null;
	const lunas = r.remainingAfter <= 0;
	const purpose = [
		`${r.paymentType}${d.refNumber ? ` Invoice ${d.refNumber}` : ""}`,
		d.event.title && d.event.title !== d.client.name ? d.event.title : null,
	]
		.filter(Boolean)
		.join(" · ");
	const rows: Array<{ k: string; v: string; fs: number }> = [
		{
			k: "Telah terima dari",
			// DR-055: klien tetap yang tercetak; pemilik rekening pengirim sebagai keterangan.
			v:
				r.transferFrom &&
				r.transferFrom.toLowerCase() !== d.client.name.toLowerCase()
					? `${d.client.name}, transfer dari rek. a.n. ${r.transferFrom}`
					: d.client.name,
			fs: FS.para,
		},
		{ k: "Uang sejumlah", v: terbilangRupiah(r.amount), fs: 13.5 },
		{ k: "Untuk pembayaran", v: purpose, fs: FS.para },
		{
			k: "Sisa tagihan",
			v: lunas
				? "Lunas"
				: `${formatRupiahForPdf(r.remainingAfter)}${d.dueDate ? `, jatuh tempo ${formatDateForPdf(d.dueDate)}` : ""}`,
			fs: FS.para,
		},
	];
	return (
		<Shell
			d={d}
			variant={variant}
			bottom={
				<PdfBottom
					brand={BRANDS[d.brand ?? "tetra_photobooth"]}
					bank={d.bank}
					terms={termLines(d)}
					signer={d.signer}
					meterai={d.meterai}
					flow={flow}
				/>
			}
		>
			<MetaRow
				cells={[
					{ k: "No.", v: d.docNumber, span: 2 },
					{ k: "Tanggal", v: formatDateDots(r.date), span: 1 },
					{ k: "Metode", v: methodLabel(r.bank), span: 1 },
					{ k: "Referensi", v: d.refNumber ?? "—", span: 2 },
				]}
			/>
			<PartyRow d={d} label="Diterima dari" />
			<View style={{ marginTop: 21 }}>
				{rows.map((row) => (
					<Row
						key={row.k}
						style={{
							paddingTop: 9,
							paddingBottom: 10.5,
							borderBottomWidth: 0.75,
							borderBottomColor: C.hairline,
						}}
						wrap={false}
					>
						<Col span={2}>
							<Text style={S.bold}>{row.k}</Text>
						</Col>
						<Col span={4}>
							<Text style={{ fontSize: row.fs, lineHeight: 1.3 }}>{row.v}</Text>
						</Col>
					</Row>
				))}
			</View>
			<NotesRow notes={d.notes} />
			<BigFigure
				label="Jumlah diterima (Rp)"
				sub={`Pembayaran ${r.paymentType}`}
				value={n(r.amount)}
			/>
		</Shell>
	);
}

function BastPage({
	d,
	variant,
	flow,
}: {
	d: PdfDocData;
	variant: HeaderVariant;
	flow: boolean;
}) {
	const COMPANY = BRANDS[d.brand ?? "tetra_photobooth"];
	const b = d.bast;
	const picName = b?.picName ?? d.client.name;
	// Jam sesi saja ("16.30–19.30"), tanpa "Setup …" — gaya referensi.
	const session = (d.event.time ?? "")
		.split(" · ")
		.filter((p) => !p.startsWith("Setup"))
		.join(" · ")
		.replaceAll(":", ".");
	// Baris layanan = item dokumen (nama + include, sama dengan invoice);
	// deliverables event hanya cadangan bila dokumen tanpa item.
	const rows: Array<{
		name: string;
		includes: string[];
		qty: string;
		note: string;
	}> =
		d.items.length > 0
			? d.items.map((it, i) => ({
					name: it.name,
					// BAST = setelah acara: yang dulu "menyusul" tak relevan lagi.
					includes: splitIncludes(it.includes).fixed,
					qty: i === 0 && it.qty > 1 ? `${it.qty} unit` : String(it.qty),
					note:
						i === 0
							? `Terlaksana${session ? `, ${session}` : ""}`
							: "Diserahkan",
				}))
			: (b?.deliverables ?? []).map((x) => ({
					name: x.label,
					includes: [],
					qty: String(x.quantity),
					note: x.notes ?? "",
				}));
	return (
		<Shell
			d={d}
			variant={variant}
			bottom={
				<>
					{/* Dua tanda tangan: Pihak Kedua kiri (kosong), Pihak Pertama kanan. */}
					<PinnedBottom flow={flow}>
						<Row style={[S.ruleThin, S.small, { paddingTop: 9 }]}>
							<Col span={2}>
								<Text style={S.blockTitle}>Pihak Kedua, penerima</Text>
								<View style={{ height: 46.5 }} />
								<View style={[S.ruleThin, { paddingTop: 4.5 }]}>
									<Text style={S.blockTitle}>{picName}</Text>
								</View>
								<Text>{d.client.name}</Text>
							</Col>
							<Col span={2} />
							<Col span={2}>
								<PdfSignature
									brand={BRANDS[d.brand ?? "tetra_photobooth"]}
									signer={d.signer}
									label="Pihak Pertama, penyedia"
									rule
								/>
							</Col>
						</Row>
					</PinnedBottom>
				</>
			}
		>
			<MetaRow
				cells={[
					{ k: "No.", v: d.docNumber, span: 2 },
					{ k: "Tanggal", v: formatDateDots(d.issuedAt), span: 1 },
					{ k: "Referensi", v: d.refNumber ?? "—", span: 3 },
				]}
			/>
			<PartyRow d={d} label="Pihak Kedua" />
			<Row style={{ marginTop: 21, marginBottom: 21 }}>
				<Col span={5}>
					<Text style={{ fontSize: FS.para, lineHeight: 1.45 }}>
						{/* Kalimat persis referensi Swiss; detail acara ada di blok Acara. */}
						Pada hari ini, {formatDateLongForPdf(d.issuedAt)}, {COMPANY.name}{" "}
						(Pihak Pertama) telah menyerahkan layanan berikut kepada{" "}
						{d.client.name} (Pihak Kedua), dan layanan telah diterima dalam
						keadaan baik dan sesuai kesepakatan.
					</Text>
				</Col>
			</Row>
			<TableHead
				cells={[
					{ t: "Layanan", span: 3 },
					{ t: "Qty", span: 1 },
					{ t: "Keterangan", span: 2 },
				]}
			/>
			{rows.map((row, i) => (
				// biome-ignore lint/suspicious/noArrayIndexKey: daftar statis
				<Row key={i} style={rowLine} wrap={false}>
					<Col span={3}>
						<ItemDesc i={i} name={row.name} includes={row.includes} />
					</Col>
					<Col span={1}>
						<Text>{row.qty}</Text>
					</Col>
					<Col span={2}>
						<Text>{row.note}</Text>
					</Col>
				</Row>
			))}
			<NotesRow notes={d.notes} />
			<BigFigure
				label="Berita Acara Serah Terima"
				sub="Layanan telah diterima baik"
				value="Selesai"
			/>
		</Shell>
	);
}

export function TetraDocument({
	data,
	variant = "a",
	flow = false,
	compact = false,
}: {
	data: PdfDocData;
	/** Varian header: a putih (default) · b hitam · c merah. */
	variant?: HeaderVariant;
	/** true = dokumen tidak muat 1 halaman (lihat renderTetraPdf). */
	flow?: boolean;
	/** Versi ringkas — percobaan memuatkan di 1 halaman sebelum mode alir. */
	compact?: boolean;
}) {
	const title = `${DOC_TITLE[data.docType]} ${data.docNumber} — ${data.client.name}`;
	// DR-067: merek dari data (API render Tetra Visual); bawaan Tetra Photobooth.
	const brand = BRANDS[data.brand ?? "tetra_photobooth"];
	return (
		<Document
			title={title}
			author={brand.name}
			creator="Tetra Ops"
			pdfVersion="1.7"
		>
			{data.docType === "receipt" ? (
				<ReceiptPage d={data} variant={variant} flow={flow} />
			) : data.docType === "bast" ? (
				<BastPage d={data} variant={variant} flow={flow} />
			) : (
				<BillingPage d={data} variant={variant} flow={flow} compact={compact} />
			)}
		</Document>
	);
}
