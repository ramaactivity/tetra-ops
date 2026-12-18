import assert from "node:assert/strict";
import { test } from "node:test";
import { computeTotals, grossedItems } from "./totals";

test("PPh dipotong klien: satu item 6jt → 6.153.846, transfer 6jt", () => {
	const items = [{ qty: 1, unit_price: 6_000_000 }];
	const t = computeTotals(items, 0, { enabled: true, ratePct: 2.5 });
	assert.equal(t.total, 6_153_846);
	assert.equal(t.grossUp, 153_846);
	const g = grossedItems(items, t);
	assert.equal(g.items[0].unit_price, 6_153_846);
});

test("PPh dipotong klien: banyak baris + diskon tetap jumlahnya pas", () => {
	// Angka ini memicu selisih pembulatan 1 rupiah tanpa koreksi.
	const items = [
		{ qty: 1, unit_price: 4_250_000 },
		{ qty: 3, unit_price: 175_000 },
		{ qty: 1, unit_price: 99_999 },
	];
	const t = computeTotals(items, 123_457, { enabled: true, ratePct: 2.5 });
	const g = grossedItems(items, t);
	const sum = g.items.reduce((s, it) => s + it.qty * it.unit_price, 0);
	assert.equal(sum - g.discount, t.total);
});
