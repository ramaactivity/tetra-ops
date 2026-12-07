/**
 * Konten & copy booking v4 (docs/design/booking-v4). Satu file supaya copy
 * persis desain mudah dicek. Harga/durasi/format TIDAK di sini — dari katalog
 * DB (loadCatalog). Yang di sini hanya teks tampilan per kategori/add-on.
 */
import type { LucideIcon } from "lucide-react";
import {
	Ban,
	BookHeart,
	BookImage,
	BookOpen,
	Briefcase,
	Cake,
	Camera,
	Clock,
	Coffee,
	Crown,
	Footprints,
	Gem,
	GraduationCap,
	Heart,
	House,
	Image,
	Images,
	Infinity as InfinityIcon,
	KeyRound,
	Landmark,
	Layers,
	Magnet,
	Newspaper,
	Palette,
	PartyPopper,
	Printer,
	QrCode,
	Rotate3d,
	Share2,
	Smartphone,
	Sparkles,
	Ticket,
	Timer,
	Tv,
	Users,
	UsersRound,
	Video,
} from "lucide-react";

export type EventKind = {
	id: string;
	/** event_types.code yang disimpan. */
	code: string;
	label: string;
	icon: LucideIcon;
	tint: string;
	ph: string;
	kicker: string;
	/** Paket rekomendasi (kategori DB) + label badge. */
	rec: [string, string];
	ideas: string[];
};

export const EVENTS: EventKind[] = [
	{
		id: "wed",
		code: "wedding",
		label: "Wedding",
		icon: Heart,
		tint: "#F7E7DD",
		ph: "Kamu & Dia",
		kicker: "THE WEDDING OF",
		rec: ["photostage_combo", "Cocok untuk wedding"],
		ideas: ["Kamu & Dia", "The Wedding of K & D"],
	},
	{
		id: "eng",
		code: "engagement",
		label: "Engagement",
		icon: Gem,
		tint: "#F7E7DD",
		ph: "Kamu & Dia",
		kicker: "ENGAGEMENT OF",
		rec: ["photobooth_classic", "Cocok untuk engagement"],
		ideas: ["Kamu & Dia", "Akhirnya Dilamar!"],
	},
	{
		id: "bday",
		code: "birthday",
		label: "Ulang tahun / Sweet 17",
		icon: Cake,
		tint: "#EEF0EB",
		ph: "Sweet 17 Si Paling Ultah",
		kicker: "",
		rec: ["magazine_combo", "Cocok untuk ulang tahun"],
		ideas: ["Sweet 17 Si Paling Ultah", "Happy Birthday Bestie"],
	},
	{
		id: "corp",
		code: "corporate",
		label: "Corporate",
		icon: Briefcase,
		tint: "#D9E8DF",
		ph: "Gathering PT ABC",
		kicker: "",
		rec: ["videobooth_360", "Cocok untuk acara kantor"],
		ideas: ["Gathering PT ABC", "Annual Meeting 2026"],
	},
	{
		id: "gath",
		code: "gathering",
		label: "Gathering / Family day",
		icon: PartyPopper,
		tint: "#F7E7DD",
		ph: "Family Day PT ABC",
		kicker: "",
		rec: ["videobooth_360", "Cocok untuk gathering"],
		ideas: ["Family Day PT ABC", "Gathering 2026"],
	},
	{
		id: "grad",
		code: "wisuda",
		label: "Wisuda / Kampus",
		icon: GraduationCap,
		tint: "#F7E7DD",
		ph: "Wisuda Angkatan 2026",
		kicker: "",
		rec: ["photobooth_classic", "Cocok untuk wisuda"],
		ideas: ["Wisuda Angkatan 2026", "Akhirnya Wisuda!"],
	},
	{
		id: "gov",
		code: "instansi",
		label: "Instansi / Pemerintah",
		icon: Landmark,
		tint: "#EEF0EB",
		ph: "HUT Dinas Kota Bogor",
		kicker: "",
		rec: ["photobooth_classic", "Cocok untuk acara instansi"],
		ideas: ["HUT Dinas Kota Bogor", "Rapat Kerja 2026"],
	},
	{
		id: "reuni",
		code: "reuni",
		label: "Reuni",
		icon: UsersRound,
		tint: "#D9E8DF",
		ph: "Reuni SMA 3 Angkatan 2010",
		kicker: "",
		rec: ["photobooth_classic", "Cocok untuk reuni"],
		ideas: ["Reuni SMA 3 Angkatan 2010", "Reuni Akbar 2026"],
	},
	{
		id: "other",
		code: "event",
		label: "Lainnya",
		icon: Sparkles,
		tint: "#F7E7DD",
		ph: "Nama acaramu",
		kicker: "",
		rec: ["photobooth_classic", "Paling laris"],
		ideas: ["Nama acaramu", "Momen Seru Kita"],
	},
];

