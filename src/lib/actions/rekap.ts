"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { bagiMobilDariRekap } from "@/lib/actions/event-transport";
import {
	notifyRekapGabungSubmitted,
	notifyRekapReviewed,
	notifyRekapSubmitted,
} from "@/lib/actions/rekap-notifications";
import { alertRestockAfterCommit } from "@/lib/actions/restock-alert";
import { getCurrentUser } from "@/lib/auth/get-user";
import { todayWIB } from "@/lib/dates";
import { cetakPerUkuran, eventSpots } from "@/lib/events/spots";
import {
	normalizePayer,
	ownerIdOfPayer,
	paidFromAccountId,
} from "@/lib/finance/emoney";
import { loadEmoneyCards, toPayerOptions } from "@/lib/finance/emoney-data";
import { bucketForSku } from "@/lib/inventory/cogs-buckets";
import { normalizeConversion, toBase } from "@/lib/inventory/unit-conversion";
import {
	bagiUangHari,
	FIELD_UANG,
	KUNCI_BIAYA,
	type KunciBiaya,
} from "@/lib/rekap/gabung";
import { syncOwnerPaidQueue } from "@/lib/rekap/owner-paid-sync";
import {
	type DeductionLine,
	projectEventLinesFromSpec,
} from "@/lib/rekap/project-demand";
import { bucketHpp, type HppBreakdown, roundQty } from "@/lib/rekap/recipe";
import { syncUangJalanDariLaporan } from "@/lib/rekap/uang-jalan-core";
import { REKAP_FIELDS, type RekapField } from "@/lib/rekap-mapping/types";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

const NonNegInt = z.coerce.number().int().nonnegative().default(0);
/** Uang jalan diterima per pemberi (crew mengisi; dibukukan otomatis). */
const UjRincianSchema = z
	.array(
		z.object({
			owner_id: z.uuid(),
			amount: z.coerce.number().int().positive().max(50_000_000),
			method: z.enum(["tunai", "transfer"]),
			tanggal: z
				.string()
				.regex(/^\d{4}-\d{2}-\d{2}$/)
				.nullish(),
			bukti_url: z.url().max(1000).nullish(),
		}),
	)
	.max(6);

const NonNegMoney = z.coerce.number().nonnegative().default(0);

// preprocess null → undefined: formData.get() mengembalikan null saat field
// absen, dan default() hanya berlaku untuk undefined. Tanpa ini, seksi yang
// belum dibuka crew bisa menjatuhkan seluruh submit.
const TransportMethodSchema = z.preprocess(
	(v) => (v === null || v === "" ? undefined : v),
	z.enum(["online", "rental", "none"]).default("none"),
);

const NullableUrlSchema = z
	.string()
	.trim()
	.nullish()
	.transform((v) => (v && v.length > 0 ? v : null))
	.refine((v) => v === null || /^https?:\/\//.test(v), {
		message: "URL bukti tidak valid",
	});

/**
 * Pembayar biaya lapangan:
 *  - "owner"  → uang perusahaan; TIDAK masuk OpEx settlement (owner catat
 *               sendiri via Catat transaksi).
 *  - <uuid>   → ditalangi crew TERTENTU; reimburse jatuh ke orang itu.
 *  - "crew"   → ditalangi crew tapi belum ditentukan siapa (nilai lama /
 *               default aman — owner yang membagi manual).
 * Yang mengisi rekap belum tentu yang membayar, jadi penalang dipilih per item.
 */
export type ExpensePaidBy = string;
// Kartu (acct:) & owner tertentu (owner:) dulu jatuh ke "crew" di sini —
// pilihan kartu e-toll crew hilang jadi talangan crew. Satu pembaca bersama.
const paidByOf = (v: unknown): ExpensePaidBy => normalizePayer(v);

const LainnyaItemsSchema = z
	.string()
	.trim()
	.nullish()
	.transform(
		(
			v,
		): Array<{
			note: string;
			amount: number;
			paid_by: ExpensePaidBy;
			nota_url: string | null;
			untuk?: string;
		}> => {
			if (!v) return [];
			try {
				const parsed = JSON.parse(v);
				if (!Array.isArray(parsed)) return [];
				const out: Array<{
					note: string;
					amount: number;
					paid_by: ExpensePaidBy;
					nota_url: string | null;
					untuk?: string;
				}> = [];
				for (const row of parsed) {
					if (!row || typeof row !== "object") continue;
					const r = row as Record<string, unknown>;
					const note = String(r.note ?? "")
						.trim()
						.slice(0, 120);
					const amount = Number(r.amount);
					if (!Number.isFinite(amount) || amount < 0) continue;
					if (!note && amount === 0) continue;
					out.push({
						note,
						amount: Math.round(amount),
						paid_by: paidByOf(r.paid_by),
						nota_url: safeUrl(r.nota_url),
						// Rekap gabungan: biaya ini hanya untuk satu acara (dibuang
						// saat dibagi — tidak pernah tersimpan di crew_rekap).
						...(typeof r.untuk === "string" && /^[0-9a-f-]{36}$/i.test(r.untuk)
							? { untuk: r.untuk }
							: {}),
					});
					if (out.length >= 20) break;
				}
				return out;
			} catch {
				return [];
			}
		},
	);

/** URL nota valid (http/https) atau null — jangan simpan sampah dari client. */
function safeUrl(v: unknown): string | null {
	const s = typeof v === "string" ? v.trim() : "";
	return s && /^https?:\/\//.test(s) ? s.slice(0, 500) : null;
}

/**
 * Map {transport|bensin|toll|parking|konsumsi: <drive_url>} — nota per biaya
 * lapangan, diagregasi ke Arsip Nota lewat v_nota_sistem.
 */
// nullish (bukan optional): formData.get() mengembalikan null saat field
// absen, dan null BUKAN undefined — optional() menolaknya dan menjatuhkan
// seluruh submit rekap. Pola yang sama pernah menjatuhkan Adjust Stok.
const ExpenseNotaSchema = z
	.string()
	.trim()
	.nullish()
	.transform((v): Record<string, string> => {
		if (!v) return {};
		try {
			const parsed = JSON.parse(v);
			if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
				return {};
			}
			const out: Record<string, string> = {};
			for (const key of EXPENSE_PAID_BY_KEYS) {
				const url = safeUrl((parsed as Record<string, unknown>)[key]);
				if (url) out[key] = url;
			}
			return out;
		} catch {
			return {};
		}
	});

/**
 * Map {transport|bensin|toll|parking|konsumsi: 'crew'|'owner'} dari hidden
 * input JSON. Key tak dikenal dibuang; nilai tak valid jatuh ke 'crew'
 * (default aman = perilaku lama: talangan crew → Hutang Crew).
 */
const EXPENSE_PAID_BY_KEYS = [
	"transport",
	"bensin",
	"toll",
	"parking",
	"konsumsi",
] as const;
export type ExpensePaidByMap = Partial<
	Record<(typeof EXPENSE_PAID_BY_KEYS)[number], ExpensePaidBy>
>;
const ExpensePaidBySchema = z
	.string()
	.trim()
	.nullish()
	.transform((v): ExpensePaidByMap => {
		if (!v) return {};
		try {
			const parsed = JSON.parse(v);
			if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
				return {};
			}
			const out: ExpensePaidByMap = {};
			for (const key of EXPENSE_PAID_BY_KEYS) {
				const raw = (parsed as Record<string, unknown>)[key];
				// Hanya simpan kalau memang ada nilainya — key yang absen berarti
				// "belum ditentukan" dan jatuh ke default 'crew' saat dibaca.
				if (raw !== undefined && raw !== null && raw !== "") {
					out[key] = paidByOf(raw);
				}
			}
			return out;
		} catch {
			return {};
		}
	});

const CustomMaterialsSchema = z
	.string()
	.trim()
	.nullish()
	.transform((v): Record<string, number> => {
		if (!v) return {};
		try {
			const parsed = JSON.parse(v);
			if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
				return {};
			}
			const out: Record<string, number> = {};
			for (const [sku, qty] of Object.entries(
				parsed as Record<string, unknown>,
			)) {
				const n = Number(qty);
				if (!Number.isFinite(n) || n <= 0) continue;
				out[sku] = Math.floor(n);
			}
			return out;
		} catch {
			return {};
		}
	});

const RekapInputSchema = z.object({
	cetak_total: NonNegInt,
	/** Event multi-spot: rincian opsional cetak per spot {"1": n, "2": m}. */
	spot_cetak: z
		.string()
		.nullish()
		.transform((raw) => {
			if (!raw) return null;
			try {
				const o = JSON.parse(raw) as Record<string, unknown>;
				const out: Record<string, number> = {};
				for (const [k, v] of Object.entries(o)) {
					const n = Math.max(0, Math.round(Number(v)));
					if (/^[1-3]$/.test(k) && Number.isFinite(n)) out[k] = n;
				}
				return Object.keys(out).length ? out : null;
			} catch {
				return null;
			}
		}),
	media_set_used: NonNegInt,
	sleeve_used: NonNegInt,
	flashdisk_used: NonNegInt,
	pouch_used: NonNegInt,
	photomagnet_used: NonNegInt,
	keychain_used: NonNegInt,
	custom_materials: CustomMaterialsSchema,
	proof_photo_urls: z
		.string()
		.trim()
		.transform((v) =>
			v
				? v
						.split(/[\n,]/)
						.map((s) => s.trim())
						.filter(Boolean)
				: [],
		)
		.refine((arr) => arr.length > 0, {
			message: "Minimal 1 URL foto bukti",
		}),
	// .nullish() bukan .optional(): formData.get() memberi null kalau field-nya
	// tidak ikut terkirim, dan .optional() menolak null → submit gagal total.
	crew_notes: z
		.string()
		.trim()
		.max(1000)
		.nullish()
		.transform((v) => (v ? v : null)),

	// Field expenses (Phase F2) — biaya operasional lapangan crew
	transport_method: TransportMethodSchema,
	transport_cost: NonNegMoney,
	transport_proof_berangkat_url: NullableUrlSchema,
	transport_proof_pulang_url: NullableUrlSchema,
	bensin_cost: NonNegMoney,
	toll_cost: NonNegMoney,
	parking_cost: NonNegMoney,
	konsumsi_cost: NonNegMoney,
	// Extend hari H: tambahan jam di lokasi (crew lapor, owner tagihkan).
	extend_jam: z.coerce.number().int().min(0).max(12).default(0),
	lainnya_items: LainnyaItemsSchema,
	expense_paid_by: ExpensePaidBySchema,
	expense_nota_urls: ExpenseNotaSchema,
	// Uang jalan (DR-049) — laporan crew: diterima berapa, cara terima, siapa
	// yang pegang, sisa mau dipotong dari fee atau dikembalikan.
	uj_terima: NonNegMoney,
	uj_metode: z.enum(["tunai", "transfer"]).nullish().catch(null),
	uj_holder: z.uuid().nullish().catch(null),
	uj_sisa: z.enum(["potong_fee", "kembalikan"]).nullish().catch(null),
	uj_bukti_url: NullableUrlSchema,
	uj_kembali_metode: z.enum(["tunai", "transfer"]).nullish().catch(null),
	uj_kembali_bukti_url: NullableUrlSchema,
	/** Kembalikan sisa (owner 24 Nov 2026): ke owner siapa, berapa, kapan. */
	uj_kembali_owner: z.uuid().nullish().catch(null),
	uj_kembali_jumlah: z.coerce
		.number()
		.int()
		.nonnegative()
		.nullish()
		.catch(null),
	uj_kembali_tanggal: z
		.string()
		.regex(/^\d{4}-\d{2}-\d{2}$/)
		.nullish()
		.catch(null),
	/** Rincian per pemberi (owner 24 Nov 2026) — JSON, lihat UjRincianSchema. */
	uj_rincian: z
		.string()
		.nullish()
		.transform((raw, ctx) => {
			if (!raw) return [] as z.infer<typeof UjRincianSchema>;
			try {
				return UjRincianSchema.parse(JSON.parse(raw));
			} catch {
				ctx.addIssue({
					code: "custom",
					message:
						"Rincian uang jalan belum lengkap — tiap pemberi wajib dipilih dan jumlahnya diisi.",
				});
				return z.NEVER;
			}
		}),
});

export type RekapInput = z.infer<typeof RekapInputSchema>;
type RekapErrors = Partial<Record<keyof RekapInput | "_form", string[]>>;
export type RekapFormState =
	| { errors?: RekapErrors; values?: Record<string, string>; success?: true }
	| undefined;

