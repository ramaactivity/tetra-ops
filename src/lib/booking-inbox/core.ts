/**
 * Booking Masuk (bot WA → Tetra Ops) — bagian murni tanpa I/O: kontrak body
 * bot, aturan upsert, dan handler endpoint dengan penyimpanan yang disuntikkan
 * (route asli memakai Supabase admin, tes memakai Map). Kontrak lengkap:
 * prompt "Booking Masuk" + WHATSAPP bot `src/lib/booking.js`.
 */
import { z } from "zod";
import { formatPhoneLocal } from "@/lib/format";

export const INBOX_STATUSES = [
	"baru",
	"diproses",
	"jadi_event",
	"dibatalkan",
] as const;
export type InboxStatus = (typeof INBOX_STATUSES)[number];

export const INBOX_STATUS_LABEL: Record<InboxStatus, string> = {
	baru: "Baru",
	diproses: "Diproses",
	jadi_event: "Jadi event",
	dibatalkan: "Dibatalkan",
};

/** Teks bebas hasil ekstraksi AI: longgar, kosong/null boleh. */
const txt = z
	.string()
	.max(300)
	.nullish()
	.transform((v) => (v?.trim() ? v.trim() : null));

/** `catatan` boleh panjang: 3 dari 5 booking aktif (2 Des) 321–538 huruf. */
const txtPanjang = z
	.string()
	.max(2000)
	.nullish()
	.transform((v) => (v?.trim() ? v.trim() : null));

export const INBOX_DATA_KEYS = [
	"nama_acara",
	/** Jenis acara dari bot (6 grup Hermes: wedding, keluarga, korporat, …). */
	"jenis",
	"instansi",
	"tanggal",
	"tanggal_iso",
	"jam",
	"lokasi",
	"maps",
	"paket",
	/** Event multi-unit: jumlah booth yang diminta klien ("2", "2 unit"). */
	"jumlah_unit",
	"jumlah_tamu",
	"pic",
	"kontak_wo",
	"instagram",
	"ukuran_frame",
	"orientasi",
	"desain_frame",
	/** Kode katalog frame "4R-07" (DR-088) — dicocokkan ke design_templates.kode. */
	"kode_frame",
	/** Permintaan ubah dari desain katalog (warna, ukuran lain) → brief.ubahan. */
	"ubahan_frame",
	"teks_frame",
	/** Form wedding: "Nama / Inisial di Frame", "Tanggal di Frame", "Hashtag". */
	"nama_frame",
	"tanggal_frame",
	"hashtag",
	/** Non-wedding: key visual acara (banner/flyer/poster referensi tema). */
	"tema",
	/** Teks: "ada" / nama file logo & elemen visual lain. */
	"logo",
	/** Jumlah pose/layout frame. */
	"pose",
	"backdrop",
	"catatan",
] as const;
export type InboxDataKey = (typeof INBOX_DATA_KEYS)[number];
export type InboxData = Partial<Record<InboxDataKey, string | null>>;

export const INBOX_DATA_LABEL: Record<InboxDataKey, string> = {
	nama_acara: "Nama acara",
	jenis: "Jenis acara",
	instansi: "Instansi",
	tanggal: "Tanggal",
	tanggal_iso: "Tanggal (ISO)",
	jam: "Jam",
	lokasi: "Lokasi",
	maps: "Maps",
	paket: "Paket",
	jumlah_unit: "Jumlah unit",
	jumlah_tamu: "Jumlah tamu",
	pic: "PIC",
	kontak_wo: "Kontak WO",
	instagram: "Instagram",
	ukuran_frame: "Ukuran frame",
	orientasi: "Orientasi",
	desain_frame: "Desain frame",
	kode_frame: "Kode frame",
	ubahan_frame: "Ubahan frame",
	teks_frame: "Teks frame",
	nama_frame: "Nama di frame",
	tanggal_frame: "Tanggal di frame",
	hashtag: "Hashtag",
	tema: "Tema / key visual",
	logo: "Logo & elemen visual",
	pose: "Jumlah pose",
	backdrop: "Backdrop",
	catatan: "Catatan",
};

