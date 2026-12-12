import "server-only";

import { unitCountOf, withUnits } from "@/lib/events/spots";
import { isOwnerPaid } from "@/lib/finance/emoney";
import {
	formatScheduleInline,
	hasBreak,
	parseSegments,
} from "@/lib/schedule/segments";
import { createAdminClient } from "@/lib/supabase/admin";
import {
	isTelegramConfigured,
	sendTelegramMessage,
	tgEscape,
} from "@/lib/telegram/client";
import { dateLabel, rp } from "@/lib/telegram/digest";
import { buildSettledReport } from "@/lib/telegram/settled-report";

/**
 * Ping event-driven ke grup Telegram owner (booking baru, rekap masuk,
 * event settled). Semua fungsi di sini best-effort dan TIDAK PERNAH throw —
 * kegagalan kirim Telegram tidak boleh menggagalkan aksi yang memicunya.
 * Pola yang sama dengan rekap-notifications.ts.
 */

export async function sendToOwnerGroup(html: string): Promise<void> {
	try {
		if (!isTelegramConfigured()) return;
		const admin = createAdminClient();
		const { data } = await admin
			.from("telegram_settings")
			.select("group_chat_id")
			.eq("id", 1)
			.maybeSingle();
		const chatId = data?.group_chat_id as number | null;
		if (!chatId) return;
		await sendTelegramMessage(chatId, html);
	} catch (e) {
		console.error("[telegram/notify] send failed:", e);
	}
}

