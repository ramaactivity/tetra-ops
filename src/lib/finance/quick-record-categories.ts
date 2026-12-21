/**
 * Quick-record ("Catat") category presets — the friendliness layer that lets
 * an owner record money in/out without ever touching debit/credit or raw COA
 * codes. Each category maps to an account that already exists in the seed
 * (supabase/migrations/20260520_chart_of_accounts_extra_seed.sql).
 *
 * URUTAN = FREKUENSI PEMAKAIAN NYATA. 8 kategori pertama tampil sebagai chip;
 * sisanya di balik "Lihat semua". Diurutkan dari audit jurnal manual
 * 2026-06-24 → 2026-08-02: Konsumsi rapat 8×, Beli alat 5×, Transport 3×,
 * Komisi sales/relasi 2× (dulu TIDAK ada kategorinya → owner terpaksa pakai
 * "Akun lain" / label "Pengeluaran"), lalu kost/sewa alat/admin bank/ads 1×.
 * Transport online, Konsumsi, dan Entertain 0× — digeser ke bawah.
 *
 * Pure constants + helpers — no "use server", safe to import from both the
 * client chips and the server action. The server action resolves a category by
 * `id` here so the COA code is never trusted from the client.
 */

import {
	BadgePercent,
	Boxes,
	Camera,
	Car,
	CarFront,
	CircleParking,
	Coffee,
	Fuel,
	Gift,
	Handshake,
	Home,
	Landmark,
	type LucideIcon,
	Martini,
	Megaphone,
	MoreHorizontal,
	PiggyBank,
	RotateCcw,
	Route,
	ShoppingBag,
	Smartphone,
	Sparkles,
	Store,
	Tag,
	Users,
	UtensilsCrossed,
	Wifi,
	Wrench,
} from "lucide-react";

export type CatatDirection = "masuk" | "keluar" | "transfer";

export type CatatCategory = {
	id: string;
	label: string;
	icon: LucideIcon;
	/** Counterpart account: the expense (5-xxx) or revenue (4-xxx) account. */
	coa: string;
	entryType: "expense" | "revenue";
	/**
	 * Reimbursement ("patungan owner"): uang MASUK yang mengembalikan sebagian
	 * beban yang sudah Tetra bayar full → mengkredit AKUN BEBAN (coa 5-xxx),
	 * bukan pendapatan. Efeknya beban bersih turun & kas Tetra kembali benar.
	 * Jurnal di-tag entry_type "adjustment" (Koreksi), bukan "revenue".
	 */
	reimbursement?: boolean;
	/**
	 * Setoran modal: uang MASUK yang menambah ekuitas (coa 3-xxx), bukan
	 * pendapatan — di-tag "adjustment" supaya tidak menggelembungkan omzet.
	 */
	capital?: boolean;
	/**
	 * Biaya rutin bulanan (kost, internet, langganan app). Yang penting bukan
	 * tanggal transaksinya melainkan BULAN YANG DIBAYAR, jadi UI wajib meminta
	 * periodenya & memperingatkan kalau bulan itu sudah pernah dibayar.
	 */
	monthly?: boolean;
	/**
	 * Peringatan yang muncul begitu kategori ini dipilih. Isinya bukan basa-basi:
	 * tiap teks di bawah lahir dari salah-input yang BENAR-BENAR terjadi dan
	 * baru ketahuan saat audit jurnal, bukan saat input.
	 */
	warning?: string;
	/**
	 * Nama layanan yang lazim dipakai untuk kategori ini. Satu akun beban
	 * (5-400) menampung banyak langganan — tanpa nama, "Platform September"
	 * tidak bisa dibedakan antara Claude dan VPS, dan peringatan dobel-bayar
	 * ikut salah tuduh. Chip-nya mengisi kolom Catatan.
	 */
	presets?: string[];
};

/**
 * Uang keluar — beban (debit the expense account, credit kas/bank).
 * 8 pertama = chip yang langsung terlihat; urutan berdasar frekuensi nyata.
 */
