"use server";

import { randomInt } from "node:crypto";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createInvoiceFromQuotation } from "@/lib/actions/documents";
import { createEventFolderInternal } from "@/lib/actions/drive";
import { ensureVendorContact } from "@/lib/actions/vendors";
import { ensureVenue } from "@/lib/actions/venues";
import { getCurrentUser } from "@/lib/auth/get-user";
import { emitBoothEvent } from "@/lib/booth-sync";
import { todayWIB } from "@/lib/dates";
import { simpanDesainFrame } from "@/lib/design/frame-design-server";
import { parseFrameForm } from "@/lib/design/frame-form";
import { pindahkanReferensiInbox } from "@/lib/design/referensi-bot";
import {
	getOrCreateInvoice,
	linkInvoiceToEvent,
	syncDocClientsFromEvent,
	syncDocNumbersFromEvent,
} from "@/lib/documents/invoice";
import { BILL_TO_MODES } from "@/lib/documents/types";
import { isDriveConfigured } from "@/lib/drive/client";
import { computeLifecycleStatus } from "@/lib/event-status";
import { addonLabel, addonQty } from "@/lib/events/addon-label";
import { parseExtraPics } from "@/lib/events/extra-pics";
import {
	type PackageLike,
	packageFitsFrame,
	packageNeedsFrame,
	pendingPackageLabel,
	resolvePackage,
} from "@/lib/events/frame-package";
import { parseInstagram } from "@/lib/events/instagram";
import { isFlashdiskAddon } from "@/lib/events/souvenir";
import {
	backdropUsage,
	eventSpots,
	type SpotSource,
	unitCountOf,
	windowsOverlap,
} from "@/lib/events/spots";
import { INFO_MENYUSUL, infoMenyusulAktif } from "@/lib/events/tbc";
import { rapikanNomor, SERVICE_TYPE_LABELS } from "@/lib/format";
import { postApprovedDrafts } from "@/lib/payment-drafts/server";
import { hargaDurasi } from "@/lib/pricing/paket";
import { releasePromoForEvent } from "@/lib/promo";
import {
	formatScheduleInline,
	parseSegments,
	segmentsEnvelope,
	trimTime,
	validateSegments,
} from "@/lib/schedule/segments";
import { createClient } from "@/lib/supabase/server";
import { tgEscape } from "@/lib/telegram/client";
import { dateLabel, rp } from "@/lib/telegram/digest";
import {
	notifyTelegramBookingCreated,
	notifyTelegramEventDeleted,
	notifyTelegramEventUpdated,
} from "@/lib/telegram/notify";

const CHANNELS = ["direct", "vendor", "relasi"] as const;
const SERVICE_TYPES = [
	"photobooth_classic",
	"videobooth_360",
	"magazine_combo",
	"magazine_box_only",
	"photostage_only",
	"photostage_combo",
	"guest_cam",
	"mingle",
	"mingle_file",
] as const;
const FRAME_SIZES = ["2R", "4R", "polaroid", "none"] as const;

const optionalString = (max: number) =>
	z
		.string()
		.trim()
		.max(max)
		.optional()
		.or(z.literal(""))
		.transform((v) => (v ? v : null));

const BookingInputSchema = z.object({
	channel: z.enum(CHANNELS),
	client_name: z.string().trim().min(2, "Minimal 2 karakter").max(120),
	client_org: optionalString(120),
	event_title: optionalString(120),
	// undefined = kunci tidak dikirim (pemanggil lama) → kolom tidak disentuh.
	client_instagram: z
		.string()
		.max(400)
		.optional()
		.transform((v) => (v === undefined ? undefined : parseInstagram(v))),
	// Izin foto ditampilkan Tetra: "yes" | "no" | "" (belum ditanya). undefined = tidak dikirim.
	photo_consent: z
		.enum(["yes", "no", ""])
		.optional()
		.transform((v) =>
			v === undefined
				? undefined
				: v === "yes"
					? true
					: v === "no"
						? false
						: null,
		),
	// Info klien/acara yang ditandai menyusul: "klien,nama_acara". undefined = tidak dikirim.
	info_menyusul: z
		.string()
		.max(200)
		.optional()
		.transform((v) =>
			v === undefined
				? undefined
				: v.split(",").filter((k) => k in INFO_MENYUSUL),
		),
	// Nama orang di pihak klien (pemilik acara). undefined = tidak dikirim.
	klien_name: z
		.string()
		.trim()
		.max(120)
		.optional()
		.transform((v) => (v === undefined ? undefined : v || null)),
	// WA pemilik acara bila beda dari pembooking (client_wa). undefined = tidak dikirim.
	klien_wa: z
		.string()
		.trim()
		.max(20, "Nomor WA terlalu panjang")
		.refine((v) => v === "" || v.replace(/\D/g, "").length >= 9, {
			message: "Nomor WA terlalu pendek",
		})
		.optional()
		.transform((v) => (v === undefined ? undefined : rapikanNomor(v))),
	client_wa: z
		.string()
		.trim()
		.min(8, "Nomor WA terlalu pendek")
		.max(20, "Nomor WA terlalu panjang")
		.transform(rapikanNomor),
	service_type: z.enum(SERVICE_TYPES),
	package_id: z
		.string()
		.uuid()
		.optional()
		.or(z.literal(""))
		.transform((v) => (v ? v : null)),
	// TBC ("menyusul") = empty string from form → null di DB. Allow karena
	// klien sering kasih booking sebelum pasti frame size.
	frame_size: z
		.enum(FRAME_SIZES)
		.optional()
		.or(z.literal(""))
		.transform((v) => (v ? v : null)),
	// Paket sementara saat ukuran belum pasti: yang disepakati cuma DURASI-nya.
	// package_id tetap kosong sampai ukurannya dipastikan — lihat
	// lib/events/frame-package.ts. Harga per durasi sama untuk semua ukuran,
	// jadi nominal booking tidak berubah saat paket dikunci nanti.
	/** Jumlah unit/spot photobooth di event ini (1–3). */
	unit_count: z.coerce.number().int().min(1).max(3).catch(1),
	/** Override spot ≥2: [{spot, frame_size, backdrop_id}] (JSON string). */
	spots: z
		.string()
		.nullish()
		.transform((raw, ctx) => {
			if (!raw) return [] as SpotOverride[];
			try {
				const arr = JSON.parse(raw) as SpotOverride[];
				if (!Array.isArray(arr)) throw new Error();
				return arr
					.filter(
						(x) => Number.isInteger(x?.spot) && x.spot >= 2 && x.spot <= 3,
					)
					.map((x) => ({
						spot: x.spot,
						frame_size:
							x.frame_size &&
							["2R", "4R", "polaroid", "none"].includes(x.frame_size)
								? x.frame_size
								: null,
						backdrop_id:
							typeof x.backdrop_id === "string" && x.backdrop_id
								? x.backdrop_id
								: null,
					}));
			} catch {
				ctx.addIssue({ code: "custom", message: "Data spot tidak valid" });
				return z.NEVER;
			}
		}),
	pending_package_hours: z.coerce
		.number()
		.int()
		.min(1)
		.max(24)
		.optional()
		.nullable()
		.or(z.literal(""))
		.transform((v) => (v === "" || v === undefined ? null : v)),
	event_category: z.string().trim().min(2, "Minimal 2 karakter").max(60),
	// Tanggal tetap WAJIB walau klien belum memastikan — kolom ini kunci
	// partisi cron status, availability, guard bentrok crew, freeze cutoff, dan
	// semua KPI. Yang boleh "menyusul" cuma KEPASTIANNYA, ditandai flag di
	// bawah; owner mengisi tanggal perkiraan supaya mesin tetap bekerja.
	event_date: z.iso.date("Format tanggal tidak valid"),
	event_date_is_estimate: z.coerce.boolean(),
	// Tenggat pelunasan (H-n dari tanggal acara). Kosong → server isi H-1.
	due_date: z
		.string()
		.trim()
		.optional()
		.or(z.literal(""))
		.transform((v) => (v ? v : null))
		.refine((v) => v === null || /^\d{4}-\d{2}-\d{2}$/.test(v), {
			message: "Format tanggal tidak valid",
		}),
	// TBC waktu — empty = null di DB. Setup/end auto-fill dari start, jadi
	// kalau start TBC, ketiganya umumnya TBC juga (UI yang enforce konsistensi).
	setup_time: z
		.string()
		.regex(/^\d{2}:\d{2}$/, "Format waktu HH:MM")
		.optional()
		.or(z.literal(""))
		.transform((v) => (v ? v : null)),
	start_time: z
		.string()
		.regex(/^\d{2}:\d{2}$/, "Format waktu HH:MM")
		.optional()
		.or(z.literal(""))
		.transform((v) => (v ? v : null)),
	end_time: z
		.string()
		.regex(/^\d{2}:\d{2}$/, "Format waktu HH:MM")
		.optional()
		.or(z.literal(""))
		.transform((v) => (v ? v : null)),
	// Acara dengan JEDA — JSON array window aktif per-sesi. "" / <2 sesi = null
	// (satu blok biasa). Validasi urutan (tak boleh tumpang tindih) di sini juga.
	session_segments: z
		.string()
		.optional()
		.or(z.literal(""))
		.transform((v, ctx) => {
			const parsed = parseSegments(v ?? "");
			if (!parsed || parsed.length < 2) return null;
			const val = validateSegments(parsed);
			if (!val.ok) {
				ctx.addIssue({ code: "custom", message: val.error });
				return z.NEVER;
			}
			return val.segments;
		}),
	booker_name: optionalString(120),
	// TBC lokasi — klien sering booking sebelum tahu tempatnya. NULL = menyusul,
	// konvensi sama dengan start_time/frame_size.
	venue_name: optionalString(120),
	// Ruangan/ballroom di dalam venue. undefined = tidak dikirim.
	venue_room: z
		.string()
		.trim()
		.max(120)
		.optional()
		.transform((v) => (v === undefined ? undefined : v || null)),
	venue_address: optionalString(255),
	venue_city: optionalString(60),
	venue_province: optionalString(60),
	google_maps_url: optionalString(500),
	// Channel-specific referrer fields (optional; required by UI based on channel)
	vendor_name: optionalString(120),
	vendor_pic_name: optionalString(120),
	vendor_contact: optionalString(60).transform((v) => v && rapikanNomor(v)),
	// New commission model (see migration 20260520_vendor_commission_mode.sql)
	vendor_commission_mode: z
		.enum(["commission", "upfront_cut"])
		.optional()
		.nullable()
		.or(z.literal(""))
		.transform((v) => (v === "" || v === undefined ? null : v)),
	vendor_commission_value_type: z
		.enum(["percent", "flat"])
		.optional()
		.nullable()
		.or(z.literal(""))
		.transform((v) => (v === "" || v === undefined ? null : v)),
	vendor_commission_value: z.coerce
		.number()
		.min(0)
		.max(999_999_999.99)
		.optional()
		.nullable(),
	// Legacy fields kept for back-compat — populated automatically from
	// the new fields above when applicable (see buildEventPayload).
	vendor_commission_rate: z.coerce
		.number()
		.min(0)
		.max(100)
		.optional()
		.nullable(),
	vendor_commission_amount: z.coerce
		.number()
		.int()
		.min(0)
		.optional()
		.nullable(),
	referrer_user_id: z
		.string()
		.uuid()
		.optional()
		.or(z.literal(""))
		.transform((v) => (v ? v : null)),
	referrer_type: z
		.enum(["owner", "crew", "external"])
		.optional()
		.nullable()
		.or(z.literal(""))
		.transform((v) => (v === "" || v === undefined ? null : v)),
	referrer_commission: z.coerce.number().int().min(0).optional().nullable(),
	// Komisi sales Tetra — berlaku di semua channel (lihat buildEventPayload)
	sales_user_id: z
		.string()
		.uuid()
		.optional()
		.or(z.literal(""))
		.transform((v) => (v ? v : null)),
	direct_sales_commission: z.coerce.number().int().min(0).optional().nullable(),
	// PIC at venue
	pic_name: optionalString(120),
	pic_wa: optionalString(20).transform((v) => v && rapikanNomor(v)),
	/** PIC cadangan [{name, wa}] (JSON string) — lihat lib/events/extra-pics. */
	extra_pics: z.string().nullish().transform(parseExtraPics),
	/** "Ditujukan kepada" dokumen; "" = tidak diubah. */
	bill_to_mode: z
		.enum(BILL_TO_MODES)
		.or(z.literal(""))
		.nullish()
		.transform((v) => v || null),
	// Customization (new model — backdrop master)
	backdrop_id: z
		.string()
		.uuid()
		.optional()
		.or(z.literal(""))
		.transform((v) => (v ? v : null)),
	vendor_decor_markup: z.coerce
		.number()
		.int()
		.min(0, "Tidak boleh negatif")
		.default(0),
	include_flashdisk_pouch: z.coerce.boolean(),
	// Kenang-kenangan gratis untuk klien (DR-105). undefined = tidak dikirim → kolom tidak disentuh.
	souvenir_keychain_qty: z.coerce.number().int().min(0).max(99).optional(),
	souvenir_magnet_qty: z.coerce.number().int().min(0).max(99).optional(),
	/** Booth v0.9: id desain kartu QR Guest Cam ("" = belum dipilih). */
	guest_card_design: z
		.string()
		.regex(/^[a-z0-9_-]{0,30}$/)
		.transform((v) => v || null)
		.optional(),
	// Financial
	base_price: z.coerce.number().int().min(0, "Tidak boleh negatif").default(0),
	discount_amount: z.coerce
		.number()
		.int()
		.min(0, "Tidak boleh negatif")
		.default(0),
	gross_up_pph_amount: z.coerce
		.number()
		.int()
		.min(0, "Tidak boleh negatif")
		.default(0),
	discount_type: z
		.enum([
			"promo",
			"loyalty",
			"relasi",
			"kartu_nama",
			"owner_override",
			"package_deal",
			"other",
		])
		.optional()
		.or(z.literal(""))
		.transform((v) => (v ? v : null)),
	// 2.000: catatan dari chat klien (bot) ditambahkan ke sini; 500 membuat isi
	// otomatis gagal "Invalid input" (Shella 4 Des: catatan 514 + catatan lama).
	crew_notes: optionalString(2000),
});

