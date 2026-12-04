import {
	CircleCheck,
	CircleDashed,
	CircleX,
	ExternalLink,
	Globe,
	Search,
	Sparkles,
	TrendingUp,
} from "lucide-react";
import type { Metadata } from "next";
import { Container } from "@/components/layout/container";
import { SectionHeader } from "@/components/layout/section-header";
import { KpiRow } from "@/components/operations/_shared/kpi-row";
import { KpiCard } from "@/components/operations/kpi-card";
import { Badge } from "@/components/ui/badge";
import { getCurrentUser } from "@/lib/auth/get-user";
import {
	awalHariWib,
	JATAH_HARIAN,
	statusGoogle,
	susunIndeks,
} from "@/lib/seo/minta-indeks";
import {
	type BarisPencarian,
	gerak,
	hariIniWib,
	jenisDomain,
	kinerjaPencarian,
	kunciGsc,
	PROPERTI_GSC,
	pathDariSitemap,
	rentang28,
	ringkasPesaing,
	SITUS,
	tokenGsc,
	totalPencarian,
} from "@/lib/seo/seo";
import { createClient } from "@/lib/supabase/server";
import { cn } from "@/lib/utils";
import { MintaIndeks } from "./minta-indeks";

export const metadata: Metadata = { title: "SEO & GEO" };
export const dynamic = "force-dynamic";

type Atas = { p: number; domain: string; judul: string; url: string };
type DetailPeringkat = {
	kelompok?: string;
	atas?: Atas[];
	sumberAi?: string[];
	verdict?: string;
};
type Cek = {
	id: number;
	checked_at: string;
	query: string;
	position: number | null;
	found_url: string | null;
	ai_overview: boolean | null;
	ai_cited: boolean | null;
	ok: boolean | null;
	detail: DetailPeringkat | null;
	note: string | null;
};

const KARTU =
	"border-border-subtle bg-card rounded-2xl border shadow-[var(--shadow-level-2)]";

const angka = (n: number) =>
	new Intl.NumberFormat("id-ID").format(Math.round(n));
const tglPendek = (iso: string) =>
	new Intl.DateTimeFormat("id-ID", {
		weekday: "long",
		day: "numeric",
		month: "long",
		timeZone: "Asia/Jakarta",
	}).format(new Date(iso));
const selisih = (kini: number, lalu: number) =>
	lalu
		? `${kini >= lalu ? "+" : ""}${angka(((kini - lalu) / lalu) * 100)}% dari 28 hari sebelumnya`
		: "28 hari sebelumnya belum ada data";

/** Galat database dilempar ke error boundary — tidak ditelan jadi daftar kosong. */
function wajib<T>(r: { data: T | null; error: { message: string } | null }) {
	if (r.error) throw new Error(`Gagal memuat data SEO: ${r.error.message}`);
	return r.data as T;
}

/** Semua path publik dari sitemap website (artikel baru otomatis ikut). */
async function daftarHalaman(): Promise<
	{ paths: string[]; galat: null } | { paths: []; galat: string }
> {
	try {
		const r = await fetch(`${SITUS}/sitemap.xml`, {
			next: { revalidate: 600 },
			signal: AbortSignal.timeout(15_000),
		});
		if (!r.ok) throw new Error(`HTTP ${r.status}`);
		const paths = [...new Set(pathDariSitemap(await r.text()))];
		if (!paths.length) throw new Error("sitemap kosong");
		return { paths, galat: null };
	} catch (e) {
		return { paths: [], galat: (e as Error).message };
	}
}

/** Data Search Console langsung (bukan dari tabel) — selalu segar. */
async function dataPencarian() {
	const kunci = kunciGsc();
	if (!kunci) return { status: "belum" as const };
	try {
		const token = await tokenGsc(kunci);
		const r = rentang28(hariIniWib());
		const [kini, lalu, kueri, halaman] = await Promise.all([
			totalPencarian(token, r.mulai, r.sampai),
			totalPencarian(token, r.mulaiLalu, r.sampaiLalu),
			kinerjaPencarian(token, {
				mulai: r.mulai,
				sampai: r.sampai,
				dimensi: "query",
				baris: 25,
			}),
			kinerjaPencarian(token, {
				mulai: r.mulai,
				sampai: r.sampai,
				dimensi: "page",
				baris: 10,
			}),
		]);
		return { status: "ok" as const, kini, lalu, kueri, halaman, rentang: r };
	} catch (e) {
		return { status: "galat" as const, pesan: (e as Error).message };
	}
}

