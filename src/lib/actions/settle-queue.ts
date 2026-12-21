"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { payCommission } from "@/lib/actions/commissions";
import { payCrewFee } from "@/lib/actions/crew-fees";
import { recordQuickTransaction } from "@/lib/actions/journal-entries";
import { getCurrentUser } from "@/lib/auth/get-user";
import { todayWIB } from "@/lib/dates";
import { bagiRata } from "@/lib/events/transport-share";
import { formatRupiah } from "@/lib/format";
import { teksGabungan } from "@/lib/rekap/fee-sekalian";
import { TALANGAN_OWNER_COA } from "@/lib/rekap/uang-jalan";
import { saldoUangJalanDb } from "@/lib/rekap/uang-jalan-db";
import { createClient } from "@/lib/supabase/server";

/**
 * Antrian transaksi event yang baru dibukukan saat settle.
 *
 * Kartu-kartu di halaman rekap = tempat MENGISI (pengeluaran/pemasukan lain,
 * rencana bayar komisi sales, beserta buktinya). Jurnalnya lahir sekali jalan
 * saat "Konfirmasi settle" — sama seperti fee crew, yang angkanya diisi di
 * kartu tapi utangnya baru lahir di jurnal settlement.
 *
 * Alasannya bukan sekadar rapi: kalau tiap kartu langsung memposting jurnal,
 * satu event bisa punya jurnal setengah jadi (biaya sudah masuk buku, event-nya
 * belum ditutup / batal ditutup) dan angka "berapa untung event ini" tidak
 * pernah bisa dilihat utuh sebelum keputusan settle diambil.
 */

export type QueueKind =
	| "expense"
	| "commission_sales"
	| "crew_fee"
	| "commission_partner";

export type QueuedEntry = {
	id: string;
	kind: QueueKind;
	direction: "masuk" | "keluar" | null;
	categoryId: string | null;
	note: string | null;
	amount: number;
	accountCode: string;
	adminFee: number;
	proofUrl: string | null;
	postedAt: string | null;
	postError: string | null;
	/** Ditalangi owner ini (hutang, dilunasi nanti) — bukan dari rekening. */
	ownerId?: string | null;
	/** Dibuat otomatis dari biaya rekap "dibayar owner X" — ubah lewat rekap. */
	fromRekap?: boolean;
};

const ExpenseSchema = z.object({
	event_id: z.string().uuid(),
	project_id: z.string().trim().min(1).max(64),
	direction: z.enum(["masuk", "keluar"]),
	category_id: z.string().trim().min(1).max(40),
	amount: z.coerce.number().int().positive().max(500_000_000),
	// Wajib (Rama 15 Des 2026): "top up gopay kukuh" tanpa konteks ternyata
	// uang jalan yang sudah dicatat → dobel. Harus jelas untuk apa.
	note: z
		.string({ error: "Isi keterangan untuk apa" })
		.trim()
		.min(5, "Isi keterangan untuk apa (minimal 5 huruf)")
		.max(300),
	// Kode akun (1-101) ATAU sumber "uj:<uuid>" / "owner:<uuid>" (39–42 karakter).
	account_code: z.string().trim().min(2).max(60),
	proof_url: z.string().trim().max(2000).nullish(),
	// Biaya bersama beberapa event di hari yang sama (mis. sewa printer untuk 3
	// event Sabtu) — dibagi rata seperti sewa mobil (DR-069), satu baris/event.
	share_event_ids: z.array(z.string().uuid()).max(10).nullish(),
});

async function requireOwner() {
	const me = await getCurrentUser();
	if (!me) return null;
	if (me.profile.role !== "super_admin" && me.profile.role !== "owner") {
		return null;
	}
	return me;
}

export type QueueResponse =
	| {
			ok: true /** Event sudah settle → langsung dibukukan, tidak antre. */;
			posted?: boolean;
	  }
	| { ok: false; error: string };

/**
 * Antrean hanya diposting oleh settleEvent. Pengeluaran yang baru ketahuan
 * SESUDAH settle (crew lupa lapor) jadi langsung dibukukan di sini — kalau
 * tidak, barisnya diam di antrean selamanya & tidak pernah masuk buku.
 */
