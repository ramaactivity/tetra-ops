import assert from "node:assert/strict";
import { test } from "node:test";
import { listMissingFields } from "./tbc";

test("Guest Cam tanpa booth tidak dituduh kurang backdrop/frame", () => {
	const base = {
		venue_name: "Hall",
		start_time: "10:00",
		pic_name: "A",
		backdrop_id: null,
		frame_size: "none",
		package_frame_size: "none",
	};
	assert.deepEqual(
		listMissingFields({ ...base, package_category: "guest_cam" }),
		[],
	);
	assert.deepEqual(
		listMissingFields({ ...base, package_category: "photostage_only" }),
		["backdrop"],
	);
});

test("info klien/acara menyusul: disebut selama kosong, gugur begitu terisi", () => {
	const base = {
		venue_name: "Hall",
		start_time: "10:00",
		pic_name: "A",
		backdrop_id: "b",
		frame_size: "4R",
		info_menyusul: ["klien", "kontak_klien", "instagram", "ngawur"],
	};
	assert.deepEqual(listMissingFields(base), [
		"nama klien (pemilik acara)",
		"kontak klien (nama & WA)",
		"Instagram klien",
	]);
	assert.deepEqual(
		listMissingFields({
			...base,
			client_org: "PT X",
			klien_wa: "0812",
			client_instagram: ["a"],
		}),
		[],
	);
	assert.deepEqual(listMissingFields({ ...base, client_instagram: [] }), [
		"nama klien (pemilik acara)",
		"kontak klien (nama & WA)",
		"Instagram klien",
	]);
});
