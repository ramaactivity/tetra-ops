import { type NextRequest, NextResponse } from "next/server";
import { isAuthorizedBearer } from "@/lib/bot-auth";
import { katalogRows } from "@/lib/design/katalog";
import {
	arsipkan,
	boothEventsBanyak,
	boothPhotos,
	MAKS_ARSIP,
	type Pilihan,
} from "@/lib/foto-arsip";
import { signedUrls } from "@/lib/portal/design-server";
import { createAdminClient } from "@/lib/supabase/admin";
import { fetchAllRows } from "@/lib/supabase/fetch-all";
import { addDaysISO, isoDateUTC, wibNow } from "@/lib/telegram/digest";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * GET /api/studio-konten/{acara|jadwal|ringkasan|katalog|desain|foto|arsip} — bahan konten IG
 * untuk repo Studio Konten (Rama 11 Des 2026). Bearer STUDIO_KONTEN_TOKEN,
 * BACA SAJA.
 *
 * Rahasia disaring DI SINI, bukan di penerima: nama klien → inisial; tanpa
 * nomor HP, email, alamat, nominal per klien, HPP/margin, atau data crew.
 * Harga katalog boleh (pricelist publik). Galeri hanya untuk acara yang tidak
 * menolak izin foto (photo_consent false = disembunyikan; NULL ikut keputusan
 * Rama 5 Des: semua klien setuju fotonya dipakai).
 */

type Db = ReturnType<typeof createAdminClient>;

type Row = {
	project_id: string;
	event_title: string | null;
	client_name: string | null;
	event_date: string;
	start_time: string | null;
	end_time: string | null;
	venue_name: string | null;
	venue_city: string | null;
	event_category: string | null;
	frame_size: string | null;
	custom_package_name: string | null;
	unit_count: number | null;
	photo_consent: boolean | null;
	package: {
		name: string;
		category: string | null;
		duration_hours: number | null;
	} | null;
	crew_rekap:
		| { cetak_total: number | null }
		| { cetak_total: number | null }[]
		| null;
};

const COLS = `project_id, event_title, client_name, event_date, start_time, end_time,
	venue_name, venue_city, event_category, frame_size, custom_package_name, unit_count,
	photo_consent, package:packages(name, category, duration_hours), crew_rekap(cetak_total)`;

/**
 * Token Studio Konten lokal, token jadwal cloud Senin, atau token situs
 * tetraphoto.com (WEBSITE_TOKEN, bahan gambar website) — masing-masing bisa dicabut sendiri.
 */
const boleh = (req: NextRequest) =>
	isAuthorizedBearer(req, "STUDIO_KONTEN_TOKEN") ||
	(!!process.env.STUDIO_KONTEN_CLOUD_TOKEN &&
		isAuthorizedBearer(req, "STUDIO_KONTEN_CLOUD_TOKEN")) ||
	(!!process.env.WEBSITE_TOKEN && isAuthorizedBearer(req, "WEBSITE_TOKEN"));

const ISO = /^\d{4}-\d{2}-\d{2}$/;
const tgl = (sp: URLSearchParams, k: string) => {
	const v = sp.get(k);
	return v && ISO.test(v) ? v : null;
};

/** "Riky & Ita" → "R & I"; "PT Maju Jaya" → "P M J". */
function inisial(nama: string | null): string | null {
	if (!nama?.trim()) return null;
	return nama
		.trim()
		.split(/\s+/)
		.map((w) =>
			w === "&" ? "&" : (w.match(/[\p{L}\p{N}]/u)?.[0] ?? "").toUpperCase(),
		)
		.filter(Boolean)
		.join(" ");
}

async function events(db: Db, dari: string, sampai: string, asc: boolean) {
	return fetchAllRows<Row>(
		(from, to) =>
			db
				.from("events")
				.select(COLS)
				.is("deleted_at", null)
				.neq("status", "cancelled")
				.or("is_demo.is.null,is_demo.eq.false")
				.gte("event_date", dari)
				.lte("event_date", sampai)
				.order("event_date", { ascending: asc })
				.order("project_id")
				.range(from, to),
		"studio-konten events",
	);
}

async function jenisLabel(db: Db) {
	const { data } = await db.from("event_types").select("code, label");
	return new Map(
		(data ?? []).map((t) => [t.code as string, t.label as string]),
	);
}

