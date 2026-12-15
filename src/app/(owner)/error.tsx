"use client";

import { AlertTriangle, RefreshCw } from "lucide-react";
import { unstable_isUnrecognizedActionError } from "next/navigation";
import { useEffect } from "react";
import { Container } from "@/components/layout/container";
import { buttonVariants } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import Link from "@/components/ui/intent-link";

/**
 * Owner route group error boundary. Catches any error thrown during
 * SSR / client rendering inside (owner)/* routes and shows a branded
 * recovery screen instead of Next.js default error page.
 */
export default function OwnerError({
	error,
	reset,
}: {
	error: Error & { digest?: string };
	reset: () => void;
}) {
	useEffect(() => {
		console.error("[owner.error]", error);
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
		<Container size="md" className="py-12">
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
							Coba refresh, atau balik ke dashboard. Kalau masih error, kasih
							tau Rama dan sertakan code{" "}
							<span className="font-mono tabular text-foreground">
								{error.digest}
							</span>
							.
						</>
					) : (
						"Coba refresh, atau balik ke dashboard. Kalau masih error, kasih tau Rama."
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
							href="/dashboard"
							className={buttonVariants({ variant: "outline" })}
						>
							Balik ke Dashboard
						</Link>
					</div>
				}
			/>
		</Container>
	);
}