async function requireOwnerOrCrew() {
	const me = await getCurrentUser();
	if (!me) throw new Error("Unauthorized");
	if (
		me.profile.role !== "super_admin" &&
		me.profile.role !== "owner" &&
		me.profile.role !== "crew"
	) {
		throw new Error("Forbidden");
	}
	return me;
}

async function requireOwnerLevel() {
	const me = await getCurrentUser();
	if (!me) throw new Error("Unauthorized");
	if (me.profile.role !== "super_admin" && me.profile.role !== "owner") {
		throw new Error("Forbidden — owner-level only");
	}
	return me;
}

/**
 * Hydrate everything UI needs for crew + owner rekap pages in a single call:
 *  - paket spec (name, frame_size, duration_hours, include_flashdisk_pouch)
 *  - paid add-ons + bonus list (with inventory item link if any)
 *  - rekap_field_mapping with current stock + avg cost per linked item
 *  - inventory pool for "Tambah item lain" Combobox picker
 *
 * Pure read — no side effects. Owner-or-crew gate (rekap pages are
 * authorized at page level via the existing notFound() checks).
 */
export type RekapContextItem = {
	id: string;
	sku: string;
	name: string;
	unit: string;
	unit_conversion: unknown;
	purchase_price_avg: number;
	current_stock: number;
};

export type RekapContextMapping = {
	rekap_field: RekapField;
	frame_size: string; // '' = default fallback
	item_id: string | null;
	qty_per_unit: number;
	item: RekapContextItem | null;
};

export type RekapContextAddon = {
	addon_id: string;
	name: string;
	unit: string;
	quantity: number;
	unit_price: number;
	inventory_item: RekapContextItem | null;
};

export type RekapContextBonus = {
	addon_id: string;
	name: string;
	unit: string;
	quantity: number;
	notes: string | null;
	inventory_item: RekapContextItem | null;
};

export type RekapContextBundleComponent = {
	item_id: string;
	sku: string;
	name: string;
	qty: number;
	unit: string;
	purchase_price_avg: number;
};

export type RekapContextBundle = {
	id: string;
	name: string;
	components: RekapContextBundleComponent[];
};

export type RekapContext = {
	pkg: {
		name: string | null;
		frame_size: string | null;
		duration_hours: number | null;
		include_flashdisk_pouch: boolean | null;
		/** Kenang-kenangan gratis untuk klien (DR-105); null = booking lama. */
		souvenir_keychain_qty: number | null;
		souvenir_magnet_qty: number | null;
	};
	bundle: RekapContextBundle | null;
	paid_addons: RekapContextAddon[];
	bonuses: RekapContextBonus[];
	mappings: RekapContextMapping[];
	custom_inventory: RekapContextItem[];
	/**
	 * Crew yang bertugas di event ini — dipakai memilih SIAPA yang menalangi
	 * tiap biaya lapangan. Yang mengisi rekap belum tentu yang bayar (mis.
	 * rekap diisi Asisten, bensin dibayar Lead), jadi penalang dipilih
	 * eksplisit per item, bukan diasumsikan dari submitter.
	 */
	crew: Array<{ user_id: string; name: string; role: string }>;
	/**
	 * Kartu e-money (e-toll) aktif — pilihan "dibayar pakai kartu perusahaan".
	 * `balance` HANYA diisi untuk owner; crew cuma dapat tanda `isLow` supaya
	 * tahu kartu mana yang perlu diisi, tanpa melihat nominal saldo.
	 */
	cards: Array<{ id: string; name: string; balance?: number; isLow: boolean }>;
	/**
	 * Owner aktif — pilihan "ditransfer / dibayar owner X" ('owner:<id>'),
	 * otomatis jadi hutang Tetra ke owner itu.
	 */
	owners: Array<{ id: string; name: string }>;
	/**
	 * Event multi-unit: jumlah spot + ukuran frame tiap spot (index 0 = spot 1).
	 * Rekap tetap satu per event — crew mengisi TOTAL semua spot.
	 */
	spots: { unitCount: number; frames: Array<string | null> };
	/**
	 * Rencana transport dari owner (halaman event). `rental` = mobil sewa,
	 * dibayar owner — crew tidak mengisi nominalnya. Harga sewa sengaja tidak
	 * dikirim ke sini.
	 */
	transport: { mode: "rental" | "online"; vehicle: string | null } | null;
	/**
	 * Event lain di hari yang sama (crew: hanya yang ia pegang) — tombol
	 * "Mobil ini juga dipakai di". `shared` = sudah satu grup sewa mobil.
	 */
	sameDay: Array<{
		id: string;
		name: string;
		time: string | null;
		shared: boolean;
	}>;
	/**
	 * Uang jalan (DR-049): yang mengisi rekap + uang jalan yang sudah dicatat
	 * owner per crew (hanya nominal yang diterima — tanpa fee apa pun).
	 */
	uangJalan: {
		meId: string;
		given: Array<{ user_id: string; amount: number; method: string | null }>;
		/** Bawaan tanggal terima di laporan crew. */
		eventDate: string | null;
	};
};

