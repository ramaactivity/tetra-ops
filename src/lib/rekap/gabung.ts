/**
 * Rekap gabungan (DR-103): crew yang pegang 2+ acara sehari mengisi biaya
 * perjalanan & uang jalan SEKALI; di sini isian harian itu dibagi ke tiap
 * acara. Data tetap satu crew_rekap per acara, jadi settle/stok/buku membaca
 * kolom yang sama seperti rekap biasa.
 *
 * Aturan bagi (Rama 12 Des 2026: "bagi rata"):
 * - Biaya dibagi rata urut jam mulai, sisa pembulatan ke acara pertama
 *   (`bagiRata`, sama dengan sewa mobil bareng DR-069). Biaya yang crew tandai
 *   "untuk satu acara" masuk utuh ke acara itu.
 * - Uang jalan mengikuti biayanya: tiap acara kebagian uang jalan sebesar biaya
 *   yang dibayar dari uang jalan di acara itu, sisanya utuh ke acara pertama —
 *   supaya tidak ada acara yang "kurang" sementara acara lain "sisa", dan sisa
 *   hari itu cukup diputuskan sekali (potong fee / bonus) di satu acara
 *   (Rama 15 Des 2026: "uang jalannya belum menyatu").
 * - Uang jalan yang sudah dicatat owner manual di satu acara tetap di acara
 *   itu (laporan crew dicocokkan per acara; kalau dipindah, bukunya dobel).
 */
import { bagiRata } from "@/lib/events/transport-share";

export const KUNCI_BIAYA = [
	"transport",
	"bensin",
	"toll",
	"parking",
	"konsumsi",
] as const;
export type KunciBiaya = (typeof KUNCI_BIAYA)[number];

type KolomBiaya =
	| "transport_cost"
	| "bensin_cost"
	| "toll_cost"
	| "parking_cost"
	| "konsumsi_cost";
const KOLOM: Record<KunciBiaya, KolomBiaya> = {
	transport: "transport_cost",
	bensin: "bensin_cost",
	toll: "toll_cost",
	parking: "parking_cost",
	konsumsi: "konsumsi_cost",
};

export type ItemLain = {
	note: string;
	amount: number;
	paid_by: string;
	nota_url: string | null;
	/** id acara kalau biaya ini hanya untuk satu acara; kosong = semua. */
	untuk?: string;
};

export type UjBaris = {
	owner_id: string;
	amount: number;
	method: "tunai" | "transfer";
	tanggal?: string | null;
	bukti_url?: string | null;
};

export type UangHari = {
	transport_cost: number;
	bensin_cost: number;
	toll_cost: number;
	parking_cost: number;
	konsumsi_cost: number;
	lainnya_items: ItemLain[];
	expense_paid_by: Partial<Record<KunciBiaya, string>>;
	uj_terima: number;
	uj_holder: string | null;
	uj_sisa: "potong_fee" | "kembalikan" | null;
	uj_kembali_jumlah: number | null;
	uj_rincian: UjBaris[];
};

export type BagianAcara = {
	transport_cost: number;
	bensin_cost: number;
	toll_cost: number;
	parking_cost: number;
	konsumsi_cost: number;
	lainnya_items: Omit<ItemLain, "untuk">[];
	uj_terima: number;
	uj_rincian: UjBaris[];
	uj_kembali_jumlah: number | null;
};

/** Bagi `total` sebanding bobot; sisa pembulatan ke bobot > 0 pertama. */
function sebanding(total: number, bobot: number[]): number[] {
	const w = bobot.reduce((t, x) => t + x, 0);
	if (w <= 0) return bagiRata(total, bobot.length);
	const out = bobot.map((x) => Math.floor((total * x) / w));
	const first = bobot.findIndex((x) => x > 0);
	out[first] += total - out.reduce((t, x) => t + x, 0);
	return out;
}

/** Potong `total` berurutan ke wadah berkapasitas `cap`; lebihnya ke wadah pertama. */
function isiBerurutan(total: number, cap: number[]): number[] {
	let sisa = total;
	const out = cap.map((c) => {
		const ambil = Math.min(Math.max(c, 0), sisa);
		sisa -= ambil;
		return ambil;
	});
	if (sisa > 0 && out.length) out[0] += sisa;
	return out;
}