export type BookingInput = z.infer<typeof BookingInputSchema>;

type BookingErrors = Partial<Record<keyof BookingInput | "_form", string[]>>;

export type BookingFormState =
	| {
			errors?: BookingErrors;
			values?: Record<string, string>;
	  }
	| {
			ok: true;
			projectId: string;
			isUpdate?: boolean;
			/** Terisi kalau booking lahir dari quotation → invoice ikut dibuat. */
			invoiceId?: string;
	  }
	| undefined;

const FORM_KEYS = [
	"channel",
	"client_name",
	"client_org",
	"event_title",
	"client_instagram",
	"photo_consent",
	"klien_name",
	"klien_wa",
	"info_menyusul",
	"souvenir_keychain_qty",
	"souvenir_magnet_qty",
	"client_wa",
	"service_type",
	"package_id",
	"pending_package_hours",
	"frame_size",
	"event_category",
	"event_date",
	"due_date",
	"setup_time",
	"start_time",
	"end_time",
	"session_segments",
	"booker_name",
	"venue_name",
	"venue_room",
	"venue_address",
	"venue_city",
	"venue_province",
	"google_maps_url",
	"vendor_name",
	"vendor_pic_name",
	"vendor_contact",
	"vendor_commission_mode",
	"vendor_commission_value_type",
	"vendor_commission_value",
	"vendor_commission_rate",
	"vendor_commission_amount",
	"referrer_user_id",
	"referrer_type",
	"referrer_commission",
	"sales_user_id",
	"direct_sales_commission",
	"pic_name",
	"pic_wa",
	"extra_pics",
	"bill_to_mode",
	"backdrop_id",
	"unit_count",
	"spots",
	"vendor_decor_markup",
	"guest_card_design",
	"base_price",
	"discount_amount",
	"gross_up_pph_amount",
	"discount_type",
	"crew_notes",
] as const;

function parseFormData(formData: FormData) {
	// Coalesce null → "" so optional-string schemas (which accept "" via
	// .or(z.literal("")) but not null) never fail when a conditional UI
	// section is hidden and its hidden inputs aren't rendered. Without this,
	// e.g. channel=vendor leaves referrer_user_id absent → formData.get returns
	// null → schema rejects.
	const raw = Object.fromEntries(
		FORM_KEYS.map((k) => {
			const v = formData.get(k);
			return [k, v == null ? "" : v];
		}),
	);
	return BookingInputSchema.safeParse({
		...raw,
		client_instagram: formData.has("client_instagram")
			? raw.client_instagram
			: undefined,
		klien_wa: formData.has("klien_wa") ? raw.klien_wa : undefined,
		klien_name: formData.has("klien_name") ? raw.klien_name : undefined,
		souvenir_keychain_qty: formData.has("souvenir_keychain_qty")
			? raw.souvenir_keychain_qty
			: undefined,
		souvenir_magnet_qty: formData.has("souvenir_magnet_qty")
			? raw.souvenir_magnet_qty
			: undefined,
		info_menyusul: formData.has("info_menyusul")
			? String(formData.get("info_menyusul"))
			: undefined,
		venue_room: formData.has("venue_room") ? raw.venue_room : undefined,
		photo_consent: formData.has("photo_consent")
			? raw.photo_consent
			: undefined,
		include_flashdisk_pouch: formData.get("include_flashdisk_pouch") === "on",
		event_date_is_estimate: formData.get("event_date_is_estimate") === "on",
	});
}

function snapshotValues(formData: FormData): Record<string, string> {
	return {
		...Object.fromEntries(
			FORM_KEYS.map((k) => [k, String(formData.get(k) ?? "")]),
		),
		include_flashdisk_pouch:
			formData.get("include_flashdisk_pouch") === "on" ? "on" : "",
		event_date_is_estimate:
			formData.get("event_date_is_estimate") === "on" ? "on" : "",
	};
}

/** yyyy-MM-dd ± n hari (tanpa zona waktu). */
function shiftDate(iso: string, n: number): string {
	const d = new Date(`${iso}T00:00:00Z`);
	d.setUTCDate(d.getUTCDate() + n);
	return d.toISOString().slice(0, 10);
}

function generateProjectId(eventDateISO: string): string {
	const compact = eventDateISO.replaceAll("-", "");
	const suffix = randomInt(1000, 10000);
	return `PRJ-${compact}-${suffix}`;
}

