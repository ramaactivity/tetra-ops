import { normalKode } from "./template-name";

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

/** Kunci data bot yang dipetakan ke desain frame (kontrak hermes-90, DR-088). */
export const FRAME_BOT_KEYS = [
	"desain_frame",
	"kode_frame",
	"ubahan_frame",
	"nama_frame",
	"teks_frame",
	"tanggal_frame",
	"hashtag",
	"tema",
	"logo",
	"pose",
] as const;
export type FrameBotData = Partial<
	Record<(typeof FRAME_BOT_KEYS)[number], string | null>
>;

const BOT_MODE: Record<string, FrameMode> = {
	"template katalog": "template",
	custom: "custom",
	"desain sendiri": "upload",
};

const potong = (k: BriefKey, v: string) => v.trim().slice(0, BRIEF_FIELDS[k]);

/**
 * Data bot → desain frame. desain_frame hanya 3 nilai baku; nilai lain jadi
 * catatan. Kode tanpa desain_frame → template. Kode 2R dengan pesanan 4R sah
 * (desainer menyesuaikan). Kode tak ada di katalog → catatan + peringatan,
 * mode template turun jadi belum dipilih (owner memilih).
 */
export function frameDesignFromBot(
	d: FrameBotData,
	templates: Pick<TemplateOption, "id" | "kode">[],
): { design: FrameDesign | null; peringatan: string | null } {
	const t = (k: keyof FrameBotData) => d[k]?.trim() || "";
	const kodeRaw = t("kode_frame");
	const kode = normalKode(kodeRaw);
	const tpl = kode ? templates.find((x) => x.kode === kode) : undefined;
	const catatan: string[] = [];
	let mode: FrameMode | null =
		BOT_MODE[t("desain_frame").toLowerCase()] ?? null;
	if (t("desain_frame") && !mode)
		catatan.push(`Desain frame: ${t("desain_frame")}`);
	if (!mode && kodeRaw) mode = "template";
	let peringatan: string | null = null;
	if (kodeRaw && !tpl) {
		catatan.push(`Kode ${kode ?? kodeRaw} (tidak ada di katalog)`);
		peringatan = `Kode frame ${kode ?? kodeRaw} tidak ada di katalog — pilih templatenya manual.`;
		if (mode === "template") mode = null;
	}
	if (mode === "upload" && tpl) catatan.push(`Kode disebut: ${kode}`);
	if (t("logo")) catatan.push(`Logo & elemen visual: ${t("logo")}`);
	if (t("pose")) catatan.push(`Jumlah pose: ${t("pose")}`);
	const brief: FrameDesign["brief"] = {};
	const isi = (k: BriefKey, v: string) => {
		if (v) brief[k] = potong(k, v);
	};
	isi("teks_frame", t("nama_frame"));
	isi("subjudul", t("teks_frame"));
	isi("tanggal_frame", t("tanggal_frame"));
	isi("hashtag", t("hashtag"));
	isi("tema", t("tema"));
	isi("ubahan", t("ubahan_frame"));
	isi("catatan", catatan.join("\n"));
	const design: FrameDesign = {
		mode,
		template_id: mode !== "upload" ? (tpl?.id ?? null) : null,
		brief,
	};
	return { design: frameDesignKosong(design) ? null : design, peringatan };
}

/**
 * Info dari chat ke desain yang sudah ada: isian kosong diisi, isian berbeda
 * TIDAK ditimpa — dicatat di catatan untuk desainer. Mode: kosong → dari chat;
 * template → custom kalau chat bilang custom (ada ubahan); upload tetap.
 */
export function gabungDesainChat(
	cur: FrameDesign,
	baru: FrameDesign,
	tanggal: string,
): FrameDesign & { berubah: boolean } {
	const brief: FrameDesign["brief"] = { ...cur.brief };
	const beda: string[] = [];
	for (const k of BRIEF_KEYS) {
		const v = baru.brief[k];
		if (!v || k === "catatan") continue;
		if (!brief[k]) brief[k] = v;
		else if (brief[k]?.trim().toLowerCase() !== v.trim().toLowerCase())
			beda.push(`${BRIEF_LABEL[k]}: ${v}`);
	}
	const tambahan = [
		...beda,
		...(baru.brief.catatan ?? "")
			.split("\n")
			.filter((l) => l && !(cur.brief.catatan ?? "").includes(l)),
	];
	const judul = `Dari chat ${tanggal}:`;
	// Chat kedua di hari yang sama → menyambung di bawah judul yang sama.
	const judulTerakhir = (cur.brief.catatan ?? "")
		.split("\n")
		.filter((l) => l.startsWith("Dari chat "))
		.at(-1);
	if (tambahan.length)
		brief.catatan = potong(
			"catatan",
			[
				cur.brief.catatan,
				judulTerakhir === judul ? null : judul,
				...tambahan.map((l) => `- ${l}`),
			]
				.filter(Boolean)
				.join("\n"),
		);
	const mode =
		cur.mode === "upload"
			? cur.mode
			: !cur.mode
				? baru.mode
				: cur.mode === "template" && baru.mode === "custom"
					? "custom"
					: cur.mode;
	const template_id =
		cur.template_id ?? (mode !== "upload" ? baru.template_id : null);
	const out = { mode, template_id, brief };
	return {
		...out,
		berubah:
			JSON.stringify(out) !==
			JSON.stringify({
				mode: cur.mode,
				template_id: cur.template_id,
				brief: cur.brief,
			}),
	};
}

export const BRIEF_LABEL: Record<BriefKey, string> = {
	teks_frame: "Nama di frame",
	subjudul: "Teks lain di frame",
	tanggal_frame: "Tanggal di frame",
	hashtag: "Hashtag",
	tema: "Tema",
	warna: "Warna",
	ubahan: "Ubahan dari katalog",
	catatan: "Catatan",
};
