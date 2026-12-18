import type { DocItem } from "./types";

export type DocTotals = {
	subtotal: number;
	discount: number;
	/** Nilai dasar setelah diskon (yang harus diterima Tetra). */
	net: number;
	grossUp: number;
	total: number;
};

/**
 * Gross-up PPh: klien memotong r% dari tagihan, jadi tagihan dinaikkan supaya
 * setelah dipotong Tetra tetap menerima `net`.
 *   total = net / (1 − r)   →   grossUp = total − net
 */
export function computeTotals(
	items: ReadonlyArray<Pick<DocItem, "qty" | "unit_price">>,
	discount: number,
	grossUp: { enabled: boolean; ratePct: number },
): DocTotals {
	const subtotal = items.reduce(
		(s, it) => s + Math.max(0, Math.round(it.qty * it.unit_price)),
		0,
	);
	const disc = Math.min(Math.max(0, Math.round(discount)), subtotal);
	const net = subtotal - disc;
	const r = grossUp.enabled
		? Math.min(Math.max(grossUp.ratePct, 0), 99) / 100
		: 0;
	const total = r > 0 ? Math.round(net / (1 - r)) : net;
	return { subtotal, discount: disc, net, grossUp: total - net, total };
}

/**
 * Tampilan "PPh dipotong klien": harga ditulis sudah termasuk gross-up, PPh
 * jadi potongan, klien mentransfer `net`. Tiap harga satuan dinaikkan
 * ×(total/net); selisih pembulatan masuk ke baris qty-1 terbesar supaya
 * Σbaris − diskon = total persis.
 *
 * ponytail: tanpa baris qty-1, selisih (≤ qty rupiah) tidak tertampung —
 * subtotal tetap ditulis persis (total + diskon), barisnya bisa meleset
 * beberapa rupiah.
 */
export function grossedItems<T extends Pick<DocItem, "qty" | "unit_price">>(
	items: ReadonlyArray<T>,
	t: DocTotals,
): { items: T[]; discount: number } {
	if (t.net <= 0 || t.grossUp <= 0)
		return { items: [...items], discount: t.discount };
	const f = t.total / t.net;
	const out = items.map((it) => ({
		...it,
		unit_price: Math.round(it.unit_price * f),
	}));
	const discount = Math.round(t.discount * f);
	const sum = out.reduce((s, it) => s + Math.round(it.qty * it.unit_price), 0);
	const diff = t.total + discount - sum;
	let big = -1;
	for (let i = 0; i < out.length; i++)
		if (
			out[i].qty === 1 &&
			(big < 0 || out[i].unit_price > out[big].unit_price)
		)
			big = i;
	if (diff !== 0 && big >= 0) out[big].unit_price += diff;
	return { items: out, discount };
}
