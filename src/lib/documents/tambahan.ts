import type { DocItem } from "./types";

/**
 * Invoice tambahan (Rama 4 Des 2026): add-on dipesan setelah event lunas.
 * Event tetap satu sumber angka (add-on masuk ke event, tagihan naik); invoice
 * utama dibekukan; invoice tambahan berisi baris yang BARU saja.
 * Murni, tanpa DB.
 */

export type TambahanInput = {
	addon_id: string;
	quantity: number;
	/** Harga satuan yang ditagihkan (boleh beda dari pricelist = harga khusus). */
	unit_price: number;
};

type EventAddon = { addon_id: string; quantity: number; unit_price?: number };

/** Add-on event + yang ditambahkan. Add-on yang sudah ada di event ditolak. */
export function tambahkanAddons(
	cur: EventAddon[],
	add: TambahanInput[],
	masterPrice: Map<string, number>,
): EventAddon[] | { error: string } {
	const ada = new Set(cur.map((a) => a.addon_id));
	const seen = new Set<string>();
	for (const a of add) {
		if (!masterPrice.has(a.addon_id))
			return { error: "Add-on tidak ditemukan di katalog." };
		if (ada.has(a.addon_id) || seen.has(a.addon_id))
			return {
				error:
					"Add-on itu sudah ada di event — ubah jumlahnya lewat Edit booking.",
			};
		seen.add(a.addon_id);
	}
	return [
		...cur,
		...add.map((a) =>
			// Sama dengan pricelist → tanpa unit_price (pola booking-defaults).
			a.unit_price === masterPrice.get(a.addon_id)
				? { addon_id: a.addon_id, quantity: a.quantity }
				: a,
		),
	];
}

const key = (i: DocItem) =>
	JSON.stringify([i.name, i.qty, i.unit_price, i.includes ?? []]);

/** Baris yang ada di `after` tapi tidak di `before` (multiset). */
export function itemsTambahan(before: DocItem[], after: DocItem[]): DocItem[] {
	const left = new Map<string, number>();
	for (const i of before) left.set(key(i), (left.get(key(i)) ?? 0) + 1);
	return after.filter((i) => {
		const n = left.get(key(i)) ?? 0;
		if (n > 0) {
			left.set(key(i), n - 1);
			return false;
		}
		return true;
	});
}
