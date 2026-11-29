"use client";

import { useState, useTransition } from "react";
import { toast } from "@/components/ui/toaster";
import { bagiMobilDariRekap } from "@/lib/actions/event-transport";
import type { RekapContext } from "@/lib/actions/rekap";
import { cn } from "@/lib/utils";

/**
 * "Mobil ini juga dipakai di" — satu mobil sewa untuk beberapa event di hari
 * yang sama. Langsung tersimpan; harga sewa (diisi owner) dibagi rata ke
 * event-event itu. Crew tidak melihat nominalnya.
 */
export function ShareCarPills({
	eventId,
	sameDay,
}: {
	eventId: string;
	sameDay: RekapContext["sameDay"];
}) {
	const [ids, setIds] = useState(
		sameDay.filter((e) => e.shared).map((e) => e.id),
	);
	const [pending, start] = useTransition();
	if (sameDay.length === 0) return null;

	function toggle(id: string) {
		const prev = ids;
		const next = ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id];
		setIds(next);
		start(async () => {
			const res = await bagiMobilDariRekap(eventId, next).catch(() => ({
				ok: false as const,
				error: "Gagal menyimpan — cek sinyal lalu coba lagi.",
			}));
			if (!res.ok) {
				setIds(prev);
				toast.error(res.error);
				return;
			}
			toast.success(
				next.length
					? `Sewa mobil dibagi rata ke ${next.length + 1} event.`
					: "Mobil tidak lagi dibagi dengan event lain.",
			);
		});
	}

	return (
		<div className="space-y-1.5">
			<p className="text-[12.5px] font-medium text-foreground">
				Mobil ini juga dipakai di
			</p>
			<div className="flex flex-wrap gap-1.5">
				{sameDay.map((e) => {
					const on = ids.includes(e.id);
					return (
						<button
							key={e.id}
							type="button"
							aria-pressed={on}
							disabled={pending}
							onClick={() => toggle(e.id)}
							className={cn(
								"h-9 max-w-full truncate rounded-full border px-3.5 text-[13px] font-medium transition-colors disabled:opacity-60",
								on
									? "border-[#059669] bg-[#059669] text-white"
									: "border-border-default bg-card text-muted-foreground hover:text-foreground",
							)}
						>
							{e.name}
							{e.time ? ` · ${e.time}` : ""}
						</button>
					);
				})}
			</div>
			<p className="text-[11.5px] leading-snug text-muted-foreground">
				Pilih event lain hari ini yang memakai mobil yang sama. Biaya sewanya
				dibagi rata, jadi cukup dicatat sekali.
			</p>
		</div>
	);
}
