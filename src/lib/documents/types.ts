/**
 * Tipe + konstanta Pusat Dokumen (quotation / invoice / kuitansi / nota lunas /
 * BAST). Modul biasa (bukan "use server") supaya konstanta bisa diimpor dari
 * client component maupun server action.
 */

import { ID_MONTH_NAMES } from "@/lib/dates";

export const DOC_TYPES = [
	"quotation",
	"invoice",
	"receipt",
	"nota_lunas",
	"bast",
] as const;
export type DocType = (typeof DOC_TYPES)[number];

export const DOC_STATUSES = [
	"draft",
	"sent",
	"accepted",
	"rejected",
	"void",
] as const;
export type DocStatus = (typeof DOC_STATUSES)[number];

/** Prefix nomor per jenis: QUO-TP-12-23092026 */
export const DOC_PREFIX: Record<DocType, string> = {
	quotation: "QUO",
	invoice: "INV",
	receipt: "KWT",
	nota_lunas: "NOTA",
	bast: "BAST",
};

export const DOC_TYPE_LABEL: Record<DocType, string> = {
	quotation: "Quotation",
	invoice: "Invoice",
	receipt: "Kuitansi",
	nota_lunas: "Nota Lunas",
	bast: "BAST",
};

/** Judul besar di PDF. */
export const DOC_TITLE: Record<DocType, string> = {
	quotation: "QUOTATION",
	invoice: "INVOICE",
	receipt: "KUITANSI",
	nota_lunas: "NOTA LUNAS",
	bast: "BERITA ACARA SERAH TERIMA",
};

export const DOC_STATUS_LABEL: Record<DocStatus, string> = {
	draft: "Draft",
	sent: "Terkirim",
	accepted: "Disetujui",
	rejected: "Ditolak",
	void: "Dibatalkan",
};

export type DocClient = {
	/** Klien yang ditagih: perusahaan/instansi, atau pengantin/perorangan. */
	name: string;
	/** Lama: instansi terpisah dari nama. Dokumen baru memakai name + attn. */
	org?: string | null;
	/** Pembooking / contact person — dicetak "u.p. …". */
	attn?: string | null;
	phone?: string | null;
	email?: string | null;
	address?: string | null;
};

export type DocEventInfo = {
	/** Nama acara, mis. "Annual Gathering 2026". */
	title?: string | null;
	/** yyyy-MM-dd */
	date?: string | null;
	/** "10:00–14:00" bebas */
	time?: string | null;
	venue?: string | null;
	city?: string | null;
};

export type DocItem = {
	name: string;
	includes: string[];
	qty: number;
	unit_price: number;
	package_id?: string | null;
	addon_id?: string | null;
	/** Harga wajib diisi Rama sebelum dokumen boleh dikirim (transport luar
	 *  Jabodetabek / Magazine Box, backdrop Luxury). unit_price 0 = belum. */
	needs_admin_price?: boolean;
};

/** Usulan diskon agent — TIDAK masuk total sampai Rama menerapkannya. */
export type ProposedDiscount = {
	persen?: number | null;
	nominal?: number | null;
	alasan: string;
};

/**
 * Rincian kesepakatan quotation / invoice DP — isian yang sama dengan form
 * booking, supaya Deal → booking → invoice → kuitansi tidak simpang siur.
 * documents.discount = diskon klien + vendor_cut (potongan langsung vendor).
 */
export type DocDeal = {
	channel: "direct" | "vendor";
	vendor_name?: string | null;
	vendor_pic_name?: string | null;
	vendor_contact?: string | null;
	vendor_commission_mode?: "commission" | "upfront_cut" | null;
	vendor_commission_value_type?: "percent" | "flat" | null;
	vendor_commission_value?: number | null;
	/** Nominal potongan langsung vendor yang sudah masuk documents.discount. */
	vendor_cut?: number | null;
	discount_type?: string | null;
};

/**
 * Potongan langsung vendor (Rp) — rumus sama dengan form booking: persen
 * dihitung dari harga paket (base price), nominal apa adanya. Mode komisi
 * biasa tidak memotong tagihan (Tetra bayar belakangan) → 0.
 */
