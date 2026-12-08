"use server";

import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { z } from "zod";
import { getCurrentUser } from "@/lib/auth/get-user";
import { isiFotoContoh } from "@/lib/design/fill-preview";
import { normalKode, ukuranKode } from "@/lib/design/template-name";
import { nomorKlienUtama } from "@/lib/portal/core";
import {
	checkDesignFile,
	DESIGN_FILE_MIME,
	FRAME_SIZES,
	readPngInfo,
} from "@/lib/portal/design";
import { syncEventDesignStatus } from "@/lib/portal/design-server";
import { portalUrl, sendClientWa } from "@/lib/portal/notify";
import { r2Delete, r2Exists, r2Get, r2UploadUrl } from "@/lib/storage/r2";
import { createAdminClient } from "@/lib/supabase/admin";
import { toWaPhone } from "@/lib/whatsapp";

/**
 * Sisi designer / owner modul desain (DR-031). Iqbal = owner + is_designer,
 * jadi gerbangnya owner-level. Role designer non-owner dibuat saat ada
 * karyawan designer (DR-031).
 */

type Result = { ok: true } | { ok: false; error: string };

async function requireOwnerLevel() {
	const me = await getCurrentUser();
	if (!me || (me.profile.role !== "owner" && me.profile.role !== "super_admin"))
		throw new Error("Forbidden — owner-level only");
	return me;
}

async function loadReq(requestId: string) {
	if (!z.uuid().safeParse(requestId).success) return null;
	const { data } = await createAdminClient()
		.from("design_requests")
		.select("id, booking_id, event_id, spot_no, stage")
		.eq("id", requestId)
		.maybeSingle();
	return data;
}

/**
 * Referensi dari WA (poster, flyer, banner, key visual klien) ditempel tim ke
 * permintaan desain — tabel & folder sama dengan unggahan klien di portal,
 * subfolder `tim/` (uploaded_by kosong = tim).
 */
export async function requestReferensiUpload(
	requestId: string,
	file: { type: string; size: number },
): Promise<
	{ ok: true; path: string; uploadUrl: string } | { ok: false; error: string }
> {
	await requireOwnerLevel();
	const r = await loadReq(requestId);
	if (!r) return { ok: false, error: "Permintaan desain tidak ditemukan." };
	const ext = DESIGN_FILE_MIME[file.type];
	if (!ext)
		return { ok: false, error: "Format harus gambar (JPG/PNG/HEIC) atau PDF." };
	if (file.size <= 0 || file.size > 25 * 1024 * 1024)
		return { ok: false, error: "Ukuran file maksimal 25 MB." };
	const path = `bookings/${r.booking_id}/desain/${r.id}/tim/${crypto.randomUUID()}.${ext}`;
	return { ok: true, path, uploadUrl: r2UploadUrl(path, file.type, file.size) };
}

export async function addReferensi(
	requestId: string,
	raw: { kind: string; path: string; name: string },
): Promise<{ ok: true } | { ok: false; error: string }> {
	await requireOwnerLevel();
	const r = await loadReq(requestId);
	if (!r) return { ok: false, error: "Permintaan desain tidak ditemukan." };
	if (!raw.path.startsWith(`bookings/${r.booking_id}/desain/${r.id}/tim/`))
		return { ok: false, error: "File tidak valid." };
	if (!(await r2Exists(raw.path)))
		return { ok: false, error: "File belum terupload. Coba lagi." };
	const { error } = await createAdminClient()
		.from("design_files")
		.insert({
			request_id: r.id,
			kind: raw.kind === "logo" ? "logo" : "referensi",
			path: raw.path,
			file_name: raw.name.slice(0, 120),
		});
	if (error) return { ok: false, error: error.message };
	revalidatePath("/design/portal");
	return { ok: true };
}

