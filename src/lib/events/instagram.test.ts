import assert from "node:assert/strict";
import { test } from "node:test";
import { formatInstagram, parseInstagram } from "./instagram";

test("parseInstagram: kiriman bot & ketikan owner", () => {
	// Kasus nyata Booking Masuk Febi (5 Des): dua akun pengantin dipisah "&".
	assert.deepEqual(parseInstagram("febbylstr2 & kikiriuh_"), [
		"febbylstr2",
		"kikiriuh_",
	]);
	assert.deepEqual(parseInstagram("@Rizky.Nadia, @rizky.nadia dan @nadia_r"), [
		"rizky.nadia",
		"nadia_r",
	]);
	assert.deepEqual(
		parseInstagram("IG: https://www.instagram.com/tetra.photo/?igsh=abc"),
		["tetra.photo"],
	);
	assert.deepEqual(parseInstagram("081234567890"), []);
	assert.deepEqual(parseInstagram(""), []);
	assert.deepEqual(parseInstagram(null), []);
	assert.deepEqual(parseInstagram(["a_1", "@A_1", "b"]), ["a_1", "b"]);
	assert.deepEqual(parseInstagram("nanti dikirim"), []);
	assert.deepEqual(parseInstagram("IG: febby_x"), ["febby_x"]);
	assert.equal(parseInstagram("a, b, c, d, e, f, g").length, 6);
});

test("formatInstagram", () => {
	assert.equal(formatInstagram(["a", "b.c"]), "@a, @b.c");
	assert.equal(formatInstagram(null), "");
});
