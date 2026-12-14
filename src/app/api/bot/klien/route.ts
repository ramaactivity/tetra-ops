import { type NextRequest, NextResponse } from "next/server";
import { loadDataKlien } from "@/lib/booking-inbox/client-docs";
import { isAuthorizedBot } from "@/lib/bot-auth";
import { cocokNomor } from "@/lib/events/penerima";
import { periksaEvents } from "@/lib/events/periksa";
import { barangUntukKlien } from "@/lib/events/souvenir";
import { listMissingFields } from "@/lib/events/tbc";
import {
	type EventTagihan,
	rincianInvoice,
	tagihanEvent,
} from "@/lib/finance/tagihan";
import { bookingWebTerbuka } from "@/lib/portal/antrean";
import {
	GUEST_CAM_PKG,
	nomorKlienUtama,
	PRODUCT_LABELS,
} from "@/lib/portal/core";
import { portalUrl } from "@/lib/portal/notify";
import { phoneTail } from "@/lib/portal/vendor-signup-core";
import { createAdminClient } from "@/lib/supabase/admin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const STATUS_BAYAR: Record<string, string> = { paid: "lunas", unpaid: "belum" };

/**
 * GET /api/bot/klien?wa=<digit> — data klien dari quotation/invoice + Booking
 * Masuk, untuk bot mengisi form booking sebelum dikirim (konsultasi Hermes
 * t_8843a9c1). Kunci sama dengan kontrak POST /api/bot/quotation; TANPA
 * nominal uang. Bentuk: src/lib/booking-inbox/klien-data.ts (DataKlien).
 */
export async function GET(req: NextRequest) {
	if (!isAuthorizedBot(req))
		return NextResponse.json(
			{ ok: false, error: "unauthorized" },
			{ status: 401 },
		);
	const wa = req.nextUrl.searchParams.get("wa") ?? "";
	if (phoneTail(wa).length !== 9)
		return NextResponse.json(
			{ ok: false, error: "nomor_tidak_valid" },
			{ status: 400 },
		);
	try {
		const data = await loadDataKlien(createAdminClient(), { wa });
		return NextResponse.json({ ok: true, ...data });
	} catch (e) {
		console.error("[api/bot/klien GET]", e);
		return NextResponse.json({ ok: false, error: "gagal" }, { status: 500 });
	}
}

function tagihanBot(e: EventTagihan) {
	const { billable: total, terbayar, sisa } = tagihanEvent(e);
	if (total <= 0) return null;
	const status = sisa <= 0 ? "lunas" : terbayar > 0 ? "dp" : "belum";
	return { total, terbayar, sisa, status };
}

/**
 * POST /api/bot/klien {phone} — bot WA mengecek apakah lawan bicara sudah
 * punya booking (DR-052). Nomor dicocokkan 9 digit terakhir dengan
 * client_wa / pic_wa event, aturan yang sama dengan KPI konversi (DR-051).
 * Hanya acara hari ini & mendatang yang tidak dibatalkan. `tagihan` (total,
 * terbayar, sisa — rumus checkPayment) supaya bot tidak menebak pelunasan
 * (audit Hermes t_2557c8f2, Syifa 19 Nov); null untuk acara lewat vendor
 * (harga klien akhir = harga vendor, bukan tagihan Tetra) dan event tanpa harga.
 * `kurang` = listMissingFields (urutan "paling menghambat lapangan dulu", sama
 * dengan banner owner & crew) + `event_id`, untuk tombol "Minta data ke klien"
 * (konsultasi Hermes t_49b6d8e5).
 * `{event_id}` (tanpa phone) = satu acara itu saja: tombol "Minta data" bisa
 * dikirim ke WO/EO/pemesan yang nomornya bukan client_wa/pic_wa event.
 * Kontrak: docs/06_API_SPEC.md §21.
 */
