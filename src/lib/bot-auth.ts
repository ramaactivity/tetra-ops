import { createHash, timingSafeEqual } from "node:crypto";

/**
 * Validate WhatsApp-bot API requests (e.g. GET /api/availability).
 *
 * The bot sends `Authorization: Bearer ${process.env.AVAILABILITY_API_TOKEN}`.
 * Generate the token with `openssl rand -base64 32`, set it in Vercel
 * Project → Settings → Env (production + preview), and hand it to the bot team
 * via a secure channel — never commit it.
 *
 * Security note: unlike `isAuthorizedCron`, these endpoints expose customer
 * booking data, so an UNSET token must NOT fall open in production. We only
 * allow the unset-token bypass in local dev so `next dev` keeps working.
 */
export function isAuthorizedBot(request: Request): boolean {
	return isAuthorizedBearer(request, "AVAILABILITY_API_TOKEN");
}

/**
 * Server Tetra Booth (booth.tetraphoto.com) membaca booking & paket untuk wizard Buat event
 * (GET /api/booth/bookings, /api/booth/packages). Token terpisah dari bot WA: `BOOTH_API_TOKEN`.
 */
export function isAuthorizedBooth(request: Request): boolean {
	return isAuthorizedBearer(request, "BOOTH_API_TOKEN");
}

/** Cek `Authorization: Bearer <token>` terhadap env var bernama `envName`. */
export function isAuthorizedBearer(request: Request, envName: string): boolean {
	const expected = process.env[envName];
	if (!expected) {
		// No token configured → allow only outside production (local dev).
		return process.env.NODE_ENV !== "production";
	}
	return bearerMatches(request, expected);
}

/** Bandingkan header Bearer tanpa bocor lewat waktu (hash dulu → panjang sama). */
export function bearerMatches(request: Request, expected: string): boolean {
	const h = (x: string) => createHash("sha256").update(x).digest();
	return timingSafeEqual(
		h(request.headers.get("authorization") ?? ""),
		h(`Bearer ${expected}`),
	);
}
