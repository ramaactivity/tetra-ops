"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createBooking } from "@/lib/actions/bookings";
import { getCurrentUser } from "@/lib/auth/get-user";
import { buildPaymentProofName } from "@/lib/drive/naming";
import { logPaymentCore } from "@/lib/finance/payment-core";
import { formatDateID, formatRupiah } from "@/lib/format";
import {
	commissionModeOf,
	type Detail,
	withRundownLine,
} from "@/lib/portal/core";
import { slotAvailable } from "@/lib/portal/data";
import {
	notifyAdminWaGroup,
	portalUrl,
	sendClientWa,
} from "@/lib/portal/notify";
import { redeemPromo } from "@/lib/promo";
import { simpanBerkas } from "@/lib/storage/berkas";
import { r2Get, r2SignedUrl } from "@/lib/storage/r2";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

/**
 * Owner/admin memutuskan DP yang diajukan dari portal (DR-029).
 * Terima = event dibuat lewat createBooking yang SAMA dengan form booking
 * (harga, gate frame↔paket, invoice, folder Drive, notif Telegram semua ikut),
 * lalu pembayaran dicatat lewat logPaymentCore (jurnal + kuitansi).
 */

type Result =
	| { ok: true; projectId?: string; note?: string }
	| { ok: false; error: string };

async function requireOwnerLevel() {
	const me = await getCurrentUser();
	if (!me || (me.profile.role !== "owner" && me.profile.role !== "super_admin"))
		throw new Error("Forbidden — owner-level only");
	return me;
}

type Sub = {
	id: string;
	status: string;
	kind: string;
	amount: number;
	bank_account_id: string;
	proof_path: string | null;
	booking: {
		id: string;
		public_code: string;
		status: string;
		service_type: string;
		package_hours: number;
		frame_size: string | null;
		unit_count: number;
		addons: Array<{ addon_id: string; quantity: number }>;
		quoted_total: number;
		event_date: string;
		start_time: string | null;
		end_time: string | null;
		venue_city: string | null;
		detail: Detail;
		event_id: string | null;
		channel: string;
		vendor_contact_id: string | null;
		payer: "klien" | "wo" | null;
		promo: {
			code: string;
			label: string | null;
			discount_idr: number;
			discount: { type: string; item?: string };
			whatsapp_match: boolean | null;
		} | null;
	};
	person: { name: string | null; phone: string } | null;
};

async function loadSub(id: string): Promise<Sub | null> {
	if (!z.uuid().safeParse(id).success) return null;
	const { data } = await createAdminClient()
		.from("payment_submissions")
		.select(
			"id, status, kind, amount, bank_account_id, proof_path, booking:client_bookings(id, public_code, status, service_type, package_hours, frame_size, unit_count, addons, quoted_total, event_date, start_time, end_time, venue_city, detail, event_id, channel, vendor_contact_id, promo, payer), person:portal_people!payment_submissions_submitted_by_fkey(name, phone)",
		)
		.eq("id", id)
		.maybeSingle();
	// to-one embeds → object.
	return (data as unknown as Sub) ?? null;
}

const hhmm = (t: string | null) => t?.slice(0, 5) ?? "";