async function requireOwnerLevel() {
	const user = await getCurrentUser();
	if (!user) throw new Error("Unauthorized");
	if (user.profile.role !== "super_admin" && user.profile.role !== "owner") {
		throw new Error("Forbidden — owner-level only");
	}
	return user;
}

const AddonInputSchema = z.array(
	z.object({
		addon_id: z.uuid(),
		quantity: z.coerce.number().int().positive().max(99),
		/** Harga kesepakatan (owner) — kosong = harga master. */
		unit_price: z.coerce.number().int().min(1).max(100_000_000).optional(),
	}),
);

function parseAddonsJson(formData: FormData) {
	const raw = formData.get("addons_json");
	if (!raw || typeof raw !== "string" || raw === "") return [];
	try {
		return AddonInputSchema.parse(JSON.parse(raw));
	} catch {
		return [];
	}
}

const BonusInputSchema = z.array(
	z.object({
		addon_id: z.uuid(),
		quantity: z.coerce.number().int().positive().max(99),
		notes: z.string().trim().max(200).optional().nullable(),
	}),
);

function parseBonusesJson(formData: FormData) {
	const raw = formData.get("bonuses_json");
	if (!raw || typeof raw !== "string" || raw === "") return [];
	try {
		return BonusInputSchema.parse(JSON.parse(raw));
	} catch {
		return [];
	}
}

async function snapshotAddons(
	supabase: Awaited<ReturnType<typeof createClient>>,
	raw: Array<{ addon_id: string; quantity: number; unit_price?: number }>,
): Promise<{
	rows: Array<{
		addon_id: string;
		quantity: number;
		unit_price: number;
		total_price: number;
	}>;
	total: number;
	/** Add-on flashdisk ikut dipilih (DR-105) → event dapat flashdisk. */
	flashdisk: boolean;
}> {
	if (raw.length === 0) return { rows: [], total: 0, flashdisk: false };
	const ids = raw.map((r) => r.addon_id);
	const { data } = await supabase
		.from("addons")
		.select("id, price, name")
		.in("id", ids);
	const priceMap = new Map(
		(data ?? []).map((a) => [a.id as string, Number(a.price)]),
	);
	const fdIds = new Set(
		(data ?? []).filter((a) => isFlashdiskAddon(a.name)).map((a) => a.id),
	);
	const rows = raw
		// Add-on harus ada di master; harga kesepakatan (owner) menang atas
		// harga master.
		.filter((r) => priceMap.has(r.addon_id))
		.map((r) => {
			const unit_price = r.unit_price ?? priceMap.get(r.addon_id) ?? 0;
			return {
				addon_id: r.addon_id,
				quantity: r.quantity,
				unit_price,
				total_price: unit_price * r.quantity,
			};
		})
		.filter((r) => r.unit_price > 0);
	const total = rows.reduce((sum, r) => sum + r.total_price, 0);
	return { rows, total, flashdisk: rows.some((r) => fdIds.has(r.addon_id)) };
}

/** Spot ≥2 bisa beda ukuran frame & backdrop dari spot 1 (kolom event). */
type SpotOverride = {
	spot: number;
	frame_size: string | null;
	backdrop_id: string | null;
};

/**
 * Event multi-spot: backdrop yang sama di beberapa spot butuh pcs fisik
 * sebanyak itu (backdrops.stock_qty, diatur di master backdrop).
 */
async function checkBackdropStock(
	supabase: Awaited<ReturnType<typeof createClient>>,
	input: BookingInput,
	/** Event yang sedang diedit — dikecualikan dari hitungan event lain. */
	eventId?: string,
): Promise<string | null> {
	// Pemakaian di event ini sendiri (semua spot).
	const used = backdropUsage({
		unit_count: input.unit_count,
		backdrop_id: input.backdrop_id,
		spots: input.spots,
	});
	if (used.size === 0) return null;

	// Event lain di tanggal & jam yang bentrok memakai backdrop fisik yang
	// sama → ikut dihitung (barang yang sama tidak bisa di dua venue).
	let othersQ = supabase
		.from("events")
		.select(
			"project_id, client_name, setup_time, start_time, end_time, backdrop_id, unit_count, spots",
		)
		.eq("event_date", input.event_date)
		.neq("status", "cancelled")
		.is("deleted_at", null);
	if (eventId) othersQ = othersQ.neq("id", eventId);
	const { data: others } = await othersQ;
	const clash = (others ?? []).filter((o) =>
		windowsOverlap(o, {
			setup_time: input.setup_time,
			start_time: input.start_time,
			end_time: input.end_time,
		}),
	);

	const { data } = await supabase
		.from("backdrops")
		.select("id, name, type, stock_qty")
		.in("id", [...used.keys()]);
	for (const b of data ?? []) {
		// Dekorasi dari klien / vendor bukan barang Tetra — tidak dibatasi pcs.
		// Banner cetak dibuat per acara — juga tidak dibatasi pcs.
		if (
			b.type === "client_provided" ||
			b.type === "vendor_decor" ||
			b.type === "cetak_banner"
		)
			continue;
		const stock = Number(b.stock_qty ?? 1);
		const mine = used.get(b.id as string) ?? 0;
		if (mine > stock)
			return `Backdrop ${b.name} cuma ${stock} pcs — tidak bisa dipakai di ${mine} spot sekaligus. Pilih warna lain untuk spot berikutnya, atau tambah jumlah pcs di master Backdrop.`;
		const takenBy = clash.filter((o) => backdropUsage(o).has(b.id as string));
		const taken = takenBy.reduce(
			(n, o) => n + (backdropUsage(o).get(b.id as string) ?? 0),
			0,
		);
		if (mine + taken > stock) {
			const who = takenBy
				.map((o) => `${o.client_name} (${o.project_id})`)
				.join(", ");
			return `Backdrop ${b.name} (${stock} pcs) sudah dipakai di jam yang bentrok: ${who}. Pilih warna lain, geser jamnya, atau tambah jumlah pcs di master Backdrop.`;
		}
	}
	return null;
}

async function resolveBasePrice(
	supabase: Awaited<ReturnType<typeof createClient>>,
	input: BookingInput,
): Promise<number> {
	// Explicit base_price wins (user override, edit case)
	if (input.base_price > 0) return input.base_price;
	// Snapshot from selected package
	if (input.package_id) {
		const { data: pkg } = await supabase
			.from("packages")
			.select("base_price")
			.eq("id", input.package_id)
			.maybeSingle();
		if (pkg?.base_price)
			return (pkg.base_price as number) * (input.unit_count ?? 1);
	}
	// Paket sementara (durasi saja): harga durasi itu dari pricelist — aturan
	// yang sama dengan wizard & quotation (hargaDurasi).
	if (input.pending_package_hours) {
		const { data: pkgs } = await supabase
			.from("packages")
			.select("category, frame_size, duration_hours, base_price")
			.eq("category", input.service_type)
			.eq("duration_hours", input.pending_package_hours)
			.is("deleted_at", null)
			.eq("is_active", true);
		const harga = hargaDurasi(
			pkgs ?? [],
			input.service_type,
			input.pending_package_hours,
		);
		if (harga !== null) return harga * (input.unit_count ?? 1);
	}
	return 0;
}

/**
 * Gerbang "frame size ↔ paket": data event tidak boleh menyimpan paket
 * ber-ukuran sementara ukurannya sendiri belum pasti, dan tidak boleh
 * menyimpan paket yang ukurannya berbeda dari frame size event.
 *
 * Sekaligus MENORMALKAN input:
 *   • ukuran sudah pasti + durasi sementara → ditukar jadi paket konkret
 *   • paket konkret terpilih                → durasi sementara dibuang
 *
 * Dipanggil server-side supaya bug ini tidak bisa lolos lewat form lama,
 * import, atau siapa pun yang mem-POST manual.
 */
type PackageSelection = {
	package_id: string | null;
	pending_package_hours: number | null;
	/** undefined = jangan sentuh kolomnya (mis. nama custom hasil import). */
	custom_package_name?: string | null;
};

async function resolvePackageSelection(
	supabase: Awaited<ReturnType<typeof createClient>>,
	input: BookingInput,
): Promise<
	{ ok: true; value: PackageSelection } | { ok: false; errors: BookingErrors }
