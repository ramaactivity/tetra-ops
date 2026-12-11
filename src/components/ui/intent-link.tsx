"use client";

import Link from "next/link";
import { type ComponentProps, useState } from "react";

/**
 * <Link> yang baru prefetch saat ada niat (kursor mendekat / jari menyentuh /
 * fokus keyboard), bukan begitu terlihat di layar. Sidebar & nav bawah punya
 * ±60 link: prefetch bawaan = ±60 request server tiap halaman dibuka (×2 di
 * Vercel karena proxy ikut jalan) — mayoritas kuota fungsi (audit 12 Des 2026).
 * Pola resmi Next: prefetching.md "Hover-triggered prefetch".
 */
export default function IntentLink({
	onMouseEnter,
	onTouchStart,
	onFocus,
	prefetch,
	...props
}: ComponentProps<typeof Link>) {
	const [niat, setNiat] = useState(false);
	return (
		<Link
			{...props}
			prefetch={niat ? (prefetch ?? null) : false}
			onMouseEnter={(e) => {
				setNiat(true);
				onMouseEnter?.(e);
			}}
			onTouchStart={(e) => {
				setNiat(true);
				onTouchStart?.(e);
			}}
			onFocus={(e) => {
				setNiat(true);
				onFocus?.(e);
			}}
		/>
	);
}
