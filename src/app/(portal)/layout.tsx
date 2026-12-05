import type { Metadata } from "next";
import { Geist_Mono, Plus_Jakarta_Sans } from "next/font/google";
import { portalBase } from "@/lib/app-url";
import "./portal.css";

const jakarta = Plus_Jakarta_Sans({
	variable: "--font-jakarta",
	subsets: ["latin"],
	display: "swap",
});

const geistMono = Geist_Mono({
	variable: "--font-geist-mono",
	subsets: ["latin"],
	display: "swap",
});

export const metadata: Metadata = {
	title: {
		default: "Booking Tetra Photobooth",
		template: "%s · Tetra Photobooth",
	},
	description:
		"Booking photobooth Tetra langsung: pilih paket, cek jadwal, bayar DP, dan pantau acaramu.",
	// Pratinjau link di WA/IG (DR-091 P2 #13); tetap noindex.
	metadataBase: new URL(portalBase()),
	openGraph: {
		title: "Booking Tetra Photobooth",
		description:
			"Cek tanggal kosong, pilih paket, bayar DP, dan pantau acaramu dari HP.",
		siteName: "Tetra Photobooth",
		locale: "id_ID",
		type: "website",
	},
	robots: { index: false, follow: false },
	manifest: null,
	// Root layout menamai shortcut "Tetra Ops" (aplikasi admin); klien yang menyimpan ke layar utama melihat ini.
	appleWebApp: { title: "Tetra Photobooth" },
};

/** Halaman klien (booking + portal). Gaya Tetra Booth v2, bukan dashboard admin. */
export default function PortalLayout({
	children,
}: {
	children: React.ReactNode;
}) {
	return (
		<div className={`tp ${jakarta.variable} ${geistMono.variable}`}>
			{children}
		</div>
	);
}