export default async function SeoGeoPage() {
	const me = await getCurrentUser();
	if (
		!me ||
		(me.profile.role !== "super_admin" && me.profile.role !== "owner")
	) {
		return (
			<Container size="xl">
				<p className="text-muted-foreground text-sm">Hanya owner.</p>
			</Container>
		);
	}

	const supabase = await createClient();
	const hari = hariIniWib();
	const seminggu = new Date(Date.now() - 8 * 86_400_000).toISOString();
	const KOLOM =
		"id, checked_at, query, position, found_url, ai_overview, ai_cited, ok, detail, note";

	const [teknisR, waktuPeringkatR, waktuIndeksR, permintaanR, cari, sitemap] =
		await Promise.all([
			supabase
				.from("seo_checks")
				.select(KOLOM)
				.eq("kind", "teknis")
				.gte("checked_at", seminggu)
				.order("checked_at", { ascending: false }),
			// Dua putaran peringkat terakhir (±30 baris per putaran) untuk panah naik/turun.
			supabase
				.from("seo_checks")
				.select("checked_at")
				.eq("kind", "peringkat")
				.order("checked_at", { ascending: false })
				.limit(100),
			supabase
				.from("seo_checks")
				.select("checked_at")
				.eq("kind", "indeks")
				.order("checked_at", { ascending: false })
				.limit(1),
			supabase
				.from("website_index_requests")
				.select("path, requested_at")
				.order("requested_at", { ascending: false })
				.limit(1000),
			dataPencarian(),
			daftarHalaman(),
		]);
	const teknis = wajib<Cek[]>(teknisR);
	const putaran = [
		...new Set(
			wajib<{ checked_at: string }[]>(waktuPeringkatR).map((r) => r.checked_at),
		),
	];
	const waktuIndeks =
		wajib<{ checked_at: string }[]>(waktuIndeksR)[0]?.checked_at;
	const permintaan =
		wajib<{ path: string; requested_at: string }[]>(permintaanR);

	const [kini, lalu] = putaran;
	const [peringkatR, peringkatLaluR, indeksR] = await Promise.all([
		kini
			? supabase
					.from("seo_checks")
					.select(KOLOM)
					.eq("kind", "peringkat")
					.eq("checked_at", kini)
					.order("id")
			: { data: [], error: null },
		lalu
			? supabase
					.from("seo_checks")
					.select("query, position")
					.eq("kind", "peringkat")
					.eq("checked_at", lalu)
			: { data: [], error: null },
		waktuIndeks
			? supabase
					.from("seo_checks")
					.select(KOLOM)
					.eq("kind", "indeks")
					.eq("checked_at", waktuIndeks)
			: { data: [], error: null },
	]);
	const peringkat = wajib<Cek[]>(peringkatR);
	const posisiLalu = new Map(
		wajib<{ query: string; position: number | null }[]>(peringkatLaluR).map(
			(p) => [p.query, p.position],
		),
	);
	const indeks = wajib<Cek[]>(indeksR);

	// Tiap butir teknis: hasil terbarunya ("Pantau peringkat" hanya ditulis pada hari cek peringkat).
	const teknisMap = new Map(teknis.toReversed().map((t) => [t.query, t]));
	const teknisUrut = [...teknisMap.values()];
	const penahan = teknisUrut.filter(
		(t) =>
			t.ok === false &&
			["Website bisa dibuka", "Boleh diindeks Google"].includes(t.query),
	);

	const di10 = peringkat.filter((p) => p.position).length;
	const adaAi = peringkat.filter((p) => p.ai_overview).length;
	const dikutip = peringkat.filter((p) => p.ai_cited).length;
	const pesaing = ringkasPesaing(
		peringkat.map((p) => ({
			atas: p.detail?.atas ?? [],
			sumberAi: p.detail?.sumberAi ?? [],
		})),
	).slice(0, 8);

	const diminta = new Map<string, string>();
	for (const p of permintaan)
		if (!diminta.has(p.path)) diminta.set(p.path, p.requested_at);
	const google = new Map(
		indeks.map((i) => [i.query, statusGoogle(i.ok, i.detail?.verdict, i.note)]),
	);
	const susun = susunIndeks(sitemap.paths, diminta, google);
	const awal = awalHariWib(hari).getTime();
	const terpakai = permintaan.filter(
		(p) => new Date(p.requested_at).getTime() >= awal,
	).length;

	const gerakDari = (p: Cek) =>
		gerak(
			p.position,
			posisiLalu.has(p.query) ? posisiLalu.get(p.query) : undefined,
		);

	return (
		<Container size="xl" className="space-y-4">
			<SectionHeader
				title="SEO & GEO"
				actions={
					<a
						href={`https://search.google.com/search-console?resource_id=${encodeURIComponent(PROPERTI_GSC)}`}
						target="_blank"
						rel="noreferrer"
						className="border-border-default bg-card hover:bg-secondary inline-flex h-9 items-center gap-1.5 rounded-full border px-3.5 text-[13px] font-medium"
					>
						Search Console <ExternalLink className="size-3.5" />
					</a>
				}
			/>

			<p className="text-muted-foreground max-w-3xl text-sm text-pretty">
				Seberapa mudah tetraphoto.com ditemukan di Google dan dikutip jawaban
				AI. Cek teknis &amp; indeks tiap pagi 06.45, peringkat kata kunci tiap
				Senin.
			</p>

			{penahan.length > 0 && (
				<section className="rounded-2xl border border-rose-300 bg-rose-50 px-5 py-4 dark:border-rose-500/40 dark:bg-rose-500/10">
					<p className="font-semibold text-rose-700 dark:text-rose-300">
						{penahan.length === 1 ? "Satu hal" : "Dua hal"} menahan peringkat
					</p>
					<ul className="text-foreground mt-1 text-sm">
						{penahan.map((p) => (
							<li key={p.query}>
								{p.query}: {p.note}
							</li>
						))}
					</ul>
				</section>
			)}

			<MintaIndeks
				belum={susun.belum}
				selesai={susun.selesai}
				diGoogle={susun.diGoogle}
				total={sitemap.paths.length}
				dicek={waktuIndeks ? tglPendek(waktuIndeks) : null}
				terpakai={terpakai}
				jatah={JATAH_HARIAN}
				hariIni={hari}
				situs={SITUS}
				properti={PROPERTI_GSC}
				galat={sitemap.galat}
			/>

			<KpiRow>
				<KpiCard
					icon={Search}
					label="Klik dari Google · 28 hari"
					value={cari.status === "ok" ? angka(cari.kini.klik) : "—"}
					hint={
						cari.status === "ok"
							? selisih(cari.kini.klik, cari.lalu.klik)
							: cari.status === "belum"
								? "Search Console belum tersambung"
								: "Search Console menolak, lihat bawah"
					}
					accent="emerald"
				/>
				<KpiCard
					icon={Globe}
					label="Tampil di Google · 28 hari"
					value={cari.status === "ok" ? angka(cari.kini.tayang) : "—"}
					hint={
						cari.status === "ok"
							? selisih(cari.kini.tayang, cari.lalu.tayang)
							: undefined
					}
					accent="sky"
				/>
				<KpiCard
					icon={TrendingUp}
					label="Di 10 besar Google"
					value={kini ? `${di10} dari ${peringkat.length}` : "—"}
					hint={
						kini
							? `kata kunci · dicek ${tglPendek(kini)}`
							: "Pantau peringkat belum berjalan"
					}
					accent="amber"
				/>
				<KpiCard
					icon={Sparkles}
					label="Dikutip jawaban AI Google"
					value={kini ? `${dikutip} dari ${adaAi}` : "—"}
					hint={kini ? "kata kunci yang memunculkan AI Overview" : undefined}
					accent="primary"
				/>
			</KpiRow>

			<section className={cn(KARTU, "p-4 sm:p-6")}>
				<h2 className="type-heading">
					Yang diketik orang sampai menemukan Tetra
				</h2>
				<p className="text-muted-foreground mt-1 text-sm text-pretty">
					Data asli Search Console
					{cari.status === "ok"
						? ` (${cari.rentang.mulai} s.d. ${cari.rentang.sampai}; Google tertinggal ±3 hari)`
						: ""}
					. Posisi = rata-rata urutan Tetra di hasil pencarian.
				</p>
				{cari.status === "belum" && (
					<PerluSambung
						judul="Search Console belum tersambung"
						isi="Isi GSC_SA_KEY (kunci service account) di Vercel dan tambahkan email service account-nya sebagai pengguna di Search Console. Langkahnya ada di HANDOVER."
					/>
				)}
				{cari.status === "galat" && (
					<PerluSambung
						judul="Search Console menolak permintaan"
						isi={cari.pesan}
					/>
				)}
				{cari.status === "ok" && (
					<div className="mt-4 grid gap-6 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
						<TabelPencarian judul="Kata kunci" baris={cari.kueri} />
						<TabelPencarian
							judul="Halaman"
							baris={cari.halaman.map((b) => ({
								...b,
								kunci: b.kunci.replace(SITUS, "") || "/",
							}))}
						/>
					</div>
				)}
			</section>

			<section className={cn(KARTU, "p-4 sm:p-6")}>
				<h2 className="type-heading">Peringkat per kata kunci</h2>
				<p className="text-muted-foreground mt-1 text-sm text-pretty">
					Google.co.id dari lokasi Jakarta, 10 besar. Kata kunci tiap artikel
					yang sudah tayang ikut dipantau otomatis.
				</p>
				{peringkat.length === 0 ? (
					<PerluSambung
						judul="Belum ada hasil peringkat"
						isi={
							teknisMap.get("Pantau peringkat Google")?.note ??
							"Isi SERPAPI_KEY di Vercel (gratis 250 cek/bulan di serpapi.com). Cek pertama jalan Senin pagi berikutnya."
						}
					/>
				) : (
					<>
						{/* HP: kartu per kata kunci, bukan tabel yang digeser ke samping. */}
						<ul className="divide-border-subtle mt-3 divide-y md:hidden">
							{peringkat.map((p) => (
								<li key={p.id} className="space-y-1.5 py-3">
									<div className="flex items-start justify-between gap-3">
										<div className="min-w-0">
											<p className="text-foreground text-sm font-medium">
												{p.query}
											</p>
											<p className="text-muted-foreground text-xs">
												{p.detail?.kelompok}
											</p>
										</div>
										<Posisi p={p} gerakTeks={gerakDari(p)} />
									</div>
									<div className="flex flex-wrap items-center gap-2">
										<JawabanAi p={p} />
										<span className="text-muted-foreground text-xs">
											Teratas: {teratas(p)}
										</span>
									</div>
								</li>
							))}
						</ul>
						<div className="mt-4 hidden overflow-x-auto md:block">
							<table className="w-full min-w-[720px] text-sm">
								<thead className="border-border-subtle text-muted-foreground border-b text-left text-xs">
									<tr>
										<th className="px-4 py-2 font-medium sm:pl-0">
											Kata kunci
										</th>
										<th className="px-4 py-2 font-medium">Posisi Tetra</th>
										<th className="px-4 py-2 font-medium">Tiga teratas</th>
										<th className="px-4 py-2 font-medium sm:pr-0">
											Jawaban AI Google
										</th>
									</tr>
								</thead>
								<tbody className="divide-border-subtle divide-y">
									{peringkat.map((p) => {
										const g = gerakDari(p);
										return (
											<tr key={p.id} className="align-top">
												<td className="px-4 py-3 sm:pl-0">
													<p className="text-foreground font-medium">
														{p.query}
													</p>
													<p className="text-muted-foreground text-xs">
														{p.detail?.kelompok}
													</p>
												</td>
												<td className="px-4 py-3">
													<Posisi p={p} gerakTeks={g} />
												</td>
												<td className="text-muted-foreground px-4 py-3">
													{teratas(p)}
												</td>
												<td className="px-4 py-3 sm:pr-0">
													<JawabanAi p={p} />
												</td>
											</tr>
										);
									})}
								</tbody>
							</table>
						</div>
					</>
				)}
			</section>

			{pesaing.length > 0 && (
				<section className={cn(KARTU, "p-4 sm:p-6")}>
					<h2 className="type-heading">Pesaing yang paling sering muncul</h2>
					<ul className="mt-3 grid gap-x-8 gap-y-2.5 md:grid-cols-2">
						{pesaing.map((x) => (
							<li
								key={x.domain}
								className="flex flex-wrap items-center gap-2 text-sm"
							>
								<span className="text-foreground font-medium">{x.domain}</span>
								{jenisDomain(x.domain) === "platform" && (
									<Badge variant="outline">Platform</Badge>
								)}
								<span className="text-muted-foreground">
									muncul di {x.muncul} kata kunci
									{x.terbaik < 99 ? `, terbaik #${x.terbaik}` : ""}
									{x.dikutipAi ? ` · dikutip AI ${x.dikutipAi}×` : ""}
								</span>
							</li>
						))}
					</ul>
				</section>
			)}

			<section className={cn(KARTU, "p-4 sm:p-6")}>
				<h2 className="type-heading">Kesehatan teknis situs</h2>
				{teknisUrut.length === 0 ? (
					<p className="text-muted-foreground mt-2 text-sm">
						Belum ada cek. Cek pertama jalan besok 06.45 WIB.
					</p>
				) : (
					<ul className="divide-border-subtle mt-2 divide-y">
						{teknisUrut.map((t) => (
							<li key={t.query} className="flex items-start gap-3 py-3">
								{t.ok === true ? (
									<CircleCheck className="mt-0.5 size-5 shrink-0 text-emerald-600" />
								) : t.ok === false ? (
									<CircleX className="mt-0.5 size-5 shrink-0 text-rose-600" />
								) : (
									<CircleDashed className="text-muted-foreground mt-0.5 size-5 shrink-0" />
								)}
								<div className="min-w-0">
									<p className="text-foreground text-sm font-medium">
										{t.query}
									</p>
									<p className="text-muted-foreground text-[13px] text-pretty">
										{t.note}{" "}
										<span className="whitespace-nowrap">
											· {tglPendek(t.checked_at)}
										</span>
									</p>
								</div>
							</li>
						))}
					</ul>
				)}
			</section>
		</Container>
	);
}