export const KELUAR_CATEGORIES: readonly CatatCategory[] = [
	// ── Top 8 (chip) ────────────────────────────────────────────────────────
	{
		id: "konsumsi-rapat",
		label: "Konsumsi rapat",
		icon: Coffee,
		coa: "5-280",
		entryType: "expense",
	},
	{
		id: "beli-alat",
		label: "Beli alat/barang (bukan bahan jual)",
		icon: ShoppingBag,
		coa: "5-250",
		entryType: "expense",
		warning:
			"Khusus alat & perlengkapan pakai-sendiri (kabel, tripod, obeng, properti). Kalau yang dibeli BAHAN JUAL — flashdisk, keychain, box, sleeve, media set, pouch — catat lewat menu Pembelian, bukan di sini: lewat sini barangnya tidak masuk stok dan HPP event jadi salah.",
	},
	{
		id: "transport-bbm",
		label: "Bensin / BBM",
		icon: Fuel,
		coa: "5-210",
		entryType: "expense",
		warning:
			'Bensin saja. Sewa/rental mobil → pakai kategori "Sewa mobil". Topup e-toll bukan beban — pakai tab Transfer (kas → kartu e-toll).',
	},
	{
		// Sama polanya dgn "Bayar fee crew": settlement sudah meng-akrual komisi
		// jadi utang (Cr 2-102), jadi MEMBAYAR = melunasi utang itu → Dr 2-102 /
		// Cr kas. Dulu kategori ini mendebit beban 5-301, akibatnya beban komisi
		// tercatat DUA KALI dan utangnya tak pernah lunas (kejadian nyata: komisi
		// Adit Rahman & Ramadan Saputra, diperbaiki 2026-08-06).
		// Untuk komisi yang menempel di event, jalur utamanya tetap Finance ›
		// Komisi — di sana pembayarannya ikut tercatat per event & per penerima.
		id: "komisi-sales",
		label: "Bayar komisi sales/relasi",
		icon: Handshake,
		coa: "2-102",
		entryType: "expense",
	},
	{
		id: "bayar-kost",
		label: "Bayar kost",
		icon: Home,
		coa: "5-260",
		entryType: "expense",
		monthly: true,
	},
	{
		id: "sewa-alat",
		label: "Sewa alat (printer, TV, lampu)",
		icon: Boxes,
		coa: "5-220",
		entryType: "expense",
	},
	{
		// DR-075: biaya vendor Backdrop Custom per event. Margin backdrop =
		// harga ke klien − baris-baris ini (tampil di hitungan untung event).
		id: "vendor-backdrop",
		label: "Bayar vendor backdrop custom",
		icon: Store,
		coa: "5-290",
		entryType: "expense",
		warning:
			"Catat dari kartu rekap event yang menjual Backdrop Custom supaya margin backdrop-nya terhitung. Rangka & pasang: isi yang benar-benar dibayar (sudah dipotong komisi). Cetak banner: isi harga cetak + ongkir.",
		presets: ["Rangka & pasang", "Cetak banner + ongkir"],
	},
	{
		// Fee transfer/admin yang berdiri sendiri (mis. "admin fee rangga") —
		// beda dari field "Biaya admin" yang nempel di transaksi lain.
		id: "admin-bank",
		label: "Admin / fee bank",
		icon: Landmark,
		coa: "5-600",
		entryType: "expense",
	},
	{
		id: "marketing",
		presets: [
			"Meta Ads",
			"TikTok Ads",
			"Google Ads",
			"KOL / influencer",
			"Cetak materi promosi",
			"Produksi konten",
		],
		label: "Marketing / topup ads",
		icon: Megaphone,
		coa: "5-410",
		entryType: "expense",
		warning:
			'Iklan & promosi saja. Langganan bulanan (VPS, AI, Canva, hosting) → kategori "Platform / langganan app". Biaya ikut pameran → kategori "Pameran / expo".',
	},
	{
		// Semua ongkos ikut pameran dikumpulkan di satu akun — sewa booth,
		// brosur, konsumsi, DAN fee crew yang jaga booth. Fee crew expo sengaja
		// TIDAK lewat kategori "Bayar fee crew": yang itu mendebit Hutang Crew
		// (melunasi akrual settlement), sementara crew jaga booth tidak punya
		// event, jadi tidak pernah ada hutangnya — pernah bikin Hutang Crew
		// minus Rp750.000 dan bebannya hilang dari laba-rugi.
		id: "expo",
		label: "Pameran / expo (termasuk fee crew jaga booth)",
		icon: Store,
		coa: "5-412",
		entryType: "expense",
	},
	// ── Lihat semua ─────────────────────────────────────────────────────────
	{
		id: "bayar-internet",
		presets: ["Wifi kantor", "Telkomsel admin"],
		label: "Bayar internet",
		icon: Wifi,
		coa: "5-270",
		entryType: "expense",
		monthly: true,
	},
	{
		// Dulu tercatat ke Transport BBM padahal COA-nya sendiri sudah ada.
		id: "sewa-mobil",
		label: "Sewa mobil",
		icon: CarFront,
		coa: "5-212",
		entryType: "expense",
	},
	{
		id: "toll",
		label: "Toll / e-toll",
		icon: Route,
		coa: "5-213",
		entryType: "expense",
	},
	{
		id: "parkir",
		label: "Parkir",
		icon: CircleParking,
		coa: "5-214",
		entryType: "expense",
	},
	{
		id: "konsumsi",
		label: "Konsumsi event",
		icon: UtensilsCrossed,
		coa: "5-240",
		entryType: "expense",
	},
	{
		id: "transport-online",
		label: "Transport online",
		icon: Car,
		coa: "5-211",
		entryType: "expense",
	},
	{
		id: "perawatan",
		label: "Perawatan alat",
		icon: Wrench,
		coa: "5-230",
		entryType: "expense",
	},
	{
		id: "entertain",
		label: "Entertain / jamu klien",
		icon: Martini,
		coa: "5-285",
		entryType: "expense",
	},
	{
		id: "bonus-klien",
		label: "Bonus klien",
		icon: Gift,
		coa: "5-411",
		entryType: "expense",
	},
	{
		// Cash-basis: fee crew di-akrual ke Hutang Crew (2-100) saat settlement.
		// Membayar crew = melunasi hutang itu → Dr 2-100 / Cr Kas (BUKAN beban lagi,
		// supaya tidak dobel-beban dengan settlement).
		id: "fee-crew",
		label: "Bayar fee crew (fee event dari settlement)",
		icon: Users,
		coa: "2-100",
		entryType: "expense",
		warning:
			'Hanya untuk melunasi fee crew EVENT yang sudah di-settle (melunasi Hutang Crew). Crew jaga booth expo / kerja non-event → kategori "Pameran / expo": lewat sini bebannya tidak pernah masuk laba-rugi dan Hutang Crew jadi minus.',
	},
	{
		id: "platform",
		// Diurutkan dari yang paling sering dipakai; yang di luar daftar tetap
		// bisa diketik manual di kolom Catatan.
		presets: [
			"Claude",
			"VPS Sumopod",
			"Token AI",
			"Google Gemini",
			"Google Drive",
			"ChatGPT",
			"Canva",
			"CapCut",
			// Dua langganan Hostinger terpisah supaya cek "sudah dicatat bulan
			// ini" tidak saling menuduh dobel.
			"Hostinger Domain",
			"Hostinger Email Bisnis",
		],
		label: "Platform / langganan app (VPS, AI, hosting)",
		icon: Smartphone,
		coa: "5-400",
		entryType: "expense",
		monthly: true,
	},
	{
		// Komisi utk vendor/WO (bukan sales perorangan). Sama seperti komisi
		// sales: membayar = melunasi utang komisi vendor (Dr 2-103 / Cr kas),
		// BUKAN beban baru — settlement sudah membebankan 5-300 saat event
		// ditutup. Modul Komisi di /finance/vendors tetap jalur utama utk komisi
		// per-event (tercatat per event + bisa dibayar di muka).
		id: "komisi",
		label: "Bayar komisi vendor",
		icon: BadgePercent,
		coa: "2-103",
		entryType: "expense",
	},
	{
		id: "operasional-lain",
		label: "Operasional lain",
		icon: MoreHorizontal,
		coa: "5-900",
		entryType: "expense",
	},
] as const;