> {
	const serviceLabel = SERVICE_TYPE_LABELS[input.service_type] ?? null;

	if (input.package_id) {
		const { data: pkgRow } = await supabase
			.from("packages")
			.select("id, name, category, frame_size, duration_hours, base_price")
			.eq("id", input.package_id)
			.maybeSingle();
		if (!pkgRow) {
			return {
				ok: false,
				errors: { package_id: ["Paket tidak ditemukan — pilih ulang."] },
			};
		}
		const pkg = pkgRow as PackageLike;
		if (packageNeedsFrame(pkg) && !input.frame_size) {
			return {
				ok: false,
				errors: {
					frame_size: [
						`Paket "${pkg.name}" khusus ukuran ${pkg.frame_size}, tapi frame size event masih menyusul. Tanyakan ukurannya ke klien, atau pilih paket berdasarkan durasi saja (${pkg.duration_hours} jam).`,
					],
				},
			};
		}
		if (!packageFitsFrame(pkg.frame_size, input.frame_size)) {
			return {
				ok: false,
				errors: {
					package_id: [
						`Paket "${pkg.name}" untuk ukuran ${pkg.frame_size}, sedangkan frame size event ${input.frame_size}. Samakan dulu — inilah yang bikin salah cetak.`,
					],
				},
			};
		}
		// Paket konkret menang: durasi sementara tidak boleh ikut tersimpan.
		return {
			ok: true,
			value: {
				package_id: pkg.id,
				pending_package_hours: null,
				custom_package_name: null,
			},
		};
	}

	if (input.pending_package_hours) {
		const { data: pkgs } = await supabase
			.from("packages")
			.select("id, name, category, frame_size, duration_hours, base_price")
			.eq("category", input.service_type)
			.eq("duration_hours", input.pending_package_hours)
			.is("deleted_at", null)
			.eq("is_active", true);
		const candidates = (pkgs ?? []) as PackageLike[];
		if (candidates.length === 0) {
			return {
				ok: false,
				errors: {
					pending_package_hours: [
						`Tidak ada paket ${input.pending_package_hours} jam di ${serviceLabel ?? input.service_type}.`,
					],
				},
			};
		}
		// Ukuran sudah pasti → kunci paketnya sekarang juga. Owner tidak perlu
		// ingat untuk kembali menukar (dan tidak bisa lupa).
		const exact = resolvePackage(
			candidates,
			input.service_type,
			input.pending_package_hours,
			input.frame_size,
		);
		if (input.frame_size && exact) {
			return {
				ok: true,
				value: {
					package_id: exact.id,
					pending_package_hours: null,
					custom_package_name: null,
				},
			};
		}
		return {
			ok: true,
			value: {
				package_id: null,
				pending_package_hours: input.pending_package_hours,
				custom_package_name: pendingPackageLabel(
					serviceLabel,
					input.pending_package_hours,
				),
			},
		};
	}

	// Booking custom (tanpa paket & tanpa durasi) — nama custom dibiarkan
	// apa adanya; itu milik jalur import/legacy, bukan urusan gerbang ini.
	return {
		ok: true,
		value: { package_id: null, pending_package_hours: null },
	};
}

function computeGrandTotal({
	base_price,
	addons_total,
	discount_amount,
	gross_up_pph_amount,
}: {
	base_price: number;
	addons_total: number;
	discount_amount: number;
	gross_up_pph_amount: number;
}): number {
	return Math.max(
		0,
		base_price + addons_total - discount_amount + gross_up_pph_amount,
	);
}

/**
 * Compute the rupiah amount vendor takes from each event (modelled as a
 * commission expense in Tetra's books, regardless of cash-flow direction).
 *
 * - commission + percent: grand_total × value / 100 (rounded to integer rp)
 * - commission + flat:    value as-is (rounded)
 * - upfront_cut + percent: base_price × value / 100 — a percentage the vendor
 *                          deducts off the package base price (e.g. 10% per
 *                          event). Percent is off base_price, not grand_total,
 *                          to match the "potong dari harga paket" wording in
 *                          the UI (addons/discount/gross-up are Tetra's).
 * - upfront_cut + flat:    value as-is — the fixed rupiah vendor deducts
 *                          from the payment flow (e.g. 500K per event for
 *                          Partner Organizer). Accounting equivalent to a
 *                          flat commission: revenue = grand_total, expense
 *                          = vendor_cut, net cash to Tetra = grand_total -
 *                          vendor_cut. Cash-flow direction (vendor → Tetra
 *                          for upfront_cut vs Tetra → vendor for
 *                          commission) doesn't affect the journal entry.
 *
 * Returns 0 for non-vendor channels or when value is missing.
 */
function computeVendorCommissionAmount(
	input: BookingInput,
	grandTotal: number,
	basePrice: number,
): number {
	if (input.channel !== "vendor") return 0;
	const mode = input.vendor_commission_mode ?? "commission";
	const value = input.vendor_commission_value ?? 0;
	const valueType = input.vendor_commission_value_type ?? "percent";
	if (mode === "upfront_cut") {
		// Potongan langsung — percent is off the package base price, flat is as-is.
		return valueType === "percent"
			? Math.round((basePrice * value) / 100)
			: Math.round(value);
	}
	if (valueType === "percent") {
		return Math.round((grandTotal * value) / 100);
	}
	// commission + flat
	return Math.round(value);
}

function buildEventPayload(
	input: BookingInput,
	basePrice: number,
	addonsTotal: number,
	backdropContribution: number,
	vendorContactId: string | null,
	// Hasil gerbang frame↔paket (resolvePackageSelection) — bukan input mentah,
	// supaya paket & ukuran yang tersimpan dijamin tidak saling bertentangan.
	selection: PackageSelection,
	// Pembayaran yang SUDAH masuk (untuk kasus edit). Saat edit booking,
	// remaining_balance harus = grand_total − total_paid, BUKAN reset ke
	// grand_total (yang membuang progres DP). createBooking pakai default 0.
	existingTotalPaid = 0,
) {
	const effectiveAddonsTotal = addonsTotal + backdropContribution;
	// Acara dengan jeda: rentang keseluruhan diturunkan dari sesi (authoritative).
	const scheduleEnvelope = input.session_segments
		? segmentsEnvelope(input.session_segments)
		: null;
	const grandTotal = computeGrandTotal({
		base_price: basePrice,
		addons_total: effectiveAddonsTotal,
		discount_amount: input.discount_amount,
		gross_up_pph_amount: input.gross_up_pph_amount,
	});

	// Commission snapshot fields (mode, type, value) and computed amount.
	// These default to commission/percent/0 when channel=vendor without
	// explicit form values — preserves behavior for callers that haven't
	// migrated to the new mode-aware UI yet.
	const vendorMode =
		input.channel === "vendor"
			? (input.vendor_commission_mode ?? "commission")
			: null;
	const vendorValueType =
		input.channel === "vendor"
			? (input.vendor_commission_value_type ?? "percent")
			: null;
	const vendorValue =
		input.channel === "vendor" ? (input.vendor_commission_value ?? 0) : null;
	const computedCommissionAmount = computeVendorCommissionAmount(
		input,
		grandTotal,
		basePrice,
	);
	// Tagihan efektif: potongan langsung (upfront_cut) dipotong vendor dari
	// payment flow, jadi kas yang ditunggu = grand_total − potongan ("Tetra
	// terima"). remaining_balance harus lawan angka ini, bukan grand_total —
	// kalau tidak, event vendor tak pernah bisa lunas. Mirror
	// recalculate_event_payment_status (migration 20260712).
	const billableTotal = Math.max(
		0,
		grandTotal - (vendorMode === "upfront_cut" ? computedCommissionAmount : 0),
	);

	return {
		channel: input.channel,
		client_name: input.client_name,
		client_org: input.client_org,
		event_title: input.event_title,
		...(input.client_instagram !== undefined
			? {
					client_instagram: input.client_instagram.length
						? input.client_instagram
						: null,
				}
			: {}),
		...(input.klien_wa !== undefined
			? { klien_wa: input.klien_wa || null }
			: {}),
		...(input.klien_name !== undefined ? { klien_name: input.klien_name } : {}),
		// Tanda menyusul yang kolomnya sudah terisi dibuang saat simpan.
		...(input.info_menyusul !== undefined
			? {
					info_menyusul: infoMenyusulAktif(input).length
						? infoMenyusulAktif(input)
						: null,
				}
			: {}),
		...(input.photo_consent !== undefined
			? { photo_consent: input.photo_consent }
			: {}),
		client_wa: input.client_wa,
		service_type: input.service_type,
		package_id: selection.package_id,
		// Paket sementara: durasi sudah disepakati, ukuran menyusul. Namanya
		// ikut ditulis ke custom_package_name supaya semua pembaca lama (PDF,
		// daftar event, halaman crew) menampilkan "2 Jam · ukuran menyusul"
		// alih-alih "—" tanpa perlu tahu kolom baru ini.
		pending_package_hours: selection.pending_package_hours,
		...(selection.custom_package_name !== undefined
			? { custom_package_name: selection.custom_package_name }
			: {}),
		// Custom booking (tanpa paket): simpan harga manual ke custom_package_price
		// supaya konsisten — downstream (settle/PDF/preview) pakai
		// custom_package_price ?? base_price.
		custom_package_price: selection.package_id ? null : basePrice,
		frame_size: input.frame_size,
		event_category: input.event_category,
		event_date: input.event_date,
		event_date_is_estimate: input.event_date_is_estimate,
		// Satu sumber tenggat pelunasan untuk Billing, invoice & agent reminder.
		due_date: input.due_date ?? shiftDate(input.event_date, -1),
		setup_time: input.setup_time,
		// Acara dengan jeda: start/end = envelope (mulai sesi pertama → selesai
		// sesi terakhir) supaya semua pembaca lama tetap benar. Server yang
		// authoritative — hitung ulang dari segmen, jangan percaya client.
		start_time: scheduleEnvelope?.start ?? input.start_time,
		end_time: scheduleEnvelope?.end ?? input.end_time,
		session_segments: input.session_segments,
		booker_name: input.booker_name,
		venue_name: input.venue_name,
		...(input.venue_room !== undefined ? { venue_room: input.venue_room } : {}),
		venue_address: input.venue_address,
		venue_city: input.venue_city,
		venue_province: input.venue_province,
		google_maps_url: input.google_maps_url,
		// Channel referrer
		vendor_name: input.channel === "vendor" ? input.vendor_name : null,
		vendor_pic_name: input.channel === "vendor" ? input.vendor_pic_name : null,
		vendor_contact: input.channel === "vendor" ? input.vendor_contact : null,
		// New commission model — see computeVendorCommissionAmount above.
		vendor_commission_mode: vendorMode,
		vendor_commission_value_type: vendorValueType,
		vendor_commission_value: vendorValue,
		vendor_commission_amount:
			input.channel === "vendor" ? computedCommissionAmount : null,
		// Legacy field: only fill when mode=commission + type=percent so old
		// readers still see a sane % rate. Otherwise null — old readers
		// gracefully fall back to vendor_commission_amount or skip.
		vendor_commission_rate:
			input.channel === "vendor" &&
			vendorMode === "commission" &&
			vendorValueType === "percent"
				? vendorValue
				: null,
		// Vendor master FK — set when channel=vendor AND we successfully
		// upserted/found the contacts row. Source of truth for vendor;
		// vendor_name etc. above retained as snapshot for back-compat.
		vendor_contact_id: input.channel === "vendor" ? vendorContactId : null,
		referrer_user_id:
			input.channel === "relasi" ? input.referrer_user_id : null,
		referrer_type: input.channel === "relasi" ? input.referrer_type : null,
		referrer_commission:
			input.channel === "relasi" ? input.referrer_commission : null,
		// Komisi sales Tetra — TIDAK terikat channel: event vendor/relasi pun
		// sales/admin yang closing tetap dapat komisinya sendiri, di luar komisi
		// mitra. (Dulu dinolkan untuk non-direct → komisi yang diisi saat settle
		// ikut terhapus kalau bookingnya di-edit setelah reopen.)
		sales_user_id: input.sales_user_id ?? null,
		// Komisi sales tentatif & tidak wajib: tanpa penerima → nol. Kalau tidak
		// dinolkan, angka default form nyangkut di event tanpa payee dan ikut
		// jadi beban 5-301 saat settle padahal tidak ada yang menerimanya.
		direct_sales_commission: input.sales_user_id
			? (input.direct_sales_commission ?? 0)
			: 0,
		// PIC at venue
		pic_name: input.pic_name,
		pic_wa: input.pic_wa,
		extra_pics: input.extra_pics,
		// Tagih ke vendor hanya bermakna untuk event vendor.
		...(input.bill_to_mode
			? {
					bill_to_mode:
						input.bill_to_mode === "auto" ||
						(input.bill_to_mode === "vendor" && input.channel !== "vendor")
							? null
							: input.bill_to_mode,
				}
			: {}),
		backdrop_id: input.backdrop_id,
		unit_count: input.unit_count,
		// Hanya spot yang benar-benar dipakai.
		spots: input.spots.filter((x) => x.spot <= input.unit_count),
		vendor_decor_markup: input.vendor_decor_markup,
		guest_card_design: input.guest_card_design ?? null,
		// Legacy columns retained on the events table for back-compat with
		// historical data; new bookings populate them with neutral defaults.
		backdrop_source: "basic_tetra",
		backdrop_color: null,
		include_flashdisk_pouch: input.include_flashdisk_pouch,
		...(input.souvenir_keychain_qty !== undefined
			? { souvenir_keychain_qty: input.souvenir_keychain_qty }
			: {}),
		...(input.souvenir_magnet_qty !== undefined
			? { souvenir_magnet_qty: input.souvenir_magnet_qty }
			: {}),
		base_price: basePrice,
		// addons_total = add-on + backdrop (komponen revenue; dipakai settle_event
		// & grand_total — sengaja TIDAK diubah agar mesin settlement stabil).
		// Backdrop dipisah ke kolomnya sendiri supaya laporan bisa pecah:
		//   add-on murni = addons_total − backdrop_rental_total.
		addons_total: effectiveAddonsTotal,
		backdrop_rental_total: backdropContribution,
		discount_amount: input.discount_amount,
		discount_type: input.discount_amount > 0 ? input.discount_type : null,
		gross_up_pph_amount: input.gross_up_pph_amount,
		grand_total: grandTotal,
		remaining_balance: Math.max(0, billableTotal - existingTotalPaid),
		crew_notes: input.crew_notes,
	};
}