/** Kolom yang dibutuhkan untuk membuat event tanpa bertanya lagi. */
export const INBOX_REQUIRED: InboxDataKey[] = [
	"nama_acara",
	"tanggal_iso",
	"jam",
	"lokasi",
	"paket",
	"pic",
	// ukuran_frame sengaja TIDAK wajib (Rama 19 Nov): harga sama untuk semua
	// ukuran selama durasinya sama — ukuran boleh menyusul.
	"backdrop",
];

/**
 * Judul kartu: nama acara, ditambah instansi kalau belum tersebut ("Acara
 * Natal · HKBP Jatisampurna"). Rama 2 Des: "Acara Natal" saja tidak jelas.
 */
export function inboxJudul(
	item: Pick<InboxRow, "client_name" | "client_wa" | "data">,
): string {
	const d = item.data ?? {};
	const acara = d.nama_acara?.trim() ?? "";
	const instansi = d.instansi?.trim() ?? "";
	if (
		acara &&
		instansi &&
		!acara.toLowerCase().includes(instansi.toLowerCase())
	)
		return `${acara} · ${instansi}`;
	return acara || instansi || inboxKlien(item);
}

/**
 * Nama klien yang selalu terisi: nama di kartu → nama klien terbaca dari bukti
 * transfer yang tertaut → nomor WA. Nama pengirim transfer sengaja tidak
 * dipakai (sering orang lain — Yeki 2 Des: transfer a.n. Kayla).
 */
export function inboxKlien(
	item: Pick<InboxRow, "client_name" | "client_wa">,
	namaDariBukti?: Array<string | null | undefined>,
): string {
	return (
		item.client_name?.trim() ||
		namaDariBukti?.find((n) => n?.trim())?.trim() ||
		(item.client_wa ? formatPhoneLocal(item.client_wa) : "") ||
		"Klien belum dikenali"
	);
}

export function missingFields(data: InboxData): InboxDataKey[] {
	return INBOX_REQUIRED.filter((k) => !data[k]?.trim());
}

const isoDate = z
	.string()
	.nullish()
	.transform((v) =>
		v && /^\d{4}-\d{2}-\d{2}$/.test(v.trim()) ? v.trim() : null,
	);

/**
 * Add-on dari chat. `harga_sepakat` = TOTAL baris yang disebut/disetujui di
 * chat (Yeki: "Break Time 3 jam Rp300.000" → 300000, qty 3); kosong = harga
 * katalog. `kutipan` boleh kalimat admin (Rama dari HP), bukan hanya klien.
 */
export const BotAddonSchema = z.object({
	nama: z.string().trim().min(1).max(120),
	jumlah: z.string().trim().max(60).nullish(),
	qty: z.number().positive().max(999).nullish(),
	harga_sepakat: z.number().int().nonnegative().max(100_000_000).nullish(),
	disetujui_oleh: z.enum(["admin", "klien"]).nullish(),
	kutipan: z.string().trim().max(1000).nullish(),
});
export type InboxAddon = z.output<typeof BotAddonSchema>;

const addonKey = (a: Pick<InboxAddon, "nama">) =>
	a.nama.trim().toLowerCase().replace(/\s+/g, " ");
const sameAddon = (a: InboxAddon, b: InboxAddon) =>
	(a.jumlah ?? null) === (b.jumlah ?? null) &&
	(a.qty ?? null) === (b.qty ?? null) &&
	(a.harga_sepakat ?? null) === (b.harga_sepakat ?? null);

/** Gabung per nama add-on: kiriman baru menggantikan yang lama dengan nama sama. */
export function mergeAddons(
	prev: InboxAddon[] | null | undefined,
	incoming: InboxAddon[] | null | undefined,
): InboxAddon[] {
	const out = [...(prev ?? [])];
	for (const a of incoming ?? []) {
		const i = out.findIndex((x) => addonKey(x) === addonKey(a));
		if (i >= 0) out[i] = a;
		else out.push(a);
	}
	return out;
}

