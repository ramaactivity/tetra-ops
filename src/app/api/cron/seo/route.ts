import { NextResponse } from "next/server";
import { isAuthorizedCron } from "@/lib/cron-auth";
import {
	ambilArtikelWebsite,
	domainKita,
	halamanDiBing,
	inspeksiUrl,
	kirimUlangSitemap,
	kunciGsc,
	MAKS_SUSULAN_AI,
	pathDariSitemap,
	ringkasSerp,
	SITUS,
	sumberDariAi,
	susunKataKunci,
	tokenGsc,
} from "@/lib/seo/seo";
import { createAdminClient } from "@/lib/supabase/admin";

/* ==========================================================================
   PANTAU SEO & GEO tetraphoto.com (pola Tiska Ops D-248). Cron Vercel 06.45 WIB (vercel.json), dijaga CRON_SECRET.
     tiap hari : cek teknis situs (gratis) + status indeks tiap halaman sitemap (Search Console, bila GSC_SA_KEY ada)
     tiap Senin: peringkat Google.co.id dari Jakarta + AI Overview (SerpApi, bila SERPAPI_KEY ada) — juga bila
                 putaran terakhir sudah > 6 hari atau dipanggil dengan ?peringkat=1
   Semua hasil satu putaran berbagi checked_at; ditulis ke seo_checks, dibaca halaman Website → SEO & GEO.
   Bagian yang kuncinya belum diisi ditulis sebagai baris teknis ok=false ("Belum tersambung"), tidak dilewati diam-diam.
   ========================================================================== */

export const dynamic = "force-dynamic";
export const maxDuration = 300;

type Baris = {
	kind: "teknis" | "indeks" | "peringkat";
	query: string;
	position?: number | null;
	found_url?: string | null;
	ai_overview?: boolean | null;
	ai_cited?: boolean | null;
	ok?: boolean | null;
	detail?: object;
	note?: string | null;
};

const ambil = async (url: string, opsi: RequestInit = {}) => {
	try {
		const res = await fetch(url, {
			redirect: "follow",
			signal: AbortSignal.timeout(40_000),
			headers: { "user-agent": "TetraOpsPantau/1.0" },
			cache: "no-store",
			...opsi,
		});
		return { ok: res.ok, status: res.status, teks: await res.text() };
	} catch (e) {
		return {
			ok: false,
			status: 0,
			teks: String((e as Error)?.message ?? e),
		};
	}
};

/** Jalankan tugas paralel dengan batas jumlah sekaligus. */
async function berbatas<T, H>(
	daftar: T[],
	n: number,
	kerja: (x: T) => Promise<H>,
): Promise<H[]> {
	const hasil: H[] = new Array(daftar.length);
	let i = 0;
	await Promise.all(
		Array.from({ length: Math.min(n, daftar.length) }, async () => {
			while (i < daftar.length) {
				const k = i++;
				hasil[k] = await kerja(daftar[k]);
			}
		}),
	);
	return hasil;
}