export type PkgContent = {
	name: string;
	icon: LucideIcon;
	tint: string;
	/** Format bawaan preview sebelum klien memilih. */
	fmt: Fmt;
	desc: string;
	/** Satu baris di menu paket HP (pola GoFood), faktanya dari desc. */
	hook: string;
	fit: string;
	points: string[];
	/** Ilustrasi kartu HP: ikon utama + dua ikon pengiring (v5.2, tanpa foto). */
	art: [LucideIcon, LucideIcon, LucideIcon];
	/** "Yang kamu dapat": ikon + label 1–2 kata, faktanya dari points/desc. */
	feats: Array<[LucideIcon, string]>;
};

export const PKG: Record<string, PkgContent> = {
	mingle: {
		name: "Mingle Photobooth",
		icon: Footprints,
		tint: "#D9E8DF",
		fmt: "strip",
		desc: "Photobooth yang datang ke tamu. Crew keliling membawa kamera portable ke tiap meja, fotonya langsung dicetak di meja cetak. Tamu tidak perlu antre.",
		hook: "Crew datang ke meja tamu, foto dicetak",
		fit: "wedding, gathering, dan acara yang tamunya banyak bergerak",
		points: [
			"Foto & cetak unlimited, 2 crew",
			"Cukup 1 meja untuk meja cetak, tanpa backdrop",
			"Soft file lewat scan QR",
		],
		art: [Footprints, Camera, Printer],
		feats: [
			[Footprints, "Crew keliling"],
			[Printer, "Cetak di meja"],
			[QrCode, "Soft file QR"],
		],
	},
	mingle_file: {
		name: "Mingle File Only",
		icon: QrCode,
		tint: "#EEF0EB",
		fmt: "strip",
		desc: "Crew keliling memotret tamu di setiap sudut acara. Tanpa cetak; tamu mengambil soft file lewat scan QR.",
		hook: "Crew keliling, foto diambil lewat QR",
		fit: "acara kecil atau budget hemat",
		points: [
			"Foto unlimited, 1 crew",
			"Tidak butuh area khusus",
			"Soft file lewat scan QR",
		],
		art: [QrCode, Footprints, Smartphone],
		feats: [
			[Footprints, "Crew keliling"],
			[QrCode, "Soft file QR"],
			[Ban, "Tanpa cetak"],
		],
	},
	guest_cam: {
		name: "Snapbook (tanpa booth)",
		icon: Smartphone,
		tint: "#F7E7DD",
		fmt: "4r",
		desc: "Buku tamu versi kekinian, tanpa booth. Tamu scan QR lalu memotret dari HP sendiri tanpa install aplikasi; foto, voice note, dan photo frame masuk satu album.",
		hook: "Tamu foto pakai HP sendiri",
		fit: "acara yang ingin foto dari sudut pandang tamu, tanpa booth di lokasi",
		points: [
			"Kartu QR dicetak Tetra + 3 papan meja",
			"Album bersama, disimpan 6 bulan",
			"Bisa tambah cetak di lokasi (Print Station)",
		],
		art: [Smartphone, QrCode, Images],
		feats: [
			[Smartphone, "Pakai HP tamu"],
			[Images, "Album bersama"],
			[Printer, "Cetak opsional"],
		],
	},
	photobooth_classic: {
		name: "Photobooth Cetak",
		icon: Printer,
		tint: "#F7E7DD",
		fmt: "4r",
		desc: "Tamu berfoto di booth, hasilnya langsung tercetak dan bisa dibawa pulang. Cetak tanpa batas selama acara.",
		hook: "Foto di booth, langsung tercetak",
		fit: "semua jenis acara, terutama yang tamunya banyak",
		points: [
			"Cetak unlimited selama acara",
			"Frame custom sesuai tema",
			"QR soft file untuk tamu",
		],
		art: [Printer, Camera, InfinityIcon],
		feats: [
			[InfinityIcon, "Cetak unlimited"],
			[Palette, "Frame custom"],
			[QrCode, "Soft file QR"],
		],
	},
	photostage_combo: {
		name: "Photo Stage + Photobooth",
		icon: Layers,
		tint: "#F7E7DD",
		fmt: "strip",
		desc: "Dua layanan dalam satu paket: Photo Stage untuk foto di pelaminan, plus Photobooth Cetak untuk tamu.",
		hook: "Foto pelaminan + photobooth cetak",
		fit: "wedding yang mau foto pelaminan dan photobooth sekaligus",
		points: [
			"Photo Stage untuk foto di pelaminan",
			"Photobooth Cetak, cetak unlimited",
			"Frame custom dan QR soft file",
		],
		art: [Crown, Camera, Printer],
		feats: [
			[Crown, "Foto pelaminan"],
			[Printer, "Cetak unlimited"],
			[Palette, "Frame custom"],
		],
	},
	videobooth_360: {
		name: "Video 360°",
		icon: Rotate3d,
		tint: "#EEF0EB",
		fmt: "polaroid",
		desc: "Tamu berdiri di atas platform, kamera berputar mengelilingi mereka. Hasilnya video pendek yang siap dibagikan ke media sosial.",
		hook: "Video berputar, siap dibagikan",
		fit: "acara kantor, launching, dan pesta yang ingin konten video",
		points: ["Video berputar 360° untuk tamu"],
		art: [Rotate3d, Video, Share2],
		feats: [
			[Rotate3d, "Kamera berputar"],
			[Video, "Video pendek"],
			[Share2, "Siap dibagikan"],
		],
	},
	magazine_combo: {
		name: "Magazine Box + Photobooth",
		icon: BookOpen,
		tint: "#D9E8DF",
		fmt: "4r",
		desc: "Magazine Box ditambah Photobooth Cetak. Tamu bisa berfoto dengan properti sampul majalah, lalu mencetak hasil photobooth.",
		hook: "Spot sampul majalah + photobooth cetak",
		fit: "ulang tahun dan sweet 17 yang ingin dua jenis spot foto",
		points: [
			"Magazine Box",
			"Photobooth Cetak, cetak unlimited",
			"Frame custom dan QR soft file",
		],
		art: [BookOpen, Sparkles, Printer],
		feats: [
			[BookOpen, "Magazine Box"],
			[Printer, "Cetak unlimited"],
			[Palette, "Frame custom"],
		],
	},
	magazine_box_only: {
		name: "Magazine Box",
		icon: Newspaper,
		tint: "#EEF0EB",
		fmt: "polaroid",
		desc: "Properti berbentuk sampul majalah ukuran besar. Tamu berfoto seolah menjadi cover majalah.",
		hook: "Foto ala sampul majalah",
		fit: "pesta yang ingin spot foto tematik sepanjang acara",
		points: ["Magazine Box selama 8 jam"],
		art: [Newspaper, Sparkles, Camera],
		feats: [
			[Newspaper, "Sampul majalah"],
			[Clock, "Selama 8 jam"],
		],
	},
	photostage_only: {
		name: "Photo Stage (foto pelaminan)",
		icon: Camera,
		tint: "#F7E7DD",
		fmt: "4r",
		desc: "Sesi foto di pelaminan bersama keluarga dan tamu, tanpa booth cetak.",
		hook: "Foto di pelaminan saja",
		fit: "wedding yang sudah punya photobooth atau hanya butuh foto pelaminan",
		points: ["Foto keluarga dan tamu di pelaminan"],
		art: [Crown, Camera, Users],
		feats: [
			[Crown, "Foto pelaminan"],
			[Users, "Keluarga & tamu"],
			[Ban, "Tanpa cetak"],
		],
	},
};

