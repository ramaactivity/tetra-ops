"use client";

import {
	Download,
	EllipsisVertical,
	Globe,
	type LucideIcon,
	Menu,
	Share,
	SquarePlus,
} from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { BottomSheet } from "@/components/ui/bottom-sheet";
import { Button } from "@/components/ui/button";

type BeforeInstallPromptEvent = Event & {
	prompt: () => Promise<void>;
	userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
};

// Chrome fires `beforeinstallprompt` once, often before React hydrates —
// capture it at module load so the sheet can still use it later.
let deferred: BeforeInstallPromptEvent | null = null;
if (typeof window !== "undefined") {
	window.addEventListener("beforeinstallprompt", (e) => {
		e.preventDefault();
		deferred = e as BeforeInstallPromptEvent;
		window.dispatchEvent(new Event("tetra:installable"));
	});
}

const SNOOZE_KEY = "tetra:install-snooze-until";
const SNOOZE_MS = 3 * 24 * 60 * 60 * 1000; // ingatkan lagi 3 hari kemudian

type Platform =
	| "android"
	| "android-samsung"
	| "android-webview"
	| "ios"
	| "ios-other";

function detectPlatform(): Platform | null {
	const ua = navigator.userAgent;
	const isIOS =
		/iphone|ipad|ipod/i.test(ua) ||
		(navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
	if (isIOS) return /CriOS|FxiOS|EdgiOS/i.test(ua) ? "ios-other" : "ios";
	if (/android/i.test(ua)) {
		// Browser bawaan WhatsApp/Instagram (WebView) tidak bisa memasang app.
		if (/; wv\)|FBAN|FBAV|Instagram/i.test(ua)) return "android-webview";
		return /SamsungBrowser/i.test(ua) ? "android-samsung" : "android";
	}
	return null; // laptop/desktop — tidak perlu diingatkan
}

function isStandalone(): boolean {
	return (
		window.matchMedia?.("(display-mode: standalone)").matches ||
		(navigator as Navigator & { standalone?: boolean }).standalone === true
	);
}

type Step = { icon: LucideIcon; text: React.ReactNode };

const STEPS: Record<Platform, Step[]> = {
	android: [
		{
			icon: EllipsisVertical,
			text: (
				<>
					Ketuk tombol <b>titik tiga ⋮</b> di pojok kanan atas Chrome
				</>
			),
		},
		{
			icon: Download,
			text: (
				<>
					Pilih <b>Instal aplikasi</b> (kalau tidak ada:{" "}
					<b>Tambahkan ke layar utama</b>)
				</>
			),
		},
		{
			icon: SquarePlus,
			text: (
				<>
					Ketuk <b>Instal</b>, lalu buka <b>Tetra Ops</b> dari layar utama HP
				</>
			),
		},
	],
	"android-samsung": [
		{
			icon: Menu,
			text: (
				<>
					Ketuk tombol <b>menu ☰</b> di bawah layar Samsung Internet
				</>
			),
		},
		{
			icon: SquarePlus,
			text: (
				<>
					Pilih <b>Tambahkan halaman ke</b> → <b>Layar Utama</b>
				</>
			),
		},
		{
			icon: Download,
			text: (
				<>
					Ketuk <b>Tambah</b>, lalu buka <b>Tetra Ops</b> dari layar utama HP
				</>
			),
		},
	],
	"android-webview": [
		{
			icon: EllipsisVertical,
			text: (
				<>
					Ketuk <b>titik tiga ⋮</b> di pojok kanan atas halaman ini
				</>
			),
		},
		{
			icon: Globe,
			text: (
				<>
					Pilih <b>Buka di Chrome</b>
				</>
			),
		},
		{
			icon: Download,
			text: (
				<>
					Di Chrome, ketuk <b>⋮</b> → <b>Instal aplikasi</b> → <b>Instal</b>
				</>
			),
		},
	],
	ios: [
		{
			icon: Share,
			text: (
				<>
					Ketuk tombol <b>Bagikan</b> (kotak dengan panah ke atas) di Safari.
					Tidak kelihatan? Ketuk <b>•••</b> di kolom alamat dulu
				</>
			),
		},
		{
			icon: SquarePlus,
			text: (
				<>
					Gulir ke bawah, pilih <b>Tambah ke Layar Utama</b> (ada di{" "}
					<b>Lihat Lainnya</b> kalau belum muncul)
				</>
			),
		},
		{
			icon: Download,
			text: (
				<>
					Ketuk <b>Tambah</b>, lalu buka <b>Tetra Ops</b> dari layar utama
				</>
			),
		},
	],
	"ios-other": [
		{
			icon: Share,
			text: (
				<>
					Ketuk tombol <b>Bagikan</b> (kotak dengan panah ke atas) di kolom
					alamat
				</>
			),
		},
		{
			icon: SquarePlus,
			text: (
				<>
					Pilih <b>Tambah ke Layar Utama</b>. Tidak ada? Buka halaman ini di{" "}
					<b>Safari</b> dan ulangi
				</>
			),
		},
		{
			icon: Download,
			text: (
				<>
					Ketuk <b>Tambah</b>, lalu buka <b>Tetra Ops</b> dari layar utama
				</>
			),
		},
	],
};

