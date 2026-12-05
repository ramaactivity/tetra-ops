import assert from "node:assert/strict";
import { test } from "node:test";
import { frameDesignKosong, gabungBrief, parseFrameForm } from "./frame-form";

const fd = (o: Record<string, string>) => {
	const f = new FormData();
	for (const [k, v] of Object.entries(o)) f.set(k, v);
	return f;
};
const T = "0b9f8c2e-3d4a-4b5c-8d6e-7f8091a2b3c4";

test("form tanpa bagian desain → tidak disentuh", () => {
	assert.deepEqual(parseFrameForm(fd({ client_name: "x" })), {
		ok: true,
		design: undefined,
	});
});

test("template wajib pilih template; custom boleh rujukan template", () => {
	assert.equal(parseFrameForm(fd({ desain_mode: "template" })).ok, false);
	const r = parseFrameForm(
		fd({
			desain_mode: "custom",
			desain_template_id: T,
			desain_ubahan: " warna dasar putih clean ",
			desain_teks_frame: "Syifa & Bima",
			desain_hashtag: "",
		}),
	);
	assert.deepEqual(r, {
		ok: true,
		design: {
			mode: "custom",
			template_id: T,
			brief: { teks_frame: "Syifa & Bima", ubahan: "warna dasar putih clean" },
		},
	});
	// Desain sendiri tidak membawa template.
	const u = parseFrameForm(
		fd({ desain_mode: "upload", desain_template_id: T }),
	);
	assert.ok(u.ok && u.design?.template_id === null);
});

test("belum dipilih + kosong = kosong; brief digabung tanpa membuang kunci asing", () => {
	const r = parseFrameForm(fd({ desain_mode: "" }));
	assert.ok(r.ok && r.design && frameDesignKosong(r.design));
	assert.deepEqual(
		gabungBrief(
			{ teks_frame: "Lama", hashtag: "#lama", kunci_lain: "tetap" },
			{ teks_frame: "Baru" },
		),
		{ kunci_lain: "tetap", teks_frame: "Baru" },
	);
});
