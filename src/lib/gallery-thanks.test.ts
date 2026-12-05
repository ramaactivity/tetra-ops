import assert from "node:assert/strict";
import { test } from "node:test";
import {
	composeKlien,
	composePic,
	composeWo,
	galleryWindow,
	penerima,
	ULASAN_GOOGLE,
} from "./gallery-thanks";

test("pembuka per jenis acara: selamat hanya yang pas, sapaan ulasan ikut sapaan pembuka", () => {
	const t = (category: string, panggilan: string | null = "Rina") =>
		composeKlien({
			panggilan,
			category,
			nama: null,
			galleryUrl: "u",
			expiresAt: null,
		});
	assert.match(
		t("Lamaran"),
		/hari lamaran kalian\. Selamat ya untuk lamarannya!/,
	);
	assert.match(t("Ulang Tahun"), /acara ulang tahunnya hari ini\.\n/);
	assert.doesNotMatch(t("Ulang Tahun"), /[Ss]elamat|\bkalian\b/);
	assert.match(t("Wisuda"), /Selamat untuk para wisudawan!/);
	assert.match(t("Wisuda"), /share ke teman & keluarga\./);
	assert.match(t("Lainnya"), /di acaranya hari ini\.\n/);
	assert.match(t("wedding", "Bu Rina"), /^Oh iya Bu, /m);
	for (const c of [
		"wedding",
		"Lamaran",
		"Ulang Tahun",
		"corporate",
		"Wisuda",
		"Lainnya",
	])
		assert.equal(
			(t(c).match(/\p{Extended_Pictographic}/gu) || []).length,
			1,
			c,
		);
});

const wib = (iso: string) => Date.parse(`${iso}+07:00`);
const at = (ms: number) =>
	new Date(ms + 7 * 3600_000).toISOString().slice(11, 16);

test("jam kirim: max(17.00, selesai+60'); malam tetap malam itu", () => {
	assert.equal(
		at(galleryWindow("2026-10-10", wib("2026-10-10T13:00:00")).sendAt),
		"17:00",
	);
	assert.equal(
		at(galleryWindow("2026-10-10", wib("2026-10-10T19:00:00")).sendAt),
		"20:00",
	);
	const malam = galleryWindow("2026-10-10", wib("2026-10-10T22:00:00"));
	assert.equal(at(malam.sendAt), "23:00");
	assert.equal(at(malam.deadline), "02:00"); // selesai + 4 jam
	// acara pagi: batas coba ulang minimal 2 jam setelah jam kirim
	assert.equal(
		at(galleryWindow("2026-10-10", wib("2026-10-10T11:00:00")).deadline),
		"19:00",
	);
});

test("teks klien vs WO; kedaluwarsa opsional", () => {
	const k = composeKlien({
		panggilan: "Rafi & Dinda",
		category: "wedding",
		nama: null,
		galleryUrl: "https://g/1",
		expiresAt: "2027-01-10T00:00:00+07:00",
	});
	assert.match(k, /^Halo Kak Rafi & Dinda 👋/);
	// Teks contoh wedding dari Rama 5 Des: ucapan selamat boleh, doa/penutup kaku tetap tidak (#47, 11 Nov).
	assert.match(k, /di hari bahagia kalian\. Selamat menempuh hidup baru!\n/);
	assert.doesNotMatch(k, /semoga|sukses selalu|bahagia selalu/i);
	// Ajakan ulasan Google ada di akhir, link di baris sendiri.
	assert.ok(k.endsWith(`Linknya di sini:\n${ULASAN_GOOGLE}`));
	assert.match(k, /^Oh iya Kak, /m);
	assert.match(k, /akun Google Drive kalian\./);
	assert.match(k, /di sini:\nhttps:\/\/g\/1\n/);
	assert.equal((k.match(/\p{Extended_Pictographic}/gu) || []).length, 1);
	assert.match(k, /https:\/\/g\/1/);
	// Hari terakhir galeri bisa dibuka (Booth tutup 10 Jan 00.00 WIB), sama dengan pengingat H-7/H-3/H-0 (Rama 4 Des).
	assert.match(k, /aktif sampai 9 Januari 2027/);
	// Booth #375: klien diberi tahu tombol Simpan ke Google Drive.
	assert.match(k, /tombol Simpan ke Google Drive di halaman galeri/);
	const tanpa = composeKlien({
		panggilan: null,
		category: "corporate",
		nama: "PT Maju",
		galleryUrl: "https://g/1",
		expiresAt: null,
	});
	assert.match(tanpa, /^Halo Kak 👋/);
	assert.match(tanpa, /mempercayakan photobooth acaranya hari ini ke Tetra\./);
	assert.doesNotMatch(tanpa, /[Ss]elamat|\bkalian\b/);
	assert.match(tanpa, /Jangan lupa disimpan ya\.\n/);
	assert.match(tanpa, /Google Drive-nya\./);
	assert.match(tanpa, /Simpan ke Google Drive/);
	assert.doesNotMatch(tanpa, /semoga|sukses/i);
	const w = composeWo({
		nama: "Puput",
		judul: "Rafi & Dinda",
		galleryUrl: "https://g/1",
	});
	assert.match(
		w,
		/^Halo Kak Puput 👋 terima kasih sudah kerja bareng Tetra di acara Rafi & Dinda/,
	);
	assert.match(w, /boleh diteruskan ke klien/);
	assert.ok(w.endsWith(`di Google ya:\n${ULASAN_GOOGLE}`));
	assert.notEqual(w, k);
});

