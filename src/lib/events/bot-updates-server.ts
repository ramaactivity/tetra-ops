import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import type { BookingFormDefaults } from "@/components/booking/booking-form";
import { resolveOwnerActorId } from "@/lib/auth/owner-actor";
import type { InboxAddon, InboxData } from "@/lib/booking-inbox/core";
import { todayWIB } from "@/lib/dates";
import { isiDesainDariChat } from "@/lib/design/frame-design-server";
import { offerSendToOwner, ownerGroupChatId } from "@/lib/documents/approval";
import { isOwnerTg } from "@/lib/documents/approval-auth";
import { parseGrossUpRate } from "@/lib/documents/types";
import {
	BOOKING_EDIT_SELECT,
	bookingDefaultsFromEvent,
	bookingFormData,
} from "@/lib/events/booking-defaults";
import { formatDateID, formatRupiah as rp } from "@/lib/format";
import {
	isTelegramConfigured,
	sendTelegramMessage,
} from "@/lib/telegram/client";
import { tgEscape } from "@/lib/telegram/format";
import {
	applyAuto,
	asExtraPic,
	type BotCatalog,
	type BotKolom,
	type BotUpdateTap,
	botLabel,
	type PlannedRow,
	planKiriman,
	planRow,
} from "./bot-updates";

/**
 * Info dari chat klien → event yang sudah ada (I/O). Aturan per kolom di
 * bot-updates.ts. Semua penulisan event lewat updateBookingCore (inti Edit
 * booking) — invoice, dokumen, Booth ikut sinkron. Tidak pernah mengirim apa
 * pun ke klien.
 */

export type BotUpdateRow = {
	id: string;
	event_id: string;
	booking_inbox_id: string | null;
	kolom: BotKolom;
	nilai: string;
	nilai_lama: string | null;
	nilai_baru: string | null;
	kutipan: string | null;
	kiriman: InboxData;
	mode: "auto" | "usulan";
	status: "diterapkan" | "menunggu" | "diabaikan" | "gagal";
	catatan: string | null;
	created_at: string;
	diputuskan_at: string | null;
};

const updateBookingCore: typeof import("@/lib/actions/bookings").updateBookingCore =
	async (...a) =>
		(await import("@/lib/actions/bookings")).updateBookingCore(...a);

const appUrl = () => (process.env.NEXT_PUBLIC_APP_URL ?? "").replace(/\/$/, "");
export const editUrl = (projectId: string, updateId: string) =>
	`/operations/${projectId}/edit?usulan=${updateId}`;

type Ctx = {
	ev: Record<string, unknown> & {
		id: string;
		project_id: string;
		client_name: string;
		grand_total: number;
	};
	cur: BookingFormDefaults;
	cat: BotCatalog;
};

/** Event + katalog untuk merencanakan/menerapkan. null = event tidak bisa diubah lagi. */
async function loadCtx(
	admin: SupabaseClient,
	eventId: string,
): Promise<Ctx | { error: string }> {
	const { data: ev, error } = await admin
		.from("events")
		.select(`${BOOKING_EDIT_SELECT}, status, deleted_at, grand_total`)
		.eq("id", eventId)
		.maybeSingle();
	if (error) return { error: `Gagal membaca event: ${error.message}` };
	if (!ev || ev.deleted_at || ev.status === "cancelled")
		return { error: "Event sudah dihapus atau dibatalkan." };
	if (ev.status === "completed")
		return { error: "Event sudah selesai — tidak diubah dari chat." };
	const [settled, pkgs, addons, cfg, bds] = await Promise.all([
		admin
			.from("event_settlements")
			.select("id")
			.eq("event_id", eventId)
			.maybeSingle(),
		admin
			.from("packages")
			.select(
				"id, name, category, frame_size, duration_hours, base_price, is_active, deleted_at",
			)
			.eq("category", ev.service_type),
		admin.from("addons").select("id, name, price, is_active, deleted_at"),
		admin
			.from("system_config")
			.select("value")
			.eq("key", "tax.default_grossup_rate_pct")
			.maybeSingle(),
		admin.from("backdrops").select("id, code, name"),
	]);
	if (settled.data)
		return { error: "Event sudah di-settle — tidak diubah dari chat." };
	const bad = pkgs.error ?? addons.error ?? bds.error;
	if (bad) return { error: `Gagal membaca pricelist: ${bad.message}` };
	const cur = bookingDefaultsFromEvent(ev);
	const onEvent = new Set((cur.addons ?? []).map((a) => a.addon_id));
	return {
		ev: ev as Ctx["ev"],
		cur,
		cat: {
			packages: (pkgs.data ?? []).map((p) => ({
				id: p.id,
				name: p.name,
				category: p.category,
				frame_size: p.frame_size,
				duration_hours: Number(p.duration_hours),
				base_price: Number(p.base_price),
				active: p.is_active === true && !p.deleted_at,
			})),
			addons: (addons.data ?? [])
				.filter((a) => (a.is_active && !a.deleted_at) || onEvent.has(a.id))
				.map((a) => ({ id: a.id, name: a.name, price: Number(a.price) })),
			grossupRate: parseGrossUpRate(cfg.data?.value),
			backdrops: bds.data ?? [],
		},
	};
}

