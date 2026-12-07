import "server-only";
import sharp from "sharp";
import { r2Delete, r2Get, r2Put } from "@/lib/storage/r2";
import { createAdminClient } from "@/lib/supabase/admin";

/**
 * Contoh desain berisi foto acara asli (preview_filled_path). Slot foto =
 * area transparan di PNG frame; diisi foto booth klien (semua klien setuju
 * fotonya dipakai, 5 Des 2026) sesuai tema, lalu frame ditumpuk di atasnya.
 *
 * Foto ada di R2 `templates/_contoh/<sesi>_<n>.jpg` (n = 1..jumlah). Satu sesi
 * = satu rombongan yang difoto beruntun, jadi frame multi-slot terlihat
 * seperti hasil cetak beneran. Tambah foto = unggah ke R2 + daftarkan di sini.
 */
const SESI: Record<string, number> = {
	JznXgKNBQE: 4,
	wgntYNE2Kf: 4,
	EuPkznZ3z2: 4,
	npdtZML9Dy: 2,
	dSyQ3xsfjf: 3,
	HQ9f4jLvH6: 4,
	fXrwGtGz9K: 3,
	jHB69qVd47: 4,
	PTCg5X4JKF: 2,
	dnkmnu56YU: 1,
	aGL7xfkr5N: 1,
	yr2Fw4qUKM: 1,
	z4fpJLnrMb: 1,
	"9zyS8MtYmp": 1,
	FaX263DfDm: 1,
	VhCeMczMNc: 1,
	qu9yHxYqqn: 1,
	"4x8DDM4wrc": 3,
	HeZaXv2RL8: 3,
	UmpFZVdYeJ: 3,
	EvSQXrm2Hp: 1,
	gJMsX3CEct: 3,
	rPTQWccMwK: 2,
	"7HWJwEHLR5": 3,
	YJW64yq9K7: 2,
	P6dVPfNsP4: 2,
	MRJjYRRw7x: 2,
	RFZ34NCMdf: 3,
	n8UT2g9ULc: 1,
	nAw3EEP4AG: 1,
	CHrgPA8PeR: 1,
	XFsFyzPqTg: 2,
};

type Tema = "W" | "B" | "X" | "G" | "C" | "U";
const POOL: Record<Tema, string[]> = {
	// Pengantin dulu: frame satu slot paling sering dipakai pernikahan.
	W: [
		"JznXgKNBQE",
		"wgntYNE2Kf",
		"EuPkznZ3z2",
		"npdtZML9Dy",
		"dSyQ3xsfjf",
		"HQ9f4jLvH6",
		"fXrwGtGz9K",
		"jHB69qVd47",
		"PTCg5X4JKF",
		"dnkmnu56YU",
		"aGL7xfkr5N",
		"yr2Fw4qUKM",
		"z4fpJLnrMb",
		"9zyS8MtYmp",
		"FaX263DfDm",
		"VhCeMczMNc",
		"qu9yHxYqqn",
	],
	B: [
		"4x8DDM4wrc",
		"HeZaXv2RL8",
		"UmpFZVdYeJ",
		"EvSQXrm2Hp",
		"gJMsX3CEct",
		"rPTQWccMwK",
	],
	X: ["7HWJwEHLR5", "4x8DDM4wrc", "HeZaXv2RL8", "UmpFZVdYeJ"],
	G: ["rPTQWccMwK", "YJW64yq9K7", "gJMsX3CEct", "P6dVPfNsP4", "MRJjYRRw7x"],
	C: [
		"RFZ34NCMdf",
		"gJMsX3CEct",
		"MRJjYRRw7x",
		"P6dVPfNsP4",
		"n8UT2g9ULc",
		"nAw3EEP4AG",
		"CHrgPA8PeR",
	],
	U: [
		"wgntYNE2Kf",
		"gJMsX3CEct",
		"rPTQWccMwK",
		"XFsFyzPqTg",
		"PTCg5X4JKF",
		"fXrwGtGz9K",
		"EuPkznZ3z2",
		"RFZ34NCMdf",
	],
};

const r = (p: string, a: number, b: number, skip: number[] = []) =>
	Array.from({ length: b - a + 1 }, (_, i) => a + i)
		.filter((n) => !skip.includes(n))
		.map((n) => `${p}-${String(n).padStart(2, "0")}`);
