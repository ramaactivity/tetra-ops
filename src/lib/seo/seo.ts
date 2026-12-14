/**
 * Pantau SEO & GEO website tetraphoto.com. Diadaptasi dari Tiska Ops (lib/seo.ts, D-248) dan Atapura Ops.
 *
 * Sumber data:
 *  - SerpApi (SERPAPI_KEY, gratis 250 cek/bulan): peringkat Google.co.id dari Jakarta + AI Overview (GEO).
 *  - Search Console lewat service account (GSC_SA_KEY): status indeks per halaman + kata kunci/klik/tayangan asli.
 *  - Jembatan website (WEBSITE_OPS_SECRET = OPS_SECRET di project Vercel website): daftar artikel (/api/artikel).
 * Fungsi murni dites di seo.test.ts; fungsi jaringan menerima `ambil` (fetch) supaya bisa diganti.
 */
import { JWT } from "google-auth-library";

export const SITUS = "https://tetraphoto.com";
export const DOMAIN_KITA = ["tetraphoto.com"] as const;
export const PROPERTI_GSC = "sc-domain:tetraphoto.com";

export type KelompokKataKunci = "Inti" | "Lokal" | "Artikel" | "Pertanyaan AI";

/**
 * Kata kunci tetap (riset Google autocomplete Sep & Des 2026). Keyword tiap artikel yang sudah tayang ditambahkan
 * otomatis dari website (kelompok "Artikel"), dibatasi BATAS_KATA_KUNCI supaya jatah SerpApi gratis cukup:
 * 30 × ±4,3 minggu ≈ 129 cek + susulan AI Overview ≤ 10/minggu, di bawah 250/bulan.
 */
export const KATA_KUNCI: { q: string; kelompok: KelompokKataKunci }[] = [
	{ q: "tetra photobooth", kelompok: "Inti" },
	{ q: "sewa photobooth bogor", kelompok: "Inti" },
	{ q: "sewa photobooth jakarta", kelompok: "Inti" },
	{ q: "harga sewa photobooth", kelompok: "Inti" },
	{ q: "photobooth wedding bogor", kelompok: "Inti" },
	{ q: "photobooth wedding jakarta", kelompok: "Inti" },
	{ q: "sewa photobooth wisuda", kelompok: "Inti" },
	{ q: "sewa 360 photobooth jakarta", kelompok: "Inti" },
	{ q: "sewa photobooth depok", kelompok: "Lokal" },
	{ q: "sewa photobooth tangerang", kelompok: "Lokal" },
	{ q: "sewa photobooth bekasi", kelompok: "Lokal" },
	{ q: "sewa photobooth cibubur", kelompok: "Lokal" },
	{ q: "sewa photobooth jakarta selatan", kelompok: "Lokal" },
	{ q: "sewa photobooth jakarta timur", kelompok: "Lokal" },
	{ q: "sewa photobooth sentul", kelompok: "Lokal" },
	{ q: "rekomendasi photobooth wedding jakarta", kelompok: "Pertanyaan AI" },
	{ q: "vendor photobooth bogor yang bagus", kelompok: "Pertanyaan AI" },
	{ q: "berapa harga sewa photobooth", kelompok: "Pertanyaan AI" },
];
export const BATAS_KATA_KUNCI = 30;
export const MAKS_SUSULAN_AI = 10;

/** Gabung kata kunci tetap + keyword artikel tayang (tanpa ganda, maksimal BATAS_KATA_KUNCI). */
export function susunKataKunci(keywordArtikel: string[]) {
	const ada = new Set(KATA_KUNCI.map((k) => k.q));
	const tambahan = [
		...new Set(
			keywordArtikel
				.map((k) => k.trim().toLowerCase())
				.filter((k) => k && !ada.has(k)),
		),
	].map((q) => ({ q, kelompok: "Artikel" as const }));
	return [...KATA_KUNCI, ...tambahan].slice(0, BATAS_KATA_KUNCI);
}

// ─── Hasil SerpApi ───────────────────────────────────────────────────────────

/** Domain tanpa "www." ("https://www.detik.com/x" → "detik.com"); null bila bukan URL. */
export function domainDari(url: string | undefined | null): string | null {
	if (!url) return null;
	try {
		return new URL(url).hostname.replace(/^www\./, "").toLowerCase();
	} catch {
		return null;
	}
}
export const domainKita = (d: string | null) =>
	!!d && DOMAIN_KITA.some((k) => d === k || d.endsWith(`.${k}`));
export const domainGoogle = (d: string | null) =>
	!!d && /(^|\.)google\.[a-z.]+$/.test(d);