/** Bagian layar paket (v5.2). "photostage" = satu kartu untuk photostage_combo + photostage_only. */
export const PKG_GROUPS: Array<[string, string[]]> = [
	[
		"Terlaris",
		["photobooth_classic", "mingle", "videobooth_360", "photostage"],
	],
	["Spot tematik", ["magazine_combo", "magazine_box_only"]],
	["Tanpa booth", ["guest_cam", "mingle_file"]],
];
export const PKG_CARD: Record<string, { name: string; hook: string }> = {
	photostage: {
		name: "Photo Stage",
		hook: "Foto di pelaminan, bisa plus photobooth",
	},
};
export const PKG_VARIANTS: Record<string, Array<[string, string]>> = {
	photostage: [
		["photostage_combo", "Plus photobooth cetak"],
		["photostage_only", "Foto pelaminan saja"],
	],
};

export type AddonContent = {
	name: string;
	unit: string;
	icon: LucideIcon;
	tint: string;
	benefit: string;
	desc: string;
	/** Kelipatan per ketukan +/− (default 1). */
	step?: number;
};

/** Kunci = addons.name di DB. Add-on tanpa entri tetap tampil dengan teks dasar. */
export const ADDON: Record<string, AddonContent> = {
	"Tambahan Durasi 1 Jam": {
		name: "Tambah durasi",
		unit: "jam",
		icon: Timer,
		tint: "#F7E7DD",
		benefit: "Booth tetap jalan kalau acara molor.",
		desc: "Menambah jam di luar durasi paket. Dihitung per jam, bisa lebih dari satu.",
	},
	"Tambahan Durasi 1 Jam (3+ crew)": {
		name: "Tambah durasi",
		unit: "jam",
		icon: Timer,
		tint: "#F7E7DD",
		benefit: "Tim tetap bertugas kalau acara molor.",
		desc: "Menambah jam di luar durasi paket untuk paket combo (tim 3 orang atau lebih). Dihitung per jam, bisa lebih dari satu.",
	},
	"Tambahan Durasi 1 Jam (Mingle)": {
		name: "Tambah durasi",
		unit: "jam",
		icon: Timer,
		tint: "#F7E7DD",
		benefit: "Crew tetap keliling kalau acara molor.",
		desc: "Menambah jam di luar durasi paket Mingle. Dihitung per jam, bisa lebih dari satu.",
	},
	"Layout Polaroid (Mingle)": {
		name: "Layout Polaroid",
		unit: "acara",
		icon: Image,
		tint: "#F7E7DD",
		benefit: "Hasil cetak Mingle berbingkai polaroid.",
		desc: "Cetakan Mingle memakai layout polaroid. Otomatis ikut saat memilih ukuran Polaroid.",
	},
	Photomagnet: {
		name: "Photomagnet",
		unit: "50 cetak",
		icon: Magnet,
		tint: "#EEF0EB",
		benefit: "Cetakan jadi magnet untuk dibawa pulang.",
		desc: "Cetakan diberi lapisan magnet di belakang, jadi bisa ditempel di kulkas. Satu paket untuk 50 cetakan.",
	},
	"Photomagnet 100 cetak": {
		name: "Photomagnet 100",
		unit: "100 cetak",
		icon: Magnet,
		tint: "#EEF0EB",
		benefit: "Lebih hemat untuk tamu yang banyak.",
		desc: "Cetakan diberi lapisan magnet di belakang, jadi bisa ditempel di kulkas. Satu paket untuk 100 cetakan, lebih hemat dari dua paket 50.",
	},
	"Backdrop Custom": {
		name: "Backdrop custom",
		unit: "m²",
		icon: Image,
		tint: "#F7E7DD",
		benefit: "Dinding foto dengan desain acaramu.",
		desc: "Rangka multiplex dengan cetakan flexy sesuai tema acara, lampu sorot, serta pemasangan dan pembongkaran. Ukuran umum: 2×2 m (4 m²), 3×2 m (6 m²), 3×3 m (9 m²), 4×3 m (12 m²), 6×3 m (18 m²). Isi luasnya dalam m², minimal 4 m². Desain final paling lambat 7 hari sebelum acara.",
	},
	"Flooring Melaminto": {
		name: "Flooring melaminto",
		unit: "m²",
		icon: Layers,
		tint: "#EEF0EB",
		benefit: "Lantai hitam mengilap di depan backdrop.",
		desc: "Lantai melaminto hitam mengilap di depan backdrop, termasuk pemasangan dan pembongkaran. Luasnya = lebar backdrop × kedalaman, biasanya 2 m (backdrop 3 m → 6 m²).",
	},
	"Flooring Karpet": {
		name: "Flooring karpet",
		unit: "m²",
		icon: Layers,
		tint: "#EEF0EB",
		benefit: "Karpet hitam di depan backdrop.",
		desc: "Karpet hitam di depan backdrop, termasuk pemasangan dan pembongkaran. Luasnya = lebar backdrop × kedalaman, biasanya 2 m (backdrop 3 m → 6 m²).",
	},
	"Custom Sleeve": {
		name: "Custom sleeve",
		unit: "1.000 lembar",
		icon: Image,
		tint: "#F7E7DD",
		benefit: "Sampul cetakan dengan desain acaramu.",
		desc: "Sampul kertas untuk setiap cetakan, dicetak dengan desain acaramu. Isi 1.000 lembar.",
	},
	"Guest Books Photo": {
		name: "Guest book foto",
		unit: "25 lembar",
		icon: BookHeart,
		tint: "#D9E8DF",
		benefit: "Tamu menempel foto dan menulis ucapan.",
		desc: "Buku tamu tempat tamu menempel cetakan foto dan menulis ucapan. Isi 25 lembar.",
	},
	"Album Photostripe": {
		name: "Album photostrip",
		unit: "20 halaman",
		icon: BookImage,
		tint: "#F7E7DD",
		benefit: "Simpan strip tamu dalam satu album.",
		desc: "Album khusus untuk menyimpan strip foto. Isi 20 halaman.",
	},
	"Break Time": {
		name: "Break time",
		unit: "jam",
		icon: Coffee,
		tint: "#EEF0EB",
		benefit: "Jeda booth saat sesi makan atau ibadah.",
		desc: "Booth berhenti sementara, misalnya saat makan atau ibadah, lalu lanjut lagi. Dihitung per jam.",
	},
	"Voucher Photobooth": {
		name: "Voucher photobooth",
		unit: "100 pcs",
		icon: Ticket,
		tint: "#F7E7DD",
		benefit: "Voucher fisik untuk dibagikan ke tamu.",
		desc: "Voucher fisik yang bisa dibagikan ke tamu. Isi 100 pcs.",
	},
	"Keychain Photobooth": {
		name: "Keychain photobooth",
		unit: "pcs",
		step: 10,
		icon: KeyRound,
		tint: "#D9E8DF",
		benefit: "Tamu membuat gantungan kunci dari fotonya.",
		desc: "Foto tamu dicetak lalu dipasang jadi gantungan kunci di lokasi. Dihitung per pcs.",
	},
};