export function bagiUangHari(
	hari: UangHari,
	eventIds: string[],
	alokasi: Partial<Record<KunciBiaya, string>> = {},
	/** Uang jalan 'beri' yang dicatat owner manual per acara (pemegang yang sama). */
	manual: Record<
		string,
		Array<{ owner_id: string | null; amount: number }>
	> = {},
): BagianAcara[] {
	const n = eventIds.length;
	const bagi = (amount: number, untuk?: string | null) => {
		const i = untuk ? eventIds.indexOf(untuk) : -1;
		return i >= 0
			? eventIds.map((_, k) => (k === i ? amount : 0))
			: bagiRata(amount, n);
	};
	const holder = hari.uj_holder;
	const dariUangJalan = (payer: string | undefined) =>
		!!holder && ((payer ?? "crew") === holder || (payer ?? "crew") === "crew");

	const out: BagianAcara[] = eventIds.map(() => ({
		transport_cost: 0,
		bensin_cost: 0,
		toll_cost: 0,
		parking_cost: 0,
		konsumsi_cost: 0,
		lainnya_items: [],
		uj_terima: 0,
		uj_rincian: [],
		uj_kembali_jumlah: null,
	}));
	const terpakai = eventIds.map(() => 0);

	for (const k of KUNCI_BIAYA) {
		const kolom = KOLOM[k];
		const parts = bagi(Math.round(hari[kolom] || 0), alokasi[k]);
		parts.forEach((v, i) => {
			out[i][kolom] = v;
			if (dariUangJalan(hari.expense_paid_by[k])) terpakai[i] += v;
		});
	}
	for (const it of hari.lainnya_items) {
		const { untuk, ...item } = it;
		const amount = Math.round(it.amount || 0);
		if (amount <= 0) {
			// Baris tanpa nominal (mis. cuma nota) ikut ke acara tujuannya saja.
			const i = untuk ? eventIds.indexOf(untuk) : 0;
			out[Math.max(i, 0)].lainnya_items.push({ ...item, amount: 0 });
			continue;
		}
		bagi(amount, untuk).forEach((v, i) => {
			if (v <= 0) return;
			out[i].lainnya_items.push({ ...item, amount: v });
			if (dariUangJalan(it.paid_by)) terpakai[i] += v;
		});
	}

	// ── Uang jalan ─────────────────────────────────────────────────────────
	const rincian = hari.uj_rincian.filter((r) => r.amount > 0);
	const terima = rincian.length
		? rincian.reduce((t, r) => t + r.amount, 0)
		: Math.round(hari.uj_terima || 0);
	if (terima <= 0) return out;

	const man = eventIds.map((id) =>
		(manual[id] ?? []).reduce((t, m) => t + Math.round(m.amount || 0), 0),
	);
	const totalManual = man.reduce((t, x) => t + x, 0);
	let target: number[];
	if (terima <= totalManual) {
		target = isiBerurutan(terima, man);
	} else {
		const rest = terima - totalManual;
		const butuh = eventIds.map((_, i) => Math.max(0, terpakai[i] - man[i]));
		const totalButuh = butuh.reduce((t, x) => t + x, 0);
		const tambah =
			rest >= totalButuh
				? butuh.map((x, i) => x + (i === 0 ? rest - totalButuh : 0))
				: sebanding(rest, butuh);
		target = man.map((m, i) => m + tambah[i]);
	}

	if (rincian.length) {
		const pool = rincian.map((r) => ({ ...r, sisa: r.amount }));
		const dapat = eventIds.map(() => 0);
		const potongan = eventIds.map(() => new Map<number, number>());
		const ambil = (i: number, jumlah: number, owner?: string | null) => {
			for (let p = 0; p < pool.length && jumlah > 0; p++) {
				if (owner && pool[p].owner_id !== owner) continue;
				const x = Math.min(pool[p].sisa, jumlah);
				if (x <= 0) continue;
				pool[p].sisa -= x;
				jumlah -= x;
				dapat[i] += x;
				potongan[i].set(p, (potongan[i].get(p) ?? 0) + x);
			}
		};
		// Catatan manual owner dicocokkan dulu ke pemberi yang sama.
		eventIds.forEach((id, i) => {
			for (const m of manual[id] ?? [])
				ambil(i, Math.min(m.amount, target[i] - dapat[i]), m.owner_id ?? "-");
		});
		eventIds.forEach((_, i) => {
			ambil(i, target[i] - dapat[i]);
		});
		eventIds.forEach((_, i) => {
			out[i].uj_rincian = [...potongan[i]].map(([p, amount]) => {
				const { sisa: _s, ...r } = pool[p];
				return { ...r, amount };
			});
			out[i].uj_terima = dapat[i];
		});
	} else {
		target.forEach((t, i) => {
			out[i].uj_terima = t;
		});
	}

	if (hari.uj_sisa === "kembalikan" && (hari.uj_kembali_jumlah ?? 0) > 0) {
		const sisaAcara = out.map((o, i) => Math.max(0, o.uj_terima - terpakai[i]));
		isiBerurutan(hari.uj_kembali_jumlah ?? 0, sisaAcara).forEach((v, i) => {
			out[i].uj_kembali_jumlah = v > 0 ? v : null;
		});
	}
	return out;
}