type AddonQtyRow = { addon_id: string; quantity: number };

/**
 * Diff snapshot event lama vs payload baru → baris-baris perubahan (HTML
 * Telegram, sudah di-escape) untuk notifyTelegramEventUpdated. Hanya field
 * yang berarti buat owner: tanggal, jam, lokasi, paket, backdrop, add-on,
 * bonus, kategori, frame, klien, PIC venue, dan grand total.
 */
async function buildBookingChangeLines(
	supabase: Awaited<ReturnType<typeof createClient>>,
	before: {
		client_name: string | null;
		event_date: string;
		event_date_is_estimate: boolean | null;
		setup_time: string | null;
		start_time: string | null;
		end_time: string | null;
		session_segments: unknown;
		venue_name: string | null;
		venue_city: string | null;
		package_id: string | null;
		pending_package_hours?: number | null;
		backdrop_id: string | null;
		frame_size: string | null;
		event_category: string | null;
		pic_name: string | null;
		grand_total: number | null;
		unit_count?: number | null;
		spots?: unknown;
	},
	after: ReturnType<typeof buildEventPayload>,
	addonDiff: {
		oldAddons: AddonQtyRow[];
		newAddons: AddonQtyRow[];
		oldBonuses: AddonQtyRow[];
		newBonuses: AddonQtyRow[];
	},
): Promise<string[]> {
	const lines: string[] = [];
	const arrow = (a: string, b: string) => `${a} → <b>${b}</b>`;

	if (before.event_date !== after.event_date) {
		lines.push(
			`📅 Tanggal: ${arrow(dateLabel(before.event_date, true), dateLabel(after.event_date, true))}`,
		);
	} else if (
		Boolean(before.event_date_is_estimate) !== after.event_date_is_estimate
	) {
		lines.push(
			after.event_date_is_estimate
				? "📅 Tanggal ditandai jadi perkiraan (TBC)"
				: "📅 Tanggal dikonfirmasi — bukan perkiraan lagi",
		);
	}

	const oldSched = formatScheduleInline(
		before.start_time,
		before.end_time,
		parseSegments(before.session_segments),
	);
	const newSched = formatScheduleInline(
		after.start_time,
		after.end_time,
		after.session_segments,
	);
	if (oldSched !== newSched) {
		lines.push(
			`⏰ Jam: ${arrow(tgEscape(oldSched || "TBC"), tgEscape(newSched || "TBC"))}`,
		);
	}
	const oldSetup = trimTime(before.setup_time);
	const newSetup = trimTime(after.setup_time);
	if (oldSetup !== newSetup) {
		lines.push(`🛠 Setup: ${arrow(oldSetup || "TBC", newSetup || "TBC")}`);
	}

	const place = (name: string | null, city: string | null) =>
		[name, city].filter(Boolean).join(", ");
	const oldPlace = place(before.venue_name, before.venue_city);
	const newPlace = place(after.venue_name, after.venue_city);
	if (oldPlace !== newPlace) {
		lines.push(
			`📍 Lokasi: ${arrow(tgEscape(oldPlace || "TBC"), tgEscape(newPlace || "TBC"))}`,
		);
	}

	const pendingBefore = before.pending_package_hours ?? null;
	const pendingAfter = after.pending_package_hours ?? null;
	if (
		(before.package_id ?? null) !== (after.package_id ?? null) ||
		pendingBefore !== pendingAfter
	) {
		const ids = [before.package_id, after.package_id].filter((v): v is string =>
			Boolean(v),
		);
		const { data: pkgs } = await supabase
			.from("packages")
			.select("id, name")
			.in("id", ids);
		// Paket sementara harus terbaca apa adanya di grup — "Custom (tanpa
		// paket)" menyembunyikan justru fakta yang perlu dikejar owner.
		const pkgName = (pid: string | null, pendingHours: number | null) =>
			pid
				? (((pkgs ?? []).find((p) => p.id === pid)?.name as string) ?? "?")
				: pendingHours
					? `${pendingHours} jam · ukuran menyusul`
					: "Custom (tanpa paket)";
		lines.push(
			`📦 Paket: ${arrow(
				tgEscape(pkgName(before.package_id, pendingBefore)),
				tgEscape(pkgName(after.package_id, pendingAfter)),
			)}`,
		);
	}

	if ((before.backdrop_id ?? null) !== (after.backdrop_id ?? null)) {
		const ids = [before.backdrop_id, after.backdrop_id].filter(
			(v): v is string => Boolean(v),
		);
		const { data: bgs } = await supabase
			.from("backdrops")
			.select("id, name")
			.in("id", ids);
		const bgName = (bid: string | null) =>
			bid
				? (((bgs ?? []).find((b) => b.id === bid)?.name as string) ?? "?")
				: "Tanpa backdrop";
		lines.push(
			`🖼 Backdrop: ${arrow(tgEscape(bgName(before.backdrop_id)), tgEscape(bgName(after.backdrop_id)))}`,
		);
	}

	// Add-on & bonus: bandingkan qty per addon_id, sebut nama barangnya.
	const diffQty = async (
		oldRows: AddonQtyRow[],
		newRows: AddonQtyRow[],
		bonus = false,
	): Promise<string[]> => {
		const oldMap = new Map(oldRows.map((r) => [r.addon_id, r.quantity]));
		const newMap = new Map(newRows.map((r) => [r.addon_id, r.quantity]));
		const allIds = [...new Set([...oldMap.keys(), ...newMap.keys()])];
		const changedIds = allIds.filter(
			(aid) => (oldMap.get(aid) ?? 0) !== (newMap.get(aid) ?? 0),
		);
		if (changedIds.length === 0) return [];
		const { data: addons } = await supabase
			.from("addons")
			.select("id, name, unit")
			.in("id", changedIds);
		const addonOf = (aid: string) => {
			const a = (addons ?? []).find((x) => x.id === aid);
			return {
				name: (a?.name as string) ?? "Add-on",
				unit: (a?.unit as string | null) ?? null,
			};
		};
		// Jumlah ditulis sama seperti yang dibaca crew (addon-label): bonus per pcs.
		const qtyOf = (aid: string, q: number) =>
			addonQty(q, addonOf(aid), bonus) || `${q}×`;
		return changedIds.map((aid) => {
			const o = oldMap.get(aid) ?? 0;
			const n = newMap.get(aid) ?? 0;
			if (o === 0) return `+${tgEscape(addonLabel(n, addonOf(aid), bonus))}`;
			if (n === 0) return `−${tgEscape(addonOf(aid).name)}`;
			return `${tgEscape(addonOf(aid).name)} ${tgEscape(qtyOf(aid, o))} → ${tgEscape(qtyOf(aid, n))}`;
		});
	};
	const addonParts = await diffQty(addonDiff.oldAddons, addonDiff.newAddons);
	if (addonParts.length > 0) lines.push(`➕ Add-on: ${addonParts.join(", ")}`);
	const bonusParts = await diffQty(
		addonDiff.oldBonuses,
		addonDiff.newBonuses,
		true,
	);
	if (bonusParts.length > 0) lines.push(`🎁 Bonus: ${bonusParts.join(", ")}`);

	if ((before.event_category ?? "") !== after.event_category) {
		lines.push(
			`🏷 Kategori: ${arrow(tgEscape(before.event_category ?? "-"), tgEscape(after.event_category))}`,
		);
	}
	if ((before.frame_size ?? null) !== (after.frame_size ?? null)) {
		lines.push(
			`📐 Frame: ${arrow(before.frame_size ?? "TBC", after.frame_size ?? "TBC")}`,
		);
	}
	// Event multi-unit: jumlah booth & frame/backdrop spot ≥2.
	const unitsBefore = unitCountOf(before);
	if (unitsBefore !== after.unit_count) {
		lines.push(
			`🎪 Unit: ${arrow(String(unitsBefore), `${after.unit_count} unit`)}`,
		);
	}
	const spotKey = (ev: SpotSource) =>
		JSON.stringify(
			eventSpots(ev)
				.slice(1)
				.map((sp) => [sp.frame_size, sp.backdrop_id]),
		);
	if (
		unitsBefore === after.unit_count &&
		after.unit_count > 1 &&
		spotKey({ ...before, unit_count: unitsBefore }) !== spotKey(after)
	) {
		lines.push("🎪 Frame/backdrop spot 2+ diubah");
	}
	if ((before.client_name ?? "") !== after.client_name) {
		lines.push(
			`👤 Nama klien: ${arrow(tgEscape(before.client_name ?? "-"), tgEscape(after.client_name))}`,
		);
	}
	if ((before.pic_name ?? null) !== (after.pic_name ?? null)) {
		lines.push(
			`👤 PIC venue: ${arrow(tgEscape(before.pic_name ?? "-"), tgEscape(after.pic_name ?? "-"))}`,
		);
	}

	const oldTotal = Number(before.grand_total ?? 0);
	if (oldTotal !== after.grand_total) {
		lines.push(`💰 Total: ${arrow(rp(oldTotal), rp(after.grand_total))}`);
	}

	return lines;
}