export async function getRekapContext(
	eventId: string,
): Promise<RekapContext | { error: string }> {
	const me = await requireOwnerOrCrew();
	const isCrew = me.profile.role === "crew";
	const supabase = await createClient();

	// Komponen bundle: owner meng-embed inventory_items langsung (butuh
	// purchase_price_avg untuk HPP). Crew TIDAK BOLEH — sejak 20260721g tabel
	// dasarnya owner-only, jadi embed-nya akan mengembalikan kosong dan daftar
	// komponen hilang dari form rekap. Untuk crew kita ambil item_id saja lalu
	// resolve namanya dari view inventory_items_safe di bawah. Bedanya penting:
	// biaya bukan "dinol-kan setelah diambil", tapi TIDAK PERNAH diambil.
	const bundleComponentSelect = isCrew
		? "components:bundle_components(qty, item_id)"
		: `components:bundle_components(qty,
			      item:inventory_items!bundle_components_item_id_fkey(id, sku, name, unit, purchase_price_avg)
			    )`;

	// 1) Event + paket + include_flashdisk_pouch + bundle BOM (if linked)
	const { data: event, error: evErr } = await supabase
		.from("events")
		.select(
			`id, event_date, include_flashdisk_pouch, souvenir_keychain_qty, souvenir_magnet_qty, frame_size, unit_count, spots,
			transport_mode, transport_vehicle, transport_share_group,
			package:packages(name, duration_hours, bundle_id,
			  bundle:item_bundles(id, name, is_active,
			    ${bundleComponentSelect}
			  )
			),
			event_addons:event_addons(quantity, unit_price, addon:addons(id, name, unit, inventory_item_id)),
			event_bonuses:event_bonuses(quantity, notes, addon:addons(id, name, unit, inventory_item_id))`,
		)
		.eq("id", eventId)
		.maybeSingle();
	if (evErr) return { error: evErr.message };
	if (!event) return { error: "Event tidak ditemukan." };

	const pkg = Array.isArray(event.package) ? event.package[0] : event.package;
	const pkgBundle = pkg
		? Array.isArray((pkg as { bundle?: unknown }).bundle)
			? ((pkg as { bundle?: unknown[] }).bundle ?? [])[0]
			: ((pkg as { bundle?: unknown }).bundle ?? null)
		: null;
	type BundleRowShape = {
		id: string;
		name: string;
		is_active: boolean;
		components: Array<{
			qty: number | string;
			/** Hanya terisi di jalur crew (embed item sengaja tidak diminta). */
			item_id?: string | null;
			item?:
				| {
						id: string;
						sku: string;
						name: string;
						unit: string | null;
						purchase_price_avg: number | null;
				  }
				| Array<{
						id: string;
						sku: string;
						name: string;
						unit: string | null;
						purchase_price_avg: number | null;
				  }>
				| null;
		}>;
	};
	const bundleRow = pkgBundle as BundleRowShape | null;
	let bundle: RekapContextBundle | null = null;
	if (bundleRow && bundleRow.is_active) {
		const rawComponents = bundleRow.components ?? [];

		if (isCrew) {
			// Resolve nama/unit komponen dari view tanpa kolom biaya.
			const ids = rawComponents
				.map((c) => c.item_id)
				.filter((v): v is string => Boolean(v));
			const { data: safeItems } = ids.length
				? await supabase
						.from("inventory_items_safe")
						.select("id, sku, name, unit")
						.in("id", ids)
				: { data: [] };
			const byId = new Map(
				(
					(safeItems ?? []) as Array<{
						id: string;
						sku: string;
						name: string;
						unit: string | null;
					}>
				).map((it) => [it.id, it]),
			);
			bundle = {
				id: bundleRow.id,
				name: bundleRow.name,
				components: rawComponents
					.map((c) => {
						const it = c.item_id ? byId.get(c.item_id) : undefined;
						if (!it) return null;
						return {
							item_id: it.id,
							sku: it.sku,
							name: it.name,
							qty: Number(c.qty),
							unit: it.unit ?? "pcs",
							// Crew tidak pernah menerima biaya — bukan disamarkan, memang
							// tidak ikut diambil dari database.
							purchase_price_avg: 0,
						};
					})
					.filter((c): c is RekapContextBundleComponent => c !== null),
			};
		} else {
			bundle = {
				id: bundleRow.id,
				name: bundleRow.name,
				components: rawComponents
					.map((c) => {
						const it = Array.isArray(c.item) ? c.item[0] : c.item;
						if (!it) return null;
						return {
							item_id: it.id,
							sku: it.sku,
							name: it.name,
							qty: Number(c.qty),
							unit: it.unit ?? "pcs",
							purchase_price_avg: Number(it.purchase_price_avg ?? 0),
						};
					})
					.filter((c): c is RekapContextBundleComponent => c !== null),
			};
		}
	}

	// 2) Mapping + inventory lookup (batch). Multiple rows per rekap_field
	// (one per frame_size override + a '' default). Caller resolves which
	// row applies via resolveMapping(field, event.frame_size, mappings).
	const { data: mappingsRaw } = await supabase
		.from("rekap_field_mapping")
		.select("rekap_field, frame_size, item_id, qty_per_unit, is_active")
		.eq("is_active", true);

	const mappedItemIds = (
		(mappingsRaw ?? []) as Array<{ item_id: string | null }>
	)
		.map((m) => m.item_id)
		.filter((v): v is string => Boolean(v));

	// Collect addon-linked inventory IDs too (paid + bonuses)
	const addonInventoryIds = new Set<string>();
	type AddonRow = {
		quantity: number;
		unit_price?: number;
		notes?: string | null;
		addon:
			| {
					id: string;
					name: string;
					unit: string;
					inventory_item_id: string | null;
			  }
			| Array<{
					id: string;
					name: string;
					unit: string;
					inventory_item_id: string | null;
			  }>
			| null;
	};
	const paidAddonRows =
		((event.event_addons ?? []) as unknown as AddonRow[]) ?? [];
	const bonusAddonRows =
		((event.event_bonuses ?? []) as unknown as AddonRow[]) ?? [];
	for (const row of [...paidAddonRows, ...bonusAddonRows]) {
		const a = Array.isArray(row.addon) ? row.addon[0] : row.addon;
		if (a?.inventory_item_id) addonInventoryIds.add(a.inventory_item_id);
	}

	const allItemIds = Array.from(
		new Set([...mappedItemIds, ...Array.from(addonInventoryIds)]),
	);

	const itemsById = new Map<string, RekapContextItem>();
	if (allItemIds.length > 0) {
		// Crew membaca view tanpa kolom biaya; owner tetap dari tabel dasar.
		const { data: items } = isCrew
			? await supabase
					.from("inventory_items_safe")
					.select("id, sku, name, unit, unit_conversion")
					.in("id", allItemIds)
			: await supabase
					.from("inventory_items")
					.select("id, sku, name, unit, unit_conversion, purchase_price_avg")
					.in("id", allItemIds);
		// Batched stock levels — one grouped query for all mapped items instead
		// of an N+1 get_current_stock RPC per item. See get_stock_levels migration.
		const { data: levels } = await supabase.rpc("get_stock_levels", {
			p_item_ids: allItemIds,
		});
		const stockMap = new Map(
			((levels ?? []) as Array<{ item_id: string; stock: number }>).map(
				(r) => [r.item_id, Number(r.stock)] as const,
			),
		);
		for (const it of items ?? []) {
			itemsById.set(it.id as string, {
				id: it.id as string,
				sku: it.sku as string,
				name: it.name as string,
				unit: (it.unit as string | null) ?? "pcs",
				unit_conversion:
					(it as { unit_conversion?: unknown }).unit_conversion ?? null,
				// Jalur crew memakai view tanpa kolom biaya → selalu 0.
				purchase_price_avg: Number(
					(it as { purchase_price_avg?: number | null }).purchase_price_avg ??
						0,
				),
				current_stock: stockMap.get(it.id as string) ?? 0,
			});
		}
	}

	const mappings: RekapContextMapping[] = (
		(mappingsRaw ?? []) as Array<{
			rekap_field: RekapField;
			frame_size: string | null;
			item_id: string | null;
			qty_per_unit: number | string;
		}>
	).map((m) => ({
		rekap_field: m.rekap_field,
		frame_size: m.frame_size ?? "",
		item_id: m.item_id,
		qty_per_unit: Number(m.qty_per_unit) || 1,
		item: m.item_id ? (itemsById.get(m.item_id) ?? null) : null,
	}));

	const paid_addons: RekapContextAddon[] = paidAddonRows
		.map((row) => {
			const a = Array.isArray(row.addon) ? row.addon[0] : row.addon;
			if (!a) return null;
			return {
				addon_id: a.id,
				name: a.name,
				unit: a.unit,
				quantity: Number(row.quantity ?? 0),
				unit_price: Number(row.unit_price ?? 0),
				inventory_item: a.inventory_item_id
					? (itemsById.get(a.inventory_item_id) ?? null)
					: null,
			};
		})
		.filter((v): v is RekapContextAddon => Boolean(v));

	const bonuses: RekapContextBonus[] = bonusAddonRows
		.map((row) => {
			const a = Array.isArray(row.addon) ? row.addon[0] : row.addon;
			if (!a) return null;
			return {
				addon_id: a.id,
				name: a.name,
				unit: a.unit,
				quantity: Number(row.quantity ?? 0),
				notes: row.notes ?? null,
				inventory_item: a.inventory_item_id
					? (itemsById.get(a.inventory_item_id) ?? null)
					: null,
			};
		})
		.filter((v): v is RekapContextBonus => Boolean(v));

	// 3) Custom inventory pool: all consumable items not yet covered by
	// mappings (those have dedicated fields). User picks from this list to
	// record "kami pakai 50× sticker X dari stok lain".
	const mappedSet = new Set(allItemIds);
	const { data: poolRaw } = isCrew
		? await supabase
				.from("inventory_items_safe")
				.select("id, sku, name, unit")
				.eq("category", "inventory")
				.eq("is_active", true)
				.is("deleted_at", null)
				.order("sku", { ascending: true })
		: await supabase
				.from("inventory_items")
				.select("id, sku, name, unit, purchase_price_avg")
				.eq("category", "inventory")
				.eq("is_active", true)
				.is("deleted_at", null)
				.order("sku", { ascending: true });

	const poolRows = (poolRaw ?? []) as Array<{
		id: string;
		sku: string;
		name: string;
		unit: string | null;
		purchase_price_avg: number | null;
	}>;
	// Batched stock for the uncovered pool items in ONE query — replaces a
	// sequential get_current_stock RPC per item (the catalog can be 100s of
	// rows, so the old loop was 100s of serial round-trips). Only fetch ids not
	// already resolved via itemsById above. See get_stock_levels migration.
	const poolIdsNeedingStock = poolRows
		.filter((it) => !mappedSet.has(it.id) && !itemsById.has(it.id))
		.map((it) => it.id);
	const poolStockMap = new Map<string, number>();
	if (poolIdsNeedingStock.length > 0) {
		const { data: poolLevels } = await supabase.rpc("get_stock_levels", {
			p_item_ids: poolIdsNeedingStock,
		});
		for (const r of (poolLevels ?? []) as Array<{
			item_id: string;
			stock: number;
		}>) {
			poolStockMap.set(r.item_id, Number(r.stock));
		}
	}

	const custom_inventory: RekapContextItem[] = [];
	for (const it of poolRows) {
		if (mappedSet.has(it.id)) continue; // skip — covered by mapping
		const cached = itemsById.get(it.id);
		const stock = cached?.current_stock ?? poolStockMap.get(it.id) ?? 0;
		custom_inventory.push({
			id: it.id,
			sku: it.sku,
			name: it.name,
			unit: it.unit ?? "pcs",
			unit_conversion: null,
			purchase_price_avg: Number(it.purchase_price_avg ?? 0),
			current_stock: stock,
		});
	}

	// SECURITY: material cost (purchase_price_avg) is a business secret. The crew
	// rekap form is a client component, so anything in the context is shipped to
	// the browser even if not rendered. Zero out prices for crew so cost never
	// leaves the server for them. Owner-level keeps real prices (needs HPP).
	const stripPrice = <T extends { purchase_price_avg: number }>(it: T): T =>
		isCrew ? { ...it, purchase_price_avg: 0 } : it;
	const stripItem = (it: RekapContextItem | null) =>
		it ? stripPrice(it) : null;

	// Crew bertugas — untuk memilih penalang tiap biaya.
	//
	// WAJIB lewat RPC get_event_crew, BUKAN embed crew_assignments→users:
	// policy `users_read_own` hanya mengizinkan seseorang membaca barisnya
	// SENDIRI, jadi embed mengembalikan NULL untuk rekan setim begitu form
	// dibuka crew — daftar penalang jadi berisi "Crew" semua TANPA error apa
	// pun (lihat 20260615_get_event_crew.sql). RPC-nya SECURITY DEFINER,
	// memaparkan kolom aman saja, dan hanya bisa dipanggil crew yang bertugas
	// di event itu atau owner.
	const { data: crewRows, error: crewErr } = await supabase.rpc(
		"get_event_crew",
		{ p_event_id: eventId },
	);
	if (crewErr) {
		console.error("[getRekapContext] get_event_crew:", crewErr.message);
	}
	const crewList = (
		(crewRows ?? []) as Array<{
			user_id: string;
			full_name: string | null;
			role_in_event: string | null;
		}>
	).filter((r) => Boolean(r.user_id));
	// Nama panggilan, sama seperti owner di bawah (owner 6 Des 2026: "Fahmi
	// Kurniawan" vs owner "Fahmi" membingungkan; crew ini dipanggil Kuku).
	// Admin client: RLS users hanya membuka baris sendiri untuk crew.
	const { data: nickRows } = crewList.length
		? await createAdminClient()
				.from("users")
				.select("id, nickname")
				.in(
					"id",
					crewList.map((r) => r.user_id),
				)
		: { data: [] };
	const nickOf = new Map(
		(nickRows ?? []).map(
			(u) => [u.id as string, (u.nickname as string | null)?.trim()] as const,
		),
	);
	const crew = crewList.map((r) => ({
		user_id: r.user_id,
		name: nickOf.get(r.user_id) || r.full_name?.trim() || "Crew",
		role: r.role_in_event ?? "",
	}));

	// Kartu e-money. Owner boleh membaca bank_accounts langsung (+ saldo);
	// crew lewat RPC aman karena RLS bank_accounts owner-only — tanpa ini
	// pemilihnya kosong diam-diam, bukan error.
	// Nama owner saja (tanpa data lain) — crew perlu memilih owner yang
	// mentransfer; RLS users bisa membatasi crew, jadi lewat admin client.
	const { data: ownerRows } = await createAdminClient()
		.from("users")
		.select("id, full_name, nickname")
		.eq("role", "owner")
		.eq("is_active", true)
		.order("full_name");
	const owners = (ownerRows ?? []).map((o) => ({
		id: o.id as string,
		name: (o.nickname as string | null) || (o.full_name as string),
	}));

	let cards: RekapContext["cards"] = [];
	if (isCrew) {
		const { data: cardRows, error: cardErr } = await supabase.rpc(
			"list_emoney_cards_safe",
		);
		if (cardErr) {
			console.error(
				"[getRekapContext] list_emoney_cards_safe:",
				cardErr.message,
			);
		}
		cards = (
			(cardRows ?? []) as Array<{ id: string; name: string; is_low: boolean }>
		).map((c) => ({ id: c.id, name: c.name, isLow: Boolean(c.is_low) }));
	} else {
		cards = toPayerOptions(await loadEmoneyCards(supabase), {
			withBalance: true,
		});
	}

	return {
		pkg: {
			name: pkg?.name ?? null,
			frame_size: (event.frame_size as string | null) ?? null,
			duration_hours: pkg?.duration_hours ?? null,
			include_flashdisk_pouch:
				(event.include_flashdisk_pouch as boolean | null) ?? null,
			souvenir_keychain_qty:
				(event.souvenir_keychain_qty as number | null) ?? null,
			souvenir_magnet_qty: (event.souvenir_magnet_qty as number | null) ?? null,
		},
		bundle:
			isCrew && bundle
				? { ...bundle, components: bundle.components.map(stripPrice) }
				: bundle,
		paid_addons: paid_addons.map((a) => ({
			...a,
			inventory_item: stripItem(a.inventory_item),
		})),
		bonuses: bonuses.map((b) => ({
			...b,
			inventory_item: stripItem(b.inventory_item),
		})),
		mappings: mappings.map((m) => ({ ...m, item: stripItem(m.item) })),
		cards,
		owners,
		spots: (() => {
			const unitCount = Math.max(1, Number(event.unit_count ?? 1));
			const over = (event.spots ?? []) as Array<{
				spot: number;
				frame_size: string | null;
			}>;
			return {
				unitCount,
				frames: Array.from({ length: unitCount }, (_, i) =>
					i === 0
						? ((event.frame_size as string | null) ?? null)
						: (over.find((x) => x.spot === i + 1)?.frame_size ??
							(event.frame_size as string | null) ??
							null),
				),
			};
		})(),
		custom_inventory: custom_inventory.map(stripPrice),
		crew,
		transport: event.transport_mode
			? {
					mode: event.transport_mode as "rental" | "online",
					vehicle: (event.transport_vehicle as string | null) ?? null,
				}
			: null,
		sameDay: await (async () => {
			const admin = createAdminClient();
			let q = admin
				.from("events")
				.select("id, client_name, start_time, transport_share_group")
				.eq("event_date", event.event_date)
				.neq("id", eventId)
				.is("deleted_at", null)
				.neq("status", "cancelled")
				.order("start_time");
			if (isCrew) {
				const { data: pegang } = await admin
					.from("crew_assignments")
					.select("event_id")
					.eq("user_id", me.profile.id);
				q = q.in(
					"id",
					(pegang ?? []).map((p) => p.event_id as string),
				);
			}
			const { data, error } = await q;
			if (error) console.error("[rekap] event hari yang sama:", error.message);
			const g = event.transport_share_group as string | null;
			return (data ?? []).map((e) => ({
				id: e.id as string,
				name: (e.client_name as string | null) ?? "Event",
				time: e.start_time ? String(e.start_time).slice(0, 5) : null,
				shared: !!g && e.transport_share_group === g,
			}));
		})(),
		uangJalan: await (async () => {
			// Crew tidak punya akses RLS ke buku uang jalan; yang dikirim hanya
			// jumlah yang diberikan owner per crew untuk acara ini.
			const { data: uj } = await createAdminClient()
				.from("uang_jalan")
				.select("user_id, amount, method")
				.eq("event_id", eventId)
				.eq("kind", "beri")
				.eq("is_reversed", false);
			const by = new Map<string, { amount: number; method: string | null }>();
			for (const r of uj ?? []) {
				const k = r.user_id as string;
				const cur = by.get(k) ?? { amount: 0, method: null };
				by.set(k, {
					amount: cur.amount + Number(r.amount ?? 0),
					method: (r.method as string | null) ?? cur.method,
				});
			}
			return {
				meId: me.profile.id,
				given: [...by].map(([user_id, v]) => ({ user_id, ...v })),
				eventDate: (event.event_date as string | null) ?? null,
			};
		})(),
	};
}

function snapshotValues(formData: FormData): Record<string, string> {
	const keys = [
		"cetak_total",
		"spot_cetak",
		"media_set_used",
		"sleeve_used",
		"flashdisk_used",
		"pouch_used",
		"photomagnet_used",
		"keychain_used",
		"custom_materials",
		"proof_photo_urls",
		"crew_notes",
		"transport_method",
		"transport_cost",
		"transport_proof_berangkat_url",
		"transport_proof_pulang_url",
		"bensin_cost",
		"toll_cost",
		"parking_cost",
		"konsumsi_cost",
		"extend_jam",
		"lainnya_items",
		"expense_paid_by",
		"expense_nota_urls",
	];
	const out: Record<string, string> = {};
	for (const k of keys) out[k] = String(formData.get(k) ?? "");
	return out;
}

