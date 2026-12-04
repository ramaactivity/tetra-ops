import assert from "node:assert/strict";
import { test } from "node:test";
import { periksaEvent } from "./periksa";

const base = {
	start_time: "11:00:00",
	end_time: "14:00:00",
	setup_time: "10:00:00",
	session_segments: null,
	package_hours: 3,
	extra_hours: 0,
};

test("periksaEvent: data cocok → kosong", () => {
	assert.deepEqual(periksaEvent(base), []);
	// paket 2 jam + bonus 1 jam = 3 jam
	assert.deepEqual(
		periksaEvent({ ...base, package_hours: 2, extra_hours: 1 }),
		[],
	);
	// paket belum pasti → durasi tidak dicek
	assert.deepEqual(
		periksaEvent({ ...base, end_time: "12:00", package_hours: null }),
		[],
	);
	// lewat tengah malam 22.00–01.00 = 3 jam
	assert.deepEqual(
		periksaEvent({
			...base,
			start_time: "22:00",
			end_time: "01:00",
			setup_time: "21:00",
		}),
		[],
	);
});

test("periksaEvent: paket 3 jam tapi 11–13 (kasus Shella)", () => {
	assert.deepEqual(periksaEvent({ ...base, end_time: "13:00:00" }), [
		"Jam acara 11.00–13.00 = 2 jam, padahal durasinya 3 jam",
	]);
	assert.match(
		periksaEvent({
			...base,
			package_hours: 2,
			extra_hours: 1,
			end_time: "13:00",
		})[0],
		/2 jam paket \+ 1 jam tambahan \(total 3 jam\)/,
	);
});

test("periksaEvent: jeda dihitung dari jam aktif", () => {
	const seg = [
		{ start: "10:00", end: "12:00" },
		{ start: "15:00", end: "16:00" },
	];
	const e = {
		...base,
		start_time: "10:00",
		end_time: "16:00",
		setup_time: "09:00",
		session_segments: seg,
	};
	assert.deepEqual(periksaEvent(e), []);
	assert.match(periksaEvent({ ...e, package_hours: 4 })[0], /= 3 jam aktif/);
});

test("periksaEvent: setup tidak sebelum mulai + usulan menunggu", () => {
	const out = periksaEvent({
		...base,
		setup_time: "11:00",
		menunggu: [
			{
				kolom: "jam",
				nilai: "13.00–16.00",
				nilai_lama: "11:00–14:00",
				nilai_baru: "13:00–16:00",
			},
		],
	});
	assert.equal(out.length, 2);
	assert.match(out[0], /Jam setup 11\.00 tidak sebelum jam mulai 11\.00/);
	assert.match(
		out[1],
		/^Usulan dari chat belum diputuskan — .+: 11:00–14:00 → 13:00–16:00$/,
	);
});