/** Hapus referensi (salah tempel). Berkas klien maupun tim. */
export async function hapusReferensi(
	fileId: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
	await requireOwnerLevel();
	if (!z.uuid().safeParse(fileId).success)
		return { ok: false, error: "File tidak valid." };
	const admin = createAdminClient();
	const { data, error } = await admin
		.from("design_files")
		.delete()
		.eq("id", fileId)
		.select("path")
		.maybeSingle();
	if (error) return { ok: false, error: error.message };
	if (data?.path)
		await r2Delete([data.path as string]).catch((e) =>
			console.error("[referensi] hapus R2:", e),
		);
	revalidatePath("/design/portal");
	return { ok: true };
}

/** Signed upload URL untuk PNG versi desain (maks 25 MB, batas bucket). */
export async function requestVersionUpload(
	requestId: string,
	size: number,
): Promise<
	{ ok: true; path: string; uploadUrl: string } | { ok: false; error: string }
> {
	await requireOwnerLevel();
	const r = await loadReq(requestId);
	if (!r) return { ok: false, error: "Permintaan desain tidak ditemukan." };
	if (size <= 0 || size > 25 * 1024 * 1024)
		return { ok: false, error: "File maksimal 25 MB." };
	const path = `bookings/${r.booking_id}/desain/${r.id}/versi/${crypto.randomUUID()}.png`;
	return { ok: true, path, uploadUrl: r2UploadUrl(path, "image/png", size) };
}

const VersionSchema = z.object({
	path: z.string().max(300),
	frameSize: z.enum(FRAME_SIZES),
	note: z.string().trim().max(1000).optional(),
	hasTransparency: z.boolean().nullable(),
	boothLayoutId: z.uuid().nullable().optional(),
});

/**
 * Daftarkan PNG yang sudah terupload sebagai versi baru. Ukuran & rasio dicek
 * di server dari header PNG (kontrak Booth §2.3); area transparan dicek di
 * browser dan hanya jadi peringatan.
 */
export async function addDesignVersion(
	requestId: string,
	raw: unknown,
): Promise<Result> {
	const me = await requireOwnerLevel();
	const r = await loadReq(requestId);
	if (!r) return { ok: false, error: "Permintaan desain tidak ditemukan." };
	if (r.stage === "acc")
		return { ok: false, error: "Desain ini sudah di-ACC." };
	const parsed = VersionSchema.safeParse(raw);
	if (!parsed.success) return { ok: false, error: "Data versi belum lengkap." };
	const { path, frameSize, note, hasTransparency, boothLayoutId } = parsed.data;
	if (!path.startsWith(`bookings/${r.booking_id}/desain/${r.id}/versi/`))
		return { ok: false, error: "File tidak valid." };

	const admin = createAdminClient();
	const head = await r2Get(path, 4096);
	if (!head) return { ok: false, error: "File belum terupload." };
	const info = readPngInfo(head.bytes);
	if (!info) {
		await r2Delete([path]);
		return {
			ok: false,
			error: "File harus PNG (overlay dengan kotak foto transparan).",
		};
	}
	const check = checkDesignFile(frameSize, info.width, info.height);
	if (!check.ok) {
		await r2Delete([path]);
		return { ok: false, error: check.error };
	}

	const { data: last } = await admin
		.from("design_versions")
		.select("version_no")
		.eq("request_id", r.id)
		.order("version_no", { ascending: false })
		.limit(1)
		.maybeSingle();
	const versionNo = (last?.version_no ?? 0) + 1;
	const { error } = await admin.from("design_versions").insert({
		request_id: r.id,
		version_no: versionNo,
		file_path: path,
		frame_size: frameSize,
		orientation: check.orientation,
		width: info.width,
		height: info.height,
		has_transparency: hasTransparency ?? info.hasAlphaChannel,
		booth_layout_id: boothLayoutId ?? null,
		note: note || null,
		uploaded_by: me.profile.id,
	});
	if (error) return { ok: false, error: error.message };
	await admin
		.from("design_requests")
		.update({ stage: "menunggu_review" })
		.eq("id", r.id);
	await syncEventDesignStatus(r.event_id);

	// Kabari yang mengurus desain: pemilik acara / WO; kalau tidak ada, pemesan.
	const { data: b } = await admin
		.from("client_bookings")
		.select(
			"public_code, detail, members:booking_members(role, person:portal_people!booking_members_person_id_fkey(name, phone))",
		)
		.eq("id", r.booking_id)
		.single();
	const members = (b?.members ?? []) as unknown as Array<{
		role: string;
		person: { name: string | null; phone: string };
	}>;
	const targets = members.filter((m) => m.role !== "pemesan");
	let to = (targets.length ? targets : members).map((m) => m.person);
	// Acara dari bot/admin: booking portalnya dibuat tanpa anggota (belum ada
	// yang masuk) → kabari nomor klien utama acara. Setelah masuk lewat WA,
	// acaranya tertaut otomatis (DR-087).
	if (to.length === 0) {
		const { data: ev } = await admin
			.from("events")
			.select("client_name, klien_wa, client_wa, channel, is_demo")
			.eq("id", r.event_id)
			.maybeSingle();
		const phone = ev && !ev.is_demo ? nomorKlienUtama(ev) : null;
		if (phone)
			to = [{ name: ev?.client_name ?? null, phone: toWaPhone(phone) }];
	}
	for (const p of to)
		await sendClientWa(
			p.phone,
			`Halo ${p.name ?? ""}! Draf desain frame v${versionNo} untuk ${(b?.detail as { nama_acara?: string })?.nama_acara ?? "acara kamu"} sudah siap 🎨\n\nCek, beri komentar, minta revisi, atau ACC di sini: ${portalUrl(b?.public_code)}`,
		);
	revalidatePath("/design/portal");
	return { ok: true };
}

