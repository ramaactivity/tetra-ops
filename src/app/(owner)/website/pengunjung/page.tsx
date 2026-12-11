import { Eye, MessageCircle, TrendingUp, Users } from "lucide-react";
import type { Metadata } from "next";
import { Container } from "@/components/layout/container";
import { SectionHeader } from "@/components/layout/section-header";
import { KpiRow } from "@/components/operations/_shared/kpi-row";
import { KpiCard } from "@/components/operations/kpi-card";
import { EmptyState } from "@/components/ui/empty-state";
import Link from "@/components/ui/intent-link";
import { getCurrentUser } from "@/lib/auth/get-user";
import { ambilArtikelWebsite } from "@/lib/seo/seo";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Pengunjung Website" };
export const dynamic = "force-dynamic";

const KARTU =
	"border-border-subtle bg-card rounded-2xl border shadow-[var(--shadow-level-2)]";
const PERIODE = [7, 30, 90] as const;

type Baris = { kunci: string; jumlah: number; orang?: number };
type Ringkas = {
	kunjungan: number;
	orang: number;
	lalu: number;
	pertama: string | null;
	per_hari: Baris[];
	halaman: Baris[];
	sumber: Baris[];
	perangkat: Baris[];
	kota: Baris[];
	form: number;
	wa: number;
	wa_orang: number;
	wa_asal: Baris[];
	wa_halaman: Baris[];
	wa_sumber: Baris[];
	booking: number;
	booking_asal: Baris[];
	corong: Baris[];
	corong_sumber: Baris[];
};

const angka = (n: number) => new Intl.NumberFormat("id-ID").format(n);
const satuDesimal = new Intl.NumberFormat("id-ID", {
	maximumFractionDigits: 1,
});
const tglPendek = (ymd: string) =>
	new Intl.DateTimeFormat("id-ID", {
		day: "numeric",
		month: "short",
		timeZone: "Asia/Jakarta",
	}).format(new Date(`${ymd}T12:00:00+07:00`));

const LABEL_PERANGKAT: Record<string, string> = {
	hp: "HP",
	tablet: "Tablet",
	laptop: "Laptop / komputer",
};

/** Nama tombol WhatsApp di website (prop `asal` pada WaButton). Label baru tanpa nama tampil apa adanya. */
const ASAL_WA: Record<string, string> = {
	header: "Tombol Chat Admin di menu atas",
	hero: "Tombol utama di beranda",
	"sticky-hp": "Bar chat bawah di HP",
	"menu-hp": "Menu di HP",
	paket: "Bagian paket di beranda",
	penutup: "Ajakan di bagian bawah halaman",
	"kontak-footer": "Kontak di footer",
	"ikon-sosial": "Ikon WhatsApp",
	acara: "Halaman acara",
	area: "Halaman area",
	harga: "Halaman harga sewa",
	pricelist: "Pricelist",
	"pricelist-paket": "Pricelist: pilih paket",
	"pricelist-bawah": "Pricelist: bar bawah",
	artikel: "Artikel",
	lain: "Lainnya",
};

/** Layar wizard booking.tetraphoto.com, urut seperti dilalui klien (DR-091 P2 #15). */
const LANGKAH: [string, string][] = [
	["intro", "Buka halaman booking"],
	["type", "Pilih jenis acara"],
	["date", "Pilih tanggal"],
	["city", "Pilih kota"],
	["pkg", "Pilih paket"],
	["dur", "Pilih durasi"],
	["fmt", "Pilih ukuran cetak"],
	["backdrop", "Pilih backdrop"],
	["add", "Tambahan"],
	["title", "Nama di cetakan"],
	["design", "Desain frame"],
	["contact", "Isi nama & nomor WA"],
	["otp", "Verifikasi WA"],
	["dash", "Kenalan dengan dashboard"],
	["review", "Ringkasan"],
	["done", "Booking terkirim"],
];

const NAMA_SUMBER: Record<string, string> = {
	Langsung: "Langsung / tautan tanpa asal",
	AI: "AI (ChatGPT, Perplexity, Gemini…)",
	Bing: "Bing / DuckDuckGo",
};

/** Nama halaman yang dibaca manusia: judul artikel dari website, sisanya dari pola alamat. */
function namaHalaman(path: string, judul: Map<string, string>) {
	const j = judul.get(path);
	if (j) return j;
	if (path === "/") return "Beranda";
	const tetap: Record<string, string> = {
		"/harga-sewa-photobooth": "Harga sewa photobooth",
		"/pricelist": "Pricelist",
		"/galeri": "Galeri",
		"/artikel": "Daftar artikel",
		"/privasi": "Kebijakan privasi",
		"/syarat-ketentuan": "Syarat & ketentuan",
		"/kebijakan-refund": "Kebijakan refund",
	};
	if (tetap[path]) return tetap[path];
	const m = path.match(/^\/(photobooth|sewa-photobooth|artikel)\/(.+)$/);
	if (m) {
		const jenis = {
			photobooth: "Acara",
			"sewa-photobooth": "Area",
			artikel: "Artikel",
		}[m[1]];
		return `${jenis}: ${m[2].replace(/-/g, " ")}`;
	}
	return path;
}