export function dealVendorCut(
	deal: DocDeal | null | undefined,
	items: ReadonlyArray<Pick<DocItem, "qty" | "unit_price" | "package_id">>,
): number {
	if (
		!deal ||
		deal.channel !== "vendor" ||
		deal.vendor_commission_mode !== "upfront_cut"
	)
		return 0;
	const v = Number(deal.vendor_commission_value) || 0;
	if (deal.vendor_commission_value_type !== "percent") return Math.round(v);
	const pkg = items.filter((i) => i.package_id);
	const base = (pkg.length ? pkg : items).reduce(
		(s, i) => s + i.unit_price * i.qty,
		0,
	);
	return Math.round((base * v) / 100);
}

export type DocumentRow = {
	id: string;
	doc_type: DocType;
	doc_number: string;
	event_id: string | null;
	/** Invoice tambahan setelah lunas: event asal (event_id tetap null). */
	tambahan_event_id?: string | null;
	payment_id: string | null;
	source_document_id: string | null;
	client: DocClient;
	event_info: DocEventInfo;
	items: DocItem[];
	discount: number;
	gross_up_enabled: boolean;
	gross_up_rate: number;
	/** Cetak ruang e-meterai di kiri tanda tangan (lihat METERAI_THRESHOLD). */
	meterai_enabled?: boolean;
	/** Cara tampil gross-up di PDF (GROSS_UP_VIEWS). Bawaan "tambah". */
	gross_up_view?: GrossUpView;
	notes: string | null;
	terms: string | null;
	signer_id: string | null;
	signer_name: string | null;
	signer_position: string | null;
	issued_at: string;
	due_date: string | null;
	valid_until: string | null;
	/** Quotation / invoice DP: rincian kesepakatan (lihat DocDeal). */
	deal?: DocDeal | null;
	status: DocStatus;
	/** Benar-benar sampai ke klien (bot WA / tandai manual) — beda dari status. */
	delivered_at?: string | null;
	delivered_via?: "wa_bot" | "manual" | null;
	proposed_discount?: ProposedDiscount | null;
	/** Invoice: uang muka yang ditagih dulu (owner 4 Des) — dicetak "Uang Muka (DP)". */
	dp_amount?: number | null;
	/** Asal draft agent: { jenis: "wa_bot" | "telegram", wa_jid?, lead_id? }. */
	origin?: Record<string, unknown> | null;
	external_id?: string | null;
	created_at: string;
	updated_at: string;
};

/**
 * Bea meterai Rp10.000 untuk dokumen bernilai lebih dari Rp5 juta (UU 10/2020;
 * wajib untuk kuitansi/tanda terima uang, invoice biasanya diminta klien
 * korporat). Di atas angka ini editor & halaman dokumen mengingatkan.
 */
export const METERAI_THRESHOLD = 5_000_000;

/**
 * Cara tampil gross-up di dokumen (tagihan event tidak berubah):
 *  - tambah : harga dasar + baris "Gross-up PPh r%", Total = bruto
 *  - potong : harga ditulis bruto, "PPh r% (dipotong klien)" sebagai
 *             potongan, Total = netto (yang ditransfer klien)
 *  - lebur  : harga ditulis bruto tanpa rincian pajak, Total = bruto
 */
export const GROSS_UP_VIEWS = ["tambah", "potong", "lebur"] as const;
export type GrossUpView = (typeof GROSS_UP_VIEWS)[number];
export const GROSS_UP_VIEW_LABEL: Record<GrossUpView, string> = {
	tambah: "Ditambahkan",
	potong: "Dipotong klien",
	lebur: "Termasuk harga",
};

/** Item harga-admin yang belum diisi → dokumen belum boleh dikirim. */
export function pendingAdminItems(items: DocItem[]): string[] {
	return items
		.filter((i) => i.needs_admin_price && !(i.unit_price > 0))
		.map((i) => i.name);
}

export type DocumentSigner = {
	id: string;
	name: string;
	position: string;
	signature_data: string | null;
	is_default: boolean;
	sort_order: number;
	is_active: boolean;
};

