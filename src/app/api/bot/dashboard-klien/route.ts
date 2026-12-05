import { type NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { isAuthorizedBot } from "@/lib/bot-auth";
import {
	ensurePortalPerson,
	eventsKlienUtama,
	joinEventBooking,
} from "@/lib/portal/event-booking";
import { createInviteLink } from "@/lib/portal/invite-link";
import { toWaPhone } from "@/lib/whatsapp";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const Body = z.object({
	phone: z.string().max(30),
	event_id: z.string().uuid().nullish(),
	name: z.string().trim().max(80).nullish(),
});

/**
 * POST /api/bot/dashboard-klien — tombol "Dashboard klien → Buat link" versi
 * bot (DR-087, Rama 5 Des: "bot harus punya akses juga"). Hanya untuk NOMOR
 * KLIEN UTAMA event (WA klien, atau WA Pembooking kalau bukan lewat vendor):
 * nomor WO/PIC/pemesan lain ditolak, jadi bot tidak bisa membuka dashboard
 * ber-harga untuk orang lain. `phone` = nomor asli pengirim chat (LID sudah
 * di-resolve bot). Bot yang menulis kalimatnya; endpoint ini tidak mengirim WA.
 *
 * Body: { phone, event_id?, name? } → { ok, url, acara: [{ event_id, tanggal,
 * nama_acara, kode }] } · 404 bukan_klien_utama · 400 body_tidak_valid.
 * Link = /akun/masuk/<token>, satu ketuk masuk, berlaku 14 hari (DR-045).
 */
export async function POST(req: NextRequest) {
	if (!isAuthorizedBot(req))
		return NextResponse.json(
			{ ok: false, error: "unauthorized" },
			{ status: 401 },
		);
	const parsed = Body.safeParse(await req.json().catch(() => null));
	const phone = parsed.success ? toWaPhone(parsed.data.phone) : null;
	if (!parsed.success || !phone)
		return NextResponse.json(
			{ ok: false, error: "body_tidak_valid" },
			{ status: 400 },
		);
	try {
		const evs = (await eventsKlienUtama(phone)).filter(
			(e) => !parsed.data.event_id || e.id === parsed.data.event_id,
		);
		if (!evs.length)
			return NextResponse.json(
				{ ok: false, error: "bukan_klien_utama" },
				{ status: 404 },
			);
		const person = await ensurePortalPerson(phone, parsed.data.name);
		if (!person) throw new Error("portal_people gagal");
		const acara = [];
		for (const ev of evs) {
			const b = await joinEventBooking(ev, person.id, {
				clientName: parsed.data.name ?? undefined,
			});
			if (!b) throw new Error(`booking portal event ${ev.id} gagal`);
			acara.push({
				event_id: ev.id,
				tanggal: ev.event_date,
				nama_acara: ev.event_title || ev.client_name,
				kode: b.public_code,
			});
		}
		const today = new Date(Date.now() + 7 * 3600_000)
			.toISOString()
			.slice(0, 10);
		const utama = acara.find((a) => a.tanggal >= today) ?? acara.at(-1);
		const url = await createInviteLink(person.id, "klien", {
			title: utama?.nama_acara ?? null,
			booking_code: utama?.kode ?? null,
			invited_by: "Tetra Photobooth",
			role_label: "Klien",
		});
		return NextResponse.json({ ok: true, url, acara });
	} catch (e) {
		console.error("[api/bot/dashboard-klien]", e);
		return NextResponse.json({ ok: false, error: "gagal" }, { status: 500 });
	}
}