function bentuk(r: Row, label: Map<string, string>) {
	// UNIQUE-FK embed bisa objek atau array — baca keduanya (gotcha PostgREST).
	const rekap = Array.isArray(r.crew_rekap) ? r.crew_rekap[0] : r.crew_rekap;
	return {
		kode: r.project_id,
		tanggal: r.event_date,
		jam: r.start_time
			? `${r.start_time.slice(0, 5)}–${r.end_time?.slice(0, 5) ?? "?"}`
			: null,
		nama_inisial: inisial(r.event_title || r.client_name),
		jenis_acara: r.event_category
			? (label.get(r.event_category) ?? r.event_category)
			: null,
		paket: r.package?.name ?? r.custom_package_name ?? null,
		produk: r.package?.category ?? null,
		durasi_jam: r.package?.duration_hours ?? null,
		ukuran_cetak: r.frame_size,
		jumlah_unit: r.unit_count ?? 1,
		venue: r.venue_name,
		kota: r.venue_city,
		jumlah_cetakan: rekap?.cetak_total ?? null,
		izin_foto: r.photo_consent,
	};
}

async function acara(db: Db, sp: URLSearchParams, today: string) {
	const sampai = tgl(sp, "sampai") ?? addDaysISO(today, -1);
	const dari = tgl(sp, "dari") ?? addDaysISO(sampai, -60);
	const rows = await events(db, dari, sampai, false);
	const label = await jenisLabel(db);
	const arsip = await jumlahArsip(
		db,
		rows.map((r) => r.project_id),
	);
	// ponytail: galeri diambil dari Booth satu per acara (timeout 5 dtk), jadi
	// dibatasi 30 acara terbaru per panggilan; persempit rentang untuk yang lebih lama.
	const MAKS_GALERI = 30;
	const dicari = rows
		.slice(0, MAKS_GALERI)
		.filter((r) => r.photo_consent !== false);
	const booth = await boothEventsBanyak(dicari.map((r) => r.project_id));
	const hasil = rows.map((r) => {
		const base = {
			...bentuk(r, label),
			arsip_jumlah: arsip.get(r.project_id) ?? 0,
		};
		if (r.photo_consent === false)
			return { ...base, galeri_status: "izin_ditolak", galeri: null };
		if (!booth.has(r.project_id))
			return { ...base, galeri_status: "tidak_dicari", galeri: null };
		const ev = booth.get(r.project_id);
		if (!ev) return { ...base, galeri_status: "booth_gagal", galeri: null };
		const galeri = ev
			.filter((b) => b.gallery_url || b.guest_gallery_url)
			.map((b) => ({
				url: b.gallery_url,
				url_tamu: b.guest_gallery_url ?? null,
				jumlah_foto: b.photo_count ?? null,
				aktif_sampai: b.client_expires_at,
				dihapus_pada: b.purge_at,
			}));
		return { ...base, galeri_status: galeri.length ? "ada" : "kosong", galeri };
	});
	return {
		rentang: `${dari} s/d ${sampai}`,
		jumlah: hasil.length,
		acara: hasil,
		catatan: `galeri_status: ada | kosong (Booth menjawab, tidak ada galeri) | booth_gagal (Booth tidak menjawab — coba lagi, BUKAN berarti tidak ada) | izin_ditolak | tidak_dicari (di luar ${MAKS_GALERI} acara terbaru; persempit rentang). dihapus_pada = semua foto Booth hilang; sebelum itu pilih 5–15 foto terbaik lewat POST /arsip (arsip_jumlah = yang sudah tersimpan).`,
	};
}

async function jadwal(db: Db, sp: URLSearchParams, today: string) {
	const hari = Math.min(Math.max(Number(sp.get("hari")) || 30, 1), 120);
	const sampai = addDaysISO(today, hari);
	const rows = await events(db, today, sampai, true);
	const label = await jenisLabel(db);
	return {
		rentang: `${today} s/d ${sampai}`,
		jumlah: rows.length,
		acara: rows.map((r) => {
			const { jumlah_cetakan: _, ...x } = bentuk(r, label);
			return x;
		}),
	};
}