function PerluSambung({ judul, isi }: { judul: string; isi: string }) {
	return (
		<div className="border-border-default mt-3 rounded-xl border border-dashed px-4 py-3">
			<p className="text-foreground text-sm font-medium">{judul}</p>
			<p className="text-muted-foreground text-[13px] text-pretty">{isi}</p>
		</div>
	);
}

function TabelPencarian({
	judul,
	baris,
}: {
	judul: string;
	baris: BarisPencarian[];
}) {
	if (!baris.length)
		return (
			<p className="text-muted-foreground text-sm">
				Belum ada data {judul.toLowerCase()} pada rentang ini.
			</p>
		);
	return (
		<div className="overflow-x-auto">
			<table className="w-full text-sm">
				<thead className="border-border-subtle text-muted-foreground border-b text-left text-xs">
					<tr>
						<th className="py-2 pr-3 font-medium">{judul}</th>
						<th className="px-2 py-2 text-right font-medium">Klik</th>
						<th className="px-2 py-2 text-right font-medium">Tampil</th>
						<th className="py-2 pl-2 text-right font-medium">Posisi</th>
					</tr>
				</thead>
				<tbody className="divide-border-subtle divide-y">
					{baris.map((b) => (
						<tr key={b.kunci}>
							<td className="max-w-[320px] truncate py-2 pr-3">{b.kunci}</td>
							<td className="px-2 py-2 text-right tabular-nums">
								{angka(b.klik)}
							</td>
							<td className="px-2 py-2 text-right tabular-nums">
								{angka(b.tayang)}
							</td>
							<td className="py-2 pl-2 text-right tabular-nums">
								{b.posisi.toFixed(1).replace(".", ",")}
							</td>
						</tr>
					))}
				</tbody>
			</table>
		</div>
	);
}