/** Urutan tampil add-on (sama dengan prototipe); sisanya di belakang. */
export const ADDON_ORDER = [
	"Tambahan Durasi 1 Jam",
	"Tambahan Durasi 1 Jam (3+ crew)",
	"Tambahan Durasi 1 Jam (Mingle)",
	"Layout Polaroid (Mingle)",
	"Photomagnet",
	"Photomagnet 100 cetak",
	"Custom Sleeve",
	"Guest Books Photo",
	"Album Photostripe",
	"Break Time",
	"Voucher Photobooth",
	// Flooring tepat di bawah backdrop custom (hanya muncul setelah backdrop dipilih).
	"Backdrop Custom",
	"Flooring Melaminto",
	"Flooring Karpet",
];

const PRINT_LABEL: Record<string, string> = {
	"2R": "strip 2R",
	polaroid: "polaroid",
	"4R": "4R",
};
const guests = (n: number | null | undefined) =>
	n ? `${n} tamu` : "tamu tak terbatas";

/** Teks add-on per grup (tier Guest Cam, cetak, Print Station, TV). null = pakai ADDON[name]. */
export function addonGroupContent(a: {
	addon_group?: string | null;
	max_guests?: number | null;
	print_size?: string | null;
	name: string;
}): AddonContent | null {
	switch (a.addon_group) {
		case "guest_cam":
			return {
				name: `Snapbook · ${guests(a.max_guests)}`,
				unit: "acara",
				icon: Smartphone,
				tint: "#F7E7DD",
				benefit:
					"Buku tamu versi kekinian: foto, voice note & frame dari HP tamu.",
				desc: `Snapbook (Guest Cam) untuk ${a.max_guests ? `sampai ${a.max_guests}` : "berapa pun"} tamu. Tamu scan QR lalu memotret dari HP tanpa install aplikasi, bisa kirim ucapan suara dan pakai photo frame. Foto tamu menyatu dengan foto booth di satu album, disimpan 6 bulan. Kartu QR ukuran kartu nama dicetak Tetra + 3 papan meja. Tamu dihitung per HP yang mengirim foto.`,
			};
		case "guest_print":
		case "guest_print_100":
			return {
				name: `Cetak foto tamu · ${PRINT_LABEL[a.print_size ?? ""] ?? a.print_size}`,
				unit: a.addon_group === "guest_print_100" ? "100 tamu" : "acara",
				icon: Printer,
				tint: "#EEF0EB",
				benefit: "Foto dari HP tamu dicetak di lokasi.",
				desc: `Setiap tamu dapat 1 cetakan ${PRINT_LABEL[a.print_size ?? ""] ?? ""} dari foto Snapbook-nya${a.addon_group === "guest_print_100" ? ", dihitung per 100 tamu" : `, untuk ${guests(a.max_guests)}`}. Bersama photobooth, cetakan masuk antrean printer booth; tanpa booth, dicetak lewat Print Station.`,
			};
		case "print_station":
			return {
				name: a.name.endsWith("· Bogor")
					? "Print Station · Bogor"
					: "Print Station · luar Bogor",
				unit: "acara",
				icon: Printer,
				tint: "#F7E7DD",
				benefit: "Wajib untuk cetak foto tamu tanpa booth.",
				desc: "1 crew + laptop + printer di lokasi untuk mencetak foto tamu, maksimal 4 jam. Dipilih otomatis sesuai kota acara.",
			};
		case "print_station_extend":
			return {
				name: "Print Station · tambah jam",
				unit: "jam",
				icon: Timer,
				tint: "#F7E7DD",
				benefit: "Print Station tetap jalan lewat 4 jam.",
				desc: "Menambah jam Print Station di luar 4 jam. Dihitung per jam.",
			};
		case "tv":
			return {
				name: 'TV Live Gallery 55"',
				unit: "acara",
				icon: Tv,
				tint: "#D9E8DF",
				benefit: "Foto booth & tamu tampil langsung di TV.",
				desc: "TV 55 inci dengan stand di venue. Menampilkan foto booth, rombongan Photo Stage, foto Snapbook, dan QR galeri secara langsung selama acara.",
			};
		default:
			return null;
	}
}