/** Uang masuk — pendapatan non-event (debit kas/bank, credit revenue). */
export const MASUK_CATEGORIES: readonly CatatCategory[] = [
	{
		id: "jasa",
		label: "Pendapatan jasa",
		icon: Camera,
		coa: "4-100",
		entryType: "revenue",
	},
	{
		id: "add-on",
		label: "Add-on / lainnya",
		icon: Sparkles,
		coa: "4-140",
		entryType: "revenue",
	},
	{
		// Jual flashdisk/alat second dsb. (mis. "Tetra Visual beli flashdisk") —
		// dulu dicatat lewat "Akun lain" 4-901.
		id: "jual-bekas",
		label: "Jual alat/barang",
		icon: Tag,
		coa: "4-901",
		entryType: "revenue",
	},
	// ── Patungan owner (reimburse) ──────────────────────────────────────────
	// Tetra bayar full dulu; owner transfer balik patungannya. Uang masuk ini
	// MENGURANGI beban terkait (bukan pendapatan) → jumlah uang Tetra selalu
	// benar tanpa perlu pilih akun manual (rawan salah).
	{
		id: "patungan-kost",
		label: "Patungan kost",
		icon: Home,
		coa: "5-260",
		entryType: "expense",
		reimbursement: true,
	},
	{
		id: "patungan-konsumsi-rapat",
		label: "Patungan konsumsi rapat",
		icon: Coffee,
		coa: "5-280",
		entryType: "expense",
		reimbursement: true,
	},
	{
		id: "patungan-entertain",
		label: "Patungan entertain",
		icon: Martini,
		coa: "5-285",
		entryType: "expense",
		reimbursement: true,
	},
	{
		// Barang dibalikin / dana belanja kembali → kurangi beban belanjanya,
		// bukan pendapatan.
		id: "refund-belanja",
		label: "Refund belanja",
		icon: RotateCcw,
		coa: "5-250",
		entryType: "expense",
		reimbursement: true,
	},
	{
		// Owner nyetor dana segar ke kas Tetra → ekuitas, bukan omzet.
		id: "modal-owner",
		label: "Setoran modal owner",
		icon: PiggyBank,
		coa: "3-100",
		entryType: "revenue",
		capital: true,
	},
] as const;

