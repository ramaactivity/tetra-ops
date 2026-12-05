import assert from "node:assert/strict";
import { test } from "node:test";
import type { BookingFormDefaults } from "@/components/booking/booking-form";
import {
	applyAuto,
	asExtraPic,
	type BotCatalog,
	parseBotUpdateCallback,
	planKiriman,
} from "./bot-updates";

const cat: BotCatalog = {
	packages: [2, 3].map((h) => ({
		id: `p${h}`,
		name: `Unlimited ${h} jam 4R`,
		category: "photobooth_classic",
		frame_size: "4R",
		duration_hours: h,
		base_price: h * 1_000_000,
		active: true,
	})),
	addons: [],
	grossupRate: 2.5,
	backdrops: [{ id: "gold", code: "BG-BASIC-GOLD", name: "Gold" }],
};

const ev = (over: Partial<BookingFormDefaults> = {}) =>
	({
		event_category: "corporate",
		event_title: "",
		client_org: "",
		service_type: "photobooth_classic",
		package_id: "p2",
		pending_package_hours: "",
		frame_size: "4R",
		event_date: "2026-12-19",
		event_date_is_estimate: "",
		start_time: "10:00",
		end_time: "12:00",
		session_segments: "",
		venue_name: "HKBP Jatisampurna",
		google_maps_url: "",
		pic_name: "",
		pic_wa: "",
		extra_pics: "[]",
		backdrop_id: "",
		unit_count: 1,
		base_price: 2_000_000,
		gross_up_pph_amount: 0,
		crew_notes: "",
		addons: [],
		...over,
	}) as BookingFormDefaults;

const plan = (
	data: Record<string, string>,
	cur = ev(),
	seen = new Set<string>(),
) => planKiriman(data, cur, cat, seen);

test("kolom kosong non-krusial langsung diisi, krusial jadi usulan", () => {
	const { rows } = plan({
		pic: "Dimas 0813-1111-2222",
		maps: "https://maps.app.goo.gl/x",
		jam: "11.00 - 13.00",
		hashtag: "#NatalHKBP",
		backdrop: "gold",
	});
	const mode = Object.fromEntries(rows.map((r) => [r.kolom, r.mode]));
	assert.deepEqual(mode, {
		maps: "auto",
		pic: "auto",
		jam: "usulan",
		hashtag: "auto",
		backdrop: "usulan",
	});
});

test("menimpa isi lama = usulan; nilai sama / sudah tercatat = dilewati", () => {
	const cur = ev({
		pic_name: "Budi",
		pic_wa: "081200000000",
		crew_notes: "Dari bot WA:\n- Hashtag: #NatalHKBP",
	});
	const { rows, sama } = plan(
		{ pic: "Dimas 0813-1111-2222", hashtag: "#NatalHKBP", jam: "10.00-12.00" },
		cur,
	);
	assert.deepEqual(
		rows.map((r) => [r.kolom, r.mode]),
		[["pic", "usulan"]],
	);
	assert.deepEqual(sama.sort(), ["hashtag", "jam"]);
	const again = plan(
		{ pic: "Dimas 0813-1111-2222" },
		cur,
		new Set(["pic\u0000Dimas 0813-1111-2222"]),
	);
	assert.equal(again.rows.length, 0);
});

test("PIC yang sudah jadi cadangan tidak diusulkan lagi; jadikan cadangan menambah daftar", () => {
	const cur = ev({
		pic_name: "Budi",
		pic_wa: "081200000000",
		extra_pics: JSON.stringify([{ name: "Dimas", wa: "081311112222" }]),
	});
	assert.equal(plan({ pic: "Dimas 0813-1111-2222" }, cur).rows.length, 0);
	const patch = asExtraPic(ev({ pic_name: "Budi" }), {
		pic_name: "Sari",
		pic_wa: "0812",
	});
	assert.deepEqual(JSON.parse(String(patch?.extra_pics)), [
		{ name: "Sari", wa: "0812" },
	]);
});

test("tanggal, lokasi, unit = usulan lewat Edit booking", () => {
	const { rows } = plan({
		tanggal: "20 Desember 2026",
		tanggal_iso: "2026-12-20",
		lokasi: "GKI Bekasi, Bekasi",
		jumlah_unit: "2 unit",
	});
	assert.deepEqual(
		rows.map((r) => [r.kolom, r.plan.kind, r.mode]),
		[
			["tanggal_iso", "edit", "usulan"],
			["lokasi", "edit", "usulan"],
			["jumlah_unit", "edit", "usulan"],
		],
	);
	// Tanggal sama tapi event masih perkiraan → usulan memastikan.
	const est = plan(
		{ tanggal_iso: "2026-12-19" },
		ev({ event_date_is_estimate: "on" }),
	);
	assert.equal(est.rows[0]?.kolom, "tanggal_iso");
	assert.equal(plan({ tanggal_iso: "2026-12-19" }).rows.length, 0);
});

