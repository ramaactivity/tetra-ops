import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import type { ExtraTxnRow } from "@/components/rekap/event-extra-transactions";
import type { UangJalanLedgerRow } from "@/components/rekap/uang-jalan-panel";
import type { QueuedEntry } from "@/lib/actions/settle-queue";
import { isCashOrBank } from "@/lib/finance/accounting";
import { getCashAccountBalance } from "@/lib/finance/balance-guard";
import {
	pemegangUangJalan,
	type RekapExpenseSource,
	talanganPerCrew,
} from "@/lib/rekap/reimbursement";
import { pegangRekeningTetra, saldoUangJalan } from "@/lib/rekap/uang-jalan";
import { loadTalanganOwner, talanganAktif } from "@/lib/rekap/uang-jalan-db";

/**
 * Data uang lapangan acara — panel "Uang jalan crew" (DR-049) + "Pemasukan /
 * pengeluaran lain" (antrean settle). Satu pemuat untuk halaman rekap dan
 * halaman event, supaya angka di kedua tempat sama.
 */
export async function loadUangJalanPanel(
	db: SupabaseClient,
	eventId: string,
	opts: { tanpaKas?: boolean } = {},
) {
	const [
		cashAccounts,
		{ data: ujRows },
		{ data: ujOwners },
		talanganSemua,
		{ data: bankHolders },
		{ data: queueRows },
		{ data: rekap },
		{ data: extraTxns },
	] = await Promise.all([
		opts.tanpaKas ? Promise.resolve([]) : loadCashAccounts(db),
		db
			.from("uang_jalan")
			.select(
				"id, user_id, kind, amount, method, account_code, created_at, is_reversed, proof_url, owner_id, dari_laporan, note",
			)
			.eq("event_id", eventId)
			.order("created_at"),
		// Pemberi uang jalan: owner aktif (Rama, Adit, Fahmi, Iqbal).
		db
			.from("users")
			.select("id, full_name, nickname")
			.eq("role", "owner")
			.eq("is_active", true)
			.order("full_name"),
		loadTalanganOwner(db, { semua: true }),
		// Pemegang rekening bank Tetra → bawaan "Rek. Tetra"; owner lain → uang
		// pribadi (aturan owner 14 Nov 2026).
		db
			.from("bank_accounts")
			.select("account_holder")
			.eq("is_active", true)
			.eq("account_kind", "bank"),
		// Antrean settle (dibukukan saat settle) — termasuk "pakai uang jalan".
		db
			.from("event_settle_queue")
			.select(
				"id, kind, direction, category_id, note, amount, account_code, admin_fee, proof_url, posted_at, post_error, owner_id, rekap_key, uj_user_id",
			)
			.eq("event_id", eventId)
			.order("created_at", { ascending: true }),
		db
			.from("crew_rekap")
			.select(
				"transport_cost, transport_method, transport_proof_berangkat_url, bensin_cost, toll_cost, parking_cost, konsumsi_cost, lainnya_items, expense_paid_by, expense_nota_urls, submitted_by, uj_terima, uj_metode, uj_holder, uj_sisa, uj_bukti_url, uj_kembali_metode, uj_kembali_bukti_url",
			)
			.eq("event_id", eventId)
			.maybeSingle(),
		// Pemasukan/pengeluaran lain yang sudah dicatat (jalur Catat transaksi,
		// source_type='manual'). Jurnal yang dibalik disembunyikan — uangnya
		// sudah kembali, jadi bukan lagi biaya/pemasukan event ini.
		db
			.from("journal_entries")
			.select(
				"id, ref_id, entry_date, description, entry_type, total_amount, proof_url, is_reversed",
			)
			.eq("source_event_id", eventId)
			.eq("source_type", "manual")
			.eq("is_reversed", false)
			.order("entry_date", { ascending: false }),
	]);
	const queued = (queueRows ?? []).filter((q) => q.uj_user_id && !q.posted_at);
	// Yang belum diposting = masih bisa diubah/dihapus; yang sudah diposting
	// muncul lewat jurnalnya (extraTxnRows), jadi tidak ditampilkan dua kali.
	const queuedEntries: QueuedEntry[] = (queueRows ?? [])
		.filter((q) => !q.posted_at)
		.map((q) => ({
			id: q.id as string,
			kind: q.kind as QueuedEntry["kind"],
			direction: (q.direction as "masuk" | "keluar" | null) ?? null,
			categoryId: (q.category_id as string | null) ?? null,
			note: (q.note as string | null) ?? null,
			amount: Number(q.amount ?? 0),
			accountCode: q.account_code as string,
			adminFee: Number(q.admin_fee ?? 0),
			proofUrl: (q.proof_url as string | null) ?? null,
			postedAt: null,
			postError: (q.post_error as string | null) ?? null,
			ownerId: (q.owner_id as string | null) ?? null,
			fromRekap: Boolean(q.rekap_key),
		}));
	const extraTxnRows: ExtraTxnRow[] = (extraTxns ?? []).map((t) => ({
		id: t.id as string,
		refId: t.ref_id as string,
		entryDate: (t.entry_date as string) ?? "",
		description: (t.description as string) ?? "Transaksi",
		amount: Number(t.total_amount ?? 0),
		// expense = uang keluar; revenue/adjustment = uang masuk (lihat
		// recordQuickTransaction: reimbursement & setoran modal ditag adjustment).
		isOut: t.entry_type === "expense",
		proofUrl: (t.proof_url as string | null) ?? null,
	}));
	const holderNames = (bankHolders ?? []).map(
		(b) => b.account_holder as string | null,
	);
	const owners = (ujOwners ?? []).map((o) => ({
		id: o.id as string,
		name: (o.nickname as string | null) || (o.full_name as string),
		rekTetra: pegangRekeningTetra(o.full_name as string, holderNames),
	}));
	const ledger = ((ujRows ?? []) as UangJalanLedgerRow[]).map((r) => ({
		...r,
		amount: Number(r.amount),
	}));
	// Satu aturan (DR-049): biaya rekap tanpa penalang = dibayar pemegang uang
	// jalan, sama dengan form crew & settle (syncCrewReimbursement). Biaya rekap
	// pemegang uang jalan memakai uang jalannya sampai dipotong saat bayar fee.
	const penerima = [
		...new Set(
			ledger
				.filter((l) => l.kind === "beri" && !l.is_reversed)
				.map((l) => l.user_id),
		),
	];
	const pemegang = rekap ? pemegangUangJalan(rekap, penerima) : null;
	const talanganRekap = rekap
		? talanganPerCrew(rekap as unknown as RekapExpenseSource, pemegang).byUser
		: {};
	const sudahPotong = (u: string) =>
		ledger.some(
			(l) => l.user_id === u && l.kind === "potong_fee" && !l.is_reversed,
		);
	const terpakaiRekap: Record<string, number> = Object.fromEntries(
		penerima.map((u) => [u, sudahPotong(u) ? 0 : (talanganRekap[u] ?? 0)]),
	);
	const antre: Record<string, number> = {};
	for (const q of queued)
		antre[q.uj_user_id as string] =
			(antre[q.uj_user_id as string] ?? 0) + Number(q.amount ?? 0);
	const sisaUangJalan = (u: string) =>
		saldoUangJalan(ledger.filter((l) => l.user_id === u)) -
		(terpakaiRekap[u] ?? 0) -
		(antre[u] ?? 0);
	const report =
		rekap && Number(rekap.uj_terima ?? 0) > 0
			? {
					terima: Number(rekap.uj_terima),
					metode: rekap.uj_metode as string | null,
					holder: rekap.uj_holder as string | null,
					sisa: rekap.uj_sisa as string | null,
					bukti: rekap.uj_bukti_url as string | null,
					kembaliMetode: rekap.uj_kembali_metode as string | null,
					kembaliBukti: rekap.uj_kembali_bukti_url as string | null,
				}
			: null;
	const talangan = talanganSemua.filter(talanganAktif);
	return {
		cashAccounts,
		ledger,
		owners,
		talangan,
		/** Termasuk owner yang hutangnya sudah lunas (kartu "Yang perlu ditransfer"). */
		talanganSemua,
		queued,
		queuedEntries,
		extraTxnRows,
		/**
		 * Uang jalan yang masih dipegang crew (dikurangi biaya rekap & antrean) —
		 * angka yang SAMA di panel uang jalan, kartu Fee crew, & sumber dana.
		 */
		sisaUangJalan,
		/** Sumber dana "Pakai uang jalan · crew" di Pemasukan / pengeluaran lain. */
		sumberUangJalan: [...new Set(ledger.map((l) => l.user_id))]
			.map((u) => ({ user_id: u, saldo: sisaUangJalan(u) }))
			.filter((u) => u.saldo > 0),
		penerima,
		pemegang,
		sudahPotong,
		terpakaiRekap,
		antre,
		report,
		/** Baris crew_rekap mentah (null = belum ada rekap). */
		rekap: rekap ?? null,
	};
}

/** Kas/bank aktif (1-1xx) + saldo live — saldo men-disable rekening yang kurang. */
export async function loadCashAccounts(db: SupabaseClient) {
	const { data: cashCoa } = await db
		.from("chart_of_accounts")
		.select("code, name, account_type, is_active")
		.eq("is_active", true)
		.order("code");
	return Promise.all(
		(cashCoa ?? [])
			.filter((c) => isCashOrBank(c.code as string, c.account_type as string))
			.map(async (c) => ({
				code: c.code as string,
				name: c.name as string,
				balance: await getCashAccountBalance(db, c.code as string),
			})),
	);
}
