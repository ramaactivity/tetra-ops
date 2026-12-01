import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { potongFee, potongPraSettle } from "@/lib/rekap/uang-jalan";
import { saldoUangJalanDb } from "@/lib/rekap/uang-jalan-db";
import { loadUangJalanPanel } from "@/lib/rekap/uang-jalan-panel-data";

/**
 * Fee crew baru boleh dibayar kalau sudah ter-akrual ke 2-100 Hutang Crew:
 * event di-settle DI BUKU SEKARANG (punya settlement, closed_at ≥ finance
 * cutoff, belum di-reopen). Event lama pre-cutoff tidak punya akrual 2-100 —
 * Dr 2-100 di sana bikin Hutang Crew minus + rawan dobel bayar.
 * Mengembalikan alasan penolakan, atau null kalau boleh.
 */
export async function alasanBelumBisaBayar(
	db: SupabaseClient,
	eventId: string,
): Promise<string | null> {
	const [{ data: ev }, { data: cutoffCfg }, { data: settlement }] =
		await Promise.all([
			db.from("events").select("status").eq("id", eventId).maybeSingle(),
			db
				.from("system_config")
				.select("value")
				.eq("key", "finance_cutoff_date")
				.maybeSingle(),
			db
				.from("event_settlements")
				.select("closed_at, is_reopened")
				.eq("event_id", eventId)
				.maybeSingle(),
		]);
	if (!ev || ev.status !== "completed")
		return "Settle event ini dulu sebelum bayar fee crew.";
	const cutoff =
		typeof cutoffCfg?.value === "string" && cutoffCfg.value.length > 0
			? cutoffCfg.value
			: null;
	const closedDay =
		typeof settlement?.closed_at === "string"
			? settlement.closed_at.slice(0, 10)
			: null;
	if (!closedDay || settlement?.is_reopened || (cutoff && closedDay < cutoff))
		return "Fee crew event ini belum tercatat sebagai Hutang Crew di pembukuan sekarang (event lama / pre-cutoff / sudah di-reopen). Tidak bisa dibayar dari sini.";
	return null;
}

/** Fee + bonus + reimbursement, dan potongan sisa uang jalan crew di event itu. */
export async function hitungBayarFee(
	db: SupabaseClient,
	a: {
		event_id: string;
		user_id: string;
		fee_amount: number | string | null;
		bonus_amount: number | string | null;
		reimbursement_amount: number | string | null;
	},
) {
	const total =
		Number(a.fee_amount ?? 0) +
		Number(a.bonus_amount ?? 0) +
		Number(a.reimbursement_amount ?? 0);
	const { data: rk } = await db
		.from("crew_rekap")
		.select("uj_sisa")
		.eq("event_id", a.event_id)
		.maybeSingle();
	const potong = potongFee({
		saldo: await saldoUangJalanDb(db, a.event_id, a.user_id),
		total,
		reimbursement: Number(a.reimbursement_amount ?? 0),
		sisa: (rk?.uj_sisa as "potong_fee" | "kembalikan" | null) ?? null,
	});
	return { total, potong };
}

export type FeeSekalian = {
	assignmentId: string;
	projectId: string;
	eventName: string;
	fee: number;
	bonus: number;
	reimburse: number;
	total: number;
	potong: number;
	/** Bagian biaya admin event itu (payment_admin_fee). */
	admin: number;
	/** Grup transfer gabungan (crew_assignments.fee_gabungan). */
	gabungan: string | null;
	/**
	 * Sisa uang jalan yang bisa dipotong (event belum di-settle) — supaya fee
	 * yang diubah owner di kartu langsung terhitung ulang potongannya.
	 * null = event sudah di-settle (fee tidak bisa diubah dari kartu lain).
	 */
	sisaUj: number | null;
	/** null = siap dibayar; selain itu alasan (mis. belum di-settle). */
	alasan: string | null;
};

/**
 * Fee crew yang SAMA di event lain pada hari yang sama, belum dibayar —
 * pilihan "Bayar sekalian" (satu transfer per crew per hari). Per user_id.
 */