async function resolveBackdropContribution(
	supabase: Awaited<ReturnType<typeof createClient>>,
	input: BookingInput,
): Promise<number> {
	let rental = 0;
	if (input.backdrop_id) {
		const { data: bg } = await supabase
			.from("backdrops")
			.select("type, rental_price")
			.eq("id", input.backdrop_id)
			.maybeSingle();
		if (bg && bg.type === "rental_owned") rental = Number(bg.rental_price ?? 0);
	}
	// Spot 2/3 dengan backdrop sewa premium ikut ditagih.
	const spotIds = input.spots
		.filter((x) => x.spot <= input.unit_count && x.backdrop_id)
		.map((x) => x.backdrop_id as string);
	if (spotIds.length > 0) {
		const { data: bgs } = await supabase
			.from("backdrops")
			.select("id, type, rental_price")
			.in("id", spotIds);
		for (const id of spotIds) {
			const b = (bgs ?? []).find((x) => x.id === id);
			if (b?.type === "rental_owned") rental += Number(b.rental_price ?? 0);
		}
	}
	return rental + (input.vendor_decor_markup ?? 0);
}

export async function createBooking(
	_prev: BookingFormState,
	formData: FormData,
): Promise<BookingFormState> {
	const me = await requireOwnerLevel();

	const parsed = parseFormData(formData);
	if (!parsed.success) {
		return {
			errors: parsed.error.flatten().fieldErrors as BookingErrors,
			values: snapshotValues(formData),
		};
	}
	const frame = parseFrameForm(formData);
	if (!frame.ok)
		return {
			errors: { _form: [`Desain frame: ${frame.error}`] },
			values: snapshotValues(formData),
		};

	const supabase = await createClient();
	// Gerbang frame↔paket dulu, sebelum apa pun disimpan: paket ber-ukuran +
	// frame size "menyusul" adalah kombinasi yang tidak boleh ada.
	const selection = await resolvePackageSelection(supabase, parsed.data);
	if (!selection.ok) {
		return { errors: selection.errors, values: snapshotValues(formData) };
	}
	const backdropErr = await checkBackdropStock(supabase, parsed.data);
	if (backdropErr) {
		return {
			errors: { backdrop_id: [backdropErr] },
			values: snapshotValues(formData),
		};
	}
	const basePrice = await resolveBasePrice(supabase, parsed.data);
	const addonsRaw = parseAddonsJson(formData);
	const {
		rows: addonRows,
		total: addonsTotal,
		flashdisk: flashdiskAddon,
	} = await snapshotAddons(supabase, addonsRaw);
	// DR-105: beli add-on flashdisk = event dapat flashdisk (rekap, stok, crew
	// membaca include_flashdisk_pouch). Booking lama tetap dari isian form.
	if (flashdiskAddon) parsed.data.include_flashdisk_pouch = true;
	const backdropContribution = await resolveBackdropContribution(
		supabase,
		parsed.data,
	);
	const projectId = generateProjectId(parsed.data.event_date);

	// Status is date-driven from the start: a future booking is "upcoming",
	// a same-day booking "in_progress", a back-dated one "awaiting_settlement".
	// The daily status-transition cron keeps it in sync afterwards.
	const todayISO = todayWIB();
	const initialStatus = computeLifecycleStatus(
		parsed.data.event_date,
		todayISO,
	);

	// Resolve vendor master FK — upsert contacts(type='vendor') if user
	// typed a new vendor name in the free-text combobox. No-op for
	// non-vendor channels.
	let vendorContactId: string | null = null;
	if (parsed.data.channel === "vendor" && parsed.data.vendor_name) {
		vendorContactId = await ensureVendorContact({
			name: parsed.data.vendor_name,
			pic_name: parsed.data.vendor_pic_name,
			pic_contact: parsed.data.vendor_contact,
			commission_mode: parsed.data.vendor_commission_mode,
			commission_value_type: parsed.data.vendor_commission_value_type,
			commission_value: parsed.data.vendor_commission_value,
		});
	}

	// Master venue — sama polanya dengan vendor: yang sudah ada dipakai ulang,
	// yang baru dibuat otomatis, dan kolom yang masih kosong di master ikut
	// terisi dari booking ini.
	const venueId = await ensureVenue({
		name: parsed.data.venue_name ?? "",
		address: parsed.data.venue_address,
		city: parsed.data.venue_city,
		province: parsed.data.venue_province,
		google_maps_url: parsed.data.google_maps_url,
	});

	const { data: inserted, error } = await supabase
		.from("events")
		.insert({
			project_id: projectId,
			status: initialStatus,
			created_by: me.authId,
			...buildEventPayload(
				parsed.data,
				basePrice,
				addonsTotal,
				backdropContribution,
				vendorContactId,
				selection.value,
			),
			venue_id: venueId,
		})
		.select("id")
		.single();

	if (error) {
		return {
			errors: { _form: [error.message] },
			values: snapshotValues(formData),
		};
	}

	if (addonRows.length > 0 && inserted?.id) {
		const { error: addonsError } = await supabase
			.from("event_addons")
			.insert(
				addonRows.map((r) => ({ event_id: inserted.id as string, ...r })),
			);
		if (addonsError) {
			// Event already created; surface error but don't roll back.
			return {
				errors: {
					_form: [
						`Event tersimpan, tapi gagal menyimpan add-ons: ${addonsError.message}`,
					],
				},
				values: snapshotValues(formData),
			};
		}
	}

	const bonusesRaw = parseBonusesJson(formData);
	if (bonusesRaw.length > 0 && inserted?.id) {
		const { error: bonusError } = await supabase.from("event_bonuses").insert(
			bonusesRaw.map((b) => ({
				event_id: inserted.id as string,
				addon_id: b.addon_id,
				quantity: b.quantity,
				notes: b.notes || null,
			})),
		);
		if (bonusError) {
			return {
				errors: {
					_form: [
						`Event tersimpan, tapi gagal menyimpan bonus: ${bonusError.message}`,
					],
				},
				values: snapshotValues(formData),
			};
		}
	}

	// Best-effort: auto-create Drive folder. Failures don't block event creation.
	if (inserted?.id && isDriveConfigured()) {
		try {
			await createEventFolderInternal(inserted.id as string);
		} catch {
			// silent — folder can be created manually from event detail
		}
	}

	// Best-effort: kabari grup Telegram owner ada booking baru.
	if (inserted?.id) {
		await notifyTelegramBookingCreated(inserted.id as string);
		// Kabari Tetra Booth (webhook; mati kalau env kosong).
		await emitBoothEvent("booking.confirmed", inserted.id as string);
	}

	// Setiap event wajib punya invoice. Sumbernya, berurutan:
	//   1. invoice DP yang sudah dibuat sebelum event → DITAUTKAN (nomor tetap)
	//   2. quotation yang di-deal → invoice baru dari isi quotation
	//   3. tanpa sumber → invoice dibuat dari data event
	// Gagal di sini tidak membatalkan booking; invoice masih bisa dibuat/
	// ditautkan dari halaman event.
	let invoiceId: string | undefined;
	const sourceInvoiceId = String(formData.get("source_invoice_id") ?? "");
	const sourceQuotationId = String(formData.get("source_quotation_id") ?? "");
	if (inserted?.id) {
		const eventId = inserted.id as string;
		if (sourceInvoiceId) {
			const res = await linkInvoiceToEvent(supabase, sourceInvoiceId, eventId);
			if (res.ok) invoiceId = sourceInvoiceId;
		} else if (sourceQuotationId) {
			const res = await createInvoiceFromQuotation(sourceQuotationId, eventId);
			if (res.ok) {
				invoiceId = res.id;
				// Invoice disalin dari quotation → klien disamakan dengan event.
				await syncDocClientsFromEvent(supabase, eventId);
			}
		} else {
			const res = await getOrCreateInvoice(
				supabase,
				eventId,
				me.profile.id,
				todayWIB(),
			);
			// Booking biasa tetap diarahkan ke halaman event (bukan invoice).
			if (!res.ok) console.error("[createBooking] invoice:", res.error);
		}

		// Dari Booking Masuk (bot WA): tandai jadi event + lead WA-nya converted.
		// Best-effort — event sudah tersimpan; kegagalan cukup dicatat.
		const sourceInboxId = String(formData.get("source_inbox_id") ?? "");
		if (sourceInboxId) {
			const { data: inboxRow, error: inboxErr } = await supabase
				.from("booking_inbox")
				.update({
					status: "jadi_event",
					event_id: eventId,
					berubah_setelah_event: false,
					updated_by: me.profile.id,
				})
				.eq("id", sourceInboxId)
				.in("status", ["baru", "diproses"])
				.select("wa_jid")
				.maybeSingle();
			if (inboxErr) console.error("[createBooking] inbox:", inboxErr.message);
			if (inboxRow?.wa_jid) {
				const { error: leadErr } = await supabase
					.from("whatsapp_bot_leads")
					.update({ status: "converted" })
					.eq("wa_jid", inboxRow.wa_jid);
				if (leadErr) console.error("[createBooking] lead:", leadErr.message);
			}
			revalidatePath("/operations/booking-masuk");
			// DR-090: referensi desain dari chat yang tertahan di kartu → Antrean Desain.
			if (inboxRow) await pindahkanReferensiInbox(sourceInboxId, eventId);
		}

		// DR-055: bukti DP dari WA yang sudah disetujui masuk buku sekarang
		// (event baru ada). Gagal tidak membatalkan booking; alasannya tampil
		// di Booking Masuk.
		const dp = await postApprovedDrafts(eventId, me.profile.id);
		if (dp.failed.length)
			console.error("[createBooking] DP dari WA:", dp.failed);

		// Desain frame (DR-088) → Antrean Desain. Event sudah tersimpan; gagal
		// dicatat dan bisa diisi ulang dari Edit booking.
		if (frame.design) {
			const fr = await simpanDesainFrame(eventId, frame.design);
			if (!fr.ok) console.error("[createBooking] desain frame:", fr.error);
		}
	}

	revalidatePath("/operations");
	revalidatePath(`/operations/${projectId}`);
	return { ok: true, projectId, invoiceId };
}