const formErrors = (errors: Record<string, string[] | undefined>) =>
	Object.values(errors).flat().filter(Boolean).join("; ");

export type BotUpdateSummary = {
	diisi: BotKolom[];
	usulan: BotKolom[];
	sama: BotKolom[];
	peringatan?: string;
};

/**
 * Kiriman bot untuk event yang sudah ada: AUTO langsung diisi (satu simpan),
 * USULAN menunggu owner. Satu kabar Telegram per kiriman. Gagal baca event →
 * tidak ada yang ditulis, alasannya dikembalikan ke bot.
 */
export async function processBotUpdates(
	admin: SupabaseClient,
	q: {
		eventId: string;
		inboxId: string | null;
		kiriman: InboxData;
		kutipan?: Record<string, string> | null;
		addons?: InboxAddon[];
		hanyaUsulan?: boolean;
	},
): Promise<BotUpdateSummary> {
	const ctx = await loadCtx(admin, q.eventId);
	if ("error" in ctx)
		return { diisi: [], usulan: [], sama: [], peringatan: ctx.error };
	const { data: prev, error: prevErr } = await admin
		.from("event_bot_updates")
		.select("kolom, nilai")
		.eq("event_id", q.eventId);
	if (prevErr) throw new Error(`event_bot_updates: ${prevErr.message}`);
	const seen = new Set((prev ?? []).map((r) => `${r.kolom}\u0000${r.nilai}`));
	// Desain frame (DR-088): kunci frame masuk design_requests, bukan catatan crew.
	const desain = await isiDesainDariChat(
		q.eventId,
		q.kiriman,
		(ctx.ev.frame_size as string | null) ?? null,
		formatDateID(todayWIB()),
	).catch((e) => {
		console.error("[bot-updates] desain frame:", e);
		return { ditangani: [] as string[], peringatan: null };
	});
	const kiriman = Object.fromEntries(
		Object.entries(q.kiriman).filter(([k]) => !desain.ditangani.includes(k)),
	) as InboxData;
	const tambah = (s: BotUpdateSummary): BotUpdateSummary => ({
		...s,
		diisi: [...s.diisi, ...(desain.ditangani as BotKolom[])],
		...(desain.peringatan
			? {
					peringatan: [s.peringatan, desain.peringatan]
						.filter(Boolean)
						.join(" · "),
				}
			: {}),
	});
	const { rows, sama } = planKiriman(
		kiriman,
		ctx.cur,
		ctx.cat,
		seen,
		q.addons,
		q.hanyaUsulan,
	);
	if (!rows.length) return tambah({ diisi: [], usulan: [], sama });

	// AUTO: satu simpan lewat inti Edit booking. Gagal → jadi usulan (owner
	// tetap bisa memutuskan), alasannya dicatat.
	let autoErr: string | null = null;
	if (rows.some((r) => r.mode === "auto")) {
		const res = await updateBookingCore(
			admin as never,
			q.eventId,
			bookingFormData(applyAuto(ctx.cur, rows, formatDateID(todayWIB()))),
			{ silent: true },
		);
		if (!res.ok) {
			autoErr = formErrors(res.errors) || "Gagal menyimpan";
			console.error("[bot-updates] isi otomatis:", autoErr);
		}
	}
	const insert = rows.map((r) => {
		const p = r.plan;
		const failed = r.mode === "auto" && autoErr;
		return {
			event_id: q.eventId,
			booking_inbox_id: q.inboxId,
			kolom: r.kolom,
			nilai: r.nilai,
			nilai_lama: p.kind === "note" ? null : p.lama || null,
			nilai_baru: p.kind === "note" ? r.nilai : p.baru,
			kutipan: (r.kutipan ?? q.kutipan?.[r.kolom])?.slice(0, 500) || null,
			kiriman: q.kiriman,
			mode: r.mode,
			status:
				r.mode === "usulan"
					? "menunggu"
					: failed
						? p.kind === "note"
							? "gagal"
							: "menunggu"
						: "diterapkan",
			catatan: failed
				? `Gagal diisi otomatis: ${autoErr}`
				: p.kind !== "note"
					? (p.catatan ?? null)
					: null,
			diputuskan_at:
				r.mode === "auto" && !failed ? new Date().toISOString() : null,
		};
	});
	const { data: saved, error } = await admin
		.from("event_bot_updates")
		.insert(insert)
		.select("*");
	if (error) throw new Error(`event_bot_updates: ${error.message}`);
	const out = (saved ?? []) as BotUpdateRow[];
	await kabarOwner(admin, ctx, rows, out, autoErr).catch((e) =>
		console.error("[bot-updates] kabar owner:", e),
	);
	return tambah({
		diisi: out.filter((r) => r.status === "diterapkan").map((r) => r.kolom),
		usulan: out.filter((r) => r.status === "menunggu").map((r) => r.kolom),
		sama,
		...(autoErr ? { peringatan: `Isi otomatis gagal: ${autoErr}` } : {}),
	});
}