test("paket: durasi baru + jam dari kiriman yang sama → paket pricelist; tanpa jam → Edit booking", () => {
	const ok = plan({ paket: "3 jam", jam: "10.00-13.00" }).rows.find(
		(r) => r.kolom === "paket",
	);
	assert.equal(ok?.plan.kind, "set");
	if (ok?.plan.kind === "set") {
		assert.equal(ok.plan.patch.package_id, "p3");
		assert.equal(ok.plan.patch.base_price, 3_000_000);
	}
	const noJam = plan({ paket: "3 jam" }).rows[0];
	assert.equal(noJam.plan.kind, "edit");
	assert.equal(plan({ paket: "2 jam" }).rows.length, 0);
});

test("applyAuto mengisi kolom AUTO dan menambah satu blok catatan crew", () => {
	const cur = ev({ crew_notes: "Lama" });
	const { rows } = plan(
		{ pic: "Dimas 0813-1111-2222", pose: "3", maps: "dekat gereja" },
		cur,
	);
	const out = applyAuto(cur, rows, "2 Des");
	assert.equal(out.pic_name, "Dimas");
	assert.equal(out.pic_wa, "081311112222");
	assert.equal(
		out.crew_notes,
		"Lama\n\nDari chat klien (2 Des):\n- Maps: dekat gereja\n- Jumlah pose: 3",
	);
});

test("callback tombol Telegram", () => {
	const id = "b54f754e-0e30-4ca5-a445-22073f162396";
	assert.deepEqual(parseBotUpdateCallback(`bu:t:${id}`), {
		action: "terapkan",
		id,
	});
	assert.deepEqual(parseBotUpdateCallback(`bu:c:${id}`)?.action, "cadangan");
	assert.equal(parseBotUpdateCallback(`dp:k:${id}`), null);
});

test("add-on dari chat: harga sepakat = total baris, sama → tidak jadi usulan", () => {
	const c: BotCatalog = {
		...cat,
		addons: [{ id: "bt", name: "Break Time", price: 150_000 }],
	};
	const yeki = {
		nama: "Break Time",
		jumlah: "3 jam",
		qty: 3,
		harga_sepakat: 300_000,
		disetujui_oleh: "admin" as const,
		kutipan: "ok kak break time 3 jam 300rb",
	};
	const r = planKiriman({}, ev(), c, new Set(), [yeki]);
	assert.equal(r.rows.length, 1);
	const row = r.rows[0];
	assert.equal(row.kolom, "addon");
	assert.equal(row.mode, "usulan");
	assert.equal(row.kutipan, yeki.kutipan);
	assert.ok(row.plan.kind === "set");
	if (row.plan.kind !== "set") return;
	assert.deepEqual(row.plan.patch.addons, [
		{ addon_id: "bt", quantity: 3, unit_price: 100_000 },
	]);
	assert.match(String(row.plan.catatan), /katalog Rp\s?150\.000/);
	// Sudah ada di event dengan jumlah & harga sama → "sama".
	const same = planKiriman(
		{},
		ev({ addons: [{ addon_id: "bt", quantity: 3, unit_price: 100_000 }] }),
		c,
		new Set(),
		[yeki],
	);
	assert.deepEqual(same, { rows: [], sama: ["addon"] });
	// Total tak habis dibagi → 1 × total; nama asing → lewat Edit booking.
	const odd = planKiriman({}, ev(), c, new Set(), [
		{ nama: "Break Time", qty: 3, harga_sepakat: 250_000 },
		{ nama: "Karaoke", qty: 1 },
	]);
	assert.ok(odd.rows[0].plan.kind === "set");
	if (odd.rows[0].plan.kind === "set")
		assert.deepEqual(odd.rows[0].plan.patch.addons, [
			{ addon_id: "bt", quantity: 1, unit_price: 250_000 },
		]);
	assert.equal(odd.rows[1].plan.kind, "edit");
});

test("pengirim WO/vendor (hanya_usulan): tidak ada yang diisi otomatis", () => {
	const r = planKiriman(
		{ pic: "Dimas 0813-1111-2222", catatan: "booth dekat pelaminan" },
		ev(),
		cat,
		new Set(),
		[],
		true,
	);
	assert.deepEqual(
		r.rows.map((x) => [x.kolom, x.plan.kind, x.mode]),
		[
			["pic", "set", "usulan"],
			["catatan", "note", "usulan"],
		],
	);
});

test("instagram dari chat: kolom kosong diisi, akun baru ditambah lewat usulan", () => {
	const kosong = plan({ instagram: "febbylstr2 & kikiriuh_" });
	assert.deepEqual(
		kosong.rows.map((r) => [r.kolom, r.mode]),
		[["instagram", "auto"]],
	);
	const out = applyAuto(ev(), kosong.rows, "5 Des");
	assert.equal(out.client_instagram, "@febbylstr2, @kikiriuh_");
	assert.equal(out.crew_notes, "");

	const ada = ev({ client_instagram: "@febbylstr2" });
	assert.equal(plan({ instagram: "@febbylstr2" }, ada).rows.length, 0);
	const tambah = plan({ instagram: "kikiriuh_" }, ada).rows[0];
	assert.equal(tambah.mode, "usulan");
	assert.deepEqual(tambah.plan.kind === "set" ? tambah.plan.patch : null, {
		client_instagram: "@febbylstr2, @kikiriuh_",
	});
	// Bukan akun → catatan crew, bukan kolom.
	assert.equal(plan({ instagram: "nanti dikirim" }).rows[0].plan.kind, "note");
});
