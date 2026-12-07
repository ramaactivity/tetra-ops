import "server-only";

/**
 * Link booking terisi per nomor WA (migration 20261207_portal_booking_links).
 * Dibuat bot lewat POST /api/bot/booking-link; dibuka sebagai /booking?t=<token>.
 * Berlaku 48 jam, sekali pakai: dihabiskan oleh createDraftBooking, bukan saat
 * dibuka (pratinjau link WhatsApp ikut membuka URL). Tidak membuat sesi portal
 * saat dibuka → tidak membuka dasbor/harga booking lain milik nomor itu.
 */
import { z } from "zod";
import { portalBase } from "@/lib/app-url";
import type { PortalPerson } from "@/lib/portal/auth";
import { newToken, sha256 } from "@/lib/portal/crypto";
import { createAdminClient } from "@/lib/supabase/admin";

const HOURS = 48;

/** Field yang boleh diisi bot = field wizard (Rama 7 Des). Harga tidak pernah. */
export const PrefillSchema = z.object({
	paket: z.string().trim().max(40).nullish(),
	durasi_jam: z.number().int().min(1).max(24).nullish(),
	tanggal: z
		.string()
		.regex(/^\d{4}-\d{2}-\d{2}$/)
		.nullish(),
	jam: z
		.string()
		.regex(/^([01]\d|2[0-3]):[0-5]\d$/)
		.nullish(),
	jenis_acara: z.string().trim().max(30).nullish(),
	kota: z.string().trim().max(80).nullish(),
	venue: z.string().trim().max(120).nullish(),
	nama: z.string().trim().max(80).nullish(),
	nama_acara: z.string().trim().max(120).nullish(),
});
export type Prefill = z.infer<typeof PrefillSchema>;

/**
 * Satu fungsi untuk bot & admin. Idempoten per NOMOR (satu link aktif per orang,
 * kartu Booking Masuk tidak melihat banyak link): link lama yang belum dipakai
 * dicabut, isian & kartu asalnya dipakai lagi (field baru menimpa).
 */
export async function createBookingLink(args: {
	personId: string;
	prefill: Prefill;
	bookingInboxId?: string | null;
	externalId?: string | null;
}): Promise<{ url: string; expiresAt: string; prefill: Prefill }> {
	const admin = createAdminClient();
	const { data: lama } = await admin
		.from("portal_booking_links")
		.select("prefill, booking_inbox_id, external_id")
		.eq("person_id", args.personId)
		.is("used_at", null)
		.order("created_at", { ascending: false })
		.limit(1)
		.maybeSingle();
	const baru = Object.fromEntries(
		Object.entries(args.prefill).filter(([, v]) => v != null && v !== ""),
	);
	const prefill = { ...((lama?.prefill ?? {}) as Prefill), ...baru };
	const inboxId = args.bookingInboxId ?? lama?.booking_inbox_id ?? null;
	const externalId = args.externalId ?? lama?.external_id ?? null;
	await admin
		.from("portal_booking_links")
		.update({ expires_at: new Date().toISOString() })
		.eq("person_id", args.personId)
		.is("used_at", null)
		.gt("expires_at", new Date().toISOString());
	const token = newToken();
	const expiresAt = new Date(Date.now() + HOURS * 3_600_000).toISOString();
	const { error } = await admin.from("portal_booking_links").insert({
		token_hash: sha256(token),
		person_id: args.personId,
		prefill,
		booking_inbox_id: inboxId,
		external_id: externalId,
		expires_at: expiresAt,
	});
	if (error) throw new Error(`booking link: ${error.message}`);
	return { url: `${portalBase()}/booking?t=${token}`, expiresAt, prefill };
}

export type BookingLinkView = {
	id: string;
	prefill: Prefill;
	person: PortalPerson;
	booking_inbox_id: string | null;
	/** Lewat 48 jam / dicabut: isian tetap dipakai, tapi nomor wajib OTP. */
	expired: boolean;
};

/** Link yang belum dipakai untuk booking (null kalau tidak ada / sudah dipakai). */
export async function readBookingLink(
	token: string | null | undefined,
): Promise<BookingLinkView | null> {
	if (!token || !/^[A-Za-z0-9_-]{20,80}$/.test(token)) return null;
	const { data } = await createAdminClient()
		.from("portal_booking_links")
		.select(
			"id, prefill, booking_inbox_id, expires_at, used_at, person:portal_people(id, phone, name, email, wa_verified_at, onboarded_at)",
		)
		.eq("token_hash", sha256(token))
		.maybeSingle();
	// to-one embed → object.
	const person = data?.person as unknown as BookingLinkView["person"] | null;
	if (!data || !person || data.used_at) return null;
	return {
		id: data.id,
		prefill: (data.prefill ?? {}) as Prefill,
		person,
		booking_inbox_id: data.booking_inbox_id,
		expired: new Date(data.expires_at) < new Date(),
	};
}

/** Habiskan link secara atomik (dua tab mengirim bersamaan → hanya satu yang lolos). */
export async function claimBookingLink(id: string): Promise<boolean> {
	const { data } = await createAdminClient()
		.from("portal_booking_links")
		.update({ used_at: new Date().toISOString() })
		.eq("id", id)
		.is("used_at", null)
		.gt("expires_at", new Date().toISOString())
		.select("id")
		.maybeSingle();
	return !!data;
}

/** Kirim booking gagal setelah link dihabiskan → link bisa dipakai lagi. */
export async function releaseBookingLink(id: string): Promise<void> {
	await createAdminClient()
		.from("portal_booking_links")
		.update({ used_at: null })
		.eq("id", id)
		.is("client_booking_id", null);
}

/** Klien membuka link (dipanggil dari browser, sekali). */
export async function markBookingLinkOpened(token: string): Promise<void> {
	if (!/^[A-Za-z0-9_-]{20,80}$/.test(token)) return;
	await createAdminClient()
		.from("portal_booking_links")
		.update({ opened_at: new Date().toISOString() })
		.eq("token_hash", sha256(token))
		.is("opened_at", null);
}