async function bookingFormData(s: Sub): Promise<FormData> {
	const b = s.booking;
	const d = b.detail ?? {};
	const { data: cat } = await createAdminClient()
		.from("event_types")
		.select("code")
		.eq("code", d.kategori ?? "")
		.eq("is_active", true)
		.maybeSingle();
	const pemesan = s.person?.name ?? "";
	const pemilik = d.pemilik_nama?.trim() || pemesan;
	const notes =
		withRundownLine(
			[
				`Booking portal ${b.public_code}.`,
				d.catatan ? `Catatan klien: ${d.catatan}` : "",
			]
				.filter(Boolean)
				.join(" ")
				.slice(0, 300),
			(d.rundown ?? []).slice(0, 8),
		)?.slice(0, 500) ?? "";
	const fields: Record<string, string> = {
		channel: "direct",
		client_name: pemilik,
		client_wa: d.pemilik_wa?.trim() || s.person?.phone || "",
		event_title: d.nama_acara ?? "",
		booker_name: pemesan && pemesan !== pemilik ? pemesan : "",
		service_type: b.service_type,
		pending_package_hours: String(b.package_hours),
		frame_size: b.frame_size ?? "",
		unit_count: String(b.unit_count),
		event_category: (cat?.code as string) ?? "event",
		event_date: b.event_date,
		start_time: hhmm(b.start_time),
		end_time: hhmm(b.end_time),
		venue_name: d.venue_nama ?? "",
		venue_address: d.venue_alamat ?? "",
		venue_city: d.venue_kota ?? b.venue_city ?? "",
		google_maps_url: d.maps_url ?? "",
		pic_name: d.pic_nama ?? "",
		pic_wa: d.pic_wa ?? "",
		crew_notes: b.promo
			? `${notes} Promo ${b.promo.code}: ${b.promo.label ?? ""}${b.promo.discount.type === "item" ? ` (bonus ${b.promo.discount.item})` : ""}.`
					.trim()
					.slice(0, 500)
			: notes,
		...(b.promo && b.promo.discount_idr > 0
			? {
					discount_amount: String(b.promo.discount_idr),
					discount_type: "promo",
				}
			: {}),
		// DR-105: flashdisk bukan lagi bagian paket — ikut kalau klien memilih
		// add-on flashdisk; keychain & magnet gratis memakai bawaan kolom (2 + 2).
		addons_json: JSON.stringify(b.addons),
		guest_card_design: d.guest_card_design ?? "",
		// Centang izin foto di wizard (opsional): dicentang = boleh, tidak = tidak diizinkan; booking lama tanpa kunci = belum ditanya.
		photo_consent:
			d.izin_portofolio === undefined ? "" : d.izin_portofolio ? "yes" : "no",
	};
	// Dipesan WO/vendor (DR-028): channel vendor + skema komisi default kontaknya,
	// sama seperti form booking mengisi otomatis dari master vendor.
	if (b.channel === "vendor") {
		const admin = createAdminClient();
		const { data: v } = b.vendor_contact_id
			? await admin
					.from("contacts")
					.select(
						"name, commission_mode, commission_value_type, commission_value_default, commission_rate_default",
					)
					.eq("id", b.vendor_contact_id)
					.maybeSingle()
			: { data: null };
		const { data: rate } = await admin
			.from("system_config")
			.select("value")
			.eq("key", "vendor_commission_rate")
			.maybeSingle();
		Object.assign(fields, {
			channel: "vendor",
			vendor_name: (v?.name as string) ?? d.wo_nama ?? "",
			vendor_pic_name: pemesan,
			vendor_contact: s.person?.phone ?? "",
			// Pilihan WO di dashboard (siapa yang membayar) menang atas bawaan kontak.
			vendor_commission_mode: b.payer
				? commissionModeOf(b.payer)
				: ((v?.commission_mode as string) ?? "commission"),
			vendor_commission_value_type:
				(v?.commission_value_type as string) ?? "percent",
			vendor_commission_value: String(
				v?.commission_value_default ??
					v?.commission_rate_default ??
					Number(rate?.value ?? 10),
			),
			booker_name: "",
		});
	}
	const fd = new FormData();
	for (const [k, v] of Object.entries(fields)) fd.set(k, v);
	// Kartu chat bot yang ditempel ke booking ini (kode_web) ikut jadi event yang sama: createBooking
	// menandainya jadi_event, lead WA converted, referensi desain pindah. Lebih dari satu → yang terbaru.
	const { data: kartu } = await createAdminClient()
		.from("booking_inbox")
		.select("id")
		.eq("client_booking_id", b.id)
		.in("status", ["baru", "diproses"])
		.is("event_id", null)
		.order("updated_at", { ascending: false })
		.limit(1)
		.maybeSingle();
	if (kartu) fd.set("source_inbox_id", kartu.id as string);
	return fd;
}

/** Salin bukti dari Storage portal ke arsip berkas owner di R2 (DR-030, DR-066). */
async function archiveProof(
	s: Sub,
	projectId: string,
	today: string,
): Promise<string | null> {
	if (!s.proof_path) return null;
	try {
		const file = await r2Get(s.proof_path);
		if (!file) return null;
		const ext = s.proof_path.split(".").pop() ?? "jpg";
		const name = buildPaymentProofName(
			{
				projectId,
				clientName: s.booking.detail?.pemilik_nama ?? s.person?.name ?? "",
				paymentType: s.kind,
				paymentDate: today,
				amount: Number(s.amount),
			},
			ext,
		);
		// DR-066: arsip di R2 (Drive penuh) — hanya owner yang bisa membuka.
		const saved = await simpanBerkas(
			"owner",
			`event/${projectId}/bukti-bayar`,
			name,
			file.bytes,
			file.type,
			process.env.NEXT_PUBLIC_APP_URL ?? "",
		);
		return saved.url;
	} catch (e) {
		console.error("[portal-admin] arsip bukti:", e);
		return null;
	}
}

