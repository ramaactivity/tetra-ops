import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import type { DraftRow } from "@/lib/payment-drafts/core";
import { BOOKING_ANTREAN_COLS, keAntrean } from "@/lib/portal/antrean";
import { type Detail, missingForDp } from "@/lib/portal/core";
import { configNumber, slotAvailable } from "@/lib/portal/data";
import { notifyPortalPaymentSubmitted } from "@/lib/portal/notify";
import {
	alasanBukanMilik,
	alasanTolakBukti,
	type BookingWebLite,
	normKodeWeb,
} from "@/lib/portal/tempel-web";
import { phoneTail } from "@/lib/portal/vendor-signup-core";

/** Jawaban kontrak ke bot: digabung atau alasan kenapa tidak (owner yang memutuskan). */
export type HasilTempel =
	| { digabung_ke_web: true; kode_web: string }
	| { digabung_ke_web: false; kode_web: string | null; alasan_web: string };

type BookingWeb = BookingWebLite & {
	id: string;
	public_code: string;
	detail: Detail;
	event_date: string;
	start_time: string | null;
	package_hours: number;
	unit_count: number;
	venue_city: string | null;
};

async function cariBookingWeb(
	admin: SupabaseClient,
	kode: string,
): Promise<BookingWeb | null> {
	const { data, error } = await admin
		.from("client_bookings")
		.select(`${BOOKING_ANTREAN_COLS}, is_demo, event_id`)
		.eq("public_code", kode)
		.maybeSingle();
	if (error) throw new Error(`booking web ${kode}: ${error.message}`);
	if (!data) return null;
	const row = data as Record<string, unknown>;
	return {
		...(keAntrean(row) as unknown as BookingWeb),
		is_demo: Boolean(row.is_demo),
		event_id: (row.event_id as string | null) ?? null,
	};
}

const gagal = (kode: string | null, alasan_web: string): HasilTempel => ({
	digabung_ke_web: false,
	kode_web: kode,
	alasan_web,
});

/**
 * Bukti transfer WA + kode_web → pengajuan DP di booking web (diputuskan lewat Terima DP), draft WA dikunci.
 * Idempoten per draft. Gagal = draft tetap di jalur WA biasa (menunggu), owner yang memutuskan.
 */
export async function tempelDraftKeWeb(
	admin: SupabaseClient,
	draft: DraftRow,
	kodeMentah: string,
): Promise<HasilTempel> {
	const kode = normKodeWeb(kodeMentah);
	if (!kode) return gagal(null, "kode booking web tidak dikenali");
	if (draft.portal_submission_id)
		return { digabung_ke_web: true, kode_web: kode };
	const b = await cariBookingWeb(admin, kode);
	const bukan = alasanBukanMilik(b, phoneTail(draft.client_wa), new Date());
	if (bukan || !b)
		return gagal(kode, bukan ?? "kode booking web tidak ditemukan");
	const tolak = alasanTolakBukti({
		booking: b,
		nominal: draft.nominal,
		bankAccountId: draft.bank_account_id,
		dpMin: await configNumber("booking.dp_minimum", 500_000),
		kurang: missingForDp(b.detail),
		slotOk:
			b.status !== "draft" ||
			(await slotAvailable(
				{
					date: b.event_date,
					start: b.start_time?.slice(0, 5) ?? null,
					hours: b.package_hours,
					units: b.unit_count,
					city: b.venue_city,
				},
				b.id,
			)),
	});
	if (tolak) return gagal(kode, tolak);
	const { data, error } = await admin.rpc("tempel_draft_ke_web", {
		p_draft_id: draft.id,
		p_booking_id: b.id,
		p_bank_account_id: draft.bank_account_id,
		p_amount: draft.nominal,
	});
	if (error) throw new Error(`tempel_draft_ke_web: ${error.message}`);
	const r = data as { ok: boolean; alasan?: string; submission_id?: string };
	if (!r.ok) return gagal(kode, r.alasan ?? "gagal ditempel");
	if (r.submission_id) await notifyPortalPaymentSubmitted(r.submission_id);
	return { digabung_ke_web: true, kode_web: kode };
}

/**
 * Booking chat + kode_web → kartu Booking Masuk ditempel ke booking web: disembunyikan dari daftar bot dan
 * "Buat Event"-nya dikunci selama booking web terbuka; saat DP web diterima kartu ikut jadi event yang sama.
 */
export async function tempelInboxKeWeb(
	admin: SupabaseClient,
	inbox: { id: string; event_id: string | null; client_wa: string | null },
	kodeMentah: string,
): Promise<HasilTempel> {
	const kode = normKodeWeb(kodeMentah);
	if (!kode) return gagal(null, "kode booking web tidak dikenali");
	if (inbox.event_id)
		return gagal(kode, "kartu chat ini sudah milik event, tidak ditempel");
	const b = await cariBookingWeb(admin, kode);
	const bukan = alasanBukanMilik(b, phoneTail(inbox.client_wa), new Date());
	if (bukan || !b)
		return gagal(kode, bukan ?? "kode booking web tidak ditemukan");
	const { error } = await admin
		.from("booking_inbox")
		.update({ client_booking_id: b.id })
		.eq("id", inbox.id);
	if (error) throw new Error(`tempel kartu ke web: ${error.message}`);
	return { digabung_ke_web: true, kode_web: kode };
}
