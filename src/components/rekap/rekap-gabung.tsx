"use client";

import { CheckCircle2, ChevronDown, Info } from "lucide-react";
import { useCallback, useMemo, useState } from "react";
import {
	RekapForm,
	type RekapFormDefaults,
} from "@/components/rekap/rekap-form";
import type { RekapContext } from "@/lib/actions/rekap";
import { formatDateID } from "@/lib/format";
import { cn } from "@/lib/utils";

type Acara = {
	id: string;
	projectId: string;
	name: string;
	time: string | null;
	venue: string | null;
	mode: "create" | "update";
	defaults?: RekapFormDefaults;
	context: RekapContext;
	benchmark: { typical: number; sampleSize: number } | null;
	/** Catatan owner kalau rekap acara ini dikembalikan. */
	dikembalikan: string | null;
};

/**
 * Rekap gabungan (DR-103) — satu halaman untuk semua acara crew hari itu.
 * ① Yang beda tiap acara: form produksi per acara (kartu yang bisa dilipat).
 * ② Perjalanan & uang jalan: sekali isi, dibagi rata di server.
 */
export function RekapGabung({
	tanggal,
	acara,
	uang,
}: {
	tanggal: string;
	acara: Acara[];
	uang: {
		defaults: RekapFormDefaults;
		mode: "create" | "update";
		context: RekapContext;
		alokasiAwal: Record<string, string>;
	};
}) {
	const [snaps, setSnaps] = useState<Record<string, Record<string, string>>>(
		{},
	);
	const [buka, setBuka] = useState<Record<string, boolean>>(() => ({
		[acara[0].id]: true,
	}));
	const onSnap = useCallback(
		(id: string) => (v: Record<string, string>) =>
			setSnaps((s) => ({ ...s, [id]: v })),
		[],
	);
	// Callback stabil per acara supaya form produksi tidak melapor berulang.
	const snapFns = useMemo(
		() => Object.fromEntries(acara.map((a) => [a.id, onSnap(a.id)])),
		[acara, onSnap],
	);

	const status = acara.map((a) => {
		const s = snaps[a.id];
		const cetak = Number(s?.cetak_total ?? a.defaults?.cetak_total ?? 0) || 0;
		const bukti = (s?.proof_photo_urls ?? a.defaults?.proof_photo_urls ?? "")
			.split(/[\n,]/)
			.some((x) => x.trim());
		return {
			cetak,
			kurang:
				cetak <= 0 ? "isi total cetak" : !bukti ? "upload foto bukti" : null,
		};
	});
	const belum = acara.findIndex((_, i) => status[i].kurang);
	const block =
		belum >= 0
			? {
					label: `Lengkapi acara ${belum + 1}`,
					reason: `${acara[belum].name}: ${status[belum].kurang} dulu.`,
				}
			: null;

	return (
		<div className="mt-3 space-y-5">
			<div className="rounded-2xl border border-border-default bg-card p-4 shadow-[var(--shadow-level-1)]">
				<p className="type-caption text-muted-foreground">
					{formatDateID(tanggal)}
				</p>
				<p className="type-heading mt-0.5">{acara.length} acara, satu rekap</p>
				<p className="mt-1 text-[13px] leading-relaxed text-muted-foreground">
					Isi cetak & bukti per acara, lalu biaya perjalanan & uang jalan{" "}
					<span className="font-medium text-foreground">sekali saja</span> —
					sistem membaginya rata ke {acara.length} acara.
				</p>
			</div>

			<section className="space-y-3">
				<h2 className="type-heading px-1">① Yang beda tiap acara</h2>
				{acara.map((a, i) => {
					const open = !!buka[a.id];
					const lengkap = !status[i].kurang;
					return (
						<div
							key={a.id}
							className="overflow-hidden rounded-2xl border border-border-default bg-card shadow-[var(--shadow-level-1)]"
						>
							<button
								type="button"
								aria-expanded={open}
								onClick={() => setBuka((b) => ({ ...b, [a.id]: !open }))}
								className="flex min-h-14 w-full items-center gap-3 px-4 py-3 text-left"
							>
								<div className="min-w-0 flex-1">
									<p className="type-body-strong truncate">{a.name}</p>
									<p className="type-secondary truncate">
										{[a.time, a.venue].filter(Boolean).join(" · ")}
									</p>
								</div>
								<span
									className={cn(
										"inline-flex h-7 shrink-0 items-center gap-1 rounded-full px-2.5 text-[12px] font-semibold",
										lengkap
											? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
											: "bg-amber-500/15 text-amber-700 dark:text-amber-300",
									)}
								>
									{lengkap ? (
										<>
											<CheckCircle2 className="size-3.5" aria-hidden />
											Lengkap
										</>
									) : (
										"Belum"
									)}
								</span>
								<ChevronDown
									className={cn(
										"size-4 shrink-0 text-muted-foreground transition-transform",
										open && "rotate-180",
									)}
									aria-hidden
								/>
							</button>
							{/* Tetap terpasang saat dilipat supaya isian tidak hilang. */}
							<div
								hidden={!open}
								className="border-t border-border-default px-4 pt-4"
							>
								{a.dikembalikan ? (
									<p className="mb-3 rounded-xl border border-rose-200 bg-rose-50/60 p-3 text-[12.5px] leading-relaxed text-rose-900 dark:border-rose-900 dark:bg-rose-950/20 dark:text-rose-200">
										Dikembalikan owner: {a.dikembalikan}
									</p>
								) : null}
								<RekapForm
									eventId={a.id}
									projectId={a.projectId}
									defaults={a.defaults}
									mode={a.mode}
									context={a.context}
									audience="crew"
									cetakBenchmark={a.benchmark}
									bagian="produksi"
									onSnapshot={snapFns[a.id]}
								/>
							</div>
						</div>
					);
				})}
			</section>

			<section className="space-y-3">
				<h2 className="type-heading px-1">
					② Perjalanan & uang jalan hari ini
				</h2>
				<div className="flex items-start gap-2 rounded-2xl border border-sky-200 bg-sky-50/60 p-3 text-[12.5px] leading-relaxed text-foreground/80 dark:border-sky-900/60 dark:bg-sky-950/20">
					<Info className="mt-0.5 size-4 shrink-0 text-sky-600" aria-hidden />
					<p>
						Isi total sehari. Tiap biaya otomatis dibagi rata ke {acara.length}{" "}
						acara. Kalau ada biaya yang cuma untuk satu acara (mis. parkir venue
						malam), ketuk &ldquo;Untuk&rdquo; di bawah nominalnya.
					</p>
				</div>
				<RekapForm
					eventId={acara[0].id}
					projectId={acara[0].projectId}
					defaults={uang.defaults}
					mode={uang.mode}
					context={uang.context}
					audience="crew"
					bagian="uang"
					gabung={{
						eventIds: acara.map((a) => a.id),
						acara: acara.map((a) => ({ id: a.id, name: a.name })),
						produksiJson: JSON.stringify(snaps),
						block,
						cetakTotal: status.reduce((t, s) => t + s.cetak, 0),
						alokasiAwal: uang.alokasiAwal,
					}}
				/>
			</section>
		</div>
	);
}