/** Isian form rekap → objek mentah untuk RekapInputSchema. */
function rekapInputDari(formData: FormData) {
	return {
		cetak_total: formData.get("cetak_total"),
		spot_cetak: formData.get("spot_cetak"),
		media_set_used: formData.get("media_set_used"),
		sleeve_used: formData.get("sleeve_used"),
		flashdisk_used: formData.get("flashdisk_used"),
		pouch_used: formData.get("pouch_used"),
		photomagnet_used: formData.get("photomagnet_used"),
		keychain_used: formData.get("keychain_used"),
		custom_materials: formData.get("custom_materials"),
		proof_photo_urls: formData.get("proof_photo_urls"),
		crew_notes: formData.get("crew_notes"),
		transport_method: formData.get("transport_method"),
		transport_cost: formData.get("transport_cost"),
		transport_proof_berangkat_url: formData.get(
			"transport_proof_berangkat_url",
		),
		transport_proof_pulang_url: formData.get("transport_proof_pulang_url"),
		bensin_cost: formData.get("bensin_cost"),
		toll_cost: formData.get("toll_cost"),
		parking_cost: formData.get("parking_cost"),
		konsumsi_cost: formData.get("konsumsi_cost"),
		extend_jam: formData.get("extend_jam"),
		lainnya_items: formData.get("lainnya_items"),
		expense_paid_by: formData.get("expense_paid_by"),
		expense_nota_urls: formData.get("expense_nota_urls"),
		uj_terima: formData.get("uj_terima") ?? "0",
		uj_metode: formData.get("uj_metode") || null,
		uj_holder: formData.get("uj_holder") || null,
		uj_sisa: formData.get("uj_sisa") || null,
		uj_bukti_url: formData.get("uj_bukti_url") || null,
		uj_kembali_metode: formData.get("uj_kembali_metode") || null,
		uj_kembali_bukti_url: formData.get("uj_kembali_bukti_url") || null,
		uj_rincian: formData.get("uj_rincian") || null,
		uj_kembali_owner: formData.get("uj_kembali_owner") || null,
		uj_kembali_jumlah: formData.get("uj_kembali_jumlah") || null,
		uj_kembali_tanggal: formData.get("uj_kembali_tanggal") || null,
	};
}

export async function submitRekap(
	eventId: string,
	projectId: string,
	_prev: RekapFormState,
	formData: FormData,
): Promise<RekapFormState> {
	return simpanRekap(eventId, projectId, formData, {});
}

/**
 * Isi submitRekap. `diam` = jangan kabari owner (rekap gabungan mengirim satu
 * kabar untuk semua acaranya); `gabung` = tandai baris sebagai bagian rekap
 * gabungan (DR-103). Sengaja tidak diekspor: hanya submitRekap & gabungan.
 */
async function simpanRekap(
	eventId: string,
	projectId: string,
	formData: FormData,
	opts: {
		diam?: boolean;
		gabung?: { group: string; input: Record<string, string> };
	},
): Promise<RekapFormState> {
	const me = await requireOwnerOrCrew();

	const parsed = RekapInputSchema.safeParse(rekapInputDari(formData));
	if (!parsed.success) {
		return {
			errors: parsed.error.flatten().fieldErrors as RekapErrors,
			values: snapshotValues(formData),
		};
	}
	// Rincian per pemberi (owner 24 Nov 2026) jadi sumber angka uang jalan.
	const ujRincian = parsed.data.uj_rincian;
	if (ujRincian.length > 0) {
		parsed.data.uj_terima = ujRincian.reduce((t, r) => t + r.amount, 0);
		parsed.data.uj_metode = ujRincian[0].method;
		parsed.data.uj_bukti_url =
			ujRincian.find((r) => r.bukti_url)?.bukti_url ?? null;
	}
	// Sisa uang jalan dikembalikan lewat transfer → bukti transfer WAJIB (owner 2026-10-10).
	if (
		parsed.data.uj_terima > 0 &&
		parsed.data.uj_sisa === "kembalikan" &&
		parsed.data.uj_kembali_metode === "transfer" &&
		!parsed.data.uj_kembali_bukti_url
	) {
		return {
			errors: {
				_form: ["Upload bukti transfer pengembalian sisa uang jalan dulu, ya."],
			} as RekapErrors,
			values: snapshotValues(formData),
		};
	}
	// Pengembalian langsung dibukukan → penerimanya harus jelas.
	if (
		parsed.data.uj_terima > 0 &&
		parsed.data.uj_sisa === "kembalikan" &&
		!parsed.data.uj_kembali_owner
	) {
		return {
			errors: {
				_form: ["Pilih owner yang menerima pengembalian sisa uang jalan."],
			} as RekapErrors,
			values: snapshotValues(formData),
		};
	}

	const supabase = await createClient();

	// Authorization: crew can only submit rekap for events they're assigned
	// to. Owner-level can submit for any event (e.g. retroactive entries).
	if (me.profile.role === "crew") {
		const { data: assignment } = await supabase
			.from("crew_assignments")
			.select("id")
			.eq("event_id", eventId)
			.eq("user_id", me.profile.id)
			.maybeSingle();
		if (!assignment) {
			return {
				errors: {
					_form: ["Lo gak di-assign ke event ini, gak bisa submit rekap."],
				},
				values: snapshotValues(formData),
			};
		}
	}

	// Upsert by event_id (UNIQUE). Pull the prior quantities too so an owner
	// override can be recorded as a concrete diff in the audit note.
	const { data: existing } = await supabase
		.from("crew_rekap")
		.select(
			"id, status, is_approved, cetak_total, media_set_used, sleeve_used, flashdisk_used, pouch_used, photomagnet_used, keychain_used",
		)
		.eq("event_id", eventId)
		.maybeSingle();

	// Crew tidak boleh edit rekap yang sudah di-approve owner. Owner/super-admin
	// boleh re-submit kapan saja (di bawah: reverse commit lama → re-commit).
	if (existing && existing.is_approved === true && me.profile.role === "crew") {
		return {
			errors: {
				_form: [
					"Rekap sudah di-approve owner. Hubungi owner kalau perlu revisi.",
				],
			},
			values: snapshotValues(formData),
		};
	}

	// Rencana transport owner: mobil sewa = dibayar owner dengan harga yang
	// owner isi di halaman event. Rekap ikut rencana itu, apa pun isian form.
	const { data: eventSnap } = await supabase
		.from("events")
		.select(
			"frame_size, transport_mode, transport_rental_cost, transport_nota_url, transport_paid_by",
		)
		.eq("id", eventId)
		.maybeSingle();
	if (eventSnap?.transport_mode === "rental") {
		parsed.data.transport_method = "rental";
		parsed.data.transport_cost = Number(eventSnap.transport_rental_cost ?? 0);
		parsed.data.expense_paid_by = {
			...parsed.data.expense_paid_by,
			// Owner pembayar sewa (owner:<id>) → otomatis hutang ke dia.
			transport: normalizePayer(eventSnap.transport_paid_by ?? "owner"),
		};
		if (eventSnap.transport_nota_url) {
			parsed.data.expense_nota_urls = {
				...parsed.data.expense_nota_urls,
				transport: eventSnap.transport_nota_url as string,
			};
		}
	}

	// Bensin only relevant for rental method; zero-out for online/none to keep
	// the data clean (UI hides the input but defensively normalize here).
	const bensinCost =
		parsed.data.transport_method === "rental" ? parsed.data.bensin_cost : 0;
	// Transport proof only relevant for online method; clear urls otherwise.
	const proofBerangkat =
		parsed.data.transport_method === "online"
			? parsed.data.transport_proof_berangkat_url
			: null;
	const proofPulang =
		parsed.data.transport_method === "online"
			? parsed.data.transport_proof_pulang_url
			: null;
	// transport_cost is 0 when method = none
	const transportCost =
		parsed.data.transport_method === "none" ? 0 : parsed.data.transport_cost;

	// Snapshot event.frame_size at submit time. Kalau owner ubah event.frame_size
	// nanti (mis. typo correction), rekap tetap pakai snapshot frozen → preserves
	// historical accuracy untuk HPP calculation di settlement.
	const payload = {
		event_id: eventId,
		submitted_by: me.profile.id,
		// Advance the state machine past 'draft'. Without this the row keeps the
		// column DEFAULT 'draft', which misrepresents a submitted rekap. Owner
		// auto-approve below overrides this to 'reviewed'. A crew re-submit of a
		// previously rejected rekap also correctly moves it back to 'submitted'.
		status: "submitted" as const,
		frame_size_snapshot: eventSnap?.frame_size ?? null,
		cetak_total: parsed.data.cetak_total,
		spot_cetak: parsed.data.spot_cetak,
		media_set_used: parsed.data.media_set_used,
		sleeve_used: parsed.data.sleeve_used,
		flashdisk_used: parsed.data.flashdisk_used,
		pouch_used: parsed.data.pouch_used,
		photomagnet_used: parsed.data.photomagnet_used,
		keychain_used: parsed.data.keychain_used,
		custom_materials: parsed.data.custom_materials,
		proof_photo_urls: parsed.data.proof_photo_urls,
		crew_notes: parsed.data.crew_notes,
		transport_method: parsed.data.transport_method,
		transport_cost: transportCost,
		transport_proof_berangkat_url: proofBerangkat,
		transport_proof_pulang_url: proofPulang,
		bensin_cost: bensinCost,
		toll_cost: parsed.data.toll_cost,
		parking_cost: parsed.data.parking_cost,
		konsumsi_cost: parsed.data.konsumsi_cost,
		extend_jam: parsed.data.extend_jam || null,
		lainnya_items: parsed.data.lainnya_items.map(({ untuk: _u, ...r }) => r),
		expense_paid_by: parsed.data.expense_paid_by,
		expense_nota_urls: parsed.data.expense_nota_urls,
		uj_terima: parsed.data.uj_terima,
		uj_rincian:
			parsed.data.uj_terima > 0 && ujRincian.length > 0 ? ujRincian : null,
		uj_metode:
			parsed.data.uj_terima > 0 ? (parsed.data.uj_metode ?? null) : null,
		uj_holder:
			parsed.data.uj_terima > 0
				? (parsed.data.uj_holder ?? me.profile.id)
				: null,
		uj_sisa:
			parsed.data.uj_terima > 0 ? (parsed.data.uj_sisa ?? "potong_fee") : null,
		uj_bukti_url:
			parsed.data.uj_terima > 0 ? (parsed.data.uj_bukti_url ?? null) : null,
		uj_kembali_metode:
			parsed.data.uj_sisa === "kembalikan"
				? (parsed.data.uj_kembali_metode ?? "tunai")
				: null,
		uj_kembali_bukti_url:
			parsed.data.uj_sisa === "kembalikan"
				? (parsed.data.uj_kembali_bukti_url ?? null)
				: null,
		uj_kembali_owner:
			parsed.data.uj_sisa === "kembalikan"
				? (parsed.data.uj_kembali_owner ?? null)
				: null,
		uj_kembali_jumlah:
			parsed.data.uj_sisa === "kembalikan"
				? (parsed.data.uj_kembali_jumlah ?? null)
				: null,
		uj_kembali_tanggal:
			parsed.data.uj_sisa === "kembalikan"
				? (parsed.data.uj_kembali_tanggal ?? null)
				: null,
		// Rekap biasa tidak menyentuh tanda gabungan (koreksi owner tetap di grup).
		...(opts.gabung
			? { gabung_group: opts.gabung.group, gabung_input: opts.gabung.input }
			: {}),
	};

	if (existing) {
		// .select() WAJIB: kalau RLS menolak (rekap terkunci setelah settle, atau
		// bukan haknya), PostgREST tidak melempar error — UPDATE-nya cuma tidak
		// kena baris mana pun. Tanpa memeriksa jumlah baris, crew melihat "rekap
		// tersimpan" padahal isinya hilang.
		const { data: updated, error } = await supabase
			.from("crew_rekap")
			.update(payload)
			.eq("id", existing.id)
			.select("id");
		if (error) {
			return {
				errors: { _form: [error.message] },
				values: snapshotValues(formData),
			};
		}
		if (!updated || updated.length === 0) {
			return {
				errors: {
					_form: [
						"Rekap ini tidak bisa disimpan — biasanya karena sudah dikunci setelah event di-settle. Hubungi owner kalau masih ada yang perlu dikoreksi.",
					],
				},
				values: snapshotValues(formData),
			};
		}
	} else {
		const { error } = await supabase.from("crew_rekap").insert(payload);
		if (error) {
			return {
				errors: { _form: [error.message] },
				values: snapshotValues(formData),
			};
		}
	}

	// Audit note: when an owner edits an EXISTING rekap, record exactly which
	// quantities changed (vs the value already stored — typically the crew's
	// submission) so the change isn't silent. Falls back to the generic note.
	let ownerReviewNotes = "Auto-approve (owner submit)";
	if (me.profile.role !== "crew" && existing) {
		const numericChanges: Array<[string, number, number]> = [
			["cetak", existing.cetak_total, payload.cetak_total],
			["mediaset", existing.media_set_used, payload.media_set_used],
			["sleeve", existing.sleeve_used, payload.sleeve_used],
			["flashdisk", existing.flashdisk_used, payload.flashdisk_used],
			["pouch", existing.pouch_used, payload.pouch_used],
			["photomagnet", existing.photomagnet_used, payload.photomagnet_used],
			["keychain", existing.keychain_used, payload.keychain_used],
		];
		const diff = numericChanges
			.filter(([, before, after]) => Number(before ?? 0) !== Number(after ?? 0))
			.map(([label, before, after]) => `${label} ${before ?? 0}→${after ?? 0}`);
		if (diff.length > 0) {
			ownerReviewNotes = `Owner override: ${diff.join(", ")}`.slice(0, 480);
		}
	}

	// Owner/super-admin: submit = approve + commit sekaligus. Mereka adalah
	// otoritas review — tidak masuk akal approve diri sendiri. Crew: tetap
	// "submitted", owner yang review & approve nanti (commit stok di situ).
	if (me.profile.role !== "crew") {
		const { data: row } = await supabase
			.from("crew_rekap")
			.select(
				"id, event_id, is_approved, frame_size_snapshot, stock_committed_at, stock_movement_batch_id, cetak_total, spot_cetak, media_set_used, sleeve_used, flashdisk_used, pouch_used, photomagnet_used, keychain_used, custom_materials",
			)
			.eq("event_id", eventId)
			.maybeSingle();
		if (row) {
			// Re-submit owner: reverse commit lama dulu biar stok tidak dobel.
			if (row.stock_committed_at) {
				const rev = await reverseRekapStock(supabase, eventId, me.profile.id, {
					rekapId: row.id,
				});
				if (!rev.ok) {
					return {
						errors: { _form: [rev.error] },
						values: snapshotValues(formData),
					};
				}
			}
			const commit = await commitRekapStock(
				supabase,
				row as RekapStockSnapshot,
				me.profile.id,
				{
					isApproved: true,
					status: "reviewed",
					reviewNotes: ownerReviewNotes,
				},
			);
			if (!commit.ok) {
				return {
					errors: { _form: [commit.error] },
					values: snapshotValues(formData),
				};
			}
		}
	}

	// Laporan uang jalan crew langsung masuk buku (owner 24 Nov 2026) —
	// gagal tidak menggagalkan rekap; panel owner memperingatkan selisihnya.
	try {
		const uj = await syncUangJalanDariLaporan(
			createAdminClient(),
			eventId,
			me.profile.id,
			todayWIB(),
		);
		if (uj.catatan.length)
			console.error(
				`[rekap] uang jalan dari laporan (${eventId}):`,
				uj.catatan,
			);
	} catch (e) {
		console.error(`[rekap] uang jalan dari laporan (${eventId}):`, e);
	}

	// Biaya yang ditransfer owner tertentu langsung diantre jadi hutang ke owner.
	const ownerPaid = await syncOwnerPaidQueue(eventId, me.profile.id);
	if (!ownerPaid.ok)
		console.error(
			`[rekap] antrean hutang owner gagal (${eventId}): ${ownerPaid.error}`,
		);

	revalidatePath(`/operations/${projectId}/rekap`);
	revalidatePath(`/operations/${projectId}`);
	revalidatePath("/warehouse");
	// Crew-facing surfaces that show "Perlu submit rekap" / rekap status. Without
	// these the crew home + schedule keep serving stale router-cache entries and
	// a just-submitted event lingers under "Belum".
	revalidatePath("/crew");
	revalidatePath("/crew/jadwal");
	revalidatePath(`/crew/jadwal/${projectId}`);

	// Crew submit → ping owners to review. Owner self-submits don't notify (they
	// ARE the reviewer). Best-effort: never blocks the submit.
	//
	// Crew sering menekan submit lebih dari sekali (nambah nota, betulkan angka).
	// Kalau tiap submit mengirim pesan yang sama persis, grup owner melihat dua
	// "REKAP MASUK" identik dan mengira rekapnya dobel. Submit ke-2 dst. tetap
	// dikabarkan — supaya revisi tidak diam-diam — tapi dengan pesan berbeda.
	if (me.profile.role === "crew" && !opts.diam) {
		await notifyRekapSubmitted(eventId, projectId, me.profile.full_name, {
			isRevision: existing?.status === "submitted",
		});
	}
	return { success: true };
}

