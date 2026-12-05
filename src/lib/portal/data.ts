import "server-only";

import { parseHHMM } from "@/lib/availability";
import { loadAvailability } from "@/lib/availability-load";
import type { PortalPerson } from "@/lib/portal/auth";
import {
	type CatalogProduct,
	type Detail,
	groupCatalog,
	LIVE_EVENT_COLS,
	type LiveEvent,
	overlayEvent,
	type Payer,
	type PublicAddonRow,
	type PublicPackageRow,
	payerFromCommissionMode,
	portalAccess,
	quoteSelection,
	type Selection,
} from "@/lib/portal/core";
import { createAdminClient } from "@/lib/supabase/admin";
import { type VendorSettings, vendorSettings } from "@/lib/vendor-settings";
import { toWaPhone } from "@/lib/whatsapp";

export type Catalog = { products: CatalogProduct[]; addons: PublicAddonRow[] };

export async function loadCatalog(): Promise<Catalog> {
	const admin = createAdminClient();
	const [pk, ad] = await Promise.all([
		admin
			.from("packages")
			.select(
				"category, frame_size, duration_hours, base_price, public_description, public_sort",
			)
			.eq("is_public", true)
			.eq("is_active", true)
			.is("deleted_at", null),
		admin
			.from("addons")
			.select(
				"id, name, unit, price, min_qty, addon_group, max_guests, print_size",
			)
			.eq("is_public", true)
			.eq("is_active", true)
			.is("deleted_at", null)
			.order("price"),
	]);
	// Jangan telan error jadi katalog kosong (wizard tanpa paket): lempar → halaman error portal.
	if (pk.error || ad.error)
		throw new Error(`Katalog gagal dimuat: ${(pk.error ?? ad.error)?.message}`);
	return {
		products: groupCatalog((pk.data ?? []) as PublicPackageRow[]),
		addons: (ad.data ?? []).map((a) => ({
			...a,
			price: Number(a.price),
		})) as PublicAddonRow[],
	};
}

export async function configNumber(
	key: string,
	fallback: number,
): Promise<number> {
	const { data } = await createAdminClient()
		.from("system_config")
		.select("value")
		.eq("key", key)
		.maybeSingle();
	const n = Number(data?.value);
	return Number.isFinite(n) && n > 0 ? n : fallback;
}

/** Slot masih cukup untuk pilihan ini? Jam belum pasti = cek sehari penuh. */
export async function slotAvailable(
	sel: Pick<Selection, "date" | "start" | "hours" | "units" | "city">,
	excludeBookingId?: string,
): Promise<boolean> {
	const reqStart = sel.start ? (parseHHMM(sel.start) as number) : 0;
	const reqEnd = sel.start
		? Math.min(reqStart + sel.hours * 60, 24 * 60 - 1)
		: 24 * 60 - 1;
	const r = await loadAvailability(createAdminClient(), {
		date: sel.date,
		reqStart,
		reqEnd,
		city: sel.city,
		excludeBookingId,
	});
	return r.units_free >= sel.units;
}

export type PortalBooking = {
	id: string;
	public_code: string;
	status: "draft" | "menunggu_konfirmasi" | "resmi" | "kedaluwarsa" | "batal";
	service_type: string;
	package_hours: number;
	frame_size: string | null;
	unit_count: number;
	/** name: dari event (add-on non-publik tidak ada di katalog portal). */
	addons: Array<{ addon_id: string; quantity: number; name?: string }>;
	quoted_total: number;
	event_date: string;
	start_time: string | null;
	end_time: string | null;
	venue_city: string | null;
	detail: Detail;
	expires_at: string;
	event_id: string | null;
	created_at: string;
	channel: "direct" | "vendor" | "relasi";
	vendor_contact_id: string | null;
	managed_by: "klien" | "wo" | "tetra";
	/** WO mengizinkan klien undangannya melihat harga & dokumen Tetra. */
	client_price_visible: boolean;
	/** Siapa yang membayar ke Tetra (booking ber-WO); null = belum diatur. */
	payer: "klien" | "wo" | null;
	/** Mode Demo (DR-047). */
	is_demo: boolean;
	role: "pemesan" | "pemilik" | "wo";
};