/**
 * <InstallPrompt /> — mengingatkan crew & owner yang membuka Tetra Ops lewat
 * browser HP untuk memasangnya ke layar utama. Chrome Android: tombol "Pasang sekarang"
 * (prompt asli). Selain itu (iPhone, browser WhatsApp, Chrome yang belum siap):
 * langkah manual per platform. "Nanti saja" = muncul lagi 3 hari kemudian.
 */
export function InstallPrompt() {
	const [platform, setPlatform] = useState<Platform | null>(null);
	const [open, setOpen] = useState(false);
	const [canPrompt, setCanPrompt] = useState(false);

	useEffect(() => {
		if (isStandalone()) return;
		const p = detectPlatform();
		if (!p) return;
		let snoozed = false;
		try {
			snoozed = Number(localStorage.getItem(SNOOZE_KEY) ?? 0) > Date.now();
		} catch {
			// localStorage diblok — anggap belum ditunda
		}
		if (snoozed) return;

		setPlatform(p);
		setCanPrompt(!!deferred);
		const onInstallable = () => setCanPrompt(true);
		const onInstalled = () => {
			setOpen(false);
			toast.success("Tetra Ops terpasang di layar utama");
		};
		window.addEventListener("tetra:installable", onInstallable);
		window.addEventListener("appinstalled", onInstalled);
		// Beri jeda supaya halaman sempat tampil dulu sebelum sheet naik.
		const t = setTimeout(() => setOpen(true), 1200);
		return () => {
			clearTimeout(t);
			window.removeEventListener("tetra:installable", onInstallable);
			window.removeEventListener("appinstalled", onInstalled);
		};
	}, []);

	function snooze() {
		try {
			localStorage.setItem(SNOOZE_KEY, String(Date.now() + SNOOZE_MS));
		} catch {
			// gagal simpan — sheet muncul lagi di kunjungan berikutnya
		}
		setOpen(false);
	}

	async function installNow() {
		if (!deferred) return;
		await deferred.prompt();
		const { outcome } = await deferred.userChoice;
		deferred = null;
		setCanPrompt(false);
		if (outcome === "dismissed") snooze();
	}

	if (!platform) return null;
	const showNative =
		(platform === "android" || platform === "android-samsung") && canPrompt;

	return (
		<BottomSheet
			open={open}
			onOpenChange={(o) => (o ? setOpen(true) : snooze())}
			title="Pasang Tetra Ops di HP"
			description="Buka langsung dari layar utama seperti aplikasi biasa, layar penuh tanpa kolom alamat, dan bisa menerima notifikasi jadwal."
		>
			{showNative ? (
				<p className="type-secondary text-center">
					Tinggal satu ketukan, tanpa lewat Play Store.
				</p>
			) : (
				<ol className="divide-y divide-border-subtle rounded-2xl border border-border-subtle bg-card">
					{STEPS[platform].map((s, i) => (
						<li
							// biome-ignore lint/suspicious/noArrayIndexKey: static step list, never reordered
							key={i}
							className="flex items-center gap-3 px-3.5 py-3"
						>
							<span className="grid size-7 shrink-0 place-items-center rounded-full bg-secondary text-[13px] font-semibold text-foreground">
								{i + 1}
							</span>
							<p className="min-w-0 flex-1 text-[14px] leading-snug text-foreground [&_b]:font-semibold">
								{s.text}
							</p>
							<s.icon className="size-[18px] shrink-0 text-muted-foreground" />
						</li>
					))}
				</ol>
			)}
			<div className="mt-4 flex flex-col gap-2">
				{showNative ? (
					<Button
						size="xl"
						className="h-12 w-full rounded-full"
						onClick={installNow}
					>
						<Download />
						Pasang sekarang
					</Button>
				) : null}
				<Button
					size="xl"
					variant={showNative ? "ghost" : "default"}
					className="h-12 w-full rounded-full"
					onClick={snooze}
				>
					{showNative ? "Nanti saja" : "Oke, saya pasang dulu"}
				</Button>
			</div>
		</BottomSheet>
	);
}