/** Katalog 174 kode belum bertema di data: tema dibaca dari desainnya (dicek mata, 7 Des 2026). */
const KODE_TEMA: Record<string, Tema> = Object.fromEntries([
	...[
		"2R-15",
		"2R-16",
		"2R-17",
		"2R-18",
		"2R-19",
		"2R-33",
		"2R-39",
		"2R-42",
		"2R-63",
		"4R-14",
		"4R-29",
	].map((k) => [k, "B"]),
	...r("2R", 76, 85, [81]).map((k) => [k, "X"]),
	...r("4R", 1, 10).map((k) => [k, "G"]),
	...["2R-23", "2R-32", "4R-26", "4R-27"].map((k) => [k, "C"]),
	...["2R-08", ...r("2R", 65, 74, [71])].map((k) => [k, "U"]),
]);

/** Tema dari kode katalog, lalu kategori + kata di nama. Tanpa petunjuk → pernikahan (mayoritas acara). */
export function temaFoto(
	name: string,
	category: string | null,
	kode?: string | null,
): Tema {
	if (kode && KODE_TEMA[kode]) return KODE_TEMA[kode];
	const s = `${category ?? ""} ${name}`.toLowerCase();
	if (/natal|christmas|xmas/.test(s)) return "X";
	if (/grad|wisuda/.test(s)) return "G";
	if (/birthday|ultah|ulang tahun|sweet|bday/.test(s)) return "B";
	if (/corporate|gathering|kantor|company|office/.test(s)) return "C";
	if (/wedding|nikah|engagement|lamaran|tunangan|walimah|akad/.test(s))
		return "W";
	if (/aqiqah|umum|family|keluarga/.test(s)) return "U";
	return "W";
}

const hash = (s: string) => {
	let h = 0;
	for (const c of s) h = (h * 31 + c.charCodeAt(0)) >>> 0;
	return h;
};

/** N foto untuk N slot: satu sesi yang cukup panjang, dipilih berdasarkan seed. */
export function pilihFoto(tema: Tema, n: number, seed: string): string[] {
	const pool = POOL[tema];
	const h = hash(seed);
	if (n <= 1) {
		const shots = pool.flatMap((id) =>
			Array.from({ length: SESI[id] }, (_, i) => `${id}_${i + 1}`),
		);
		return [shots[h % shots.length]];
	}
	const cukup = pool.filter((id) => SESI[id] >= n);
	const pakai = cukup.length ? cukup : pool;
	const id = pakai[h % pakai.length];
	return Array.from({ length: n }, (_, i) => `${id}_${(i % SESI[id]) + 1}`);
}

type Rect = { x: number; y: number; w: number; h: number };

/** Area transparan (alpha < 128) yang cukup besar = slot foto. Urut atas→bawah, kiri→kanan. */
export function cariSlot(
	alpha: Uint8Array,
	w: number,
	h: number,
	minFrac = 0.012,
): Rect[] {
	const seen = new Uint8Array(w * h);
	const stack = new Int32Array(w * h);
	const out: Rect[] = [];
	for (let start = 0; start < w * h; start++) {
		if (seen[start] || alpha[start] >= 128) continue;
		let top = 0;
		let area = 0;
		let x0 = w,
			y0 = h,
			x1 = 0,
			y1 = 0;
		stack[top++] = start;
		seen[start] = 1;
		while (top) {
			const p = stack[--top];
			const x = p % w;
			const y = (p - x) / w;
			area++;
			if (x < x0) x0 = x;
			if (x > x1) x1 = x;
			if (y < y0) y0 = y;
			if (y > y1) y1 = y;
			for (const q of [p - 1, p + 1, p - w, p + w]) {
				if (q < 0 || q >= w * h || seen[q] || alpha[q] >= 128) continue;
				if ((q === p - 1 && x === 0) || (q === p + 1 && x === w - 1)) continue;
				seen[q] = 1;
				stack[top++] = q;
			}
		}
		if (area >= minFrac * w * h)
			out.push({ x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 });
	}
	return out.sort((a, b) =>
		Math.abs(a.y - b.y) > Math.min(a.h, b.h) / 2 ? a.y - b.y : a.x - b.x,
	);
}

const LONG = 1600;
const DET = 4; // deteksi slot di 1/4 resolusi: cukup akurat, ~16× lebih ringan