export async function adminCommentDesign(
	requestId: string,
	body: string,
): Promise<Result> {
	const me = await requireOwnerLevel();
	const r = await loadReq(requestId);
	const text = body.trim();
	if (!r || !text) return { ok: false, error: "Komentar kosong." };
	await createAdminClient()
		.from("design_comments")
		.insert({
			request_id: r.id,
			author_user: me.profile.id,
			body: text.slice(0, 2000),
		});
	revalidatePath("/design/portal");
	return { ok: true };
}

/** Designer mulai mengerjakan tanpa menunggu brief (mis. brief lewat WA). */
export async function startDesignWork(requestId: string): Promise<Result> {
	await requireOwnerLevel();
	const r = await loadReq(requestId);
	if (!r || r.stage !== "brief")
		return { ok: false, error: "Tidak bisa diubah." };
	await createAdminClient()
		.from("design_requests")
		.update({ stage: "dikerjakan" })
		.eq("id", r.id);
	await syncEventDesignStatus(r.event_id);
	revalidatePath("/design/portal");
	return { ok: true };
}

// ── Katalog template ────────────────────────────────────────────────────────

const PREVIEW_MIME: Record<string, string> = {
	"image/jpeg": "jpg",
	"image/png": "png",
	"image/webp": "webp",
};

export async function requestTemplatePreviewUpload(file: {
	type: string;
	size: number;
}): Promise<
	{ ok: true; path: string; uploadUrl: string } | { ok: false; error: string }
> {
	await requireOwnerLevel();
	const ext = PREVIEW_MIME[file.type];
	if (!ext) return { ok: false, error: "Pratinjau harus JPG/PNG/WebP." };
	if (file.size <= 0 || file.size > 25 * 1024 * 1024)
		return { ok: false, error: "Maksimal 25 MB." };
	const path = `templates/${crypto.randomUUID()}.${ext}`;
	return { ok: true, path, uploadUrl: r2UploadUrl(path, file.type, file.size) };
}

const TemplateSchema = z.object({
	name: z.string().trim().min(2).max(80),
	categoryIds: z.array(z.uuid()).max(20).default([]),
	frameSize: z.enum(FRAME_SIZES),
	orientation: z.enum(["portrait", "landscape"]),
	previewPath: z.string().startsWith("templates/").max(200),
	textMode: z.enum(["native", "baked"]).default("baked"),
	slotCount: z.number().int().min(0).max(12).optional(),
	boothLayoutId: z.union([z.uuid(), z.literal("")]).optional(),
	boothPresetId: z.string().trim().max(60).optional(),
	kode: z.string().trim().max(12).nullish(),
});

