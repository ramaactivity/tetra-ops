/**
 * Kode katalog frame (kontrak bot WA, DR-088): "4R-07", "2R-07A", "PL-12".
 * Awalan = ukuran (PL = polaroid). Disimpan huruf besar, kode saja.
 */
export const KODE_FRAME = /^(2R|4R|PL)-\d{2,3}[A-Z]?$/;
const KODE_DEPAN = /^\s*(2R|4R|PL)[\s_-]*(\d{2,3})([A-Z])?(?![A-Za-z0-9])/i;

/** "4r 07a", " 4R_07A " → "4R-07A"; selain format kode → null. */
export function normalKode(s: string | null | undefined): string | null {
	const m = KODE_DEPAN.exec(s ?? "");
	if (!m || (s ?? "").trim().length !== m[0].trim().length) return null;
	return `${m[1]}-${m[2]}${m[3] ?? ""}`.toUpperCase();
}

/** Kode di depan nama file: "4R-07 Floral Gold.png" → "4R-07". */
export function kodeFromFile(filename: string): string | null {
	const m = KODE_DEPAN.exec(filename);
	return m ? `${m[1]}-${m[2]}${m[3] ?? ""}`.toUpperCase() : null;
}

/**
 * Label template yang dilihat klien. Nama internal template sering nama klien
 * lama ("Wulan & Bimo") — jangan dipajang ke klien lain (privasi). Pakai kode
 * katalog kalau sudah ada, kalau belum "Template 3 · 4R" (urutan katalog).
 * Angka sengaja di depan ukuran: "4R 03" yang diketik ulang klien akan dibaca
 * bot sebagai kode katalog 4R-03 (DR-088) padahal bukan.
 */
export function labelKlien(
	t: { kode?: string | null; frame_size: string },
	urut: number,
): string {
	if (t.kode) return t.kode;
	const uk = t.frame_size === "polaroid" ? "Polaroid" : t.frame_size;
	return `Template ${urut} · ${uk}`;
}

/** Ukuran frame dari awalan kode (2R/4R/PL). */
export function ukuranKode(kode: string): "2R" | "4R" | "polaroid" {
	return kode.startsWith("PL") ? "polaroid" : (kode.slice(0, 2) as "2R" | "4R");
}

/**
 * Nama template dari nama file PNG: "floral-gold_4R (2).png" → "Floral Gold".
 * Kata ukuran (4R/2R/polaroid/1200x1800) dibuang karena ukurannya sudah
 * terbaca otomatis dari gambarnya.
 */
export function nameFromFile(filename: string): string {
	const cleaned = filename
		.replace(/\.[a-z0-9]+$/i, "")
		.replace(KODE_DEPAN, " ")
		.replace(/\(\d+\)/g, " ")
		.replace(/[_\-.]+/g, " ")
		.replace(
			/\b(\d{3,5}\s*[x×]\s*\d{3,5}|4r|2r|polaroid|strip|final|copy|salinan)\b/gi,
			" ",
		)
		.replace(/\s+/g, " ")
		.trim();
	// Huruf kecil semua → kapital tiap kata; campuran → biarkan apa adanya.
	const titled =
		cleaned === cleaned.toLowerCase()
			? cleaned.replace(/(^|\s)(\p{L})/gu, (_, s, c) => s + c.toUpperCase())
			: cleaned;
	return titled.length >= 2 ? titled.slice(0, 80) : "Template";
}

/** Gambar template untuk klien: versi berisi foto acara asli kalau ada, selain itu frame kosong. */
export const shownPath = (t: {
	preview_path?: unknown;
	preview_filled_path?: unknown;
}): string | null =>
	((t.preview_filled_path as string | null) ??
		(t.preview_path as string | null) ??
		null) as string | null;