/** Field produksi (beda tiap acara) di rekap gabungan. */
const FIELD_PRODUKSI = [
	"cetak_total",
	"spot_cetak",
	"media_set_used",
	"sleeve_used",
	"flashdisk_used",
	"pouch_used",
	"photomagnet_used",
	"keychain_used",
	"custom_materials",
	"proof_photo_urls",
	"crew_notes",
	"extend_jam",
] as const;

/**
 * Rekap gabungan (DR-103): satu form untuk 2–4 acara crew di hari yang sama.
 * Produksi (cetak, bahan, bukti) diisi per acara; biaya perjalanan & uang jalan
 * diisi sekali lalu dibagi (`bagiUangHari`). Tiap acara tetap disimpan lewat
 * jalur rekap biasa (simpanRekap) — settle/stok/buku tidak berubah. Owner
 * dikabari sekali untuk semua acaranya.
 */
export async function submitRekapGabung(
	eventIds: string[],
	_prev: RekapFormState,
	formData: FormData,
): Promise<RekapFormState> {
	const me = await requireOwnerOrCrew();
	const values = snapshotValues(formData);
	const gagal = (msg: string): RekapFormState => ({
		errors: { _form: [msg] },
		values,
	});
	const ids = [...new Set(eventIds)].filter((x) => /^[0-9a-f-]{36}$/i.test(x));
	if (ids.length < 2 || ids.length > 4)
		return gagal("Rekap gabungan butuh 2 sampai 4 acara.");

	const admin = createAdminClient();
	const [{ data: evs }, { data: tugas }, { data: lama }] = await Promise.all([
		admin
			.from("events")
			.select(
				"id, project_id, client_name, event_date, start_time, status, deleted_at",
			)
			.in("id", ids),
		admin
			.from("crew_assignments")
			.select("event_id")
			.eq("user_id", me.profile.id)
			.in("event_id", ids),
		admin
			.from("crew_rekap")
			.select("event_id, is_approved, status, gabung_group")
			.in("event_id", ids),
	]);
	if (!evs || evs.length !== ids.length)
		return gagal("Ada acara yang tidak ditemukan. Muat ulang halaman.");
	if (evs.some((e) => e.deleted_at || e.status === "cancelled"))
		return gagal(
			"Ada acara yang sudah dihapus/dibatalkan. Muat ulang halaman.",
		);
	if (new Set(evs.map((e) => e.event_date)).size !== 1)
		return gagal("Rekap gabungan hanya untuk acara di tanggal yang sama.");
	if (me.profile.role === "crew") {
		const pegang = new Set((tugas ?? []).map((t) => t.event_id as string));
		if (ids.some((id) => !pegang.has(id)))
			return gagal("Kamu tidak bertugas di salah satu acara ini.");
		const disetujui = (lama ?? []).find((r) => r.is_approved === true);
		if (disetujui)
			return gagal(
				`Rekap ${evs.find((e) => e.id === disetujui.event_id)?.client_name ?? "salah satu acara"} sudah disetujui owner — tidak bisa ikut digabung.`,
			);
	}
	const urut = [...evs].sort((a, b) =>
		String(a.start_time ?? "").localeCompare(String(b.start_time ?? "")),
	);
	const urutIds = urut.map((e) => e.id as string);

	let produksi: Record<string, Record<string, string>> = {};
	try {
		produksi = JSON.parse(String(formData.get("gabung_produksi") ?? "{}"));
	} catch {}
	const alokasi: Partial<Record<KunciBiaya, string>> = {};
	try {
		const a = JSON.parse(String(formData.get("gabung_alokasi") ?? "{}"));
		for (const k of KUNCI_BIAYA)
			if (typeof a?.[k] === "string" && urutIds.includes(a[k]))
				alokasi[k] = a[k];
	} catch {}

	// Uang harian dibaca dengan skema yang sama (produksi diisi pengganti valid).
	const uang = RekapInputSchema.safeParse({
		...rekapInputDari(formData),
		proof_photo_urls: "https://gabung.invalid/x",
	});
	if (!uang.success)
		return {
			errors: uang.error.flatten().fieldErrors as RekapErrors,
			values,
		};
	const u = uang.data;
	const holder = u.uj_holder ?? me.profile.id;
	const { data: manualRows } = await admin
		.from("uang_jalan")
		.select("event_id, owner_id, amount")
		.in("event_id", urutIds)
		.eq("user_id", holder)
		.eq("kind", "beri")
		.eq("is_reversed", false)
		.eq("dari_laporan", false);
	const manual: Record<
		string,
		Array<{ owner_id: string | null; amount: number }>
	> = {};
	for (const m of manualRows ?? []) {
		const id = m.event_id as string;
		manual[id] = [
			...(manual[id] ?? []),
			{
				owner_id: (m.owner_id as string | null) ?? null,
				amount: Number(m.amount ?? 0),
			},
		];
	}
	const bagian = bagiUangHari(
		{
			transport_cost: u.transport_method === "none" ? 0 : u.transport_cost,
			bensin_cost: u.transport_method === "rental" ? u.bensin_cost : 0,
			toll_cost: u.toll_cost,
			parking_cost: u.parking_cost,
			konsumsi_cost: u.konsumsi_cost,
			lainnya_items: u.lainnya_items,
			expense_paid_by: u.expense_paid_by,
			uj_terima: u.uj_terima,
			uj_holder: u.uj_terima > 0 || u.uj_rincian.length ? holder : null,
			uj_sisa: u.uj_sisa ?? null,
			uj_kembali_jumlah: u.uj_kembali_jumlah ?? null,
			uj_rincian: u.uj_rincian,
		},
		urutIds,
		alokasi,
		manual,
	);

	// Satu FormData per acara: produksi acara itu + bagian uangnya.
	const fds = urut.map((ev, i) => {
		const fd = new FormData();
		for (const k of FIELD_UANG) {
			const v = formData.get(k);
			if (typeof v === "string") fd.set(k, v);
		}
		const p = produksi[ev.id as string] ?? {};
		for (const k of FIELD_PRODUKSI)
			if (typeof p[k] === "string") fd.set(k, p[k]);
		const b = bagian[i];
		fd.set("transport_cost", String(b.transport_cost));
		fd.set("bensin_cost", String(b.bensin_cost));
		fd.set("toll_cost", String(b.toll_cost));
		fd.set("parking_cost", String(b.parking_cost));
		fd.set("konsumsi_cost", String(b.konsumsi_cost));
		fd.set("lainnya_items", JSON.stringify(b.lainnya_items));
		fd.set("uj_terima", String(b.uj_terima));
		fd.set(
			"uj_rincian",
			b.uj_rincian.length ? JSON.stringify(b.uj_rincian) : "",
		);
		if (b.uj_kembali_jumlah != null)
			fd.set("uj_kembali_jumlah", String(b.uj_kembali_jumlah));
		else fd.delete("uj_kembali_jumlah");
		return fd;
	});
	// Cek semua acara dulu sebelum ada yang disimpan.
	for (const [i, ev] of urut.entries()) {
		const cek = RekapInputSchema.safeParse(rekapInputDari(fds[i]));
		const pesan = cek.success
			? Number(produksi[ev.id as string]?.cetak_total ?? 0) > 0
				? null
				: "total cetak belum diisi"
			: cek.error.issues[0]?.message;
		if (pesan) return gagal(`${ev.client_name}: ${pesan}`);
	}

	const grupLama = [
		...new Set((lama ?? []).map((r) => r.gabung_group).filter(Boolean)),
	];
	const group =
		grupLama.length === 1 &&
		(lama ?? []).every((r) => r.gabung_group === grupLama[0])
			? (grupLama[0] as string)
			: randomUUID();
	const input: Record<string, string> = {
		...Object.fromEntries(
			FIELD_UANG.map((k) => [k, String(formData.get(k) ?? "")]),
		),
		gabung_alokasi: JSON.stringify(alokasi),
	};
	for (const [i, ev] of urut.entries()) {
		const res = await simpanRekap(
			ev.id as string,
			ev.project_id as string,
			fds[i],
			{
				diam: true,
				gabung: { group, input },
			},
		);
		if (res?.errors) {
			const msg =
				res.errors._form?.[0] ??
				Object.values(res.errors).flat().filter(Boolean)[0] ??
				"gagal disimpan";
			const sudah = urut.slice(0, i).map((e) => e.client_name);
			return gagal(
				`${ev.client_name}: ${msg}${sudah.length ? ` (rekap ${sudah.join(", ")} sudah tersimpan — perbaiki lalu kirim lagi)` : ""}`,
			);
		}
	}
	// Ganti grup: rekap yang dulu satu grup tapi tidak ikut lagi dilepas.
	await admin
		.from("crew_rekap")
		.update({ gabung_group: null, gabung_input: null })
		.eq("gabung_group", group)
		.not("event_id", "in", `(${urutIds.join(",")})`);

	// Mobil sewa yang dipakai bersama → sewa dibagi rata (DR-069).
	if (u.transport_method === "rental") {
		const res = await bagiMobilDariRekap(urutIds[0], urutIds.slice(1)).catch(
			(e: unknown) => ({ ok: false as const, error: String(e) }),
		);
		if (!res.ok)
			console.error(
				`[rekap-gabung] bagi mobil (${urutIds.join(",")}):`,
				res.error,
			);
	}

	if (me.profile.role === "crew")
		await notifyRekapGabungSubmitted(urutIds, me.profile.full_name, {
			isRevision: (lama ?? []).some((r) => r.status === "submitted"),
		});
	return { success: true };
}

