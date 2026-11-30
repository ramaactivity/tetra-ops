import assert from "node:assert/strict";
import { test } from "node:test";
import {
	formatRibuan,
	formatRupiah,
	formatSignedRupiah,
	parseRupiah,
} from "./format";

test("rupiah negatif pakai tanda di depan, tidak ganda", () => {
	assert.equal(formatRupiah(1750000), "Rp 1.750.000");
	assert.equal(formatRupiah(-63841), "−Rp 63.841");
	assert.equal(formatSignedRupiah(-63841), "−Rp 63.841");
	assert.equal(formatRupiah(0), "Rp 0");
});

test("formatRibuan & parseRupiah — kolom uang pakai titik ribuan", () => {
	assert.equal(formatRibuan(2131518), "2.131.518");
	assert.equal(formatRibuan(100000), "100.000");
	assert.equal(formatRibuan(0), "0");
	assert.equal(parseRupiah("2.131.518"), 2131518);
	assert.equal(parseRupiah("Rp 150.000"), 150000);
	assert.equal(parseRupiah("150.000,00"), 150000);
	assert.equal(parseRupiah("1,5"), 1);
	assert.equal(parseRupiah("00250"), 250);
	assert.equal(parseRupiah(""), 0);
	assert.equal(parseRupiah("abc"), 0);
});
