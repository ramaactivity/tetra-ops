"use client";

import { AlertTriangle, Calculator, HandCoins, PiggyBank } from "lucide-react";
import {
	AmountRow,
	ResultRow,
	Step,
	StepBadge,
} from "@/components/finance/money-ui";
import { EventHealth } from "@/components/rekap/event-health";
import { RekapCard, SectionHeader } from "@/components/rekap/rekap-ui";
import type {
	HppBreakdown,
	OpexBreakdown,
	ProfitPreview,
} from "@/lib/actions/profit-preview";
import { formatRupiah, formatSignedRupiah } from "@/lib/format";
import { cn } from "@/lib/utils";

/**
 * "Hitungan untung event" — dibaca orang awam dari atas ke bawah:
 *   uang masuk → uang keluar → untung bersih → dibagi ke mana → sisa kas.
 *
 * Angka tetap dari mesin settlement (profit-preview.ts); kartu ini hanya
 * menyusun ulang supaya jelas. Satu hal yang sengaja dibuat jujur: dana
 * cadangan & bagi hasil owner dihitung settle dari untung SEBELUM pengeluaran
 * lain, padahal pengeluaran lain juga dibayar dari kas — jadi "sisa untuk kas
 * usaha" = untung bersih − pembagian, bukan operating cash versi settle.
 */

type Props = {
	preview: ProfitPreview;
	/**
	 * Biaya lapangan dibayar owner yang BELUM dibukukan. Dipotong dari untung
	 * walau belum jadi jurnal — uangnya sudah keluar.
	 */
	ownerPaidPending?: number;
	/** Acara compliment (hadiah dari Tetra) — rugi dibaca sebagai biaya hadiah. */
	compliment?: boolean;
	className?: string;
};

const HPP_LABELS: Record<keyof Omit<HppBreakdown, "total">, string> = {
	mediaset: "Media set (kertas & tinta)",
	sleeve: "Sleeve",
	flashdisk: "Flashdisk",
	pouch: "Pouch",
	photomagnet: "Photomagnet",
	keychain: "Keychain",
	bonus: "Bonus klien",
	other: "Lainnya",
};

const OPEX_LABELS: Record<
	keyof Omit<OpexBreakdown, "total" | "owner_paid_total">,
	string
> = {
	fee_lead: "Fee crew lead",
	fee_asisten: "Fee asisten",
	fee_crew_c: "Fee crew C",
	fee_extra: "Bonus crew",
	reimbursement: "Reimbursement",
	transport: "Transport",
	bensin: "Bensin",
	toll: "Tol",
	parking: "Parkir",
	konsumsi: "Konsumsi",
	misc: "Lain-lain",
	komisi_vendor: "Komisi vendor",
	komisi_relasi: "Komisi relasi",
	komisi_sales: "Komisi sales Tetra",
};

type Line = { label: string; value: number; note?: string };

