/** Aturan paket Mingle (Rama 4 Des 2026). Jalankan: `pnpm test`. */
import assert from "node:assert/strict";
import { test } from "node:test";
import { type Draft, seq } from "@/components/portal/booking/logic";
import { planQuotation } from "@/lib/documents/quotation-plan";
import {
	addonFits,
	addonRuleError,
	EXTEND_2_CREW,
	EXTEND_MINGLE,
	extendAddonFor,
	LAYOUT_POLAROID_MINGLE,
	type PublicAddonRow,
} from "./core";

const row = (name: string, price = 1): PublicAddonRow =>
	({ id: name, name, price, unit: "acara", min_qty: null }) as PublicAddonRow;
const ext = row(EXTEND_2_CREW);
const extM = row(EXTEND_MINGLE);
const layout = row(LAYOUT_POLAROID_MINGLE, 500_000);
const ctx = (category: string, frame: string | null = null) => ({
	category,
	frame,
	city: "Bogor",
	chosen: [],
});

test("extend: Mingle Rp600rb sendiri, booth tetap Rp500rb", () => {
	assert.equal(addonFits(extM, ctx("mingle")), true);
	assert.equal(addonFits(extM, ctx("mingle_file")), true);
	assert.equal(addonFits(ext, ctx("mingle")), false);
	assert.equal(addonFits(extM, ctx("photobooth_classic")), false);
	assert.equal(extendAddonFor("mingle_file"), EXTEND_MINGLE);
	assert.equal(extendAddonFor("photobooth_classic"), EXTEND_2_CREW);
});

test("Layout Polaroid hanya untuk Mingle Cetak berformat Polaroid, dan wajib", () => {
	assert.equal(addonFits(layout, ctx("mingle", "polaroid")), true);
	assert.equal(addonFits(layout, ctx("mingle", "4R")), false);
	assert.equal(addonFits(layout, ctx("photobooth_classic", "polaroid")), false);
	const base = { category: "mingle", frame: "polaroid", city: null };
	assert.match(addonRuleError([], base) ?? "", /Layout Polaroid/);
	assert.equal(addonRuleError([layout], base), null);
	assert.equal(
		addonRuleError([], { ...base, category: "photobooth_classic" }),
		null,
	);
});

test("wizard: Mingle tanpa layar backdrop", () => {
	const d = (pkg: string) => ({ pkg, screen: "pkg" }) as unknown as Draft;
	assert.ok(seq(d("mingle"), true).includes("fmt"));
	assert.ok(!seq(d("mingle"), true).includes("backdrop"));
	assert.ok(!seq(d("mingle_file"), false).includes("backdrop"));
	assert.ok(!seq(d("mingle_file"), false).includes("fmt"));
	assert.ok(seq(d("videobooth_360"), false).includes("backdrop"));
});

test("quotation Mingle Polaroid otomatis + Layout Polaroid", () => {
	const pkg = (frame: string) => ({
		id: `m-${frame}`,
		name: `Mingle ${frame} Unlimited 3 Jam`,
		category: "mingle",
		frame_size: frame,
		duration_hours: 3,
		base_price: 2_800_000,
	});
	const plan = planQuotation(
		{
			klien: { nama: "Uji" },
			acara: {},
			layanan: [{ kategori: "mingle", jam: 3, format: "polaroid", qty: 1 }],
			addons: [],
			gross_up: false,
		} as never,
		{
			packages: [pkg("2R"), pkg("4R"), pkg("polaroid")],
			backdrops: [],
			addons: [
				{
					id: "lp",
					name: LAYOUT_POLAROID_MINGLE,
					unit: "acara",
					price: 500_000,
				},
			],
		},
		{ today: "2026-12-04", grossUpRate: 0.025 },
	);
	assert.ok(plan.ok, JSON.stringify(plan));
	const items = plan.ok ? plan.plan.items : [];
	assert.deepEqual(
		items.map((i) => [i.name, i.unit_price]),
		[
			["Mingle polaroid Unlimited 3 Jam", 2_800_000],
			[LAYOUT_POLAROID_MINGLE, 500_000],
		],
	);
});
