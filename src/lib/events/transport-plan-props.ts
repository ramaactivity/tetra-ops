import "server-only";

import type { ComponentProps } from "react";
import type { EventTransportPlan } from "@/components/operations/event-transport-plan";
import { loadTitipanMobil } from "@/lib/events/titipan-sewa";
import { ownerIdOfPayer, paidFromAccountId } from "@/lib/finance/emoney";
import type { createClient } from "@/lib/supabase/server";

type TransportPlanProps = ComponentProps<typeof EventTransportPlan>;

export type TransportPlanEvent = {
	id: string;
	project_id: string;
	event_date: string;
	status: string;
	transport_mode: string | null;
	transport_vehicle: string | null;
	transport_rental_cost: number | string | null;
	transport_nota_url: string | null;
	transport_paid_by: string | null;
	transport_share_group: string | null;
};

/**
 * Satu sumber data panel "Rencana transport" — dipakai halaman detail event
 * dan halaman rekap (owner 6 Des 2026: atur pembayaran sewa saat cek rekap).
 */
export async function loadTransportPlanProps(
	supabase: Awaited<ReturnType<typeof createClient>>,
	event: TransportPlanEvent,
): Promise<TransportPlanProps> {
	const [
		{ data: vehicles },
		{ data: owners },
		{ data: lastRentals },
		{ data: sameDay },
		titipan,
		{ data: rekening },
	] = await Promise.all([
		supabase
			.from("transport_vehicles")
			.select("name")
			.eq("is_active", true)
			.order("name"),
		// Pilihan "Dibayar oleh" sewa mobil.
		supabase
			.from("users")
			.select("id, full_name, nickname")
			.eq("role", "owner")
			.eq("is_active", true)
			.order("full_name"),
		// Harga sewa terakhir — saran harga.
		supabase
			.from("events")
			.select("transport_vehicle, transport_rental_cost")
			.not("transport_rental_cost", "is", null)
			.neq("project_id", event.project_id)
			.order("event_date", { ascending: false })
			.limit(200),
		// Event lain di hari yang sama — pilihan berbagi mobil sewa.
		supabase
			.from("events")
			.select(
				"id, client_name, start_time, transport_share_group, transport_rental_cost",
			)
			.eq("event_date", event.event_date)
			.neq("id", event.id)
			.is("deleted_at", null)
			.neq("status", "cancelled")
			.order("start_time"),
		// Saldo titipan di pemilik mobil — pilihan "potong dari saldo titipan".
		loadTitipanMobil(supabase, event.id),
		// Rekening bank Tetra — pilihan "dibayar langsung dari rekening".
		supabase
			.from("bank_accounts")
			.select("id, account_name")
			.eq("account_kind", "bank")
			.eq("is_active", true)
			.order("coa_code"),
	]);
	const acctId = paidFromAccountId(event.transport_paid_by);
	const rekeningIds = new Set((rekening ?? []).map((r) => r.id as string));

	return {
		eventId: event.id,
		projectId: event.project_id,
		initial: {
			mode: (event.transport_mode as "rental" | "online" | null) ?? null,
			vehicle: event.transport_vehicle ?? null,
			rentalCost:
				event.transport_rental_cost == null
					? null
					: Number(event.transport_rental_cost),
			notaUrl: event.transport_nota_url ?? null,
			paidByOwnerId: ownerIdOfPayer(event.transport_paid_by),
			paidFromTitipan: acctId !== null && !rekeningIds.has(acctId),
			paidFromAccountId: acctId && rekeningIds.has(acctId) ? acctId : null,
			shareGroup: event.transport_share_group ?? null,
		},
		owners: (owners ?? []).map((o) => ({
			id: o.id as string,
			name: (o.nickname as string | null) || (o.full_name as string),
		})),
		vehicles: (vehicles ?? []).map((v) => v.name as string),
		titipan,
		rekening: (rekening ?? []).map((r) => ({
			id: r.id as string,
			name: r.account_name as string,
		})),
		lastPrices: (lastRentals ?? []).map((r) => ({
			vehicle: (r.transport_vehicle as string | null) ?? null,
			cost: Number(r.transport_rental_cost),
		})),
		locked: event.status === "completed",
		sameDay: (sameDay ?? []).map((e) => ({
			id: e.id as string,
			name: (e.client_name as string | null) ?? "Event",
			time: e.start_time ? String(e.start_time).slice(0, 5) : null,
			group: (e.transport_share_group as string | null) ?? null,
			cost:
				e.transport_rental_cost == null
					? null
					: Number(e.transport_rental_cost),
		})),
	};
}
