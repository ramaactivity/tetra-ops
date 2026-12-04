import assert from "node:assert/strict";
import { test } from "node:test";
import { addonLabel, addonPieces } from "./addon-label";

const magnet = { name: "Photomagnet", unit: "50 cetak" };
const keychain = { name: "Keychain Photobooth Station", unit: "pcs" };

test("bonus barang satuan = per pcs (Rama 4 Des: 2 magnet, bukan 100)", () => {
	assert.equal(addonLabel(2, magnet, true), "Photomagnet — 2 pcs");
	assert.equal(addonPieces(2, "50 cetak", true), 2);
	assert.equal(
		addonLabel(3, keychain, true),
		"Keychain Photobooth Station — 3 pcs",
	);
	assert.equal(addonPieces(3, "pcs", true), 3);
});

test("add-on berbayar: jumlah fisik + jumlah paket", () => {
	assert.equal(addonLabel(2, magnet), "Photomagnet — 100 cetak (2 paket)");
	assert.equal(addonLabel(1, magnet), "Photomagnet — 50 cetak");
	assert.equal(addonPieces(2, "50 cetak"), 100);
	assert.equal(
		addonLabel(1, { name: "Photomagnet 100 cetak", unit: "100 cetak" }),
		"Photomagnet 100 cetak",
	);
	assert.equal(
		addonLabel(3, { name: "Break Time", unit: "1 Jam" }),
		"Break Time — 3 jam",
	);
	assert.equal(
		addonLabel(1, { name: "Tambahan Durasi 1 Jam", unit: "1 Jam" }, true),
		"Tambahan Durasi 1 Jam",
	);
	assert.equal(
		addonLabel(9, { name: "Backdrop Custom", unit: "m²" }),
		"Backdrop Custom — 9 m²",
	);
	assert.equal(
		addonLabel(1, { name: "Snapbook (Guest Cam) · 100 tamu", unit: "acara" }),
		"Snapbook (Guest Cam) · 100 tamu",
	);
	assert.equal(
		addonLabel(1, { name: "Guest Books Photo", unit: "25 lembar" }, true),
		"Guest Books Photo — 25 lembar",
	);
});
