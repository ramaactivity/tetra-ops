/**
 * Kunjungan website tetraphoto.com (pola Atapura Ops D-157/D-170, DR-081). Modul murni: skema kiriman fungsi website,
 * pengelompokan asal pengunjung, perangkat, penyaring robot. Dipakai POST /api/website/kunjungan dan halaman
 * Website → Pengunjung. Dites kunjungan.test.ts.
 */
import { z } from "zod";

export const SKEMA_KUNJUNGAN = z.object({
	path: z.string().startsWith("/").max(300),
	ref: z.string().max(500).nullish(),
	utm: z.string().max(100).nullish(),
	ua: z.string().max(500).nullish(),
	city: z.string().max(100).nullish(),
	country: z.string().max(4).nullish(),
	visitor: z.string().regex(/^[0-9a-f]{8,64}$/),
	/**
	 * Kosong = kunjungan halaman. buka-form = tombol WA diklik (mini-form terbuka), klik-wa = WhatsApp dibuka,
	 * klik-booking = tombol "Booking online" ke booking.tetraphoto.com (DR-091 P2 #15).
	 */
	event: z.enum(["buka-form", "klik-wa", "klik-booking"]).nullish(),
	label: z
		.string()
		.regex(/^[a-z0-9-]{1,40}$/)
		.nullish(),
});

/** Robot, pratinjau tautan, dan uji otomatis (Lighthouse, Playwright, headless) tidak dihitung. */
export const uaRobot = (ua: string | null | undefined) =>
	!ua ||
	/bot|crawl|spider|slurp|preview|facebookexternalhit|whatsapp\/|headless|lighthouse|pagespeed|playwright|curl|python|node-fetch|vercel/i.test(
		ua,
	);

export function perangkat(
	ua: string | null | undefined,
): "hp" | "tablet" | "laptop" {
	if (!ua) return "laptop";
	if (/ipad|tablet|(android(?!.*mobile))/i.test(ua)) return "tablet";
	if (/mobi|iphone|android/i.test(ua)) return "hp";
	return "laptop";
}

export type Sumber =
	| "Google"
	| "AI"
	| "WhatsApp"
	| "Instagram"
	| "Facebook"
	| "TikTok"
	| "YouTube"
	| "Bing"
	| "Situs lain"
	| "Langsung";

const ATURAN: [RegExp, Sumber][] = [
	[
		/(^|\.)(chatgpt\.com|openai\.com|perplexity\.ai|claude\.ai|copilot\.microsoft\.com|gemini\.google\.com|bard\.google\.com|meta\.ai|deepseek\.com)$/,
		"AI",
	],
	[/(^|\.)google\.[a-z.]+$/, "Google"],
	[/(^|\.)(bing\.com|duckduckgo\.com|yandex\.[a-z]+)$/, "Bing"],
	[/(^|\.)(whatsapp\.com|wa\.me)$/, "WhatsApp"],
	[/(^|\.)instagram\.com$/, "Instagram"],
	[/(^|\.)(facebook\.com|fb\.com|messenger\.com)$/, "Facebook"],
	[/(^|\.)tiktok\.com$/, "TikTok"],
	[/(^|\.)(youtube\.com|youtu\.be)$/, "YouTube"],
];

export const HOST_SENDIRI = ["tetraphoto.com", "tetra-photobooth.vercel.app"];

/** Host perujuk tanpa "www."; null bila kosong/bukan URL. */
export function hostPerujuk(ref: string | null | undefined): string | null {
	if (!ref) return null;
	try {
		return new URL(ref).hostname.replace(/^www\./, "").toLowerCase();
	} catch {
		return null;
	}
}

/**
 * Asal pengunjung. utm_source menang (tautan yang kita sebar sendiri, mis. ?utm_source=ig); perujuk dari situs
 * sendiri = "Langsung" (pindah halaman di dalam situs tidak dihitung sebagai asal baru).
 */
export function kelompokSumber(
	ref: string | null | undefined,
	utm: string | null | undefined,
): Sumber {
	const u = utm?.toLowerCase().trim();
	if (u) {
		if (/^(wa|whatsapp)/.test(u)) return "WhatsApp";
		if (/^(ig|instagram)/.test(u)) return "Instagram";
		if (/^(fb|facebook)/.test(u)) return "Facebook";
		if (/^tiktok/.test(u)) return "TikTok";
		if (/^(chatgpt|openai|perplexity|gemini|claude|copilot)/.test(u))
			return "AI";
		if (/^google/.test(u)) return "Google";
	}
	const h = hostPerujuk(ref);
	if (!h || HOST_SENDIRI.some((s) => h === s || h.endsWith(`.${s}`)))
		return "Langsung";
	return ATURAN.find(([re]) => re.test(h))?.[1] ?? "Situs lain";
}

/** Path rapi: tanpa garis miring di ujung (kecuali beranda). */
export const rapikanPath = (p: string) => p.replace(/(.)\/$/, "$1");
