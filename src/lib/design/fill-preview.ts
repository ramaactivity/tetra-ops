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

/**
 * Kotak wajah per foto (deteksi Vision macOS, 7 Des 2026): [x0, y0, x1, y1,
 * tinggi wajah rata-rata], 0..1 dari kiri-atas. Wajah kecil di belakang dibuang.
 * Foto baru di templates/_contoh wajib ikut didaftarkan di sini.
 */
type Fokus = [number, number, number, number, number];
export const FOKUS: Record<string, Fokus> = {
	"4x8DDM4wrc_1": [0.016, 0.347, 0.974, 0.576, 0.131],
	"4x8DDM4wrc_2": [0.016, 0.286, 0.967, 0.569, 0.127],
	"4x8DDM4wrc_3": [0.023, 0.313, 0.925, 0.551, 0.127],
	"7HWJwEHLR5_1": [0.116, 0.247, 0.802, 0.598, 0.138],
	"7HWJwEHLR5_2": [0.092, 0.265, 0.895, 0.598, 0.147],
	"7HWJwEHLR5_3": [0.109, 0.253, 0.909, 0.617, 0.146],
	"9zyS8MtYmp_1": [0.44, 0.268, 0.628, 0.435, 0.119],
	CHrgPA8PeR_1: [0.244, 0.404, 0.775, 0.572, 0.109],
	EuPkznZ3z2_1: [0.365, 0.349, 0.556, 0.539, 0.091],
	EuPkznZ3z2_2: [0.33, 0.437, 0.555, 0.556, 0.097],
	EuPkznZ3z2_3: [0.445, 0.422, 0.615, 0.526, 0.091],
	EuPkznZ3z2_4: [0.364, 0.285, 0.615, 0.558, 0.096],
	EvSQXrm2Hp_1: [0.099, 0.256, 0.949, 0.761, 0.163],
	FaX263DfDm_1: [0.379, 0.256, 0.615, 0.427, 0.129],
	HQ9f4jLvH6_1: [0.176, 0.219, 0.772, 0.388, 0.124],
	HQ9f4jLvH6_2: [0.207, 0.215, 0.797, 0.397, 0.128],
	HQ9f4jLvH6_3: [0.196, 0.246, 0.813, 0.447, 0.137],
	HQ9f4jLvH6_4: [0.185, 0.309, 0.757, 0.644, 0.149],
	HeZaXv2RL8_1: [0.221, 0.278, 0.722, 0.435, 0.137],
	HeZaXv2RL8_2: [0.166, 0.274, 0.69, 0.426, 0.13],
	HeZaXv2RL8_3: [0.201, 0.276, 0.691, 0.436, 0.134],
	JznXgKNBQE_1: [0.379, 0.235, 0.632, 0.435, 0.117],
	JznXgKNBQE_2: [0.383, 0.293, 0.525, 0.414, 0.111],
	JznXgKNBQE_3: [0.387, 0.284, 0.523, 0.418, 0.109],
	JznXgKNBQE_4: [0.37, 0.276, 0.508, 0.435, 0.104],
	MRJjYRRw7x_1: [0.128, 0.223, 0.954, 0.634, 0.169],
	MRJjYRRw7x_2: [0.056, 0.194, 0.982, 0.59, 0.16],
	P6dVPfNsP4_1: [0.138, 0.193, 0.957, 0.694, 0.151],
	P6dVPfNsP4_2: [0.101, 0.199, 0.961, 0.685, 0.149],
	PTCg5X4JKF_1: [0.418, 0.328, 0.666, 0.525, 0.128],
	PTCg5X4JKF_2: [0.412, 0.327, 0.624, 0.523, 0.118],
	RFZ34NCMdf_1: [0.145, 0.225, 0.886, 0.484, 0.12],
	RFZ34NCMdf_2: [0.127, 0.202, 0.91, 0.502, 0.129],
	RFZ34NCMdf_3: [0.152, 0.22, 0.923, 0.49, 0.127],
	UmpFZVdYeJ_1: [0.267, 0.25, 0.69, 0.467, 0.116],
	UmpFZVdYeJ_2: [0.228, 0.258, 0.664, 0.473, 0.118],
	UmpFZVdYeJ_3: [0.288, 0.254, 0.668, 0.463, 0.115],
	VhCeMczMNc_1: [0.402, 0.21, 0.601, 0.447, 0.116],
	XFsFyzPqTg_1: [0.214, 0.411, 0.798, 0.669, 0.159],
	XFsFyzPqTg_2: [0.232, 0.396, 0.821, 0.669, 0.163],
	YJW64yq9K7_1: [0.321, 0.32, 0.797, 0.775, 0.145],
	YJW64yq9K7_2: [0.321, 0.314, 0.723, 0.714, 0.135],
	aGL7xfkr5N_1: [0.47, 0.345, 0.545, 0.458, 0.113],
	dSyQ3xsfjf_1: [0.391, 0.278, 0.659, 0.714, 0.114],
	dSyQ3xsfjf_2: [0.382, 0.293, 0.632, 0.713, 0.115],
	dSyQ3xsfjf_3: [0.405, 0.307, 0.631, 0.713, 0.114],
	dnkmnu56YU_1: [0.425, 0.319, 0.605, 0.508, 0.109],
	fXrwGtGz9K_1: [0.382, 0.3, 0.654, 0.577, 0.113],
	fXrwGtGz9K_2: [0.391, 0.305, 0.634, 0.582, 0.111],
	fXrwGtGz9K_3: [0.432, 0.301, 0.639, 0.606, 0.113],
	gJMsX3CEct_1: [0.321, 0.383, 0.717, 0.577, 0.146],
	gJMsX3CEct_2: [0.353, 0.375, 0.802, 0.587, 0.149],
	gJMsX3CEct_3: [0.269, 0.433, 0.868, 0.742, 0.169],
	jHB69qVd47_1: [0.298, 0.262, 0.638, 0.628, 0.104],
	jHB69qVd47_2: [0.326, 0.269, 0.612, 0.651, 0.099],
	jHB69qVd47_3: [0.341, 0.267, 0.634, 0.636, 0.098],
	jHB69qVd47_4: [0.341, 0.272, 0.628, 0.641, 0.1],
	n8UT2g9ULc_1: [0.037, 0.316, 0.999, 0.789, 0.155],
	nAw3EEP4AG_1: [0.047, 0.282, 0.928, 0.836, 0.161],
	npdtZML9Dy_1: [0.34, 0.283, 0.708, 0.576, 0.174],
	npdtZML9Dy_2: [0.35, 0.286, 0.695, 0.587, 0.176],
	qu9yHxYqqn_1: [0.354, 0.435, 0.641, 0.618, 0.14],
	rPTQWccMwK_1: [0.35, 0.326, 0.672, 0.483, 0.128],
	rPTQWccMwK_2: [0.346, 0.395, 0.668, 0.606, 0.146],
	wgntYNE2Kf_1: [0.412, 0.322, 0.594, 0.503, 0.097],
	wgntYNE2Kf_2: [0.408, 0.324, 0.588, 0.494, 0.093],
	wgntYNE2Kf_3: [0.403, 0.339, 0.6, 0.484, 0.081],
	wgntYNE2Kf_4: [0.438, 0.335, 0.546, 0.517, 0.096],
	yr2Fw4qUKM_1: [0.403, 0.333, 0.588, 0.522, 0.125],
	z4fpJLnrMb_1: [0.403, 0.355, 0.567, 0.519, 0.103],
};
const RASIO_FOTO = 1.5; // semua foto contoh 3:2 mendatar

