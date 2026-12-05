import assert from "node:assert/strict";
import { test } from "node:test";
import {
	alasanBukanMilik,
	alasanTolakBukti,
	type BookingWebLite,
	normKodeWeb,
} from "./tempel-web";

const now = new Date("2026-12-05T10:00:00Z");
const b: BookingWebLite = {
	status: "draft",
	event_id: null,
	is_demo: false,
	expires_at: "2026-12-10T00:00:00Z",
	quoted_total: 2_000_000,
	nomor: ["812345678"],
};

test("normKodeWeb: rapikan kode dari bot", () => {
	assert.equal(normKodeWeb(" ujq234 "), "UJQ234");
	assert.equal(normKodeWeb("TP-UJQ234"), "UJQ234");
	assert.equal(normKodeWeb("abc"), null);
	assert.equal(normKodeWeb(null), null);
});

test("alasanBukanMilik: hanya booking terbuka milik nomor yang sama", () => {
	assert.equal(alasanBukanMilik(b, "812345678", now), null);
	assert.equal(
		alasanBukanMilik({ ...b, status: "menunggu_konfirmasi" }, "812345678", now),
		null,
	);
	assert.match(
		alasanBukanMilik(null, "812345678", now) ?? "",
		/tidak ditemukan/,
	);
	assert.match(alasanBukanMilik(b, "899999999", now) ?? "", /berbeda/);
	assert.match(alasanBukanMilik(b, "", now) ?? "", /tidak terbaca/);
	assert.match(
		alasanBukanMilik({ ...b, event_id: "e1" }, "812345678", now) ?? "",
		/jadi event/,
	);
	assert.match(
		alasanBukanMilik({ ...b, is_demo: true }, "812345678", now) ?? "",
		/demo/,
	);
	assert.match(
		alasanBukanMilik(
			{ ...b, expires_at: "2026-12-01T00:00:00Z" },
			"812345678",
			now,
		) ?? "",
		/kedaluwarsa/,
	);
	assert.match(
		alasanBukanMilik({ ...b, status: "kedaluwarsa" }, "812345678", now) ?? "",
		/berstatus/,
	);
});

test("alasanTolakBukti: satu bukti hanya lewat Terima DP, syarat DP web sama", () => {
	const ok = {
		booking: b,
		nominal: 500_000,
		bankAccountId: "bank-1",
		dpMin: 500_000,
		kurang: [],
		slotOk: true,
	};
	assert.equal(alasanTolakBukti(ok), null);
	assert.match(
		alasanTolakBukti({
			...ok,
			booking: { ...b, status: "menunggu_konfirmasi" },
		}) ?? "",
		/bukti lain/,
	);
	assert.match(alasanTolakBukti({ ...ok, nominal: null }) ?? "", /nominal/);
	assert.match(
		alasanTolakBukti({ ...ok, bankAccountId: null }) ?? "",
		/rekening/,
	);
	assert.match(
		alasanTolakBukti({ ...ok, nominal: 100_000 }) ?? "",
		/dp minimal/,
	);
	assert.match(
		alasanTolakBukti({ ...ok, nominal: 3_000_000 }) ?? "",
		/melebihi/,
	);
	assert.match(
		alasanTolakBukti({ ...ok, kurang: ["Nama acara"] }) ?? "",
		/belum lengkap: Nama acara/,
	);
	assert.match(alasanTolakBukti({ ...ok, slotOk: false }) ?? "", /slot/);
});