/** Booking baru dibuat → kabari grup owner (detail ala kartu event). */
export async function notifyTelegramBookingCreated(
	eventId: string,
): Promise<void> {
	try {
		const admin = createAdminClient();
		const { data: ev } = await admin
			.from("events")
			.select(
				`project_id, client_name, event_date, setup_time, start_time, end_time,
				session_segments, venue_name, venue_city, channel, event_category,
				grand_total, vendor_commission_mode, vendor_commission_amount,
				vendor_name, vendor_pic_name, vendor_contact,
				referrer_user_id, referrer_commission,
				pic_name, pic_wa, booker_name, unit_count,
				package:packages(name), backdrop:backdrops(name)`,
			)
			.eq("id", eventId)
			.maybeSingle();
		if (!ev) return;

		const hhmm = (t: string | null) => (t ? t.slice(0, 5) : null);
		const pkg = Array.isArray(ev.package) ? ev.package[0] : ev.package;
		const backdrop = Array.isArray(ev.backdrop) ? ev.backdrop[0] : ev.backdrop;

		// Kategori event — label dari master event_types, fallback ke code.
		let kategori: string | null = (ev.event_category as string) ?? null;
		if (kategori) {
			const { data: et } = await admin
				.from("event_types")
				.select("label")
				.eq("code", kategori)
				.maybeSingle();
			kategori = (et?.label as string) ?? kategori;
		}

		// Sumber booking — sebut NAMA-nya, bukan cuma channel-nya.
		const grand = Number(ev.grand_total ?? 0);
		let sumber: string;
		let moneyLine = `💰 ${rp(grand)}`;
		if (ev.channel === "vendor") {
			const pic = ev.vendor_pic_name
				? ` (PIC: ${tgEscape(ev.vendor_pic_name as string)}${ev.vendor_contact ? ` · ${tgEscape(ev.vendor_contact as string)}` : ""})`
				: "";
			sumber = `🤝 Via vendor <b>${tgEscape((ev.vendor_name as string) ?? "-")}</b>${pic}`;
			if (
				ev.vendor_commission_mode === "upfront_cut" &&
				Number(ev.vendor_commission_amount ?? 0) > 0
			) {
				// Potongan langsung: kas yang masuk ke Tetra = grand − potongan.
				const cut = Number(ev.vendor_commission_amount);
				moneyLine = `💰 ${rp(grand)} − potongan vendor ${rp(cut)} → Tetra terima <b>${rp(grand - cut)}</b>`;
			} else if (Number(ev.vendor_commission_amount ?? 0) > 0) {
				moneyLine = `💰 ${rp(grand)} (komisi vendor ${rp(Number(ev.vendor_commission_amount))} dibayar setelah event)`;
			}
		} else if (ev.channel === "relasi") {
			let nama = "-";
			if (ev.referrer_user_id) {
				const { data: u } = await admin
					.from("users")
					.select("full_name")
					.eq("id", ev.referrer_user_id)
					.maybeSingle();
				nama = (u?.full_name as string) ?? "-";
			}
			const komisi = Number(ev.referrer_commission ?? 0);
			sumber = `🤝 Via relasi <b>${tgEscape(nama)}</b>${komisi > 0 ? ` (komisi ${rp(komisi)})` : ""}`;
		} else {
			sumber = `🤝 Direct${ev.booker_name ? ` — booker ${tgEscape(ev.booker_name as string)}` : ""}`;
		}

		// Jadwal — dukung acara dengan jeda (multi-sesi).
		const segments = parseSegments(ev.session_segments);
		const jam = hasBreak(segments)
			? formatScheduleInline(
					ev.start_time as string | null,
					ev.end_time as string | null,
					segments,
				)
			: [
					hhmm(ev.start_time as string | null),
					hhmm(ev.end_time as string | null),
				]
					.filter(Boolean)
					.join("–");
		const setup = hhmm(ev.setup_time as string | null);
		const jadwal = [
			`📅 ${dateLabel(ev.event_date as string, true)}`,
			jam ? `⏰ ${tgEscape(jam)}${setup ? ` (setup ${setup})` : ""}` : null,
		]
			.filter(Boolean)
			.join(" · ");

		const tempat = [ev.venue_name, ev.venue_city]
			.filter(Boolean)
			.map((s) => tgEscape(s as string))
			.join(", ");
		const units = unitCountOf(ev);
		const paket = [
			pkg?.name ? `📦 ${tgEscape(withUnits(pkg.name as string, units))}` : null,
			backdrop?.name
				? `🖼 ${units > 1 ? "Spot 1: " : ""}${tgEscape(backdrop.name as string)}`
				: null,
		]
			.filter(Boolean)
			.join(" · ");
		const picVenue = ev.pic_name
			? `👤 PIC venue: ${tgEscape(ev.pic_name as string)}${ev.pic_wa ? ` · ${tgEscape(ev.pic_wa as string)}` : ""}`
			: null;

		const appUrl = process.env.NEXT_PUBLIC_APP_URL ?? "";
		await sendToOwnerGroup(
			[
				`🆕 <b>BOOKING BARU — ${tgEscape(ev.client_name as string)}</b>${kategori ? ` · ${tgEscape(kategori)}` : ""}`,
				jadwal,
				tempat ? `📍 ${tempat}` : null,
				paket || null,
				sumber,
				picVenue,
				moneyLine,
				...(appUrl ? [`\nDetail: ${appUrl}/operations/${ev.project_id}`] : []),
			]
				.filter(Boolean)
				.join("\n"),
		);
	} catch (e) {
		console.error("[telegram/notify] booking:", e);
	}
}

/**
 * Event diedit owner → ringkas perubahan penting ke grup owner.
 * `changeLines` sudah berupa baris HTML siap kirim (di-escape pemanggil) —
 * pemanggil yang tahu nilai lama vs baru; fungsi ini cuma membungkus header.
 */
export async function notifyTelegramEventUpdated(
	eventId: string,
	changeLines: string[],
): Promise<void> {
	try {
		if (changeLines.length === 0) return;
		const admin = createAdminClient();
		const { data: ev } = await admin
			.from("events")
			.select("project_id, client_name, event_date")
			.eq("id", eventId)
			.maybeSingle();
		if (!ev) return;
		const appUrl = process.env.NEXT_PUBLIC_APP_URL ?? "";
		await sendToOwnerGroup(
			[
				`✏️ <b>EVENT DIUBAH — ${tgEscape(ev.client_name as string)}</b> · ${dateLabel(ev.event_date as string, true)}`,
				...changeLines,
				...(appUrl ? [`\nDetail: ${appUrl}/operations/${ev.project_id}`] : []),
			].join("\n"),
		);
	} catch (e) {
		console.error("[telegram/notify] updated:", e);
	}
}

/**
 * Desain di-ACC → grup owner, LENGKAP dengan ukurannya.
 *
 * Ukuran ikut disebut supaya siapa pun di grup bisa menyanggah sebelum cetak
 * ("lho, klien minta 4R"). Ini pasangan dari reminder "desain belum ACC" di
 * digest pagi — begitu ACC masuk, alasan reminder itu hilang dan grup tahu
 * kenapa.
 */