/** Field uang di form rekap (nama = nama input form / kolom crew_rekap). */
export const FIELD_UANG = [
	"transport_method",
	"transport_cost",
	"transport_proof_berangkat_url",
	"transport_proof_pulang_url",
	"bensin_cost",
	"toll_cost",
	"parking_cost",
	"konsumsi_cost",
	"lainnya_items",
	"expense_paid_by",
	"expense_nota_urls",
	"uj_terima",
	"uj_metode",
	"uj_holder",
	"uj_sisa",
	"uj_bukti_url",
	"uj_kembali_metode",
	"uj_kembali_bukti_url",
	"uj_rincian",
	"uj_kembali_owner",
	"uj_kembali_jumlah",
	"uj_kembali_tanggal",
] as const;
export type FieldUang = (typeof FIELD_UANG)[number];

/**
 * Isian awal bagian uang di form gabungan dari rekap per acara yang sudah ada
 * (urut jam mulai). Sudah pernah digabung → isian harian asli (gabung_input).
 * Belum → dijumlahkan: angka ditambah, baris lain-lain & uang jalan disambung,
 * pilihan (pembayar, metode, pemegang) diambil dari acara pertama yang mengisi.
 */
export function isianUangAwal(
	rows: Array<Partial<Record<FieldUang, string>> | null>,
	gabungInput: Partial<Record<FieldUang, string>> | null,
): Partial<Record<FieldUang, string>> {
	if (gabungInput) return gabungInput;
	const ada = rows.filter((r): r is Partial<Record<FieldUang, string>> => !!r);
	if (ada.length === 0) return {};
	const jumlah = (k: FieldUang) =>
		String(ada.reduce((t, r) => t + (Number(r[k]) || 0), 0));
	const pertama = (k: FieldUang, kosong: string[] = ["", "none", "{}", "[]"]) =>
		ada.map((r) => r[k] ?? "").find((v) => !kosong.includes(v)) ?? "";
	const sambung = (k: FieldUang) =>
		JSON.stringify(
			ada.flatMap((r) => {
				try {
					const a = JSON.parse(r[k] || "[]");
					return Array.isArray(a) ? a : [];
				} catch {
					return [];
				}
			}),
		);
	const gabungMap = (k: FieldUang) => {
		const out: Record<string, unknown> = {};
		for (const r of ada)
			try {
				for (const [kk, v] of Object.entries(JSON.parse(r[k] || "{}")))
					if (out[kk] === undefined && v) out[kk] = v;
			} catch {}
		return JSON.stringify(out);
	};
	const kembali = ada.reduce(
		(t, r) => t + (Number(r.uj_kembali_jumlah) || 0),
		0,
	);
	return {
		transport_method: pertama("transport_method") || "none",
		transport_cost: jumlah("transport_cost"),
		transport_proof_berangkat_url: pertama("transport_proof_berangkat_url"),
		transport_proof_pulang_url: pertama("transport_proof_pulang_url"),
		bensin_cost: jumlah("bensin_cost"),
		toll_cost: jumlah("toll_cost"),
		parking_cost: jumlah("parking_cost"),
		konsumsi_cost: jumlah("konsumsi_cost"),
		lainnya_items: sambung("lainnya_items"),
		expense_paid_by: gabungMap("expense_paid_by"),
		expense_nota_urls: gabungMap("expense_nota_urls"),
		uj_terima: jumlah("uj_terima"),
		uj_metode: pertama("uj_metode"),
		uj_holder: pertama("uj_holder"),
		uj_sisa: pertama("uj_sisa"),
		uj_bukti_url: pertama("uj_bukti_url"),
		uj_kembali_metode: pertama("uj_kembali_metode"),
		uj_kembali_bukti_url: pertama("uj_kembali_bukti_url"),
		uj_rincian: sambung("uj_rincian"),
		uj_kembali_owner: pertama("uj_kembali_owner"),
		uj_kembali_jumlah: kembali > 0 ? String(kembali) : "",
		uj_kembali_tanggal: pertama("uj_kembali_tanggal"),
	};
}
