/**
 * Penghitung kunjungan website (DR-081). Jalankan: `npm test`.
 */
import assert from "node:assert/strict";
import { test } from "node:test";
import {
	kelompokSumber,
	perangkat,
	rapikanPath,
	SKEMA_KUNJUNGAN,
	uaRobot,
} from "./kunjungan";

const IPHONE =
	"Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1";

test("asal pengunjung: utm menang, situs sendiri = Langsung, AI dipisah dari Google", () => {
	assert.equal(kelompokSumber("https://www.google.co.id/", null), "Google");
	assert.equal(kelompokSumber("https://gemini.google.com/app", null), "AI");
	assert.equal(kelompokSumber("https://chatgpt.com/", null), "AI");
	assert.equal(kelompokSumber("https://l.instagram.com/", null), "Instagram");
	assert.equal(
		kelompokSumber("https://www.google.com/", "ig_bio"),
		"Instagram",
	);
	assert.equal(
		kelompokSumber("https://tetraphoto.com/galeri", null),
		"Langsung",
	);
	assert.equal(kelompokSumber("", null), "Langsung");
	assert.equal(kelompokSumber("https://bridestory.com/x", null), "Situs lain");
});

test("robot & uji otomatis dibuang, browser HP asli tidak", () => {
	assert.equal(uaRobot(IPHONE), false);
	assert.equal(uaRobot("Googlebot/2.1"), true);
	assert.equal(uaRobot("Mozilla/5.0 HeadlessChrome/131"), true);
	assert.equal(uaRobot("WhatsApp/2.24"), true);
	assert.equal(uaRobot(null), true);
});

test("perangkat", () => {
	assert.equal(perangkat(IPHONE), "hp");
	assert.equal(perangkat("Mozilla/5.0 (iPad; CPU OS 17_0)"), "tablet");
	assert.equal(
		perangkat("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)"),
		"laptop",
	);
});

test("skema: event & label dibatasi, path wajib diawali /", () => {
	const dasar = { path: "/", visitor: "0123abcd" };
	assert.ok(SKEMA_KUNJUNGAN.safeParse(dasar).success);
	assert.ok(
		SKEMA_KUNJUNGAN.safeParse({ ...dasar, event: "klik-wa", label: "header" })
			.success,
	);
	assert.ok(
		SKEMA_KUNJUNGAN.safeParse({
			...dasar,
			event: "klik-booking",
			label: "hero",
		}).success,
	);
	// 'wizard' hanya dari /api/portal/langkah, tidak lewat jembatan website.
	assert.equal(
		SKEMA_KUNJUNGAN.safeParse({ ...dasar, event: "wizard" }).success,
		false,
	);
	assert.equal(
		SKEMA_KUNJUNGAN.safeParse({ ...dasar, event: "hapus" }).success,
		false,
	);
	assert.equal(
		SKEMA_KUNJUNGAN.safeParse({ ...dasar, label: "<script>" }).success,
		false,
	);
	assert.equal(
		SKEMA_KUNJUNGAN.safeParse({ ...dasar, path: "http://x" }).success,
		false,
	);
	assert.equal(rapikanPath("/galeri/"), "/galeri");
	assert.equal(rapikanPath("/"), "/");
});