type RekapStockSnapshot = {
	id: string;
	event_id: string;
	is_approved: boolean | null;
	frame_size_snapshot: string | null;
	stock_committed_at: string | null;
	stock_movement_batch_id: string | null;
	cetak_total: number;
	/** Event multi-spot: cetak per spot ({"1": 134, "2": 256}). */
	spot_cetak?: unknown;
	media_set_used: number;
	sleeve_used: number;
	flashdisk_used: number;
	pouch_used: number;
	photomagnet_used: number;
	keychain_used: number;
	custom_materials: Record<string, number> | null;
};

// DeductionLine now lives in @/lib/rekap/project-demand (shared with the
// pre-event forecast projector).

/**
 * Compute the deduction plan for a rekap (Inventory v2, 2026-05-21).
 *
 * New model:
 *   - 1 event = 1 frame_size (business rule, no mix)
 *   - Media + Sleeve consumption derived from event.frame_size + cetak_total
 *   - Add-on consumables (flashdisk, pouch, photomagnet, keychain) flat 1:1
 *   - No more rekap_field_mapping query — hardcoded recipe (data was
 *     migration drift target; user signed off on hardcoded canonical recipe)
 *
 * Capacity (per 1 roll):
 *   - MEDIA-BASIC: 700 prints 4R OR 1400 prints 2R
 *   - MEDIA-PERF:  1400 prints polaroid
 *
 * NUMERIC fractional rolls supported (stock_movements.quantity is NUMERIC(12,4)
 * post-2026-05-21 migration).
 *
 * Custom materials + event bonuses preserved unchanged.
 */
async function planRekapDeduction(
	supabase: Awaited<ReturnType<typeof createClient>>,
	rekap: RekapStockSnapshot,
): Promise<{
	lines: DeductionLine[];
	missingMappings: RekapField[];
	/** true = ada cetakan tapi frame size event belum ditentukan. */
	unknownFrameSize: boolean;
}> {
	const [{ data: event, error: eventErr }, { data: items, error: itemsErr }] =
		await Promise.all([
			// Only frame_size is needed here; the package bundle BOM + bonuses are
			// handled by projectEventLinesFromSpec (shared with the forecast).
			supabase
				.from("events")
				.select("frame_size, unit_count, spots")
				.eq("id", rekap.event_id)
				.maybeSingle(),
			supabase
				.from("inventory_items")
				.select("id, sku, name, unit, unit_conversion, purchase_price_avg")
				.in("sku", [
					"MEDIA-BASIC",
					"MEDIA-PERF",
					"SLEEVE-4R",
					"SLEEVE-2R",
					"SLEEVE-PR",
					"FLASHDISK",
					"FD-BOX",
					"POUCH",
					"PHOTOMAGNET",
					"KEY-FRAME",
					"KEY-STRAP",
				])
				.is("deleted_at", null),
		]);

	// Baca gagal HARUS menghentikan perencanaan, bukan menghasilkan rencana
	// kosong. Kalau `items` null, itemsBySku kosong → SEMUA baris jatuh ke
	// missingMappings → commitRekapStock mengirim p_movements: [] dan
	// hpp_total: 0. Rekap tetap jadi "reviewed", stock_committed_at terisi,
	// stok tidak berkurang sepeser pun, lalu event di-settle dengan HPP Rp0 →
	// margin kotor 100% palsu dan tidak ada error di mana pun.
	if (eventErr) {
		throw new Error(`Gagal membaca data event: ${eventErr.message}`);
	}
	if (itemsErr) {
		throw new Error(`Gagal membaca master inventory: ${itemsErr.message}`);
	}

	// Use the FROZEN snapshot taken at submit time, not live event.frame_size.
	// If the owner corrects event.frame_size after submit, the stock deduction +
	// HPP must still reflect what the crew actually shot. Matches the COALESCE
	// pattern used by calculate_recap_hpp / settle_event / stock validators.
	const frameSize = (
		(rekap.frame_size_snapshot as string | null) ??
		(event?.frame_size as string | null) ??
		""
	).trim();
	const cetakTotal = Number(rekap.cetak_total ?? 0);

	const itemsBySku = new Map(
		(items ?? []).map((it) => [
			it.sku,
			it as {
				id: string;
				sku: string;
				name: string;
				unit: string;
				unit_conversion: unknown;
				purchase_price_avg: number | null;
			},
		]),
	);

	/**
	 * Per-print roll consumption, sourced from inventory_items.unit_conversion
	 * (v2 shape). Fall back to legacy hardcoded ratio if lookup fails — this
	 * keeps rekap deduction working even if a future migration drops the
	 * consumption unit row by accident.
	 */
	function rollPerPrint(
		mediaSku: "MEDIA-BASIC" | "MEDIA-PERF",
		lembarUnit: "lembar_4r" | "lembar_2r" | "lembar_polaroid",
		fallback: number,
	): number {
		const item = itemsBySku.get(mediaSku);
		if (!item) return fallback;
		try {
			const map = normalizeConversion(item.unit_conversion, item.unit);
			// 1 lembar_X converted to base (roll) = roll cost of 1 print.
			return toBase(1, lembarUnit, map);
		} catch {
			return fallback;
		}
	}

	// Custom-material SKU lookup (preserved from v1)
	const customSkus: string[] = rekap.custom_materials
		? Object.keys(rekap.custom_materials).filter(
				(k) => Number(rekap.custom_materials?.[k] ?? 0) > 0,
			)
		: [];
	if (customSkus.length > 0) {
		const { data: customItems } = await supabase
			.from("inventory_items")
			.select("id, sku, name, purchase_price_avg")
			.in("sku", customSkus)
			.is("deleted_at", null);
		for (const it of customItems ?? []) {
			if (!itemsBySku.has(it.sku)) {
				itemsBySku.set(it.sku, it as never);
			}
		}
	}

	// Per-frame-size recipe (data-driven from user's spec 2026-05-21)
	const SIZE_RECIPE: Record<
		string,
		{
			mediaSku: "MEDIA-BASIC" | "MEDIA-PERF";
			mediaQtyPerPrint: number; // roll units per single print
			sleeveSku: "SLEEVE-4R" | "SLEEVE-2R" | "SLEEVE-PR";
		}
	> = {
		"4R": {
			mediaSku: "MEDIA-BASIC",
			mediaQtyPerPrint: rollPerPrint("MEDIA-BASIC", "lembar_4r", 1 / 700),
			sleeveSku: "SLEEVE-4R",
		},
		"2R": {
			mediaSku: "MEDIA-BASIC",
			mediaQtyPerPrint: rollPerPrint("MEDIA-BASIC", "lembar_2r", 1 / 1400),
			sleeveSku: "SLEEVE-2R",
		},
		polaroid: {
			mediaSku: "MEDIA-PERF",
			mediaQtyPerPrint: rollPerPrint("MEDIA-PERF", "lembar_polaroid", 1 / 1400),
			sleeveSku: "SLEEVE-PR",
		},
	};

	const lines: DeductionLine[] = [];
	const missingMappings: RekapField[] = [];

	// Media + Sleeve derivation. Resepnya DITENTUKAN ukuran cetak: tanpa ukuran
	// tidak ada media & sleeve yang bisa dihitung. Event multi-spot dengan
	// ukuran berbeda (mis. spot 1 4R, spot 2 2R): tiap spot dipotong sesuai
	// ukurannya — dulu semua dihitung ukuran spot 1 dan crew harus mencatat
	// kertas ukuran lain manual lewat "Tambah item lain" (sering terlewat).
	const ukuranSpot = eventSpots({
		unit_count: event?.unit_count as number | null,
		spots: event?.spots,
		frame_size: frameSize || null,
	}).map((sp) => sp.frame_size);
	const perUkuran = cetakPerUkuran(cetakTotal, rekap.spot_cetak, ukuranSpot);

	// Ada cetakan tapi ukurannya tidak dikenal (frame size masih "menyusul").
	// Dulu blok di bawah ini hanya di-skip diam-diam: rencana keluar TANPA baris
	// media & sleeve, jadi stok media/sleeve tidak pernah berkurang dan HPP
	// event kehilangan komponen terbesarnya — tanpa satu pun peringatan.
	// Sekarang ini diperlakukan sama dengan SKU yang hilang: commit ditolak
	// sampai ukurannya diisi.
	if ([...perUkuran.keys()].some((size) => !SIZE_RECIPE[size])) {
		missingMappings.push("cetak_total", "sleeve_used");
	}

	// Satu baris per SKU (4R & 2R sama-sama MEDIA-BASIC → digabung).
	const perSku = new Map<
		string,
		{ qty: number; bucket: "mediaset" | "sleeve" }
	>();
	for (const [size, n] of perUkuran) {
		const recipe = SIZE_RECIPE[size];
		if (!recipe) continue;
		const media = perSku.get(recipe.mediaSku) ?? { qty: 0, bucket: "mediaset" };
		media.qty += n * recipe.mediaQtyPerPrint;
		perSku.set(recipe.mediaSku, media);
		const sleeve = perSku.get(recipe.sleeveSku) ?? { qty: 0, bucket: "sleeve" };
		sleeve.qty += n; // 1:1 with prints
		perSku.set(recipe.sleeveSku, sleeve);
	}
	for (const [sku, { qty, bucket }] of perSku) {
		const item = itemsBySku.get(sku);
		if (!item) {
			missingMappings.push(
				bucket === "mediaset" ? "cetak_total" : "sleeve_used",
			);
			continue;
		}
		lines.push({
			item_id: item.id,
			sku: item.sku,
			name: item.name,
			qty,
			unit_cost: Number(item.purchase_price_avg ?? 0),
			source_label: bucket === "mediaset" ? "cetak_total" : "sleeve_used",
			bucket,
		});
	}

	// Assembly-component recipes (Inventory v2, 2026-05-21).
	// 1 crew-recorded unit → N inventory SKU deductions. Flashdisk + keychain
	// are component-level (FLASHDISK + FD-BOX, KEY-FRAME + KEY-STRAP) since
	// owner buys parts separately and assembles per event. Pouch + photomagnet
	// stay 1:1 — they don't have separable sub-components.
	const HARDCODED_ASSEMBLY: Array<{
		field: Exclude<
			RekapField,
			"cetak_total" | "media_set_used" | "sleeve_used"
		>;
		components: Array<{ sku: string; qtyPerUnit: number }>;
	}> = [
		{
			// 1 flashdisk diberikan ke klien = unit Flashdisk + Box + Pouch (1:1:1).
			// Box berisi flashdisk, lalu dimasukkan ke pouch — tiga-tiganya pasti
			// terpakai. Pouch standalone (untuk cetak foto tanpa flashdisk) tetap
			// dihitung lewat field pouch_used terpisah.
			field: "flashdisk_used",
			components: [
				{ sku: "FLASHDISK", qtyPerUnit: 1 },
				{ sku: "FD-BOX", qtyPerUnit: 1 },
				{ sku: "POUCH", qtyPerUnit: 1 },
			],
		},
		{
			field: "pouch_used",
			components: [{ sku: "POUCH", qtyPerUnit: 1 }],
		},
		{
			field: "photomagnet_used",
			components: [{ sku: "PHOTOMAGNET", qtyPerUnit: 1 }],
		},
		{
			field: "keychain_used",
			components: [
				{ sku: "KEY-FRAME", qtyPerUnit: 1 },
				{ sku: "KEY-STRAP", qtyPerUnit: 1 },
			],
		},
	];

	// B: resep assembly data-driven — baca dari tabel rekap_assembly_rules.
	// Fallback ke HARDCODED_ASSEMBLY kalau tabel kosong/error → tanpa regresi.
	type AssemblyRule = (typeof HARDCODED_ASSEMBLY)[number];
	const { data: ruleRows } = await supabase
		.from("rekap_assembly_rules")
		.select("rekap_field, component_sku, qty_per_unit, sort_order")
		.eq("is_active", true)
		.order("rekap_field", { ascending: true })
		.order("sort_order", { ascending: true });

	// Muat komponen SKU yang belum ada di itemsBySku (kalau owner pakai SKU baru).
	const ruleSkus = Array.from(
		new Set(
			((ruleRows ?? []) as Array<{ component_sku: string }>).map(
				(r) => r.component_sku,
			),
		),
	);
	const missingRuleSkus = ruleSkus.filter((s) => !itemsBySku.has(s));
	if (missingRuleSkus.length > 0) {
		const { data: more } = await supabase
			.from("inventory_items")
			.select("id, sku, name, unit, unit_conversion, purchase_price_avg")
			.in("sku", missingRuleSkus)
			.is("deleted_at", null);
		for (const it of more ?? []) {
			if (!itemsBySku.has(it.sku)) itemsBySku.set(it.sku, it as never);
		}
	}

	let ASSEMBLY_RULES: AssemblyRule[];
	if (ruleRows && ruleRows.length > 0) {
		const byField = new Map<string, AssemblyRule["components"]>();
		for (const r of ruleRows as Array<{
			rekap_field: string;
			component_sku: string;
			qty_per_unit: number;
		}>) {
			const arr = byField.get(r.rekap_field) ?? [];
			arr.push({ sku: r.component_sku, qtyPerUnit: Number(r.qty_per_unit) });
			byField.set(r.rekap_field, arr);
		}
		ASSEMBLY_RULES = Array.from(byField.entries()).map(
			([field, components]) => ({
				field: field as AssemblyRule["field"],
				components,
			}),
		);
	} else {
		ASSEMBLY_RULES = HARDCODED_ASSEMBLY;
	}

	for (const { field, components } of ASSEMBLY_RULES) {
		const qty = Number(rekap[field] ?? 0);
		if (qty <= 0) continue;
		for (const { sku, qtyPerUnit } of components) {
			const item = itemsBySku.get(sku);
			if (!item) {
				if (!missingMappings.includes(field)) missingMappings.push(field);
				continue;
			}
			lines.push({
				item_id: item.id,
				sku: item.sku,
				name: item.name,
				qty: qty * qtyPerUnit,
				unit_cost: Number(item.purchase_price_avg ?? 0),
				source_label: components.length > 1 ? `${field} → ${sku}` : field,
				// Bucket per-KOMPONEN (bukan per-field): pouch yang ikut flashdisk
				// harus masuk bucket "pouch" supaya kredit persediaan settlement
				// (1-203) cocok dgn stok pouch fisik — bukan ke 1-202 (flashdisk).
				bucket: bucketForSku(item.sku),
			});
		}
	}

	if (rekap.custom_materials) {
		for (const [sku, qtyRaw] of Object.entries(rekap.custom_materials)) {
			const qty = Number(qtyRaw ?? 0);
			if (qty <= 0) continue;
			const item = itemsBySku.get(sku);
			if (!item) continue; // silently skip unknown SKU
			lines.push({
				item_id: item.id,
				sku: item.sku,
				name: item.name,
				qty,
				unit_cost: Number(item.purchase_price_avg ?? 0),
				source_label: `extra: ${sku}`,
				bucket: "other",
			});
		}
	}

	// Bonuses (event_bonuses) + package bundle BOM — the deterministic,
	// event-spec-derivable lines. Extracted into projectEventLinesFromSpec so
	// the same logic feeds the pre-event warehouse forecast (Phase 3). The
	// bundle dedup must see the lines built above (media/sleeve/assembly/custom),
	// so we pass their item_ids — preserving the original behaviour exactly.
	const specLines = await projectEventLinesFromSpec(
		supabase,
		rekap.event_id,
		new Set(lines.map((l) => l.item_id)),
	);
	lines.push(...specLines);

	// Round semua qty ke presisi ledger (NUMERIC(12,4)) supaya snapshot HPP
	// (bucketHpp) == nilai stok yang ter-simpan di stock_movements, exact.
	for (const l of lines) l.qty = roundQty(l.qty);

	return {
		lines,
		missingMappings,
		unknownFrameSize: [...perUkuran.keys()].some((size) => !SIZE_RECIPE[size]),
	};
}

