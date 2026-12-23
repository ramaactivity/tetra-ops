/** Draft invoice dari quotation sebagian (keputusan Hermes §2b, kasus Hani 4 Des). */
import assert from "node:assert/strict";
import { test } from "node:test";
import {
	BotInvoiceSchema,
	invoiceTerkunci,
	pilihQuotation,
	quotationView,
	rencanaInvoice,
} from "./bot-invoice";

const quo = (o: Record<string, unknown> = {}) =>
	({
		id: "q1",
		doc_number: "QUO-TP-01-04122026",
		status: "sent",
		client: { name: "Labiru Tour", attn: "Hani", phone: "0812-3456-7890" },
		event_info: {
			title: "Family gathering",
			date: "2026-12-10",
			time: "17:00–21:00",
			venue: "Hotel Salak",
			city: "Bogor",
		},
		items: [
			{
				name: "Photobooth Classic 4 jam",
				includes: [],
				qty: 1,
				unit_price: 3_000_000,
			},
			{ name: "Backdrop custom", includes: [], qty: 1, unit_price: 1_500_000 },
		],
		discount: 0,
		gross_up_enabled: false,
		gross_up_rate: 0,
		notes: null,
		origin: { wa_jid: "111@lid" },
		delivered_at: "2026-12-04T05:00:00Z",
		created_at: "2026-12-04T04:00:00Z",
		...o,
	}) as Parameters<typeof rencanaInvoice>[0];

const req = (o: Record<string, unknown> = {}) =>
	BotInvoiceSchema.parse({
		quotation: "QUO-TP-01-04122026",
		simpan: [0],
		external_id: "wa:111@lid:inv:1",
		sumber: { jenis: "wa_bot" },
		...o,
	});

test("Hani: ambil photobooth saja → backdrop dibuang, harga dari quotation, DP dicetak", () => {
	const r = rencanaInvoice(
		quo(),
		req({ dp: { nominal: 500_000, sumber: "admin" } }),
	);
	assert.ok(r.ok);
	assert.deepEqual(
		r.items.map((i) => i.name),
		["Photobooth Classic 4 jam"],
	);
	assert.deepEqual(r.dibuang, ["Backdrop custom"]);
	assert.equal(r.total, 3_000_000);
	assert.equal(r.dp_amount, 500_000);
	assert.deepEqual(r.tbc, []);
});

test("quotation draft → 409; index kosong/di luar → 422", () => {
	const d = rencanaInvoice(quo({ status: "draft", delivered_at: null }), req());
	assert.equal(d.ok ? 0 : d.status, 409);
	for (const simpan of [[], [5]]) {
		const r = rencanaInvoice(quo(), req({ simpan }));
		assert.equal(r.ok ? 0 : r.status, 422);
	}
});

test("potongan nominal + item dibuang → 422; semua item → potongan ikut", () => {
	const q = quo({ discount: 200_000 });
	const r = rencanaInvoice(q, req());
	assert.equal(r.ok ? 0 : r.status, 422);
	const semua = rencanaInvoice(q, req({ simpan: [1, 0, 1] }));
	assert.ok(semua.ok);
	assert.equal(semua.discount, 200_000);
	assert.equal(semua.total, 4_300_000);
});

test("pajak beda → 422; item di luar quotation ditolak skema", () => {
	const r = rencanaInvoice(quo(), req({ gross_up: true }));
	assert.equal(r.ok ? 0 : r.status, 422);
	assert.equal(
		BotInvoiceSchema.safeParse({ ...req(), items: [{ nama: "Album" }] })
			.success,
		false,
	);
});

test("detail terbaru dari chat menimpa, yang kosong tetap dari quotation", () => {
	const r = rencanaInvoice(
		quo(),
		req({
			perubahan: {
				acara: { jam_mulai: "18.00", venue: "Villa Puncak", jumlah_tamu: 80 },
				catatan: "Backdrop tidak diambil",
			},
		}),
	);
	assert.ok(r.ok);
	assert.equal(r.event_info.time, "18:00–21:00");
	assert.equal(r.event_info.venue, "Villa Puncak");
	assert.equal(r.event_info.city, "Bogor");
	// Catatan bot = untuk owner, tidak dicetak di invoice klien (23 Des).
	assert.equal(r.notes, "Perkiraan tamu: 80 orang");
	assert.equal(r.catatan_bot, "Backdrop tidak diambil");
});

test("DP ≥ total tidak dicetak; data kosong masuk tbc", () => {
	const r = rencanaInvoice(
		quo({
			event_info: {
				title: null,
				date: null,
				time: null,
				venue: null,
				city: null,
			},
		}),
		req({ dp: { nominal: 3_000_000 } }),
	);
	assert.ok(r.ok);
	assert.equal(r.dp_amount, null);
	assert.deepEqual(r.tbc, ["tanggal", "jam", "lokasi", "nama acara"]);
});

test("pilih quotation: nomor 08/62 sama, JID asal, doc mengunci, void dilewati", () => {
	const lama = quo({ id: "a", created_at: "2026-11-01T00:00:00Z" });
	const baru = quo({
		id: "b",
		doc_number: "QUO-2",
		client: { name: "X", phone: "+62 812 3456 7890" },
	});
	const batal = quo({
		id: "c",
		status: "void",
		created_at: "2026-12-05T00:00:00Z",
	});
	const rows = [lama, baru, batal];
	assert.equal(pilihQuotation(rows, { wa: "6281234567890" })?.id, "b");
	assert.equal(pilihQuotation(rows, { wa: "6289", jid: "111@lid" })?.id, "b");
	assert.equal(
		pilihQuotation(rows, { wa: "6281234567890", doc: "QUO-TP-01-04122026" })
			?.id,
		"a",
	);
	assert.equal(pilihQuotation(rows, { wa: "6285555555555" }), null);
});

test("GET view: index item + invoice draft vs resmi", () => {
	const v = quotationView(quo(), {
		id: "i",
		doc_number: "DRAF-INV-ab12",
		status: "draft",
		delivered_at: null,
		source_document_id: "q1",
	});
	assert.equal(v.items[1].index, 1);
	assert.equal(v.acara.jam_selesai, "21:00");
	assert.equal(v.invoice?.status, "draft");
	assert.equal(
		invoiceTerkunci({
			id: "i",
			doc_number: "INV-TP-01",
			status: "draft",
			delivered_at: null,
			source_document_id: "q1",
		}),
		true,
	);
});