export async function notifyTelegramDesignApproved(
	eventId: string,
	frameSize: string | null,
	approvedByName: string,
): Promise<void> {
	try {
		const admin = createAdminClient();
		const { data: ev } = await admin
			.from("events")
			.select(
				"project_id, client_name, event_date, is_migrated_legacy, package:packages(name)",
			)
			.eq("id", eventId)
			.maybeSingle();
		if (!ev || ev.is_migrated_legacy) return;
		const pkg = (Array.isArray(ev.package) ? ev.package[0] : ev.package) as {
			name: string;
		} | null;
		const appUrl = process.env.NEXT_PUBLIC_APP_URL ?? "";
		await sendToOwnerGroup(
			[
				`🎨 <b>DESAIN SIAP CETAK — ${tgEscape(ev.client_name as string)}</b> · ${dateLabel(ev.event_date as string, true)}`,
				`Di-ACC ${tgEscape(approvedByName)}${frameSize ? ` · ukuran <b>${tgEscape(frameSize)}</b>` : " · paket tanpa cetak frame"}`,
				...(pkg ? [`Paket: ${tgEscape(pkg.name)}`] : []),
				...(appUrl ? [`\nLihat: ${appUrl}/design/${ev.project_id}`] : []),
			].join("\n"),
		);
	} catch (e) {
		console.error("[telegram/notify] design approved:", e);
	}
}

/**
 * Susunan crew berubah (ditambah / dilepas / ganti peran) → grup owner.
 * `line` sudah di-escape pemanggil. Event legacy di-skip — backfill data
 * lama tidak perlu meramaikan grup.
 */
export async function notifyTelegramCrewChanged(
	eventId: string,
	line: string,
): Promise<void> {
	try {
		const admin = createAdminClient();
		const { data: ev } = await admin
			.from("events")
			.select("project_id, client_name, event_date, is_migrated_legacy")
			.eq("id", eventId)
			.maybeSingle();
		if (!ev || ev.is_migrated_legacy) return;
		const appUrl = process.env.NEXT_PUBLIC_APP_URL ?? "";
		await sendToOwnerGroup(
			[
				`👥 <b>CREW EVENT — ${tgEscape(ev.client_name as string)}</b> · ${dateLabel(ev.event_date as string, true)}`,
				line,
				...(appUrl
					? [`\nDetail: ${appUrl}/operations/${ev.project_id}/crew`]
					: []),
			].join("\n"),
		);
	} catch (e) {
		console.error("[telegram/notify] crew:", e);
	}
}

/** Pembayaran masuk (DP/cicilan/pelunasan) → grup owner. Event legacy di-skip. */
export async function notifyTelegramPaymentReceived(
	eventId: string,
	info: {
		typeLabel: string;
		amount: number;
		bankLabel: string | null;
		remaining: number;
	},
): Promise<void> {
	try {
		const admin = createAdminClient();
		const { data: ev } = await admin
			.from("events")
			.select("project_id, client_name, event_date, is_migrated_legacy")
			.eq("id", eventId)
			.maybeSingle();
		if (!ev || ev.is_migrated_legacy) return;
		const appUrl = process.env.NEXT_PUBLIC_APP_URL ?? "";
		await sendToOwnerGroup(
			[
				`💵 <b>PEMBAYARAN MASUK — ${tgEscape(ev.client_name as string)}</b> · ${dateLabel(ev.event_date as string, true)}`,
				`${info.typeLabel} <b>${rp(info.amount)}</b>${info.bankLabel ? ` → ${tgEscape(info.bankLabel)}` : ""}`,
				info.remaining <= 0
					? "✅ Tagihan LUNAS"
					: `Sisa tagihan: ${rp(info.remaining)}`,
				...(appUrl
					? [`\nDetail: ${appUrl}/operations/${ev.project_id}/payments`]
					: []),
			].join("\n"),
		);
	} catch (e) {
		console.error("[telegram/notify] payment:", e);
	}
}

