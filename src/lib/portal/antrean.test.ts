import assert from "node:assert/strict";
import { test } from "node:test";
import { keAntrean } from "./antrean";

test("keAntrean: nomor = anggota + pemilik acara (9 digit, tanpa kembar), pemesan & event dibuka", () => {
	const b = keAntrean({
		id: "x",
		public_code: "ABC234",
		status: "draft",
		detail: { nama_acara: "Lamaran", pemilik_wa: "0812-1111-2222" },
		event: [{ project_id: "PRJ-1" }],
		members: [
			{ role: "pemesan", person: { name: "Rina", phone: "6281311112222" } },
			{ role: "pemilik", person: { name: "Dodi", phone: "6281211112222" } },
			{ role: "wo", person: null },
		],
	});
	// pemilik_wa 0812-1111-2222 sama dengan anggota Dodi → satu saja.
	assert.deepEqual(b.nomor.sort(), ["211112222", "311112222"]);
	assert.equal(b.pemesan?.name, "Rina");
	assert.equal(b.event?.project_id, "PRJ-1");
});