const BOOKING_COLS =
	"id, public_code, status, service_type, package_hours, frame_size, unit_count, addons, quoted_total, event_date, start_time, end_time, venue_city, detail, expires_at, event_id, created_at, channel, vendor_contact_id, managed_by, client_price_visible, payer, is_demo";

/** Booking milik orang ini saja — satu-satunya pintu baca data booking di portal. */
export async function loadMyBooking(
	person: PortalPerson,
	code: string,
): Promise<PortalBooking | null> {
	if (!/^[A-Z2-9]{6}$/.test(code)) return null;
	const admin = createAdminClient();
	const { data: b } = await admin
		.from("client_bookings")
		.select(BOOKING_COLS)
		.eq("public_code", code)
		.maybeSingle();
	if (!b) return null;
	const { data: m } = await admin
		.from("booking_members")
		.select("role")
		.eq("booking_id", b.id)
		.eq("person_id", person.id)
		.maybeSingle();
	if (!m) return null;
	const booking = {
		...(b as Omit<PortalBooking, "role">),
		quoted_total: Number(b.quoted_total),
		role: m.role,
	} as PortalBooking;
	// Pusat Vendor: akses WO dimatikan owner → booking vendor ini tertutup untuknya.
	if (
		m.role === "wo" &&
		(await vendorSettingsForBooking(booking))?.portal_enabled === false
	)
		return null;
	return (await withLiveEvent([booking]))[0];
}

/** Booking yang sudah jadi event → data acara dibaca dari event (overlayEvent). */
async function withLiveEvent(rows: PortalBooking[]): Promise<PortalBooking[]> {
	const ids = [
		...new Set(rows.map((b) => b.event_id).filter((x): x is string => !!x)),
	];
	if (ids.length === 0) return rows;
	const { data, error } = await createAdminClient()
		.from("events")
		.select(LIVE_EVENT_COLS)
		.in("id", ids);
	// Gagal baca event → tampilkan salinan booking (lebih baik dari halaman kosong), tapi tercatat.
	if (error) {
		console.error("[portal] baca event untuk dashboard:", error.message);
		return rows;
	}
	const byId = new Map(
		(data ?? []).map((e) => [e.id as string, e as unknown as LiveEvent]),
	);
	return rows.map((b) => {
		const e = b.event_id ? byId.get(b.event_id) : undefined;
		return e ? overlayEvent(b, e) : b;
	});
}

export async function loadMyBookings(
	person: PortalPerson,
): Promise<PortalBooking[]> {
	const admin = createAdminClient();
	const { data: ms, error: me } = await admin
		.from("booking_members")
		.select("role, booking_id")
		.eq("person_id", person.id);
	// Error ≠ "Belum ada booking": lempar supaya klien lihat halaman coba lagi.
	if (me) throw new Error(`Booking gagal dimuat: ${me.message}`);
	const ids = (ms ?? []).map((m) => m.booking_id);
	if (ids.length === 0) return [];
	const { data, error } = await admin
		.from("client_bookings")
		.select(BOOKING_COLS)
		.in("id", ids)
		.order("event_date", { ascending: true });
	if (error) throw new Error(`Booking gagal dimuat: ${error.message}`);
	return withLiveEvent(
		(data ?? []).map((b) => ({
			...(b as Omit<PortalBooking, "role">),
			quoted_total: Number(b.quoted_total),
			role: (ms ?? []).find((m) => m.booking_id === b.id)?.role,
		})) as PortalBooking[],
	);
}

/** Harga ulang dari katalog sekarang (dipakai saat buat draf & tampilan). */
export function selectionOf(b: PortalBooking): Selection {
	return {
		category: b.service_type,
		hours: b.package_hours,
		frame: (b.frame_size as Selection["frame"]) ?? null,
		units: b.unit_count,
		addons: b.addons.map((a) => ({ id: a.addon_id, qty: a.quantity })),
		date: b.event_date,
		start: b.start_time?.slice(0, 5) ?? null,
		city: b.venue_city,
	};
}

export { quoteSelection };

