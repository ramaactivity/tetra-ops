import assert from "node:assert/strict";
import { test } from "node:test";
import {
	frameDesignFromBot,
	frameDesignKosong,
	gabungBrief,
	gabungDesainChat,
	parseFrameForm,
} from "./frame-form";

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

const KAT = [
	{ id: "t-2r07", kode: "2R-07" },
	{ id: "t-4r07", kode: "4R-07" },
];

test("bot: kode saja → template; custom + ubahan tetap bawa rujukan", () => {
	const a = frameDesignFromBot(
		{ kode_frame: "4r 07", nama_frame: "Febi & Rifki" },
		KAT,
	);
	assert.deepEqual(a, {
		design: {
			mode: "template",
			template_id: "t-4r07",
			brief: { teks_frame: "Febi & Rifki" },
		},
		peringatan: null,
	});
	const b = frameDesignFromBot(
		{
			desain_frame: "Custom",
			kode_frame: "2R-07",
			ubahan_frame: "dibuat versi 4R",
			teks_frame: "Wedding Day",
		},
		KAT,
	);
	assert.equal(b.design?.mode, "custom");
	assert.equal(b.design?.template_id, "t-2r07");
	assert.equal(b.design?.brief.ubahan, "dibuat versi 4R");
	// teks_frame bot = teks lain yang dicetak → subjudul, bukan nama.
	assert.equal(b.design?.brief.subjudul, "Wedding Day");
});

test("bot: nilai bebas lama & kode tak dikenal → catatan, tidak jadi mode", () => {
	const r = frameDesignFromBot(
		{
			desain_frame: "Versi terang, bagian silver",
			kode_frame: "4R-99",
			logo: "ada",
			pose: "3",
		},
		KAT,
	);
	assert.equal(r.design?.mode, null);
	assert.equal(r.design?.template_id, null);
	assert.equal(
		r.design?.brief.catatan,
		"Desain frame: Versi terang, bagian silver\nKode 4R-99 (tidak ada di katalog)\nLogo & elemen visual: ada\nJumlah pose: 3",
	);
	assert.match(r.peringatan ?? "", /4R-99/);
	assert.equal(frameDesignFromBot({}, KAT).design, null);
	// Desain sendiri tidak pernah membawa template.
	assert.equal(
		frameDesignFromBot(
			{ desain_frame: "Desain sendiri", kode_frame: "4R-07" },
			KAT,
		).design?.template_id,
		null,
	);
});

test("chat ke desain lama: kosong diisi, beda tidak ditimpa, template→custom", () => {
	const cur = {
		mode: "template" as const,
		template_id: "t-4r07",
		brief: { teks_frame: "Febi & Rifki" },
	};
	const r = gabungDesainChat(
		cur,
		{
			mode: "custom",
			template_id: "t-2r07",
			brief: {
				teks_frame: "Febi dan Rifki",
				hashtag: "#FR",
				ubahan: "putih clean",
			},
		},
		"5 Des",
	);
	assert.equal(r.mode, "custom");
	assert.equal(r.template_id, "t-4r07");
	assert.equal(r.brief.teks_frame, "Febi & Rifki");
	assert.equal(r.brief.hashtag, "#FR");
	assert.equal(r.brief.ubahan, "putih clean");
	assert.equal(
		r.brief.catatan,
		"Dari chat 5 Des:\n- Nama di frame: Febi dan Rifki",
	);
	assert.equal(r.berubah, true);
	// Chat kedua hari yang sama: tanpa judul dobel.
	const r2 = gabungDesainChat(
		r,
		{ mode: null, template_id: null, brief: { catatan: "Jumlah pose: 3" } },
		"5 Des",
	);
	assert.equal(
		r2.brief.catatan,
		"Dari chat 5 Des:\n- Nama di frame: Febi dan Rifki\n- Jumlah pose: 3",
	);
	const sama = gabungDesainChat(
		cur,
		{
			mode: "template",
			template_id: "t-4r07",
			brief: { teks_frame: "febi & rifki" },
		},
		"5 Des",
	);
	assert.equal(sama.berubah, false);
	const up = gabungDesainChat(
		{ mode: "upload", template_id: null, brief: {} },
		{ mode: "custom", template_id: "t-2r07", brief: {} },
		"5 Des",
	);
	assert.equal(up.mode, "upload");
	assert.equal(up.template_id, null);
});