type Btn = { text: string; callback_data?: string; url?: string };

/** Satu pesan per kiriman: yang sudah diisi + yang perlu keputusan (tombol). */
async function kabarOwner(
	admin: SupabaseClient,
	ctx: Ctx,
	rows: PlannedRow[],
	saved: BotUpdateRow[],
	autoErr: string | null,
) {
	if (!isTelegramConfigured()) return;
	const { chatId } = await ownerGroupChatId(admin);
	if (!chatId) return;
	const app = appUrl();
	const label = botLabel;
	const done = saved.filter((r) => r.status === "diterapkan");
	const wait = saved.filter((r) => r.status === "menunggu");
	const lines = [
		`💬 <b>Info baru dari chat klien</b> — ${tgEscape(ctx.ev.client_name)} (${ctx.ev.project_id})`,
	];
	if (done.length) {
		lines.push("", "Sudah diisi otomatis:");
		for (const r of done)
			lines.push(`• ${label(r.kolom)}: ${tgEscape(r.nilai_baru ?? r.nilai)}`);
	}
	if (autoErr) lines.push("", `⚠️ Gagal mengisi otomatis: ${tgEscape(autoErr)}`);
	const kb: Btn[][] = [];
	if (wait.length) {
		lines.push("", "Perlu keputusan:");
		for (const r of wait) {
			const plan = rows.find(
				(x) => x.kolom === r.kolom && x.nilai === r.nilai,
			)?.plan;
			const arah = r.nilai_lama
				? `${tgEscape(r.nilai_lama)} → ${tgEscape(r.nilai_baru ?? r.nilai)}`
				: tgEscape(r.nilai_baru ?? r.nilai);
			lines.push(`• <b>${label(r.kolom)}</b>: ${arah}`);
			if (r.kutipan) lines.push(`   <i>“${tgEscape(r.kutipan)}”</i>`);
			if (r.catatan) lines.push(`   ⚠️ ${tgEscape(r.catatan)}`);
			const row: Btn[] =
				plan && plan.kind !== "edit"
					? [{ text: `✅ ${label(r.kolom)}`, callback_data: `bu:t:${r.id}` }]
					: app.startsWith("https://")
						? [
								{
									text: `✏️ ${label(r.kolom)} di app`,
									url: `${app}${editUrl(ctx.ev.project_id, r.id)}`,
								},
							]
						: [];
			if (r.kolom === "pic" && plan?.kind === "set")
				row.push({
					text: "➕ Jadikan cadangan",
					callback_data: `bu:c:${r.id}`,
				});
			row.push({ text: "Abaikan", callback_data: `bu:x:${r.id}` });
			kb.push(row);
		}
	}
	if (app.startsWith("https://"))
		kb.push([
			{ text: "Buka event", url: `${app}/operations/${ctx.ev.project_id}` },
		]);
	await sendTelegramMessage(chatId, lines.join("\n"), {
		replyMarkup: kb as never,
	});
}