export const ALL_CATEGORIES: readonly CatatCategory[] = [
	...KELUAR_CATEGORIES,
	...MASUK_CATEGORIES,
];

export function categoriesFor(
	direction: CatatDirection,
): readonly CatatCategory[] {
	if (direction === "keluar") return KELUAR_CATEGORIES;
	if (direction === "masuk") return MASUK_CATEGORIES;
	return [];
}

const CATEGORY_BY_ID = new Map(ALL_CATEGORIES.map((c) => [c.id, c]));

export function findCategory(
	id: string | null | undefined,
): CatatCategory | undefined {
	return id ? CATEGORY_BY_ID.get(id) : undefined;
}

/**
 * Reverse lookup COA → category, untuk melabeli transaksi terakhir. First-wins:
 * beberapa kategori berbagi COA (mis. 5-260 dipakai "Bayar kost" DAN "Patungan
 * kost"); yang didaftar duluan (kategori keluar/pengeluaran) menang supaya
 * transaksi keluar tak salah dilabeli sebagai reimburse.
 */
const CATEGORY_BY_COA = new Map<string, CatatCategory>();
for (const c of ALL_CATEGORIES) {
	if (!CATEGORY_BY_COA.has(c.coa)) CATEGORY_BY_COA.set(c.coa, c);
}

export function categoryByCoa(coa: string): CatatCategory | undefined {
	return CATEGORY_BY_COA.get(coa);
}

export const DIRECTION_LABEL: Record<CatatDirection, string> = {
	masuk: "Masuk",
	keluar: "Keluar",
	transfer: "Transfer",
};