/** Frame (PNG transparan) + foto → webp berisi foto. null = tidak ada slot transparan. */
export async function susunContoh(
	frame: Uint8Array,
	fotoUntuk: (n: number) => Promise<Uint8Array[]>,
): Promise<Buffer | null> {
	const base = await sharp(frame)
		.resize(LONG, LONG, { fit: "inside", withoutEnlargement: true })
		.ensureAlpha()
		.png()
		.toBuffer({ resolveWithObject: true });
	const { width: W, height: H } = base.info;
	const dw = Math.max(1, Math.round(W / DET));
	const dh = Math.max(1, Math.round(H / DET));
	const alpha = await sharp(base.data)
		.resize(dw, dh, { fit: "fill" })
		.extractChannel(3)
		.raw()
		.toBuffer();
	const slots = cariSlot(new Uint8Array(alpha), dw, dh);
	if (!slots.length) return null;
	const fotos = await fotoUntuk(slots.length);
	const sx = W / dw;
	const sy = H / dh;
	const layers = await Promise.all(
		slots.map(async (s, i) => {
			// Lebihkan 1 piksel deteksi supaya tepi antialias tidak menyisakan garis putih.
			const left = Math.max(0, Math.floor((s.x - 1) * sx));
			const top = Math.max(0, Math.floor((s.y - 1) * sy));
			const w = Math.min(W - left, Math.ceil((s.w + 2) * sx));
			const h = Math.min(H - top, Math.ceil((s.h + 2) * sy));
			const img = sharp(fotos[i % fotos.length]);
			const m = await img.metadata();
			const pw = m.width ?? w;
			const ph = m.height ?? h;
			const k = Math.max(w / pw, h / ph) * 1.08; // sedikit zoom: buang pinggir backdrop
			const rw = Math.ceil(pw * k);
			const rh = Math.ceil(ph * k);
			const input = await img
				.resize(rw, rh)
				.extract({
					left: Math.floor((rw - w) / 2),
					top: Math.min(rh - h, Math.floor((rh - h) * 0.42)), // wajah di sepertiga atas
					width: w,
					height: h,
				})
				.toBuffer();
			return { input, left, top };
		}),
	);
	return sharp({
		create: { width: W, height: H, channels: 3, background: "#ffffff" },
	})
		.composite([...layers, { input: base.data, left: 0, top: 0 }])
		.webp({ quality: 80 })
		.toBuffer();
}

/**
 * Buat ulang contoh berisi foto untuk satu template. `seed` beda = foto beda
 * (tombol "Ganti foto contoh"). Gagal = template tetap tampil kosong (dilog).
 */
export async function isiFotoContoh(
	id: string,
	seed?: string,
): Promise<{ ok: true; filled: boolean } | { ok: false; error: string }> {
	const admin = createAdminClient();
	const { data: t } = await admin
		.from("design_templates")
		.select("id, kode, name, category, preview_path, preview_filled_path")
		.eq("id", id)
		.maybeSingle();
	if (!t?.preview_path)
		return { ok: false, error: "Template tanpa file frame." };
	const frame = await r2Get(t.preview_path as string);
	if (!frame) return { ok: false, error: "File frame tidak terbaca." };
	const tema = temaFoto(
		t.name as string,
		t.category as string | null,
		t.kode as string | null,
	);
	let out: Buffer | null;
	try {
		out = await susunContoh(frame.bytes, async (n) => {
			const keys = pilihFoto(tema, n, seed ?? (t.id as string));
			const got = await Promise.all(
				keys.map((k) => r2Get(`templates/_contoh/${k}.jpg`)),
			);
			if (got.some((g) => !g)) throw new Error("Foto contoh tidak terbaca.");
			return got.map((g) => (g as { bytes: Uint8Array }).bytes);
		});
	} catch (e) {
		console.error("[isiFotoContoh]", id, e);
		return {
			ok: false,
			error: e instanceof Error ? e.message : "Gagal menyusun foto.",
		};
	}
	// Tanpa slot transparan (mis. kotak foto berwarna): contoh lama, kalau ada, dibiarkan.
	if (!out) return { ok: true, filled: false };
	const old = t.preview_filled_path as string | null;
	const path = `templates/${crypto.randomUUID()}_isi.webp`;
	await r2Put(path, new Uint8Array(out), "image/webp");
	const { error } = await admin
		.from("design_templates")
		.update({ preview_filled_path: path })
		.eq("id", id);
	if (error) {
		await r2Delete([path]);
		return { ok: false, error: error.message };
	}
	if (old) await r2Delete([old]);
	return { ok: true, filled: true };
}
