"use client";

import {
	type ComponentProps,
	useLayoutEffect,
	useRef,
	useState,
} from "react";
import { formatRibuan, parseRupiah } from "@/lib/format";
import { cn } from "@/lib/utils";
import { INPUT_CLASS } from "./input-class";

/**
 * Kolom uang rupiah — satu-satunya input nominal di aplikasi (owner & crew).
 *
 * - Titik ribuan muncul saat mengetik ("2.131.518"), kursor tidak loncat.
 * - `type="text" inputMode="numeric"`, bukan `type="number"`: input number
 *   tidak bisa menampilkan pemisah ribuan, berubah saat roda mouse diputar,
 *   dan menerima "e" (pola GOV.UK Design System, 2020).
 * - Tempel "Rp 2.131.518" / "150.000,00" terbaca benar (parseRupiah).
 * - Nilai yang dikirim tetap angka bulat: `name` dipasang di input tersembunyi
 *   berisi angka polos, jadi form yang membaca FormData tidak berubah.
 * - Kosong = 0 (tampil placeholder, bukan "0").
 */
export type RupiahInputProps = Omit<
	ComponentProps<"input">,
	"type" | "value" | "onChange" | "defaultValue"
> & {
	/** Terkontrol: berikan value + onValueChange. Tidak terkontrol: defaultValue. */
	value?: number | string | null;
	defaultValue?: number | string | null;
	onValueChange?: (value: number) => void;
	/** Teks di kiri kolom; null = tanpa awalan. */
	prefixLabel?: string | null;
	/** Kelas pembungkus (lebar, margin). `className` untuk kolomnya. */
	wrapperClassName?: string;
};

export function RupiahInput({
	value,
	defaultValue,
	onValueChange,
	prefixLabel = "Rp",
	name,
	className,
	wrapperClassName,
	onKeyDown,
	placeholder = "0",
	...props
}: RupiahInputProps) {
	const ref = useRef<HTMLInputElement>(null);
	// Jumlah digit di kiri kursor — dipulihkan setelah teks diformat ulang.
	const caretDigits = useRef<number | null>(null);
	const [tick, setTick] = useState(0);
	const toNum = (v: number | string | null | undefined) =>
		typeof v === "string" ? parseRupiah(v) : Number(v) || 0;
	// Form lama yang dibaca lewat FormData (defaultValue + name) tetap jalan.
	const [own, setOwn] = useState(() => toNum(defaultValue));
	const controlled = value !== undefined;
	const n = controlled ? toNum(value) : own;
	const emit = (next: number) => {
		if (!controlled) setOwn(next);
		onValueChange?.(next);
	};
	const text = n > 0 ? formatRibuan(n) : "";

	// biome-ignore lint/correctness/useExhaustiveDependencies: tick = paksa pulihkan kursor walau teks sama
	useLayoutEffect(() => {
		const el = ref.current;
		const want = caretDigits.current;
		if (!el || want === null || document.activeElement !== el) return;
		caretDigits.current = null;
		let pos = 0;
		let seen = 0;
		while (pos < el.value.length && seen < want) {
			if (/\d/.test(el.value[pos])) seen++;
			pos++;
		}
		el.setSelectionRange(pos, pos);
	}, [text, tick]);

	return (
		<div className={cn("relative", wrapperClassName)}>
			{prefixLabel ? (
				<span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[13px] text-muted-foreground">
					{prefixLabel}
				</span>
			) : null}
			<input
				ref={ref}
				type="text"
				inputMode="numeric"
				autoComplete="off"
				value={text}
				placeholder={placeholder}
				onChange={(e) => {
					const raw = e.target.value;
					const caret = e.target.selectionStart ?? raw.length;
					caretDigits.current = raw.slice(0, caret).replace(/\D/g, "").length;
					const next = parseRupiah(raw);
					if (next === n) setTick((t) => t + 1);
					else emit(next);
				}}
				onKeyDown={(e) => {
					// Backspace tepat di belakang titik → hapus angka sebelum titik
					// (bukan titiknya, yang langsung muncul lagi dan terasa macet).
					const el = e.currentTarget;
					const pos = el.selectionStart ?? 0;
					if (pos === el.selectionEnd) {
						if (e.key === "Backspace" && el.value[pos - 1] === ".")
							el.setSelectionRange(pos - 1, pos - 1);
						if (e.key === "Delete" && el.value[pos] === ".")
							el.setSelectionRange(pos + 1, pos + 1);
					}
					onKeyDown?.(e);
				}}
				className={cn(
					INPUT_CLASS,
					"tabular",
					className,
					// Ruang untuk "Rp" dipasang terakhir — padding kelas pemanggil
					// (mis. px-4) tidak boleh membuat angka menimpa awalannya.
					prefixLabel ? "pl-9" : null,
				)}
				{...props}
			/>
			{name ? (
				<input type="hidden" name={name} value={n > 0 ? String(n) : ""} />
			) : null}
		</div>
	);
}
