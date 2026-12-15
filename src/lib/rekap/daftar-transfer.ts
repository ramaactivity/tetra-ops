import "server-only";

import type { CrewAssignmentRow } from "@/components/rekap/crew-fee-form";
import type { PartnerCommissionState } from "@/components/rekap/partner-commission-card";
import type { SalesCommissionState } from "@/components/rekap/sales-commission-card";
import type { QueuedEntry } from "@/lib/actions/settle-queue";
import { isEmoneyCoa, paidFromAccountId } from "@/lib/finance/emoney";
import {
	susunDaftarTransfer,
	type TransferRow,
} from "@/lib/rekap/transfer-list";
import type { TalanganOwnerSaldo } from "@/lib/rekap/uang-jalan-db";
import type { createClient } from "@/lib/supabase/server";

/**
 * Kartu "Yang perlu ditransfer" di rekap owner (Rama 15 Des 2026): siapa
 * saja dan berapa, satu tempat. Angkanya dibaca dari state yang sama dengan
 * kartu Fee crew / Komisi — tidak menghitung ulang.
 */
export async function loadDaftarTransfer(
	supabase: Awaited<ReturnType<typeof createClient>>,
	input: {
		crew: CrewAssignmentRow[];
		uangJalanSisa: Record<string, number>;
		byCrew: Record<string, number> | undefined;
		partner: PartnerCommissionState | null;
		partnerUserId: string | null;
		sales: SalesCommissionState;
		/** Hutang-piutang owner (loadTalanganOwner) — semua acara. */
		talangan: TalanganOwnerSaldo[];
		/** Antrean settle acara ini yang belum diposting (loadUangJalanPanel). */
		queued: QueuedEntry[];
		event: {
			id: string;
			project_id: string;
			client_name?: string | null;
			transport_mode: string | null;
			transport_vehicle: string | null;
			transport_rental_cost: number | string | null;
			transport_paid_by: string | null;
			transport_share_group: string | null;
		};
		isSettled: boolean;
	},
): Promise<TransferRow[]> {
	const { event } = input;
	const acctId =
		event.transport_mode === "rental"
			? paidFromAccountId(event.transport_paid_by)
			: null;
	// Hutang ke owner dari acara ini yang belum lunas. Owner yang saldonya
	// minus (dia yang berutang ke Tetra) tidak ditransfer apa-apa.
	const owners = input.talangan
		.filter((o) => o.saldo > 0)
		.map((o) => {
			const items = o.rincian.filter((r) => r.projectId === event.project_id);
			return {
				id: o.id,
				name: o.name,
				sisa: items.reduce((t, r) => t + r.sisa, 0),
				// "Uang jalan Kuku — Febi dan Rifki" → "Uang jalan Kuku": nama acara
				// sudah jelas di halaman ini.
				items: items.map((r) => {
					const akhir = event.client_name ? ` — ${event.client_name}` : null;
					const l =
						akhir && r.label.includes(akhir)
							? r.label.replace(akhir, "")
							: r.label.replace(/ — [^—]*$/, "");
					return l.replace(/ \(belum settle\)$/, "");
				}),
			};
		})
		.filter((o) => o.sisa > 0);
	const userIds = [
		...new Set(
			[
				...owners.map((o) => o.id),
				...input.crew.map((r) => r.user_id),
				input.partnerUserId,
				input.sales.userId,
			].filter((x): x is string => !!x),
		),
	];
	const gabIds = [
		...new Set(
			input.crew
				.filter((r) => !r.is_paid && r.fee_gabungan)
				.map((r) => r.fee_gabungan as string),
		),
	];
	const [
		{ data: users },
		{ data: rekening },
		{ data: shared },
		{ data: gabLunas },
	] = await Promise.all([
		userIds.length
			? supabase.from("users").select("id, bank_account").in("id", userIds)
			: Promise.resolve({ data: [] }),
		acctId
			? supabase
					.from("bank_accounts")
					.select("account_name")
					.eq("id", acctId)
					.eq("account_kind", "bank")
					.maybeSingle()
			: Promise.resolve({ data: null }),
		// Satu mobil beberapa acara (DR-069): transfernya sekali, total sewa.
		acctId && event.transport_share_group
			? supabase
					.from("events")
					.select("transport_rental_cost, status, client_name")
					.eq("transport_share_group", event.transport_share_group)
					.neq("id", event.id)
					.is("deleted_at", null)
			: Promise.resolve({ data: [] }),
		// Transfer sekalian (DR-072) yang sudah dibayar di acara lain.
		gabIds.length
			? supabase
					.from("crew_assignments")
					.select("fee_gabungan, events!inner(client_name)")
					.in("fee_gabungan", gabIds)
					.eq("is_paid", true)
					.neq("event_id", event.id)
			: Promise.resolve({ data: [] }),
	]);
	const lunasDi = new Map(
		(gabLunas ?? []).map((g) => {
			const ev = g.events as unknown as { client_name: string | null };
			return [g.fee_gabungan as string, ev?.client_name ?? "acara lain"];
		}),
	);
	const sekalian = Object.fromEntries(
		input.crew
			.filter(
				(r) => !r.is_paid && r.fee_gabungan && lunasDi.has(r.fee_gabungan),
			)
			.map((r) => [
				r.assignment_id,
				lunasDi.get(r.fee_gabungan as string) as string,
			]),
	);

	const rekeningOf = new Map(
		(users ?? []).map((u) => [
			u.id as string,
			((u.bank_account as string | null) ?? "").trim() || null,
		]),
	);
	const sewaLain = (shared ?? []).map((e) =>
		Number(e.transport_rental_cost ?? 0),
	);

	return susunDaftarTransfer({
		crew: input.crew,
		sekalian,
		uangJalanSisa: input.uangJalanSisa,
		byCrew: input.byCrew,
		partner: input.partner,
		partnerUserId: input.partnerUserId,
		sales: input.sales,
		rekeningOf: (id) => rekeningOf.get(id) ?? null,
		sewa: rekening
			? {
					vehicle: event.transport_vehicle ?? "Sewa mobil",
					dari: rekening.account_name as string,
					total:
						Number(event.transport_rental_cost ?? 0) +
						sewaLain.reduce((a, b) => a + b, 0),
					acara: sewaLain.length + 1,
					lunasDi:
						((shared ?? []).find((e) => e.status === "completed")
							?.client_name as string | undefined) ?? null,
				}
			: null,
		owners,
		// Uang keluar dari kas/bank Tetra (1-1xx, bukan kartu e-toll) yang baru
		// dibayar saat settle. Talangan owner sudah di `owners`; uang jalan
		// (uj:) & kartu bukan transfer.
		lain: input.queued
			.filter(
				(q) =>
					q.kind === "expense" &&
					q.direction === "keluar" &&
					!q.ownerId &&
					/^1-1\d{2}$/.test(q.accountCode) &&
					!isEmoneyCoa(q.accountCode),
			)
			.map((q) => ({
				id: q.id,
				name: q.note?.trim() || "Pengeluaran lain",
				amount: q.amount + q.adminFee,
			})),
		isSettled: input.isSettled,
	});
}