/** Teks tambahan Snapbook (Guest Cam) per nama add-on di DB (upsell). */
export const GUEST_EXTRA: Record<string, AddonContent> = {
	"Snapbook: simpan 1 tahun": {
		name: "Snapbook · simpan 1 tahun",
		unit: "acara",
		icon: Smartphone,
		tint: "#F7E7DD",
		benefit: "Album Snapbook disimpan 1 tahun, bukan 6 bulan.",
		desc: "Album foto tamu tetap bisa dibuka dan diunduh selama 1 tahun setelah acara.",
	},
	"Snapbook: kartu QR tambahan": {
		name: "Kartu QR tambahan",
		unit: "box",
		icon: Ticket,
		tint: "#F7E7DD",
		benefit: "Kartu QR ekstra untuk meja tamu.",
		desc: "Satu box kartu QR Snapbook ukuran kartu nama, isi 100.",
	},
};

export type Fmt = "strip" | "4r" | "polaroid";
export const FMTS: Array<[Fmt, string]> = [
	["strip", "Strip 2R"],
	["4r", "4R"],
	["polaroid", "Polaroid"],
];
export const FMT_DB: Record<Fmt, string> = {
	strip: "2R",
	"4r": "4R",
	polaroid: "polaroid",
};
/** [ukuran, fakta singkat] — satu baris di bawah pil ukuran (Miller: angka + 1 fakta). */
export const FMTD: Record<Fmt, [string, string]> = {
	strip: ["5 × 15 cm", "3 pose, pas disimpan di dompet"],
	"4r": ["10 × 15 cm", "1–2 foto, ruang desain paling luas"],
	polaroid: ["7,6 × 10,2 cm", "1 foto berbingkai putih, gaya kamera instan"],
};

