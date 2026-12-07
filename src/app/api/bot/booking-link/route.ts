import { type NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { EVENTS } from "@/components/portal/booking/content";
import { isAuthorizedBot } from "@/lib/bot-auth";
import { createBookingLink, PrefillSchema } from "@/lib/portal/booking-link";
import { PRODUCT_LABELS } from "@/lib/portal/core";
import { ensurePortalPerson } from "@/lib/portal/event-booking";
import { createAdminClient } from "@/lib/supabase/admin";
import { isLikelyWaPhone, toWaPhone } from "@/lib/whatsapp";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * POST /api/bot/booking-link — link booking web yang sudah terisi untuk nomor
 * yang sedang chat (Rama ACC 7 Des 2026 lewat sesi HERMES). `phone` WAJIB nomor
 * HP asli hasil resolve LID; LID/nomor tak wajar ditolak (bot pakai link biasa).
 * Link: /booking?t=<token>, 48 jam, sekali pakai, WA terverifikasi tanpa kode,
 * tanpa akses dasbor booking lain. Endpoint ini tidak mengirim WA.
 *
 * Body: { phone, name?, prefill: { paket?, durasi_jam?, tanggal?, jam?,
 * jenis_acara?, kota?, venue?, nama?, nama_acara? }, booking_inbox_id?, external_id? }
 * → { ok, url, berlaku_sampai, prefill, peringatan[] } · 400 body_tidak_valid / nomor_bukan_hp.
 * paket = kategori produk (PRODUCT_LABELS), jenis_acara = kode EVENTS; nilai lain
 * tetap disimpan tapi tidak terisi di wizard → disebut di `peringatan`.
 */
const Body = z.object({
	phone: z.string().max(30),
	name: z.string().trim().max(80).nullish(),
	prefill: PrefillSchema.default({}),
	booking_inbox_id: z.string().uuid().nullish(),
	external_id: z.string().max(200).nullish(),
});

export async function POST(req: NextRequest) {
	if (!isAuthorizedBot(req))
		return NextResponse.json(
			{ ok: false, error: "unauthorized" },
			{ status: 401 },
		);
	const parsed = Body.safeParse(await req.json().catch(() => null));
	if (!parsed.success)
		return NextResponse.json(
			{
				ok: false,
				error: "body_tidak_valid",
				detail: parsed.error.issues[0]?.message,
			},
			{ status: 400 },
		);
	const b = parsed.data;
	if (!isLikelyWaPhone(b.phone))
		return NextResponse.json(
			{ ok: false, error: "nomor_bukan_hp" },
			{ status: 400 },
		);
	try {
		let inboxId = b.booking_inbox_id ?? null;
		if (!inboxId && b.external_id) {
			const { data } = await createAdminClient()
				.from("booking_inbox")
				.select("id")
				.eq("external_id", b.external_id)
				.maybeSingle();
			inboxId = data?.id ?? null;
		}
		const peringatan: string[] = [];
		const { paket, jenis_acara } = b.prefill;
		if (paket && !PRODUCT_LABELS[paket])
			peringatan.push(
				`paket "${paket}" tidak dikenal; pilihan: ${Object.keys(PRODUCT_LABELS).join(", ")}`,
			);
		if (jenis_acara && !EVENTS.some((e) => e.code === jenis_acara))
			peringatan.push(
				`jenis_acara "${jenis_acara}" tidak dikenal; pilihan: ${EVENTS.map((e) => e.code).join(", ")}`,
			);
		const nama = b.prefill.nama || b.name || null;
		const person = await ensurePortalPerson(toWaPhone(b.phone), nama);
		if (!person) throw new Error("portal_people gagal");
		const link = await createBookingLink({
			personId: person.id,
			prefill: { ...b.prefill, nama },
			bookingInboxId: inboxId,
			externalId: b.external_id ?? null,
		});
		return NextResponse.json({
			ok: true,
			url: link.url,
			berlaku_sampai: link.expiresAt,
			prefill: link.prefill,
			peringatan,
		});
	} catch (e) {
		console.error("[api/bot/booking-link]", e);
		return NextResponse.json({ ok: false, error: "gagal" }, { status: 500 });
	}
}
