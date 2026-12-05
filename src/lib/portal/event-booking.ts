import "server-only";

/**
 * Dashboard portal untuk event buatan admin: satu client_bookings "resmi" yang
 * menempel ke event (idempoten per event). Dipakai undangan dari Ops dan
 * dasbor rekanan (semua event vendor otomatis punya dashboard).
 */
import { nomorKlienUtama, payerFromCommissionMode } from "@/lib/portal/core";
import { randomCode } from "@/lib/portal/crypto";
import { createAdminClient } from "@/lib/supabase/admin";
import { vendorSettings } from "@/lib/vendor-settings";

export const EVENT_BOOKING_SELECT =
	"id, project_id, event_title, client_name, event_date, start_time, end_time, service_type, frame_size, unit_count, grand_total, venue_name, venue_address, venue_city, event_category, deleted_at, channel, vendor_name, vendor_commission_mode, vendor_contact_id, package:packages(duration_hours)";

export type EventForBooking = {
	id: string;
	project_id: string;
	event_title: string | null;
	client_name: string | null;
	event_date: string;
	start_time: string | null;
	end_time: string | null;
	service_type: string;
	frame_size: string | null;
	unit_count: number | null;
	grand_total: number | null;
	venue_name: string | null;
	venue_address: string | null;
	venue_city: string | null;
	event_category: string | null;
	channel: string | null;
	vendor_name: string | null;
	vendor_commission_mode: string | null;
	vendor_contact_id?: string | null;
	package: unknown;
};

/** Booking portal milik event ini (dibuat kalau belum ada). null = gagal. */
export async function ensureEventBooking(
	ev: EventForBooking,
	/** portal_people id; null = dibuat admin dari form booking (desain frame). */
	createdBy: string | null,
	opts: { asWo?: boolean; clientName?: string } = {},
): Promise<{ id: string; public_code: string } | null> {
	const admin = createAdminClient();
	const viaVendor = ev.channel === "vendor";
	const payer = viaVendor
		? payerFromCommissionMode(ev.vendor_commission_mode)
		: null;
	let { data: b } = await admin
		.from("client_bookings")
		.select("id, public_code")
		.eq("event_id", ev.id)
		.order("created_at")
		.limit(1)
		.maybeSingle();
	if (!b) {
		// Bawaan "klien lihat harga" dari Pusat Vendor.
		const priceVisible =
			viaVendor && ev.vendor_contact_id
				? vendorSettings(
						(
							await admin
								.from("contacts")
								.select("vendor_settings")
								.eq("id", ev.vendor_contact_id)
								.maybeSingle()
						).data?.vendor_settings,
					).client_price_visible_default
				: false;
		// to-one embed → object.
		const pkg = ev.package as { duration_hours: number | null } | null;
		const hours = Math.min(24, Math.max(1, Number(pkg?.duration_hours ?? 2)));
		const now = new Date();
		for (let attempt = 0; attempt < 3 && !b; attempt++) {
			const { data, error } = await admin
				.from("client_bookings")
				.insert({
					public_code: randomCode(6),
					status: "resmi",
					service_type: ev.service_type,
					package_hours: hours,
					frame_size: ev.frame_size,
					unit_count: Math.min(3, Math.max(1, Number(ev.unit_count ?? 1))),
					quoted_total: Number(ev.grand_total ?? 0),
					event_date: ev.event_date,
					start_time: ev.start_time,
					end_time: ev.end_time,
					venue_city: ev.venue_city,
					event_id: ev.id,
					managed_by: opts.asWo || viaVendor ? "wo" : "klien",
					channel: viaVendor ? "vendor" : "direct",
					payer,
					client_price_visible: priceVisible,
					detail: {
						nama_acara: ev.event_title || ev.client_name || "",
						...(viaVendor && ev.vendor_name ? { wo_nama: ev.vendor_name } : {}),
						...(opts.clientName ? { pemilik_nama: opts.clientName } : {}),
						...(ev.venue_name ? { venue_nama: ev.venue_name } : {}),
						...(ev.venue_address ? { venue_alamat: ev.venue_address } : {}),
						...(ev.venue_city ? { venue_kota: ev.venue_city } : {}),
						...(ev.event_category ? { kategori: ev.event_category } : {}),
					},
					// Undangan admin: persetujuan PDP dicatat saat undangan; klien tetap
					// melihat kebijakan privasi di portal (terms_version menandai sumbernya).
					pdp_consent_at: now.toISOString(),
					terms_version: "undangan-admin",
					expires_at: new Date(now.getTime() + 365 * 86_400_000).toISOString(),
					created_by_person: createdBy,
				})
				.select("id, public_code")
				.single();
			if (error?.code === "23505") continue;
			if (error) return null;
			b = data;
		}
		if (!b) return null;
	}
	if (payer)
		await admin
			.from("client_bookings")
			.update({ payer })
			.eq("id", b.id)
			.is("payer", null);
	return b;
}

