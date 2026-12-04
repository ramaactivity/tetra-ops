import assert from "node:assert/strict";
import { test } from "node:test";
import {
	infoKurang,
	kalimatTanyaInfo,
	pasangKalimatTanya,
} from "./info-kurang";
import {
	sapaKlien,
	teksDokumen,
	teksInvoice,
	teksQuotation,
} from "./pesan-klien";

test("quotation ke klien: sapa Kak + nama orang, istilah quotation, tanpa penawaran/basa-basi (owner 16 Nov, Riska)", () => {
	const t = teksQuotation({
		client: { name: "Riska", attn: null },
		tanggalAcara: "10 Jan 2027",
		total: "Rp 2.500.000",
		berlakuSampai: "30 Nov 2026",
	});
	assert.equal(
		t,
		"Halo Kak Riska, berikut quotation-nya untuk acara 10 Jan 2027 ya.\nTotalnya Rp 2.500.000, berlaku sampai 30 Nov 2026. Tanggalnya terkunci setelah DP minimal Rp 500.000.",
	);
	assert.doesNotMatch(t, /penawaran|Kabari kami|🙏/);
});

test("quotation yang sudah pernah terkirim lalu direvisi: bilang revisi", () => {
	const t = teksQuotation({
		client: { name: "Riska", attn: null },
		tanggalAcara: "10 Jan 2027",
		total: "Rp 2.750.000",
		berlakuSampai: "30 Nov 2026",
		revisi: true,
	});
	assert.equal(
		t,
		"Halo Kak Riska, ini quotation yang sudah kami revisi untuk acara 10 Jan 2027 ya.\nTotalnya Rp 2.750.000, berlaku sampai 30 Nov 2026. Tanggalnya terkunci setelah DP minimal Rp 500.000.",
	);
});

test("sapaan: u.p. dipakai, nama lembaga tidak, sapaan bawaan tidak dobel", () => {
	assert.equal(
		sapaKlien({
			name: "Padjadjaran Suites Resort & Convention Bogor",
			attn: "Muhammad Rofiq",
		}),
		"Kak Muhammad Rofiq",
	);
	assert.equal(sapaKlien({ name: "PT BIPO", attn: null }), "Kak");
	assert.equal(sapaKlien({ name: "Bu Ani", attn: null }), "Bu Ani");
	// Owner 4 Des: nama EO/WO bukan nama orang.
	for (const name of [
		"Magenta Organizer",
		"Labiru Tour",
		"Rumah WO",
		"Kirana Wedding",
	])
		assert.equal(sapaKlien({ name, attn: null }), "Kak", name);
	assert.equal(sapaKlien({ name: "Woro", attn: null }), "Kak Woro");
	assert.equal(sapaKlien({ name: "Eventi", attn: null }), "Kak Eventi");
});

test("invoice ke klien: kalimat owner 18 Nov, tanpa nomor dokumen", () => {
	const t = teksDokumen({
		client: { name: "Yessi", attn: null },
		jenis: "Invoice",
		tanggalAcara: "2 Des 2026",
	});
	assert.equal(
		t,
		"Halo Kak Yessi, berikut untuk invoice acara 2 Des 2026.\nFile PDF terlampir. Silahkan dicek terlebih dahulu. Terima kasih 🙏",
	);
	assert.doesNotMatch(t, /INV-|\*/);
	assert.equal(
		teksDokumen({
			client: { name: "Yessi" },
			jenis: "Invoice",
			tanggalAcara: null,
			revisi: true,
		}).split("\n")[0],
		"Halo Kak Yessi, berikut untuk invoice-nya yang sudah kami revisi.",
	);
});

test("chip tanyakan sekalian: hanya data yang kosong, format cetak dari baris Menyusul (owner 4 Des, Magenta)", () => {
	const k = infoKurang({
		client: { attn: null },
		event_info: {
			title: null,
			date: "2026-12-19",
			time: "18:30–22:30",
			venue: "The Green Peak",
			city: "Bogor",
		},
		items: [
			{
				includes: [
					"Unlimited",
					"Menyusul: Pilihan format cetak: 2R, 4R, atau Polaroid (harga sama)",
				],
			},
		],
	});
	assert.deepEqual(
		k.map((x) => x.kunci),
		["acara", "nama", "format"],
	);
	const lengkap = infoKurang({
		client: { attn: "Bu Sari" },
		event_info: {
			title: "Gathering PT X",
			date: "2026-12-19",
			time: "18:30",
			venue: null,
			city: "Bogor",
		},
		items: [{ includes: ["Format 4R"] }],
	});
	assert.deepEqual(lengkap, []);
	assert.equal(kalimatTanyaInfo([]), "");
	assert.equal(
		kalimatTanyaInfo(["nama acaranya"]),
		"Biar datanya lengkap, boleh info nama acaranya ya kak?",
	);
	assert.equal(
		kalimatTanyaInfo(["nama acaranya", "nama Kakak", "jam acaranya"]),
		"Biar datanya lengkap, boleh info nama acaranya, nama Kakak dan jam acaranya ya kak?",
	);
});

test("chip ditekan/dilepas: kalimat tanya diganti di tempat, pesan owner tidak hilang", () => {
	const awal = "Halo Kak, berikut quotation-nya ya.";
	const a = kalimatTanyaInfo(["nama acaranya"]);
	const satu = pasangKalimatTanya(awal, "", a);
	assert.equal(satu, `${awal}\n\n${a}`);
	const b = kalimatTanyaInfo(["nama acaranya", "jam acaranya"]);
	assert.equal(pasangKalimatTanya(satu, a, b), `${awal}\n\n${b}`);
	assert.equal(pasangKalimatTanya(`${awal}\n\n${b}`, b, ""), awal);
	// owner mengedit kalimatnya → tidak dihapus, kalimat baru di bawah
	const edit = `${awal}\n\nBoleh info nama acaranya kak?`;
	assert.equal(pasangKalimatTanya(edit, a, b), `${edit}\n\n${b}`);
});

test("invoice ke klien: kalimat owner 4 Des, DP hanya untuk invoice lepas", () => {
	assert.equal(
		teksInvoice({
			client: { name: "Labiru Tour", attn: "Hani" },
			tanggalAcara: "10 Desember 2026",
			dp: true,
		}),
		"Halo Kak Hani, berikut kami kirimkan invoice untuk acara tanggal 10 Desember 2026. Detail tagihan serta informasi rekening pembayaran DP tercantum pada file PDF terlampir. Mohon dicek terlebih dahulu, ya. Terima kasih 🙏",
	);
	const lunas = teksInvoice({
		client: { name: "Yessi" },
		tanggalAcara: null,
		dp: false,
		revisi: true,
	});
	assert.match(
		lunas,
		/^Halo Kak Yessi, berikut kami kirimkan invoice yang sudah kami revisi\. /,
	);
	assert.match(lunas, /rekening pembayaran tercantum/);
});
