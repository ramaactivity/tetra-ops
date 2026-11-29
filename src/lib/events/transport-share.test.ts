import assert from "node:assert/strict";
import { test } from "node:test";
import { bagiRata } from "./transport-share";

test("bagi rata: jumlah bagian selalu = total, sisa ke event pertama", () => {
	assert.deepEqual(bagiRata(300_000, 2), [150_000, 150_000]);
	assert.deepEqual(bagiRata(250_000, 3), [83_334, 83_333, 83_333]);
	assert.deepEqual(bagiRata(0, 2), [0, 0]);
	assert.deepEqual(bagiRata(300_000, 1), [300_000]);
	for (const [t, n] of [
		[1, 3],
		[999_999, 7],
		[250_000, 3],
	])
		assert.equal(
			bagiRata(t, n).reduce((a, b) => a + b, 0),
			t,
		);
});
