import assert from "node:assert/strict";
import { test } from "node:test";
import { kategoriBiayaLain, suggestCategory } from "./quick-record-categories";

const cat = (t: string) => {
	const s = suggestCategory(t);
	return s?.kind === "category" ? s.categoryId : (s?.kind ?? null);
};

test("Beli apa: barang pakai sendiri → Beli alat; alat mahal ditandai aset", () => {
	assert.equal(cat("Gunting Joyko ×3 (Shopee)"), "beli-alat");
	assert.equal(cat("guntingnya 3"), "beli-alat");
	assert.deepEqual(suggestCategory("printer DNP"), {
		kind: "category",
		categoryId: "beli-alat",
		aset: true,
	});
});

test("Beli apa: langganan isi chip layanan; token listrik bukan token AI", () => {
	assert.deepEqual(suggestCategory("topup token AI sumopod"), {
		kind: "category",
		categoryId: "platform",
		preset: "Token AI",
	});
	assert.deepEqual(suggestCategory("perpanjang VPS"), {
		kind: "category",
		categoryId: "platform",
		preset: "VPS Sumopod",
	});
	assert.equal(cat("token listrik kost"), "operasional-lain");
	assert.equal(cat("bayar wifi"), "bayar-internet");
	assert.equal(cat("kosan desember"), "bayar-kost");
});

test("Beli apa: bahan jual diarahkan ke Pembelian", () => {
	assert.deepEqual(suggestCategory("flashdisk 32gb"), {
		kind: "pembelian",
		keyword: "flashdisk",
	});
	assert.equal(cat("media set 4R"), "pembelian");
});

test("Beli apa: kata kunci pendek harus kata utuh", () => {
	assert.equal(cat("tolong catat"), null);
	assert.equal(cat("kosmetik"), null);
	assert.equal(cat("tol cikampek"), "toll");
	assert.equal(cat("makan rapat owner"), "konsumsi-rapat");
	assert.equal(cat("x"), null);
});

test("kategoriBiayaLain: item Lain-lain rekap ke akun bebannya (owner 6 Des)", () => {
	const coa = (n: string) => kategoriBiayaLain(n).coa;
	assert.equal(coa("Kuota internet"), "5-270");
	assert.equal(coa("pulsa"), "5-270");
	assert.equal(coa("Bensin"), "5-210");
	assert.equal(coa("Gojek anter mobil"), "5-211");
	assert.equal(coa("Biaya admin top up e-toll"), "5-600");
	assert.equal(coa("Teh pucuk"), "5-240");
	assert.equal(coa("tolong beliin es"), "5-240");
});

test("Beli apa: sewa printer = Sewa alat, bukan beli aset (Rama 21 Des)", () => {
	assert.equal(cat("sewa printer DNP"), "sewa-alat");
	assert.equal(cat("rental printer"), "sewa-alat");
	assert.equal(cat("printer DNP"), "beli-alat");
});
