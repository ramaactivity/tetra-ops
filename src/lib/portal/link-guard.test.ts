import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { test } from "node:test";

// event-booking.ts mengimpor "server-only"; di tes pakai varian react-server (kosong).
registerHooks({
	resolve: (spec, c, next) =>
		next(
			spec,
			spec === "server-only"
				? { ...c, conditions: [...c.conditions, "react-server"] }
				: c,
		),
});

// Audit portal §3.8 #1: masuk lewat email hanya membuktikan email, bukan nomor.
// Tanpa wa_verified_at, nomor klien orang lain tidak boleh menautkan acaranya.
test("linkClientEvents menolak akun yang nomornya belum diverifikasi WA", async () => {
	const { linkClientEvents } = await import("./event-booking");
	const n = await linkClientEvents({
		id: "00000000-0000-0000-0000-000000000000",
		phone: "6281234567890",
		wa_verified_at: null,
	});
	assert.equal(n, 0);
});
