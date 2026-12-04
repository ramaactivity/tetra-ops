"use client";

import {
	Check,
	CircleAlert,
	CircleCheck,
	CircleDashed,
	Copy,
	ExternalLink,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
	Disclosure,
	DisclosurePanel,
	DisclosureTrigger,
} from "@/components/ui/disclosure";
import type { HalamanIndeks } from "@/lib/seo/minta-indeks";
import { cn } from "@/lib/utils";
import { aksiBatalTandaiIndeks, aksiTandaiIndeks } from "./aksi";

type Props = {
	belum: HalamanIndeks[];
	selesai: HalamanIndeks[];
	diGoogle: number;
	total: number;
	dicek: string | null;
	terpakai: number;
	jatah: number;
	hariIni: string;
	situs: string;
	properti: string;
	galat: string | null;
};

const KARTU =
	"border-border-subtle bg-card rounded-2xl border shadow-[var(--shadow-level-2)]";

/**
 * Minta Google mampir: giliran hari ini = halaman terpenting yang belum diminta & belum di Google,
 * sebanyak sisa jatah. Alur: Buka di Search Console → Minta pengindeksan → Tandai di sini.
 */
export function MintaIndeks({
	belum,
	selesai,
	diGoogle,
	total,
	dicek,
	terpakai,
	jatah,
	hariIni,
	situs,
	properti,
	galat,
}: Props) {
	const sisa = Math.max(0, jatah - terpakai);
	const giliran = belum.slice(0, sisa);
	const antrean = belum.slice(sisa);
	const masihMenunggu = selesai.filter(
		(h) => h.diminta && h.google?.status !== "di_google",
	).length;
	const dipakai = Math.min(terpakai, jatah);

	return (
		<section className={cn(KARTU, "p-4 sm:p-6")}>
			<h2 className="type-heading">Minta Google mampir</h2>
			<p className="text-muted-foreground mt-1 text-sm text-pretty">
				Klik <span className="text-foreground font-medium">Buka</span>, lalu di
				Search Console klik &ldquo;Minta pengindeksan&rdquo;. Setelah itu klik{" "}
				<span className="text-foreground font-medium">Tandai</span> di sini
				supaya tercatat dan tidak diminta dua kali.
			</p>

			{galat ? (
				<p className="text-muted-foreground mt-4 rounded-xl border border-dashed px-4 py-3 text-sm">
					Daftar halaman gagal dimuat dari sitemap website ({galat}). Muat ulang
					halaman sebentar lagi.
				</p>
			) : (
				<>
					<div className="border-border-subtle mt-4 rounded-xl border px-4 py-3">
						<p className="text-muted-foreground flex items-baseline justify-between gap-3 text-sm">
							<span>Jatah hari ini</span>
							<span className="text-foreground font-semibold tabular-nums">
								{dipakai}{" "}
								<span className="text-muted-foreground font-normal">
									dari {jatah} terpakai
								</span>
							</span>
						</p>
						<div
							className="bg-secondary mt-2 h-1.5 overflow-hidden rounded-full"
							role="progressbar"
							aria-label="Jatah minta pengindeksan hari ini"
							aria-valuemin={0}
							aria-valuemax={jatah}
							aria-valuenow={dipakai}
						>
							<div
								className="bg-primary h-full rounded-full"
								style={{ width: `${(dipakai / jatah) * 100}%` }}
							/>
						</div>
						<p className="text-muted-foreground mt-2 text-[13px] text-pretty">
							{dicek
								? `${diGoogle} dari ${total} halaman sudah ada di Google · dicek ${dicek}`
								: "Status di Google dicek otomatis tiap pagi 06.45."}
							{masihMenunggu > 0 &&
								` · ${masihMenunggu} sudah diminta, menunggu Google`}
						</p>
					</div>

					{giliran.length ? (
						<ul className="divide-border-subtle border-border-subtle mt-3 divide-y rounded-xl border">
							{giliran.map((h) => (
								<BarisBelum
									key={h.path}
									h={h}
									situs={situs}
									properti={properti}
								/>
							))}
						</ul>
					) : (
						<p className="text-muted-foreground mt-3 text-sm text-pretty">
							{belum.length
								? "Jatah hari ini sudah habis. Giliran berikutnya muncul lagi besok setelah tengah malam."
								: "Semua halaman sudah diminta atau sudah ada di Google. Artikel baru otomatis muncul di sini."}
						</p>
					)}

					{antrean.length > 0 && (
						<Lipat judul="Antrean berikutnya" jumlah={antrean.length}>
							{antrean.map((h) => (
								<BarisBelum
									key={h.path}
									h={h}
									situs={situs}
									properti={properti}
								/>
							))}
						</Lipat>
					)}
					{selesai.length > 0 && (
						<Lipat
							judul="Sudah diminta atau sudah di Google"
							jumlah={selesai.length}
						>
							{selesai.map((h) => (
								<li
									key={h.path}
									className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5 px-4 py-2.5"
								>
									<span className="min-w-0 flex-1">
										<span className="text-foreground block truncate text-sm font-medium">
											{namaPath(h.path)}
										</span>
										<span className="text-muted-foreground block text-xs">
											{h.diminta
												? teksDiminta(h.diminta, hariIni)
												: "Masuk Google tanpa diminta"}
										</span>
									</span>
									<StatusGoogle h={h} />
								</li>
							))}
						</Lipat>
					)}
				</>
			)}
		</section>
	);
}