async function postIfSettled(
	// biome-ignore lint/suspicious/noExplicitAny: klien Supabase server.
	supabase: any,
	eventId: string,
	projectId: string,
): Promise<QueueResponse> {
	const { data: ev } = await supabase
		.from("events")
		.select("status")
		.eq("id", eventId)
		.maybeSingle();
	if (ev?.status !== "completed") return { ok: true };
	const res = await postSettleQueue(eventId, projectId);
	if (res && res.failed > 0)
		return {
			ok: false,
			error: `Tersimpan, tapi gagal dibukukan: ${res.errors.join("; ")}`,
		};
	return { ok: true, posted: true };
}

/**
 * Sumber dana "uang jalan" (DR-049): UI mengirim `uj:<user_id>`. Diterjemahkan
 * ke akun 1-320 + crew pemegangnya; jumlah tidak boleh melebihi uang jalan yang
 * masih dipegang crew itu (dikurangi yang sudah diantre).
 *
 * Sumber "dibayar owner dulu": UI mengirim `owner:<user_id>` → akun 2-310 +
 * owner-nya; dibukukan saat settle sebagai hutang Tetra ke owner itu.
 */
async function resolveUangJalan(
	supabase: Awaited<ReturnType<typeof createClient>>,
	eventId: string,
	accountCode: string,
	amount: number,
): Promise<
	| {
			ok: true;
			account_code: string;
			uj_user_id: string | null;
			owner_id?: string | null;
	  }
	| { ok: false; error: string }
> {
	if (accountCode.startsWith("owner:")) {
		const ownerId = accountCode.slice(6);
		if (!z.uuid().safeParse(ownerId).success)
			return { ok: false, error: "Owner tidak valid" };
		return {
			ok: true,
			account_code: TALANGAN_OWNER_COA,
			uj_user_id: null,
			owner_id: ownerId,
		};
	}
	if (!accountCode.startsWith("uj:"))
		return { ok: true, account_code: accountCode, uj_user_id: null };
	const userId = accountCode.slice(3);
	if (!z.uuid().safeParse(userId).success)
		return { ok: false, error: "Pemegang uang jalan tidak valid" };
	const [saldo, { data: pending }] = await Promise.all([
		saldoUangJalanDb(supabase, eventId, userId),
		supabase
			.from("event_settle_queue")
			.select("amount")
			.eq("event_id", eventId)
			.eq("uj_user_id", userId)
			.is("posted_at", null),
	]);
	const sisa =
		saldo - (pending ?? []).reduce((t, r) => t + Number(r.amount ?? 0), 0);
	if (amount > sisa)
		return {
			ok: false,
			error: `Uang jalan yang masih dipegang crew ini tinggal ${sisa.toLocaleString("id-ID")}.`,
		};
	return { ok: true, account_code: "1-320", uj_user_id: userId };
}