/** Kode katalog: format + ukuran sesuai awalan. undefined = tidak diubah. */
function cekKode(
	raw: string | null | undefined,
	frameSize: string,
): { kode: string | null } | { error: string } {
	if (!raw) return { kode: null };
	const kode = normalKode(raw);
	if (!kode)
		return {
			error: `Kode "${raw}" bukan format katalog (mis. 4R-07, 2R-07A, PL-12).`,
		};
	if (ukuranKode(kode) !== frameSize)
		return {
			error: `Kode ${kode} untuk ukuran ${ukuranKode(kode)}, template ini ${frameSize}.`,
		};
	return { kode };
}

const kodeDobel = (
	e: { code?: string; message: string },
	kode: string | null,
) =>
	e.code === "23505" && kode
		? `Kode ${kode} sudah dipakai template lain.`
		: e.message;

/** Template manual (PNG overlay, biasanya teks bawaan). Ukuran dicek dari header PNG. */
export async function createDesignTemplate(raw: unknown): Promise<Result> {
	await requireOwnerLevel();
	const p = TemplateSchema.safeParse(raw);
	if (!p.success) return { ok: false, error: p.error.issues[0].message };
	const k = cekKode(p.data.kode, p.data.frameSize);
	if ("error" in k) return { ok: false, error: k.error };
	if (p.data.previewPath.endsWith(".png")) {
		const head = await r2Get(p.data.previewPath, 4096);
		const info = head ? readPngInfo(head.bytes) : null;
		const check = info
			? checkDesignFile(p.data.frameSize, info.width, info.height)
			: null;
		if (!check?.ok) {
			await r2Delete([p.data.previewPath]);
			return {
				ok: false,
				error: check && !check.ok ? check.error : "File belum terupload.",
			};
		}
	}
	const { data: baru, error } = await createAdminClient()
		.from("design_templates")
		.insert({
			name: p.data.name,
			frame_size: p.data.frameSize,
			orientation: p.data.orientation,
			preview_path: p.data.previewPath,
			text_mode: p.data.textMode,
			slot_count: p.data.slotCount ?? null,
			source: "manual",
			booth_layout_id: p.data.boothLayoutId || null,
			booth_preset_id: p.data.boothPresetId || null,
			kode: k.kode,
		})
		.select("id")
		.single();
	if (error) {
		if (error.code === "23505") await r2Delete([p.data.previewPath]);
		return { ok: false, error: kodeDobel(error, k.kode) };
	}
	if (p.data.categoryIds.length) {
		const c = await setKategori(baru.id as string, p.data.categoryIds);
		if (!c.ok) return c;
	}
	// Contoh berisi foto acara dibuat setelah respons terkirim (unggah massal tetap cepat).
	after(async () => {
		const r = await isiFotoContoh(baru.id as string);
		if (!r.ok)
			console.error("[createDesignTemplate] isi foto", baru.id, r.error);
	});
	revalidatePath("/design/templates");
	return { ok: true };
}

/** Ganti foto di contoh desain (pilihan foto acak baru dari tema yang sama). */
export async function gantiFotoContoh(
	id: string,
): Promise<Result & { note?: string }> {
	await requireOwnerLevel();
	if (!z.uuid().safeParse(id).success)
		return { ok: false, error: "Template tidak ditemukan." };
	const r = await isiFotoContoh(id, crypto.randomUUID());
	if (!r.ok) return r;
	if (!r.filled)
		return {
			ok: false,
			error:
				"Frame ini tidak punya kotak foto transparan, jadi tidak bisa diisi otomatis.",
		};
	revalidatePath("/design/templates");
	return { ok: true, note: "Foto contoh diganti" };
}

/**
 * Masukkan template ke katalog: kode berikutnya untuk ukurannya (mis. 2R-86),
 * urutan paling belakang, langsung tampil.
 */
