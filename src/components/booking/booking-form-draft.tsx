"use client";

import { type ComponentProps, useEffect, useState } from "react";
import { BookingForm } from "@/components/booking/booking-form";
import {
	clearDraft,
	draftAgeMs,
	loadDraft,
} from "@/lib/crew/recap-draft-storage";

/**
 * Form booking baru dengan draf di browser: isian yang belum tersimpan
 * dipulihkan setelah error / muat ulang (Rama 15 Des 2026: "data yang gua
 * masukin hilang, harus ulang lagi"). Draf dibaca setelah mount (SSR tidak
 * tahu localStorage), lalu form dipasang ulang dengan isian itu.
 */
export function BookingFormDraft({
	draftKey,
	...props
}: ComponentProps<typeof BookingForm> & { draftKey: string }) {
	const [draft, setDraft] = useState<{
		values: Record<string, string>;
		menit: number;
	} | null>(null);
	const [versi, setVersi] = useState(0);

	useEffect(() => {
		const values = loadDraft(draftKey);
		if (!values) return;
		setDraft({
			values,
			menit: Math.max(1, Math.round((draftAgeMs(draftKey) ?? 0) / 60_000)),
		});
		setVersi((v) => v + 1);
	}, [draftKey]);

	return (
		<>
			{draft && (
				<div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-[13px] text-emerald-900 dark:border-emerald-900 dark:bg-emerald-950/30 dark:text-emerald-200">
					<span>
						Isian terakhir dipulihkan (
						{draft.menit < 60
							? `${draft.menit} menit lalu`
							: `${Math.round(draft.menit / 60)} jam lalu`}
						). Cek lagi lalu simpan.
					</span>
					<button
						type="button"
						onClick={() => {
							clearDraft(draftKey);
							setDraft(null);
							setVersi((v) => v + 1);
						}}
						className="h-8 rounded-full px-3 font-medium underline-offset-2 hover:underline active:scale-[0.97]"
					>
						Mulai dari awal
					</button>
				</div>
			)}
			<BookingForm
				key={versi}
				{...props}
				draftKey={draftKey}
				restoredValues={draft?.values ?? null}
			/>
		</>
	);
}
