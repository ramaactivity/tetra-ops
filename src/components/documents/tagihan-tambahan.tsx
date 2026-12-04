"use client";

import { FilePlus2, Loader2, Plus, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Combobox } from "@/components/ui/combobox";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
	DialogTrigger,
} from "@/components/ui/dialog";
import { RupiahInput } from "@/components/ui/rupiah-input";
import { Switch } from "@/components/ui/switch";
import { toast } from "@/components/ui/toaster";
import { buatTagihanTambahan } from "@/lib/actions/tagihan-tambahan";
import { formatRupiah } from "@/lib/format";

export type TambahanAddonOption = {
	id: string;
	name: string;
	unit: string;
	price: number;
};

type Row = { addon_id: string; quantity: number; unit_price: number };

/**
 * Tagihan tambahan setelah event lunas: pilih add-on, harga boleh diubah
 * (harga khusus), lalu terbit invoice baru — invoice & nota lama tidak diubah.
 */
export function TagihanTambahanButton({
	projectId,
	addons,
	isSettled,
	className,
}: {
	projectId: string;
	addons: TambahanAddonOption[];
	isSettled: boolean;
	className?: string;
}) {
	const router = useRouter();
	const [open, setOpen] = useState(false);
	const [rows, setRows] = useState<Row[]>([
		{ addon_id: "", quantity: 1, unit_price: 0 },
	]);
	const [settleUlang, setSettleUlang] = useState(true);
	const [pending, start] = useTransition();
	const byId = new Map(addons.map((a) => [a.id, a]));
	const options = addons.map((a) => ({
		value: a.id,
		label: a.name,
		sublabel: `${formatRupiah(a.price)} per ${a.unit}`,
	}));
	const total = rows.reduce((s, r) => s + r.quantity * r.unit_price, 0);
	const valid =
		rows.length > 0 &&
		rows.every((r) => r.addon_id && r.quantity >= 1 && r.unit_price >= 1);

	const setRow = (i: number, patch: Partial<Row>) =>
		setRows((prev) => prev.map((r, j) => (j === i ? { ...r, ...patch } : r)));

	function submit() {
		start(async () => {
			const res = await buatTagihanTambahan(projectId, {
				items: rows,
				settleUlang,
			});
			if (!res.ok) {
				toast.error(res.error);
				return;
			}
			setOpen(false);
			toast.success(res.pesan);
			router.push(`/finance/dokumen/${res.docId}`);
		});
	}

	return (
		<Dialog open={open} onOpenChange={setOpen}>
			<DialogTrigger className={className}>
				<FilePlus2 className="size-3.5" aria-hidden strokeWidth={2} />
				Tagihan tambahan
			</DialogTrigger>
			<DialogContent className="sm:max-w-lg">
				<DialogHeader>
					<DialogTitle>Tagihan tambahan</DialogTitle>
					<DialogDescription>
						Untuk pesanan setelah lunas. Add-on masuk ke event, lalu terbit
						invoice baru berisi item ini saja. Invoice dan nota lunas lama tidak
						diubah.
					</DialogDescription>
				</DialogHeader>

				<div className="space-y-3">
					{rows.map((r, i) => {
						const a = byId.get(r.addon_id);
						const khusus = a && r.unit_price > 0 && r.unit_price !== a.price;
						return (
							<div
								// biome-ignore lint/suspicious/noArrayIndexKey: baris form tanpa id
								key={i}
								className="space-y-2 rounded-2xl border border-border-subtle p-3"
							>
								<div className="flex items-center gap-2">
									<Combobox
										value={r.addon_id}
										onValueChange={(id) =>
											setRow(i, {
												addon_id: id,
												unit_price: byId.get(id)?.price ?? 0,
											})
										}
										options={options}
										allowFreeText={false}
										placeholder="Pilih add-on…"
										aria-label="Add-on"
										className="min-w-0 flex-1"
									/>
									{rows.length > 1 && (
										<Button
											variant="ghost"
											size="icon"
											aria-label="Hapus item"
											onClick={() =>
												setRows((prev) => prev.filter((_, j) => j !== i))
											}
										>
											<Trash2 />
										</Button>
									)}
								</div>
								<div className="grid grid-cols-[5.5rem_minmax(0,1fr)] gap-2">
									<RupiahInput
										value={r.quantity}
										onValueChange={(v) =>
											setRow(i, { quantity: Math.min(99, Math.max(0, v)) })
										}
										prefixLabel={null}
										aria-label="Jumlah"
									/>
									<RupiahInput
										value={r.unit_price}
										onValueChange={(v) => setRow(i, { unit_price: v })}
										aria-label="Harga satuan"
									/>
								</div>
								{a && (
									<p className="text-[12px] text-muted-foreground">
										{r.quantity} × {a.unit} · pricelist{" "}
										<span data-nominal>{formatRupiah(a.price)}</span>
										{khusus && (
											<span className="font-medium text-amber-700">
												{" "}
												· harga khusus
											</span>
										)}
									</p>
								)}
							</div>
						);
					})}
					<Button
						variant="outline"
						size="sm"
						onClick={() =>
							setRows((prev) => [
								...prev,
								{ addon_id: "", quantity: 1, unit_price: 0 },
							])
						}
					>
						<Plus /> Item lain
					</Button>

					{isSettled && (
						<div className="flex items-start justify-between gap-3 rounded-2xl bg-secondary p-3">
							<div className="space-y-0.5">
								<p className="text-[13px] font-medium">Settle ulang sekarang</p>
								<p className="text-[12px] text-muted-foreground">
									Event ini sudah di-settle. Settlement dibuka lalu ditutup lagi
									supaya untung dan bagi hasil ikut. Biaya untuk item ini (mis.
									cetak) catat di Pengeluaran lain event supaya ikut mengurangi
									untung.
								</p>
							</div>
							<Switch
								checked={settleUlang}
								onCheckedChange={() => setSettleUlang((v) => !v)}
								aria-label="Settle ulang sekarang"
							/>
						</div>
					)}
				</div>

				<DialogFooter className="items-center sm:justify-between">
					<p className="text-[13px]">
						Total{" "}
						<span className="tabular font-semibold" data-nominal>
							{formatRupiah(total)}
						</span>
					</p>
					<Button onClick={submit} disabled={!valid || pending}>
						{pending ? <Loader2 className="animate-spin" /> : <FilePlus2 />}
						Buat invoice tambahan
					</Button>
				</DialogFooter>
			</DialogContent>
		</Dialog>
	);
}
