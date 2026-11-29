import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import type { UangJalanLedgerRow } from "@/components/rekap/uang-jalan-panel";
import { isCashOrBank } from "@/lib/finance/accounting";
import { getCashAccountBalance } from "@/lib/finance/balance-guard";
import {
	pemegangUangJalan,
	type RekapExpenseSource,
	talanganPerCrew,
} from "@/lib/rekap/reimbursement";
import { pegangRekeningTetra } from "@/lib/rekap/uang-jalan";
import { loadTalanganOwner } from "@/lib/rekap/uang-jalan-db";

/**
 * Data panel "Uang jalan crew" (DR-049) — satu pemuat untuk halaman rekap dan
 * halaman event, supaya angka di kedua tempat sama.
 */
export async function loadUangJalanPanel(db: SupabaseClient, eventId: string) {
	const [
		cashAccounts,
		{ data: ujRows },
		{ data: ujOwners },
		talangan,
		{ data: bankHolders },
		{ data: queued },
		{ data: rekap },
	] = await Promise.all([
		loadCashAccounts(db),
		db
			.from("uang_jalan")
			.select(
				"id, user_id, kind, amount, method, account_code, created_at, is_reversed, proof_url, owner_id, dari_laporan",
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
		loadTalanganOwner(db),
		// Pemegang rekening bank Tetra → bawaan "Rek. Tetra"; owner lain → uang
		// pribadi (aturan owner 14 Nov 2026).
		db
			.from("bank_accounts")
			.select("account_holder")
			.eq("is_active", true)
			.eq("account_kind", "bank"),
		// Pengeluaran "pakai uang jalan" yang masih diantre (dibukukan saat settle).
		db
			.from("event_settle_queue")
			.select("uj_user_id, amount")
			.eq("event_id", eventId)
			.not("uj_user_id", "is", null)
			.is("posted_at", null),
		db
			.from("crew_rekap")
			.select(
				"transport_cost, transport_method, transport_proof_berangkat_url, bensin_cost, toll_cost, parking_cost, konsumsi_cost, lainnya_items, expense_paid_by, expense_nota_urls, submitted_by, uj_terima, uj_metode, uj_holder, uj_sisa, uj_bukti_url, uj_kembali_metode, uj_kembali_bukti_url",
			)
			.eq("event_id", eventId)
			.maybeSingle(),
	]);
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
	for (const q of queued ?? [])
		antre[q.uj_user_id as string] =
			(antre[q.uj_user_id as string] ?? 0) + Number(q.amount ?? 0);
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
	return {
		cashAccounts,
		ledger,
		owners,
		talangan,
		queued: queued ?? [],
		penerima,
		pemegang,
		sudahPotong,
		terpakaiRekap,
		antre,
		report,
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
