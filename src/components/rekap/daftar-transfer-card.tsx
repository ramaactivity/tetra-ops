"use client";

import { Send } from "lucide-react";
import { RekapCard, SectionHeader } from "@/components/rekap/rekap-ui";
import { toast } from "@/components/ui/toaster";
import { formatRupiah } from "@/lib/format";
import type { TransferRow } from "@/lib/rekap/transfer-list";
import { cn } from "@/lib/utils";

function salin(text: string, label: string) {
	navigator.clipboard
		.writeText(text)
		.then(() => toast.success(`${label} disalin`))
		.catch(() => toast.error("Gagal menyalin"));
}

/** "BCA 1234 5678 a.n. Fajar" → "12345678" (yang ditempel ke m-banking). */
const nomorRekening = (s: string) =>
	(s.match(/\d[\d\s.-]{4,}\d/)?.[0] ?? s).replace(/\D/g, "") || s;

/**
 * Siapa saja & berapa yang harus ditransfer untuk acara ini (Rama 15 Des
 * 2026) — satu daftar ringkas. Bayarnya tetap lewat kartu masing-masing
 * (Fee crew, Komisi, settle); kartu ini cuma rangkuman + salin cepat.
 */
export function DaftarTransferCard({ rows }: { rows: TransferRow[] }) {
	const belum = rows.filter((r) => !r.paid);
	const totalBelum = belum.reduce((t, r) => t + r.amount, 0);

	return (
		<RekapCard id="transfer" className="scroll-mt-24 space-y-3">
			<SectionHeader
				icon={Send}
				title="Yang perlu ditransfer"
				description={
					belum.length ? (
						<>
							Belum dibayar{" "}
							<span
								className="tabular font-medium text-foreground"
								data-nominal
							>
								{formatRupiah(totalBelum)}
							</span>{" "}
							ke {belum.length} penerima. Ketuk nominal atau nomor rekening
							untuk menyalin.
						</>
					) : (
						"Semua sudah dibayar."
					)
				}
			/>
			<ul className="divide-y divide-border-default overflow-hidden rounded-xl border border-border-default bg-card">
				{rows.map((r) => (
					<li
						key={r.key}
						className={cn(
							"flex min-h-11 items-start gap-3 px-3 py-2.5",
							r.paid && "opacity-60",
						)}
					>
						<div className="min-w-0 flex-1">
							<p className="truncate text-[13px] font-medium text-foreground">
								{r.name}
							</p>
							<p className="text-[12px] leading-snug text-muted-foreground">
								{r.what}
								{r.rekening && !r.paid ? (
									<>
										{" · "}
										<button
											type="button"
											onClick={() =>
												salin(
													nomorRekening(r.rekening as string),
													"No. rekening",
												)
											}
											className="rounded-full font-medium text-foreground underline decoration-dotted underline-offset-2 transition-transform duration-150 ease-out active:scale-[0.97]"
										>
											{r.rekening}
										</button>
									</>
								) : null}
							</p>
						</div>
						<div className="shrink-0 text-right">
							<button
								type="button"
								disabled={r.paid}
								onClick={() => salin(String(r.amount), "Nominal")}
								className="tabular block text-[13px] font-semibold text-foreground transition-transform duration-150 ease-out active:scale-[0.97] disabled:active:scale-100"
								data-nominal
							>
								{formatRupiah(r.amount)}
							</button>
							<span
								className={cn(
									"text-[11.5px] font-medium",
									r.paid
										? "text-emerald-700 dark:text-emerald-300"
										: "text-amber-700 dark:text-amber-300",
								)}
							>
								{r.paid ? "Sudah" : "Belum"}
							</span>
						</div>
					</li>
				))}
			</ul>
		</RekapCard>
	);
}
