import assert from "node:assert/strict";
import { test } from "node:test";
import {
	kodeFromFile,
	labelKlien,
	nameFromFile,
	normalKode,
	ukuranKode,
} from "./template-name";

test("nama template dari nama file", () => {
	assert.equal(nameFromFile("floral-gold_4R.png"), "Floral Gold");
	assert.equal(nameFromFile("Wedding Rustic 2R strip.png"), "Wedding Rustic");
	assert.equal(nameFromFile("graduation_1200x1800 (2).png"), "Graduation");
	assert.equal(nameFromFile("Polaroid.png"), "Template");
	assert.equal(nameFromFile("BIPO x Tetra.PNG"), "BIPO x Tetra");
});

test("kode katalog di depan nama file dibuang dari nama", () => {
	assert.equal(kodeFromFile("4R-07 Floral Gold.png"), "4R-07");
	assert.equal(nameFromFile("4R-07 Floral Gold.png"), "Floral Gold");
	assert.equal(kodeFromFile("2r_07a rustic.png"), "2R-07A");
	assert.equal(nameFromFile("2r_07a rustic.png"), "Rustic");
	assert.equal(kodeFromFile("PL-12.png"), "PL-12");
	assert.equal(kodeFromFile("floral-gold_4R.png"), null);
	assert.equal(kodeFromFile("4R Unlimited.png"), null);
	assert.equal(kodeFromFile("4R-0712 x.png"), null);
});

test("normalKode: hanya kode utuh", () => {
	assert.equal(normalKode(" 4r 07 "), "4R-07");
	assert.equal(normalKode("PL-12B"), "PL-12B");
	assert.equal(normalKode("4R-07 Floral"), null);
	assert.equal(normalKode("5R-07"), null);
	assert.equal(normalKode(""), null);
	assert.equal(ukuranKode("PL-12"), "polaroid");
	assert.equal(ukuranKode("2R-07A"), "2R");
});

test("label template untuk klien tidak memakai nama internal", () => {
	assert.equal(labelKlien({ kode: "4R-07", frame_size: "4R" }, 3), "4R-07");
	assert.equal(
		labelKlien({ kode: null, frame_size: "2R" }, 3),
		"Template 3 · 2R",
	);
	assert.equal(
		labelKlien({ frame_size: "polaroid" }, 12),
		"Template 12 · Polaroid",
	);
	// Label urutan yang diketik ulang klien tidak boleh terbaca sebagai kode katalog.
	for (const l of ["12 · 4R", "12 4r", "12 4R", "3 2R"])
		assert.equal(kodeFromFile(l), null, l);
});