export async function masukKatalog(
	id: string,
): Promise<Result & { note?: string }> {
	await requireOwnerLevel();
	if (!z.uuid().safeParse(id).success)
		return { ok: false, error: "Template tidak ditemukan." };
	const admin = createAdminClient();
	const [{ data: t }, { data: semua }] = await Promise.all([
		admin
			.from("design_templates")
			.select("frame_size, kode")
			.eq("id", id)
			.maybeSingle(),
		admin.from("design_templates").select("kode, sort").not("kode", "is", null),
	]);
	if (!t) return { ok: false, error: "Template tidak ditemukan." };
	if (t.kode) return { ok: false, error: `Sudah di katalog (${t.kode}).` };
	const awal = t.frame_size === "polaroid" ? "PL" : (t.frame_size as string);
	const nomor = (semua ?? [])
		.map((r) => r.kode as string)
		.filter((k) => k.startsWith(`${awal}-`))
		.map((k) => Number.parseInt(k.slice(3), 10) || 0);
	const kode = `${awal}-${String(Math.max(0, ...nomor) + 1).padStart(2, "0")}`;
	const sort =
		Math.max(0, ...(semua ?? []).map((r) => (r.sort as number) ?? 0)) + 1;
	const { error } = await admin
		.from("design_templates")
		.update({
			kode,
			sort,
			is_active: true,
			updated_at: new Date().toISOString(),
		})
		.eq("id", id);
	if (error) return { ok: false, error: kodeDobel(error, kode) };
	revalidatePath("/design/templates");
	return { ok: true, note: `Masuk katalog sebagai ${kode}` };
}

export async function setDesignTemplateActive(
	id: string,
	active: boolean,
): Promise<Result> {
	return updateDesignTemplate(id, { is_active: active });
}

const PatchSchema = z
	.object({
		name: z.string().trim().min(2).max(80),
		categoryIds: z.array(z.uuid()).max(20),
		is_active: z.boolean(),
		featured: z.boolean(),
		sort: z.number().int().min(-9999).max(9999),
		kode: z.string().trim().max(12).nullable(),
	})
	.partial();

/** Ganti seluruh kategori satu frame (tabel penghubung). */
async function setKategori(id: string, ids: string[]): Promise<Result> {
	const admin = createAdminClient();
	const del = await admin
		.from("design_template_categories")
		.delete()
		.eq("template_id", id);
	if (del.error) return { ok: false, error: del.error.message };
	if (!ids.length) return { ok: true };
	const ins = await admin
		.from("design_template_categories")
		.insert(
			[...new Set(ids)].map((c) => ({ template_id: id, category_id: c })),
		);
	return ins.error ? { ok: false, error: ins.error.message } : { ok: true };
}

const NamaKategori = z
	.string()
	.trim()
	.min(1, "Nama kategori wajib diisi.")
	.max(40, "Nama kategori maksimal 40 huruf.");
const kategoriDobel = (e: { code?: string; message: string }, nama: string) =>
	e.code === "23505" ? `Kategori "${nama}" sudah ada.` : e.message;

/** Kategori baru (jenis acara) untuk chip galeri katalog; urutan = paling akhir. */
export async function createDesignCategory(raw: string): Promise<Result> {
	await requireOwnerLevel();
	const p = NamaKategori.safeParse(raw);
	if (!p.success) return { ok: false, error: p.error.issues[0].message };
	const admin = createAdminClient();
	const { data: last } = await admin
		.from("design_categories")
		.select("sort")
		.order("sort", { ascending: false })
		.limit(1)
		.maybeSingle();
	const { error } = await admin
		.from("design_categories")
		.insert({ name: p.data, sort: ((last?.sort as number) ?? 0) + 1 });
	if (error) return { ok: false, error: kategoriDobel(error, p.data) };
	revalidatePath("/design/templates");
	return { ok: true };
}