function buildRefId(direction: "in" | "out") {
	const code = direction === "in" ? "I" : "O";
	const r = Math.floor(Math.random() * 99_999_999)
		.toString()
		.padStart(8, "0");
	return `MOV-${code}-${r}`;
}

/**
 * Commit stok + HPP snapshot + status approval secara ATOMIC via the
 * commit_rekap_stock RPC (one DB transaction). Sebelumnya insert movements +
 * update crew_rekap dilakukan terpisah → kalau yang kedua gagal, movements
 * yatim & stock_committed_at NULL → retry double-deduct. RPC menutup celah itu.
 */
async function commitRekapStock(
	supabase: Awaited<ReturnType<typeof createClient>>,
	rekap: RekapStockSnapshot,
	actorId: string,
	review: {
		isApproved?: boolean;
		status?: string;
		reviewNotes?: string | null;
	},
): Promise<{ ok: true } | { ok: false; error: string }> {
	const plan = await planRekapDeduction(supabase, rekap);

	// SKU yang tak ter-resolve = potongan stok & HPP yang hilang diam-diam.
	// Tolak commit daripada membekukan stock_committed_at dengan rencana
	// bolong: sekali ter-commit, jalur ini tidak akan mengulang dan event
	// ter-settle memakai HPP yang kurang.
	if (plan.missingMappings.length > 0) {
		// Penyebab paling sering bukan master inventory, tapi ukuran cetak yang
		// belum ditentukan — sebutkan terus terang supaya owner tahu harus ke mana.
		if (plan.unknownFrameSize) {
			return {
				ok: false,
				error:
					"Commit dibatalkan — ukuran cetak (frame size) event ini masih 'menyusul', " +
					"jadi media & sleeve tidak bisa dihitung dan stoknya tidak bisa dipotong. " +
					"Tentukan ukurannya di halaman event dulu, baru approve rekap ini.",
			};
		}
		return {
			ok: false,
			error:
				`Commit dibatalkan — SKU inventory untuk field berikut tidak ditemukan: ${plan.missingMappings.join(", ")}. ` +
				"Lengkapi master inventory dulu supaya stok & HPP tidak tercatat kurang.",
		};
	}

	const snapshot = bucketHpp(plan.lines);
	const batchId = plan.lines.length > 0 ? randomUUID() : null;
	const movements = plan.lines.map((l) => ({
		ref_id: buildRefId("out"),
		item_id: l.item_id,
		quantity: l.qty,
		unit_cost: l.unit_cost,
		source_description: `Rekap approved (${l.source_label})`,
		notes: `Auto-deduct — batch ${(batchId ?? "").slice(0, 8)}`,
	}));
	const { error } = await supabase.rpc("commit_rekap_stock", {
		p_rekap_id: rekap.id,
		p_event_id: rekap.event_id,
		p_actor: actorId,
		p_movements: movements,
		p_hpp_snapshot: snapshot,
		p_hpp_total: snapshot.total,
		p_batch_id: batchId,
		p_is_approved: review.isApproved ?? true,
		p_status: review.status ?? "reviewed",
		p_review_notes: review.reviewNotes ?? null,
	});
	if (error)
		return { ok: false, error: `Gagal commit rekap: ${error.message}` };

	// Best-effort: stok baru saja turun — cek apakah item yang terpakai kini
	// kurang untuk event mendatang, lalu kabari owner (in-app + Telegram).
	// Momen inilah satu-satunya saat stok turun banyak sekaligus; tanpa ini
	// owner harus ingat membuka Forecast sendiri.
	try {
		const { data: ev } = await supabase
			.from("events")
			.select("project_id, client_name")
			.eq("id", rekap.event_id)
			.maybeSingle();
		await alertRestockAfterCommit(
			[...new Set(plan.lines.map((l) => l.item_id))],
			{
				eventId: rekap.event_id,
				projectId: (ev?.project_id as string) ?? "",
				clientName: (ev?.client_name as string) ?? null,
			},
		);
	} catch (e) {
		console.error("[rekap] restock alert:", e);
	}

	return { ok: true };
}

/**
 * Reverse NET konsumsi stok rekap untuk satu event (insert 'in' offset sebesar
 * Σout − Σin per item). Idempotent-ish — dipakai sebelum owner re-commit supaya
 * stok tidak dobel-potong saat re-submit.
 */
async function reverseRekapStock(
	supabase: Awaited<ReturnType<typeof createClient>>,
	eventId: string,
	actorId: string,
	opts: { rekapId: string; reject?: boolean; reviewNotes?: string | null },
): Promise<{ ok: true } | { ok: false; error: string }> {
	const { data: moves, error: movesErr } = await supabase
		.from("stock_movements")
		.select("item_id, quantity, direction, unit_cost")
		.eq("source", "rekap_consumption")
		.eq("source_id", eventId);

	// Error di sini TIDAK boleh diabaikan: `moves` jadi null → `reversals`
	// kosong → RPC tetap jalan dan membersihkan stock_committed_at, padahal
	// tidak ada satu pun stok yang dikembalikan. Owner submit ulang rekap →
	// commitRekapStock memotong konsumsi penuh untuk KEDUA kalinya.
	if (movesErr) {
		return {
			ok: false,
			error: `Gagal membaca stok terpakai: ${movesErr.message}. Reversal dibatalkan supaya stok tidak terpotong dua kali.`,
		};
	}

	const net = new Map<string, { qty: number; cost: number }>();
	for (const m of (moves ?? []) as Array<{
		item_id: string;
		quantity: number;
		direction: string;
		unit_cost: number;
	}>) {
		const sign = m.direction === "out" ? 1 : -1;
		const cur = net.get(m.item_id) ?? {
			qty: 0,
			cost: Number(m.unit_cost) || 0,
		};
		cur.qty += sign * (Number(m.quantity) || 0);
		net.set(m.item_id, cur);
	}
	const label = opts.reject
		? "Reversal: rekap rejected"
		: "Reversal: owner re-submit rekap";
	const reversals = [];
	for (const [item_id, v] of net) {
		if (v.qty > 0) {
			reversals.push({
				ref_id: buildRefId("in"),
				item_id,
				quantity: v.qty,
				unit_cost: v.cost,
				source_description: label,
				notes: label,
			});
		}
	}
	// Atomic: insert reversals + clear the commit (+ mark rejected) in one tx.
	// Net-based above → re-running after success inserts nothing (idempotent).
	const { error } = await supabase.rpc("reverse_rekap_stock", {
		p_rekap_id: opts.rekapId,
		p_event_id: eventId,
		p_actor: actorId,
		p_reversals: reversals,
		p_reject: opts.reject ?? false,
		p_review_notes: opts.reviewNotes ?? null,
	});
	if (error)
		return { ok: false, error: `Gagal reverse stok: ${error.message}` };
	return { ok: true };
}

/**
 * Safety-net sebelum settle: pastikan rekap sudah commit stok + snapshot.
 * Owner-level. Kalau owner isi rekap sendiri & belum ke-commit, ini auto-commit
 * (approve diri = otomatis) → owner tinggal klik Settle, tidak perlu approve
 * terpisah. No-op kalau sudah committed (idempotent).
 */