/** Pembayaran di-reverse (salah catat dsb.) → grup owner. */
export async function notifyTelegramPaymentReversed(
	eventId: string,
	info: { amount: number; reason: string },
): Promise<void> {
	try {
		const admin = createAdminClient();
		const { data: ev } = await admin
			.from("events")
			.select("project_id, client_name, event_date, is_migrated_legacy")
			.eq("id", eventId)
			.maybeSingle();
		if (!ev || ev.is_migrated_legacy) return;
		const appUrl = process.env.NEXT_PUBLIC_APP_URL ?? "";
		await sendToOwnerGroup(
			[
				`↩️ <b>PEMBAYARAN DIBATALKAN — ${tgEscape(ev.client_name as string)}</b> · ${dateLabel(ev.event_date as string, true)}`,
				`${rp(info.amount)} di-reverse${info.reason ? ` — ${tgEscape(info.reason)}` : ""}`,
				...(appUrl
					? [`\nDetail: ${appUrl}/operations/${ev.project_id}/payments`]
					: []),
			].join("\n"),
		);
	} catch (e) {
		console.error("[telegram/notify] payment-reverse:", e);
	}
}

/**
 * Status event diubah manual (via Change status menu) → grup owner.
 * Event legacy di-skip — backfill data lama tidak perlu meramaikan grup.
 */
export async function notifyTelegramStatusChanged(
	eventId: string,
	oldStatus: string,
	newStatus: string,
	changedByName: string,
): Promise<void> {
	try {
		const admin = createAdminClient();
		const { data: ev } = await admin
			.from("events")
			.select("project_id, client_name, event_date, is_migrated_legacy")
			.eq("id", eventId)
			.maybeSingle();
		if (!ev || ev.is_migrated_legacy) return;

		const STATUS_LABELS: Record<string, string> = {
			upcoming: "Mendatang",
			in_progress: "Berlangsung",
			awaiting_settlement: "Menunggu Settle",
			completed: "Selesai",
			cancelled: "Dibatalkan",
		};
		const STATUS_EMOJI: Record<string, string> = {
			upcoming: "🟢",
			in_progress: "🔵",
			awaiting_settlement: "🟡",
			completed: "✅",
			cancelled: "❌",
		};
		const oldLabel = STATUS_LABELS[oldStatus] ?? oldStatus;
		const newLabel = STATUS_LABELS[newStatus] ?? newStatus;
		const emoji = STATUS_EMOJI[newStatus] ?? "🔄";

		const appUrl = process.env.NEXT_PUBLIC_APP_URL ?? "";
		await sendToOwnerGroup(
			[
				`${emoji} <b>STATUS DIUBAH — ${tgEscape(ev.client_name as string)}</b> · ${dateLabel(ev.event_date as string, true)}`,
				`${oldLabel} → <b>${newLabel}</b> · oleh ${tgEscape(changedByName)}`,
				...(appUrl ? [`\nDetail: ${appUrl}/operations/${ev.project_id}`] : []),
			].join("\n"),
		);
	} catch (e) {
		console.error("[telegram/notify] status-changed:", e);
	}
}

/**
 * Event dihapus (soft-delete) → grup owner. Dipanggil SETELAH delete sukses —
 * row masih ada (cuma deleted_at terisi) jadi tetap bisa di-fetch.
 */
export async function notifyTelegramEventDeleted(
	eventId: string,
	deletedByName: string,
): Promise<void> {
	try {
		const admin = createAdminClient();
		const { data: ev } = await admin
			.from("events")
			.select("client_name, event_date, grand_total, is_migrated_legacy")
			.eq("id", eventId)
			.maybeSingle();
		if (!ev || ev.is_migrated_legacy) return;
		await sendToOwnerGroup(
			[
				`🗑 <b>EVENT DIHAPUS — ${tgEscape(ev.client_name as string)}</b> · ${dateLabel(ev.event_date as string, true)}`,
				`Nilai booking ${rp(Number(ev.grand_total ?? 0))} · dihapus oleh ${tgEscape(deletedByName)}`,
			].join("\n"),
		);
	} catch (e) {
		console.error("[telegram/notify] deleted:", e);
	}
}

/**
 * Rekap crew masuk → owner diminta review. Menyertakan ringkasan biaya
 * lapangan terpilah (ditalangi crew vs dibayar owner) supaya owner tahu
 * kewajiban rembers-nya sebelum sempat membuka aplikasi.
 */