export async function renameDesignCategory(
	id: string,
	raw: string,
): Promise<Result> {
	await requireOwnerLevel();
	const p = NamaKategori.safeParse(raw);
	if (!p.success || !z.uuid().safeParse(id).success)
		return { ok: false, error: p.error?.issues[0].message ?? "Tidak valid." };
	const { error } = await createAdminClient()
		.from("design_categories")
		.update({ name: p.data })
		.eq("id", id);
	if (error) return { ok: false, error: kategoriDobel(error, p.data) };
	revalidatePath("/design/templates");
	return { ok: true };
}

/** Hapus kategori; frame-nya tetap ada, hanya lepas dari kategori ini (CASCADE). */
export async function deleteDesignCategory(id: string): Promise<Result> {
	await requireOwnerLevel();
	if (!z.uuid().safeParse(id).success)
		return { ok: false, error: "Kategori tidak ditemukan." };
	const { error } = await createAdminClient()
		.from("design_categories")
		.delete()
		.eq("id", id);
	if (error) return { ok: false, error: error.message };
	revalidatePath("/design/templates");
	return { ok: true };
}

/** Kurasi etalase: tampil/tidak, unggulan, kategori, urutan, nama. */
export async function updateDesignTemplate(
	id: string,
	raw: unknown,
): Promise<Result> {
	await requireOwnerLevel();
	if (!z.uuid().safeParse(id).success)
		return { ok: false, error: "Template tidak ditemukan." };
	const p = PatchSchema.safeParse(raw);
	if (!p.success) return { ok: false, error: p.error.issues[0].message };
	const admin = createAdminClient();
	let kode: string | null | undefined;
	if (p.data.kode !== undefined) {
		const { data: t } = await admin
			.from("design_templates")
			.select("frame_size")
			.eq("id", id)
			.maybeSingle();
		if (!t) return { ok: false, error: "Template tidak ditemukan." };
		const k = cekKode(p.data.kode, t.frame_size as string);
		if ("error" in k) return { ok: false, error: k.error };
		kode = k.kode;
	}
	const { categoryIds, ...kolom } = p.data;
	const { error } = await admin
		.from("design_templates")
		.update({
			...kolom,
			...(kode !== undefined ? { kode } : {}),
			updated_at: new Date().toISOString(),
		})
		.eq("id", id);
	if (error) return { ok: false, error: kodeDobel(error, kode ?? null) };
	if (categoryIds) {
		const c = await setKategori(id, categoryIds);
		if (!c.ok) return c;
	}
	revalidatePath("/design/templates");
	return { ok: true };
}

/**
 * Hapus template manual. Yang sudah pernah dipilih klien atau berasal dari
 * Booth tidak dihapus — cukup disembunyikan (riwayat desain tetap utuh).
 */
export async function deleteDesignTemplate(
	id: string,
): Promise<Result & { hidden?: boolean }> {
	await requireOwnerLevel();
	if (!z.uuid().safeParse(id).success)
		return { ok: false, error: "Template tidak ditemukan." };
	const admin = createAdminClient();
	const { data: t } = await admin
		.from("design_templates")
		.select("source, preview_path, preview_filled_path")
		.eq("id", id)
		.maybeSingle();
	if (!t) return { ok: false, error: "Template tidak ditemukan." };
	const { count } = await admin
		.from("design_requests")
		.select("id", { count: "exact", head: true })
		.eq("template_id", id);
	if (t.source === "booth" || (count ?? 0) > 0) {
		await admin
			.from("design_templates")
			.update({ is_active: false })
			.eq("id", id);
		revalidatePath("/design/templates");
		return { ok: true, hidden: true };
	}
	const { error } = await admin.from("design_templates").delete().eq("id", id);
	if (error) return { ok: false, error: error.message };
	const files = [t.preview_path, t.preview_filled_path].filter(
		(p): p is string => typeof p === "string" && !!p,
	);
	if (files.length) await r2Delete(files);
	revalidatePath("/design/templates");
	return { ok: true };
}

