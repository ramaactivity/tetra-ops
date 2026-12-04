/**
 * Satu cara menulis add-on & bonus untuk crew/owner: jumlah BARANG FISIK, bukan
 * "qty × paket" (Rama 4 Des: "2× Photomagnet (50 cetak)" dibaca crew 100 magnet,
 * padahal maksudnya 2 pcs bonus). Dipakai pesan WA, briefing, halaman crew &
 * owner, dan form booking (pratinjau).
 *
 * Bonus barang satuan (unit "pcs" atau paket "N cetak") dihitung PER PCS.
 * Satuan lain (jam, acara, tamu, m², lembar/halaman buku) per unit katalog.
 */
const PCS_UNIT = /^(\d+\s*)?(pcs|cetak)$/i;

export const bonusPerPcs = (unit: string | null | undefined) =>
	PCS_UNIT.test((unit ?? "").trim());

/** Barang fisik yang diserahkan: bonus per pcs = qty; lainnya qty × isi paket. */
export function addonPieces(
	quantity: number,
	unit: string | null,
	bonus = false,
): number {
	return bonus && bonusPerPcs(unit)
		? quantity
		: quantity * (Number.parseInt(unit ?? "", 10) || 1);
}

/**
 * Bagian jumlahnya saja: "2 pcs" (bonus) · "100 cetak (2 paket)" · "3 jam" ·
 * "9 m²" · "× 2" (satuan acara) · "" (cukup nama, mis. 1 × Tambahan Durasi 1 Jam).
 */
export function addonQty(
	quantity: number,
	addon: { name: string; unit: string | null },
	bonus = false,
): string {
	const unit = (addon.unit ?? "").trim();
	if (bonus && bonusPerPcs(unit)) return `${quantity} pcs`;
	if (!unit || /^acara$/i.test(unit))
		return quantity > 1 ? `× ${quantity}` : "";
	const m = /^(\d+)\s*(.*)$/.exec(unit);
	if (!m) return `${quantity} ${unit}`;
	const per = Number(m[1]);
	const word = m[2].toLowerCase();
	if (quantity === 1 && addon.name.toLowerCase().endsWith(unit.toLowerCase()))
		return "";
	if (per === 1) return quantity > 1 ? `${quantity} ${word}` : "";
	return `${quantity * per} ${word}${quantity > 1 ? ` (${quantity} paket)` : ""}`;
}

/**
 * "Photomagnet — 2 pcs" (bonus) · "Photomagnet — 100 cetak (2 paket)" ·
 * "Break Time — 3 jam" · "Backdrop Custom — 9 m²" · "Snapbook … · 100 tamu".
 */
export function addonLabel(
	quantity: number,
	addon: { name: string; unit: string | null },
	bonus = false,
): string {
	const q = addonQty(quantity, addon, bonus);
	if (!q) return addon.name;
	return q.startsWith("×") ? `${addon.name} ${q}` : `${addon.name} — ${q}`;
}