export type DecideResult =
	| { ok: true; pesan: string }
	| { ok: false; error: string; editUrl?: string };

async function loadRow(admin: SupabaseClient, id: string) {
	const { data, error } = await admin
		.from("event_bot_updates")
		.select("*")
		.eq("id", id)
		.maybeSingle();
	if (error) throw new Error(`event_bot_updates: ${error.message}`);
	return data as BotUpdateRow | null;
}

async function mark(
	admin: SupabaseClient,
	id: string,
	status: BotUpdateRow["status"],
	actorId: string | null,
	catatan?: string,
) {
	const { error } = await admin
		.from("event_bot_updates")
		.update({
			status,
			diputuskan_at: new Date().toISOString(),
			diputuskan_oleh: actorId,
			...(catatan ? { catatan } : {}),
		})
		.eq("id", id)
		.eq("status", "menunggu");
	if (error) throw new Error(`event_bot_updates: ${error.message}`);
}

/**
 * Owner menyetujui usulan (app atau tombol Telegram). Direncanakan ulang dari
 * isi event SEKARANG — usulan lama tidak menimpa perubahan yang lebih baru.
 * `cadangan` = PIC usulan jadi PIC cadangan, PIC utama tetap.
 */
export async function terapkanCore(
	admin: SupabaseClient,
	id: string,
	actorId: string,
	action: "terapkan" | "cadangan" = "terapkan",
): Promise<DecideResult> {
	const r = await loadRow(admin, id);
	if (!r) return { ok: false, error: "Usulan tidak ditemukan." };
	if (r.status !== "menunggu")
		return { ok: false, error: `Usulan ini sudah ${r.status}.` };
	const ctx = await loadCtx(admin, r.event_id);
	if ("error" in ctx) return { ok: false, error: ctx.error };
	const plan = planRow(r.kolom, r.nilai, ctx.cur, ctx.cat, r.kiriman);
	const label = botLabel(r.kolom);
	if (plan.kind === "skip") {
		await mark(admin, id, "diterapkan", actorId, "Isi event sudah sama.");
		return { ok: true, pesan: `${label} di event sudah sesuai.` };
	}
	if (plan.kind === "edit")
		return {
			ok: false,
			error: `${label} diubah lewat Edit booking (cek bentrok jadwal di sana).`,
			editUrl: editUrl(ctx.ev.project_id, id),
		};
	// Catatan crew yang jadi usulan (pengirim WO/vendor) → ditambahkan ke catatan.
	const patch =
		plan.kind === "note"
			? {
					crew_notes: applyAuto(
						ctx.cur,
						[{ kolom: r.kolom, nilai: r.nilai, plan, mode: "auto" }],
						formatDateID(todayWIB()),
					).crew_notes,
				}
			: action === "cadangan"
				? asExtraPic(ctx.cur, plan.patch)
				: plan.patch;
	if (!patch)
		return { ok: false, error: "Tidak ada PIC untuk dijadikan cadangan." };
	const res = await updateBookingCore(
		admin as never,
		r.event_id,
		bookingFormData({ ...ctx.cur, ...patch }),
	);
	if (!res.ok)
		return {
			ok: false,
			error: formErrors(res.errors) || "Gagal menyimpan",
			editUrl: editUrl(ctx.ev.project_id, id),
		};
	await mark(admin, id, "diterapkan", actorId);
	// Angka berubah → invoice aktif (nomor sama) ditawarkan ke owner, sama
	// dengan revisi_event. Tidak pernah dikirim otomatis ke klien.
	let tambahan = "";
	if (res.after.grand_total !== res.before.grand_total) {
		const { data: inv } = await admin
			.from("documents")
			.select("id, doc_number")
			.eq("event_id", r.event_id)
			.eq("doc_type", "invoice")
			.neq("status", "void")
			.order("created_at", { ascending: false })
			.limit(1)
			.maybeSingle();
		tambahan = ` Total ${rp(res.before.grand_total)} → ${rp(res.after.grand_total)}.`;
		if (inv) {
			await offerSendToOwner(admin, {
				documentIds: [inv.id as string],
				headerHtml: `✏️ <b>${tgEscape(ctx.ev.client_name)}</b> diubah dari chat klien (${tgEscape(label)}).\nInvoice <b>${inv.doc_number}</b> diperbarui (nomor sama). Kirim ke klien?`,
			});
			tambahan += ` Invoice ${inv.doc_number} ditawarkan untuk dikirim ulang.`;
		}
	}
	return {
		ok: true,
		pesan: `${action === "cadangan" ? "PIC cadangan ditambah" : `${label} diterapkan`}.${tambahan}`,
	};
}

