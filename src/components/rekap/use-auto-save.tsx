"use client";

import { CheckCircle2, Loader2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";

/**
 * Simpan otomatis kartu rekap sebelum settle (Rama 12 Des 2026: "pengennya
 * otomatis tersimpan dan bisa dilanjut nanti"). Simpan ke DB, bukan ke
 * browser — jadi bisa dilanjut dari perangkat lain.
 *
 * `sig` = sidik isi form (JSON). Simpan jalan `delay` ms setelah sidik berhenti
 * berubah dan beda dari yang terakhir tersimpan — bukan dari "dirty" kartu,
 * yang baru bersih setelah router.refresh (bisa memicu simpan berulang).
 * `blocked` = alasan belum boleh disimpan (mis. saldo kurang): ditampilkan,
 * tidak disimpan. Gagal → tidak diulang otomatis sampai isi berubah / Coba lagi.
 * Menutup halaman saat ada yang belum tersimpan → peringatan browser.
 */
export function useAutoSave({
	sig,
	baseline = sig,
	blocked = null,
	disabled = false,
	save,
	delay = 1200,
}: {
	sig: string;
	/** Sidik isi yang sudah ada di DB (default: sidik render pertama). */
	baseline?: string;
	blocked?: string | null;
	disabled?: boolean;
	/** Mengembalikan pesan galat, atau null kalau berhasil. */
	save: () => Promise<string | null>;
	delay?: number;
}) {
	const savedSig = useRef(baseline);
	const failedSig = useRef<string | null>(null);
	const saveRef = useRef(save);
	saveRef.current = save;
	const [saving, setSaving] = useState(false);
	const [error, setError] = useState<string | null>(null);
	const [savedAt, setSavedAt] = useState<number | null>(null);

	const changed = !disabled && sig !== savedSig.current;

	// biome-ignore lint/correctness/useExhaustiveDependencies: error ikut supaya "Coba lagi" (error → null) menjadwalkan ulang.
	useEffect(() => {
		if (!changed || blocked || saving || sig === failedSig.current) return;
		const t = setTimeout(async () => {
			setSaving(true);
			const err = await saveRef
				.current()
				.catch((e: unknown) =>
					e instanceof Error ? e.message : "Gagal menyimpan",
				);
			setSaving(false);
			if (err) {
				failedSig.current = sig;
				setError(err);
				return;
			}
			savedSig.current = sig;
			failedSig.current = null;
			setError(null);
			setSavedAt(Date.now());
		}, delay);
		return () => clearTimeout(t);
	}, [sig, changed, blocked, saving, delay, error]);

	useEffect(() => {
		if (!changed && !saving) return;
		const warn = (e: BeforeUnloadEvent) => e.preventDefault();
		window.addEventListener("beforeunload", warn);
		return () => window.removeEventListener("beforeunload", warn);
	}, [changed, saving]);

	return {
		changed,
		saving,
		error,
		savedAt,
		blocked: changed ? blocked : null,
		retry: () => {
			failedSig.current = null;
			setError(null);
		},
		/** Isi form baru saja disamakan dengan DB (mis. diubah di tab lain) — bukan perubahan untuk disimpan. */
		adopt: (s: string) => {
			savedSig.current = s;
		},
	};
}

/** Satu baris status simpan otomatis — pengganti tombol Simpan. */
export function AutoSaveStatus({ s }: { s: ReturnType<typeof useAutoSave> }) {
	if (s.error)
		return (
			<span className="inline-flex flex-wrap items-center gap-2 text-[12px] text-rose-700 dark:text-rose-300">
				Belum tersimpan: {s.error}
				<button
					type="button"
					onClick={s.retry}
					className="h-7 rounded-full border border-rose-300 px-2.5 font-medium hover:bg-rose-50 dark:border-rose-500/40 dark:hover:bg-rose-500/10"
				>
					Coba lagi
				</button>
			</span>
		);
	if (s.blocked)
		return (
			<span className="text-[12px] text-amber-700 dark:text-amber-300">
				Belum tersimpan: {s.blocked}
			</span>
		);
	if (s.saving || s.changed)
		return (
			<span className="inline-flex items-center gap-1.5 text-[12px] text-muted-foreground">
				<Loader2 className="h-3.5 w-3.5 animate-spin" /> Menyimpan…
			</span>
		);
	return (
		<span className="inline-flex items-center gap-1.5 text-[12px] text-muted-foreground">
			<CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
			{s.savedAt
				? `Tersimpan otomatis ${new Date(s.savedAt).toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" })}`
				: "Perubahan tersimpan otomatis"}
		</span>
	);
}
