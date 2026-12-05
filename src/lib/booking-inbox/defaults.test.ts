/** inboxToBookingDefaults: jam, paket, frame, backdrop, PIC, tanggal perkiraan. */
import assert from "node:assert/strict";
import { test } from "node:test";
import type { PackageOption } from "@/components/booking/booking-form";
import {
	guessCategory,
	inboxToBookingDefaults,
	parsePic,
	parseUnitCount,
} from "./defaults";

const pkg = (
	id: string,
	category: string,
	frame: string,
	h: number,
): PackageOption => ({
	id,
	name: id,
	category,
	frame_size: frame,
	duration_hours: h,
	base_price: h * 1_000_000,
});
const packages = [
	pkg("4r-3", "photobooth_classic", "4R", 3),
	pkg("2r-3", "photobooth_classic", "2R", 3),
	pkg("vb-3", "videobooth_360", "none", 3),
	pkg("mg-4r-3", "mingle", "4R", 3),
	pkg("mgf-3", "mingle_file", "none", 3),
];
const backdrops = [
	{ id: "gold", code: "BG-BASIC-GOLD" },
	{ id: "white", code: "BG-BASIC-WHITE" },
	{ id: "client", code: "CLIENT-PROVIDED" },
];
const item = (data: Record<string, string | null>) => ({
	client_name: "Nadia",
	client_wa: "6281234567890",
	data,
});

test("contoh kontrak bot terpetakan lengkap", () => {
	const d = inboxToBookingDefaults(
		item({
			nama_acara: "Rizky & Nadia",
			tanggal: "Sabtu, 5 Desember 2026",
			tanggal_iso: "2026-12-05",
			jam: "11.00 - 14.00",
			lokasi: "Sentul",
			paket: "3 jam",
			pic: "Dimas 0813-1111-2222",
			instagram: "@rizkynadia.wedding",
			ukuran_frame: "4R",
			backdrop: "Gold",
		}),
		packages,
		backdrops,
	);
	assert.equal(d.channel, "direct");
	assert.equal(d.event_category, "wedding");
	assert.equal(d.client_org, "Rizky & Nadia");
	assert.equal(d.booker_name, "Nadia");
	assert.equal(d.client_wa, "081234567890");
	assert.equal(d.event_date, "2026-12-05");
	assert.equal(d.event_date_is_estimate, "");
	assert.equal(d.start_time, "11:00");
	assert.equal(d.end_time, "14:00");
	assert.equal(d.package_id, "4r-3");
	assert.equal(d.base_price, 3_000_000);
	assert.equal(d.frame_size, "4R");
	assert.equal(d.backdrop_id, "gold");
	assert.equal(d.pic_name, "Dimas");
	assert.equal(d.pic_wa, "081311112222");
	// Instagram punya kolom sendiri (Rama 5 Des), tidak lagi ke catatan crew.
	assert.equal(d.client_instagram, "@rizkynadia.wedding");
	assert.doesNotMatch(String(d.crew_notes), /Instagram/);
});

test("instagram dua akun pengantin; teks bukan akun tetap dicatat", () => {
	const febi = inboxToBookingDefaults(
		item({ instagram: "febbylstr2 & kikiriuh_" }),
		packages,
		backdrops,
	);
	assert.equal(febi.client_instagram, "@febbylstr2, @kikiriuh_");
	const aneh = inboxToBookingDefaults(
		item({ instagram: "nanti dikirim" }),
		packages,
		backdrops,
	);
	assert.equal(aneh.client_instagram, "");
	assert.match(String(aneh.crew_notes), /- Instagram: nanti dikirim/);
});

test("isian frame & visual dari bot ikut ke catatan crew", () => {
	const d = inboxToBookingDefaults(
		{
			client_name: "Yeki",
			client_wa: null,
			data: {
				nama_frame: "Y & K",
				tanggal_frame: "19.12.2026",
				hashtag: "#NatalHKBP",
				pose: "3",
				tema: "flyer natal biru",
				logo: "ada",
			},
		},
		packages,
		backdrops,
	);
	const n = String(d.crew_notes);
	for (const s of [
		"Nama di frame: Y & K",
		"Tanggal di frame: 19.12.2026",
		"Hashtag: #NatalHKBP",
		"Jumlah pose: 3",
		"Tema / key visual: flyer natal biru",
		"Logo & elemen visual: ada",
	])
		assert.ok(n.includes(s), s);
});

test("frame tak jelas → paket jadi durasi sementara", () => {
	const d = inboxToBookingDefaults(
		item({ paket: "3 jam", ukuran_frame: "belum tau" }),
		packages,
		backdrops,
	);
	assert.equal(d.frame_size, "");
	assert.equal(d.package_id, "");
	assert.equal(d.pending_package_hours, 3);
	assert.equal(d.service_type, "photobooth_classic");
});