/** Rombongan muat di slot beraspek a (lebar/tinggi): wajah + bahu ≤ bagian foto yang tampak. */
const muat = (k: string, a: number) => {
	const f = FOKUS[k];
	return !f || f[2] - f[0] + f[4] * 1.2 <= Math.min(1, a / RASIO_FOTO);
};

/**
 * Foto untuk slot-slot sebuah frame (aspek per slot). Multi-slot = satu sesi
 * beruntun supaya terlihat seperti hasil cetak asli. Diutamakan foto yang
 * rombongannya muat di bentuk slot (slot tegak → pasangan, bukan rombongan lebar).
 */
export function pilihFoto(tema: Tema, aspek: number[], seed: string): string[] {
	const pool = POOL[tema];
	const h = hash(seed);
	const n = Math.max(1, aspek.length);
	if (n === 1) {
		const semua = pool.flatMap((id) =>
			Array.from({ length: SESI[id] }, (_, i) => `${id}_${i + 1}`),
		);
		const pas = semua.filter((k) => muat(k, aspek[0] ?? 1));
		const pakai = pas.length ? pas : semua;
		return [pakai[h % pakai.length]];
	}
	const ambil = (id: string) =>
		Array.from({ length: n }, (_, i) => `${id}_${(i % SESI[id]) + 1}`);
	const cukup = pool.filter((id) => SESI[id] >= n);
	const kandidat = cukup.length ? cukup : pool;
	const pas = kandidat.filter((id) =>
		ambil(id).every((k, i) => muat(k, aspek[i])),
	);
	const pakai = pas.length ? pas : kandidat;
	return ambil(pakai[h % pakai.length]);
}