function tanggalPeriode(hari: number, saat: number) {
	return Array.from({ length: hari }, (_, i) =>
		new Date(saat - (hari - 1 - i) * 86_400_000).toLocaleDateString("en-CA", {
			timeZone: "Asia/Jakarta",
		}),
	);
}

export default async function PengunjungPage({
	searchParams,
}: {
	searchParams: Promise<{ hari?: string }>;
}) {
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
	const pilih = (await searchParams).hari;
	const hari = PERIODE.find((p) => String(p) === pilih) ?? 30;

	const supabase = await createClient();
	const [r, artikel, bw] = await Promise.all([
		supabase.rpc("website_pengunjung", { p_hari: hari }),
		ambilArtikelWebsite().catch(() => null), // judul artikel = pemanis; tanpa jembatan, nama dari alamat
		// Booking dari wizard web (bukan salinan event buatan admin = terms "undangan-admin", bukan demo) yang dibuat
		// dalam periode, beserta nasibnya: bukti DP masuk, DP diterima.
		createAdminClient()
			.from("client_bookings")
			.select("status, payment_submissions(id)")
			.eq("is_demo", false)
			.neq("terms_version", "undangan-admin")
			.gte(
				"created_at",
				new Date(Date.now() - hari * 86_400_000).toISOString(),
			),
	]);
	if (r.error) throw new Error(`Gagal memuat pengunjung: ${r.error.message}`);
	if (bw.error)
		throw new Error(`Gagal memuat booking web: ${bw.error.message}`);
	const web = bw.data ?? [];
	const hasil = {
		masuk: web.length,
		dpKirim: web.filter(
			(b) =>
				b.payment_submissions.length > 0 ||
				b.status === "menunggu_konfirmasi" ||
				b.status === "resmi",
		).length,
		dpTerima: web.filter((b) => b.status === "resmi").length,
	};
	const d = r.data as Ringkas;
	const judul = new Map(
		(artikel?.artikel ?? []).map((a) => [a.path, a.judul] as const),
	);
	const tanggal = tanggalPeriode(hari, Date.now());
	const mulai = d.pertama
		? new Date(d.pertama).toLocaleDateString("en-CA", {
				timeZone: "Asia/Jakarta",
			})
		: null;

	const pilihPeriode = (
		<nav
			aria-label="Periode"
			className="bg-card border-border-default flex h-9 items-center gap-0.5 rounded-full border p-0.5"
		>
			{PERIODE.map((p) => (
				<Link
					key={p}
					href={`?hari=${p}`}
					scroll={false}
					aria-current={p === hari ? "page" : undefined}
					className={cn(
						"inline-flex h-full items-center rounded-full px-3 text-[13px] font-medium transition-colors",
						p === hari
							? "bg-foreground text-background"
							: "text-foreground/70 hover:text-foreground",
					)}
				>
					{p} hari
				</Link>
			))}
		</nav>
	);

	return (
		<Container size="xl" className="space-y-4">
			<SectionHeader title="Pengunjung Website" actions={pilihPeriode} />

			<p className="text-muted-foreground max-w-3xl text-sm text-pretty">
				Berapa kali tetraphoto.com dibuka, halaman mana yang paling dibaca,
				pengunjung datang dari mana, dan berapa yang lanjut chat WhatsApp.
			</p>

			{!d.kunjungan ? (
				<EmptyState
					icon={Eye}
					title={
						mulai
							? `Belum ada kunjungan dalam ${hari} hari terakhir`
							: "Belum ada kunjungan tercatat"
					}
					description="Penghitung di website mencatat tiap halaman yang dibuka orang sungguhan. Robot Google dan uji otomatis tidak dihitung."
				/>
			) : (
				<>
					<KpiRow>
						<KpiCard
							icon={Eye}
							label="Halaman dibuka"
							value={angka(d.kunjungan)}
							hint={
								d.lalu
									? perubahan(d.kunjungan, d.lalu, hari)
									: `${hari} hari terakhir`
							}
							accent="sky"
						/>
						<KpiCard
							icon={Users}
							label="Pengunjung"
							value={angka(d.orang)}
							hint="Dihitung per hari, tanpa cookie"
							accent="emerald"
						/>
						<KpiCard
							icon={TrendingUp}
							label="Rata-rata per hari"
							value={satuDesimal.format(d.kunjungan / hari)}
							hint="Halaman dibuka"
							accent="amber"
						/>
						<KpiCard
							icon={MessageCircle}
							label="Lanjut ke WhatsApp"
							value={angka(d.wa)}
							hint={
								d.wa
									? `${angka(d.wa_orang)} orang · ${satuDesimal.format((d.wa / d.kunjungan) * 100)}% dari halaman dibuka`
									: "Belum ada klik"
							}
							accent="primary"
						/>
					</KpiRow>

					<Grafik perHari={d.per_hari} tanggal={tanggal} />

					<section className={cn(KARTU, "p-4 sm:p-6")}>
						<h2 className="type-heading">Klik WhatsApp</h2>
						{d.form || d.wa ? (
							<>
								<p className="text-muted-foreground mt-1 text-sm text-pretty">
									Tombol WhatsApp diklik {angka(d.form)} kali (formulir kecil
									terbuka), {angka(d.wa)} kali lanjut sampai WhatsApp terbuka.
									WhatsApp terbuka belum tentu jadi chat: orang bisa menutupnya
									sebelum mengirim.
								</p>
								<div className="mt-4 grid grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-[repeat(3,minmax(0,1fr))] lg:items-start">
									<Daftar
										judul="Dari tombol mana"
										baris={d.wa_asal}
										nama={(k) => ASAL_WA[k] ?? k}
									/>
									<Daftar
										judul="Di halaman mana"
										baris={d.wa_halaman}
										nama={(k) => namaHalaman(k, judul)}
										sub={(b) => b.kunci}
									/>
									<Daftar
										judul="Pengunjung dari mana"
										baris={d.wa_sumber}
										nama={(k) => NAMA_SUMBER[k] ?? k}
									/>
								</div>
							</>
						) : (
							<p className="text-muted-foreground mt-1 text-sm text-pretty">
								Belum ada klik WhatsApp tercatat dalam {hari} hari terakhir.
							</p>
						)}
					</section>

					<div className="grid grid-cols-[minmax(0,1fr)] gap-4 lg:grid-cols-[repeat(2,minmax(0,1fr))] lg:items-start">
						<section className={cn(KARTU, "p-4 sm:p-6")}>
							<Daftar
								judul="Halaman paling banyak dibuka"
								baris={d.halaman}
								nama={(k) => namaHalaman(k, judul)}
								sub={(b) => `${angka(b.orang ?? 0)} pengunjung · ${b.kunci}`}
							/>
						</section>
						<section className={cn(KARTU, "space-y-6 p-4 sm:p-6")}>
							<Daftar
								judul="Datang dari mana"
								baris={d.sumber}
								nama={(k) => NAMA_SUMBER[k] ?? k}
							/>
							<Daftar
								judul="Perangkat"
								baris={d.perangkat}
								nama={(k) => LABEL_PERANGKAT[k] ?? k}
							/>
							<Daftar judul="Kota" baris={d.kota} nama={(k) => k} />
						</section>
					</div>
				</>
			)}

			{d.booking || d.corong.length || hasil.masuk ? (
				<BookingOnline d={d} hari={hari} hasil={hasil} />
			) : null}

			<p className="text-muted-foreground max-w-3xl text-xs text-pretty">
				{mulai ? `Tercatat sejak ${tglPendek(mulai)}. ` : ""}Tiap halaman yang
				dibuka dihitung sekali. Pengunjung dikenali dengan kode acak yang
				berganti tiap hari, tanpa cookie dan tanpa menyimpan alamat IP, jadi
				orang yang sama di hari berbeda terhitung lagi. Kota diperkirakan dari
				jaringan internetnya.
			</p>
		</Container>
	);
}

