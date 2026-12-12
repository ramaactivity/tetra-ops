"use client";

import { ChevronRight, Layers } from "lucide-react";
import { useTransition } from "react";
import { Button } from "@/components/ui/button";
import { useConfirm } from "@/components/ui/confirm-dialog";
import Link from "@/components/ui/intent-link";
import { toast } from "@/components/ui/toaster";
import { reviewRekapGabung } from "@/lib/actions/rekap";
import { formatRupiah } from "@/lib/format";

/**
 * Halaman rekap owner: rekap ini diisi crew bersama acara lain hari itu
 * (DR-103). Satu kartu: total biaya jalan sehari, bagian tiap acara, dan
 * tombol setujui semua sekaligus. Settle tetap per acara.
 */
export function RekapGabungCard({
	group,
	acara,
	isSettled,
}: {
	group: string;
	acara: Array<{
		projectId: string;
		name: string;
		biaya: number;
		approved: boolean;
		ini: boolean;
	}>;
	isSettled: boolean;
}) {
	const confirm = useConfirm();
	const [pending, start] = useTransition();
	const total = acara.reduce((t, a) => t + a.biaya, 0);
	const belum = acara.filter((a) => !a.approved).length;

	async function setujuiSemua() {
		const ok = await confirm({
			title: `Setujui ${belum} rekap sekaligus?`,
			description: `${acara
				.filter((a) => !a.approved)
				.map((a) => a.name)
				.join(
					", ",
				)}. Stok tiap acara berkurang sesuai rekapnya. Settle tetap per acara.`,
			confirmLabel: "Setujui semua",
		});
		if (!ok) return;
		start(async () => {
			const res = await reviewRekapGabung(group);
			if (res.error) toast.error(res.error);
			else toast.success(`${res.disetujui} rekap disetujui.`);
		});
	}

	return (
		<div className="space-y-3 rounded-2xl border border-primary/25 bg-primary/5 p-4">
			<div className="flex items-start gap-2.5">
				<Layers className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden />
				<div className="min-w-0">
					<p className="text-[14px] font-semibold text-foreground">
						Rekap gabungan · {acara.length} acara
					</p>
					<p className="text-[12.5px] leading-relaxed text-muted-foreground">
						Crew mengisi biaya jalan sekali untuk hari itu (
						<span className="tabular whitespace-nowrap">
							{formatRupiah(total)}
						</span>
						), lalu dibagi rata ke tiap acara.
					</p>
				</div>
			</div>
			<ul className="divide-y divide-border-default overflow-hidden rounded-xl border border-border-default bg-card">
				{acara.map((a) => {
					const isi = (
						<>
							<span className="min-w-0 flex-1">
								<span className="block truncate text-[13px] font-medium">
									{a.name}
								</span>
								<span className="block text-[12px] text-muted-foreground">
									<span
										className={
											a.approved
												? "text-emerald-700 dark:text-emerald-300"
												: "text-amber-700 dark:text-amber-300"
										}
									>
										{a.approved ? "Disetujui" : "Menunggu"}
									</span>
									{a.ini ? " · acara ini" : ""}
								</span>
							</span>
							<span className="tabular shrink-0 text-right text-[13px] font-semibold">
								{formatRupiah(a.biaya)}
							</span>
						</>
					);
					return (
						<li key={a.projectId}>
							{a.ini ? (
								<div className="flex min-h-11 items-center gap-3 px-3 py-2">
									{isi}
									<span className="size-4 shrink-0" />
								</div>
							) : (
								<Link
									href={`/operations/${a.projectId}/rekap`}
									className="flex min-h-11 items-center gap-3 px-3 py-2 hover:bg-muted/50"
								>
									{isi}
									<ChevronRight
										className="size-4 shrink-0 text-muted-foreground"
										aria-hidden
									/>
								</Link>
							)}
						</li>
					);
				})}
			</ul>
			{belum > 0 && !isSettled ? (
				<Button
					type="button"
					onClick={setujuiSemua}
					disabled={pending}
					className="h-11 w-full rounded-full sm:w-auto"
				>
					{pending ? "Menyetujui…" : `Setujui ${belum} rekap sekaligus`}
				</Button>
			) : null}
		</div>
	);
}