/**
 * Jendela potong foto pw×ph untuk slot w×h: wajah di tengah mendatar, garis
 * wajah ±40% dari atas, diperbesar sampai 1,3× kalau rombongannya kecil.
 */
export function potong(
	pw: number,
	ph: number,
	w: number,
	h: number,
	f?: Fokus,
): { k: number; x: number; y: number } {
	const k0 = Math.max(w / pw, h / ph);
	let k = k0 * 1.08;
	if (f) {
		const lebar = (f[2] - f[0] + f[4] * 1.2) * pw;
		const tinggi = (f[3] - f[1] + f[4] * 2.5) * ph;
		k = Math.min(k0 * 1.3, Math.max(k0, (w * 0.7) / lebar));
		k = Math.max(k0, Math.min(k, h / tinggi));
	}
	const cw = w / k;
	const ch = h / k;
	const cx = f ? ((f[0] + f[2]) / 2) * pw : pw / 2;
	const cy = f ? ((f[1] + f[3]) / 2) * ph : ph * 0.42;
	const jepit = (v: number, max: number) => Math.min(Math.max(0, v), max);
	return {
		k,
		x: jepit(cx - cw / 2, pw - cw),
		y: jepit(cy - ch * 0.4, ph - ch),
	};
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
	fotoUntuk: (
		aspek: number[],
	) => Promise<{ bytes: Uint8Array; fokus?: Fokus }[]>,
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
	const sx = W / dw;
	const sy = H / dh;
	const fotos = await fotoUntuk(slots.map((s) => (s.w * sx) / (s.h * sy)));
	const layers = await Promise.all(
		slots.map(async (s, i) => {
			// Lebihkan 1 piksel deteksi supaya tepi antialias tidak menyisakan garis putih.
			const left = Math.max(0, Math.floor((s.x - 1) * sx));
			const top = Math.max(0, Math.floor((s.y - 1) * sy));
			const w = Math.min(W - left, Math.ceil((s.w + 2) * sx));
			const h = Math.min(H - top, Math.ceil((s.h + 2) * sy));
			const foto = fotos[i % fotos.length];
			const img = sharp(foto.bytes);
			const m = await img.metadata();
			const pw = m.width ?? w;
			const ph = m.height ?? h;
			const { k, x, y } = potong(pw, ph, w, h, foto.fokus);
			const rw = Math.max(w, Math.ceil(pw * k));
			const rh = Math.max(h, Math.ceil(ph * k));
			const input = await img
				.resize(rw, rh)
				.extract({
					left: Math.min(rw - w, Math.round(x * k)),
					top: Math.min(rh - h, Math.round(y * k)),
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
		.select(
			"id, kode, name, category, preview_path, preview_filled_path, design_template_categories(design_categories(name))",
		)
		.eq("id", id)
		.maybeSingle();
	if (!t?.preview_path)
		return { ok: false, error: "Template tanpa file frame." };
	const frame = await r2Get(t.preview_path as string);
	if (!frame) return { ok: false, error: "File frame tidak terbaca." };
	// Kategori Ops (design_categories) + kategori Booth, digabung untuk tebakan tema foto.
	const kategori = [
		t.category as string | null,
		...(
			(t.design_template_categories as unknown as
				| { design_categories: { name: string } | null }[]
				| null) ?? []
		).map((c) => c.design_categories?.name),
	]
		.filter(Boolean)
		.join(" ");
	const tema = temaFoto(t.name as string, kategori, t.kode as string | null);
	let out: Buffer | null;
	try {
		out = await susunContoh(frame.bytes, async (aspek) => {
			const keys = pilihFoto(tema, aspek, seed ?? (t.id as string));
			const got = await Promise.all(
				keys.map((k) => r2Get(`templates/_contoh/${k}.jpg`)),
			);
			if (got.some((g) => !g)) throw new Error("Foto contoh tidak terbaca.");
			return got.map((g, i) => ({
				bytes: (g as { bytes: Uint8Array }).bytes,
				fokus: FOKUS[keys[i]],
			}));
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
