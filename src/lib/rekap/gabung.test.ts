import assert from "node:assert/strict";
import { test } from "node:test";
import { bagiUangHari, isianUangAwal, type UangHari } from "./gabung";

const A = "aaaaaaaa-0000-0000-0000-000000000001";
const B = "bbbbbbbb-0000-0000-0000-000000000002";
const KUKU = "cccccccc-0000-0000-0000-000000000003";
const RAMA = "dddddddd-0000-0000-0000-000000000004";
const ADIT = "eeeeeeee-0000-0000-0000-000000000005";

const hari = (p: Partial<UangHari> = {}): UangHari => ({
	transport_cost: 0,
	bensin_cost: 0,
	toll_cost: 0,
	parking_cost: 0,
	konsumsi_cost: 0,
	lainnya_items: [],
	expense_paid_by: {},
	uj_terima: 0,
	uj_holder: KUKU,
	uj_sisa: "potong_fee",
	uj_kembali_jumlah: null,
	uj_rincian: [],
	...p,
});
const jumlah = (xs: number[]) => xs.reduce((t, x) => t + x, 0);

test("biaya dibagi rata, sisa pembulatan ke acara pertama", () => {
	const r = bagiUangHari(
		hari({ bensin_cost: 200_001, toll_cost: 86_000, konsumsi_cost: 90_000 }),
		[A, B],
	);
	assert.deepEqual(
		r.map((x) => x.bensin_cost),
		[100_001, 100_000],
	);
	assert.deepEqual(
		r.map((x) => x.toll_cost),
		[43_000, 43_000],
	);
	assert.equal(jumlah(r.map((x) => x.konsumsi_cost)), 90_000);
});

test("biaya untuk satu acara masuk utuh ke acara itu", () => {
	const r = bagiUangHari(
		hari({
			parking_cost: 30_000,
			lainnya_items: [
				{
					note: "Lakban",
					amount: 15_000,
					paid_by: KUKU,
					nota_url: null,
					untuk: B,
				},
				{ note: "Kuota", amount: 20_000, paid_by: KUKU, nota_url: null },
			],
		}),
		[A, B],
		{ parking: B },
	);
	assert.deepEqual(
		r.map((x) => x.parking_cost),
		[0, 30_000],
	);
	assert.deepEqual(r[0].lainnya_items, [
		{ note: "Kuota", amount: 10_000, paid_by: KUKU, nota_url: null },
	]);
	assert.deepEqual(
		r[1].lainnya_items.map((i) => [i.note, i.amount]),
		[
			["Lakban", 15_000],
			["Kuota", 10_000],
		],
	);
	assert.ok(r[1].lainnya_items.every((i) => !("untuk" in i)));
});

test("uang jalan mengikuti biaya: tidak ada acara yang kurang", () => {
	// 500rb dari Rama; parkir 100rb khusus acara B, bensin 200rb dibagi rata.
	const r = bagiUangHari(
		hari({
			bensin_cost: 200_000,
			parking_cost: 100_000,
			uj_rincian: [{ owner_id: RAMA, amount: 500_000, method: "transfer" }],
		}),
		[A, B],
		{ parking: B },
	);
	// Terpakai A 100rb, B 200rb → sisa 200rb utuh ke acara pertama → A 300rb, B 200rb.
	assert.deepEqual(
		r.map((x) => x.uj_terima),
		[300_000, 200_000],
	);
	assert.deepEqual(
		r.map((x) => jumlah(x.uj_rincian.map((u) => u.amount))),
		[300_000, 200_000],
	);
	assert.equal(r[0].uj_rincian[0].owner_id, RAMA);
});

test("uang jalan kurang dari biaya: dibagi sebanding biaya", () => {
	const r = bagiUangHari(
		hari({
			toll_cost: 300_000,
			parking_cost: 100_000,
			uj_rincian: [{ owner_id: RAMA, amount: 200_000, method: "tunai" }],
		}),
		[A, B],
		{ parking: B },
	);
	// Terpakai A 150rb, B 250rb (total 400rb) → 200rb dibagi 75rb / 125rb.
	assert.deepEqual(
		r.map((x) => x.uj_terima),
		[75_000, 125_000],
	);
});

