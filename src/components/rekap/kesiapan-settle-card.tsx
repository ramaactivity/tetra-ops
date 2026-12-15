import {
	CircleAlert,
	CircleCheck,
	CircleDot,
	ClipboardCheck,
} from "lucide-react";
import type { ReactNode } from "react";
import Link from "@/components/ui/intent-link";
import { formatRupiah } from "@/lib/format";
import type { Cek } from "@/lib/rekap/kesiapan";
import { RekapCard, SectionHeader } from "./rekap-ui";

const ICON = {
	ok: { Icon: CircleCheck, cls: "text-emerald-600 dark:text-emerald-400" },
	cek: { Icon: CircleDot, cls: "text-amber-600 dark:text-amber-400" },
	perlu: { Icon: CircleAlert, cls: "text-rose-600 dark:text-rose-400" },
} as const;

/**
 * Kesiapan settle (owner 24 Nov 2026): yang masih bikin angka settle salah
 * tampil di atas, lengkap dengan biaya lapangan — supaya owner menyetujui
 * rekap dengan melihat uangnya, bukan hanya bahan.
 */
export function KesiapanSettleCard({
	cek,
	biaya,
	extendAksi,
}: {
	cek: Cek[];
	biaya: Array<{
		label: string;
		amount: number;
		/** "Dibayar pakai": Uang jalan Kuku · Kartu E-toll Flazz · Fahmi (owner) … */
		payer: string;
		notaUrl: string | null;
		/** Beberapa bukti berlabel (transport online: Berangkat & Pulang). */
		notas?: Array<{ label: string; url: string | null }>;
		/** false = tap kartu / saldo titipan — tak ada struk yang ditunggu. */
		perluNota?: boolean;
	}>;
	/** Tombol tagihkan extend — tampil di baris "extend" yang belum ditagih. */
	extendAksi?: ReactNode;
}) {
	const perlu = cek.filter((c) => c.level === "perlu").length;
	const dicek = cek.filter((c) => c.level === "cek").length;
	// Yang bermasalah dulu; yang beres di bawah.
	const order = { perlu: 0, cek: 1, ok: 2 } as const;
	const sorted = [...cek].sort((a, b) => order[a.level] - order[b.level]);
	const totalBiaya = biaya.reduce((t, b) => t + b.amount, 0);
	// Dikelompokkan per "dibayar pakai" — pola laporan pengeluaran: owner
	// membaca siapa keluar uang berapa, lalu rinciannya.
	const kelompok = [
		...biaya
			.reduce(
				(m, b) => m.set(b.payer, [...(m.get(b.payer) ?? []), b]),
				new Map<string, typeof biaya>(),
			)
			.entries(),
	];
	return (
		<RekapCard className="space-y-3">
			<SectionHeader
				icon={ClipboardCheck}
				title="Kesiapan settle"
				description={
					perlu > 0
						? `${perlu} hal perlu dibereskan${dicek ? `, ${dicek} perlu dicek` : ""} sebelum settle.`
						: dicek > 0
							? `${dicek} hal perlu dicek — settle sudah boleh.`
							: "Semua beres — siap di-settle."
				}
			/>
			<ul className="divide-y divide-border-subtle">
				{sorted.map((c) => {
					const { Icon, cls } = ICON[c.level];
					return (
						<li
							key={c.key}
							className="flex flex-wrap items-start gap-x-2.5 gap-y-1.5 py-2"
						>
							<Icon className={`mt-0.5 size-4 shrink-0 ${cls}`} aria-hidden />
							<div className="min-w-0 flex-1 basis-56">
								<p className="text-[13px] font-medium text-foreground">
									{c.judul}
								</p>
								{c.detail ? (
									<p className="text-[12px] text-muted-foreground">
										{c.detail}
									</p>
								) : null}
							</div>
							{c.key === "extend" && c.level === "perlu" && extendAksi ? (
								extendAksi
							) : c.href && c.aksi ? (
								<Link
									href={c.href}
									className="ml-6.5 shrink-0 rounded-full border border-border-default px-3 py-1 text-[12px] font-medium hover:bg-secondary sm:ml-0"
								>
									{c.aksi}
								</Link>
							) : null}
						</li>
					);
				})}
			</ul>
			{biaya.length > 0 ? (
				<div className="rounded-xl bg-secondary/60 p-3">
					<div className="flex items-baseline justify-between gap-2 border-b border-border-subtle pb-2">
						<p className="text-[13px] font-semibold text-foreground">
							Biaya lapangan dari rekap
						</p>
						<p
							className="tabular text-[13px] font-semibold text-foreground"
							data-nominal
						>
							{formatRupiah(totalBiaya)}
						</p>
					</div>
					<div className="divide-y divide-border-subtle">
						{kelompok.map(([payer, items]) => (
							<section key={payer} className="py-2.5 last:pb-0">
								<div className="flex items-baseline justify-between gap-3 text-[12.5px]">
									<h4 className="min-w-0 font-medium text-foreground">
										{payer}
									</h4>
									<span
										className="tabular shrink-0 font-medium text-foreground"
										data-nominal
									>
										{formatRupiah(items.reduce((t, b) => t + b.amount, 0))}
									</span>
								</div>
								<ul className="mt-1 space-y-0.5">
									{items.map((b) => (
										<li
											key={`${b.label}-${b.amount}`}
											className="flex items-baseline justify-between gap-3 text-[12.5px] text-muted-foreground"
										>
											<span className="min-w-0">
												{b.label}
												{b.notas ? (
													b.notas.map((n) =>
														n.url ? (
															<a
																key={n.label}
																href={n.url}
																target="_blank"
																rel="noopener noreferrer"
																className="ml-2 underline underline-offset-2 hover:text-foreground"
															>
																{n.label}
															</a>
														) : (
															<span
																key={n.label}
																className="ml-2 text-amber-700 dark:text-amber-300"
															>
																tanpa nota {n.label.toLowerCase()}
															</span>
														),
													)
												) : b.notaUrl ? (
													<a
														href={b.notaUrl}
														target="_blank"
														rel="noopener noreferrer"
														className="ml-2 underline underline-offset-2 hover:text-foreground"
													>
														Nota
													</a>
												) : b.perluNota ? (
													<span className="ml-2 text-amber-700 dark:text-amber-300">
														tanpa nota
													</span>
												) : null}
											</span>
											{/* Satu biaya saja → angkanya sudah di judul kelompok. */}
											{items.length > 1 ? (
												<span className="tabular shrink-0" data-nominal>
													{formatRupiah(b.amount)}
												</span>
											) : null}
										</li>
									))}
								</ul>
							</section>
						))}
					</div>
				</div>
			) : null}
		</RekapCard>
	);
}