const BoothTemplate = z.object({
	id: z.uuid(),
	version: z.number().int().optional(),
	name: z.string().min(1).max(200),
	frame_size: z.enum(FRAME_SIZES),
	orientation: z.enum(["portrait", "landscape"]),
	category: z.string().max(60).nullish(),
	text_mode: z.enum(["native", "baked"]).catch("native"),
	slot_count: z.number().int().nullish(),
	text_fields: z.array(z.string().max(40)).max(20).catch([]),
	preview_url: z.url(),
	archived: z.boolean().catch(false),
});

/**
 * Tarik katalog template dari Booth (GET /api/ops/templates, papan
 * OPS-BOOTH-SYNC 2026-10-09). Booth = studio; data desain (nama, ukuran, tema,
 * mode teks, pratinjau) ikut Booth, kurasi etalase (tampil, unggulan, urutan)
 * tetap milik Ops. Template baru langsung tampil.
 */
export async function syncBoothTemplates(): Promise<
	{ ok: true; note: string } | { ok: false; error: string }
> {
	await requireOwnerLevel();
	const url = process.env.TETRA_BOOTH_URL;
	const token = process.env.TETRA_BOOTH_API_TOKEN;
	if (!url || !token)
		return { ok: false, error: "Koneksi ke Booth belum diatur." };
	let list: unknown;
	try {
		const res = await fetch(`${url.replace(/\/$/, "")}/api/ops/templates`, {
			headers: { Authorization: `Bearer ${token}` },
			cache: "no-store",
			signal: AbortSignal.timeout(15000),
		});
		if (res.status === 404)
			return {
				ok: false,
				error:
					"Katalog template Booth belum tersedia. Sesi Booth sedang menyiapkannya.",
			};
		if (!res.ok) return { ok: false, error: `Booth menjawab ${res.status}.` };
		list = ((await res.json()) as { templates?: unknown }).templates;
	} catch {
		return { ok: false, error: "Booth tidak bisa dihubungi. Coba lagi nanti." };
	}
	if (!Array.isArray(list))
		return { ok: false, error: "Format katalog Booth tidak dikenali." };

	const admin = createAdminClient();
	const now = new Date().toISOString();
	let baru = 0;
	let diperbarui = 0;
	let dilewati = 0;
	const { data: existing } = await admin
		.from("design_templates")
		.select("id, booth_layout_id")
		.eq("source", "booth");
	const byLayout = new Map(
		(existing ?? []).map((e) => [e.booth_layout_id as string, e.id as string]),
	);
	for (const raw of list) {
		const p = BoothTemplate.safeParse(raw);
		if (!p.success) {
			dilewati++;
			continue;
		}
		const t = p.data;
		const data = {
			name: t.name,
			frame_size: t.frame_size,
			orientation: t.orientation,
			category: t.category ?? null,
			text_mode: t.text_mode,
			text_fields: t.text_fields,
			slot_count: t.slot_count ?? null,
			preview_url: t.preview_url,
			booth_layout_version: t.version ?? null,
			booth_archived: t.archived,
			synced_at: now,
			updated_at: now,
		};
		const id = byLayout.get(t.id);
		if (id) {
			await admin.from("design_templates").update(data).eq("id", id);
			diperbarui++;
		} else if (!t.archived) {
			await admin
				.from("design_templates")
				.insert({ ...data, source: "booth", booth_layout_id: t.id });
			baru++;
		}
	}
	revalidatePath("/design/templates");
	return {
		ok: true,
		note: `${baru} template baru, ${diperbarui} diperbarui${dilewati ? `, ${dilewati} dilewati (format tidak cocok)` : ""}.`,
	};
}

/** "Katalog berkode sudah lengkap" (DR-088): bot boleh menyimpulkan kode salah ketik. */
export async function setKatalogKodeLengkap(on: boolean): Promise<Result> {
	await requireOwnerLevel();
	const { error } = await createAdminClient()
		.from("system_config")
		.update({ value: on, updated_at: new Date().toISOString() })
		.eq("key", "design.katalog_kode_lengkap");
	if (error) return { ok: false, error: error.message };
	revalidatePath("/design/templates");
	return { ok: true };
}
