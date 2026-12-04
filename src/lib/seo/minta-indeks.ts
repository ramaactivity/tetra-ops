/**
 * Minta Google mampir (pola Tiska Ops D-249 / Atapura Ops).
 * Daftar halaman = sitemap website (artikel baru otomatis ikut), status Google = cek harian URL Inspection
 * (seo_checks kind 'indeks'), tanda "sudah diminta" = tabel website_index_requests. Klik "Minta pengindeksan"
 * tetap manual di Search Console — Google tidak menyediakan API itu untuk situs biasa.
 */
import { nilaiHalaman } from "./seo";

/** Jatah "Minta pengindeksan" Search Console per properti per hari. Google tidak mengumumkan angkanya; ±10 dari pengalaman. */
export const JATAH_HARIAN = 10;

export type StatusGoogle = {
	status: "di_google" | "belum" | "masalah";
	keterangan: string;
};
export type HalamanIndeks = {
	path: string;
	diminta?: string;
	google?: StatusGoogle;
};

/** coverageState Search Console (ID atau EN) → kalimat pendek. Yang tidak dikenal ditampilkan apa adanya. */
const KETERANGAN: Record<string, string> = {
	"Dikirim dan diindeks": "Sudah di Google",
	"Diindeks, tidak dikirim di peta situs": "Sudah di Google",
	"URL tidak dikenali oleh Google": "Google belum tahu halaman ini",
	"Ditemukan - saat ini tidak diindeks":
		"Sudah ditemukan Google, belum dimasukkan",
	"Di-crawl - saat ini tidak diindeks":
		"Sudah dikunjungi Google, belum dimasukkan",
	"Halaman dengan pengalihan":
		"Halaman pengalihan (wajar, tidak perlu diminta)",
	"Submitted and indexed": "Sudah di Google",
	"Indexed, not submitted in sitemap": "Sudah di Google",
	"URL is unknown to Google": "Google belum tahu halaman ini",
	"Discovered - currently not indexed":
		"Sudah ditemukan Google, belum dimasukkan",
	"Crawled - currently not indexed":
		"Sudah dikunjungi Google, belum dimasukkan",
	"Page with redirect": "Halaman pengalihan (wajar, tidak perlu diminta)",
	"Duplicate without user-selected canonical":
		"Dianggap kembar dengan halaman lain",
	"Alternate page with proper canonical tag":
		"Versi lain dari halaman utama (wajar)",
};

/** Satu baris cek indeks → status. verdict PASS = di Google, FAIL = ada masalah, selain itu = belum. */
export function statusGoogle(
	ok: boolean | null,
	verdict: string | undefined,
	note: string | null,
): StatusGoogle {
	const keterangan = (note && KETERANGAN[note]) ?? note ?? "Belum di Google";
	if (ok) return { status: "di_google", keterangan };
	return { status: verdict === "FAIL" ? "masalah" : "belum", keterangan };
}

/**
 * Antrean = belum diminta DAN belum di Google, urut kepentingan (nilaiHalaman, seri = urutan sitemap).
 * Selesai = sudah diminta atau sudah di Google: yang diminta tapi belum masuk Google di atas, lalu terbaru diminta.
 * Halaman pengalihan / versi lain tidak pernah masuk antrean (Google memang tidak mengindeksnya).
 */
export function susunIndeks(
	paths: string[],
	diminta: Map<string, string>,
	google: Map<string, StatusGoogle>,
) {
	const semua: HalamanIndeks[] = paths
		.map((path, i) => ({ path, i, bobot: nilaiHalaman(path) }))
		.sort((a, b) => b.bobot - a.bobot || a.i - b.i)
		.map(({ path }) => ({
			path,
			diminta: diminta.get(path),
			google: google.get(path),
		}));
	const diGoogle = (h: HalamanIndeks) => h.google?.status === "di_google";
	const wajar = (h: HalamanIndeks) =>
		/pengalihan|Versi lain/.test(h.google?.keterangan ?? "");
	return {
		belum: semua.filter((h) => !h.diminta && !diGoogle(h) && !wajar(h)),
		selesai: semua
			.filter((h) => h.diminta || diGoogle(h))
			.sort(
				(a, b) =>
					Number(diGoogle(a)) - Number(diGoogle(b)) ||
					(b.diminta ?? "").localeCompare(a.diminta ?? ""),
			),
		diGoogle: semua.filter(diGoogle).length,
	};
}

/** Awal hari WIB (00.00 +07:00) untuk "YYYY-MM-DD" — batas jatah harian. */
export const awalHariWib = (hari: string) => new Date(`${hari}T00:00:00+07:00`);