/** Orang portal per nomor WA (format toWaPhone); dibuat kalau belum ada. */
export async function ensurePortalPerson(
	phone: string,
	name?: string | null,
): Promise<{ id: string } | null> {
	const admin = createAdminClient();
	const { data } = await admin
		.from("portal_people")
		.select("id")
		.eq("phone", phone)
		.maybeSingle();
	if (data) return data;
	const ins = await admin
		.from("portal_people")
		.insert({ phone, name: name || null })
		.select("id")
		.single();
	return ins.data;
}

/**
 * Masukkan orang ke dashboard event: booking portal event + anggota. Peran sama
 * dengan undangan owner: vendor → wo; klien di event vendor potongan-langsung →
 * pemilik (tanpa harga Tetra); selain itu → pemesan.
 */
export async function joinEventBooking(
	ev: EventForBooking,
	personId: string,
	opts: { asWo?: boolean; clientName?: string } = {},
): Promise<{ id: string; public_code: string } | null> {
	const payer =
		ev.channel === "vendor"
			? payerFromCommissionMode(ev.vendor_commission_mode)
			: null;
	const role = opts.asWo ? "wo" : payer === "wo" ? "pemilik" : "pemesan";
	const b = await ensureEventBooking(ev, personId, opts);
	if (!b) return null;
	await createAdminClient()
		.from("booking_members")
		.upsert(
			{ booking_id: b.id, person_id: personId, role },
			{ onConflict: "booking_id,person_id", ignoreDuplicates: true },
		);
	return b;
}

const tail9 = (x: string | null | undefined) =>
	(x ?? "").replace(/\D/g, "").slice(-9);

/**
 * Event (tidak batal/terhapus/demo) yang nomor klien utamanya = `phone`.
 * Saring awal pakai 4 digit terakhir (nomor lama bisa berformat), lalu 9 digit.
 */
export async function eventsKlienUtama(
	phone: string,
): Promise<(EventForBooking & { status: string })[]> {
	const t = tail9(phone);
	if (t.length !== 9) return [];
	const { data } = await createAdminClient()
		.from("events")
		.select(`${EVENT_BOOKING_SELECT}, klien_wa, client_wa, status`)
		.is("deleted_at", null)
		.eq("is_demo", false)
		.neq("status", "cancelled")
		.or(`klien_wa.like.%${t.slice(-4)},client_wa.like.%${t.slice(-4)}`)
		.order("event_date");
	return (
		(data ?? []) as unknown as (EventForBooking & {
			status: string;
			klien_wa: string | null;
			client_wa: string | null;
		})[]
	).filter((e) => tail9(nomorKlienUtama(e)) === t);
}

/**
 * DR-087 (Rama 5 Des): akun portal yang nomornya terverifikasi otomatis melihat
 * event yang nomor klien utamanya sama — tanpa owner menekan "Dashboard klien".
 * Hanya event yang belum tertaut ke orang ini yang diproses. Hasil = jumlah baru.
 */
export async function linkClientEvents(person: {
	id: string;
	phone: string;
	name?: string | null;
	wa_verified_at?: string | null;
}): Promise<number> {
	// Masuk lewat email hanya membuktikan email, bukan nomor: tanpa ini siapa pun
	// bisa mengetik nomor klien + emailnya sendiri lalu melihat semua acaranya.
	if (!person.wa_verified_at) return 0;
	const evs = await eventsKlienUtama(person.phone);
	if (!evs.length) return 0;
	const { data: ms } = await createAdminClient()
		.from("booking_members")
		.select("booking:client_bookings(event_id)")
		.eq("person_id", person.id);
	// to-one embed → object.
	const sudah = new Set(
		(ms ?? []).map(
			(m) =>
				(m.booking as unknown as { event_id: string | null } | null)?.event_id,
		),
	);
	let baru = 0;
	for (const ev of evs) {
		if (sudah.has(ev.id)) continue;
		const b = await joinEventBooking(ev, person.id, {
			clientName: person.name ?? undefined,
		});
		if (b) baru++;
		else console.error(`[portal] tautan otomatis event ${ev.id} gagal`);
	}
	return baru;
}