/** Add-on kiriman ini yang baru / berubah dibanding isi kartu. */
export function changedAddons(
	prev: InboxAddon[] | null | undefined,
	incoming: InboxAddon[] | null | undefined,
): InboxAddon[] {
	return (incoming ?? []).filter((a) => {
		const old = (prev ?? []).find((x) => addonKey(x) === addonKey(a));
		return !old || !sameAddon(old, a);
	});
}

export const BotBookingSchema = z.object({
	external_id: z.string().trim().min(3).max(200),
	wa_jid: z.string().trim().min(3).max(200),
	client_wa: z
		.string()
		.nullish()
		.transform((v) => v?.replace(/\D/g, "") || null),
	client_name: txt,
	sumber: z.enum(["bukti-transfer", "admin"]).nullish(),
	dp_dilaporkan_at: z.iso.datetime({ offset: true }).nullish(),
	bukti_url: z.url().max(1000).nullish(),
	/** Tidak dikirim = pertahankan nilai lama (bot hanya mengirim yang terisi). */
	lengkap: z.boolean().nullish(),
	/**
	 * Klien yang SUDAH punya event (dari /api/bot/klien): kiriman ditempel ke
	 * kartu milik event itu (dibuat berstatus jadi_event kalau belum ada), lalu
	 * diproses aturan isi-otomatis / usulan (src/lib/events/bot-updates.ts).
	 */
	event_id: z.uuid().nullish(),
	/** Bukti untuk owner: {kunci data: "cuplikan chat klien"}. */
	sumber_kutipan: z.record(z.string(), z.string().max(1000)).nullish(),
	/** Add-on dari chat (terpisah dari `data`). Tidak dikirim = tetap. */
	addons: z.array(BotAddonSchema).max(20).nullish(),
	/** Yang chat WO/vendor (bukan klien acaranya) → semua isian jadi usulan owner. */
	hanya_usulan: z.boolean().nullish(),
	data: z
		.object(
			Object.fromEntries(
				INBOX_DATA_KEYS.map((k) => [
					k,
					k === "tanggal_iso" ? isoDate : k === "catatan" ? txtPanjang : txt,
				]),
			) as Record<InboxDataKey, typeof txt>,
		)
		.partial()
		// Kolom tak dikenal dari bot dibuang, bukan ditolak.
		.strip()
		.default({}),
});
export type BotBookingInput = z.output<typeof BotBookingSchema>;

export type InboxRow = {
	id: string;
	/** Ditempel ke booking web (kontrak kode_web): disembunyikan & Buat Event dikunci selama booking web terbuka. */
	client_booking_id?: string | null;
	external_id: string;
	wa_jid: string;
	client_wa: string | null;
	client_name: string | null;
	sumber: string | null;
	dp_dilaporkan_at: string | null;
	bukti_url: string | null;
	data: InboxData;
	addons: InboxAddon[];
	lengkap: boolean;
	status: InboxStatus;
	event_id: string | null;
	berubah_setelah_event: boolean;
	created_at: string;
	updated_at: string;
};

type Writable = Omit<InboxRow, "id" | "created_at" | "updated_at">;

/** Isian dari dokumen resmi (quotation/invoice) — hanya mengisi yang kosong. */
export type InboxFill = {
	data: InboxData;
	client_wa?: string | null;
	client_name?: string | null;
};

const filled = (v: unknown) =>
	typeof v === "string" ? v.trim() !== "" : v != null;

/** Kolom yang masih kosong di `data` diisi dari `fill`; yang terisi tidak disentuh. */
export function fillEmpty(data: InboxData, fill: InboxData): InboxData {
	const out = { ...data };
	for (const k of INBOX_DATA_KEYS)
		if (!filled(out[k]) && filled(fill[k])) out[k] = fill[k];
	return out;
}

