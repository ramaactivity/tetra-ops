"use client";

import { TriangleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { METERAI_THRESHOLD } from "@/lib/documents/types";
import { formatRupiah } from "@/lib/format";

/**
 * Sakelar ruang e-meterai — dipakai editor invoice/quotation dan halaman
 * kuitansi/nota lunas. Nilai di atas Rp5 juta tanpa meterai → peringatan
 * + tombol satu ketuk (tidak menyalakan sendiri).
 */
export function MeteraiToggle({
	amount,
	checked,
	onChange,
	disabled,
}: {
	/** Nilai yang tertulis di dokumen (total tagihan / jumlah kuitansi). */
	amount: number;
	checked: boolean;
	onChange: (next: boolean) => void;
	disabled?: boolean;
}) {
	const wajib = amount > METERAI_THRESHOLD;
	return (
		<div className="space-y-2">
			<div className="flex min-h-10 items-center gap-3">
				<Switch
					checked={checked}
					onCheckedChange={() => onChange(!checked)}
					disabled={disabled}
					aria-label="Bubuhkan e-meterai"
				/>
				<div className="min-w-0">
					<p className="text-[13px] font-medium text-foreground">
						Bubuhkan e-meterai
					</p>
					<p className="text-[12px] text-muted-foreground">
						{checked
							? "PDF menyisakan ruang di kiri tanda tangan."
							: "Tanpa ruang meterai."}
					</p>
				</div>
			</div>
			{wajib && !checked ? (
				<div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-[13px] text-amber-900">
					<span className="flex min-w-0 items-start gap-2">
						<TriangleAlert className="mt-0.5 size-4 shrink-0" />
						<span>
							Nilai{" "}
							<span className="tabular font-medium">
								{formatRupiah(amount)}
							</span>{" "}
							di atas Rp5 juta — dokumen ini harus dibubuhi e-meterai Rp10.000.
						</span>
					</span>
					<Button
						variant="outline"
						size="sm"
						disabled={disabled}
						onClick={() => onChange(true)}
					>
						Sisakan ruang meterai
					</Button>
				</div>
			) : null}
			{checked ? (
				<p className="text-[12px] text-muted-foreground">
					Unduh PDF → unggah ke portal e-meterai → tempel di ruang kosong kiri
					tanda tangan, jangan sampai menutup nama.
				</p>
			) : null}
		</div>
	);
}