export async function notifyTelegramRekapSubmitted(
	eventId: string | string[],
	projectId: string,
	submittedByName: string,
	opts?: { isRevision?: boolean },
): Promise<void> {
	try {
		const isRevision = opts?.isRevision === true;
		// Rekap gabungan (DR-103): beberapa acara → SATU pesan.
		const ids = Array.isArray(eventId) ? eventId : [eventId];
		const admin = createAdminClient();
		const [{ data: evs }, { data: rks }] = await Promise.all([
			admin
				.from("events")
				.select("id, client_name, project_id, start_time")
				.in("id", ids),
			admin
				.from("crew_rekap")
				.select(
					`event_id, cetak_total, transport_cost, bensin_cost, toll_cost, parking_cost,
					konsumsi_cost, lainnya_items, expense_paid_by`,
				)
				.in("event_id", ids),
		]);
		const acara = (evs ?? []).sort((a, b) =>
			String(a.start_time ?? "").localeCompare(String(b.start_time ?? "")),
		);
		const nama = (id: string) =>
			(acara.find((e) => e.id === id)?.client_name as string) ?? "Event";

		// Pilah biaya lapangan per pembayar — cermin calculate_recap_opex.
		let crewFronted = 0;
		let ownerPaid = 0;
		for (const rk of rks ?? []) {
			const pb = (rk.expense_paid_by ?? {}) as Record<string, string>;
			const add = (amount: number, payer: string | undefined) => {
				const n = Number(amount) || 0;
				if (n <= 0) return;
				if (isOwnerPaid(payer)) ownerPaid += n;
				else crewFronted += n;
			};
			add(Number(rk.transport_cost), pb.transport);
			add(Number(rk.bensin_cost), pb.bensin);
			add(Number(rk.toll_cost), pb.toll);
			add(Number(rk.parking_cost), pb.parking);
			add(Number(rk.konsumsi_cost), pb.konsumsi);
			for (const it of (rk.lainnya_items ?? []) as Array<{
				amount?: number;
				paid_by?: string;
			}>) {
				add(Number(it?.amount), it?.paid_by);
			}
		}
		const gabung = ids.length > 1;
		const judul = gabung
			? `${acara.map((e) => tgEscape(e.client_name as string)).join(" + ")} (${ids.length} acara)`
			: tgEscape(nama(ids[0]));
		const cetak = gabung
			? acara.map((e) => {
					const c = (rks ?? []).find((r) => r.event_id === e.id)?.cetak_total;
					return `🖨 ${tgEscape(e.client_name as string)}: cetak ${c ?? 0}`;
				})
			: [
					(rks ?? [])[0]?.cetak_total
						? `🖨 Total cetak ${(rks ?? [])[0]?.cetak_total}`
						: null,
				];

		const appUrl = process.env.NEXT_PUBLIC_APP_URL ?? "";
		await sendToOwnerGroup(
			[
				isRevision
					? `✏️ <b>REKAP DIPERBARUI — ${judul}</b>`
					: `📥 <b>REKAP MASUK — ${judul}</b>`,
				isRevision
					? `${tgEscape(submittedByName)} memperbarui rekap yang tadi (bukan rekap baru). Angka di bawah sudah versi terbaru.`
					: gabung
						? `${tgEscape(submittedByName)} mengisi satu rekap untuk ${ids.length} acara hari itu — biaya jalan & uang jalan sudah dibagi rata ke tiap acara. Review & approve supaya bisa segera settlement.`
						: `${tgEscape(submittedByName)} sudah submit rekap. Review & approve supaya bisa segera settlement.`,
				...cetak,
				crewFronted > 0
					? `💸 Ditalangi crew (perlu rembers): <b>${rp(crewFronted)}</b>`
					: null,
				ownerPaid > 0 ? `✓ Dibayar owner: ${rp(ownerPaid)}` : null,
				...(appUrl
					? [`\nReview: ${appUrl}/operations/${projectId}/rekap`]
					: []),
			]
				.filter(Boolean)
				.join("\n"),
		);
	} catch (e) {
		console.error("[telegram/notify] rekap:", e);
	}
}