async function ringkasan(db: Db, sp: URLSearchParams, today: string) {
	const dari = tgl(sp, "dari") ?? `${today.slice(0, 4)}-01-01`;
	const sampai = tgl(sp, "sampai") ?? today;
	const semua = await events(db, "2000-01-01", today, true);
	const rows = semua.filter(
		(r) => r.event_date >= dari && r.event_date <= sampai,
	);
	const label = await jenisLabel(db);
	const hitung = (pick: (r: Row) => string | null | undefined, list = rows) => {
		const m = new Map<string, number>();
		for (const r of list) {
			const k = pick(r)?.trim();
			if (k) m.set(k, (m.get(k) ?? 0) + 1);
		}
		return [...m]
			.sort((a, b) => b[1] - a[1])
			.map(([nama, jumlah]) => ({ nama, jumlah }));
	};
	return {
		rentang: `${dari} s/d ${sampai}`,
		total_acara: rows.length,
		total_cetakan_tercatat: rows.reduce(
			(s, r) => s + (bentuk(r, label).jumlah_cetakan ?? 0),
			0,
		),
		per_tahun_sepanjang_masa: hitung(
			(r) => r.event_date.slice(0, 4),
			semua,
		).sort((a, b) => a.nama.localeCompare(b.nama)),
		per_bulan: hitung((r) => r.event_date.slice(0, 7)).sort((a, b) =>
			a.nama.localeCompare(b.nama),
		),
		per_produk: hitung((r) => r.package?.category),
		per_paket: hitung((r) => r.package?.name ?? r.custom_package_name).slice(
			0,
			15,
		),
		per_jenis_acara: hitung((r) =>
			r.event_category
				? (label.get(r.event_category) ?? r.event_category)
				: null,
		),
		per_durasi_jam: hitung((r) =>
			r.package?.duration_hours ? `${r.package.duration_hours} jam` : null,
		),
		per_kota: hitung((r) => r.venue_city).slice(0, 15),
		venue_tersering: hitung((r) => r.venue_name).slice(0, 15),
		catatan:
			"Sama dengan KPI Operations: semua status kecuali batal, termasuk acara historis hasil impor; tanpa acara demo. Kota kosong di banyak acara lama.",
	};
}

async function katalog(db: Db) {
	const [paket, addon, backdrop] = await Promise.all([
		db
			.from("packages")
			.select(
				"name, category, frame_size, duration_hours, base_price, public_description, quotation_includes",
			)
			.eq("is_active", true)
			.eq("is_public", true)
			.is("deleted_at", null)
			.order("category")
			.order("duration_hours"),
		db
			.from("addons")
			.select(
				"name, unit, price, category, addon_group, print_size, includes, min_qty, max_guests",
			)
			.eq("is_active", true)
			.eq("is_public", true)
			.is("deleted_at", null)
			.order("category"),
		db
			.from("backdrops")
			.select("code, name, type, rental_price, description")
			.eq("is_active", true)
			.order("display_order"),
	]);
	const err = paket.error ?? addon.error ?? backdrop.error;
	if (err) throw new Error(err.message);
	return { paket: paket.data, addon: addon.data, backdrop: backdrop.data };
}

/** Katalog frame berkode + gambar (link R2 7 hari — ambil ulang, jangan disimpan). */
async function desain() {
	const rows = await katalogRows();
	const TUJUH_HARI = 7 * 24 * 3600;
	const urls = await signedUrls(
		rows.flatMap((r) => [r.path, r.kosong]).filter((p): p is string => !!p),
		TUJUH_HARI,
	);
	const url = (p: string | null) => (p ? (urls.get(p) ?? null) : null);
	return {
		jumlah: rows.length,
		catatan:
			"Link gambar berlaku 7 hari. gambar_contoh = frame sudah diisi foto klien asli; gambar_frame = frame kosong.",
		frame: rows.map((r) => ({
			kode: r.kode,
			ukuran: r.frame,
			orientasi: r.landscape ? "landscape" : "portrait",
			tema: r.temas,
			gambar_contoh: url(r.path),
			gambar_frame: url(r.kosong),
		})),
	};
}

/**
 * Semua foto galeri publik satu acara, diteruskan dari Booth (#378). Izin foto
 * dicek DI SINI (Booth tidak tahu photo_consent). Link presigned 1 hari.
 */
async function jumlahArsip(db: Db, kode: string[]) {
	const m = new Map<string, number>();
	if (kode.length === 0) return m;
	const { data } = await db
		.from("foto_arsip")
		.select("project_id")
		.in("project_id", kode);
	for (const r of data ?? [])
		m.set(r.project_id as string, (m.get(r.project_id as string) ?? 0) + 1);
	return m;
}

/** Acara yang boleh dibaca fotonya: ada, bukan demo/batal, klien tidak menolak izin. */
async function cekAcara(db: Db, kode: string) {
	if (!kode)
		return { status: 400, body: { error: "isi kode=PRJ-… (dari /acara)" } };
	const { data: ev, error } = await db
		.from("events")
		.select("project_id, photo_consent, is_demo")
		.eq("project_id", kode)
		.is("deleted_at", null)
		.neq("status", "cancelled")
		.maybeSingle();
	if (error) throw new Error(error.message);
	if (!ev || ev.is_demo)
		return { status: 404, body: { error: "acara tidak ditemukan" } };
	if (ev.photo_consent === false)
		return {
			status: 403,
			body: { error: "klien tidak mengizinkan fotonya ditampilkan" },
		};
	return null;
}