export async function updateBooking(
	id: string,
	_prev: BookingFormState,
	formData: FormData,
): Promise<BookingFormState> {
	await requireOwnerLevel();
	const res = await updateBookingCore(await createClient(), id, formData);
	if (!res.ok) return { errors: res.errors, values: snapshotValues(formData) };
	return { ok: true, projectId: res.projectId, isUpdate: true };
}

export type UpdateBookingCoreResult =
	| { ok: false; errors: BookingErrors }
	| {
			ok: true;
			projectId: string;
			/** Baris perubahan (HTML Telegram) — sama dengan notif grup owner. */
			changes: string[];
			before: { grand_total: number; total_paid: number };
			after: ReturnType<typeof buildEventPayload>;
	  };

/**
 * Inti Edit booking tanpa cookie login — dipakai form Edit booking dan agent
 * MCP (revisi_event). `dryRun` = hitung semua angka & baris perubahan persis
 * seperti saat menyimpan, tanpa menulis apa pun (pratinjau agent).
 */
export async function updateBookingCore(
	supabase: Awaited<ReturnType<typeof createClient>>,
	id: string,
	formData: FormData,
	/** `silent` = tanpa notif perubahan ke grup owner (pemanggil mengirim kabarnya sendiri). */
	opts: { dryRun?: boolean; silent?: boolean } = {},
): Promise<UpdateBookingCoreResult> {
	const parsed = parseFormData(formData);
	if (!parsed.success) {
		return {
			ok: false,
			errors: parsed.error.flatten().fieldErrors as BookingErrors,
		};
	}
	const frame = parseFrameForm(formData);
	if (!frame.ok)
		return { ok: false, errors: { _form: [`Desain frame: ${frame.error}`] } };

	// Gerbang frame↔paket — sama seperti createBooking, supaya edit tidak bisa
	// mengembalikan event ke keadaan "paket 2R, ukuran menyusul".
	const selection = await resolvePackageSelection(supabase, parsed.data);
	if (!selection.ok) return { ok: false, errors: selection.errors };
	const backdropErr = await checkBackdropStock(supabase, parsed.data, id);
	if (backdropErr) return { ok: false, errors: { backdrop_id: [backdropErr] } };
	// Unit dikurangi padahal masih ada crew di spot yang hilang → crew itu tak
	// terlihat di slot tapi tetap dibayar & dikabari. Minta dipindah dulu.
	const { count: orphanCrew } = await supabase
		.from("crew_assignments")
		.select("id", { count: "exact", head: true })
		.eq("event_id", id)
		.gt("spot_no", parsed.data.unit_count);
	if (orphanCrew) {
		return {
			ok: false,
			errors: {
				_form: [
					`Masih ada ${orphanCrew} crew di spot ${parsed.data.unit_count + 1}+. Hapus atau pindahkan dulu di halaman Crew sebelum mengurangi jumlah unit.`,
				],
			},
		};
	}
	const basePrice = await resolveBasePrice(supabase, parsed.data);
	const addonsRaw = parseAddonsJson(formData);
	const {
		rows: addonRows,
		total: addonsTotal,
		flashdisk: flashdiskAddon,
	} = await snapshotAddons(supabase, addonsRaw);
	// DR-105: beli add-on flashdisk = event dapat flashdisk (rekap, stok, crew
	// membaca include_flashdisk_pouch). Booking lama tetap dari isian form.
	if (flashdiskAddon) parsed.data.include_flashdisk_pouch = true;
	const backdropContribution = await resolveBackdropContribution(
		supabase,
		parsed.data,
	);

	// Pembayaran yang sudah masuk — supaya remaining_balance tidak ke-reset ke
	// grand_total saat edit (membuang progres DP yang sudah dibayar).
	// Field lain di-select sebagai snapshot "sebelum" untuk notifikasi
	// perubahan ke grup Telegram owner (diff lama → baru).
	const { data: curEvent, error: curEventErr } = await supabase
		.from("events")
		.select(
			`project_id, total_paid, status, is_migrated_legacy,
			client_name, event_date, event_date_is_estimate, setup_time,
			start_time, end_time, session_segments, venue_name, venue_city,
			package_id, pending_package_hours, backdrop_id, frame_size,
			event_category, pic_name, grand_total, unit_count, spots, guest_card_design`,
		)
		.eq("id", id)
		.maybeSingle();

	// Error di sini TIDAK boleh dibuang: curEvent jadi null → total_paid jatuh
	// ke 0 → remaining_balance ditulis ulang sebesar grand_total penuh, yaitu
	// persis hal yang dicegah komentar di atas. Event dengan DP Rp5jt kehilangan
	// seluruh progres pembayarannya hanya karena owner menyunting judulnya.
	// Status lifecycle di bawah juga ikut salah kalau curEvent null.
	if (curEventErr) {
		return {
			ok: false,
			errors: {
				_form: [
					`Gagal membaca data pembayaran event: ${curEventErr.message}. Perubahan dibatalkan supaya progres DP tidak hilang.`,
				],
			},
		};
	}

	// Re-derive the lifecycle status from the (possibly changed) event date, but
	// only for auto-managed events. Terminal/manual states (completed, cancelled)
	// and legacy rows are left untouched.
	const autoManaged =
		!curEvent?.is_migrated_legacy &&
		(curEvent?.status === "upcoming" ||
			curEvent?.status === "in_progress" ||
			curEvent?.status === "awaiting_settlement");
	const statusPatch = autoManaged
		? {
				status: computeLifecycleStatus(parsed.data.event_date, todayWIB()),
			}
		: {};

	// Snapshot add-on & bonus LAMA — harus dibaca SEBELUM replace-all di bawah,
	// dipakai untuk diff notifikasi Telegram.
	const { data: oldAddonRows } = await supabase
		.from("event_addons")
		.select("addon_id, quantity")
		.eq("event_id", id);
	const { data: oldBonusRows } = await supabase
		.from("event_bonuses")
		.select("addon_id, quantity")
		.eq("event_id", id);

	// Pratinjau: vendor/venue master belum di-upsert (FK tidak memengaruhi
	// angka), jadi null di sini — tak ada yang ditulis.
	const payload = buildEventPayload(
		parsed.data,
		basePrice,
		addonsTotal,
		backdropContribution,
		null,
		selection.value,
		Number(curEvent?.total_paid ?? 0),
	);
	const bonusesRaw = parseBonusesJson(formData);
	const changeLines = () =>
		curEvent
			? buildBookingChangeLines(supabase, curEvent, payload, {
					oldAddons: oldAddonRows ?? [],
					newAddons: addonRows,
					oldBonuses: oldBonusRows ?? [],
					newBonuses: bonusesRaw,
				})
			: Promise.resolve([]);
	const before = {
		grand_total: Number(curEvent?.grand_total ?? 0),
		total_paid: Number(curEvent?.total_paid ?? 0),
	};

	if (opts.dryRun) {
		return {
			ok: true,
			projectId: (curEvent?.project_id as string) ?? "",
			changes: await changeLines(),
			before,
			after: payload,
		};
	}

	// Resolve vendor master FK (same pattern as createBooking)
	if (parsed.data.channel === "vendor" && parsed.data.vendor_name) {
		payload.vendor_contact_id = await ensureVendorContact(
			{
				name: parsed.data.vendor_name,
				pic_name: parsed.data.vendor_pic_name,
				pic_contact: parsed.data.vendor_contact,
				commission_mode: parsed.data.vendor_commission_mode,
				commission_value_type: parsed.data.vendor_commission_value_type,
				commission_value: parsed.data.vendor_commission_value,
			},
			supabase,
		);
	}

	// Master venue — sama polanya dengan vendor: yang sudah ada dipakai ulang,
	// yang baru dibuat otomatis, dan kolom yang masih kosong di master ikut
	// terisi dari booking ini.
	const venueId = await ensureVenue(
		{
			name: parsed.data.venue_name ?? "",
			address: parsed.data.venue_address,
			city: parsed.data.venue_city,
			province: parsed.data.venue_province,
			google_maps_url: parsed.data.google_maps_url,
		},
		supabase,
	);

	const { data: updated, error } = await supabase
		.from("events")
		.update({
			...payload,
			venue_id: venueId,
			...statusPatch,
		})
		.eq("id", id)
		.select("project_id")
		.single();

	if (error) return { ok: false, errors: { _form: [error.message] } };

	// Tagihan berubah setelah ada pembayaran → status bayar ikut (lunas → kurang
	// bayar). Sebelumnya hanya dihitung saat pembayaran masuk, sehingga event
	// yang harganya naik setelah lunas tetap "Lunas" (Yessi 4 Des 2026).
	const { error: recalcErr } = await supabase.rpc(
		"recalculate_event_payment_status",
		{ p_event_id: id },
	);
	if (recalcErr)
		console.error(
			"[updateBookingCore] recalc status bayar:",
			recalcErr.message,
		);

	// Replace existing addons with the current selection.
	const { error: deleteError } = await supabase
		.from("event_addons")
		.delete()
		.eq("event_id", id);
	if (deleteError) {
		return {
			ok: false,
			errors: {
				_form: [`Gagal menghapus add-ons lama: ${deleteError.message}`],
			},
		};
	}
	if (addonRows.length > 0) {
		const { error: addonsError } = await supabase
			.from("event_addons")
			.insert(addonRows.map((r) => ({ event_id: id, ...r })));
		if (addonsError) {
			return {
				ok: false,
				errors: {
					_form: [`Gagal menyimpan add-ons baru: ${addonsError.message}`],
				},
			};
		}
	}

	// Bonuses: replace-all (same pattern as addons)
	const { error: deleteBonusError } = await supabase
		.from("event_bonuses")
		.delete()
		.eq("event_id", id);
	if (deleteBonusError) {
		return {
			ok: false,
			errors: {
				_form: [`Gagal menghapus bonus lama: ${deleteBonusError.message}`],
			},
		};
	}
	if (bonusesRaw.length > 0) {
		const { error: bonusError } = await supabase.from("event_bonuses").insert(
			bonusesRaw.map((b) => ({
				event_id: id,
				addon_id: b.addon_id,
				quantity: b.quantity,
				notes: b.notes || null,
			})),
		);
		if (bonusError) {
			return {
				ok: false,
				errors: {
					_form: [`Gagal menyimpan bonus baru: ${bonusError.message}`],
				},
			};
		}
	}

	// Klien/pembooking di invoice, nota & BAST mengikuti event.
	await syncDocClientsFromEvent(supabase, id);
	await syncDocNumbersFromEvent(supabase, id);

	// Desain frame (DR-088). Data event sudah tersimpan; simpan ulang aman.
	if (frame.design) {
		const fr = await simpanDesainFrame(id, frame.design);
		if (!fr.ok)
			return {
				ok: false,
				errors: {
					_form: [
						`Booking tersimpan, tapi desain frame gagal: ${fr.error}. Simpan sekali lagi.`,
					],
				},
			};
	}

	// Best-effort: kabari grup Telegram owner perubahan penting (pindah tanggal,
	// ganti paket, pindah lokasi, add-on berubah, dst). Event legacy di-skip —
	// backfill data lama tidak perlu meramaikan grup. Gagal kirim tidak boleh
	// menggagalkan edit yang sudah tersimpan.
	let changes: string[] = [];
	if (curEvent && !curEvent.is_migrated_legacy) {
		try {
			changes = await changeLines();
			if (changes.length > 0) {
				if (!opts.silent) await notifyTelegramEventUpdated(id, changes);
				await emitBoothEvent("booking.updated", id);
			} else if (
				(curEvent.guest_card_design ?? null) !==
				(parsed.data.guest_card_design ?? null)
			)
				// Ganti desain kartu QR saja: Booth tetap perlu tahu (v0.9).
				await emitBoothEvent("booking.updated", id);
		} catch (e) {
			console.error("[bookings] telegram update notify:", e);
		}
	}

	revalidatePath("/operations");
	revalidatePath(`/operations/${updated.project_id}`);
	return {
		ok: true,
		projectId: updated.project_id,
		changes,
		before,
		after: payload,
	};
}