/** Domain asli satu hasil organik (link pengalihan Google dibuka lewat displayed_link; video → youtube.com). */
export function domainAsli(o: {
	link?: string;
	displayed_link?: string;
	source?: string;
}): string | null {
	const d = domainDari(o.link);
	if (d && !domainGoogle(d)) return d;
	const tampil = o.displayed_link?.trim().split(/\s/)[0];
	const t = tampil
		? domainDari(/^https?:\/\//.test(tampil) ? tampil : `https://${tampil}`)
		: null;
	if (t && /^[a-z0-9.-]+\.[a-z]{2,}$/.test(t) && !domainGoogle(t)) return t;
	return /^youtube/i.test(o.source ?? "") ? "youtube.com" : null;
}

/** Marketplace, media sosial & direktori diberi label supaya pesaing photobooth tidak tenggelam. */
const BUKAN_PESAING = [
	"tokopedia.com",
	"shopee.co.id",
	"bukalapak.com",
	"lazada.co.id",
	"blibli.com",
	"carousell.co.id",
	"olx.co.id",
	"youtube.com",
	"facebook.com",
	"instagram.com",
	"tiktok.com",
	"pinterest.com",
	"linkedin.com",
	"bridestory.com",
	"weddingku.com",
	"weddingmarket.com",
	"thebridedept.com",
];
export const jenisDomain = (d: string) =>
	BUKAN_PESAING.some((m) => d === m || d.endsWith(`.${m}`))
		? "platform"
		: "situs";

export type HasilPeringkat = {
	position: number | null;
	foundUrl: string | null;
	aiOverview: boolean;
	aiCited: boolean | null;
	tokenAi: string | null;
	atas: { p: number; domain: string; judul: string; url: string }[];
	sumberAi: string[];
};

type OrganikSerp = {
	position?: number;
	link?: string;
	title?: string;
	displayed_link?: string;
	source?: string;
};
type AiSerp =
	| { references?: { link?: string }[]; page_token?: string; error?: string }
	| undefined;

export function ringkasSerp(j: {
	organic_results?: OrganikSerp[];
	ai_overview?: AiSerp;
}): HasilPeringkat {
	const organik = (j.organic_results ?? [])
		.filter((o) => o.link)
		.map((o) => ({ ...o, domain: domainAsli(o) }));
	const kita = organik.find((o) => domainKita(o.domain));
	const ai = j.ai_overview;
	const sumberAi = sumberDariAi(ai);
	return {
		position: kita?.position ?? null,
		foundUrl: kita?.link ?? null,
		aiOverview: !!ai && !ai.error,
		aiCited:
			ai && !ai.error && !ai.page_token ? sumberAi.some(domainKita) : null,
		tokenAi: ai?.page_token ?? null,
		atas: organik.slice(0, 10).map((o, i) => ({
			p: o.position ?? i + 1,
			domain: o.domain ?? "",
			judul: o.title ?? "",
			url: o.link as string,
		})),
		sumberAi,
	};
}

export function sumberDariAi(ai: AiSerp): string[] {
	return [
		...new Set(
			(ai?.references ?? [])
				.map((r) => domainDari(r.link))
				.filter((d): d is string => !!d && !domainGoogle(d)),
		),
	];
}

/** Pesaing yang paling sering muncul di 10 teratas (situs kita tidak dihitung). */
export function ringkasPesaing(
	daftar: { atas: { p: number; domain: string }[]; sumberAi: string[] }[],
) {
	const peta = new Map<
		string,
		{ domain: string; muncul: number; terbaik: number; dikutipAi: number }
	>();
	const ambil = (d: string) =>
		peta.get(d) ?? { domain: d, muncul: 0, terbaik: 99, dikutipAi: 0 };
	for (const k of daftar) {
		for (const d of new Set(k.atas.map((a) => a.domain))) {
			if (!d || domainKita(d) || domainGoogle(d)) continue;
			const p = Math.min(
				...k.atas.filter((a) => a.domain === d).map((a) => a.p),
			);
			const x = ambil(d);
			peta.set(d, {
				...x,
				muncul: x.muncul + 1,
				terbaik: Math.min(x.terbaik, p),
			});
		}
		for (const d of k.sumberAi) {
			if (domainKita(d) || domainGoogle(d)) continue;
			const x = ambil(d);
			peta.set(d, { ...x, dikutipAi: x.dikutipAi + 1 });
		}
	}
	return [...peta.values()].sort(
		(a, b) =>
			b.muncul - a.muncul || b.dikutipAi - a.dikutipAi || a.terbaik - b.terbaik,
	);
}

/** "naik 3" / "turun 2" / "baru masuk" / "keluar 10 besar" / null (tetap / tak ada data). */
export function gerak(
	sekarang: number | null,
	sebelum: number | null | undefined,
): string | null {
	if (sebelum === undefined) return null;
	if (sekarang && !sebelum) return "baru masuk";
	if (!sekarang && sebelum) return "keluar 10 besar";
	if (!sekarang || !sebelum || sekarang === sebelum) return null;
	return sekarang < sebelum
		? `naik ${sebelum - sekarang}`
		: `turun ${sekarang - sebelum}`;
}

// ─── Search Console (service account) ─────────────────────────────────────────

type KunciSa = { client_email: string; private_key: string };

/** GSC_SA_KEY: isi file JSON apa adanya, atau base64 satu baris. Null bila belum diisi. */
export function kunciGsc(isi = process.env.GSC_SA_KEY): KunciSa | null {
	if (!isi?.trim()) return null;
	const teks = isi.trim().startsWith("{")
		? isi
		: Buffer.from(isi, "base64").toString("utf8");
	const k = JSON.parse(teks) as KunciSa;
	if (!k.client_email || !k.private_key)
		throw new Error("GSC_SA_KEY bukan kunci service account");
	return k;
}

export async function tokenGsc(k: KunciSa): Promise<string> {
	const klien = new JWT({
		email: k.client_email,
		key: k.private_key,
		// Penuh (bukan .readonly) karena cron juga mengirim ulang sitemap; SA = pengguna penuh properti.
		scopes: ["https://www.googleapis.com/auth/webmasters"],
	});
	const { access_token } = await klien.authorize();
	if (!access_token) throw new Error("token Google kosong");
	return access_token;
}

/** Kirim ulang sitemap ke Search Console. Dipakai saat ada halaman yang belum pernah
 *  dikunjungi Google: sitemap baru dibaca Google beberapa hari sekali, jadi artikel baru
 *  bisa berhari-hari "tidak dikenal" (kejadian 11–14 Des 2026: 35 artikel). */
export async function kirimUlangSitemap(
	token: string,
	ambil: typeof fetch = fetch,
): Promise<void> {
	const r = await ambil(
		`https://www.googleapis.com/webmasters/v3/sites/${encodeURIComponent(PROPERTI_GSC)}/sitemaps/${encodeURIComponent(`${SITUS}/sitemap.xml`)}`,
		{ method: "PUT", headers: { authorization: `Bearer ${token}` } },
	);
	if (!r.ok) throw new Error(`kirim ulang sitemap gagal (HTTP ${r.status})`);
}

/** Jumlah halaman tetraphoto.com di indeks Bing (data harian terbaru Bing Webmaster).
 *  Bing = sumber ChatGPT Search & Copilot, jadi ini ukuran jalur GEO. */
export async function halamanDiBing(
	kunci: string,
	ambil: typeof fetch = fetch,
): Promise<{ diIndeks: number; dirayapi: number }> {
	const r = await ambil(
		`https://ssl.bing.com/webmaster/api.svc/json/GetCrawlStats?siteUrl=${encodeURIComponent(`${SITUS}/`)}&apikey=${encodeURIComponent(kunci)}`,
	);
	if (!r.ok) throw new Error(`Bing menjawab HTTP ${r.status}`);
	const d =
		((await r.json()) as { d?: { InIndex: number; CrawledPages: number }[] })
			.d ?? [];
	const akhir = d.at(-1);
	if (!akhir) throw new Error("Bing belum punya data situs ini");
	return { diIndeks: akhir.InIndex, dirayapi: akhir.CrawledPages };
}

export type HasilInspeksi = {
	verdict: string;
	coverageState: string | null;
	lastCrawlTime: string | null;
};

export async function inspeksiUrl(
	token: string,
	url: string,
	ambil: typeof fetch = fetch,
): Promise<HasilInspeksi> {
	const r = await ambil(
		"https://searchconsole.googleapis.com/v1/urlInspection/index:inspect",
		{
			method: "POST",
			headers: {
				authorization: `Bearer ${token}`,
				"content-type": "application/json",
			},
			body: JSON.stringify({
				inspectionUrl: url,
				siteUrl: PROPERTI_GSC,
				languageCode: "id",
			}),
		},
	);
	const j = (await r.json()) as {
		inspectionResult?: {
			indexStatusResult?: {
				verdict?: string;
				coverageState?: string;
				lastCrawlTime?: string;
			};
		};
		error?: { message?: string };
	};
	if (!r.ok)
		throw new Error(`inspeksi ${url} gagal: ${j.error?.message ?? r.status}`);
	const s = j.inspectionResult?.indexStatusResult ?? {};
	return {
		verdict: s.verdict ?? "VERDICT_UNSPECIFIED",
		coverageState: s.coverageState ?? null,
		lastCrawlTime: s.lastCrawlTime ?? null,
	};
}

export type BarisPencarian = {
	kunci: string;
	klik: number;
	tayang: number;
	posisi: number;
};

const urlAnalitik = `https://searchconsole.googleapis.com/webmasters/v3/sites/${encodeURIComponent(PROPERTI_GSC)}/searchAnalytics/query`;

/** Search Analytics: klik, tayangan, posisi rata-rata per dimensi (query/page) pada rentang tanggal. */
export async function kinerjaPencarian(
	token: string,
	opsi: {
		mulai: string;
		sampai: string;
		dimensi: "query" | "page";
		baris?: number;
	},
	ambil: typeof fetch = fetch,
): Promise<BarisPencarian[]> {
	const r = await ambil(urlAnalitik, {
		method: "POST",
		headers: {
			authorization: `Bearer ${token}`,
			"content-type": "application/json",
		},
		body: JSON.stringify({
			startDate: opsi.mulai,
			endDate: opsi.sampai,
			dimensions: [opsi.dimensi],
			rowLimit: opsi.baris ?? 25,
		}),
	});
	const j = (await r.json()) as {
		rows?: {
			keys: string[];
			clicks: number;
			impressions: number;
			position: number;
		}[];
		error?: { message?: string };
	};
	if (!r.ok)
		throw new Error(`Search Console menolak: ${j.error?.message ?? r.status}`);
	return (j.rows ?? []).map((b) => ({
		kunci: b.keys[0],
		klik: b.clicks,
		tayang: b.impressions,
		posisi: b.position,
	}));
}

/** Total klik/tayangan/posisi untuk satu rentang (tanpa dimensi). */
export async function totalPencarian(
	token: string,
	mulai: string,
	sampai: string,
	ambil: typeof fetch = fetch,
) {
	const r = await ambil(urlAnalitik, {
		method: "POST",
		headers: {
			authorization: `Bearer ${token}`,
			"content-type": "application/json",
		},
		body: JSON.stringify({ startDate: mulai, endDate: sampai }),
	});
	const j = (await r.json()) as {
		rows?: { clicks: number; impressions: number; position: number }[];
		error?: { message?: string };
	};
	if (!r.ok)
		throw new Error(`Search Console menolak: ${j.error?.message ?? r.status}`);
	const b = j.rows?.[0];
	return {
		klik: b?.clicks ?? 0,
		tayang: b?.impressions ?? 0,
		posisi: b?.position ?? null,
	};
}

/** Rentang 28 hari terakhir yang datanya sudah lengkap (Search Console tertinggal ±3 hari) + 28 hari sebelumnya. */
export function rentang28(hariIni: string) {
	const geser = (s: string, n: number) =>
		new Date(Date.parse(`${s}T00:00:00Z`) + n * 86_400_000)
			.toISOString()
			.slice(0, 10);
	const sampai = geser(hariIni, -3);
	const mulai = geser(sampai, -27);
	return {
		mulai,
		sampai,
		mulaiLalu: geser(mulai, -28),
		sampaiLalu: geser(mulai, -1),
	};
}

export const hariIniWib = () =>
	new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jakarta" }).format(
		new Date(),
	);

