import assert from "node:assert/strict";
import { test } from "node:test";
import { luasM2, parseUkuranM, ukuranLine } from "./backdrop-custom";

test("ukuran backdrop: meter/cm, koma, pembulatan ke atas", () => {
	assert.deepEqual(parseUkuranM("3x3"), { w: 3, h: 3 });
	assert.deepEqual(parseUkuranM("3 × 2,4 m"), { w: 3, h: 2.4 });
	assert.deepEqual(parseUkuranM("300x240 cm"), { w: 3, h: 2.4 });
	assert.equal(parseUkuranM("besar"), null);
	assert.equal(luasM2(3, 2.4), 8);
	assert.equal(luasM2(3, 3), 9);
	assert.deepEqual(ukuranLine("Backdrop Custom", 3, 3), {
		name: "Backdrop Custom 3×3 m (9 m²)",
		qty: 9,
		catatan: null,
	});
	assert.equal(
		ukuranLine("Backdrop Custom", 3, 2.4).catatan,
		"Luas 7,2 m², dibulatkan ke 8 m²",
	);
});