export function ProfitPreviewCard({
	preview,
	ownerPaidPending = 0,
	compliment = false,
	className,
}: Props) {
	const ex = preview.extra;

	// ── Uang masuk ──
	const masukLines: Line[] = [
		{ label: "Harga paket", value: preview.revenue_gross },
		...(preview.addon_revenue > 0
			? [{ label: "Add-on", value: preview.addon_revenue }]
			: []),
		...(preview.discount_total > 0
			? [{ label: "Diskon", value: -preview.discount_total }]
			: []),
		...ex.items
			.filter((i) => i.direction === "masuk")
			.map((i) => ({
				label: i.label,
				value: i.amount,
				note: "pemasukan lain",
			})),
	];
	const uangMasuk = preview.revenue_net + ex.incomeTotal;

	// ── Uang keluar ──
	const hppLines: Line[] = (
		Object.keys(HPP_LABELS) as Array<keyof typeof HPP_LABELS>
	)
		.filter((k) => preview.hpp[k] !== 0)
		.map((k) => ({ label: HPP_LABELS[k], value: preview.hpp[k] }));
	// Komisi (vendor/relasi/sales) bukan biaya crew & jalan — kelompok sendiri.
	const opexKeys = (
		Object.keys(OPEX_LABELS) as Array<keyof typeof OPEX_LABELS>
	).filter((k) => preview.opex[k] !== 0);
	const isKomisi = (k: string) => k.startsWith("komisi_");
	const toLine = (k: keyof typeof OPEX_LABELS): Line => ({
		label: OPEX_LABELS[k],
		value: preview.opex[k],
	});
	const opexLines = opexKeys.filter((k) => !isKomisi(k)).map(toLine);
	const komisiLines = opexKeys.filter(isKomisi).map(toLine);
	const komisiTotal =
		preview.opex.komisi_vendor +
		preview.opex.komisi_relasi +
		preview.opex.komisi_sales;
	const lainLines: Line[] = [
		...ex.items
			.filter((i) => i.direction === "keluar")
			.map((i) => ({ label: i.label, value: i.amount })),
		...(ownerPaidPending > 0
			? [
					{
						label: "Dibayar owner, belum dicatat",
						value: ownerPaidPending,
						note: "catat di kartu Pemasukan / pengeluaran lain",
					},
				]
			: []),
	];
	const lainTotal = ex.expenseTotal + ownerPaidPending;
	const uangKeluar = preview.total_biaya + lainTotal;

	// ── Hasil ──
	const untung = uangMasuk - uangKeluar;
	const rugi = untung < 0;
	// Compliment: "rugi" = biaya hadiah yang memang ditanggung Tetra, bukan alarm.
	const hadiah = compliment && rugi;
	const persen = uangMasuk > 0 ? (untung / uangMasuk) * 100 : 0;

	// ── Pembagian — aturan settle (profit-allocation.ts): dana cadangan
	// dikorbankan dulu, bagi hasil owner dihapus kalau untung tidak cukup.
	const al = preview.allocation;
	const cadangan = al.sinkingTotal;
	const bagiHasil = al.ownerPool;
	const sisaKas = untung - cadangan - bagiHasil - al.arrearsPaid;

	return (
		<RekapCard className={cn("space-y-4", className)}>
			<SectionHeader
				icon={Calculator}
				title="Hitungan untung event"
				description="Uang masuk dikurangi semua biaya, lalu dibagi. Ikut berubah saat rekap diubah."
			/>

			<EventHealth
				uangMasuk={uangMasuk}
				bahan={preview.hpp.total}
				operasional={preview.opex.total - komisiTotal}
				komisi={komisiTotal}
				lain={lainTotal - (preview.backdrop?.biaya ?? 0)}
				backdrop={preview.backdrop}
				untung={untung}
			/>

			{/* 1. Uang masuk */}
			<Step
				n={1}
				title="Uang masuk"
				total={uangMasuk}
				groups={[{ title: null, lines: masukLines }]}
			/>

			{/* 2. Uang keluar */}
			<Step
				n={2}
				title="Uang keluar"
				total={-uangKeluar}
				groups={[
					{
						title: "Bahan habis pakai",
						hint: "kertas, tinta & souvenir yang habis dipakai",
						lines: hppLines,
						empty: "Belum ada pemakaian bahan tercatat",
					},
					{
						title: "Crew & operasional",
						hint: "bayar crew & ongkos jalan",
						lines: opexLines,
						empty: "Belum ada biaya operasional tercatat",
						footnote:
							preview.opex.owner_paid_total > 0
								? `${formatRupiah(preview.opex.owner_paid_total)} yang dibayar owner ada di Pengeluaran lain (supaya tidak dobel).`
								: undefined,
					},
					...(komisiLines.length > 0
						? [
								{
									title: "Komisi",
									hint: "vendor, relasi & sales",
									lines: komisiLines,
								},
							]
						: []),
					...(lainLines.length > 0
						? [
								{
									title: "Pengeluaran lain",
									hint: "dari kartu Pemasukan / pengeluaran lain",
									lines: lainLines,
								},
							]
						: []),
				]}
			/>

			{/* Hasil */}
			<ResultRow
				label={
					hadiah
						? "Biaya compliment (hadiah dari Tetra)"
						: rugi
							? "Rugi event"
							: "Untung bersih event"
				}
				sub={
					hadiah
						? "Acara gratis — crew & biaya tetap dibayar, ditanggung Tetra"
						: uangMasuk > 0
							? `Uang masuk − uang keluar · ${persen.toFixed(1).replace(".", ",")}% dari uang masuk`
							: "Uang masuk − uang keluar"
				}
				value={untung}
				tone={hadiah ? "neutral" : rugi ? "loss" : "profit"}
			/>

			{/* 3. Dibagi ke mana */}
			<section className="rounded-2xl border border-border-subtle bg-secondary/40 p-4">
				<div className="flex items-start gap-3">
					<StepBadge n={3} />
					<div className="min-w-0 flex-1 space-y-3">
						<div>
							<h4 className="text-[14px] font-semibold text-foreground">
								Untungnya dibagi ke mana
							</h4>
							<p className="mt-0.5 text-[12.5px] leading-snug text-muted-foreground">
								Saat settle, bagi hasil owner diambil dulu, sisanya disisihkan
								ke dana cadangan.
							</p>
						</div>

						{al.status !== "penuh" ? (
							<AllocationWarning
								status={al.status}
								available={al.available}
								sinkingTarget={al.sinkingTarget}
								sinkingTotal={al.sinkingTotal}
								ownerPoolTarget={al.ownerPoolTarget}
							/>
						) : null}

						<div className="space-y-1.5">
							<AmountRow
								label={
									al.ownerPoolTarget === 0
										? "Bagi hasil owner (dimatikan)"
										: al.arrearsCreated > 0
											? "Bagi hasil owner (ditunda)"
											: "Bagi hasil owner"
								}
								value={-bagiHasil}
								muted
							/>
							<AmountRow
								label={
									cadangan < al.sinkingTarget
										? `Dana cadangan (target ${formatRupiah(al.sinkingTarget)})`
										: "Disisihkan ke dana cadangan"
								}
								value={-cadangan}
								muted
							/>
							{al.arrearsPaid > 0 ? (
								<AmountRow
									label="Lunasi bagi hasil tertunda event sebelumnya"
									value={-al.arrearsPaid}
									muted
								/>
							) : null}
						</div>
						{al.arrearsPaid > 0 ? (
							<p className="flex gap-2 rounded-xl bg-emerald-50 px-3 py-2 text-[12.5px] leading-snug text-emerald-900">
								<HandCoins className="mt-0.5 size-4 shrink-0" />
								<span>
									Subsidi silang: sisa untung event ini melunasi{" "}
									<b>{formatRupiah(al.arrearsPaid)}</b> bagi hasil owner yang
									tertunda dari event sebelumnya.
								</span>
							</p>
						) : null}
						<div className="border-t border-border-default pt-3">
							<div className="flex items-baseline justify-between gap-3">
								<span className="flex items-center gap-2 text-[14px] font-semibold text-foreground">
									<PiggyBank className="size-4 text-muted-foreground" />
									Sisa untuk kas usaha
								</span>
								<span
									data-nominal
									className={cn(
										"tabular shrink-0 whitespace-nowrap text-[20px] font-bold tracking-[-0.01em]",
										sisaKas < 0 && !compliment
											? "text-amber-700"
											: "text-foreground",
									)}
								>
									{formatSignedRupiah(sisaKas)}
								</span>
							</div>
							{sisaKas < 0 ? (
								compliment ? (
									<p className="mt-2 rounded-xl bg-secondary px-3 py-2 text-[12.5px] leading-snug text-foreground/80">
										Acara compliment — kas usaha menanggung{" "}
										<b>{formatRupiah(-sisaKas)}</b> sebagai hadiah dari Tetra.
										Tidak ada bagi hasil &amp; dana cadangan dari acara ini.
									</p>
								) : (
									<p className="mt-2 rounded-xl bg-amber-50 px-3 py-2 text-[12.5px] leading-snug text-amber-900">
										Event ini <b>rugi {formatRupiah(-sisaKas)}</b> — kas usaha
										menutup kekurangannya.
									</p>
								)
							) : null}
							{ownerPaidPending > 0 ? (
								<p className="mt-2 text-[11.5px] leading-snug text-muted-foreground">
									Ada biaya dibayar owner yang belum dicatat (
									<span className="tabular">
										{formatRupiah(ownerPaidPending)}
									</span>
									). Catat dulu sebelum settle supaya pembagian di atas tepat.
								</p>
							) : null}
						</div>
					</div>
				</div>
			</section>
		</RekapCard>
	);
}

