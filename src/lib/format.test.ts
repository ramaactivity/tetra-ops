import assert from "node:assert/strict";
import { test } from "node:test";
import {
	formatRibuan,
	groupPhone,
	splitVenueRoom,
	venueLabel,
	venueWithRoom,
	formatRupiah,
	formatSignedRupiah,
	parseRupiah,
	rapikanNomor,
} from "./format";

test("rupiah negatif pakai tanda di depan, tidak ganda", () => {
	assert.equal(formatRupiah(1750000), "Rp 1.750.000");
	assert.equal(formatRupiah(-63841), "−Rp 63.841");
	assert.equal(formatSignedRupiah(-63841), "−Rp 63.841");
	assert.equal(formatRupiah(0), "Rp 0");
});

test("formatRibuan & parseRupiah — kolom uang pakai titik ribuan", () => {
	assert.equal(formatRibuan(2131518), "2.131.518");
	assert.equal(formatRibuan(100000), "100.000");
	assert.equal(formatRibuan(0), "0");
	assert.equal(parseRupiah("2.131.518"), 2131518);
	assert.equal(parseRupiah("Rp 150.000"), 150000);
	assert.equal(parseRupiah("150.000,00"), 150000);
	assert.equal(parseRupiah("1,5"), 1);
	assert.equal(parseRupiah("00250"), 250);
	assert.equal(parseRupiah(""), 0);
	assert.equal(parseRupiah("abc"), 0);
});

test("rapikanNomor — satu bentuk simpan, teks non-nomor dibiarkan", () => {
	assert.equal(rapikanNomor("+62 896-5056-2373"), "089650562373");
	assert.equal(rapikanNomor("83130628408"), "083130628408");
	assert.equal(rapikanNomor("0812-9890-5442"), "081298905442");
	assert.equal(rapikanNomor(" 081311112222 "), "081311112222");
	assert.equal(rapikanNomor("-"), "-");
	assert.equal(rapikanNomor("82918207"), "082918207");
	assert.equal(rapikanNomor("1234"), "1234");
	assert.equal(rapikanNomor("lewat WO 0812"), "lewat WO 0812");
	assert.equal(rapikanNomor(""), "");
});

test("venue + ruangan: gabung dan pecah bolak-balik", () => {
	const joined = venueWithRoom("Pullman Ciawi Vimala Hills", "Kayu Manis Room");
	assert.equal(joined, "Pullman Ciawi Vimala Hills — Kayu Manis Room");
	assert.deepEqual(splitVenueRoom(joined), {
		venue_name: "Pullman Ciawi Vimala Hills",
		venue_room: "Kayu Manis Room",
	});
	assert.deepEqual(splitVenueRoom("Villa Puncak"), {
		venue_name: "Villa Puncak",
		venue_room: "",
	});
	assert.equal(venueWithRoom("Villa Puncak", null), "Villa Puncak");
	assert.equal(venueLabel(null, "Ballroom"), "Lokasi menyusul");
});

test("groupPhone: nomor dikelompokkan untuk dibaca", () => {
	assert.equal(groupPhone("082137137179"), "0821-3713-7179");
	assert.equal(groupPhone("+62 813 1132 0436"), "0813-1132-0436");
	assert.equal(groupPhone("lewat WO"), "lewat WO");
});
