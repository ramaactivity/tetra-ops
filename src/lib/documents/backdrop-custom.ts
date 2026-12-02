import { ID_MONTH_NAMES } from "@/lib/dates";
import { addDays } from "./types";

/**
 * Backdrop Custom & lantainya (DR-075): add-on per m², qty = luas dibulatkan ke
 * atas ke m² bulat (event_addons.quantity integer; Rama 2 Des: 3×2,4 → 8 m²).
 * Kalimat untuk klien — nama vendor tidak pernah muncul.
 */
export const BACKDROP_CUSTOM_GROUP = "backdrop_custom";
/** Nama add-on dinding (katalog). Anggota grup lain = flooring (pilih satu). */
export const BACKDROP_WALL = "Backdrop Custom";

/** Akun beban biaya vendor backdrop custom (rangka/pasang + cetak banner). */
export const BACKDROP_VENDOR_COA = "5-290";
/** Kategori Catat/kartu rekap untuk biaya itu. */
export const BACKDROP_VENDOR_CATEGORY = "vendor-backdrop";

/** Ukuran standar dinding (meter). */
export const BACKDROP_SIZES: ReadonlyArray<readonly [number, number]> = [
	[2, 2],
	[3, 2],
	[3, 3],
	[4, 3],
	[6, 3],
];

/** Kedalaman lantai bawaan bila klien hanya menyebut ukuran dinding (m). */
export const FLOOR_DEPTH_M = 2;

/** "3x3", "3 × 2,4 m", "300x240 cm" → meter. null = tak terbaca. */
export function parseUkuranM(
	raw: string | null | undefined,
): { w: number; h: number } | null {
	const m = /(\d+(?:[.,]\d+)?)\s*[x×*]\s*(\d+(?:[.,]\d+)?)\s*(cm|m)?/i.exec(
		raw ?? "",
	);
	if (!m) return null;
	const cm = m[3]?.toLowerCase() === "cm" || Number(m[1]) >= 50;
	const n = (s: string) => Number(s.replace(",", ".")) / (cm ? 100 : 1);
	const w = n(m[1]);
	const h = n(m[2]);
	return w > 0 && h > 0 && w <= 30 && h <= 30 ? { w, h } : null;
}

const fmt = (n: number) => String(Math.round(n * 100) / 100).replace(".", ",");

/** Luas ditagih (m² bulat, ke atas). */
export const luasM2 = (w: number, h: number) =>
	Math.ceil(Math.round(w * h * 100) / 100);

/** Nama baris dokumen + catatan pembulatan. */
export function ukuranLine(
	name: string,
	w: number,
	h: number,
): { name: string; qty: number; catatan: string | null } {
	const qty = luasM2(w, h);
	const exact = Math.round(w * h * 100) / 100;
	return {
		name: `${name} ${fmt(w)}×${fmt(h)} m (${qty} m²)`,
		qty,
		catatan:
			exact !== qty ? `Luas ${fmt(exact)} m², dibulatkan ke ${qty} m²` : null,
	};
}

/**
 * "Desain final paling lambat H-7" → tanggal pasti dari tanggal acara, mis.
 * "… paling lambat 3 Desember 2026" (Rama 3 Des: quotation acara mepet menulis
 * H-7 yang ternyata sudah lewat). Tanpa tanggal acara → teks katalog apa adanya.
 */
export function tenggatPasti(
	includes: readonly string[],
	eventDate: string | null | undefined,
): { includes: string[]; tenggat: string | null } {
	let tenggat: string | null = null;
	const out = includes.map((s) =>
		eventDate
			? s.replace(/paling lambat H-(\d+)\b/, (_, n: string) => {
					tenggat = addDays(eventDate, -Number(n));
					const [y, m, d] = tenggat.split("-").map(Number);
					return `paling lambat ${d} ${ID_MONTH_NAMES[m - 1]} ${y}`;
				})
			: s,
	);
	return { includes: out, tenggat };
}
