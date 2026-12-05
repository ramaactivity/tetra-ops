/**
 * Desain frame dari form booking (DR-088 tahap 2) → design_requests spot 1.
 * Kunci brief = kunci portal klien (portal-design BriefSchema) + `ubahan`
 * (permintaan ubah dari katalog: warna, ukuran lain). `teks_frame`/`subjudul`
 * = teks yang DICETAK; keterangan bebas hanya di `catatan`/`ubahan`.
 */

export const FRAME_MODES = ["template", "custom", "upload"] as const;
export type FrameMode = (typeof FRAME_MODES)[number];

export const FRAME_MODE_LABEL: Record<FrameMode, string> = {
	template: "Template katalog",
	custom: "Custom",
	upload: "Desain sendiri",
};

/** Kunci brief + batas panjang (sama dengan portal; `ubahan` baru). */
export const BRIEF_FIELDS = {
	teks_frame: 160,
	subjudul: 80,
	tanggal_frame: 60,
	hashtag: 60,
	tema: 120,
	warna: 120,
	ubahan: 500,
	catatan: 1000,
} as const;
export type BriefKey = keyof typeof BRIEF_FIELDS;
export const BRIEF_KEYS = Object.keys(BRIEF_FIELDS) as BriefKey[];

export type TemplateOption = {
	id: string;
	kode: string | null;
	name: string;
	frame_size: string;
};

export type FrameDesign = {
	mode: FrameMode | null;
	template_id: string | null;
	brief: Partial<Record<BriefKey, string>>;
};

export type FrameDesignDefaults = FrameDesign & {
	/** Desainer sudah mulai (stage ≠ brief) → form hanya menampilkan. */
	locked: boolean;
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Isian form → desain. undefined = bagian desain tidak dikirim (pemanggil
 * lain updateBookingCore) → design_requests tidak disentuh.
 */
export function parseFrameForm(
	fd: FormData,
):
	| { ok: true; design: FrameDesign | undefined }
	| { ok: false; error: string } {
	if (!fd.has("desain_mode")) return { ok: true, design: undefined };
	const raw = String(fd.get("desain_mode") ?? "");
	const mode = (FRAME_MODES as readonly string[]).includes(raw)
		? (raw as FrameMode)
		: null;
	const tid = String(fd.get("desain_template_id") ?? "").trim();
	const template_id = mode !== "upload" && UUID.test(tid) ? tid : null;
	if (mode === "template" && !template_id)
		return { ok: false, error: "Pilih template katalognya dulu." };
	const brief: FrameDesign["brief"] = {};
	for (const k of BRIEF_KEYS) {
		const v = String(fd.get(`desain_${k}`) ?? "").trim();
		if (v.length > BRIEF_FIELDS[k])
			return { ok: false, error: `Isian desain "${k}" terlalu panjang.` };
		if (v) brief[k] = v;
	}
	return { ok: true, design: { mode, template_id, brief } };
}

export const frameDesignKosong = (d: FrameDesign) =>
	!d.mode && !d.template_id && Object.keys(d.brief).length === 0;

/** Brief lama + isian form: kunci form menang, kosong = dihapus, kunci lain tetap. */
export function gabungBrief(
	lama: Record<string, unknown> | null,
	baru: FrameDesign["brief"],
): Record<string, string> {
	const out: Record<string, string> = {};
	for (const [k, v] of Object.entries(lama ?? {}))
		if (typeof v === "string" && v && !(BRIEF_KEYS as string[]).includes(k))
			out[k] = v;
	for (const k of BRIEF_KEYS) if (baru[k]) out[k] = baru[k] as string;
	return out;
}
