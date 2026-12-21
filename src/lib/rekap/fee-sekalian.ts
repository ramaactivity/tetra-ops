import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { todayWIB } from "@/lib/dates";
import {
	type AssignmentReimb,
	rencanaReimbursement,
} from "@/lib/rekap/reimbursement";
import { potongFee, potongPraSettle } from "@/lib/rekap/uang-jalan";
import { saldoUangJalanDb } from "@/lib/rekap/uang-jalan-db";
import { loadUangJalanPanel } from "@/lib/rekap/uang-jalan-panel-data";

/**
 * Fee yang sudah ikut "Transfer sekalian" (DR-072) dan transfernya sudah
 * dibayar di acara lain: uangnya sudah keluar, bukunya menyusul saat acara ini
 * di-settle — fee-nya dikunci supaya tetap sama dengan yang ditransfer.
 * assignment_id → nama acara tempat transfernya. Batal bayar di acara itu →
 * kunci lepas sendiri.
 */
export async function feeSudahSekalian(
	db: SupabaseClient,
	eventId: string,
	rows: Array<{ id: string; fee_gabungan?: string | null; is_paid?: boolean }>,
): Promise<Record<string, string>> {
	const ids = [
		...new Set(
			rows
				.filter((r) => !r.is_paid && r.fee_gabungan)
				.map((r) => r.fee_gabungan as string),
		),
	];
	if (!ids.length) return {};
	const { data, error } = await db
		.from("crew_assignments")
		.select("fee_gabungan, events!inner(client_name)")
		.in("fee_gabungan", ids)
		.eq("is_paid", true)
		.neq("event_id", eventId);
	if (error) throw new Error(`fee sekalian: ${error.message}`);
	const lunasDi = new Map(
		(data ?? []).map((g) => [
			g.fee_gabungan as string,
			(g.events as unknown as { client_name: string | null })?.client_name ??
				"acara lain",
		]),
	);
	return Object.fromEntries(
		rows
			.filter(
				(r) => !r.is_paid && r.fee_gabungan && lunasDi.has(r.fee_gabungan),
			)
			.map((r) => [r.id, lunasDi.get(r.fee_gabungan as string) as string]),
	);
}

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
	/** "Sen, 8 Des" — tanggal event itu. */
	tanggal: string;
	/** Event itu di hari yang sama dengan event yang sedang dibuka. */
	hariSama: boolean;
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
 * Fee crew yang SAMA di event lain yang belum dibayar — pilihan "Bayar
 * sekalian" (satu transfer). Sejak 12 Des 2026 lintas tanggal (Rama: bayar
 * crew mingguan): event sampai hari ini (atau sampai tanggal event yang
 * dibuka kalau lebih maju), tidak sebelum finance cutoff. Event yang sudah
 * di-settle tapi tidak bisa dibayar dari sini (pre-cutoff / di-reopen)
 * dilewati supaya daftar tidak penuh event lama. Per user_id.
 */