export async function loadFeeSekalian(
	db: SupabaseClient,
	eventId: string,
	eventDate: string,
	userIds: string[],
): Promise<Record<string, FeeSekalian[]>> {
	if (userIds.length === 0) return {};
	const { data: lain } = await db
		.from("events")
		.select("id, project_id, client_name, start_time, status")
		.eq("event_date", eventDate)
		.neq("id", eventId)
		.is("deleted_at", null)
		.neq("status", "cancelled")
		.order("start_time");
	if (!lain?.length) return {};
	const { data: tugas } = await db
		.from("crew_assignments")
		.select(
			"id, event_id, user_id, fee_amount, bonus_amount, reimbursement_amount, payment_admin_fee, fee_gabungan",
		)
		.in(
			"event_id",
			lain.map((e) => e.id as string),
		)
		.in("user_id", userIds)
		.eq("is_paid", false);
	const out: Record<string, FeeSekalian[]> = {};
	const alasanCache = new Map<string, string | null>();
	for (const e of lain) {
		for (const a of (tugas ?? []).filter((t) => t.event_id === e.id)) {
			if (!alasanCache.has(e.id as string))
				alasanCache.set(
					e.id as string,
					await alasanBelumBisaBayar(db, e.id as string),
				);
			const src = {
				event_id: a.event_id as string,
				user_id: a.user_id as string,
				fee_amount: a.fee_amount,
				bonus_amount: a.bonus_amount,
				reimbursement_amount: a.reimbursement_amount,
			};
			const { total, potong, sisaUj } =
				e.status === "completed"
					? { ...(await hitungBayarFee(db, src)), sisaUj: null }
					: await pratinjauBayarFee(db, src);
			if (total <= 0) continue;
			const u = a.user_id as string;
			out[u] = out[u] ?? [];
			out[u].push({
				assignmentId: a.id as string,
				projectId: e.project_id as string,
				eventName: (e.client_name as string | null) ?? "Event",
				fee: Number(a.fee_amount ?? 0),
				bonus: Number(a.bonus_amount ?? 0),
				reimburse: Number(a.reimbursement_amount ?? 0),
				admin: Number(a.payment_admin_fee ?? 0),
				gabungan: (a.fee_gabungan as string | null) ?? null,
				sisaUj,
				total,
				potong,
				alasan: alasanCache.get(e.id as string) ?? null,
			});
		}
	}
	return out;
}

/** Keterangan jurnal transfer gabungan — sama di bayar sekalian & saat settle. */
export const teksGabungan = (namaEvent: string[]) =>
	`transfer gabungan ${namaEvent.length} event: ${namaEvent.join(" + ")}`;

/**
 * Sebelum settle: biaya lapangan yang dibayar pakai uang jalan belum jadi
 * reimbursement (baru disinkron saat settle), jadi potongannya = SISA uang
 * jalan (sama dengan panel uang jalan), bukan seluruh saldo. Hasil akhirnya
 * sama dengan yang dibayar saat settle: fee + reimburse − saldo = fee − sisa.
 */
export async function pratinjauBayarFee(
	db: SupabaseClient,
	a: Parameters<typeof hitungBayarFee>[1],
) {
	const total =
		Number(a.fee_amount ?? 0) +
		Number(a.bonus_amount ?? 0) +
		Number(a.reimbursement_amount ?? 0);
	const [uj, { data: rk }] = await Promise.all([
		loadUangJalanPanel(db, a.event_id, { tanpaKas: true }),
		db
			.from("crew_rekap")
			.select("uj_sisa")
			.eq("event_id", a.event_id)
			.maybeSingle(),
	]);
	const mode = rk?.uj_sisa ?? null;
	return {
		total,
		potong: potongPraSettle(uj.sisaUangJalan(a.user_id), total, mode),
		// Crew mengembalikan sisa → tidak ada yang dipotong dari fee.
		sisaUj:
			mode === "kembalikan" ? 0 : Math.max(0, uj.sisaUangJalan(a.user_id)),
	};
}
