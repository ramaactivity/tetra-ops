"use client";

import { Check } from "lucide-react";
import { cn } from "@/lib/utils";

/** Kategori desain (tabel design_categories) — dikelola owner, dipakai chip galeri katalog. */
export type DesignCategory = { id: string; name: string };

/** Pilih kategori frame; satu frame boleh masuk beberapa kategori. */
export function CategoryChips({
	categories,
	value,
	onChange,
	disabled,
}: {
	categories: DesignCategory[];
	value: string[];
	onChange: (ids: string[]) => void;
	disabled?: boolean;
}) {
	if (!categories.length)
		return (
			<p className="type-caption text-muted-foreground">
				Belum ada kategori. Tambah lewat tombol Kelola kategori.
			</p>
		);
	return (
		<div className="flex flex-wrap gap-1.5">
			{categories.map((c) => {
				const on = value.includes(c.id);
				return (
					<button
						key={c.id}
						type="button"
						aria-pressed={on}
						disabled={disabled}
						onClick={() =>
							onChange(on ? value.filter((v) => v !== c.id) : [...value, c.id])
						}
						className={cn(
							"press inline-flex h-8 items-center gap-1 rounded-full border px-3 text-[12.5px] font-medium",
							on
								? "border-transparent bg-foreground text-background"
								: "border-border-default text-muted-foreground hover:text-foreground",
						)}
					>
						{on && <Check className="size-3.5" aria-hidden />}
						{c.name}
					</button>
				);
			})}
		</div>
	);
}