/**
 * Ukuran fisik [lebar, tinggi] dalam cm, dari kanvas resmi 300 dpi: 2R 600×1800,
 * 4R 1200×1800, polaroid 900×1200. Dipakai panggung ukuran (alas bergaris cm).
 */
export const FMT_CM: Record<Fmt, [number, number]> = {
	strip: [5, 15],
	"4r": [10, 15],
	polaroid: [7.6, 10.2],
};

export const THEMES: Array<[string, string]> = [
	["klasik", "Klasik"],
	["garden", "Garden"],
	["butter", "Butter"],
	["lavender", "Lavender"],
	["sky", "Sky"],
	["peach", "Peach"],
];

export type Backdrop = "tetra" | "client" | "later";
export const BACKDROPS: Array<{
	k: Backdrop;
	label: string;
	sub: string;
	icon: LucideIcon;
	tint: string;
}> = [
	{
		k: "tetra",
		label: "Backdrop kain Tetra",
		sub: "Sudah termasuk. Pilih 1 dari 6 warna, tim kami yang pasang.",
		icon: Sparkles,
		tint: "#F7E7DD",
	},
	{
		k: "client",
		label: "Dari klien / dekorasi venue",
		sub: "Kamu atau dekorator yang menyiapkan.",
		icon: House,
		tint: "#F7E7DD",
	},
	{
		k: "later",
		label: "Belum tahu",
		sub: "Bisa diputuskan nanti bersama tim.",
		icon: Clock,
		tint: "#EEF0EB",
	},
];

