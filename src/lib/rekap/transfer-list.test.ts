import assert from "node:assert/strict";
import { test } from "node:test";
import { susunDaftarTransfer } from "./transfer-list";

const crew = (
	o: Partial<Parameters<typeof susunDaftarTransfer>[0]["crew"][0]>,
) => ({
	assignment_id: "a1",
	user_id: "u1",
	user_full_name: "Fahmi Kurniawan",
	user_nickname: "Kuku",
	fee_amount: 150_000,
	bonus_amount: 0,
	reimbursement_amount: 0,
	is_paid: false,
	...o,
});
const base = {
	uangJalanSisa: {},
	byCrew: undefined,
	partner: null,
	partnerUserId: null,
	sales: {
		userId: null,
		payeeName: null,
		amount: 0,
		isPaid: false,
		paidAmount: 0,
	},
	rekeningOf: () => null,
	sewa: null,
	isSettled: false,
};

test("crew: fee + talangan − sisa uang jalan (contoh modul uang jalan: transfer 100rb)", () => {
	// uang jalan 200rb, terpakai 150rb (talangan di rekap) → sisa 50rb, fee 150rb.
	const [r] = susunDaftarTransfer({
		...base,
		crew: [crew({})],
		uangJalanSisa: { u1: 50_000 },
		byCrew: { u1: 150_000 },
	});
	assert.equal(r.amount, 100_000);
	assert.equal(r.name, "Kuku");
	assert.match(r.what, /dipotong sisa uang jalan/);
});

test("crew: uang jalan habis terpakai → tidak ada label potong sisa", () => {
	// Rekap gabungan: sisa hari itu di acara pertama; acara ini sisanya 0.
	const [r] = susunDaftarTransfer({
		...base,
		crew: [crew({})],
		uangJalanSisa: { u1: 0 },
		byCrew: { u1: 82_000 },
	});
	assert.equal(r.amount, 150_000);
	assert.doesNotMatch(r.what, /dipotong sisa/);
});

test("crew tanpa uang jalan: fee + bonus + reimbursement apa adanya; nol dilewati", () => {
	const rows = susunDaftarTransfer({
		...base,
		crew: [
			crew({ bonus_amount: 20_000, reimbursement_amount: 30_000 }),
			crew({ assignment_id: "a2", user_id: "u2", fee_amount: 0 }),
		],
	});
	assert.equal(rows.length, 1);
	assert.equal(rows[0].amount, 200_000);
});

test("sewa dari rekening = total semua acara; yang sudah dibayar di bawah", () => {
	const rows = susunDaftarTransfer({
		...base,
		crew: [crew({ is_paid: true })],
		sewa: { vehicle: "Mobil X", dari: "Bank BCA", total: 250_000, acara: 2 },
	});
	assert.deepEqual(
		rows.map((r) => [r.key, r.amount, r.paid]),
		[
			["sewa", 250_000, false],
			["crew:a1", 150_000, true],
		],
	);
});

test("hutang ke owner & pengeluaran lain ikut dicantumkan; sisa nol dilewati", () => {
	const rows = susunDaftarTransfer({
		...base,
		crew: [],
		owners: [
			{
				id: "o1",
				name: "Adit",
				sisa: 250_000,
				items: ["Uang jalan Kuku", "Gojek"],
			},
			{ id: "o2", name: "Fahmi", sisa: 0, items: [] },
		],
		lain: [{ id: "q1", name: "Cetak banner", amount: 400_000 }],
		rekeningOf: (id) => (id === "o1" ? "BCA 111 a.n. Adit" : null),
	});
	assert.deepEqual(
		rows.map((r) => [r.key, r.amount, r.rekening]),
		[
			["owner:o1", 250_000, "BCA 111 a.n. Adit"],
			["lain:q1", 400_000, null],
		],
	);
});

test("crew sudah ikut transfer sekalian di acara lain → Sudah, tidak dihitung belum dibayar", () => {
	const [r] = susunDaftarTransfer({
		...base,
		crew: [crew({})],
		sekalian: { a1: "Febi dan Rifki" },
	});
	assert.equal(r.paid, true);
	assert.match(r.what, /sekalian di Febi dan Rifki/);
});

test("sewa mobil bareng: acara lain sudah settle → Sudah di sini, tidak ditransfer lagi", () => {
	const rows = susunDaftarTransfer({
		...base,
		crew: [],
		sewa: {
			vehicle: "Mobil",
			dari: "Bank BCA",
			total: 250_000,
			acara: 2,
			lunasDi: "Febi dan Rifki",
		},
	});
	const s = rows.find((r) => r.key === "sewa");
	assert.equal(s?.paid, true);
	assert.match(s?.what ?? "", /sudah dibayar di Febi dan Rifki/);
});

test("hutang ke owner sudah dilunasi di halaman Hutang → tetap tampil Sudah", () => {
	const rows = susunDaftarTransfer({
		...base,
		crew: [],
		owners: [
			{
				id: "o1",
				name: "Fahmi",
				sisa: 0,
				total: 82_000,
				items: ["Uang jalan Kuku"],
			},
			{
				id: "o2",
				name: "Adit",
				sisa: 63_000,
				total: 63_000,
				items: ["Gojek backdrop"],
			},
		],
	});
	const f = rows.find((r) => r.key === "owner:o1");
	assert.equal(f?.paid, true);
	assert.equal(f?.amount, 82_000);
	assert.equal(rows.find((r) => r.key === "owner:o2")?.paid, false);
});

test("transfer sekalian ke acara lain → nominal dijumlah jadi satu transfer", () => {
	// Kasus Mou: Filbert & Yuli 452.500 + Sultan & Naadiyah 217.000.
	const [r] = susunDaftarTransfer({
		...base,
		crew: [crew({ fee_amount: 300_000, reimbursement_amount: 152_500 })],
		gabung: { a1: [{ nama: "Sultan & Naadiyah", bersih: 217_000 }] },
	});
	assert.equal(r.amount, 669_500);
	assert.equal(r.paid, false);
	assert.match(r.what, /sekalian Sultan & Naadiyah/);
});
