import assert from "node:assert/strict";
import { test } from "node:test";
import { barangUntukKlien, isFlashdiskAddon } from "./souvenir";

test("barang untuk klien: pouch selalu, flashdisk hanya kalau dapat, kenang-kenangan sesuai jumlah", () => {
	assert.deepEqual(
		barangUntukKlien({
			include_flashdisk_pouch: false,
			souvenir_keychain_qty: 2,
			souvenir_magnet_qty: 2,
		}),
		["Pouch", "2 keychain foto", "2 photo magnet"],
	);
	// Booking lama: flashdisk dijanjikan, tanpa kenang-kenangan (kolom NULL).
	assert.deepEqual(barangUntukKlien({ include_flashdisk_pouch: true }), [
		"Flashdisk + box + pouch",
	]);
	assert.ok(isFlashdiskAddon("Flashdisk + Box Custom"));
	assert.ok(!isFlashdiskAddon("Photomagnet"));
});