/**
 * Warna kain Basic: [kode, nama di DB, hex perkiraan layar, nama tampil].
 * Nama di DB = backdrops.name "Basic <nama>" (dikirim apa adanya); klien melihat nama tampil.
 */
export const BD_COLORS: Array<[string, string, string, string]> = [
	["red", "Red", "#B3262E", "Merah"],
	["white", "White", "#FFFFFF", "Putih"],
	["gold", "Gold", "#C9A24A", "Emas"],
	["silver", "Silver", "#BFC2C6", "Perak"],
	["emerald", "Emerald Green", "#1E7A57", "Hijau zamrud"],
	["blue", "Blue", "#1F4E9E", "Biru"],
];

export const TIMES = [
	"09:00",
	"11:00",
	"13:00",
	"15:00",
	"17:00",
	"18:00",
	"19:00",
];
export const CITIES = ["Bogor", "Jakarta", "Depok", "Tangerang", "Bekasi"];
export const GUESTS = ["< 100", "100–300", "300–500", "> 500"];

export const PHASES = ["Acaramu", "Paket", "Tambahan", "Data kamu"];
export const PCOL = ["#F7E7DD", "#F7E7DD", "#EEF0EB", "#D9E8DF"];

export const MONTHS = [
	"Januari",
	"Februari",
	"Maret",
	"April",
	"Mei",
	"Juni",
	"Juli",
	"Agustus",
	"September",
	"Oktober",
	"November",
	"Desember",
];
export const MON3 = [
	"Jan",
	"Feb",
	"Mar",
	"Apr",
	"Mei",
	"Jun",
	"Jul",
	"Agu",
	"Sep",
	"Okt",
	"Nov",
	"Des",
];
export const DAYS = [
	"Minggu",
	"Senin",
	"Selasa",
	"Rabu",
	"Kamis",
	"Jumat",
	"Sabtu",
];
export const DAY3 = ["Min", "Sen", "Sel", "Rab", "Kam", "Jum", "Sab"];