/** Event di-tutup buku → kabar profit ke grup owner (grup owner-only). */
/**
 * Event ditutup → laporan lengkap ke grup owner.
 *
 * Grup ini owner-only (crew tidak di dalamnya), jadi angka biaya & laba aman
 * ditampilkan. Sengaja detail: ini satu-satunya tempat owner yang tidak sedang
 * membuka aplikasi bisa tahu event ditutup dengan hasil seperti apa, uang apa
 * saja yang keluar hari itu, dan apakah masih ada yang perlu ditagih.
 */
export async function notifyTelegramEventSettled(
	eventId: string,
	projectId: string,
	result: {
		revenue_net: number;
		net_profit: number;
		margin_pct: number;
		is_loss: boolean;
	},
): Promise<void> {
	try {
		const admin = createAdminClient();
		const [
			{ data: ev },
			{ data: st },
			{ data: manualEntries },
			{ data: queueRows },
		] = await Promise.all([
			admin
				.from("events")
				.select(
					`client_name, event_date, remaining_balance, channel, is_compliment,
					package:packages(name)`,
				)
				.eq("id", eventId)
				.maybeSingle(),
			admin
				.from("event_settlements")
				.select(
					`hpp_total, opex_total, fee_lead, fee_asisten, fee_crew_c, fee_extra,
					transport_bbm, konsumsi, komisi_vendor, komisi_relasi,
					komisi_sales_direct, sinking_total, owner_pool_total,
					operating_cash_kept`,
				)
				.eq("event_id", eventId)
				.maybeSingle(),
			admin
				.from("journal_entries")
				.select("entry_type, total_amount")
				.eq("source_event_id", eventId)
				.eq("source_type", "manual")
				.eq("is_reversed", false),
			admin
				.from("event_settle_queue")
				.select(
					"kind, amount, category_id, note, direction, posted_ref, post_error",
				)
				.eq("event_id", eventId)
				.not("posted_at", "is", null),
		]);

		const pkg = Array.isArray(ev?.package) ? ev?.package[0] : ev?.package;
		const message = buildSettledReport({
			clientName: (ev?.client_name as string) ?? "Event",
			eventDate: (ev?.event_date as string | null) ?? null,
			packageName: (pkg?.name as string | null) ?? null,
			revenueNet: Number(result.revenue_net ?? 0),
			netProfit: Number(result.net_profit ?? 0),
			isLoss: Boolean(result.is_loss),
			isCompliment: Boolean(ev?.is_compliment),
			remainingBalance: Number(ev?.remaining_balance ?? 0),
			settlement: st
				? {
						hppTotal: Number(st.hpp_total ?? 0),
						opexTotal: Number(st.opex_total ?? 0),
						feeCrew:
							Number(st.fee_lead ?? 0) +
							Number(st.fee_asisten ?? 0) +
							Number(st.fee_crew_c ?? 0) +
							Number(st.fee_extra ?? 0),
						transportKonsumsi:
							Number(st.transport_bbm ?? 0) + Number(st.konsumsi ?? 0),
						komisi:
							Number(st.komisi_vendor ?? 0) +
							Number(st.komisi_relasi ?? 0) +
							Number(st.komisi_sales_direct ?? 0),
						sinkingTotal: Number(st.sinking_total ?? 0),
						ownerPoolTotal: Number(st.owner_pool_total ?? 0),
						operatingCash: Number(st.operating_cash_kept ?? 0),
					}
				: null,
			manualEntries: (manualEntries ?? []).map((e) => ({
				entryType: (e.entry_type as string) ?? "",
				amount: Number(e.total_amount ?? 0),
			})),
			postedQueue: (queueRows ?? []).map((q) => ({
				kind: (q.kind as string) ?? "",
				amount: Number(q.amount ?? 0),
				categoryId: (q.category_id as string | null) ?? null,
				note: (q.note as string | null) ?? null,
				direction: (q.direction as string | null) ?? null,
				postedRef: (q.posted_ref as string | null) ?? null,
				postError: (q.post_error as string | null) ?? null,
			})),
			detailUrl: process.env.NEXT_PUBLIC_APP_URL
				? `${process.env.NEXT_PUBLIC_APP_URL}/operations/${projectId}`
				: null,
		});

		await sendToOwnerGroup(message);
	} catch (e) {
		console.error("[telegram/notify] settled:", e);
	}
}