/**
 * Biaya lapangan rekap → kategori Catat transaksi. Dipakai tombol "Catat ke
 * pembukuan" di rekap owner untuk biaya yang DIBAYAR OWNER: biaya itu sengaja
 * tidak masuk OpEx settlement (lihat calculate_recap_opex), jadi harus
 * dibukukan lewat Catat — tombol ini yang menutup celahnya supaya tidak
 * bergantung ingatan owner.
 */
export const REKAP_EXPENSE_CATEGORY: Record<string, string> = {
	transport_online: "transport-online",
	transport_rental: "sewa-mobil",
	bensin: "transport-bbm",
	toll: "toll",
	parking: "parkir",
	konsumsi: "konsumsi",
	misc: "operasional-lain",
};

/**
 * Item "Lain-lain" rekap → kategori beban, ditebak dari namanya dengan tebakan
 * yang sama dengan kotak "Beli apa?" (kuota → Internet, gojek → Transport
 * online, bensin → BBM, biaya admin → Admin bank). Tak dikenali → Konsumsi,
 * kelompok lama settle. Dipakai settle (crew_rekap.lainnya_items[].coa) dan
 * antrean biaya dibayar owner, supaya keduanya selalu sekelompok.
 */
export function kategoriBiayaLain(note: string): CatatCategory {
	const s = suggestCategory(note);
	const cat = s?.kind === "category" ? findCategory(s.categoryId) : undefined;
	return cat?.entryType === "expense" && cat.coa.startsWith("5-")
		? cat
		: (findCategory("konsumsi") as CatatCategory);
}

// ── "Beli apa?" — tebak kategori dari nama barang/layanan ──────────────────
// Owner sering bingung memilih pos beban (owner 18 Nov 2026). Kotak "Beli apa?"
// di form Catat mengetik nama barang → kategori terpilih otomatis. Frasa yang
// lebih panjang menang ("token listrik" ≠ "token" AI).

/** Barang yang habis ke klien → wajib lewat Pembelian (masuk stok + HPP). */
const PEMBELIAN_KEYWORDS = [
	"flashdisk",
	"flash disk",
	"keychain",
	"gantungan kunci",
	"ganci",
	"sleeve",
	"media set",
	"mediaset",
	"kertas foto",
	"ribbon",
	"pouch",
	"box flashdisk",
	"box foto",
];

/** Alat mahal: bisa jadi aset tetap kalau > Rp1,5 jt & awet ≥ 2 tahun. */
const ASET_KEYWORDS = [
	"kamera",
	"camera",
	"printer",
	"laptop",
	"lensa",
	"monitor",
	"tv",
	"ipad",
	"tablet",
	"lighting",
];

const CATEGORY_KEYWORDS: Record<string, string[]> = {
	"konsumsi-rapat": [
		"rapat",
		"meeting",
		"makan rapat",
		"snack rapat",
		"ngopi rapat",
	],
	konsumsi: ["makan crew", "konsumsi crew", "konsumsi event", "nasi box"],
	entertain: ["jamu klien", "traktir klien", "entertain"],
	"beli-alat": [
		"gunting",
		"kabel",
		"tripod",
		"obeng",
		"lakban",
		"isolasi",
		"solasi",
		"double tape",
		"baterai",
		"batre",
		"stopkontak",
		"colokan",
		"terminal listrik",
		"lampu",
		"properti",
		"atk",
		"alat tulis",
		"pulpen",
		"spidol",
		"cutter",
		"tali",
		"hanger",
		"rak",
		"meja",
		"kursi",
		"tas",
		"koper",
		"kipas",
		...ASET_KEYWORDS,
	],
	"transport-bbm": ["bensin", "bbm", "pertalite", "pertamax", "solar"],
	"transport-online": [
		"gojek",
		"grab",
		"maxim",
		"ojol",
		"ojek",
		"gocar",
		"taksi",
		"taxi",
	],
	"sewa-mobil": ["sewa mobil", "rental mobil"],
	toll: ["tol", "toll"],
	parkir: ["parkir"],
	platform: [
		"token ai",
		"token",
		"sumopod",
		"vps",
		"server",
		"claude",
		"chatgpt",
		"openai",
		"gemini",
		"google drive",
		"canva",
		"capcut",
		"hosting",
		"hostinger",
		"domain",
		"langganan",
	],
	"bayar-internet": [
		"wifi",
		"internet",
		"indihome",
		"biznet",
		"telkomsel",
		"pascabayar",
		"pulsa",
		"kuota",
		"paket data",
	],
	"bayar-kost": ["kost", "kos", "kosan", "sewa tempat"],
	"sewa-alat": [
		"sewa alat",
		"sewa printer",
		"rental printer",
		"sewa lampu",
		"sewa tv",
		"rental alat",
	],
	perawatan: [
		"servis",
		"service",
		"perbaikan",
		"benerin",
		"reparasi",
		"head cleaning",
	],
	marketing: [
		"iklan",
		"ads",
		"boost",
		"endorse",
		"kol",
		"influencer",
		"promosi",
	],
	expo: ["pameran", "expo", "bazar"],
	"admin-bank": ["admin bank", "biaya admin", "fee transfer"],
	"bonus-klien": ["bonus klien", "hadiah klien"],
	"operasional-lain": ["token listrik", "listrik", "pln", "air pdam"],
};