/** Urutan prioritas minta indeks: beranda → harga → acara → area → artikel → sisanya → legal. */
export function nilaiHalaman(path: string): number {
	if (path === "/") return 100;
	if (path === "/harga-sewa-photobooth") return 95;
	if (path.startsWith("/photobooth/")) return 90;
	if (path.startsWith("/sewa-photobooth/")) return 85;
	if (path.startsWith("/artikel/")) return 80;
	if (path === "/artikel" || path === "/galeri") return 70;
	if (/^\/(syarat-ketentuan|kebijakan-refund|privasi)$/.test(path)) return 30;
	return 50;
}

/** Path halaman dari sitemap.xml website (satu berkas, bukan indeks). */
export function pathDariSitemap(xml: string): string[] {
	return [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map(
		(m) => m[1].replace(/^https?:\/\/[^/]+/, "") || "/",
	);
}

// ─── Jembatan website (artikel) ───────────────────────────────────────────────

export type ArtikelWebsite = {
	slug: string;
	path: string;
	judul: string;
	kategori: string;
	keyword: string;
	terbit: string;
	diperbarui: string | null;
	keadaan: "tayang" | "terjadwal";
};

export async function ambilArtikelWebsite(
	ambil: typeof fetch = fetch,
): Promise<{ hari: string; artikel: ArtikelWebsite[] }> {
	const rahasia = process.env.WEBSITE_OPS_SECRET;
	if (!rahasia) throw new Error("WEBSITE_OPS_SECRET belum diisi");
	const r = await ambil(`${SITUS}/api/artikel`, {
		headers: { "x-ops-secret": rahasia },
		cache: "no-store",
		signal: AbortSignal.timeout(15_000),
	});
	if (!r.ok) throw new Error(`website menjawab ${r.status}`);
	return (await r.json()) as { hari: string; artikel: ArtikelWebsite[] };
}