/** Antre satu pemasukan/pengeluaran lain untuk dibukukan saat settle. */
export async function queueEventExpense(input: {
	event_id: string;
	project_id: string;
	direction: "masuk" | "keluar";
	category_id: string;
	amount: number;
	note?: string | null;
	account_code: string;
	proof_url?: string | null;
	share_event_ids?: string[];
}): Promise<QueueResponse> {
	const me = await requireOwner();
	if (!me) return { ok: false, error: "Hanya owner yang bisa mengisi ini" };

	const parsed = ExpenseSchema.safeParse(input);
	if (!parsed.success) {
		return {
			ok: false,
			error: parsed.error.issues.map((i) => i.message).join("; "),
		};
	}
	const d = parsed.data;
	const supabase = await createClient();

	// Event yang menanggung biaya ini: event ini saja, atau dibagi rata dengan
	// event lain di hari yang sama. Sisa pembulatan jatuh ke event ini.
	let targets = [
		{ event_id: d.event_id, project_id: d.project_id, amount: d.amount },
	];
	let note = d.note;
	const shareIds = [...new Set(d.share_event_ids ?? [])].filter(
		(id) => id !== d.event_id,
	);
	if (shareIds.length > 0) {
		if (d.direction !== "keluar")
			return { ok: false, error: "Bagi rata hanya untuk uang keluar" };
		const { data: evs, error: evErr } = await supabase
			.from("events")
			.select("id, project_id, event_date, status, deleted_at")
			.in("id", [d.event_id, ...shareIds]);
		if (evErr) return { ok: false, error: evErr.message };
		const self = evs?.find((e) => e.id === d.event_id);
		const others = shareIds.map((id) => evs?.find((e) => e.id === id));
		if (
			!self ||
			others.some(
				(e) =>
					!e ||
					e.deleted_at ||
					e.status === "cancelled" ||
					e.event_date !== self.event_date,
			)
		)
			return {
				ok: false,
				error: "Hanya bisa dibagi dengan event aktif di hari yang sama",
			};
		const all = [self, ...others] as Array<{ id: string; project_id: string }>;
		const bagian = bagiRata(d.amount, all.length);
		targets = all.map((e, i) => ({
			event_id: e.id,
			project_id: e.project_id,
			amount: bagian[i],
		}));
		note =
			`${d.note} (dibagi ${all.length} event, total ${formatRupiah(d.amount)})`.slice(
				0,
				300,
			);
	}

	const rows = [];
	for (const t of targets) {
		const uj =
			d.direction === "keluar"
				? await resolveUangJalan(supabase, t.event_id, d.account_code, t.amount)
				: /^(uj|owner):/.test(d.account_code)
					? ({
							ok: false,
							error: "Uang jalan / hutang ke owner hanya untuk uang keluar",
						} as const)
					: ({
							ok: true,
							account_code: d.account_code,
							uj_user_id: null,
						} as const);
		if (!uj.ok) return uj;
		rows.push({
			uj_user_id: uj.uj_user_id,
			owner_id: "owner_id" in uj ? (uj.owner_id ?? null) : null,
			event_id: t.event_id,
			kind: "expense",
			direction: d.direction,
			category_id: d.category_id,
			note,
			amount: t.amount,
			account_code: uj.account_code,
			proof_url: d.proof_url ?? null,
			created_by: me.profile.id,
		});
	}
	const { error } = await supabase.from("event_settle_queue").insert(rows);
	if (error) return { ok: false, error: error.message };

	// Event yang sudah di-settle langsung dibukukan bagiannya.
	let late: QueueResponse = { ok: true };
	for (const [i, t] of targets.entries()) {
		const r = await postIfSettled(supabase, t.event_id, t.project_id);
		if (i === 0 || !r.ok) late = r;
		revalidatePath(`/operations/${t.project_id}/rekap`);
	}
	return late;
}

/** Antre beberapa pengeluaran sekaligus (mis. semua biaya dibayar owner). */
export async function queueEventExpensesBatch(input: {
	event_id: string;
	project_id: string;
	account_code: string;
	items: Array<{
		category_id: string;
		amount: number;
		note: string;
		proof_url?: string | null;
	}>;
}): Promise<
	{ ok: true; queued: number; posted?: boolean } | { ok: false; error: string }
> {
	const me = await requireOwner();
	if (!me) return { ok: false, error: "Hanya owner yang bisa mengisi ini" };

	const rows = input.items
		.filter((i) => Number(i.amount) > 0)
		.map((i) => ({
			event_id: input.event_id,
			kind: "expense" as const,
			direction: "keluar" as const,
			category_id: i.category_id,
			note: i.note?.slice(0, 300) ?? null,
			amount: Math.trunc(Number(i.amount)),
			account_code: input.account_code,
			proof_url: i.proof_url ?? null,
			created_by: me.profile.id,
		}));
	if (rows.length === 0) return { ok: true, queued: 0 };

	const supabase = await createClient();
	const uj = await resolveUangJalan(
		supabase,
		input.event_id,
		input.account_code,
		rows.reduce((t, r) => t + r.amount, 0),
	);
	if (!uj.ok) return uj;
	const { error } = await supabase.from("event_settle_queue").insert(
		rows.map((r) => ({
			...r,
			account_code: uj.account_code,
			uj_user_id: uj.uj_user_id,
			owner_id: uj.owner_id ?? null,
		})),
	);
	if (error) return { ok: false, error: error.message };

	const late = await postIfSettled(supabase, input.event_id, input.project_id);
	revalidatePath(`/operations/${input.project_id}/rekap`);
	return late.ok ? { ...late, queued: rows.length } : late;
}

/**
 * Rencana bayar komisi sales saat settle. Satu event maksimal satu rencana
 * aktif (unique index) — dipanggil ulang = mengganti yang lama.
 */
