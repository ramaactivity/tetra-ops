import { type NextRequest, NextResponse } from "next/server";
import {
	findInboxForClient,
	inboxDocFill,
} from "@/lib/booking-inbox/client-docs";
import {
	handleBotBooking,
	type InboxRow,
	type InboxStore,
} from "@/lib/booking-inbox/core";
import { isAuthorizedBot } from "@/lib/bot-auth";
import { processBotUpdates } from "@/lib/events/bot-updates-server";
import { periksaEvents } from "@/lib/events/periksa";
import { linkOrphanDrafts } from "@/lib/payment-drafts/server";
import {
	type HasilTempel,
	tempelInboxKeWeb,
} from "@/lib/portal/tempel-web-server";
import { createAdminClient } from "@/lib/supabase/admin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * POST /api/bot/booking — bot WA mengirim booking yang sudah DP ke kotak
 * "Booking Masuk". Upsert idempoten per `external_id`, atau ditempel ke record
 * klien yang sama (jid / nomor + tanggal); MERGE: kolom null tidak menimpa.
 * Kolom kosong diisi dari quotation/invoice klien. Tidak pernah membuat event
 * atau mencatat pembayaran. Auth sama dengan /api/availability.
 * Logika & kontrak: src/lib/booking-inbox/core.ts.
 */
export async function POST(req: NextRequest) {
	const authorized = isAuthorizedBot(req);
	const json = authorized ? await req.json().catch(() => null) : null;

	const supabase = createAdminClient();
	// event_id dari bot yang tidak (lagi) valid → diproses seperti biasa tanpa
	// event (datanya tetap masuk Booking Masuk), bot diberi peringatan.
	const peringatan: string[] = [];
	const evId = (json as { event_id?: unknown } | null)?.event_id;
	if (typeof evId === "string" && evId) {
		const { data: ev } = await supabase
			.from("events")
			.select("id, status, deleted_at")
			.eq("id", evId)
			.maybeSingle();
		if (!ev || ev.deleted_at || ev.status === "cancelled") {
			peringatan.push(
				`event_id ${evId} tidak ditemukan / dibatalkan — data masuk Booking Masuk biasa.`,
			);
			delete (json as { event_id?: unknown }).event_id;
		}
	}
	const store: InboxStore = {
		async findByExternalId(externalId) {
			const { data, error } = await supabase
				.from("booking_inbox")
				.select("*")
				.eq("external_id", externalId)
				.maybeSingle();
			if (error) throw new Error(error.message);
			return (data as InboxRow | null) ?? null;
		},
		async findByEventId(eventId) {
			const { data, error } = await supabase
				.from("booking_inbox")
				.select("*")
				.eq("event_id", eventId)
				.neq("status", "dibatalkan")
				.order("updated_at", { ascending: false })
				.limit(1)
				.maybeSingle();
			if (error) throw new Error(error.message);
			return (data as InboxRow | null) ?? null;
		},
		// Pencocokan klien & isian dokumen = pelengkap: gagal → booking tetap
		// masuk (record baru / tanpa isian dokumen), error dicatat.
		async findForClient(q) {
			return findInboxForClient(supabase, q).catch((e) => {
				console.error("[api/bot/booking] cocokkan klien:", e);
				return [];
			});
		},
		async docFill(q) {
			return inboxDocFill(supabase, q).catch((e) => {
				console.error("[api/bot/booking] isian dokumen:", e);
				return null;
			});
		},
		async insert(row) {
			const { data, error } = await supabase
				.from("booking_inbox")
				.insert(row)
				.select("*")
				.single();
			// Dua panggilan bot yang balapan: yang kalah membaca baris pemenang.
			if (error?.code === "23505") {
				const again = await store.findByExternalId(row.external_id);
				if (again) return again;
			}
			if (error) throw new Error(error.message);
			return data as InboxRow;
		},
		async update(id, patch) {
			const { data, error } = await supabase
				.from("booking_inbox")
				.update(patch)
				.eq("id", id)
				.select("*")
				.single();
			if (error) throw new Error(error.message);
			return data as InboxRow;
		},
	};

	try {
		const res = await handleBotBooking({
			authorized,
			json,
			store,
			appUrl: process.env.NEXT_PUBLIC_APP_URL ?? req.nextUrl.origin,
		});
		// Bukti DP yang datang lebih dulu dari kartu ini → tautkan (pelengkap:
		// gagal tidak menggagalkan booking).
		if (res.status !== 200 || !("id" in res.body))
			return NextResponse.json(res.body, { status: res.status });
		await linkOrphanDrafts(supabase, res.body.id).catch((e) =>
			console.error("[api/bot/booking] tautkan bukti DP:", e),
		);
		// Kontrak kode_web: kartu chat ditempel ke booking web (satu baris di Booking Masuk). Gagal → kartu
		// tetap kartu biasa, bot diberi alasannya.
		const kodeWeb = (json as { kode_web?: unknown } | null)?.kode_web;
		const tempel: HasilTempel | null =
			typeof kodeWeb === "string" && kodeWeb.trim()
				? await tempelInboxKeWeb(
						supabase,
						{
							id: res.body.id,
							event_id: res.body.event_id ?? null,
							client_wa:
								(json as { client_wa?: string | null }).client_wa ?? null,
						},
						kodeWeb,
					).catch((e): HasilTempel => {
						console.error("[api/bot/booking] tempel ke web:", e);
						return {
							digabung_ke_web: false,
							kode_web: null,
							alasan_web: "gagal menempel ke booking web — dicek owner",
						};
					})
				: null;
		// Kartu milik event → info klien diterapkan ke event (isi otomatis /
		// usulan owner). Gagal tidak menggagalkan kiriman; dilaporkan ke bot.
		const pembaruan = res.body.event_id
			? await processBotUpdates(supabase, {
					eventId: res.body.event_id,
					inboxId: res.body.id,
					kiriman: res.kiriman ?? {},
					kutipan: res.kutipan,
					addons: res.kirimanAddons ?? [],
					hanyaUsulan: res.hanyaUsulan,
				}).catch((e) => {
					console.error("[api/bot/booking] pembaruan event:", e);
					return {
						diisi: [],
						usulan: [],
						sama: [],
						peringatan: "Gagal memproses pembaruan event — dicek owner.",
					};
				})
			: null;
		if (pembaruan?.peringatan) peringatan.push(pembaruan.peringatan);
		// Final checker: data event yang bertentangan / usulan yang belum
		// diputuskan owner. Bot memakainya untuk konfirmasi ulang ke klien dan
		// tidak menjanjikan perubahan yang belum di-approve.
		const eventId = res.body.event_id;
		const periksa = eventId
			? await periksaEvents(supabase, [eventId])
					.then((m) => m.get(eventId) ?? [])
					.catch((e) => {
						console.error("[api/bot/booking] periksa:", e);
						return ["Gagal memeriksa data event — dicek owner."];
					})
			: [];
		return NextResponse.json(
			{
				...res.body,
				...(pembaruan
					? {
							pembaruan_event: {
								diisi: pembaruan.diisi,
								usulan: pembaruan.usulan,
								sama: pembaruan.sama,
							},
						}
					: {}),
				...(tempel ?? {}),
				...(peringatan.length ? { peringatan } : {}),
				...(periksa.length ? { periksa } : {}),
			},
			{ status: 200 },
		);
	} catch (e) {
		console.error("[api/bot/booking]", e);
		return NextResponse.json(
			{ error: e instanceof Error ? e.message : "Gagal menyimpan" },
			{ status: 500 },
		);
	}
}
