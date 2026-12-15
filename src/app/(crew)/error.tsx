"use client";

import { AlertTriangle, RefreshCw } from "lucide-react";
import { unstable_isUnrecognizedActionError } from "next/navigation";
import { useEffect } from "react";
import { buttonVariants } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import Link from "@/components/ui/intent-link";

export default function CrewError({
	error,
	reset,
}: {
	error: Error & { digest?: string };
	reset: () => void;
}) {
	useEffect(() => {
		console.error("[crew.error]", error);
	}, [error]);
	// Tab dibuka sebelum aplikasi di-deploy ulang: tombol simpan masih menunjuk
	// kode versi lama → server menolak. Coba lagi (reset) tidak menolong; harus
	// muat ulang halaman supaya kodenya ikut versi baru.
	const versiBaru =
		unstable_isUnrecognizedActionError(error as unknown) ||
		/Failed to find Server Action|Server Action .* was not found/i.test(
			error.message ?? "",
		);

	return (
		<div className="mx-auto w-full max-w-md px-4 py-10">
			<EmptyState
				icon={AlertTriangle}
				title={
					versiBaru ? "Aplikasi baru saja diperbarui" : "Ada yang ngga beres"
				}
				description={
					versiBaru ? (
						"Muat ulang halaman ini, lalu simpan lagi."
					) : error.digest ? (
						<>
							Coba refresh dulu. Kalau masih error, kasih tau owner dan sertakan
							code{" "}
							<span className="font-mono tabular text-foreground">
								{error.digest}
							</span>
							.
						</>
					) : (
						"Coba refresh dulu. Kalau masih error, kasih tau owner."
					)
				}
				action={
					<div className="flex flex-wrap gap-2">
						<button
							type="button"
							onClick={() => (versiBaru ? window.location.reload() : reset())}
							className={buttonVariants({ variant: "default" })}
						>
							<RefreshCw className="size-4" />
							{versiBaru ? "Muat ulang" : "Coba lagi"}
						</button>
						<Link
							href="/crew"
							className={buttonVariants({ variant: "outline" })}
						>
							Balik ke Home
						</Link>
					</div>
				}
			/>
		</div>
	);
}