export async function acceptPortalPayment(
	submissionId: string,
): Promise<Result> {
	const me = await requireOwnerLevel();
	const s = await loadSub(submissionId);
	if (!s || s.status !== "menunggu")
		return {
			ok: false,
			error: "Pengajuan tidak ditemukan atau sudah diputuskan.",
		};
	const admin = createAdminClient();
	// Klaim dulu: klik dobel / dua owner / coba ulang tidak boleh membuat event
	// & jurnal DP dobel. Klaim yang tertinggal >5 menit (proses mati di tengah)
	// boleh diambil ulang; gagal di tengah → klaim dilepas supaya bisa diulang.
	const stale = new Date(Date.now() - 5 * 60_000).toISOString();
	const { data: claim } = await admin
		.from("payment_submissions")
		.update({
			reviewed_at: new Date().toISOString(),
			reviewed_by: me.profile.id,
		})
		.eq("id", s.id)
		.eq("status", "menunggu")
		.or(`reviewed_at.is.null,reviewed_at.lt.${stale}`)
		.select("id")
		.maybeSingle();
	if (!claim)
		return {
			ok: false,
			error:
				"Pengajuan ini sedang diproses (klik dobel atau owner lain). Tunggu sebentar lalu muat ulang halaman.",
		};
	const r = await acceptClaimed(me, s).catch(
		(e: unknown): Result => ({
			ok: false,
			error: `Gagal memproses: ${e instanceof Error ? e.message : String(e)}`,
		}),
	);
	if (!r.ok)
		await admin
			.from("payment_submissions")
			.update({ reviewed_at: null, reviewed_by: null })
			.eq("id", s.id)
			.eq("status", "menunggu");
	return r;
}