export async function queueSalesCommissionPayment(input: {
	event_id: string;
	project_id: string;
	amount: number;
	account_code: string;
	admin_fee?: number;
	proof_url?: string | null;
}): Promise<QueueResponse> {
	const me = await requireOwner();
	if (!me) return { ok: false, error: "Hanya owner yang bisa mengisi ini" };
	const amount = Math.trunc(Number(input.amount) || 0);
	if (amount <= 0) return { ok: false, error: "Nominal komisi belum diisi" };

	const supabase = await createClient();
	await supabase
		.from("event_settle_queue")
		.delete()
		.eq("event_id", input.event_id)
		.eq("kind", "commission_sales")
		.is("posted_at", null);

	const { error } = await supabase.from("event_settle_queue").insert({
		event_id: input.event_id,
		kind: "commission_sales",
		amount,
		account_code: input.account_code,
		admin_fee: Math.max(0, Math.trunc(Number(input.admin_fee) || 0)),
		proof_url: input.proof_url ?? null,
		created_by: me.profile.id,
	});
	if (error) return { ok: false, error: error.message };

	revalidatePath(`/operations/${input.project_id}/rekap`);
	return { ok: true };
}

/**
 * Rencana bayar fee crew saat settle: satu rekening untuk semua crew + biaya
 * admin bank PER TRANSFER (tiap crew = satu transfer). Satu rencana aktif per
 * event — dipanggil ulang = mengganti yang lama.
 */
export async function queueCrewFeePayment(input: {
	event_id: string;
	project_id: string;
	amount: number;
	account_code: string;
	admin_fee?: number;
}): Promise<QueueResponse> {
	const me = await requireOwner();
	if (!me) return { ok: false, error: "Hanya owner yang bisa mengisi ini" };
	const amount = Math.trunc(Number(input.amount) || 0);
	if (amount <= 0)
		return { ok: false, error: "Belum ada fee crew yang dibayar" };

	const supabase = await createClient();
	await supabase
		.from("event_settle_queue")
		.delete()
		.eq("event_id", input.event_id)
		.eq("kind", "crew_fee")
		.is("posted_at", null);

	const { error } = await supabase.from("event_settle_queue").insert({
		event_id: input.event_id,
		kind: "crew_fee",
		amount,
		account_code: input.account_code,
		admin_fee: Math.max(0, Math.trunc(Number(input.admin_fee) || 0)),
		created_by: me.profile.id,
	});
	if (error) return { ok: false, error: error.message };

	revalidatePath(`/operations/${input.project_id}/rekap`);
	return { ok: true };
}

/**
 * Rencana bayar komisi mitra (vendor/relasi) saat settle. Jenis komisinya
 * disimpan di category_id supaya posting tidak menebak ulang dari channel.
 */
export async function queuePartnerCommissionPayment(input: {
	event_id: string;
	project_id: string;
	kind: "vendor" | "relasi";
	amount: number;
	account_code: string;
	admin_fee?: number;
	proof_url?: string | null;
}): Promise<QueueResponse> {
	const me = await requireOwner();
	if (!me) return { ok: false, error: "Hanya owner yang bisa mengisi ini" };
	const amount = Math.trunc(Number(input.amount) || 0);
	if (amount <= 0) return { ok: false, error: "Nominal komisi belum diisi" };

	const supabase = await createClient();
	await supabase
		.from("event_settle_queue")
		.delete()
		.eq("event_id", input.event_id)
		.eq("kind", "commission_partner")
		.is("posted_at", null);

	const { error } = await supabase.from("event_settle_queue").insert({
		event_id: input.event_id,
		kind: "commission_partner",
		category_id: input.kind,
		amount,
		account_code: input.account_code,
		admin_fee: Math.max(0, Math.trunc(Number(input.admin_fee) || 0)),
		proof_url: input.proof_url ?? null,
		created_by: me.profile.id,
	});
	if (error) return { ok: false, error: error.message };

	revalidatePath(`/operations/${input.project_id}/rekap`);
	return { ok: true };
}

/** Lampirkan/ganti bukti pada baris antrian yang belum diposting. */
export async function attachQueuedProof(input: {
	id: string;
	project_id: string;
	proof_url: string | null;
}): Promise<QueueResponse> {
	const me = await requireOwner();
	if (!me) return { ok: false, error: "Hanya owner yang bisa mengubah ini" };

	const supabase = await createClient();
	const { error } = await supabase
		.from("event_settle_queue")
		.update({ proof_url: input.proof_url })
		.eq("id", input.id)
		.is("posted_at", null);
	if (error) return { ok: false, error: error.message };

	revalidatePath(`/operations/${input.project_id}/rekap`);
	return { ok: true };
}