test("frame pasti tapi durasi tak ada di pricelist → tanpa paket, dicatat", () => {
	const d = inboxToBookingDefaults(
		item({ paket: "7 jam", ukuran_frame: "2R" }),
		packages,
		backdrops,
	);
	assert.equal(d.package_id, "");
	assert.equal(d.pending_package_hours, "");
	assert.match(String(d.crew_notes), /Paket diminta: 7 jam/);
});

test("videobooth cocok tanpa ukuran frame", () => {
	const d = inboxToBookingDefaults(
		item({ paket: "Videobooth 360 3 jam" }),
		packages,
		backdrops,
	);
	assert.equal(d.package_id, "vb-3");
});

test("Mingle dari teks bot tidak jatuh ke Photobooth Classic", () => {
	const d = (paket: string, ukuran_frame: string | null = null) =>
		inboxToBookingDefaults(item({ paket, ukuran_frame }), packages, backdrops)
			.package_id;
	assert.equal(d("Mingle Photobooth (Cetak + File) 3 jam", "4R"), "mg-4r-3");
	assert.equal(d("Mingle Photobooth (File Only) 3 jam"), "mgf-3");
	assert.equal(d("Photobooth Unlimited 3 jam", "4R"), "4r-3");
});

test("backdrop: putih, dekorasi acara, dan warna yang tak ada", () => {
	const bd = (b: string) =>
		inboxToBookingDefaults(item({ backdrop: b }), packages, backdrops);
	assert.equal(bd("Putih").backdrop_id, "white");
	assert.equal(bd("pakai dekorasi acara").backdrop_id, "client");
	const pink = bd("Pink pastel");
	assert.equal(pink.backdrop_id, "");
	assert.match(String(pink.crew_notes), /Backdrop diminta: Pink pastel/);
});

test("tanggal belum ada / belum pasti → perkiraan", () => {
	assert.equal(
		inboxToBookingDefaults(item({}), packages, backdrops)
			.event_date_is_estimate,
		"on",
	);
	const kira = inboxToBookingDefaults(
		item({ tanggal: "sekitar awal Desember", tanggal_iso: "2026-12-05" }),
		packages,
		backdrops,
	);
	assert.equal(kira.event_date, "2026-12-05");
	assert.equal(kira.event_date_is_estimate, "on");
});

test("acara non-pernikahan: nama acara = event_title, klien = yang chat", () => {
	const d = inboxToBookingDefaults(
		item({ nama_acara: "Gathering PT Maju" }),
		packages,
		backdrops,
	);
	assert.equal(d.event_category, "gathering");
	assert.equal(d.event_title, "Gathering PT Maju");
	assert.equal(d.client_org, "Nadia");
});

test("jam tunggal & PIC berbagai bentuk", () => {
	const d = inboxToBookingDefaults(
		item({ jam: "mulai 19.00" }),
		packages,
		backdrops,
	);
	assert.equal(d.start_time, "19:00");
	assert.equal(d.end_time, "");
	assert.deepEqual(parsePic("Bu Hanna (WO) - +62 812-3456-7890"), {
		name: "Bu Hanna WO",
		wa: "081234567890",
	});
	assert.deepEqual(parsePic("Dimas"), { name: "Dimas", wa: "" });
});

test("jumlah_unit → unit_count & harga × unit", () => {
	assert.equal(parseUnitCount("2"), 2);
	assert.equal(parseUnitCount("2 unit"), 2);
	assert.equal(parseUnitCount("dua booth"), 2);
	assert.equal(parseUnitCount("5"), 3);
	assert.equal(parseUnitCount(null), 1);
	const one = inboxToBookingDefaults(
		item({ paket: "3 jam", ukuran_frame: "4R" }),
		packages,
		backdrops,
	);
	const two = inboxToBookingDefaults(
		item({ paket: "3 jam", ukuran_frame: "4R", jumlah_unit: "2 unit" }),
		packages,
		backdrops,
	);
	assert.equal(two.unit_count, 2);
	assert.equal(Number(two.base_price), Number(one.base_price) * 2);
});

test("Yessi 19 Nov: dua sesi jeda, backdrop cetak banner (bukan Dari Klien)", async () => {
	const { parseSessions } = await import("./defaults");
	assert.deepEqual(parseSessions("16.00-17.00 dan 20.00-21.00"), [
		{ start: "16:00", end: "17:00" },
		{ start: "20:00", end: "21:00" },
	]);
	assert.deepEqual(parseSessions("16:00–21:00"), []);
	const d = inboxToBookingDefaults(
		item({
			jam: "16.00-17.00 dan 20.00-21.00",
			backdrop: "Cetak Backdrop Banner 230×230 (desain dari klien)",
		}),
		packages,
		[...backdrops, { id: "banner", code: "BG-CETAK-BANNER" }],
	);
	assert.equal(d.start_time, "16:00");
	assert.equal(d.end_time, "21:00");
	assert.deepEqual(JSON.parse(String(d.session_segments)), [
		{ start: "16:00", end: "17:00" },
		{ start: "20:00", end: "21:00" },
	]);
	assert.equal(d.backdrop_id, "banner");
});