/** Tombol "Booking online" di website + sampai langkah mana orang berhenti di wizard. */
function BookingOnline({
	d,
	hari,
	hasil,
}: {
	d: Ringkas;
	hari: number;
	hasil: { masuk: number; dpKirim: number; dpTerima: number };
}) {
	const peta = new Map(d.corong.map((b) => [b.kunci, b.jumlah]));
	const corong = LANGKAH.filter(([k]) => peta.has(k)).map(([k]) => ({
		kunci: k,
		jumlah: peta.get(k) ?? 0,
	}));
	const nama = new Map(LANGKAH);
	const awal = Math.max(0, ...corong.map((b) => b.jumlah)); // 0 = belum ada data langkah → tanpa persen
	const akhir: Baris[] = [
		{ kunci: "Kirim rincian ke admin (WA)", jumlah: peta.get("rincian") ?? 0 },
		{ kunci: "Booking web masuk", jumlah: hasil.masuk },
		{ kunci: "Kirim bukti DP", jumlah: hasil.dpKirim },
		{ kunci: "DP diterima, jadi acara", jumlah: hasil.dpTerima },
	];
	return (
		<section className={cn(KARTU, "p-4 sm:p-6")}>
			<h2 className="type-heading">Booking online</h2>
			<p className="text-muted-foreground mt-1 text-sm text-pretty">
				Tombol Booking online di website diklik {angka(d.booking)} kali dalam{" "}
				{hari} hari. Angka tiap langkah adalah jumlah orang yang sampai ke sana,
				jadi selisihnya adalah yang berhenti di langkah sebelumnya. Hasil
				dihitung dari booking web yang dibuat dalam periode ini; persennya
				terhadap orang yang membuka halaman booking.
			</p>
			<div className="mt-4 grid grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-[repeat(3,minmax(0,1fr))] lg:items-start">
				<div className="grid gap-6">
					<Daftar
						judul="Sampai langkah mana"
						baris={corong}
						nama={(k) => nama.get(k) ?? k}
						persenDari={awal}
					/>
					<Daftar
						judul="Hasil"
						baris={akhir}
						nama={(k) => k}
						persenDari={awal}
					/>
				</div>
				<Daftar
					judul="Tombol Booking online yang diklik"
					baris={d.booking_asal}
					nama={(k) => ASAL_WA[k] ?? k}
				/>
				<Daftar
					judul="Orang di halaman booking datang dari"
					baris={d.corong_sumber}
					nama={(k) => NAMA_SUMBER[k] ?? k}
				/>
			</div>
		</section>
	);
}