/** Identitas usaha yang tercetak di dokumen. */
export const COMPANY = {
	name: "Tetra Photobooth",
	owner: "Muhamad Ramadan Saputra",
	city: "Bogor, Indonesia",
	email: "tetraphotobooth@gmail.com",
	instagram: "@tetraphotobooth",
	whatsapp: "0852-1352-6630",
} as const;

/** Syarat & ketentuan baku. Kalimat pajak menyesuaikan toggle gross-up. */
/** Pilihan jatuh tempo relatif ke tanggal acara (chip di editor). Default H-1. */
export const DUE_PRESETS = [1, 3, 7] as const;

export function defaultTerms(
	docType: DocType,
	grossUp: boolean,
	hMinus: number = 1,
	grossUpRate: number = GROSS_UP_RATE_DEFAULT,
): string {
	const rate = String(grossUpRate).replace(".", ",");
	const tax = grossUp
		? `Harga belum termasuk pajak (PPN/PPh) karena Tetra merupakan usaha perorangan non-PKP. Karena pajak dicantumkan atas permintaan klien, nilai di-gross up ${rate}% sehingga setelah dipotong pajak jumlah yang diterima Tetra tetap sesuai nominal dasar. Pajak ditanggung pihak penyelenggara sesuai ketentuan yang berlaku.`
		: "Harga belum termasuk pajak (PPN/PPh) karena Tetra merupakan usaha perorangan non-PKP.";
	if (docType === "quotation") {
		// Keputusan Rama 27 Sep 2026.
		return [
			`Harga berlaku ${QUOTATION_VALID_DAYS} hari sejak tanggal penawaran.`,
			"Tanggal acara terkunci setelah DP minimal Rp 500.000 diterima.",
			`Pelunasan paling lambat H-${hMinus} sebelum acara.`,
			"Pembatalan setelah DP: DP hangus sebagai biaya pembatalan.",
			"Extend di hari H Rp 600.000/jam (Photobooth Classic, Videobooth 360 & Mingle); paket combo Rp 750.000/jam.",
			"Harga sudah termasuk transportasi area Jabodetabek, kecuali Magazine Box dan lokasi di luar Jabodetabek.",
			tax,
		].join("\n");
	}
	if (docType === "invoice") {
		return [
			"Tanggal acara terkunci setelah DP diterima.",
			`Pelunasan dilakukan maksimal H-${hMinus} sebelum acara, atau sesuai kesepakatan bersama.`,
			tax,
		].join("\n");
	}
	return "";
}

/** Masa berlaku quotation (hari sejak terbit). */
export const QUOTATION_VALID_DAYS = 14;

/**
 * Isi paket per kategori (pricelist 2026 di website). Dipakai editor saat
 * packages.quotation_includes masih NULL dan oleh buat_quotation agent.
 * `{hours}` diganti durasi paket.
 */
// Copy rincian paket (ditulis ulang 13 Nov 2026, permintaan owner): bahasa
// dokumen bisnis yang formal tapi tetap ringkas, satu fakta per baris. Yang
// belum pasti diawali PENDING_PREFIX → PDF memisahkannya ke "Belum
// ditentukan" (splitIncludes). Urutan: transport selalu baris terakhir
// (magazine_combo membuangnya dengan slice(0, -1)).
const PHOTOBOOTH_CLASSIC = [
	"Cetak foto unlimited selama durasi acara",
	"Desain frame custom sesuai tema acara",
	"Peralatan: kamera, printer, dan lighting",
	"2 kru bertugas selama acara",
	"Instalasi booth dan properti foto",
	"Softcopy foto dan GIF via QR code",
	// DR-105 (14 Des 2026): flashdisk jadi add-on; penggantinya kenang-kenangan.
	"Kenang-kenangan untuk klien: keychain foto dan photo magnet",
	"Menyusul: Backdrop: basic Tetra atau disediakan klien",
	"Sudah termasuk transportasi area Jabodetabek",
];

const PHOTO_STAGE = [
	"Desain layout custom 4R, 1–2 pose",
	"QR code ukuran A2 untuk unduh softcopy",
	"Link Google Drive berisi seluruh file foto",
	"Lighting",
	"Kru pengarah gaya",
];