export async function POST(req: NextRequest) {
	if (!isAuthorizedBot(req))
		return NextResponse.json(
			{ ok: false, error: "unauthorized" },
			{ status: 401 },
		);
	const body = (await req.json().catch(() => null)) as {
		phone?: unknown;
		event_id?: unknown;
	} | null;
	const eventId = typeof body?.event_id === "string" ? body.event_id : null;
	const tail = phoneTail(String(body?.phone ?? ""));
	if (!eventId && tail.length !== 9)
		return NextResponse.json(
			{ ok: false, error: "nomor_tidak_valid" },
			{ status: 400 },
		);
	const today = new Date(Date.now() + 7 * 3600_000).toISOString().slice(0, 10);
	// ponytail: semua acara mendatang dimuat lalu disaring di sini (puluhan baris);
	// pindah ke RPC berindeks kalau acara mendatang sudah ribuan.
	const { data, error } = await createAdminClient()
		.from("events")
		.select(
			"id, client_name, client_wa, klien_wa, klien_name, client_org, event_title, client_instagram, info_menyusul, pic_wa, event_date, start_time, end_time, venue_name, venue_city, status, payment_status, channel, grand_total, total_paid, vendor_commission_mode, vendor_commission_amount, event_date_is_estimate, frame_size, backdrop_id, pic_name, pic_contact_id, pending_package_hours, unit_count, spots, vendor_contact, extra_pics, include_flashdisk_pouch, souvenir_keychain_qty, souvenir_magnet_qty, booker_contact:contacts!events_booker_contact_id_fkey(phone), pic_contact:contacts!events_pic_contact_id_fkey(phone), package:packages(name, frame_size, category)",
		)
		.is("deleted_at", null)
		.eq("is_demo", false)
		.neq("status", "cancelled")
		// Acara lewat yang masih ada sisa tagihan (mis. tagihan tambahan setelah
		// lunas) tetap dibaca bot supaya bisa menjawab "sisanya berapa".
		.or(`event_date.gte.${today},remaining_balance.gt.0`)
		.order("event_date");
	if (error)
		return NextResponse.json({ ok: false, error: "gagal" }, { status: 500 });
	const cocok = (data ?? [])
		.map((e) => ({
			...e,
			cocok: eventId
				? null
				: cocokNomor(e as Parameters<typeof cocokNomor>[0], tail),
		}))
		.filter((e) => (eventId ? e.id === eventId : e.cocok !== null));
	// Invoice terakhir (bukan void) per acara → `rincian` (DR-068).
	const invoice = new Map<string, Parameters<typeof rincianInvoice>[0]>();
	const tambahan = new Map<string, Parameters<typeof rincianInvoice>[0][]>();
	if (cocok.length) {
		const { data: docs } = await createAdminClient()
			.from("documents")
			.select("event_id, doc_number, issued_at, discount, items")
			.in(
				"event_id",
				cocok.map((e) => e.id),
			)
			.eq("doc_type", "invoice")
			.neq("status", "void")
			.order("issued_at", { ascending: false })
			.order("created_at", { ascending: false });
		for (const d of docs ?? [])
			if (!invoice.has(d.event_id as string))
				invoice.set(
					d.event_id as string,
					d as Parameters<typeof rincianInvoice>[0],
				);
		// Invoice tambahan setelah lunas (event_id null, event asal di
		// tambahan_event_id) — harga di sini harga final, bisa harga khusus.
		const { data: extra } = await createAdminClient()
			.from("documents")
			.select("tambahan_event_id, doc_number, issued_at, discount, items")
			.in(
				"tambahan_event_id",
				cocok.map((e) => e.id),
			)
			.eq("doc_type", "invoice")
			.neq("status", "void")
			.order("issued_at");
		for (const d of extra ?? []) {
			const k = d.tambahan_event_id as string;
			tambahan.set(k, [
				...(tambahan.get(k) ?? []),
				d as Parameters<typeof rincianInvoice>[0],
			]);
		}
	}
	// Dashboard portal (DR-087, Hermes t_fddd079c D1): sudah ada booking portal
	// untuk event ini, dan apakah nomor ini nomor klien utamanya (yang otomatis
	// melihat dashboard saat login / boleh dibuatkan link lewat bot).
	const adaDashboard = new Set<string>();
	if (cocok.length) {
		const { data: cb } = await createAdminClient()
			.from("client_bookings")
			.select("event_id")
			.in(
				"event_id",
				cocok.map((e) => e.id),
			);
		for (const r of cb ?? []) adaDashboard.add(r.event_id as string);
	}
	// Final checker: jam vs paket, usulan dari chat yang belum di-approve owner.
	const periksa = await periksaEvents(
		createAdminClient(),
		cocok.map((e) => e.id),
	).catch((err) => {
		console.error("[api/bot/klien] periksa:", err);
		return null;
	});
	const booking = cocok.map((e) => {
		const pkg = (Array.isArray(e.package) ? e.package[0] : e.package) as {
			name?: string;
			frame_size?: string | null;
			category?: string | null;
		} | null;
		return {
			event_id: e.id,
			// Nomor cocok sebagai apa (audit Hermes t_288da914): vendor | client_wa | pic_wa | pemesan | extra_pic.
			matched_by: e.cocok,
			tanggal: e.event_date,
			jam_mulai: e.start_time?.slice(0, 5) ?? null,
			jam_selesai: e.end_time?.slice(0, 5) ?? null,
			paket: pkg?.name ?? null,
			venue: [e.venue_name, e.venue_city].filter(Boolean).join(", ") || null,
			nama_acara: e.client_name,
			status_bayar: STATUS_BAYAR[e.payment_status] ?? "dp",
			lewat_vendor: e.channel === "vendor",
			tagihan:
				e.channel === "vendor" || e.cocok === "vendor" ? null : tagihanBot(e),
			rincian:
				e.channel === "vendor" || e.cocok === "vendor"
					? null
					: rincianInvoice(invoice.get(e.id)),
			tagihan_tambahan:
				e.channel === "vendor" || e.cocok === "vendor"
					? []
					: (tambahan.get(e.id) ?? []).map(rincianInvoice),
			kurang: listMissingFields({
				...e,
				package_frame_size: pkg?.frame_size ?? null,
				package_category: pkg?.category ?? null,
			}),
			dashboard: {
				ada: adaDashboard.has(e.id),
				klien_utama:
					!eventId &&
					tail.length === 9 &&
					phoneTail(nomorKlienUtama(e)) === tail,
			},
			// DR-105: barang untuk klien setelah acara — flashdisk (booking lama /
			// add-on) atau kenang-kenangan. Daftar yang sama dengan crew & pesan WA.
			untuk_klien: barangUntukKlien(e),
			periksa: periksa
				? (periksa.get(e.id) ?? [])
				: ["Gagal memeriksa data acara — tanyakan ke admin dulu."],
		};
	});
	// Booking web (wizard) milik nomor ini yang masih terbuka (audit portal P1 #10): bot dulu tidak tahu, sehingga
	// klien yang sudah mengisi di web bisa dibuatkan kartu Booking Masuk kedua. null = gagal dibaca (bukan "tidak ada").
	const booking_web = eventId
		? []
		: await bookingWebTerbuka(createAdminClient()).then(
				(rows) =>
					rows
						.filter((b) => b.nomor.includes(tail))
						.map((b) => ({
							kode: b.public_code,
							status:
								b.status === "draft" ? "draf_belum_dp" : "dp_menunggu_cek",
							tanggal: b.event_date,
							jam_mulai: b.start_time?.slice(0, 5) ?? null,
							paket: `${PRODUCT_LABELS[b.service_type] ?? b.service_type}${b.service_type === GUEST_CAM_PKG ? "" : ` ${b.package_hours} jam`}${b.unit_count > 1 ? ` · ${b.unit_count} unit` : ""}`,
							kota: b.venue_city,
							nama_acara: b.detail.nama_acara ?? null,
							perkiraan_total: Number(b.quoted_total),
							kedaluwarsa: b.status === "draft" ? b.expires_at : null,
							link: portalUrl(b.public_code),
						})),
				(err) => {
					console.error("[api/bot/klien] booking web:", err);
					return null;
				},
			);
	return NextResponse.json({ ok: true, booking, booking_web });
}