async function acceptClaimed(
	me: Awaited<ReturnType<typeof requireOwnerLevel>>,
	s: Sub,
): Promise<Result> {
	const admin = createAdminClient();
	const b = s.booking;
	const today = new Date(Date.now() + 7 * 3600_000).toISOString().slice(0, 10);

	// 1. Event — dibuat sekali. Kalau langkah bayar gagal, klik ulang hanya mengulang pembayaran.
	let eventId = b.event_id;
	let projectId: string | undefined;
	if (!eventId) {
		// Slot bisa terisi acara lain sejak bukti diajukan (owner input manual,
		// bot, DP lain diterima duluan) — cek ulang sebelum mengunci tanggal.
		if (
			!(await slotAvailable(
				{
					date: b.event_date,
					start: b.start_time?.slice(0, 5) ?? null,
					hours: b.package_hours,
					units: b.unit_count,
					city: b.venue_city,
				},
				b.id,
			))
		)
			return {
				ok: false,
				error:
					"Slot tanggal & jam ini sudah terisi acara lain sejak bukti diajukan. Cek jadwal dulu, lalu tolak bukti ini atau atur jadwal lain dengan klien.",
			};
		const res = await createBooking(undefined, await bookingFormData(s));
		if (!res || !("ok" in res) || !res.ok) {
			const errs =
				res && "errors" in res ? Object.values(res.errors ?? {}).flat() : [];
			return {
				ok: false,
				error: `Gagal membuat event: ${errs.join(" · ") || "periksa data booking"}`,
			};
		}
		projectId = res.projectId;
		const { data: ev } = await admin
			.from("events")
			.select("id")
			.eq("project_id", projectId)
			.single();
		eventId = ev?.id as string;
		await admin
			.from("client_bookings")
			.update({ event_id: eventId })
			.eq("id", b.id)
			.is("event_id", null);
	} else {
		const { data: ev } = await admin
			.from("events")
			.select("project_id")
			.eq("id", eventId)
			.single();
		projectId = ev?.project_id as string;
	}

	// 2. Pembayaran + jurnal + kuitansi. Pelunasan yang belum menutup sisa = cicilan.
	const { data: before } = await admin
		.from("events")
		.select("remaining_balance")
		.eq("id", eventId)
		.single();
	const paymentType =
		s.kind === "dp"
			? "dp"
			: Number(s.amount) >= Number(before?.remaining_balance ?? 0)
				? "pelunasan"
				: "partial";
	const proofUrl = await archiveProof(s, projectId as string, today);
	const pay = await logPaymentCore(
		await createClient(),
		{
			eventId,
			amount: Number(s.amount),
			paymentDate: today,
			bankAccountId: s.bank_account_id,
			paymentType,
			proofUrl,
			notes: `${s.kind === "dp" ? "DP" : "Pembayaran"} lewat portal (${b.public_code})`,
		},
		me.profile.id,
	);
	if (!pay.ok)
		return {
			ok: false,
			error: `Event sudah dibuat (${projectId}), tapi pembayaran gagal dicatat: ${pay.error}`,
		};

	await admin
		.from("payment_submissions")
		.update({
			status: "diterima",
			payment_id: pay.paymentId,
			reviewed_by: me.profile.id,
			reviewed_at: new Date().toISOString(),
		})
		.eq("id", s.id);
	if (s.kind === "dp")
		await admin
			.from("client_bookings")
			.update({ status: "resmi" })
			.eq("id", b.id);

	// Promo: tandai terpakai di Booth (idempoten). Gagal tidak membatalkan DP —
	// admin diberi catatan supaya bisa dicek manual.
	let promoNote: string | undefined;
	if (s.kind === "dp" && b.promo && projectId) {
		const r = await redeemPromo(b.promo.code, projectId);
		if (r.ok)
			await admin
				.from("client_bookings")
				.update({
					promo: {
						...b.promo,
						redeemed_at: new Date().toISOString(),
						project_id: projectId,
					},
				})
				.eq("id", b.id);
		else
			promoNote = `Kode promo ${b.promo.code} gagal ditandai terpakai di Booth (${r.reason}). Cek di admin Booth.`;
	}

	const { data: ev } = await admin
		.from("events")
		.select("grand_total")
		.eq("id", eventId)
		.single();
	const grand = Number(ev?.grand_total ?? 0);
	if (s.person?.phone)
		await sendClientWa(
			s.person.phone,
			s.kind === "dp"
				? `Halo ${s.person.name ?? ""}! DP ${formatRupiah(Number(s.amount))} untuk ${b.detail?.nama_acara ?? "acara kamu"} sudah kami terima. Booking kamu resmi 🎉\n\nKuitansi dan langkah berikutnya ada di portal: ${portalUrl(b.public_code)}`
				: `Halo ${s.person.name ?? ""}! Pembayaran ${formatRupiah(Number(s.amount))} untuk ${b.detail?.nama_acara ?? "acara kamu"} sudah kami terima${pay.lunas ? " — tagihan LUNAS 🎉" : ""}.\n\nKuitansinya ada di portal: ${portalUrl(b.public_code)}`,
		);

	await notifyAdminWaGroup([
		s.kind === "dp"
			? `✅ DP diterima — booking resmi · ${b.public_code}`
			: `✅ Pembayaran diterima${pay.lunas ? " — LUNAS" : ""} · ${b.public_code}`,
		`${s.person?.name ?? "-"} · ${b.detail?.nama_acara ?? "acara"} · ${formatDateID(b.event_date)}`,
		`Nominal ${formatRupiah(Number(s.amount))}${projectId ? ` · ${projectId}` : ""}`,
	]);
	revalidatePath("/operations/portal");
	revalidatePath("/operations/booking-masuk");
	return {
		ok: true,
		projectId,
		note:
			[
				s.kind === "dp" && grand !== Number(b.quoted_total)
					? `Total event ${formatRupiah(grand)} berbeda dari perkiraan di portal ${formatRupiah(Number(b.quoted_total))}. Cek harga di halaman event.`
					: null,
				promoNote,
			]
				.filter(Boolean)
				.join(" ") || undefined,
	};
}