/**
 * Aturan upsert (record = per external_id, atau record klien yang cocok):
 *  - belum ada → insert status `baru`
 *  - `dibatalkan` → abaikan (status tetap)
 *  - lainnya → MERGE: kolom yang null/tidak dikirim bot tidak menimpa isi lama
 *    (bot hanya mengirim yang terisi); status dipertahankan
 *  - `jadi_event` → sama + tandai berubah_setelah_event bila isinya memang
 *    beda; event TIDAK disentuh
 *  - `fill` (dokumen resmi klien) mengisi kolom yang masih kosong sesudahnya
 */
export function planUpsert(
	existing: InboxRow | null,
	body: BotBookingInput,
	fill?: InboxFill | null,
):
	| { action: "insert"; row: Writable }
	| { action: "update"; patch: Partial<Writable> }
	| { action: "ignore" } {
	const incoming = Object.fromEntries(
		Object.entries(body.data).filter(([, v]) => filled(v)),
	) as InboxData;
	const top = {
		client_wa: body.client_wa ?? null,
		client_name: body.client_name ?? null,
		sumber: body.sumber ?? null,
		dp_dilaporkan_at: body.dp_dilaporkan_at ?? null,
		bukti_url: body.bukti_url ?? null,
	};
	if (!existing) {
		return {
			action: "insert",
			row: {
				external_id: body.external_id,
				wa_jid: body.wa_jid,
				...top,
				client_wa: top.client_wa ?? fill?.client_wa ?? null,
				client_name: top.client_name ?? fill?.client_name ?? null,
				data: fillEmpty(incoming, fill?.data ?? {}),
				addons: body.addons ?? [],
				lengkap: body.lengkap ?? false,
				status: "baru",
				event_id: null,
				berubah_setelah_event: false,
			},
		};
	}
	if (existing.status === "dibatalkan") return { action: "ignore" };
	const data = fillEmpty(
		{ ...(existing.data ?? {}), ...incoming },
		fill?.data ?? {},
	);
	const patch: Partial<Writable> = {
		wa_jid: body.wa_jid,
		client_wa: top.client_wa ?? existing.client_wa ?? fill?.client_wa ?? null,
		client_name:
			top.client_name ?? existing.client_name ?? fill?.client_name ?? null,
		sumber: top.sumber ?? existing.sumber,
		dp_dilaporkan_at: top.dp_dilaporkan_at ?? existing.dp_dilaporkan_at,
		bukti_url: top.bukti_url ?? existing.bukti_url,
		data,
		addons: mergeAddons(existing.addons, body.addons),
		lengkap: body.lengkap ?? existing.lengkap,
	};
	if (existing.status === "jadi_event") {
		const changed =
			!sameData(existing.data, data) ||
			changedAddons(existing.addons, body.addons).length > 0;
		patch.berubah_setelah_event = existing.berubah_setelah_event || changed;
	}
	return { action: "update", patch };
}

/**
 * Bot membuat external_id baru tiap tahap (`wa:<jid>:<mulai>`). Record klien
 * yang sudah ada (jid / nomor sama) dipakai lagi: tanggal sama menang; kalau
 * salah satu belum bertanggal, record yang masih terbuka. `rows` urut terbaru.
 */
export function pickClientMatch(
	rows: InboxRow[],
	tanggalIso: string | null | undefined,
): InboxRow | null {
	const live = rows.filter((r) => r.status !== "dibatalkan");
	return (
		(tanggalIso
			? live.find((r) => r.data?.tanggal_iso === tanggalIso)
			: undefined) ??
		live.find(
			(r) =>
				(r.status === "baru" || r.status === "diproses") &&
				(!tanggalIso || !r.data?.tanggal_iso),
		) ??
		null
	);
}

function sameData(a: InboxData, b: InboxData): boolean {
	return INBOX_DATA_KEYS.every((k) => (a[k] ?? null) === (b[k] ?? null));
}

