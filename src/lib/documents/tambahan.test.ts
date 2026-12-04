import assert from "node:assert/strict";
import { test } from "node:test";
import { itemsTambahan, tambahkanAddons } from "./tambahan";

const master = new Map([
	["voucher", 35000],
	["break", 300000],
]);

test("tambahkanAddons: harga khusus disimpan, harga pricelist tidak", () => {
	const cur = [{ addon_id: "break", quantity: 1 }];
	assert.deepEqual(
		tambahkanAddons(
			cur,
			[{ addon_id: "voucher", quantity: 1, unit_price: 50000 }],
			master,
		),
		[...cur, { addon_id: "voucher", quantity: 1, unit_price: 50000 }],
	);
	assert.deepEqual(
		tambahkanAddons(
			cur,
			[{ addon_id: "voucher", quantity: 2, unit_price: 35000 }],
			master,
		),
		[...cur, { addon_id: "voucher", quantity: 2 }],
	);
});

test("tambahkanAddons: tolak yang sudah ada / dobel / tak dikenal", () => {
	const cur = [{ addon_id: "break", quantity: 1 }];
	assert.ok(
		"error" in
			(tambahkanAddons(
				cur,
				[{ addon_id: "break", quantity: 1, unit_price: 1 }],
				master,
			) as object),
	);
	const dobel = [
		{ addon_id: "voucher", quantity: 1, unit_price: 1 },
		{ addon_id: "voucher", quantity: 1, unit_price: 1 },
	];
	assert.ok("error" in (tambahkanAddons(cur, dobel, master) as object));
	assert.ok(
		"error" in
			(tambahkanAddons(
				cur,
				[{ addon_id: "x", quantity: 1, unit_price: 1 }],
				master,
			) as object),
	);
});

test("itemsTambahan: hanya baris baru (multiset)", () => {
	const pkg = {
		name: "4R Unlimited 3 Jam",
		includes: ["a"],
		qty: 1,
		unit_price: 2000000,
	};
	const brk = { name: "Break Time", includes: [], qty: 1, unit_price: 300000 };
	const vch = {
		name: "Voucher Photobooth",
		includes: [],
		qty: 1,
		unit_price: 50000,
	};
	assert.deepEqual(itemsTambahan([pkg, brk], [pkg, brk, vch]), [vch]);
	assert.deepEqual(itemsTambahan([pkg, brk], [pkg, brk]), []);
	// dua baris identik, satu baru
	assert.deepEqual(itemsTambahan([vch], [vch, vch]), [vch]);
});
