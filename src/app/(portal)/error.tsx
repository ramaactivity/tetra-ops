"use client";

import { useEffect } from "react";
import Link from "@/components/ui/intent-link";

/**
 * Error halaman klien (booking + dashboard). Tanpa ini klien melihat error admin "Tetra Ops ngga bisa load"
 * (audit portal P3 #20). Kode digest ditampilkan kecil supaya admin bisa mencocokkan log kalau klien
 * mengirim tangkapan layar.
 */
export default function PortalError({
	error,
	retry,
}: {
	error: unknown;
	retry: () => void;
}) {
	useEffect(() => {
		console.error("[portal.error]", error);
	}, [error]);
	const digest =
		error instanceof Error
			? (error as Error & { digest?: string }).digest
			: null;

	return (
		<main className="wrap" style={{ paddingTop: 72 }}>
			<h1 className="h1">Halaman ini belum bisa dibuka</h1>
			<p className="body" style={{ marginTop: 12 }}>
				Ada gangguan di sistem kami. Data booking Kakak aman. Coba muat ulang
				sebentar lagi; kalau tetap begini, kirim tangkapan layar halaman ini ke
				admin Tetra lewat WhatsApp.
			</p>
			<div
				style={{
					display: "flex",
					gap: 16,
					alignItems: "center",
					marginTop: 24,
				}}
			>
				<button
					type="button"
					className="btn btn-primary"
					onClick={() => retry()}
				>
					Muat ulang
				</button>
				<Link href="/" className="link">
					Ke halaman awal
				</Link>
			</div>
			{digest ? (
				<p className="cap" style={{ marginTop: 32 }}>
					Kode gangguan: <span className="mono">{digest}</span>
				</p>
			) : null}
		</main>
	);
}
