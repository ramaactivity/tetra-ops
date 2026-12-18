"use client";

import { Receipt } from "lucide-react";
import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { DatePicker } from "@/components/ui/date-picker";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogHeader,
	DialogTitle,
	DialogTrigger,
} from "@/components/ui/dialog";
import { MoneyInput } from "@/components/ui/form-fields";
import { toast } from "@/components/ui/toaster";
import { setPphDipotong } from "@/lib/actions/payments";
import { formatRupiah } from "@/lib/format";
import { cn } from "@/lib/utils";

/**
 * Catat PPh yang dipotong klien (DR-115). Klien korporat membayar tagihan
 * dikurangi PPh lalu menyetor PPh itu ke kantor pajak atas nama Tetra — sisa
 * tagihan ditutup tanpa uang masuk.
 */
export function PphDialog({
	projectId,
	eventId,
	current,
	currentDate,
	suggested,
	max,
	defaultDate,
	trigger,
}: {
	projectId: string;
	eventId: string;
	/** PPh yang sudah tercatat (0 = belum). */
	current: number;
	currentDate: string | null;
	/** PPh gross-up event — isi cepat. */
	suggested: number;
	/** Batas = sisa tagihan + PPh yang sedang diubah. */
	max: number;
	defaultDate: string;
	trigger: "button" | "link";
}) {
	const [open, setOpen] = useState(false);
	const [amount, setAmount] = useState(current || 0);
	const [date, setDate] = useState(currentDate ?? defaultDate);
	const [pending, start] = useTransition();
	const over = amount > max;

	function onOpenChange(v: boolean) {
		setOpen(v);
		if (v) {
			setAmount(current || (suggested > 0 && suggested <= max ? suggested : 0));
			setDate(currentDate ?? defaultDate);
		}
	}

	function save(nominal: number) {
		start(async () => {
			const r = await setPphDipotong(projectId, eventId, nominal, date);
			if (r.error) {
				toast.error(r.error);
				return;
			}
			toast.success(
				nominal === 0
					? "Catatan PPh dihapus"
					: r.notaLunas
						? `Lunas — Nota Lunas ${r.notaLunas.docNumber} terbit`
						: "PPh dipotong klien tercatat",
			);
			setOpen(false);
		});
	}

	const chips = [
		suggested > 0 && suggested <= max
			? { label: "PPh gross-up", value: suggested }
			: null,
		max > 0 && max !== suggested ? { label: "Sisa tagihan", value: max } : null,
	].filter((c): c is { label: string; value: number } => c !== null);

	return (
		<Dialog open={open} onOpenChange={onOpenChange}>
			<DialogTrigger
				className={
					trigger === "button"
						? "press tap inline-flex h-9 items-center gap-1.5 rounded-full bg-secondary px-4 text-sm font-medium text-foreground transition-colors hover:bg-muted"
						: "press tap font-medium text-foreground underline underline-offset-2"
				}
			>
				{trigger === "button" && <Receipt className="size-4" />}
				{trigger === "button" ? "Catat PPh dipotong" : "Ubah"}
			</DialogTrigger>
			<DialogContent className="p-5 sm:max-w-md">
				<DialogHeader>
					<DialogTitle>PPh dipotong klien</DialogTitle>
					<DialogDescription>
						Klien menyetor potongan ini ke kantor pajak atas nama Tetra. Sisa
						tagihan berkurang tanpa uang masuk; untung event dihitung dari uang
						yang diterima.
					</DialogDescription>
				</DialogHeader>
				<div className="space-y-3">
					<div className="space-y-1">
						<label htmlFor="pph-amount" className="type-label block">
							Jumlah PPh
						</label>
						<MoneyInput
							id="pph-amount"
							value={amount}
							onValueChange={setAmount}
							placeholder="0"
							aria-invalid={over}
							className="h-10! rounded-xl text-base font-semibold"
						/>
						{over ? (
							<p className="text-xs text-destructive">
								Melebihi sisa tagihan {formatRupiah(max)}.
							</p>
						) : (
							chips.length > 0 && (
								<div className="flex flex-wrap gap-1.5 pt-0.5">
									{chips.map((c) => (
										<button
											key={c.label}
											type="button"
											onClick={() => setAmount(c.value)}
											className={cn(
												"press tap inline-flex h-7 items-center rounded-lg border px-2.5 text-[12.5px] font-medium tabular transition-colors",
												amount === c.value
													? "border-primary bg-[#059669] text-white"
													: "border-border-default text-muted-foreground hover:bg-secondary hover:text-foreground",
											)}
										>
											{c.label} ·{" "}
											<span data-nominal className="ml-1">
												{formatRupiah(c.value)}
											</span>
										</button>
									))}
								</div>
							)
						)}
					</div>
					<div className="space-y-1">
						<span className="type-label block">Tanggal potong</span>
						<DatePicker
							value={date}
							onValueChange={setDate}
							className="h-10! w-full rounded-xl px-3.5"
						/>
					</div>
					<div className="flex items-center justify-between gap-2 pt-1">
						{current > 0 ? (
							<Button
								variant="ghost"
								size="lg"
								disabled={pending}
								onClick={() => save(0)}
								className="text-destructive"
							>
								Hapus catatan
							</Button>
						) : (
							<span />
						)}
						<Button
							size="lg"
							disabled={pending || over || amount <= 0}
							onClick={() => save(amount)}
						>
							{pending ? "Menyimpan…" : "Simpan"}
						</Button>
					</div>
				</div>
			</DialogContent>
		</Dialog>
	);
}