export async function ensureRekapCommitted(
	eventId: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
	const me = await requireOwnerLevel();
	const supabase = await createClient();
	const { data: row } = await supabase
		.from("crew_rekap")
		.select(
			"id, event_id, is_approved, frame_size_snapshot, stock_committed_at, stock_movement_batch_id, cetak_total, spot_cetak, media_set_used, sleeve_used, flashdisk_used, pouch_used, photomagnet_used, keychain_used, custom_materials",
		)
		.eq("event_id", eventId)
		.maybeSingle();
	if (!row)
		return { ok: false, error: "Rekap belum di-submit untuk event ini." };
	if (row.stock_committed_at) return { ok: true }; // sudah committed — no-op
	const commit = await commitRekapStock(
		supabase,
		row as RekapStockSnapshot,
		me.profile.id,
		{
			isApproved: true,
			status: "reviewed",
			reviewNotes: "Auto-approve (owner settle)",
		},
	);
	if (!commit.ok) return { ok: false, error: commit.error };
	return { ok: true };
}

/**
 * Dry-run HPP (read-only) dari plan konsumsi kanonik — dipakai profit preview
 * saat rekap belum punya hpp_snapshot, supaya preview == hasil settle (bukan
 * pakai calculate_recap_hpp lama yang bisa drifted). Owner-level.
 */
export async function previewRekapHpp(
	eventId: string,
): Promise<HppBreakdown | null> {
	await requireOwnerLevel();
	const supabase = await createClient();
	const { data: row } = await supabase
		.from("crew_rekap")
		.select(
			"id, event_id, is_approved, frame_size_snapshot, stock_committed_at, stock_movement_batch_id, cetak_total, spot_cetak, media_set_used, sleeve_used, flashdisk_used, pouch_used, photomagnet_used, keychain_used, custom_materials",
		)
		.eq("event_id", eventId)
		.maybeSingle();
	if (!row) return null;
	const plan = await planRekapDeduction(supabase, row as RekapStockSnapshot);
	return bucketHpp(plan.lines);
}

/**
 * Public action: returns deduction lines for an unapproved rekap so the
 * UI can show a preview before owner clicks "Approve". Owner-level only.
 */
export async function getRekapApprovalPreview(rekapId: string): Promise<
	| {
			ok: true;
			lines: DeductionLine[];
			missingMappings: RekapField[];
			/** true = ada cetakan tapi ukuran cetak event belum ditentukan. */
			unknownFrameSize: boolean;
			autoDeductEnabled: boolean;
			alreadyCommitted: boolean;
			/** Live warehouse stock per item_id — for before→after display. */
			stockByItem: Record<string, number>;
	  }
	| { ok: false; error: string }
> {
	await requireOwnerLevel();
	const supabase = await createClient();

	const { data: rekap, error } = await supabase
		.from("crew_rekap")
		.select(
			"id, event_id, is_approved, frame_size_snapshot, stock_committed_at, stock_movement_batch_id, cetak_total, spot_cetak, media_set_used, sleeve_used, flashdisk_used, pouch_used, photomagnet_used, keychain_used, custom_materials",
		)
		.eq("id", rekapId)
		.maybeSingle();
	if (error || !rekap) {
		return { ok: false, error: error?.message ?? "Rekap tidak ditemukan" };
	}

	const plan = await planRekapDeduction(supabase, rekap as RekapStockSnapshot);

	// Live stock per consumed item (one batched RPC) → lets the UI show
	// stok awal → penggunaan → stok akhir. For a not-yet-committed rekap this is
	// the stock BEFORE this event; for a committed one it's already AFTER.
	const itemIds = [...new Set(plan.lines.map((l) => l.item_id))];
	const stockByItem: Record<string, number> = {};
	if (itemIds.length > 0) {
		const { data: levels } = await supabase.rpc("get_stock_levels", {
			p_item_ids: itemIds,
		});
		for (const r of (levels ?? []) as Array<{
			item_id: string;
			stock: number;
		}>) {
			stockByItem[r.item_id] = Number(r.stock);
		}
	}

	return {
		ok: true,
		lines: plan.lines,
		missingMappings: plan.missingMappings,
		unknownFrameSize: plan.unknownFrameSize,
		// Deduksi stok + snapshot HPP selalu jalan saat approval (single engine).
		autoDeductEnabled: true,
		alreadyCommitted: rekap.stock_committed_at !== null,
		stockByItem,
	};
}

export async function reviewRekap(
	rekapId: string,
	projectId: string,
	approved: boolean,
	notes: string,
): Promise<{ error?: string }> {
	const me = await requireOwnerLevel();
	const supabase = await createClient();

	// Read pre-update state to decide stock side-effects
	const { data: existing } = await supabase
		.from("crew_rekap")
		.select(
			"id, event_id, is_approved, frame_size_snapshot, stock_committed_at, stock_movement_batch_id, cetak_total, spot_cetak, media_set_used, sleeve_used, flashdisk_used, pouch_used, photomagnet_used, keychain_used, custom_materials",
		)
		.eq("id", rekapId)
		.maybeSingle();
	if (!existing) return { error: "Rekap tidak ditemukan" };

	const wasApproved = existing.is_approved === true;
	const willApprove = approved === true;
	const hadStockCommitted = existing.stock_committed_at !== null;

	const reviewNotes = notes.trim() || null;

	if (willApprove && !wasApproved && !hadStockCommitted) {
		// Approval transition → deduct stock + write snapshot + set status, ALL
		// in one transaction (RPC). No partial state / no double-deduct on retry.
		const commit = await commitRekapStock(
			supabase,
			existing as RekapStockSnapshot,
			me.profile.id,
			{ isApproved: true, status: "reviewed", reviewNotes },
		);
		if (!commit.ok) return { error: commit.error };
	} else if (!willApprove && wasApproved && hadStockCommitted) {
		// Reject after prior approval → reverse stock + clear commit + mark
		// rejected, ALL in one transaction (RPC). Net-based + idempotent.
		const rev = await reverseRekapStock(
			supabase,
			existing.event_id,
			me.profile.id,
			{ rekapId, reject: true, reviewNotes },
		);
		if (!rev.ok) return { error: rev.error };
	} else {
		// No stock change (re-affirm an already-committed approval, or reject a
		// never-approved rekap). Sync review fields + status only.
		const { error } = await supabase
			.from("crew_rekap")
			.update({
				is_approved: approved,
				reviewed_by: me.profile.id,
				reviewed_at: new Date().toISOString(),
				review_notes: reviewNotes,
				status: approved ? "reviewed" : "rejected",
			})
			.eq("id", rekapId);
		if (error) return { error: error.message };
	}

	revalidatePath(`/operations/${projectId}/rekap`);
	revalidatePath(`/operations/${projectId}`);
	revalidatePath(`/operations/${projectId}/rekap`);
	revalidatePath("/warehouse");

	// Tell the assigned crew their rekap was approved / needs revision.
	await notifyRekapReviewed(
		existing.event_id,
		projectId,
		approved,
		reviewNotes,
	);
	return {};
}

// Re-export REKAP_FIELDS so consumers don't need a second import.
/**
 * Rekap gabungan (DR-103): owner menyetujui semua rekap dalam satu grup
 * sekaligus. Tiap rekap tetap lewat reviewRekap (potong stok per acara).
 */
export async function reviewRekapGabung(
	group: string,
): Promise<{ disetujui: number; error?: string }> {
	await requireOwnerLevel();
	if (!/^[0-9a-f-]{36}$/i.test(group))
		return { disetujui: 0, error: "Grup tidak valid" };
	const supabase = await createClient();
	const { data: rows, error } = await supabase
		.from("crew_rekap")
		.select("id, is_approved, event:events!inner(project_id, client_name)")
		.eq("gabung_group", group);
	if (error) return { disetujui: 0, error: error.message };
	let disetujui = 0;
	for (const r of rows ?? []) {
		if (r.is_approved === true) continue;
		const ev = (Array.isArray(r.event) ? r.event[0] : r.event) as {
			project_id: string;
			client_name: string;
		};
		const res = await reviewRekap(
			r.id as string,
			ev.project_id,
			true,
			"Disetujui bersama rekap gabungan",
		);
		if (res.error)
			return { disetujui, error: `${ev.client_name}: ${res.error}` };
		disetujui += 1;
	}
	return { disetujui };
}

export async function listRekapFields(): Promise<readonly RekapField[]> {
	return REKAP_FIELDS;
}

// ---------------------------------------------------------------------------
// Koreksi pembayar biaya lapangan (owner)
// ---------------------------------------------------------------------------

const FIELD_PAYER_KEYS = ["transport", "bensin", "toll", "parking", "konsumsi"];

/**
 * Owner membetulkan "dibayar oleh" yang salah diisi crew — mis. tol dicatat
 * ditalangi crew padahal dibayar pakai kartu e-toll perusahaan. Kunci:
 * transport/bensin/toll/parking/konsumsi, atau `lainnya:<index>`.
 * Nilai sah: 'crew' | 'owner' | users.id crew event ini | 'acct:<uuid kartu>'.
 * Hanya sebelum settle; settlement membaca nilai ini (calculate_recap_opex).
 */
export async function correctExpensePayers(
	eventId: string,
	changes: Record<string, string>,
): Promise<{ ok: true; changed: number } | { ok: false; error: string }> {
	const me = await requireOwnerLevel();
	const supabase = await createClient();

	const { data: ev } = await supabase
		.from("events")
		.select("project_id, status")
		.eq("id", eventId)
		.maybeSingle();
	if (!ev) return { ok: false, error: "Event tidak ditemukan." };
	if (ev.status === "completed")
		return {
			ok: false,
			error: "Event sudah di-settle — reopen settlement dulu untuk mengoreksi.",
		};
	const { data: rekap } = await supabase
		.from("crew_rekap")
		.select("id, locked, expense_paid_by, lainnya_items")
		.eq("event_id", eventId)
		.maybeSingle();
	if (!rekap) return { ok: false, error: "Rekap belum ada." };
	if (rekap.locked) return { ok: false, error: "Rekap sudah terkunci." };

	// Pembayar yang sah untuk event ini.
	const [{ data: crew }, cards, { data: ownerRows }] = await Promise.all([
		supabase.from("crew_assignments").select("user_id").eq("event_id", eventId),
		loadEmoneyCards(supabase),
		supabase
			.from("users")
			.select("id")
			.eq("role", "owner")
			.eq("is_active", true),
	]);
	const crewIds = new Set((crew ?? []).map((c) => c.user_id as string));
	const cardIds = new Set(cards.map((c) => c.id));
	const ownerIds = new Set((ownerRows ?? []).map((o) => o.id as string));
	const valid = (v: string) =>
		v === "crew" ||
		v === "owner" ||
		ownerIds.has(ownerIdOfPayer(v) ?? "") ||
		crewIds.has(v) ||
		(paidFromAccountId(v) !== null &&
			cardIds.has(paidFromAccountId(v) as string));

	const paidBy = {
		...((rekap.expense_paid_by as Record<string, string>) ?? {}),
	};
	const lainnya = [
		...((rekap.lainnya_items as Array<Record<string, unknown>>) ?? []),
	];
	let changed = 0;
	for (const [key, value] of Object.entries(changes)) {
		if (!valid(value))
			return { ok: false, error: `Pembayar untuk "${key}" tidak dikenal.` };
		if (FIELD_PAYER_KEYS.includes(key)) {
			if ((paidBy[key] ?? "crew") !== value) {
				paidBy[key] = value;
				changed++;
			}
			continue;
		}
		const m = /^lainnya:(\d+)$/.exec(key);
		if (!m || !lainnya[Number(m[1])])
			return { ok: false, error: `Biaya "${key}" tidak ditemukan.` };
		const i = Number(m[1]);
		if ((lainnya[i].paid_by ?? "crew") !== value) {
			lainnya[i] = { ...lainnya[i], paid_by: value };
			changed++;
		}
	}
	if (changed === 0) return { ok: true, changed };

	const { error } = await supabase
		.from("crew_rekap")
		.update({ expense_paid_by: paidBy, lainnya_items: lainnya })
		.eq("id", rekap.id);
	if (error) return { ok: false, error: error.message };
	const ownerPaid = await syncOwnerPaidQueue(eventId, me.profile.id);
	if (!ownerPaid.ok) return { ok: false, error: ownerPaid.error };
	revalidatePath(`/operations/${ev.project_id}/rekap`);
	return { ok: true, changed };
}