/** Penyimpanan yang disuntikkan ke handler (Supabase di route, Map di tes). */
export type InboxStore = {
	findByExternalId(externalId: string): Promise<InboxRow | null>;
	/** Kartu milik event ini (jadi_event), kalau ada. */
	findByEventId?(eventId: string): Promise<InboxRow | null>;
	/** Record klien yang sama (wa_jid atau 9 digit nomor), terbaru dulu. */
	findForClient?(q: {
		wa_jid: string;
		client_wa: string | null;
	}): Promise<InboxRow[]>;
	/** Isian dari quotation/invoice klien ini (null = tak ada dokumen). */
	docFill?(q: {
		wa_jid: string;
		client_wa: string | null;
		tanggal_iso: string | null;
	}): Promise<InboxFill | null>;
	insert(row: Writable): Promise<InboxRow>;
	update(id: string, patch: Partial<Writable>): Promise<InboxRow>;
};

export type BotBookingResponse = {
	status: number;
	body:
		| { id: string; status: InboxStatus; event_id: string | null; url: string }
		| { error: string; issues?: unknown };
	/** Isian yang dikirim bot kali ini (yang terisi saja) + kutipannya. */
	kiriman?: InboxData;
	/** Add-on yang baru / berubah dibanding kartu. */
	kirimanAddons?: InboxAddon[];
	/** Tidak ada yang diisi otomatis ke event (pengirim WO/vendor). */
	hanyaUsulan?: boolean;
	kutipan?: Record<string, string> | null;
};

export async function handleBotBooking(params: {
	authorized: boolean;
	json: unknown;
	store: InboxStore;
	appUrl: string;
}): Promise<BotBookingResponse> {
	if (!params.authorized) {
		return { status: 401, body: { error: "Unauthorized" } };
	}
	const parsed = BotBookingSchema.safeParse(params.json);
	if (!parsed.success) {
		return {
			status: 400,
			body: { error: "Body tidak valid", issues: parsed.error.issues },
		};
	}
	const body = parsed.data;
	const { store } = params;
	const byExternal = await store.findByExternalId(body.external_id);
	const existing = body.event_id
		? ((await store.findByEventId?.(body.event_id)) ?? null)
		: (byExternal ??
			pickClientMatch(
				(await store.findForClient?.({
					wa_jid: body.wa_jid,
					client_wa: body.client_wa ?? null,
				})) ?? [],
				body.data.tanggal_iso,
			));
	// Kartu event: isian dokumen tidak dipakai (event sudah punya datanya).
	const fill = body.event_id
		? null
		: ((await store.docFill?.({
				wa_jid: body.wa_jid,
				client_wa: body.client_wa ?? existing?.client_wa ?? null,
				tanggal_iso:
					body.data.tanggal_iso ?? existing?.data?.tanggal_iso ?? null,
			})) ?? null);
	const plan = planUpsert(existing, body, fill);
	const row =
		plan.action === "insert"
			? await params.store.insert(
					body.event_id
						? {
								...plan.row,
								// external_id sudah dipakai kartu lain → kartu event dapat id sendiri.
								external_id: byExternal
									? `${body.external_id}:ev:${body.event_id.slice(0, 8)}`
									: body.external_id,
								status: "jadi_event",
								event_id: body.event_id,
							}
						: plan.row,
				)
			: plan.action === "update" && existing
				? await params.store.update(existing.id, plan.patch)
				: (existing as InboxRow);
	return {
		status: 200,
		body: {
			id: row.id,
			status: row.status,
			event_id: row.event_id,
			url: `${params.appUrl.replace(/\/$/, "")}/operations/booking-masuk/${row.id}`,
		},
		// Hanya yang BARU dibanding isi kartu: bot sering mengirim ulang seluruh
		// data terkumpul; yang sudah ada tidak boleh jadi usulan ulang ke event.
		kiriman: Object.fromEntries(
			Object.entries(body.data).filter(
				([k, v]) =>
					filled(v) && (existing?.data?.[k as InboxDataKey] ?? null) !== v,
			),
		) as InboxData,
		kirimanAddons: changedAddons(existing?.addons, body.addons),
		hanyaUsulan: body.hanya_usulan === true,
		kutipan: body.sumber_kutipan ?? null,
	};
}
