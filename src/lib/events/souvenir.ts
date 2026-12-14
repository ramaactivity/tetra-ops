/**
 * Barang yang diserahkan ke klien setelah acara (DR-105, Rama 14 Des 2026).
 *
 * Mulai booking 14 Des 2026 flashdisk bukan lagi bagian paket: jadi add-on
 * "Flashdisk + Box Custom" (Rp150.000). Penggantinya kenang-kenangan gratis
 * — keychain foto & photo magnet, jumlahnya per event (bawaan 2 + 2). Pouch
 * tetap gratis untuk semua.
 *
 * events.include_flashdisk_pouch artinya "event ini dapat flashdisk": booking
 * lama yang memang dijanjikan, ATAU add-on flashdisk dipilih (server yang
 * menyalakannya saat simpan). Rekap crew, stok, dan HPP tetap membaca kolom itu.
 */

export const SOUVENIR_DEFAULT = { keychain: 2, magnet: 2 } as const;

/** Add-on yang berarti klien dapat flashdisk (flashdisk + box + pouch). */
export function isFlashdiskAddon(name: string | null | undefined): boolean {
	return /flashdisk/i.test(name ?? "");
}

export type SouvenirEvent = {
	include_flashdisk_pouch?: boolean | null;
	souvenir_keychain_qty?: number | null;
	souvenir_magnet_qty?: number | null;
};

/** Satu daftar untuk crew, owner, dan pesan WA: apa saja yang dibawa untuk klien. */
export function barangUntukKlien(ev: SouvenirEvent): string[] {
	const out = [
		ev.include_flashdisk_pouch ? "Flashdisk + box + pouch" : "Pouch",
	];
	const k = Number(ev.souvenir_keychain_qty) || 0;
	const m = Number(ev.souvenir_magnet_qty) || 0;
	if (k > 0) out.push(`${k} keychain foto`);
	if (m > 0) out.push(`${m} photo magnet`);
	return out;
}