export const DEFAULT_INCLUDES_BY_CATEGORY: Record<string, string[]> = {
	photobooth_classic: PHOTOBOOTH_CLASSIC,
	videobooth_360: [
		"Video 360° resolusi tinggi (iPhone)",
		"Platform putar kapasitas 2–4 orang (maks. 250 kg)",
		"Lighting",
		"Template video custom",
		"Pilihan musik latar",
		"Properti foto",
		"Pengiriman video via AirDrop / QR code",
		"Sudah termasuk transportasi area Jabodetabek",
	],
	magazine_combo: [
		"Magazine box booth beserta seluruh fasilitas Photobooth Classic",
		...PHOTOBOOTH_CLASSIC.slice(0, -1),
		"Syarat teknis: loading 3 jam sebelum acara, area min. 4×5 m, indoor, daya listrik ±700 W",
		"Klien menyediakan 1 meja dan 3 kursi",
		"Belum termasuk transportasi, penggantian sticker, dan dekorasi tambahan",
	],
	magazine_box_only: [
		"Instalasi magazine box {hours} jam, tanpa kru standby",
		"Sticker standar",
		"Loading H-1 malam atau hari H, pembongkaran maks. pukul 23.00",
		"Daya listrik ±100 W, indoor",
		"Belum termasuk transportasi, penggantian sticker, dan dekorasi",
	],
	photostage_only: [
		...PHOTO_STAGE,
		"Tidak termasuk cetak foto",
		"Sudah termasuk transportasi area Jabodetabek",
	],
	photostage_combo: [
		...PHOTO_STAGE,
		"Cetak instan photobooth classic",
		"Sudah termasuk transportasi area Jabodetabek",
	],
	guest_cam: [
		"Tamu memotret melalui HP dengan QR code, tanpa instalasi aplikasi",
		"Ucapan suara dan photo frame",
		"Album gabungan, tersimpan selama 6 bulan",
		"Kartu QR ukuran kartu nama dan 3 papan meja",
		"Tanpa booth dan tanpa kru (kecuali dengan tambahan Print Station)",
	],
	// Pricelist Mingle 2026 (Rama 4 Des 2026). Tanpa booth & backdrop.
	mingle: [
		"Foto dan cetak unlimited selama durasi acara",
		"2 kru: fotografer keliling dan meja cetak",
		"Peralatan: kamera portable, lighting, dan printer DNP",
		"Cetak ukuran Strip 2R atau 4R (Polaroid dengan tambahan Layout Polaroid)",
		"Frame paper untuk hasil cetak",
		"2 desain template, dari katalog atau custom",
		"Softcopy foto, boomerang, dan GIF via QR code",
		"Properti foto",
		"Klien menyediakan 1 meja dan sumber listrik untuk meja cetak",
		"Sudah termasuk transportasi area Jabodetabek",
	],
	mingle_file: [
		"Foto unlimited selama durasi acara, tanpa cetak",
		"1 kru fotografer keliling",
		"Peralatan: kamera portable dan lighting",
		"2 desain template, dari katalog atau custom",
		"Softcopy foto, boomerang, dan GIF via QR code",
		"Properti foto",
		"Sudah termasuk transportasi area Jabodetabek",
	],
};

export function includesForPackage(pkg: {
	category: string;
	duration_hours: number | null;
	quotation_includes?: string[] | null;
}): string[] {
	const tpl =
		pkg.quotation_includes && pkg.quotation_includes.length > 0
			? pkg.quotation_includes
			: (DEFAULT_INCLUDES_BY_CATEGORY[pkg.category] ?? PHOTOBOOTH_CLASSIC);
	const hours = pkg.duration_hours ? String(pkg.duration_hours) : "";
	return tpl.map((s) =>
		s.replace("{hours}", hours).replace(/\s+/g, " ").trim(),
	);
}

/** yyyy-MM-dd + n hari. Dihitung di UTC: dengan jam lokal, browser WIB
 *  (UTC+7) mundur sehari saat dikonversi balik lewat toISOString. */