function perubahan(kini: number, lalu: number, hari: number) {
	const p = Math.round(((kini - lalu) / lalu) * 100);
	return `${p >= 0 ? "Naik" : "Turun"} ${Math.abs(p)}% dari ${hari} hari sebelumnya`;
}

/** Batang per hari (WIB); hari tanpa kunjungan tetap tampil supaya celahnya terlihat. */
function Grafik({ perHari, tanggal }: { perHari: Baris[]; tanggal: string[] }) {
	const peta = new Map(perHari.map((x) => [x.kunci, x.jumlah]));
	const maks = Math.max(1, ...tanggal.map((t) => peta.get(t) ?? 0));
	return (
		<section
			aria-label="Halaman dibuka per hari"
			className={cn(KARTU, "p-4 sm:p-6")}
		>
			<p className="text-muted-foreground text-sm">Halaman dibuka per hari</p>
			<div className="mt-3 flex h-28 items-end gap-[2px]">
				{tanggal.map((t) => {
					const n = peta.get(t) ?? 0;
					return (
						<div
							key={t}
							title={`${tglPendek(t)}: ${n}`}
							className={cn(
								"min-w-0 flex-1 rounded-t-[3px]",
								n ? "bg-emerald-500" : "bg-secondary",
							)}
							style={{ height: `${Math.max(4, (n / maks) * 100)}%` }}
						/>
					);
				})}
			</div>
			<div className="text-muted-foreground mt-1.5 flex justify-between text-xs tabular-nums">
				<span>{tglPendek(tanggal[0])}</span>
				<span>{tglPendek(tanggal[tanggal.length - 1])}</span>
			</div>
		</section>
	);
}

function Daftar({
	judul,
	baris,
	nama,
	sub,
	persenDari,
}: {
	judul: string;
	baris: Baris[];
	nama: (k: string) => string;
	sub?: (b: Baris) => string;
	/** Persen terhadap angka ini (corong: langkah pertama), bukan terhadap jumlah semua baris. 0 = tanpa persen. */
	persenDari?: number;
}) {
	const total = persenDari ?? (baris.reduce((s, b) => s + b.jumlah, 0) || 1);
	const maks = Math.max(1, ...baris.map((b) => b.jumlah));
	return (
		<div>
			<h3 className="text-foreground mb-2 text-sm font-semibold">{judul}</h3>
			{baris.length === 0 ? (
				<p className="text-muted-foreground text-sm">Belum ada data.</p>
			) : (
				<ol className="divide-border-subtle divide-y">
					{baris.map((b) => (
						<li key={b.kunci} className="py-2.5">
							<span className="flex items-baseline justify-between gap-3">
								<span className="text-foreground min-w-0 truncate text-sm">
									{nama(b.kunci)}
								</span>
								<span className="text-foreground shrink-0 text-sm tabular-nums">
									{angka(b.jumlah)}
									{total > 0 ? (
										<span className="text-muted-foreground text-xs">
											{" "}
											{Math.round((b.jumlah / total) * 100)}%
										</span>
									) : null}
								</span>
							</span>
							{sub ? (
								<span className="text-muted-foreground block truncate text-xs">
									{sub(b)}
								</span>
							) : null}
							<span
								aria-hidden
								className="bg-secondary mt-1.5 block h-1 rounded-full"
							>
								<span
									className="block h-1 rounded-full bg-emerald-500"
									style={{ width: `${(b.jumlah / maks) * 100}%` }}
								/>
							</span>
						</li>
					))}
				</ol>
			)}
		</div>
	);
}