async function foto(db: Db, sp: URLSearchParams) {
	const kode = (sp.get("kode") ?? "").trim();
	const tolak = await cekAcara(db, kode);
	if (tolak) return tolak;
	const num = (k: string) =>
		/^\d+$/.test(sp.get(k) ?? "") ? (sp.get(k) as string) : null;
	const b = await boothPhotos(
		kode,
		num("cursor"),
		Math.min(Number(num("limit") ?? 200), 500),
	);
	if (!b) return { status: 503, body: { error: "Booth belum disetel" } };
	return {
		status: 200,
		body: {
			kode,
			total_foto: b.total_photos ?? 0,
			next_cursor: b.next_cursor ?? null,
			acara: b.events ?? [],
			foto: b.photos ?? [],
			catatan:
				"Hanya foto galeri publik (tanpa yang disembunyikan/diprivatkan). Link berlaku 1 hari, jangan disimpan. kind: original | strip (resolusi cetak) | animation. frames = bingkai cetak (ov di atas foto, bg latar). Simpan yang terbaik lewat POST /arsip.",
		},
	};
}

/** Foto yang sudah diarsipkan (tetap ada setelah galeri Booth dihapus). */
async function arsipLihat(db: Db, sp: URLSearchParams) {
	const kode = (sp.get("kode") ?? "").trim();
	let q = db
		.from("foto_arsip")
		.select(
			"project_id, path, session_id, kind, idx, taken_at, catatan, sumber, created_at",
		)
		.order("project_id")
		.order("taken_at");
	if (kode) q = q.eq("project_id", kode);
	const { data, error } = await q.limit(1000);
	if (error) throw new Error(error.message);
	const urls = await signedUrls(
		(data ?? []).map((r) => r.path as string),
		7 * 24 * 3600,
	);
	return {
		jumlah: data?.length ?? 0,
		catatan:
			"Link berlaku 7 hari. sumber otomatis = jaring pengaman (10 foto merata), bukan pilihan kurasi.",
		foto: (data ?? []).map(({ path, ...r }) => ({
			...r,
			kode: r.project_id,
			url: urls.get(path as string) ?? null,
		})),
	};
}

export async function POST(
	req: NextRequest,
	{ params }: { params: Promise<{ bagian: string }> },
) {
	if (!boleh(req))
		return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
	if ((await params).bagian !== "arsip")
		return NextResponse.json(
			{ error: "POST hanya untuk /arsip" },
			{ status: 404 },
		);
	const body = (await req.json().catch(() => null)) as {
		kode?: unknown;
		foto?: unknown;
	} | null;
	const kode = typeof body?.kode === "string" ? body.kode.trim() : "";
	const db = createAdminClient();
	try {
		const tolak = await cekAcara(db, kode);
		if (tolak) return NextResponse.json(tolak.body, { status: tolak.status });
		const pilihan = (Array.isArray(body?.foto) ? body.foto : [])
			.filter(
				(f): f is Pilihan =>
					!!f &&
					typeof f.session_id === "string" &&
					typeof f.kind === "string" &&
					Number.isInteger(f.idx),
			)
			.slice(0, MAKS_ARSIP);
		if (pilihan.length === 0)
			return NextResponse.json(
				{ error: "foto: [{session_id, kind, idx, catatan?}] dari /foto" },
				{ status: 400 },
			);
		return NextResponse.json(
			await arsipkan(db, kode, pilihan, "studio_konten"),
		);
	} catch (e) {
		return NextResponse.json(
			{ error: e instanceof Error ? e.message : String(e) },
			{ status: 500 },
		);
	}
}

export async function GET(
	req: NextRequest,
	{ params }: { params: Promise<{ bagian: string }> },
) {
	if (!boleh(req))
		return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
	const { bagian } = await params;
	const db = createAdminClient();
	const today = isoDateUTC(wibNow());
	const sp = req.nextUrl.searchParams;
	try {
		switch (bagian) {
			case "acara":
				return NextResponse.json(await acara(db, sp, today));
			case "jadwal":
				return NextResponse.json(await jadwal(db, sp, today));
			case "ringkasan":
				return NextResponse.json(await ringkasan(db, sp, today));
			case "katalog":
				return NextResponse.json(await katalog(db));
			case "desain":
				return NextResponse.json(await desain());
			case "arsip":
				return NextResponse.json(await arsipLihat(db, sp));
			case "foto": {
				const r = await foto(db, sp);
				return NextResponse.json(r.body, { status: r.status });
			}
			default:
				return NextResponse.json(
					{
						error:
							"bagian: acara | jadwal | ringkasan | katalog | desain | foto | arsip",
					},
					{ status: 404 },
				);
		}
	} catch (e) {
		return NextResponse.json(
			{ error: e instanceof Error ? e.message : String(e) },
			{ status: 500 },
		);
	}
}