export function addDays(iso: string, n: number): string {
	const d = new Date(`${iso}T00:00:00Z`);
	d.setUTCDate(d.getUTCDate() + n);
	return d.toISOString().slice(0, 10);
}

/**
 * Tarif gross-up PPh bawaan (%). Tetra usaha perorangan non-PKP; gross-up
 * hanya bila klien minta pajak dicantumkan (keputusan Rama 27 Sep 2026).
 * Sumber utama: system_config `tax.default_grossup_rate_pct` — ini cadangan.
 */
export const GROSS_UP_RATE_DEFAULT = 2.5;

/** Nilai config tarif gross-up → angka; tak valid → GROSS_UP_RATE_DEFAULT. */
export function parseGrossUpRate(v: unknown): number {
	const n = typeof v === "number" ? v : typeof v === "string" ? Number(v) : NaN;
	return Number.isFinite(n) && n > 0 ? n : GROSS_UP_RATE_DEFAULT;
}

/** "Ditujukan kepada" dokumen event — disimpan di events.bill_to_*. */
export const BILL_TO_MODES = [
	"auto",
	"client",
	"booker",
	"vendor",
	"custom",
] as const;
export type BillToMode = (typeof BILL_TO_MODES)[number];
export const BILL_TO_LABEL: Record<BillToMode, string> = {
	auto: "Klien + u.p.",
	client: "Klien saja",
	booker: "Pembooking saja",
	vendor: "Vendor (WO/EO)",
	custom: "Custom",
};

export type BillToSource = {
	client_name: string;
	client_org: string | null;
	booker_name: string | null;
	event_category: string | null;
	bill_to_mode: string | null;
	bill_to_name: string | null;
	bill_to_attn: string | null;
	client_wa?: string | null;
	/** Vendor (WO/EO) yang membawa acara — dipakai mode "vendor". */
	vendor_name?: string | null;
	vendor_pic_name?: string | null;
	vendor_contact?: string | null;
};

/** Kategori yang klien-nya orang (pengantin/yang ultah), bukan organisasi. */
const PERSONAL_CATEGORIES = new Set(["wedding", "pernikahan", "birthday"]);

/**
 * Nama di KEPADA + baris "u.p." + nomor WA tujuan kirim. Default = klien
 * (events.client_org, jatuh ke judul event untuk data lama) + pembooking bila
 * orangnya lain. Mode "vendor": tagihan ke WO/EO, u.p. PIC vendor.
 */
export function billTo(ev: BillToSource): {
	name: string;
	attn: string | null;
	phone: string | null;
} {
	const klien = ev.client_org?.trim() || ev.client_name;
	const booker = ev.booker_name?.trim() || null;
	const phone = ev.client_wa ?? null;
	switch (ev.bill_to_mode) {
		case "client":
			return { name: klien, attn: null, phone };
		case "booker":
			return { name: booker || klien, attn: null, phone };
		case "vendor":
			if (!ev.vendor_name?.trim()) return { name: klien, attn: null, phone };
			return {
				name: ev.vendor_name.trim(),
				attn: ev.vendor_pic_name?.trim() || null,
				phone: ev.vendor_contact || phone,
			};
		case "custom":
			return {
				name: ev.bill_to_name?.trim() || klien,
				attn: ev.bill_to_attn?.trim() || null,
				phone,
			};
		default: {
			const personal = PERSONAL_CATEGORIES.has(ev.event_category ?? "");
			const attn =
				booker && !personal && booker.toLowerCase() !== klien.toLowerCase()
					? booker
					: null;
			return { name: klien, attn, phone };
		}
	}
}

/** "Invoice INV-TP-01-23092026 - PT Gratama.pdf" — satu aturan untuk unduhan,
 *  viewer & lampiran WA bot. */
/**
 * Quotation/invoice yang sudah pernah sampai ke klien lalu dikirim lagi =
 * revisi (dua jenis ini yang bisa diedit). Dipakai teks WA & nama file.
 */