/** Batalkan satu baris antrian (hanya yang belum diposting). */
export async function removeQueuedEntry(input: {
	id: string;
	project_id: string;
}): Promise<QueueResponse> {
	const me = await requireOwner();
	if (!me) return { ok: false, error: "Hanya owner yang bisa menghapus ini" };

	const supabase = await createClient();
	const { error } = await supabase
		.from("event_settle_queue")
		.delete()
		.eq("id", input.id)
		.is("posted_at", null);
	if (error) return { ok: false, error: error.message };

	revalidatePath(`/operations/${input.project_id}/rekap`);
	return { ok: true };
}

export type SettleQueueSummary = {
	posted: number;
	failed: number;
	errors: string[];
};

/**
 * Posting semua antrian event ini — dipanggil settleEvent SETELAH RPC settle
 * berhasil (kas benar-benar keluar sekarang, dan event sudah completed sehingga
 * pembayaran komisi masuk jalur pelunasan utang, bukan uang muka).
 *
 * Best-effort per baris: satu gagal (mis. saldo kurang) tidak membatalkan yang
 * lain & tidak membatalkan settle-nya. Kegagalan disimpan di post_error supaya
 * kelihatan di kartu dan bisa diulang manual.
 */
export async function postSettleQueue(
	eventId: string,
	projectId: string,
): Promise<SettleQueueSummary | undefined> {
	const supabase = await createClient();
	const { data: rows } = await supabase
		.from("event_settle_queue")
		.select(
			"id, kind, direction, category_id, note, amount, account_code, admin_fee, proof_url, uj_user_id, owner_id",
		)
		.eq("event_id", eventId)
		.is("posted_at", null)
		.order("created_at", { ascending: true });
	if (!rows || rows.length === 0) return undefined;

	const today = todayWIB();
	let posted = 0;
	let failed = 0;
	const errors: string[] = [];

	for (const row of rows) {
		let ok = false;
		let err: string | null = null;
		let ref: string | null = null;

		if (row.kind === "crew_fee") {
			// Fee crew dibayar per crew (tiap crew = satu transfer + satu biaya
			// admin). Yang dibayar dihitung ulang di sini dari data terakhir —
			// bukan dari snapshot amount — supaya perubahan fee menit terakhir ikut.
			const { data: assigns } = await supabase
				.from("crew_assignments")
				.select(
					"id, fee_amount, bonus_amount, reimbursement_amount, is_paid, payment_admin_fee, fee_gabungan",
				)
				.eq("event_id", eventId);
			let paidCount = 0;
			const failedNames: string[] = [];
			// Transfer gabungan (DR-072): satu transfer untuk beberapa event crew
			// itu (bisa lintas tanggal) — keterangan jurnal menyebut semua event-nya.
			const grupIds = [
				...new Set(
					(assigns ?? [])
						.map((a) => a.fee_gabungan as string | null)
						.filter((g): g is string => !!g),
				),
			];
			const grup = grupIds.length
				? ((
						await supabase
							.from("crew_assignments")
							.select(
								"id, event_id, is_paid, payment_admin_fee, fee_gabungan, event:events(project_id, client_name, event_date, start_time, status, deleted_at)",
							)
							.in("fee_gabungan", grupIds)
					).data ?? [])
				: [];
			const evOf = (m: (typeof grup)[number]) =>
				(Array.isArray(m.event) ? m.event[0] : m.event) as {
					project_id: string;
					client_name: string | null;
					event_date: string;
					start_time: string | null;
					status: string;
					deleted_at: string | null;
				};
			const teksOf = (g: string | null) =>
				g
					? teksGabungan(
							grup
								.filter((m) => m.fee_gabungan === g)
								.sort(
									(x, y) =>
										evOf(x).event_date.localeCompare(evOf(y).event_date) ||
										String(evOf(x).start_time ?? "").localeCompare(
											String(evOf(y).start_time ?? ""),
										),
								)
								.map((m) => evOf(m).client_name ?? "event"),
						)
					: undefined;
			for (const a of assigns ?? []) {
				const amt =
					Number(a.fee_amount ?? 0) +
					Number(a.bonus_amount ?? 0) +
					Number(a.reimbursement_amount ?? 0);
				if (a.is_paid || amt <= 0) continue;
				const r = await payCrewFee({
					assignment_id: a.id as string,
					project_id: projectId,
					bank_account_code: row.account_code as string,
					// Ongkos transfer per crew (beda bank tujuan) — row.admin_fee lama
					// dipakai sebagai fallback untuk rencana yang dibuat sebelum kolom
					// per-crew ada.
					admin_fee: Number(a.payment_admin_fee ?? row.admin_fee ?? 0),
					payment_date: today,
					gabungan: teksOf(a.fee_gabungan as string | null),
				});
				if (r.ok) paidCount += 1;
				else failedNames.push(r.error);
			}
			// Anggota grup di event lain yang SUDAH di-settle tapi belum dibayar
			// ikut dilunasi sekarang — uangnya sudah keluar dalam transfer yang sama.
			for (const m of grup) {
				const e = evOf(m);
				if (
					m.event_id === eventId ||
					m.is_paid ||
					e.deleted_at ||
					e.status !== "completed"
				)
					continue;
				const r = await payCrewFee({
					assignment_id: m.id as string,
					project_id: e.project_id,
					bank_account_code: row.account_code as string,
					admin_fee: Number(m.payment_admin_fee ?? 0),
					payment_date: today,
					gabungan: teksOf(m.fee_gabungan as string | null),
				});
				if (r.ok) paidCount += 1;
				else failedNames.push(`${e.client_name ?? "event"}: ${r.error}`);
			}
			ok = failedNames.length === 0;
			err = ok ? null : failedNames[0];
			ref = ok ? `${paidCount} transfer` : null;
		} else if (row.kind === "expense") {
			const fd = new FormData();
			fd.set("direction", (row.direction as string) ?? "keluar");
			fd.set("amount", String(row.amount));
			fd.set("entry_date", today);
			fd.set("account_code", row.account_code as string);
			fd.set("category_id", (row.category_id as string) ?? "operasional-lain");
			fd.set("event_id", eventId);
			if (row.note) fd.set("note", row.note as string);
			if (row.proof_url) fd.set("proof_url", row.proof_url as string);
			if (row.owner_id) fd.set("talangan_owner_id", row.owner_id as string);
			const res = await recordQuickTransaction(undefined, fd);
			ok = Boolean(res?.success);
			err = res?.success ? null : (res?.error ?? "Gagal mencatat transaksi");
			ref = res?.refId ?? null;
			// Dibayar pakai uang jalan → kurangi saldo yang dipegang crew.
			if (ok && row.uj_user_id && ref) {
				const { data: je } = await supabase
					.from("journal_entries")
					.select("id")
					.eq("ref_id", ref)
					.maybeSingle();
				await supabase.from("uang_jalan").insert({
					event_id: eventId,
					user_id: row.uj_user_id,
					kind: "pakai",
					amount: row.amount,
					account_code: "1-320",
					journal_id: je?.id ?? null,
					note: (row.note as string | null) ?? "Pengeluaran event",
				});
			}
		} else {
			const commissionKind =
				row.kind === "commission_partner"
					? ((row.category_id as "vendor" | "relasi" | null) ?? "vendor")
					: ("sales" as const);
			const res = await payCommission({
				event_id: eventId,
				project_id: projectId,
				kind: commissionKind,
				bank_account_code: row.account_code as string,
				admin_fee: Number(row.admin_fee ?? 0),
				payment_date: today,
				proof_url: (row.proof_url as string | null) ?? null,
			});
			ok = res.ok;
			err = res.ok ? null : res.error;
			ref = res.ok ? res.journalRef : null;
		}

		if (ok) {
			posted += 1;
			await supabase
				.from("event_settle_queue")
				.update({
					posted_at: new Date().toISOString(),
					posted_ref: ref,
					post_error: null,
				})
				.eq("id", row.id as string);
		} else {
			failed += 1;
			errors.push(
				`${
					row.kind === "expense"
						? (row.note ?? "Transaksi")
						: row.kind === "crew_fee"
							? "Fee crew"
							: row.kind === "commission_partner"
								? "Komisi mitra"
								: "Komisi sales"
				}: ${err}`,
			);
			await supabase
				.from("event_settle_queue")
				.update({ post_error: err })
				.eq("id", row.id as string);
		}
	}

	return { posted, failed, errors };
}