test("penerima: dedupe nomor, nomor WO selalu dapat teks WO, nomor kantor dibuang", () => {
	const l = penerima([
		{ phone: "085791995465", nama: "Teh Puput", jenis: "wo" },
		{ phone: "08123456789", nama: "Rafi & Dinda", jenis: "klien" },
		{ phone: "+62 812-3456-789", nama: "Rafi", jenis: "klien" },
		{ phone: "6285791995465", nama: "Puput (PIC)", jenis: "klien" },
		{ phone: "0251-123456", nama: "Kantor", jenis: "klien" },
		{ phone: null, nama: "x", jenis: "klien" },
	]);
	assert.deepEqual(
		l.map((p) => [p.phone, p.jenis, p.nama]),
		[
			["6285791995465", "wo", "Teh Puput"],
			["628123456789", "klien", "Rafi & Dinda"],
		],
	);
});

test("sapaan tidak dobel", async () => {
	const { sapa } = await import("./gallery-thanks");
	assert.equal(sapa("Teh Puput"), "Teh Puput");
	assert.equal(sapa("Bu Rina"), "Bu Rina");
	assert.equal(sapa("Firda"), "Kak Firda");
	assert.equal(sapa(null), "Kak");
	assert.match(
		composeWo({ nama: "Teh Puput", judul: "X", galleryUrl: "u" }),
		/^Halo Teh Puput 👋/,
	);
});

