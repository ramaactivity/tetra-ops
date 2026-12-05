/**
 * Akun Instagram klien (Rama 5 Des 2026) — events.client_instagram text[].
 * Satu pembaca untuk form, Booking Masuk, dan info dari chat bot: handle
 * tanpa @, huruf kecil, maks 6 (sama dengan kontrak Booth / portal). Murni, tanpa DB.
 */

const HANDLE = /^[a-z0-9._]{1,30}$/;

/**
 * Ada "@" → hanya kata ber-@ yang diambil ("IG: @a dan @b"). Tanpa "@" →
 * dipecah di koma / & / "dan"; potongan yang masih berspasi = kalimat biasa
 * ("nanti dikirim"), bukan akun → dibuang (pemanggil boleh mencatatnya).
 */
export function parseInstagram(
	s: string | readonly string[] | null | undefined,
): string[] {
	// Array = isi kolom (satu akun per elemen).
	if (Array.isArray(s)) return parseInstagram(s.join(", ").replace(/@/g, ""));
	const teks = ((s ?? "") as string)
		.toLowerCase()
		.replace(/(https?:\/\/)?(www\.)?instagr(am\.com|\.am)\//g, " @")
		.replace(/^\s*(ig|instagram)\s*:\s*/, "");
	const calon = teks.includes("@")
		? (teks.match(/@[a-z0-9._]+/g) ?? [])
		: teks.split(/\s*(?:[,;&/|+]|\bdan\b|\band\b|\batau\b)\s*/);
	const out: string[] = [];
	for (const c of calon) {
		const h = c.trim().replace(/^@+/, "").replace(/[.]+$/, "");
		if (!HANDLE.test(h) || /^\d+$/.test(h) || out.includes(h)) continue;
		out.push(h);
	}
	return out.slice(0, 6);
}

/** ["a","b"] → "@a, @b" (isian form & tampilan). */
export const formatInstagram = (h: readonly string[] | null | undefined) =>
	(h ?? []).map((x) => `@${x}`).join(", ");

export const instagramUrl = (h: string) => `https://instagram.com/${h}`;
