import type { SupabaseClient } from "@supabase/supabase-js";
import { phoneTail } from "@/lib/portal/vendor-signup-core";

/**
 * Booking web (wizard booking.tetraphoto.com) yang masih terbuka: draf belum DP dan DP yang menunggu dicek owner.
 * Satu pembaca untuk antrean owner (Booking Masuk) dan bot (POST /api/bot/klien `booking_web`) — audit portal P1 #10:
 * bot dulu tidak tahu draf web, sehingga satu klien di dua jalur bisa dihitung dua kali.
 */
export type BookingWebTerbuka = {
	id: string;
	public_code: string;
	status: "draft" | "menunggu_konfirmasi";
	service_type: string;
	package_hours: number;
	unit_count: number;
	quoted_total: number;
	event_date: string;
	start_time: string | null;
	venue_city: string | null;
	detail: {
		nama_acara?: string;
		pemilik_nama?: string;
		pemilik_wa?: string;
		venue_nama?: string;
	};
	expires_at: string;
	created_at: string;
	promo: {
		code: string;
		label: string | null;
		discount_idr: number;
		whatsapp_match: boolean | null;
		redeemed_at?: string | null;
	} | null;
	pemesan: { name: string | null; phone: string } | null;
	/** 9 digit terakhir semua nomor terkait (anggota dashboard + pemilik acara). */
	nomor: string[];
};

export const BOOKING_ANTREAN_COLS =
	"id, public_code, status, service_type, package_hours, unit_count, quoted_total, event_date, start_time, venue_city, detail, expires_at, created_at, promo, event:events(project_id), members:booking_members(role, person:portal_people!booking_members_person_id_fkey(name, phone))";

export type BookingAntrean = Omit<BookingWebTerbuka, "status"> & {
	status: string;
	event: { project_id: string } | null;
};

/** Baris client_bookings (kolom BOOKING_ANTREAN_COLS) → bentuk antrean. */
export function keAntrean(b: Record<string, unknown>): BookingAntrean {
	const members = (b.members ?? []) as Array<{
		role: string;
		person: { name: string | null; phone: string } | null;
	}>;
	const detail = (b.detail ?? {}) as BookingWebTerbuka["detail"];
	const nomor = [
		...members.map((m) => phoneTail(m.person?.phone)),
		phoneTail(detail.pemilik_wa),
	].filter((t) => t.length === 9);
	const { members: _m, ...rest } = b;
	return {
		...(rest as unknown as Omit<
			BookingAntrean,
			"pemesan" | "nomor" | "detail"
		>),
		detail,
		event:
			((Array.isArray(b.event)
				? b.event[0]
				: b.event) as BookingAntrean["event"]) ?? null,
		pemesan: members.find((m) => m.role === "pemesan")?.person ?? null,
		nomor: [...new Set(nomor)],
	};
}

export async function bookingWebTerbuka(
	db: SupabaseClient,
): Promise<BookingWebTerbuka[]> {
	const { data, error } = await db
		.from("client_bookings")
		.select(BOOKING_ANTREAN_COLS)
		.in("status", ["draft", "menunggu_konfirmasi"])
		.eq("is_demo", false)
		.is("event_id", null)
		.order("event_date")
		.limit(300);
	if (error) throw new Error(`booking web: ${error.message}`);
	return (data ?? []).map(
		(b) => keAntrean(b as Record<string, unknown>) as BookingWebTerbuka,
	);
}
