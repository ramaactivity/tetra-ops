import { createHash, randomBytes, randomInt } from "node:crypto";

/**
 * Kode & token portal — hanya untuk server. Sengaja dipisah dari core.ts: core.ts dipakai komponen klien
 * (wizard, dashboard), dan `node:crypto` di sana membuat bundler menyisipkan polyfill ±130 KB gzip ke HP klien
 * (audit portal P3 #20). Guard di core.test.ts memastikan core.ts tidak meng-import node:crypto lagi.
 */

// Tanpa huruf/angka yang mirip (0/O, 1/I/L) supaya kode bisa dibaca & diketik.
const ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";

export function randomCode(len: number): string {
	let s = "";
	for (let i = 0; i < len; i++) s += ALPHABET[randomInt(ALPHABET.length)];
	return s;
}

/** Kode verifikasi WA yang dikirim klien sendiri: "TP-8F3K2Q". */
export function newWaCode(): string {
	return `TP-${randomCode(6)}`;
}

export function newToken(): string {
	return randomBytes(32).toString("base64url");
}

export function sha256(v: string): string {
	return createHash("sha256").update(v).digest("hex");
}