test("gabung invoice + chat: harga & add-on dari invoice, jam/PIC/catatan dari chat", async () => {
	const { mergeDocAndInbox } = await import("./defaults");
	const m = mergeDocAndInbox(
		{
			client_org: "Yessi",
			service_type: "photobooth_classic",
			pending_package_hours: 2,
			base_price: 2_000_000,
			addons: [{ addon_id: "banner", quantity: 1, unit_price: 400_000 }],
			start_time: "16:00",
			end_time: "21:00",
			event_category: "event",
			event_title: "",
			due_date: "2026-12-01",
		},
		{
			client_org: "Yessi WA",
			start_time: "16:00",
			end_time: "21:00",
			session_segments:
				'[{"start":"16:00","end":"17:00"},{"start":"20:00","end":"21:00"}]',
			event_category: "keagamaan",
			event_title: "Acara Natal",
			pic_name: "Bu Yessi",
			backdrop_id: "banner",
			base_price: 0,
			crew_notes: "Dari bot WA:\n- Catatan: DP sudah masuk",
		},
	);
	assert.equal(m.base_price, 2_000_000);
	assert.equal(m.addons?.length, 1);
	assert.equal(m.client_org, "Yessi");
	assert.equal(m.due_date, "2026-12-01");
	assert.ok(String(m.session_segments).includes("20:00"));
	assert.equal(m.event_title, "Acara Natal");
	assert.equal(m.event_category, "keagamaan");
	assert.equal(m.pic_name, "Bu Yessi");
	assert.equal(m.backdrop_id, "banner");
});

test("backdrop yang masih dibahas tidak ditebak", async () => {
	const { matchBackdrop } = await import("./defaults");
	const bds = [...backdrops, { id: "banner", code: "BG-CETAK-BANNER" }];
	assert.equal(
		matchBackdrop(
			"Masih dibahas: backdrop basic silver/gold (free) atau banner custom 230x230",
			bds,
		),
		"",
	);
	assert.equal(matchBackdrop("dekorasi dari klien", bds), "client");
	assert.equal(matchBackdrop("cetak banner desain klien", bds), "banner");
});

test("backdrop: nama master persis menang; dekor WO = Dari Klien; rental luxury", async () => {
	const { matchBackdrop } = await import("./defaults");
	const bds = [
		...backdrops,
		{ id: "vd", code: "BG-VENDOR-DECOR", name: "Vendor Decor" },
		{ id: "l1", code: "BG-RENTAL-LUX-01", name: "Backdrop Rental Luxury #01" },
		{ id: "l2", code: "BG-RENTAL-LUX-02", name: "Backdrop Rental Luxury #02" },
	];
	assert.equal(matchBackdrop("Vendor Decor", bds), "vd");
	assert.equal(matchBackdrop("Backdrop Rental Luxury #02", bds), "l2");
	assert.equal(matchBackdrop("luxury 1", bds), "l1");
	// Dekor dari WO/vendor acara = Dari Klien; Vendor Decor hanya nama persis.
	assert.equal(matchBackdrop("dekor dari WO", bds), "client");
	assert.equal(matchBackdrop("vendor dekor yang urus", bds), "client");
	assert.equal(matchBackdrop("Dari Klien", bds), "client");
});

test("kategori: jenis bot dibaca dulu, nama acara memperjelas", () => {
	assert.equal(
		guessCategory({ nama_acara: "Acara Natal", jenis: "Keagamaan/Komunitas" }),
		"keagamaan",
	);
	assert.equal(
		guessCategory({ nama_acara: "Lamaran Rani", jenis: "Wedding" }),
		"engagement",
	);
	assert.equal(
		guessCategory({ nama_acara: "Family Gathering PT X", jenis: "Korporat" }),
		"gathering",
	);
	assert.equal(
		guessCategory({ nama_acara: "Ultah Kayla 17th", jenis: "Keluarga" }),
		"birthday",
	);
	assert.equal(
		guessCategory({ nama_acara: "Arisan", jenis: "Keluarga" }),
		"event",
	);
	assert.equal(guessCategory({ nama_acara: "Arisan" }), "");
	assert.equal(
		guessCategory({ nama_acara: "Perayaan Natal Jemaat" }),
		"keagamaan",
	);
});

test("add-on chat → baris form dengan harga kesepakatan; asing → catatan tanpa harga", () => {
	const d = inboxToBookingDefaults(
		{
			...item({}),
			addons: [
				{ nama: "break time", qty: 3, harga_sepakat: 300_000 },
				{ nama: "Karaoke", jumlah: "2 jam", harga_sepakat: 500_000 },
			],
		},
		packages,
		backdrops,
		[{ id: "bt", name: "Break Time", price: 150_000 }],
	);
	assert.deepEqual(d.addons, [
		{ addon_id: "bt", quantity: 3, unit_price: 100_000 },
	]);
	const n = String(d.crew_notes);
	assert.match(n, /Add-on diminta \(belum ada di katalog\): Karaoke 2 jam/);
	assert.doesNotMatch(n, /500/);
});
