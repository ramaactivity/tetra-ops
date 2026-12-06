import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { encodePaidFromAccount } from "@/lib/finance/emoney";
import { getCashAccountBalance } from "@/lib/finance/balance-guard";

/**
 * Saldo titipan di pemilik mobil sewa (migration 20261206): uang Tetra yang
 * dititip — mis. talangan servis — dan berkurang tiap sewa mobil itu di-settle
 * (events.transport_paid_by = 'acct:<transport_vehicles.id>').
 *
 * ponytail: saldo dihitung per kode akun — mobil kedua yang dapat titipan
 * wajib kode sendiri (1-331, …), jangan ikut 1-330.
 */
export type TitipanMobil = {
	id: string;
	vehicle: string;
	/** Saldo buku dikurangi sewa event lain yang sudah direncanakan memotongnya. */
	saldo: number;
};

// biome-ignore lint/suspicious/noExplicitAny: server & admin client sama-sama boleh
type AnySupabase = SupabaseClient<any, any, any>;

export async function loadTitipanMobil(
	supabase: AnySupabase,
	exceptEventId: string,
): Promise<TitipanMobil[]> {
	const { data: vehicles } = await supabase
		.from("transport_vehicles")
		.select("id, name, saldo_coa")
		.eq("is_active", true)
		.not("saldo_coa", "is", null);
	return Promise.all(
		(vehicles ?? []).map(async (v) => {
			const [buku, { data: dipesan }] = await Promise.all([
				getCashAccountBalance(supabase, v.saldo_coa as string),
				supabase
					.from("events")
					.select("transport_rental_cost")
					.eq("transport_paid_by", encodePaidFromAccount(v.id as string))
					.neq("id", exceptEventId)
					.is("deleted_at", null)
					.not("status", "in", "(completed,cancelled)"),
			]);
			const terpakai = (dipesan ?? []).reduce(
				(a, e) => a + Number(e.transport_rental_cost ?? 0),
				0,
			);
			return {
				id: v.id as string,
				vehicle: v.name as string,
				saldo: buku - terpakai,
			};
		}),
	);
}