export function isRevision(
	doc: Pick<DocumentRow, "doc_type" | "delivered_at">,
): boolean {
	return (
		Boolean(doc.delivered_at) &&
		(doc.doc_type === "quotation" || doc.doc_type === "invoice")
	);
}

const tail9 = (p?: string | null) => (p ?? "").replace(/\D/g, "").slice(-9);

/**
 * Quotation yang sudah diganti invoice — dijadikan invoice (source_document_id
 * / status accepted), atau invoice terbit untuk nomor klien + tanggal acara
 * yang sama. Tidak perlu disetujui/dikirim lagi (kasus Yessi 19 Nov: QUO-TP-03
 * tetap di antrean padahal INV-TP-34 sudah terkirim). Hasil: nomor invoice
 * pengganti, "invoice" kalau tak ketemu tapi status accepted, atau null.
 */
export function supersededBy(
	q: Pick<DocumentRow, "id" | "doc_type" | "status" | "client" | "event_info">,
	invoices: ReadonlyArray<
		Pick<
			DocumentRow,
			"doc_number" | "source_document_id" | "client" | "event_info" | "status"
		>
	>,
): string | null {
	if (q.doc_type !== "quotation") return null;
	const t = tail9(q.client?.phone);
	const date = q.event_info?.date;
	const inv = invoices.find(
		(i) =>
			i.status !== "void" &&
			(i.source_document_id === q.id ||
				(t.length === 9 &&
					Boolean(date) &&
					tail9(i.client?.phone) === t &&
					i.event_info?.date === date)),
	);
	return inv?.doc_number ?? (q.status === "accepted" ? "invoice" : null);
}

/**
 * Nama file PDF — pola owner di Canva ("Invoice_TetraPhotobooth_Lampu
 * Imaji_28072026"), dirapikan (owner 18 Nov 2026: tanpa nomor dokumen):
 * Jenis_Tetra Photobooth_Acara atau klien_18 November 2026.pdf
 * (bulan ditulis lengkap — owner 19 Nov 2026).
 * Nama brand ikut supaya di WA klien langsung tahu dari siapa; tanggal terbit
 * pakai nama bulan (tidak tertukar hari/bulan). Satu sumber untuk unduhan,
 * lampiran WA, dan link bertanda tangan.
 */
export function docFilename(
	docType: DocType,
	p: {
		title?: string | null;
		clientName?: string | null;
		/** Tanggal terbit YYYY-MM-DD. */
		issuedAt?: string | null;
		/** Nama merek di nama file (DR-067). Kosong = Tetra Photobooth. */
		company?: string | null;
	},
): string {
	// Buang karakter terlarang di nama file Mac/Windows/WA (dan "_" pemisah);
	// huruf non-Latin & tanda baca biasa (&, ., ') tetap.
	const clean = (s?: string | null) =>
		(s ?? "")
			.replace(/[\\/:*?"<>|_]+/g, " ")
			.replace(/\s+/g, " ")
			.trim();
	const subject = clean(p.title) || clean(p.clientName);
	const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(p.issuedAt ?? "");
	const date = m
		? `${Number(m[3])} ${ID_MONTH_NAMES[Number(m[2]) - 1]} ${m[1]}`
		: null;
	return `${[DOC_TYPE_LABEL[docType], p.company || COMPANY.name, subject, date].filter(Boolean).join("_")}.pdf`;
}

/**
 * Rincian item yang belum pasti ditulis "Menyusul: …" (generator quotation
 * atau diketik di editor). PDF memisahkannya ke bagian "Belum ditentukan"
 * supaya klien tidak mencampur yang sudah pasti dengan yang belum.
 */
export const PENDING_PREFIX = "Menyusul:";

export function splitIncludes(includes: readonly string[]): {
	fixed: string[];
	pending: string[];
} {
	const fixed: string[] = [];
	const pending: string[] = [];
	for (const raw of includes) {
		const s = raw.trim();
		if (!s) continue;
		if (s.toLowerCase().startsWith(PENDING_PREFIX.toLowerCase()))
			pending.push(s.slice(PENDING_PREFIX.length).trim());
		else fixed.push(s);
	}
	return { fixed, pending };
}