export type DeleteEventResult =
	| { ok: true; projectId: string }
	| { ok: false; error: string };

/**
 * Soft-delete event by setting deleted_at. Blocks deletion when event
 * is already settled (event_settlements row exists) — settled records
 * are audit-relevant and shouldn't disappear from reports.
 *
 * Owner-level only. Pattern matches addons/packages/items soft-delete.
 */
export async function deleteEvent(id: string): Promise<DeleteEventResult> {
	const me = await requireOwnerLevel();

	const supabase = await createClient();

	const { data: event, error: fetchErr } = await supabase
		.from("events")
		.select("project_id, status, deleted_at")
		.eq("id", id)
		.maybeSingle();

	if (fetchErr || !event) {
		return { ok: false, error: fetchErr?.message ?? "Event tidak ditemukan." };
	}
	if (event.deleted_at) {
		return { ok: false, error: "Event sudah dihapus sebelumnya." };
	}

	// Block delete kalau sudah settled — laporan keuangan bergantung sama
	// row event ini. Owner harus reopen settlement dulu kalau mau hapus.
	const { data: settlement } = await supabase
		.from("event_settlements")
		.select("id")
		.eq("event_id", id)
		.maybeSingle();
	if (settlement) {
		return {
			ok: false,
			error:
				"Event sudah di-settle. Reopen settlement dulu sebelum hapus (atau biarkan untuk audit trail).",
		};
	}

	const { error } = await supabase
		.from("events")
		.update({ deleted_at: new Date().toISOString() })
		.eq("id", id);

	if (error) return { ok: false, error: error.message };

	// Best-effort: kabari grup Telegram owner. Row masih ada (soft-delete),
	// notify fetch sendiri detailnya.
	await notifyTelegramEventDeleted(id, me.profile.full_name);
	await emitBoothEvent("booking.cancelled", id);
	await releasePromoForEvent(id);

	revalidatePath("/operations");
	revalidatePath(`/operations/${event.project_id}`);
	return { ok: true, projectId: event.project_id };
}
