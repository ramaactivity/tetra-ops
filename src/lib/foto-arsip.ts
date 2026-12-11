import "server-only";

import { type BoothEventSummary, fetchBoothEvents } from "@/lib/booth-sync";
import { r2Put } from "@/lib/storage/r2";
import type { createAdminClient } from "@/lib/supabase/admin";
import { addDaysISO } from "@/lib/telegram/digest";

/**
 * Stok foto Studio Konten + arsip foto terbaik sebelum galeri Booth dihapus
 * (DR-099). Foto dibaca dari Booth #378 GET /api/ops/events/{kode}/photos
 * (hanya galeri publik); arsip disalin ke R2 Ops `stok-foto/<kode>/…`.
 */

type Db = ReturnType<typeof createAdminClient>;

export type BoothPhoto = {
	event_id: string;
	session_id: string;
	taken_at: string | null;
	source: string;
	kind: string;
	idx: number;
	url: string;
	thumb_url: string | null;
};

export type BoothPhotoPage = {
	total_photos?: number;
	next_cursor?: string | null;
	events?: { purge_at: string | null; purged: boolean }[];
	photos?: BoothPhoto[];
};

// Sama dengan batas Booth #379 & kebijakan privasi Booth: "paling banyak 15 foto pilihan per acara".
export const MAKS_ARSIP = 15;

export async function boothPhotos(
	kode: string,
	cursor?: string | null,
	limit = 200,
): Promise<BoothPhotoPage | null> {
	const url = process.env.TETRA_BOOTH_URL;
	const token = process.env.TETRA_BOOTH_API_TOKEN;
	if (!url || !token) return null;
	const q = new URLSearchParams({ limit: String(limit) });
	if (cursor) q.set("cursor", cursor);
	const res = await fetch(
		`${url.replace(/\/$/, "")}/api/ops/events/${encodeURIComponent(kode)}/photos?${q}`,
		{
			headers: { Authorization: `Bearer ${token}` },
			cache: "no-store",
			signal: AbortSignal.timeout(20000),
		},
	);
	if (!res.ok) throw new Error(`Booth menjawab ${res.status}`);
	return (await res.json()) as BoothPhotoPage;
}

/** Semua foto satu acara (berhalaman 500). */
async function semuaFoto(kode: string): Promise<BoothPhoto[]> {
	const out: BoothPhoto[] = [];
	let cursor: string | null | undefined = null;
	do {
		const p = await boothPhotos(kode, cursor, 500);
		if (!p) throw new Error("Booth belum disetel");
		out.push(...(p.photos ?? []));
		cursor = p.next_cursor;
	} while (cursor && out.length < 5000);
	return out;
}

export type Pilihan = {
	session_id: string;
	idx: number;
	kind: string;
	catatan?: string | null;
};

/**
 * Salin foto pilihan ke R2 Ops + catat di foto_arsip. Hanya original/strip
 * (animasi tidak). Yang sudah tersimpan dilewati; total per acara ≤ MAKS_ARSIP.
 */
export async function arsipkan(
	db: Db,
	kode: string,
	pilihan: Pilihan[],
	sumber: "studio_konten" | "otomatis",
) {
	const { count } = await db
		.from("foto_arsip")
		.select("id", { count: "exact", head: true })
		.eq("project_id", kode);
	const sisa = MAKS_ARSIP - (count ?? 0);
	if (sisa <= 0)
		return {
			disimpan: 0,
			dilewati: pilihan.length,
			catatan: `sudah ${MAKS_ARSIP} foto`,
			booth_keep: await tahanDiBooth(db, kode),
		};

	const foto = await semuaFoto(kode);
	const cari = new Map(
		foto.map((f) => [`${f.session_id}|${f.kind}|${f.idx}`, f]),
	);
	const gagal: string[] = [];
	let disimpan = 0;
	let dilewati = Math.max(0, pilihan.length - sisa);
	for (const p of pilihan.slice(0, sisa)) {
		const id = `${p.session_id}|${p.kind}|${p.idx}`;
		const f = cari.get(id);
		if (!f || !["original", "strip"].includes(f.kind)) {
			gagal.push(`${id}: tidak ada di galeri publik / bukan original|strip`);
			continue;
		}
		const path = `stok-foto/${kode}/${f.session_id}_${f.kind}_${f.idx}.jpg`;
		const { data: ada } = await db
			.from("foto_arsip")
			.select("id")
			.eq("path", path)
			.maybeSingle();
		if (ada) {
			dilewati++;
			continue;
		}
		const res = await fetch(f.url, { signal: AbortSignal.timeout(20000) });
		if (!res.ok) {
			gagal.push(`${id}: unduh ${res.status}`);
			continue;
		}
		await r2Put(path, new Uint8Array(await res.arrayBuffer()), "image/jpeg");
		const { error } = await db.from("foto_arsip").insert({
			project_id: kode,
			path,
			session_id: f.session_id,
			kind: f.kind,
			idx: f.idx,
			taken_at: f.taken_at,
			catatan: p.catatan?.slice(0, 200) ?? null,
			sumber,
		});
		if (error) gagal.push(`${id}: ${error.message}`);
		else disimpan++;
	}
	return {
		disimpan,
		gagal,
		dilewati,
		booth_keep: await tahanDiBooth(db, kode),
	};
}

/**
 * Booth #379: foto pilihan ikut ditahan di R2 Booth & tetap tampil di galeri
 * klien setelah purge. Kirim daftar LENGKAP arsip acara ini (pilihan lama
 * diganti); wajib terjadi sebelum purge_at. Gagal → dilaporkan, tidak dilempar
 * (salinan R2 Ops sudah aman), dan diulang pada penyimpanan berikutnya.
 */