const namaPath = (p: string) => (p === "/" ? "/ (beranda)" : p);

const fmtHari = (iso: string) =>
	new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jakarta" }).format(
		new Date(iso),
	);
const fmtTanggal = (iso: string) =>
	new Intl.DateTimeFormat("id-ID", {
		day: "numeric",
		month: "short",
		timeZone: "Asia/Jakarta",
	}).format(new Date(iso));

/** "Diminta hari ini" / "Diminta kemarin" / "Diminta 2 Des". */
function teksDiminta(iso: string, hariIni: string) {
	const hari = fmtHari(iso);
	const kemarin = fmtHari(
		new Date(
			new Date(`${hariIni}T12:00:00+07:00`).getTime() - 86_400_000,
		).toISOString(),
	);
	return `Diminta ${hari === hariIni ? "hari ini" : hari === kemarin ? "kemarin" : fmtTanggal(iso)}`;
}

function StatusGoogle({ h }: { h: HalamanIndeks }) {
	const g = h.google;
	if (!g)
		return (
			<Badge variant="neutral">
				<CircleDashed />
				Belum dicek
			</Badge>
		);
	return (
		<span title={g.keterangan}>
			{g.status === "di_google" ? (
				<Badge variant="success">
					<CircleCheck />
					Di Google
				</Badge>
			) : g.status === "masalah" ? (
				<Badge variant="danger">
					<CircleAlert />
					Ada masalah
				</Badge>
			) : (
				<Badge variant="warning">
					<CircleDashed />
					Belum di Google
				</Badge>
			)}
		</span>
	);
}

function Lipat({
	judul,
	jumlah,
	children,
}: {
	judul: string;
	jumlah: number;
	children: React.ReactNode;
}) {
	return (
		<Disclosure className="border-border-subtle mt-3 overflow-hidden rounded-xl border">
			<DisclosureTrigger className="rounded-none px-4 py-3">
				<span className="flex items-center justify-between gap-3">
					<span className="text-foreground">{judul}</span>
					<span className="text-muted-foreground font-normal tabular-nums">
						{jumlah}
					</span>
				</span>
			</DisclosureTrigger>
			<DisclosurePanel className="[&>div]:p-0">
				<ul className="divide-border-subtle border-border-subtle divide-y border-t">
					{children}
				</ul>
			</DisclosurePanel>
		</Disclosure>
	);
}

function BarisBelum({
	h,
	situs,
	properti,
}: {
	h: HalamanIndeks;
	situs: string;
	properti: string;
}) {
	const router = useRouter();
	const [sibuk, mulai] = useTransition();
	const url = situs + (h.path === "/" ? "/" : h.path);
	const inspeksi = `https://search.google.com/search-console/inspect?resource_id=${encodeURIComponent(properti)}&id=${encodeURIComponent(url)}`;

	const salin = async () => {
		try {
			await navigator.clipboard.writeText(url);
			toast.success(
				"Alamat tersalin. Tempel di kotak periksa URL Search Console.",
			);
		} catch {
			toast.error(`Browser menolak menyalin. Ketik manual: ${url}`);
		}
	};
	const tandai = () =>
		mulai(async () => {
			const r = await aksiTandaiIndeks(h.path);
			if (!r.ok) {
				toast.error(r.pesan);
				return;
			}
			router.refresh();
			toast.success(`${h.path} ditandai sudah diminta.`, {
				action: {
					label: "Batalkan",
					onClick: () =>
						void aksiBatalTandaiIndeks(r.id).then((b) => {
							if (!b.ok) {
								toast.error("Tidak bisa dibatalkan. Muat ulang halaman.");
								return;
							}
							router.refresh();
							toast("Tanda dibatalkan.");
						}),
				},
			});
		});

	return (
		<li
			className={cn(
				"flex flex-wrap items-center justify-between gap-x-3 gap-y-2 px-4 py-3",
				sibuk && "opacity-60",
			)}
		>
			<span className="min-w-0 flex-1 basis-56">
				<span className="text-foreground block truncate text-sm font-medium">
					{namaPath(h.path)}
				</span>
				<span className="text-muted-foreground block text-xs">
					{h.google?.keterangan ?? "Status di Google belum dicek"}
				</span>
			</span>
			<span className="flex gap-2">
				<Button
					type="button"
					variant="outline"
					size="sm"
					className="rounded-full"
					onClick={salin}
					aria-label={`Salin alamat ${h.path}`}
				>
					<Copy />
					Salin
				</Button>
				<a
					href={inspeksi}
					target="_blank"
					rel="noreferrer"
					className="border-border-default hover:bg-secondary inline-flex h-7 items-center gap-1 rounded-full border px-2.5 text-[12.5px] font-medium"
				>
					Buka <ExternalLink className="size-3.5" />
				</a>
				<Button
					type="button"
					size="sm"
					className="rounded-full"
					onClick={tandai}
					disabled={sibuk}
					aria-label={`Tandai ${h.path} sudah diminta`}
				>
					<Check />
					Tandai
				</Button>
			</span>
		</li>
	);
}