test("biaya yang dibayar owner tidak memakan uang jalan", () => {
	const r = bagiUangHari(
		hari({
			bensin_cost: 200_000,
			expense_paid_by: { bensin: `owner:${RAMA}` },
			uj_rincian: [{ owner_id: RAMA, amount: 100_000, method: "tunai" }],
		}),
		[A, B],
	);
	// Tidak ada yang terpakai → seluruh sisa di acara pertama (satu keputusan).
	assert.deepEqual(
		r.map((x) => x.uj_terima),
		[100_000, 0],
	);
});

test("catatan manual owner tetap di acaranya (tidak dobel)", () => {
	// Owner sudah catat 300rb dari Adit di acara A; laporan crew: Adit 300rb + Rama 200rb.
	const r = bagiUangHari(
		hari({
			bensin_cost: 200_000,
			uj_rincian: [
				{ owner_id: RAMA, amount: 200_000, method: "tunai" },
				{ owner_id: ADIT, amount: 300_000, method: "transfer" },
			],
		}),
		[A, B],
		{},
		{ [A]: [{ owner_id: ADIT, amount: 300_000 }] },
	);
	const dari = (i: number, o: string) =>
		jumlah(
			r[i].uj_rincian.filter((u) => u.owner_id === o).map((u) => u.amount),
		);
	assert.equal(dari(0, ADIT), 300_000);
	assert.equal(dari(1, ADIT), 0);
	assert.equal(jumlah(r.map((x) => x.uj_terima)), 500_000);
	// B butuh 100rb untuk bensinnya — diambil dari Rama.
	assert.ok(r[1].uj_terima >= 100_000);
});

test("sisa dikembalikan dibagi sesuai sisa tiap acara", () => {
	const r = bagiUangHari(
		hari({
			toll_cost: 100_000,
			uj_sisa: "kembalikan",
			uj_kembali_jumlah: 300_000,
			uj_rincian: [{ owner_id: RAMA, amount: 400_000, method: "tunai" }],
		}),
		[A, B],
	);
	assert.equal(jumlah(r.map((x) => x.uj_kembali_jumlah ?? 0)), 300_000);
	r.forEach((x) => {
		assert.ok((x.uj_kembali_jumlah ?? 0) <= x.uj_terima);
	});
});

test("tanpa uang jalan: kolom uang jalan nol", () => {
	const r = bagiUangHari(hari({ toll_cost: 10_000 }), [A, B]);
	assert.deepEqual(
		r.map((x) => [x.uj_terima, x.uj_rincian.length]),
		[
			[0, 0],
			[0, 0],
		],
	);
});

test("isian awal: gabungkan rekap per acara yang sudah terisi", () => {
	const v = isianUangAwal(
		[
			{
				bensin_cost: "100000",
				transport_method: "rental",
				lainnya_items: '[{"note":"Kuota","amount":10000}]',
				expense_paid_by: '{"bensin":"x"}',
			},
			null,
			{
				bensin_cost: "50000",
				transport_method: "none",
				lainnya_items: '[{"note":"Lakban","amount":5000}]',
				expense_paid_by: '{"bensin":"y","toll":"z"}',
			},
		],
		null,
	);
	assert.equal(v.bensin_cost, "150000");
	assert.equal(v.transport_method, "rental");
	assert.equal(JSON.parse(v.lainnya_items ?? "[]").length, 2);
	assert.deepEqual(JSON.parse(v.expense_paid_by ?? "{}"), {
		bensin: "x",
		toll: "z",
	});
	assert.deepEqual(
		isianUangAwal([{ bensin_cost: "1" }], { bensin_cost: "9" }),
		{
			bensin_cost: "9",
		},
	);
});