export async function tahanDiBooth(db: Db, kode: string) {
	const url = process.env.TETRA_BOOTH_URL;
	const token = process.env.TETRA_BOOTH_API_TOKEN;
	if (!url || !token) return { error: "Booth belum disetel" };
	const { data, error } = await db
		.from("foto_arsip")
		.select("session_id, kind, idx")
		.eq("project_id", kode)
		.order("created_at")
		.limit(MAKS_ARSIP);
	if (error) return { error: error.message };
	try {
		const res = await fetch(
			`${url.replace(/\/$/, "")}/api/ops/events/${encodeURIComponent(kode)}/keep`,
			{
				method: "POST",
				headers: {
					Authorization: `Bearer ${token}`,
					"content-type": "application/json",
				},
				body: JSON.stringify({ photos: data ?? [] }),
				signal: AbortSignal.timeout(20000),
			},
		);
		const json = (await res.json().catch(() => ({}))) as {
			kept?: unknown[];
			rejected?: unknown[];
			error?: string;
		};
		if (!res.ok)
			return {
				error: `Booth ${res.status}${json.error ? `: ${json.error}` : ""}`,
			};
		return { ditahan: json.kept?.length ?? 0, ditolak: json.rejected ?? [] };
	} catch (e) {
		return { error: e instanceof Error ? e.message : String(e) };
	}
}

/**
 * Ringkasan Booth untuk banyak acara: 5 sekaligus + coba ulang sekali. Dipanggil
 * paralel semua, Booth sering tidak menjawab (galeri null acak, laporan Studio
 * Konten 11 Des). null = Booth tetap gagal — JANGAN dibaca "tidak ada galeri".
 */
export async function boothEventsBanyak(
	kode: string[],
): Promise<Map<string, BoothEventSummary[] | null>> {
	const out = new Map<string, BoothEventSummary[] | null>();
	let i = 0;
	const kerja = async () => {
		while (i < kode.length) {
			const k = kode[i++];
			out.set(k, (await fetchBoothEvents(k)) ?? (await fetchBoothEvents(k)));
		}
	};
	await Promise.all(Array.from({ length: 5 }, kerja));
	return out;
}

/** Satu foto original per sesi, diambil merata sepanjang acara. */
export function pilihMerata(foto: BoothPhoto[], n: number): Pilihan[] {
	const perSesi = new Map<string, BoothPhoto>();
	for (const f of foto)
		if (f.kind === "original" && !perSesi.has(f.session_id))
			perSesi.set(f.session_id, f);
	const urut = [...perSesi.values()].sort((a, b) =>
		(a.taken_at ?? "").localeCompare(b.taken_at ?? ""),
	);
	if (urut.length <= n) return urut;
	return Array.from(
		{ length: n },
		(_, i) => urut[Math.floor((i * urut.length) / n)],
	);
}

/**
 * Jaring pengaman harian: acara yang galerinya dihapus ≤ 14 hari lagi dan
 * belum punya arsip → simpan 10 foto merata. Studio Konten tetap pemilih
 * utama; ini hanya supaya tidak ada acara yang hilang total.
 */
export async function arsipOtomatis(db: Db, todayISO: string) {
	const { data: ev, error } = await db
		.from("events")
		.select("project_id, photo_consent")
		.is("deleted_at", null)
		.neq("status", "cancelled")
		.or("is_demo.is.null,is_demo.eq.false")
		.gte("event_date", addDaysISO(todayISO, -120))
		.lte("event_date", addDaysISO(todayISO, -14));
	if (error) throw new Error(error.message);
	const kandidat = (ev ?? [])
		.filter((e) => e.photo_consent !== false)
		.map((e) => e.project_id as string);
	const { data: sudah } = await db
		.from("foto_arsip")
		.select("project_id")
		.in("project_id", kandidat);
	const punya = new Set((sudah ?? []).map((r) => r.project_id as string));
	const batas = new Date(Date.now() + 14 * 86400_000).toISOString();

	const hasil: Record<string, unknown> = {};
	const booth = await boothEventsBanyak(kandidat);
	const cek = [...booth].map(([kode, ev]) => ({
		kode,
		hampir: (ev ?? []).some(
			(b) => b.purge_at && b.purge_at <= batas && (b.photo_count ?? 0) > 0,
		),
	}));
	const boothGagal = [...booth].filter(([, ev]) => ev === null).map(([k]) => k);
	// ponytail: diarsipkan berurutan; kalau suatu hari >5 acara jatuh tempo sehari
	// dan menyentuh batas 60 dtk, sisanya terambil besok (masih ada jeda 14 hari).
	for (const { kode } of cek.filter((c) => c.hampir)) {
		try {
			// Sudah dipilih Studio Konten → cukup pastikan Booth menahannya (aman diulang).
			if (punya.has(kode)) {
				hasil[kode] = { booth_keep: await tahanDiBooth(db, kode) };
				continue;
			}
			hasil[kode] = await arsipkan(
				db,
				kode,
				pilihMerata(await semuaFoto(kode), 10),
				"otomatis",
			);
		} catch (e) {
			hasil[kode] = { error: e instanceof Error ? e.message : String(e) };
		}
	}
	return {
		dicek: kandidat.length,
		sudah_ada_arsip: punya.size,
		// Booth tidak menjawab → acara ini dicek ulang besok (jeda 14 hari).
		booth_gagal: boothGagal,
		diarsipkan: hasil,
	};
}
