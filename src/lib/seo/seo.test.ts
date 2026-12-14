/**
 * Fungsi murni pemantau SEO & GEO (pola Tiska Ops). Jalankan: `npm test`.
 */
import assert from "node:assert/strict";
import { test } from "node:test";
import { statusGoogle, susunIndeks } from "./minta-indeks";
import {
	BATAS_KATA_KUNCI,
	domainAsli,
	gerak,
	halamanDiBing,
	KATA_KUNCI,
	nilaiHalaman,
	pathDariSitemap,
	rentang28,
	ringkasPesaing,
	ringkasSerp,
	susunKataKunci,
} from "./seo";

test("ringkasSerp: posisi Tetra, link pengalihan Google dibuka, kutipan AI terbaca", () => {
	const h = ringkasSerp({
		organic_results: [
			{
				position: 1,
				link: "https://www.google.co.id/goto?url=x",
				displayed_link: "https://www.pesaing.com › photobooth",
				title: "A",
			},
			{
				position: 2,
				link: "https://tetraphoto.com/sewa-photobooth/bogor",
				title: "Tetra",
			},
		],
		ai_overview: {
			references: [
				{ link: "https://tetraphoto.com/artikel/x" },
				{ link: "https://popbela.com/y" },
			],
		},
	});
	assert.equal(h.position, 2);
	assert.equal(h.atas[0].domain, "pesaing.com");
	assert.equal(h.aiOverview, true);
	assert.equal(h.aiCited, true);
	assert.deepEqual(h.sumberAi, ["tetraphoto.com", "popbela.com"]);
});

test("ringkasSerp: AI Overview yang butuh susulan → aiCited belum diketahui", () => {
	const h = ringkasSerp({
		organic_results: [],
		ai_overview: { page_token: "abc" },
	});
	assert.equal(h.aiCited, null);
	assert.equal(h.tokenAi, "abc");
});

test("domain video → youtube.com", () => {
	assert.equal(
		domainAsli({
			link: "https://www.google.com/x",
			displayed_link: "434 rb penayangan",
			source: "YouTube · Tetra",
		}),
		"youtube.com",
	);
});

test("pesaing diurutkan menurut kemunculan, situs kita tidak dihitung", () => {
	const p = ringkasPesaing([
		{
			atas: [
				{ p: 1, domain: "a.com" },
				{ p: 2, domain: "tetraphoto.com" },
			],
			sumberAi: ["b.com"],
		},
		{ atas: [{ p: 3, domain: "a.com" }], sumberAi: [] },
	]);
	assert.deepEqual(
		p.map((x) => x.domain),
		["a.com", "b.com"],
	);
	assert.equal(p[0].muncul, 2);
	assert.equal(p[0].terbaik, 1);
});

test("gerak peringkat", () => {
	assert.equal(gerak(3, 7), "naik 4");
	assert.equal(gerak(null, 4), "keluar 10 besar");
	assert.equal(gerak(5, null), "baru masuk");
	assert.equal(gerak(5, undefined), null);
});

test("kata kunci artikel ditambahkan tanpa ganda dan dibatasi", () => {
	const k = susunKataKunci([
		"Sewa Photobooth Bogor",
		...Array.from({ length: 40 }, (_, i) => `kw ${i}`),
	]);
	assert.equal(k.length, BATAS_KATA_KUNCI);
	assert.equal(k.filter((x) => x.q === "sewa photobooth bogor").length, 1);
	assert.deepEqual(k[KATA_KUNCI.length], { q: "kw 0", kelompok: "Artikel" });
});

test("rentang 28 hari menyisakan jeda data Search Console", () => {
	assert.deepEqual(rentang28("2026-12-04"), {
		mulai: "2026-11-04",
		sampai: "2026-12-01",
		mulaiLalu: "2026-10-07",
		sampaiLalu: "2026-11-03",
	});
});

test("sitemap → path, prioritas halaman", () => {
	assert.deepEqual(
		pathDariSitemap(
			"<loc>https://tetraphoto.com</loc><loc>https://tetraphoto.com/sewa-photobooth/bogor</loc>",
		),
		["/", "/sewa-photobooth/bogor"],
	);
	assert.ok(
		nilaiHalaman("/harga-sewa-photobooth") >
			nilaiHalaman("/sewa-photobooth/bogor"),
	);
	assert.ok(nilaiHalaman("/privasi") < nilaiHalaman("/artikel/x"));
});

test("susunIndeks: antrean urut kepentingan, yang sudah di Google / diminta / pengalihan keluar antrean", () => {
	const google = new Map([
		["/", statusGoogle(true, "PASS", "Dikirim dan diindeks")],
		["/lama", statusGoogle(false, "NEUTRAL", "Halaman dengan pengalihan")],
	]);
	const diminta = new Map([["/galeri", "2026-12-04T03:00:00Z"]]);
	const s = susunIndeks(
		[
			"/",
			"/privasi",
			"/artikel/a",
			"/galeri",
			"/lama",
			"/harga-sewa-photobooth",
		],
		diminta,
		google,
	);
	assert.deepEqual(
		s.belum.map((h) => h.path),
		["/harga-sewa-photobooth", "/artikel/a", "/privasi"],
	);
	assert.deepEqual(
		s.selesai.map((h) => h.path),
		["/galeri", "/"],
	);
	assert.equal(s.diGoogle, 1);
});

test("halamanDiBing: ambil data hari terakhir; data kosong = galat, bukan 0", async () => {
	const palsu = (body: unknown, status = 200) =>
		(async () =>
			new Response(JSON.stringify(body), {
				status,
			})) as unknown as typeof fetch;
	assert.deepEqual(
		await halamanDiBing(
			"k",
			palsu({
				d: [
					{ InIndex: 29, CrawledPages: 8 },
					{ InIndex: 31, CrawledPages: 26 },
				],
			}),
		),
		{ diIndeks: 31, dirayapi: 26 },
	);
	await assert.rejects(
		halamanDiBing("k", palsu({ d: [] })),
		/belum punya data/,
	);
	await assert.rejects(halamanDiBing("k", palsu({}, 401)), /HTTP 401/);
});