test("pengingat galeri mau habis: H-7 & H-3 jam 10–20, hari terakhir mulai 16.00; teks & penerima", async () => {
	const { expiryKind, composeExpiry, lastActiveDay } = await import(
		"./gallery-thanks"
	);
	// Booth: aktif sampai 2027-01-07T17:00Z = 8 Jan 00.00 WIB → hari terakhir 7 Jan.
	const exp = "2027-01-07T17:00:00+00:00";
	assert.equal(lastActiveDay(exp), "2027-01-07");
	assert.equal(expiryKind(exp, wib("2026-12-31T10:00:00")), "galeri_h7");
	assert.equal(
		expiryKind(exp, wib("2026-12-31T09:59:00")),
		null,
		"sebelum 10.00",
	);
	assert.equal(
		expiryKind(exp, wib("2026-12-31T20:00:00")),
		null,
		"lewat 20.00",
	);
	assert.equal(expiryKind(exp, wib("2027-01-04T10:30:00")), "galeri_h3");
	assert.equal(
		expiryKind(exp, wib("2027-01-07T15:59:00")),
		null,
		"hari terakhir sebelum 16.00",
	);
	assert.equal(expiryKind(exp, wib("2027-01-07T16:00:00")), "galeri_h0");
	for (const d of [
		"2026-12-30",
		"2027-01-01",
		"2027-01-05",
		"2027-01-06",
		"2027-01-08",
	])
		assert.equal(
			expiryKind(exp, wib(`${d}T16:30:00`)),
			null,
			`bukan hari kirim: ${d}`,
		);
	const teks = (kind: "galeri_h7" | "galeri_h3" | "galeri_h0", wo = false) =>
		composeExpiry({
			wo,
			kind,
			panggilan: "Rafi & Dinda",
			judul: "Rafi & Dinda",
			url: "https://booth/g/x",
			expiresAt: exp,
		});
	const h7 = teks("galeri_h7");
	assert.match(
		h7,
		/^Halo Kak Rafi & Dinda, makasih ya sudah pakai Tetra di Rafi & Dinda\. .*aktif sampai 7 Jan, setelah itu dihapus\./,
	);
	assert.match(h7, /Download Semua/);
	assert.match(h7, /kabari Tetra lagi ya\.$/);
	assert.match(teks("galeri_h3"), /tinggal sampai 7 Jan ya/);
	assert.match(
		teks("galeri_h0"),
		/terakhir hari ini, nanti malam jam 00\.00 dihapus/,
	);
	for (const k of ["galeri_h7", "galeri_h3", "galeri_h0"] as const)
		for (const wo of [false, true]) {
			const t = teks(k, wo);
			assert.ok(t.includes("https://booth/g/x"), `${k} tanpa link`);
			if (!wo || k === "galeri_h7")
				assert.match(
					t,
					/Simpan ke Google Drive|disimpan ke Google Drive/,
					`${k} tanpa info Google Drive`,
				);
			assert.doesNotMatch(t, /semoga|selamat|sukses selalu|selalu terbuka/i);
			assert.ok(
				(t.match(/\p{Extended_Pictographic}/gu) ?? []).length <= 1,
				`${k} lebih dari 1 emoji`,
			);
		}
	assert.match(
		teks("galeri_h7", true),
		/kliennya belum sempat download, boleh tolong diingetin/,
	);
	// Penerima pengingat: hanya jenis klien — nomor WO (walau juga PIC/klien) tidak ikut.
	const list = penerima([
		{ phone: "085791995465", nama: "Teh Puput", jenis: "wo" },
		{ phone: "6285791995465", nama: "Puput", jenis: "klien" },
		{ phone: "08123456789", nama: "Rafi", jenis: "klien" },
	]).filter((p) => p.jenis === "klien");
	assert.deepEqual(
		list.map((p) => p.phone),
		["628123456789"],
	);
});

test("PIC hari H (venue/EO) dapat teks PIC, bukan ucapan pengantin; nomor sama dengan klien tetap klien", () => {
	const l = penerima([
		{
			phone: "085173172514",
			nama: "Yusro Iqbal Fathoni & Indri Rahma",
			jenis: "klien",
		},
		{ phone: "081992543208", nama: "Ibu April", jenis: "pic" },
		{ phone: "6285173172514", nama: "Indri", jenis: "pic" },
	]);
	assert.deepEqual(
		l.map((p) => [p.phone, p.jenis]),
		[
			["6285173172514", "klien"],
			["6281992543208", "pic"],
		],
	);
	const w = composePic({
		nama: "Ibu April",
		judul: "Ngunduh Mantu",
		category: "wedding",
		galleryUrl: "https://x/g/a",
	});
	assert.match(
		w,
		/^Halo Ibu April 👋 terima kasih sudah bantu koordinasi di acara Ngunduh Mantu hari ini\./,
	);
	assert.match(w, /diteruskan ke kedua mempelai ya: https:\/\/x\/g\/a$/);
	assert.doesNotMatch(w, /hari bahagia|kalian/);
	const c = composePic({
		nama: "Pak Dimas",
		judul: "Gathering PT BIPO",
		category: "corporate",
		galleryUrl: "https://x/g/b",
	});
	assert.match(c, /dibagikan ke peserta & tim ya/);
	assert.doesNotMatch(c, /mempelai|keluarga/);
	// Teks klien event kantor tidak menyuruh "bagikan ke keluarga".
	const k = composeKlien({
		panggilan: "Bu Ani",
		category: "corporate",
		nama: "PT BIPO",
		galleryUrl: "https://x",
		expiresAt: null,
	});
	assert.match(k, /share ke peserta & tim\./);
	assert.doesNotMatch(k, /hari bahagia|keluarga/);
});