export async function GET(request: Request) {
	if (!isAuthorizedCron(request))
		return new NextResponse("Tidak ada akses.", { status: 401 });
	const db = createAdminClient();
	const sekarang = new Date();
	const baris: Baris[] = [];
	const catat = (b: Baris) => baris.push(b);

	// ── Teknis (gratis) ────────────────────────────────────────────────────────
	const [beranda, robots, peta, llms] = await Promise.all([
		ambil(`${SITUS}/`),
		ambil(`${SITUS}/robots.txt`),
		ambil(`${SITUS}/sitemap.xml`),
		ambil(`${SITUS}/llms.txt`),
	]);
	catat({
		kind: "teknis",
		query: "Website bisa dibuka",
		ok: beranda.ok,
		note: beranda.ok
			? "tetraphoto.com terbuka normal."
			: `Tidak bisa dibuka (${beranda.status || "galat"}).`,
	});
	const dikunci = /^Disallow:\s*\/\s*$/im.test(robots.teks);
	const noindex = /<meta[^>]+name=["']robots["'][^>]+noindex/i.test(
		beranda.teks,
	);
	catat({
		kind: "teknis",
		query: "Boleh diindeks Google",
		ok: robots.ok && beranda.ok && !dikunci && !noindex,
		note:
			dikunci || noindex
				? "Situs sedang dikunci dari Google (robots.txt atau meta noindex). Peringkat tidak akan naik."
				: "Google dan mesin AI boleh membaca situs.",
		detail: { dikunci, noindex },
	});
	const paths = peta.ok ? [...new Set(pathDariSitemap(peta.teks))] : [];
	catat({
		kind: "teknis",
		query: "Peta situs (sitemap)",
		ok: paths.length > 0,
		note: paths.length
			? `${paths.length} halaman terdaftar.`
			: "Sitemap tidak terbaca.",
		detail: { jumlah: paths.length },
	});
	catat({
		kind: "teknis",
		query: "Ringkasan untuk AI (llms.txt)",
		ok: llms.ok && llms.teks.length > 200,
		note: llms.ok
			? "Tersedia untuk ChatGPT, Perplexity, dan mesin AI lain."
			: "Tidak bisa dibuka.",
	});

	const psiKey = process.env.PSI_KEY;
	const psi = await ambil(
		`https://www.googleapis.com/pagespeedonline/v5/runPagespeed?url=${encodeURIComponent(`${SITUS}/`)}&strategy=mobile&category=performance${psiKey ? `&key=${psiKey}` : ""}`,
	);
	if (psi.ok) {
		const j = JSON.parse(psi.teks);
		const skor = Math.round(
			(j.lighthouseResult?.categories?.performance?.score ?? 0) * 100,
		);
		const lcp = String(
			j.lighthouseResult?.audits?.["largest-contentful-paint"]?.displayValue ??
				"?",
		)
			.replace(".", ",")
			.replace(/\s*s$/, " detik");
		catat({
			kind: "teknis",
			query: "Kecepatan di HP (PageSpeed)",
			ok: skor >= 70,
			note: `Skor ${skor} dari 100; gambar/teks utama tampil dalam ${lcp} (uji lab Google, HP).`,
			detail: { skor, lcp },
		});
	} else {
		catat({
			kind: "teknis",
			query: "Kecepatan di HP (PageSpeed)",
			ok: null,
			note: `Belum terukur (PageSpeed menjawab ${psi.status || "galat"}${psiKey ? "" : "; tanpa PSI_KEY jatahnya sering habis"}).`,
		});
	}

	// Artikel website: menambah kata kunci + memastikan jembatan hidup.
	let keywordArtikel: string[] = [];
	try {
		const { artikel } = await ambilArtikelWebsite();
		keywordArtikel = artikel
			.filter((a) => a.keadaan === "tayang")
			.map((a) => a.keyword);
		catat({
			kind: "teknis",
			query: "Tersambung ke artikel website",
			ok: true,
			note: `${artikel.length} artikel terbaca (${keywordArtikel.length} sudah tayang).`,
		});
	} catch (e) {
		catat({
			kind: "teknis",
			query: "Tersambung ke artikel website",
			ok: false,
			note: `Belum tersambung: ${(e as Error).message}.`,
		});
	}

	// ── Indeks Google (Search Console) ─────────────────────────────────────────
	let gsc: ReturnType<typeof kunciGsc> = null;
	try {
		gsc = kunciGsc();
	} catch (e) {
		catat({
			kind: "teknis",
			query: "Search Console",
			ok: false,
			note: `Kunci tidak terbaca: ${(e as Error).message}.`,
		});
	}
	if (!gsc) {
		if (!baris.some((b) => b.query === "Search Console"))
			catat({
				kind: "teknis",
				query: "Search Console",
				ok: false,
				note: "Belum tersambung (GSC_SA_KEY kosong).",
			});
	} else if (paths.length) {
		try {
			const token = await tokenGsc(gsc);
			const galat: string[] = [];
			const hasil = await berbatas(paths, 5, async (p) => {
				try {
					const h = await inspeksiUrl(token, SITUS + p);
					return {
						kind: "indeks" as const,
						query: p,
						ok: h.verdict === "PASS",
						note: h.coverageState,
						detail: { verdict: h.verdict, lastCrawlTime: h.lastCrawlTime },
					};
				} catch (e) {
					galat.push(`${p}: ${(e as Error).message}`);
					return null;
				}
			});
			const sukses = hasil.filter((h): h is NonNullable<typeof h> => !!h);
			// Semua gagal = izin dicabut / kunci salah — jangan simpan putaran kosong yang terlihat beres.
			sukses.forEach(catat);
			// Halaman yang belum pernah dikunjungi Google → kirim ulang sitemap (aman diulang tiap hari).
			// Baris selalu ditulis supaya dashboard tidak menampilkan hasil kemarin.
			const belumDikenal = sukses.filter(
				(s) => !s.ok && !s.detail.lastCrawlTime,
			);
			if (!belumDikenal.length)
				catat({
					kind: "teknis",
					query: "Kirim ulang sitemap",
					ok: true,
					note: "Semua halaman sudah dikenal Google, tidak perlu kirim ulang.",
				});
			else
				try {
					await kirimUlangSitemap(token);
					catat({
						kind: "teknis",
						query: "Kirim ulang sitemap",
						ok: true,
						note: `${belumDikenal.length} halaman belum pernah dikunjungi Google; sitemap sudah dikirim ulang otomatis.`,
					});
				} catch (e) {
					catat({
						kind: "teknis",
						query: "Kirim ulang sitemap",
						ok: false,
						note: `${belumDikenal.length} halaman belum dikenal Google, tapi ${(e as Error).message}.`,
					});
				}
			catat({
				kind: "teknis",
				query: "Search Console",
				ok: sukses.length > 0,
				note: sukses.length
					? `${sukses.filter((s) => s.ok).length} dari ${sukses.length} halaman sudah ada di Google.`
					: `Semua cek gagal: ${galat[0] ?? "?"}`,
			});
		} catch (e) {
			catat({
				kind: "teknis",
				query: "Search Console",
				ok: false,
				note: (e as Error).message,
			});
		}
	}

	// ── Bing (sumber ChatGPT Search & Copilot) ─────────────────────────────────
	const kunciBing = process.env.BING_WEBMASTER_KEY;
	if (!kunciBing)
		catat({
			kind: "teknis",
			query: "Bing (ChatGPT & Copilot)",
			ok: false,
			note: "Belum tersambung (BING_WEBMASTER_KEY kosong).",
		});
	else
		try {
			const b = await halamanDiBing(kunciBing);
			// ponytail: ambang 80% dari jumlah halaman sitemap; InIndex Bing bisa ikut menghitung URL di luar sitemap.
			catat({
				kind: "teknis",
				query: "Bing (ChatGPT & Copilot)",
				ok: b.diIndeks >= paths.length * 0.8,
				note: `${b.diIndeks} dari ${paths.length} halaman ada di indeks Bing; ${b.dirayapi} halaman dikunjungi kemarin.`,
			});
		} catch (e) {
			catat({
				kind: "teknis",
				query: "Bing (ChatGPT & Copilot)",
				ok: false,
				note: (e as Error).message,
			});
		}

	// ── Peringkat + AI Overview (SerpApi) ──────────────────────────────────────
	const serp = process.env.SERPAPI_KEY;
	const senin =
		new Intl.DateTimeFormat("en-US", {
			weekday: "short",
			timeZone: "Asia/Jakarta",
		}).format(sekarang) === "Mon";
	const { data: terakhir, error: galatTerakhir } = await db
		.from("seo_checks")
		.select("checked_at")
		.eq("kind", "peringkat")
		.order("checked_at", { ascending: false })
		.limit(1)
		.maybeSingle();
	if (galatTerakhir)
		return NextResponse.json(
			{ ok: false, error: galatTerakhir.message },
			{ status: 500 },
		);
	const basi =
		!terakhir ||
		sekarang.getTime() - new Date(terakhir.checked_at).getTime() >
			6 * 86_400_000;
	const paksa = new URL(request.url).searchParams.get("peringkat") === "1";
	const kataKunci = susunKataKunci(keywordArtikel);
	let alasan: string | null = null;
	let jatahSusulan = MAKS_SUSULAN_AI;
	if (!serp) alasan = "Belum tersambung (SERPAPI_KEY kosong).";
	else if (!(senin || basi || paksa)) alasan = "skip";
	else {
		const akun = await ambil(
			`https://serpapi.com/account.json?api_key=${serp}`,
		);
		const sisa = akun.ok
			? (JSON.parse(akun.teks).total_searches_left as number | undefined)
			: undefined;
		if (!akun.ok)
			alasan = `Akun SerpApi tidak terbaca (${akun.status}); cek kuncinya.`;
		else if (typeof sisa === "number" && sisa < kataKunci.length)
			alasan = `Sisa jatah SerpApi ${sisa}, kurang dari ${kataKunci.length} kata kunci; dicoba lagi setelah jatah terisi.`;
		if (typeof sisa === "number")
			jatahSusulan = Math.max(
				0,
				Math.min(MAKS_SUSULAN_AI, sisa - kataKunci.length),
			);
	}
	if (alasan !== "skip") {
		catat({
			kind: "teknis",
			query: "Pantau peringkat Google",
			ok: !alasan,
			note:
				alasan ??
				`${kataKunci.length} kata kunci dicek dari Jakarta (google.co.id).`,
		});
	}
	if (!alasan && serp) {
		let susulan = 0;
		const hasil = await berbatas(kataKunci, 4, async ({ q, kelompok }) => {
			const p = new URLSearchParams({
				engine: "google",
				q,
				location: "Jakarta,Jakarta,Indonesia",
				google_domain: "google.co.id",
				gl: "id",
				hl: "id",
				api_key: serp,
			});
			const r = await ambil(`https://serpapi.com/search.json?${p}`);
			if (!r.ok)
				return {
					kind: "peringkat" as const,
					query: q,
					note: `Gagal dicek (${r.status}).`,
					detail: { kelompok },
				};
			const h = ringkasSerp(JSON.parse(r.teks));
			if (h.tokenAi && susulan < jatahSusulan) {
				susulan++;
				const s = await ambil(
					`https://serpapi.com/search.json?${new URLSearchParams({ engine: "google_ai_overview", page_token: h.tokenAi, api_key: serp })}`,
				);
				if (s.ok) {
					h.sumberAi = sumberDariAi(JSON.parse(s.teks).ai_overview);
					h.aiCited = h.sumberAi.some(domainKita);
				}
			}
			return {
				kind: "peringkat" as const,
				query: q,
				position: h.position,
				found_url: h.foundUrl,
				ai_overview: h.aiOverview,
				ai_cited: h.aiCited,
				detail: { kelompok, atas: h.atas, sumberAi: h.sumberAi },
			};
		});
		hasil.forEach(catat);
	}

	const { error } = await db.from("seo_checks").insert(
		baris.map((b) => ({
			checked_at: sekarang.toISOString(),
			kind: b.kind,
			query: b.query,
			position: b.position ?? null,
			found_url: b.found_url ?? null,
			ai_overview: b.ai_overview ?? null,
			ai_cited: b.ai_cited ?? null,
			ok: b.ok ?? null,
			detail: b.detail ?? null,
			note: b.note ?? null,
		})),
	);
	if (error)
		return NextResponse.json(
			{ ok: false, error: error.message },
			{ status: 500 },
		);

	const hitung = (k: Baris["kind"]) => baris.filter((b) => b.kind === k).length;
	return NextResponse.json({
		ok: true,
		teknis: hitung("teknis"),
		indeks: hitung("indeks"),
		peringkat: hitung("peringkat"),
	});
}