export async function loadFeeSekalian(
	db: SupabaseClient,
	eventId: string,
	eventDate: string,
	userIds: string[],
): Promise<Record<string, FeeSekalian[]>> {
	if (userIds.length === 0) return {};
	const today = todayWIB();
	const { data: cutoffCfg } = await db
		.from("system_config")
		.select("value")
		.eq("key", "finance_cutoff_date")
		.maybeSingle();
	let q = db
		.from("crew_assignments")
		.select(
			`id, event_id, user_id, fee_amount, bonus_amount, reimbursement_amount, payment_admin_fee, fee_gabungan,
			event:events!inner(project_id, client_name, event_date, start_time, status, deleted_at)`,
		)
		.in("user_id", userIds)
		.eq("is_paid", false)
		.neq("event_id", eventId)
		.lte("event.event_date", eventDate > today ? eventDate : today)
		.is("event.deleted_at", null)
		.neq("event.status", "cancelled");
	if (typeof cutoffCfg?.value === "string" && cutoffCfg.value)
		q = q.gte("event.event_date", cutoffCfg.value);
	const { data: tugas, error } = await q;
	if (error) {
		// Fitur pelengkap — jangan jatuhkan halaman rekap, tapi tinggalkan jejak.
		console.error("[loadFeeSekalian]", error.message);
		return {};
	}
	type Ev = {
		project_id: string;
		client_name: string | null;
		event_date: string;
		start_time: string | null;
		status: string;
	};
	const evOf = (t: { event: unknown }) =>
		(Array.isArray(t.event) ? t.event[0] : t.event) as Ev;
	const urut = [...(tugas ?? [])].sort(
		(x, y) =>
			evOf(x).event_date.localeCompare(evOf(y).event_date) ||
			String(evOf(x).start_time ?? "").localeCompare(
				String(evOf(y).start_time ?? ""),
			),
	);
	const out: Record<string, FeeSekalian[]> = {};
	const alasanCache = new Map<string, string | null>();
	for (const a of urut) {
		const e = evOf(a);
		const evId = a.event_id as string;
		if (!alasanCache.has(evId))
			alasanCache.set(evId, await alasanBelumBisaBayar(db, evId));
		// Sudah di-settle tapi tetap tidak bisa dibayar = event lama, buang.
		if (e.status === "completed" && alasanCache.get(evId)) continue;
		const src = {
			event_id: evId,
			user_id: a.user_id as string,
			fee_amount: a.fee_amount,
			bonus_amount: a.bonus_amount,
			reimbursement_amount: a.reimbursement_amount,
		};
		const { total, potong, sisaUj, reimburse } =
			e.status === "completed"
				? {
						...(await hitungBayarFee(db, src)),
						sisaUj: null,
						reimburse: Number(a.reimbursement_amount ?? 0),
					}
				: await pratinjauBayarFee(db, src);
		if (total <= 0) continue;
		const u = a.user_id as string;
		out[u] = out[u] ?? [];
		out[u].push({
			assignmentId: a.id as string,
			projectId: e.project_id,
			eventName: e.client_name ?? "Event",
			tanggal: labelTanggal(e.event_date),
			hariSama: e.event_date === eventDate,
			fee: Number(a.fee_amount ?? 0),
			bonus: Number(a.bonus_amount ?? 0),
			reimburse,
			admin: Number(a.payment_admin_fee ?? 0),
			gabungan: (a.fee_gabungan as string | null) ?? null,
			sisaUj,
			total,
			potong,
			alasan: alasanCache.get(evId) ?? null,
		});
	}
	return out;
}

/** "Sen, 8 Des" dari `YYYY-MM-DD`. */
export const labelTanggal = (iso: string) =>
	new Date(`${iso}T00:00:00Z`).toLocaleDateString("id-ID", {
		weekday: "short",
		day: "numeric",
		month: "short",
		timeZone: "UTC",
	});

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
	const [uj, { data: rk }, { data: rows }] = await Promise.all([
		loadUangJalanPanel(db, a.event_id, { tanpaKas: true }),
		db
			.from("crew_rekap")
			.select("uj_sisa")
			.eq("event_id", a.event_id)
			.maybeSingle(),
		db
			.from("crew_assignments")
			.select("id, user_id, role_in_event, reimbursement_amount, is_paid")
			.eq("event_id", a.event_id),
	]);
	// Talangan crew di rekap baru jadi reimbursement saat settle — pratinjau
	// pakai angka yang AKAN diisi settle (rencanaReimbursement). Pemegang uang
	// jalan tidak: talangannya sudah mengurangi sisa uang jalan (terpakaiRekap).
	let reimburse = Number(a.reimbursement_amount ?? 0);
	const sisa = uj.sisaUangJalan(a.user_id);
	// Pemegang uang jalan yang belanja melebihi uang jalannya: kekurangannya
	// uang pribadi crew → reimbursement. Rumus sama dengan kartu fee event itu
	// sendiri (reimbShown di crew-fee-form) — Kuku Yeki 19 Des: kartu sendiri
	// Rp43rb, kotak Transfer sekalian di event lain Rp0 → total transfer beda.
	if (uj.penerima.includes(a.user_id) && sisa < 0) reimburse = -sisa;
	else if (uj.rekap && !uj.penerima.includes(a.user_id)) {
		const list = (rows ?? []) as AssignmentReimb[];
		const mine = list.find((x) => x.user_id === a.user_id && !x.is_paid);
		const rencana = mine
			? rencanaReimbursement(
					uj.rekap as unknown as Parameters<typeof rencanaReimbursement>[0],
					uj.penerima,
					list,
				).want.get(mine.id)
			: undefined;
		if (rencana !== undefined) reimburse = rencana;
	}
	const total =
		Number(a.fee_amount ?? 0) + Number(a.bonus_amount ?? 0) + reimburse;
	const mode = rk?.uj_sisa ?? null;
	return {
		total,
		reimburse,
		potong: potongPraSettle(sisa, total, mode),
		// Crew mengembalikan sisa → tidak ada yang dipotong dari fee.
		sisaUj: mode === "kembalikan" ? 0 : Math.max(0, sisa),
	};
}