/** Kata kunci → chip Layanan (isi keterangan) untuk kategori berpreset. */
const PRESET_KEYWORDS: Array<[string, string]> = [
	["token ai", "Token AI"],
	["token", "Token AI"],
	["sumopod", "VPS Sumopod"],
	["vps", "VPS Sumopod"],
	["claude", "Claude"],
	["gemini", "Google Gemini"],
	["google drive", "Google Drive"],
	["chatgpt", "ChatGPT"],
	["canva", "Canva"],
	["capcut", "CapCut"],
	["domain", "Hostinger Domain"],
	["email bisnis", "Hostinger Email Bisnis"],
	["wifi", "Wifi kantor"],
	["telkomsel", "Telkomsel admin"],
	["meta ads", "Meta Ads"],
	["tiktok ads", "TikTok Ads"],
	["google ads", "Google Ads"],
];

export type BeliApaSuggestion =
	| { kind: "category"; categoryId: string; preset?: string; aset?: boolean }
	| { kind: "pembelian"; keyword: string }
	| null;

// Kata kunci pendek (≤ 4 huruf: tol, kos, tas, tv) harus satu kata utuh supaya
// "tolong"/"kosmetik"/"tasik" tidak ikut; yang lebih panjang cukup awal kata
// ("guntingnya" tetap cocok dengan "gunting").
const startsWord = (text: string, kw: string) =>
	kw.length <= 4
		? ` ${text} `.includes(` ${kw} `)
		: ` ${text}`.includes(` ${kw}`);

/** Tebak kategori Catat dari teks bebas ("gunting shopee", "token ai sumopod"). */
export function suggestCategory(raw: string): BeliApaSuggestion {
	const text = raw
		.toLowerCase()
		.replace(/[^a-z0-9]+/g, " ")
		.trim();
	if (text.length < 2) return null;
	const pembelian = PEMBELIAN_KEYWORDS.find((kw) => startsWord(text, kw));
	if (pembelian) return { kind: "pembelian", keyword: pembelian };
	let best: { id: string; kw: string } | null = null;
	for (const [id, kws] of Object.entries(CATEGORY_KEYWORDS))
		for (const kw of kws)
			if (startsWord(text, kw) && (!best || kw.length > best.kw.length))
				best = { id, kw };
	if (!best) return null;
	const cat = findCategory(best.id);
	const preset = cat?.presets
		? PRESET_KEYWORDS.find(
				([kw, name]) => startsWord(text, kw) && cat.presets?.includes(name),
			)?.[1]
		: undefined;
	return {
		kind: "category",
		categoryId: best.id,
		...(preset ? { preset } : {}),
		...(best.id === "beli-alat" &&
		ASET_KEYWORDS.some((kw) => startsWord(text, kw))
			? { aset: true }
			: {}),
	};
}