export async function abaikanCore(
	admin: SupabaseClient,
	id: string,
	actorId: string,
): Promise<DecideResult> {
	const r = await loadRow(admin, id);
	if (!r) return { ok: false, error: "Usulan tidak ditemukan." };
	if (r.status !== "menunggu")
		return { ok: false, error: `Usulan ini sudah ${r.status}.` };
	await mark(admin, id, "diabaikan", actorId);
	return { ok: true, pesan: `${botLabel(r.kolom)} diabaikan.` };
}

/** Tombol kartu Telegram (bu:t|c|x) — hanya owner terdaftar. */
export async function handleBotUpdateTap(
	admin: SupabaseClient,
	tap: { action: BotUpdateTap; id: string },
	fromId: number | null,
): Promise<{ reply: string }> {
	const { ownerIds } = await ownerGroupChatId(admin);
	if (!isOwnerTg(fromId, ownerIds))
		return { reply: "Hanya owner terdaftar yang bisa memutuskan." };
	const actor = await resolveOwnerActorId(admin);
	if (!actor) return { reply: "❌ Akun owner pelaku tidak ditemukan." };
	const r =
		tap.action === "abaikan"
			? await abaikanCore(admin, tap.id, actor)
			: await terapkanCore(admin, tap.id, actor, tap.action);
	if (r.ok) return { reply: `✅ ${r.pesan}` };
	const app = appUrl();
	return {
		reply: `❌ ${r.error}${r.editUrl && app ? `\n${app}${r.editUrl}` : ""}`,
	};
}

/**
 * Untuk panel di halaman event/Booking Masuk: yang menunggu + riwayat terbaru.
 * Usulan yang isinya sudah sama dengan event (owner mengubah lewat Edit
 * booking) otomatis ditandai diterapkan. `langsung` = bisa sekali klik
 * (selain itu dibuka di Edit booking).
 */
export async function loadBotUpdates(
	supabase: SupabaseClient,
	eventId: string,
): Promise<Array<BotUpdateRow & { langsung: boolean }>> {
	const { data, error } = await supabase
		.from("event_bot_updates")
		.select("*")
		.eq("event_id", eventId)
		.order("created_at", { ascending: false })
		.limit(40);
	if (error) throw new Error(`event_bot_updates: ${error.message}`);
	const rows = ((data ?? []) as BotUpdateRow[]).map((r) => ({
		...r,
		langsung: false,
	}));
	const wait = rows.filter((r) => r.status === "menunggu");
	if (!wait.length) return rows;
	const ctx = await loadCtx(supabase, eventId);
	if ("error" in ctx) return rows;
	for (const r of wait) {
		const plan = planRow(r.kolom, r.nilai, ctx.cur, ctx.cat, r.kiriman);
		if (plan.kind === "skip") {
			await mark(supabase, r.id, "diterapkan", null, "Sudah diubah di event.");
			r.status = "diterapkan";
		} else r.langsung = plan.kind !== "edit";
	}
	return rows;
}

/** Isian Edit booking dengan usulan diterapkan (tombol "di app"). null = tidak berlaku. */
export async function editDefaultsWithUsulan(
	admin: SupabaseClient,
	eventId: string,
	cur: BookingFormDefaults,
	updateId: string,
): Promise<{
	defaults: BookingFormDefaults;
	label: string;
	baru: string;
} | null> {
	const r = await loadRow(admin, updateId);
	if (!r || r.event_id !== eventId || r.status !== "menunggu") return null;
	const ctx = await loadCtx(admin, eventId);
	if ("error" in ctx) return null;
	const plan = planRow(r.kolom, r.nilai, cur, ctx.cat, r.kiriman);
	if (plan.kind !== "set" && plan.kind !== "edit") return null;
	return {
		defaults: { ...cur, ...plan.patch },
		label: botLabel(r.kolom),
		baru: plan.baru,
	};
}
