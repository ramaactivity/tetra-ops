import assert from "node:assert/strict";
import { test } from "node:test";
import { extraHourPrice, pickPackage } from "@/lib/documents/quotation-plan";
import { groupCatalog, type PublicPackageRow } from "@/lib/portal/core";
import { hargaDurasi } from "./paket";

const pkg = (
	category: string,
	frame_size: string,
	duration_hours: number,
	base_price: number,
	extra: Partial<{ is_active: boolean }> = {},
) => ({
	id: `${category}-${frame_size}-${duration_hours}-${base_price}`,
	name: `${category} ${frame_size} ${duration_hours}j`,
	category,
	frame_size,
	duration_hours,
	base_price,
	public_description: null,
	public_sort: 1,
	...extra,
});

const rows = [
	pkg("photobooth_classic", "2R", 3, 2_500_000),
	pkg("photobooth_classic", "4R", 3, 2_400_000), // harga per ukuran sempat beda → termurah
	pkg("photobooth_classic", "4R", 4, 3_000_000),
	pkg("photobooth_classic", "4R", 4, 2_900_000), // paket kembar (mis. nama promo) → tetap termurah
	pkg("photobooth_classic", "4R", 5, 1_000_000, { is_active: false }),
	pkg("videobooth_360", "none", 2, 3_500_000),
];

test("hargaDurasi: termurah, saring ukuran, abaikan nonaktif, null kalau tak ada", () => {
	assert.equal(hargaDurasi(rows, "photobooth_classic", 3), 2_400_000);
	assert.equal(hargaDurasi(rows, "photobooth_classic", 3, "2R"), 2_500_000);
	assert.equal(hargaDurasi(rows, "photobooth_classic", 5), null);
	assert.equal(hargaDurasi(rows, "videobooth_360", 2, "4R"), 3_500_000); // paket tanpa ukuran
	assert.equal(hargaDurasi(rows, "photobooth_classic", 7), null);
});

test("wizard, event, dan quotation memberi harga paket yang sama", () => {
	const aktif = rows.filter((r) => r.is_active !== false);
	const wizard = groupCatalog(aktif as unknown as PublicPackageRow[]);
	for (const p of wizard)
		for (const o of p.options) {
			// event: resolveBasePrice = hargaDurasi tanpa ukuran (paket sementara).
			const event = hargaDurasi(rows, p.category, o.hours);
			const quo = pickPackage(rows, p.category, null, o.hours)?.pkg;
			assert.equal(o.price, event, `${p.category} ${o.hours}j wizard≠event`);
			assert.equal(
				quo?.base_price,
				event,
				`${p.category} ${o.hours}j quotation≠event`,
			);
		}
});

test("jam tambahan booking di awal = +500rb (bukan extend hari H); combo ikut add-on", () => {
	const addons = [
		{ name: "Tambahan Durasi 1 Jam", price: 600_000, is_active: true },
		{ name: "Tambahan Durasi 1 Jam (Mingle)", price: 600_000, is_active: true },
		{
			name: "Tambahan Durasi 1 Jam (3+ crew)",
			price: 800_000,
			is_active: true,
		},
	];
	assert.equal(extraHourPrice("photobooth_classic", addons), 500_000);
	assert.equal(extraHourPrice("videobooth_360", addons), 500_000);
	assert.equal(extraHourPrice("mingle", addons), 500_000);
	assert.equal(extraHourPrice("magazine_combo", addons), 800_000);
	assert.equal(extraHourPrice("photostage_combo"), 750_000); // add-on hilang → cadangan DR-041
});
