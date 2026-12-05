import assert from "node:assert/strict";
import { test } from "node:test";
import { daftarKlien, type EventKontak } from "./klien";

const ev = (o: Partial<EventKontak>): EventKontak => ({
	project_id: "PRJ-1",
	event_title: null,
	event_date: "2026-12-01",
	status: "completed",
	channel: "direct",
	vendor_name: null,
	vendor_contact: null,
	client_name: null,
	client_org: null,
	client_wa: null,
	klien_wa: null,
	client_instagram: null,
	...o,
});

test("klien = nomor orangnya; WO tidak jadi klien; batal diabaikan", () => {
	const WO = "081200001111";
	const r = daftarKlien(
		[
			// Corporate langganan: dua acara satu nomor (format beda).
			ev({
				project_id: "A",
				client_org: "PT Maju",
				client_wa: "+62 813-1111-2222",
				event_date: "2026-06-01",
			}),
			ev({
				project_id: "B",
				client_org: "PT Maju",
				client_wa: "081311112222",
				event_date: "2027-01-10",
				status: "upcoming",
			}),
			// Dua pasangan lewat WO yang sama, client_wa = nomor WO → per nama.
			ev({
				project_id: "C",
				client_name: "Febi & Rifki",
				client_wa: WO,
				channel: "vendor",
				vendor_name: "Partner Organizer",
				vendor_contact: WO,
			}),
			ev({
				project_id: "D",
				client_name: "Sinta & Joko",
				client_wa: "6281200001111",
				channel: "vendor",
				vendor_name: "Partner Organizer",
			}),
			// Lewat WO tapi klien_wa sudah diisi → kunci nomor klien, WO = pemesan.
			ev({
				project_id: "E",
				client_name: "Ayu",
				client_wa: WO,
				klien_wa: "085700003333",
				channel: "vendor",
				vendor_name: "Partner Organizer",
				client_instagram: ["ayu"],
			}),
			// Nama vendor kosong, nomornya nomor WO dari event lain → bukan klien.
			ev({
				project_id: "G",
				client_name: "Vita & Ary",
				client_wa: "081399998888",
				channel: "vendor",
				event_date: "2024-04-27",
			}),
			ev({
				project_id: "H",
				client_name: "Rika & Hendra",
				client_wa: "081399998888",
				channel: "vendor",
				vendor_contact: "081399998888",
				event_date: "2024-05-01",
			}),
			ev({
				project_id: "F",
				client_name: "Batal",
				client_wa: "089900004444",
				status: "cancelled",
			}),
		],
		"2026-12-05",
		new Set(["200001111"]),
	);
	assert.deepEqual(
		r.map((k) => [k.nama, k.wa, k.jumlah]),
		[
			["PT Maju", "081311112222", 2],
			["Febi & Rifki", null, 1],
			["Sinta & Joko", null, 1],
			["Ayu", "085700003333", 1],
			["Rika & Hendra", null, 1],
			["Vita & Ary", null, 1],
		],
	);
	assert.equal(r[0].berikut?.project_id, "B");
	assert.equal(r[0].terakhir?.project_id, "A");
	const ayu = r.find((k) => k.nama === "Ayu");
	assert.equal(ayu?.pemesan, WO);
	assert.deepEqual(ayu?.instagram, ["ayu"]);
	assert.deepEqual(ayu?.lewat, ["Partner Organizer"]);
});