export const REFUND_URL = "https://tetraphoto.com/kebijakan-refund";
export const PRIVACY_URL = "https://tetraphoto.com/privasi";
export const TERMS_URL = "https://tetraphoto.com/syarat-ketentuan";

/**
 * Ringkasan syarat booking — satu sumber untuk /booking/syarat dan lembar S&K
 * di layar Cek & kirim. Sumber resmi tetap halaman legal tetraphoto.com
 * (keputusan owner 7 Okt 2026); ubah di website → sesuaikan di sini dan naikkan
 * system_config booking.terms_version.
 */
export const SYARAT: Array<[string, string[]]> = [
	[
		"Booking & pembayaran",
		[
			"Booking resmi setelah DP kami terima. Sebelum itu, tanggal dan jam belum dikunci untuk kamu.",
			"DP minimal Rp500.000. Booking yang belum dibayar DP dalam 30 hari otomatis kedaluwarsa.",
			"Pelunasan paling lambat 1 hari sebelum acara.",
		],
	],
	[
		"Pembatalan & pindah tanggal",
		[
			"DP ditahan sebagai biaya pembatalan dan tidak dapat dikembalikan.",
			"Pembayaran di luar DP: dibatalkan lebih dari 14 hari sebelum acara kembali penuh, 14 sampai 3 hari kembali 50%, kurang dari 3 hari tidak kembali.",
			"Pindah tanggal tanpa biaya, diajukan paling lambat 30 hari sebelum acara dan selama tanggal pengganti tersedia.",
			"Kalau Tetra yang membatalkan, semua pembayaran termasuk DP dikembalikan.",
		],
	],
	[
		"Data pribadi",
		[
			"Kami memakai nama, nomor WhatsApp, email, dan detail acara kamu untuk mengurus booking, tagihan, dan desain frame.",
			"Data tidak dijual. Kamu boleh minta salinan, perbaikan, atau penghapusan data sesuai UU No. 27 Tahun 2022.",
		],
	],
];
export const SYARAT_LINKS: Array<[string, string]> = [
	["Syarat & Ketentuan", TERMS_URL],
	["Kebijakan Refund & Pembatalan", REFUND_URL],
	["Kebijakan Privasi", PRIVACY_URL],
];