/**
 * WO/vendor yang dikenal dari nomor WA-nya (master kontak vendor: nomor
 * utama, PIC default, atau salah satu PIC). Dipakai supaya booking dari WO
 * otomatis tercatat channel vendor dengan skema komisi default-nya.
 */
export async function vendorForPhone(
	phone: string,
): Promise<{ id: string; name: string } | null> {
	const { data, error } = await createAdminClient()
		.from("contacts")
		.select("id, name, phone, default_pic_contact, vendor_pics")
		.eq("type", "vendor")
		.eq("is_active", true);
	// null = "bukan WO" → komisi hilang diam-diam; error harus terlihat.
	if (error) throw new Error(`Data vendor gagal dimuat: ${error.message}`);
	const norm = (v: unknown) =>
		typeof v === "string" && v ? toWaPhone(v) : null;
	for (const c of data ?? []) {
		const pics = (c.vendor_pics as Array<{ contact?: string }> | null) ?? [];
		const nums = [
			c.phone,
			c.default_pic_contact,
			...pics.map((p) => p.contact),
		].map(norm);
		if (nums.includes(phone))
			return { id: c.id as string, name: c.name as string };
	}
	return null;
}

/** Total pembayaran event DI LUAR DP (dasar refund, kebijakan website). */
export async function paidBeyondDp(eventId: string): Promise<number> {
	const { data, error } = await createAdminClient()
		.from("payments")
		.select("amount, payment_type")
		.eq("event_id", eventId)
		.eq("is_reversed", false);
	// 0 palsu = dasar refund salah.
	if (error) throw new Error(`Pembayaran gagal dimuat: ${error.message}`);
	return (data ?? [])
		.filter((p) => p.payment_type !== "dp")
		.reduce((s, p) => s + Number(p.amount), 0);
}

/**
 * Siapa membayar & siapa melihat harga di booking ini (dashboard bersama
 * WO ↔ klien). Pembayar: pilihan WO → mode komisi event → bawaan vendor.
 * Satu-satunya sumber aturan untuk halaman dan aksi bayar.
 */
export async function bookingAccess(b: PortalBooking): Promise<{
	hasWo: boolean;
	payer: Payer | null;
	canPay: boolean;
	seeMoney: boolean;
}> {
	const admin = createAdminClient();
	const { data: ms } = await admin
		.from("booking_members")
		.select("role")
		.eq("booking_id", b.id);
	const hasWo = (ms ?? []).some((m) => m.role === "wo");
	let payer: Payer | null = b.payer;
	if (hasWo && !payer && b.event_id) {
		const { data } = await admin
			.from("events")
			.select("vendor_commission_mode")
			.eq("id", b.event_id)
			.maybeSingle();
		payer = payerFromCommissionMode(
			data?.vendor_commission_mode as string | null,
		);
	}
	if (hasWo && !payer && b.vendor_contact_id) {
		const { data } = await admin
			.from("contacts")
			.select("commission_mode")
			.eq("id", b.vendor_contact_id)
			.maybeSingle();
		payer = payerFromCommissionMode(data?.commission_mode as string | null);
	}
	const a = portalAccess({
		role: b.role,
		hasWo,
		payer,
		priceVisible: b.client_price_visible,
	});
	return { hasWo, payer, canPay: a.canPay, seeMoney: a.seeMoney };
}

/** Pengaturan vendor yang memegang booking ini (Pusat Vendor), null = bukan booking vendor. */
export async function vendorSettingsForBooking(
	b: Pick<PortalBooking, "vendor_contact_id" | "event_id">,
): Promise<VendorSettings | null> {
	const admin = createAdminClient();
	let contactId = b.vendor_contact_id;
	if (!contactId && b.event_id) {
		const { data } = await admin
			.from("events")
			.select("vendor_contact_id")
			.eq("id", b.event_id)
			.maybeSingle();
		contactId = (data?.vendor_contact_id as string | null) ?? null;
	}
	if (!contactId) return null;
	const { data } = await admin
		.from("contacts")
		.select("vendor_settings")
		.eq("id", contactId)
		.maybeSingle();
	return vendorSettings(data?.vendor_settings);
}