// ─────────────────────────────────────────────────────────────────────────

/** Peringatan saat untung tidak cukup untuk pembagian penuh. */
function AllocationWarning({
	status,
	available,
	sinkingTarget,
	sinkingTotal,
	ownerPoolTarget,
}: {
	status: "cadangan_dikurangi" | "tanpa_pembagian";
	available: number;
	sinkingTarget: number;
	sinkingTotal: number;
	ownerPoolTarget: number;
}) {
	let text: React.ReactNode;
	if (ownerPoolTarget === 0) {
		// Saklar bagi hasil owner acara ini mati (mis. compliment).
		text = (
			<>
				Bagi hasil owner <b>dimatikan</b> untuk acara ini — tidak dibagi dan
				tidak jadi tunggakan.
				{available <= 0
					? " Dana cadangan tidak disisihkan karena acara tidak untung."
					: ""}
			</>
		);
	} else if (status === "cadangan_dikurangi") {
		text = (
			<>
				Untung bersih belum cukup untuk dana cadangan penuh. Bagi hasil owner
				tetap <b>{formatRupiah(ownerPoolTarget)}</b>, dana cadangan dikurangi
				dari {formatRupiah(sinkingTarget)} jadi{" "}
				<b>{formatRupiah(sinkingTotal)}</b>.
			</>
		);
	} else if (available > 0) {
		text = (
			<>
				Untung bersih <b>{formatRupiah(available)}</b> lebih kecil dari bagi
				hasil owner ({formatRupiah(ownerPoolTarget)}). Dana cadangan tidak
				disisihkan dan bagi hasil owner <b>ditunda</b> — dicatat sebagai
				tunggakan, dibayar dari sisa untung event berikutnya.
			</>
		);
	} else {
		text = (
			<>
				Event ini <b>tidak untung</b> setelah semua biaya. Dana cadangan tidak
				disisihkan; bagi hasil owner ({formatRupiah(ownerPoolTarget)})
				<b> ditunda</b> sebagai tunggakan untuk event berikutnya.
			</>
		);
	}
	return (
		<div className="flex gap-2.5 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2.5 text-[12.5px] leading-snug text-amber-900">
			<AlertTriangle className="mt-0.5 size-4 shrink-0" />
			<p>{text}</p>
		</div>
	);
}