export async function rejectPortalPayment(
	submissionId: string,
	reason: string,
): Promise<Result> {
	const me = await requireOwnerLevel();
	const why = reason.trim();
	if (why.length < 5)
		return { ok: false, error: "Tulis alasan penolakan (minimal 5 huruf)." };
	const s = await loadSub(submissionId);
	if (!s || s.status !== "menunggu")
		return {
			ok: false,
			error: "Pengajuan tidak ditemukan atau sudah diputuskan.",
		};
	const admin = createAdminClient();
	await admin
		.from("payment_submissions")
		.update({
			status: "ditolak",
			reject_reason: why.slice(0, 500),
			reviewed_by: me.profile.id,
			reviewed_at: new Date().toISOString(),
		})
		.eq("id", s.id);
	// Belum jadi event → kembali draf dan slot dilepas.
	if (!s.booking.event_id)
		await admin
			.from("client_bookings")
			.update({ status: "draft" })
			.eq("id", s.booking.id)
			.eq("status", "menunggu_konfirmasi");
	if (s.person?.phone)
		await sendClientWa(
			s.person.phone,
			`Halo ${s.person.name ?? ""}, bukti pembayaran untuk booking ${s.booking.public_code} belum bisa kami terima.\nAlasan: ${why}\n\nSilakan unggah ulang di portal: ${portalUrl(s.booking.public_code)}`,
		);
	revalidatePath("/operations/portal");
	revalidatePath("/operations/booking-masuk");
	return { ok: true };
}

/** Link sementara (10 menit) untuk melihat bukti transfer. */
export async function proofSignedUrl(
	submissionId: string,
): Promise<string | null> {
	await requireOwnerLevel();
	const s = await loadSub(submissionId);
	if (!s?.proof_path) return null;
	return r2SignedUrl(s.proof_path, 600);
}

/**
 * Tandai permintaan klien selesai / ditolak. Jadwal & refund diubah owner lewat
 * halaman event seperti biasa; di sini hanya menutup permintaan, menyalin
 * jadwal baru dari event, dan mengabari klien.
 */
export async function resolvePortalRequest(
	requestId: string,
	status: "selesai" | "ditolak",
	note: string,
): Promise<Result> {
	const me = await requireOwnerLevel();
	if (!z.uuid().safeParse(requestId).success)
		return { ok: false, error: "Permintaan tidak ditemukan." };
	if (status === "ditolak" && note.trim().length < 5)
		return { ok: false, error: "Tulis alasan penolakan (minimal 5 huruf)." };
	const admin = createAdminClient();
	const { data: r } = await admin
		.from("booking_requests")
		.select(
			"id, kind, status, booking:client_bookings(id, public_code, event_id, detail), person:portal_people!booking_requests_requested_by_fkey(name, phone)",
		)
		.eq("id", requestId)
		.maybeSingle();
	if (!r || r.status !== "baru")
		return { ok: false, error: "Permintaan sudah diproses." };
	const b = r.booking as unknown as {
		id: string;
		public_code: string;
		event_id: string | null;
		detail: Detail;
	};
	const p = r.person as unknown as {
		name: string | null;
		phone: string;
	} | null;

	if (status === "selesai" && r.kind === "pindah_tanggal" && b.event_id) {
		const { data: ev } = await admin
			.from("events")
			.select("event_date, start_time, end_time")
			.eq("id", b.event_id)
			.single();
		if (ev)
			await admin
				.from("client_bookings")
				.update({
					event_date: ev.event_date,
					start_time: ev.start_time,
					end_time: ev.end_time,
				})
				.eq("id", b.id);
	}
	if (status === "selesai" && r.kind === "batal")
		await admin
			.from("client_bookings")
			.update({ status: "batal" })
			.eq("id", b.id);
	await admin
		.from("booking_requests")
		.update({
			status,
			admin_note: note.trim() || null,
			resolved_by: me.profile.id,
			resolved_at: new Date().toISOString(),
		})
		.eq("id", r.id);

	if (p?.phone) {
		const apa = r.kind === "batal" ? "pembatalan" : "pindah tanggal";
		await sendClientWa(
			p.phone,
			status === "selesai"
				? `Halo ${p.name ?? ""}, permintaan ${apa} untuk ${b.detail?.nama_acara ?? b.public_code} sudah kami proses.${note.trim() ? `\nCatatan admin: ${note.trim()}` : ""}\n\nDetailnya di portal: ${portalUrl(b.public_code)}`
				: `Halo ${p.name ?? ""}, permintaan ${apa} untuk ${b.detail?.nama_acara ?? b.public_code} belum bisa kami proses.\nAlasan: ${note.trim()}\n\nBalas chat ini kalau mau diskusi, ya.`,
		);
	}
	revalidatePath("/operations/portal");
	revalidatePath("/operations/booking-masuk");
	return { ok: true };
}
