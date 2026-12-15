import "server-only";

import type { CrewAssignmentRow } from "@/components/rekap/crew-fee-form";
import type { PartnerCommissionState } from "@/components/rekap/partner-commission-card";
import type { SalesCommissionState } from "@/components/rekap/sales-commission-card";
import { paidFromAccountId } from "@/lib/finance/emoney";
import {
	susunDaftarTransfer,
	type TransferRow,
} from "@/lib/rekap/transfer-list";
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
		event: {
			id: string;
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
	const userIds = [
		...new Set(
			[
				...input.crew.map((r) => r.user_id),
				input.partnerUserId,
				input.sales.userId,
			].filter((x): x is string => !!x),
		),
	];
	const [{ data: users }, { data: rekening }, { data: shared }] =
		await Promise.all([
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
						.select("transport_rental_cost")
						.eq("transport_share_group", event.transport_share_group)
						.neq("id", event.id)
						.is("deleted_at", null)
				: Promise.resolve({ data: [] }),
		]);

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
				}
			: null,
		isSettled: input.isSettled,
	});
}
