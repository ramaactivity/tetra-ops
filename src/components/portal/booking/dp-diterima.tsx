"use client";

import { CalendarCheck } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { col, T } from "./steps-kit";
import { Cta, Dot, INK, Sheet } from "./ui";

const KEY = "tetra:dp-dirayakan";

/**
 * Pemberitahuan "DP diterima" sekali per booking per HP setelah admin
 * mengonfirmasi (pola perayaan lunas BadminFun). Halaman yang menentukan
 * kapan layak tampil (resmi + baru dikonfirmasi); ini hanya mengingat "sudah".
 */
export function DpDiterima({
	code,
	date,
	pkg,
	next,
}: {
	code: string;
	date: string;
	pkg: string;
	next: { label: string; href: string };
}) {
	const router = useRouter();
	const [open, setOpen] = useState(false);
	useEffect(() => {
		let seen: string[] = [];
		try {
			seen = JSON.parse(localStorage.getItem(KEY) ?? "[]");
		} catch {}
		if (Array.isArray(seen) && seen.includes(code)) return;
		const t = setTimeout(() => setOpen(true), 600);
		return () => clearTimeout(t);
	}, [code]);
	const close = () => {
		setOpen(false);
		try {
			const seen = JSON.parse(localStorage.getItem(KEY) ?? "[]");
			localStorage.setItem(
				KEY,
				JSON.stringify(
					[...new Set([...(Array.isArray(seen) ? seen : []), code])].slice(-30),
				),
			);
		} catch {}
	};
	return (
		<div className="bk" style={{ background: "transparent" }}>
			<Sheet id="dp-diterima" title="DP diterima" open={open} onClose={close}>
				<div style={col(16, { alignItems: "center", textAlign: "center" })}>
					<span className="checkpop">
						<Dot size={64} font={28} ok />
					</span>
					<span style={col(6, { alignItems: "center" })}>
						<span style={{ ...T.judul, color: INK }}>
							Tanggalmu sudah terkunci!
						</span>
						<span style={T.sub}>
							DP sudah kami terima. Booth Tetra resmi dipesan untuk acaramu.
						</span>
					</span>
					<span
						style={{
							display: "flex",
							alignItems: "center",
							gap: 10,
							padding: "10px 16px",
							borderRadius: 999,
							background: "#D9E8DF",
							...T.sub,
							color: INK,
							fontWeight: 600,
						}}
					>
						<CalendarCheck size={18} strokeWidth={2} aria-hidden />
						{date} · {pkg}
					</span>
					<Cta
						style={{ width: "100%" }}
						onClick={() => {
							close();
							router.push(next.href);
						}}
					>
						{next.label}
					</Cta>
				</div>
			</Sheet>
		</div>
	);
}