const teratas = (p: Cek) =>
	(p.detail?.atas ?? [])
		.slice(0, 3)
		.map((a) => a.domain)
		.join(" · ") || "—";

function Posisi({ p, gerakTeks }: { p: Cek; gerakTeks: string | null }) {
	return (
		<span className="shrink-0 text-right text-sm">
			{p.position ? (
				<a
					href={p.found_url ?? "#"}
					target="_blank"
					rel="noreferrer"
					className="font-semibold tabular-nums hover:underline"
				>
					#{p.position}
				</a>
			) : (
				<span className="text-muted-foreground">
					{p.note ?? "Belum di 10 besar"}
				</span>
			)}
			{gerakTeks && (
				<span
					className={cn(
						"ml-2 text-xs",
						gerakTeks.startsWith("naik") || gerakTeks === "baru masuk"
							? "text-emerald-700 dark:text-emerald-400"
							: "text-rose-600 dark:text-rose-400",
					)}
				>
					{gerakTeks}
				</span>
			)}
		</span>
	);
}

function JawabanAi({ p }: { p: Cek }) {
	if (!p.ai_overview)
		return (
			<span className="text-muted-foreground text-sm">Tanpa AI Overview</span>
		);
	if (p.ai_cited)
		return (
			<Badge variant="success">
				<CircleCheck />
				Tetra dikutip
			</Badge>
		);
	if (p.ai_cited === false)
		return (
			<Badge variant="warning">
				<CircleDashed />
				Ada, Tetra belum dikutip
			</Badge>
		);
	return <Badge variant="neutral">Ada</Badge>;
}
