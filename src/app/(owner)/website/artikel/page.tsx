import {
	CalendarClock,
	CircleCheck,
	ExternalLink,
	Newspaper,
} from "lucide-react";
import type { Metadata } from "next";
import { Container } from "@/components/layout/container";
import { SectionHeader } from "@/components/layout/section-header";
import { KpiRow } from "@/components/operations/_shared/kpi-row";
import { KpiCard } from "@/components/operations/kpi-card";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/ui/empty-state";
import Link from "@/components/ui/intent-link";
import { getCurrentUser } from "@/lib/auth/get-user";
import {
	type ArtikelWebsite,
	ambilArtikelWebsite,
	kinerjaPencarian,
	kunciGsc,
	rentang28,
	SITUS,
	tokenGsc,
} from "@/lib/seo/seo";
import { createClient } from "@/lib/supabase/server";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Artikel Website" };
export const dynamic = "force-dynamic";

const KARTU =
	"border-border-subtle bg-card rounded-2xl border shadow-[var(--shadow-level-2)]";

const tgl = (s: string) =>
	new Intl.DateTimeFormat("id-ID", {
		weekday: "short",
		day: "numeric",
		month: "short",
		year: "numeric",
		timeZone: "Asia/Jakarta",
	}).format(new Date(`${s}T00:00:00+07:00`));

const FILTER = [
	{ nilai: "", label: "Semua" },
	{ nilai: "tayang", label: "Tayang" },
	{ nilai: "terjadwal", label: "Terjadwal" },
] as const;

/** Klik & tayangan Google per halaman artikel (28 hari). Galat Search Console dibawa ke tabel, bukan ditelan. */
async function kinerjaPerHalaman(hariIni: string) {
	const k = kunciGsc();
	if (!k) return { status: "belum" as const };
	try {
		const r = rentang28(hariIni);
		const baris = await kinerjaPencarian(await tokenGsc(k), {
			mulai: r.mulai,
			sampai: r.sampai,
			dimensi: "page",
			baris: 500,
		});
		return {
			status: "ok" as const,
			peta: new Map(baris.map((b) => [b.kunci.replace(SITUS, ""), b])),
		};
	} catch {
		return { status: "galat" as const };
	}
}

export default async function ArtikelWebsitePage({
	searchParams,
}: {
	searchParams: Promise<{ keadaan?: string }>;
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
	const { keadaan = "" } = await searchParams;

	const bukaSitus = (
		<a
			href={`${SITUS}/artikel`}
			target="_blank"
			rel="noreferrer"
			className="border-border-default bg-card hover:bg-secondary inline-flex h-9 items-center gap-1.5 rounded-full border px-3.5 text-[13px] font-medium"
		>
			Buka /artikel <ExternalLink className="size-3.5" />
		</a>
	);

	let data: { hari: string; artikel: ArtikelWebsite[] };
	try {
		data = await ambilArtikelWebsite();
	} catch (e) {
		return (
			<Container size="xl" className="space-y-4">
				<SectionHeader title="Artikel Website" actions={bukaSitus} />
				<EmptyState
					icon={Newspaper}
					title="Belum tersambung ke website"
					description={`Kunci penghubung belum cocok (WEBSITE_OPS_SECRET di Tetra Ops harus sama dengan OPS_SECRET di website). Detail: ${(e as Error).message}`}
				/>
			</Container>
		);
	}

	const supabase = await createClient();
	const [kinerja, dibacaR] = await Promise.all([
		kinerjaPerHalaman(data.hari),
		supabase.rpc("website_dibaca", { p_hari: 30 }),
	]);
	// Penghitung kunjungan website (DR-081). Galat ditampilkan "—" per baris, tidak dianggap 0.
	const dibaca = dibacaR.error
		? null
		: new Map(
				((dibacaR.data ?? []) as { path: string; jumlah: number }[]).map(
					(x) => [x.path, Number(x.jumlah)],
				),
			);
	const teksDibaca = (a: ArtikelWebsite) =>
		a.keadaan !== "tayang" || !dibaca
			? "—"
			: new Intl.NumberFormat("id-ID").format(dibaca.get(a.path) ?? 0);
	const semua = [...data.artikel].sort((a, b) =>
		a.terbit < b.terbit ? 1 : -1,
	);
	const hitung = (k: ArtikelWebsite["keadaan"]) =>
		semua.filter((a) => a.keadaan === k).length;
	const berikut = semua
		.filter((a) => a.keadaan === "terjadwal")
		.sort((a, b) => (a.terbit < b.terbit ? -1 : 1))[0];
	const tampil = keadaan ? semua.filter((a) => a.keadaan === keadaan) : semua;
	const jumlah = (n: string) =>
		n ? hitung(n as ArtikelWebsite["keadaan"]) : semua.length;

	const teksKinerja = (a: ArtikelWebsite) => {
		if (a.keadaan !== "tayang") return "—";
		if (kinerja.status === "belum") return "Belum tersambung";
		if (kinerja.status === "galat") return "Search Console menolak";
		const g = kinerja.peta.get(a.path);
		return `${g?.klik ?? 0} / ${g?.tayang ?? 0}`;
	};

	return (
		<Container size="xl" className="space-y-4">
			<SectionHeader title="Artikel Website" actions={bukaSitus} />

			<p className="text-muted-foreground max-w-3xl text-sm text-pretty">
				Artikel di tetraphoto.com/artikel tayang otomatis pada tanggalnya (00.05
				WIB) dan langsung dikabarkan ke Bing lewat IndexNow. Untuk Google, minta
				pengindeksannya di halaman SEO &amp; GEO.
			</p>

			<KpiRow className="lg:grid-cols-3">
				<KpiCard
					icon={CalendarClock}
					label="Tayang berikutnya"
					value={berikut ? tgl(berikut.terbit) : "—"}
					hint={berikut ? berikut.judul : "Semua artikel sudah tayang"}
					accent="sky"
				/>
				<KpiCard
					icon={CircleCheck}
					label="Sudah tayang"
					value={String(hitung("tayang"))}
					accent="emerald"
				/>
				<KpiCard
					icon={CalendarClock}
					label="Terjadwal"
					value={String(hitung("terjadwal"))}
					accent="amber"
				/>
			</KpiRow>

			<div className="hide-scrollbar flex items-center gap-1.5 overflow-x-auto">
				{FILTER.map((f) => {
					const aktif = keadaan === f.nilai;
					return (
						<Link
							key={f.nilai || "semua"}
							href={f.nilai ? `?keadaan=${f.nilai}` : "?"}
							aria-current={aktif ? "true" : undefined}
							className={cn(
								"inline-flex h-9 shrink-0 items-center gap-2 rounded-full border px-3.5 text-[13px] font-medium transition-colors",
								aktif
									? "border-foreground bg-foreground text-background"
									: "border-border-default bg-card text-foreground/70 hover:bg-secondary hover:text-foreground",
							)}
						>
							{f.label}
							<span className="tabular-nums opacity-70">{jumlah(f.nilai)}</span>
						</Link>
					);
				})}
			</div>

			<section className={cn(KARTU, "overflow-hidden")}>
				{tampil.length === 0 ? (
					<EmptyState
						variant="inline"
						icon={Newspaper}
						title="Tidak ada artikel di sini"
					/>
				) : (
					<>
						{/* HP: kartu per artikel, bukan tabel yang digeser ke samping. */}
						<ul className="divide-border-subtle divide-y md:hidden">
							{tampil.map((a) => (
								<li key={a.slug} className="space-y-1 px-4 py-3.5">
									<div className="flex items-center justify-between gap-3">
										<span className="text-muted-foreground text-xs tabular-nums">
											{tgl(a.terbit)} · {a.kategori}
										</span>
										<BadgeKeadaan keadaan={a.keadaan} />
									</div>
									{a.keadaan === "tayang" ? (
										<a
											href={SITUS + a.path}
											target="_blank"
											rel="noreferrer"
											className="text-foreground block text-sm font-medium hover:underline"
										>
											{a.judul}
										</a>
									) : (
										<p className="text-foreground text-sm font-medium">
											{a.judul}
										</p>
									)}
									<p className="text-muted-foreground text-xs">
										{a.keyword}
										{a.keadaan === "tayang" &&
											` · dibaca 30 hari: ${teksDibaca(a)} · klik / tampil Google: ${teksKinerja(a)}`}
									</p>
								</li>
							))}
						</ul>
						<div className="hidden overflow-x-auto md:block">
							<table className="w-full min-w-[860px] text-sm">
								<thead className="border-border-subtle text-muted-foreground border-b text-left text-xs">
									<tr>
										<th className="px-4 py-3 font-medium sm:pl-6">Tayang</th>
										<th className="px-4 py-3 font-medium">
											Artikel &amp; kata kunci
										</th>
										<th className="px-4 py-3 font-medium">Kategori</th>
										<th className="px-4 py-3 font-medium">Keadaan</th>
										<th className="px-4 py-3 text-right font-medium">
											Dibaca 30 hari
										</th>
										<th className="px-4 py-3 text-right font-medium sm:pr-6">
											Klik / tampil Google
										</th>
									</tr>
								</thead>
								<tbody className="divide-border-subtle divide-y">
									{tampil.map((a) => {
										return (
											<tr key={a.slug} className="align-top">
												<td className="px-4 py-3 whitespace-nowrap tabular-nums sm:pl-6">
													{tgl(a.terbit)}
												</td>
												<td className="px-4 py-3">
													{a.keadaan === "tayang" ? (
														<a
															href={SITUS + a.path}
															target="_blank"
															rel="noreferrer"
															className="text-foreground font-medium hover:underline"
														>
															{a.judul}
														</a>
													) : (
														<p className="text-foreground font-medium">
															{a.judul}
														</p>
													)}
													<p className="text-muted-foreground text-xs">
														{a.keyword}
													</p>
												</td>
												<td className="px-4 py-3">{a.kategori}</td>
												<td className="px-4 py-3">
													<BadgeKeadaan keadaan={a.keadaan} />
												</td>
												<td className="px-4 py-3 text-right tabular-nums">
													{teksDibaca(a)}
												</td>
												<td className="px-4 py-3 text-right tabular-nums sm:pr-6">
													{teksKinerja(a)}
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
		</Container>
	);
}

function BadgeKeadaan({ keadaan }: { keadaan: ArtikelWebsite["keadaan"] }) {
	return keadaan === "tayang" ? (
		<Badge variant="success">
			<CircleCheck />
			Tayang
		</Badge>
	) : (
		<Badge variant="info">
			<CalendarClock />
			Terjadwal
		</Badge>
	);
}
