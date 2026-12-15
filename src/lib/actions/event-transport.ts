"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getCurrentUser } from "@/lib/auth/get-user";
import { bagiRata } from "@/lib/events/transport-share";
import {
	encodePaidFromAccount,
	OWNER_PAYER_PREFIX,
} from "@/lib/finance/emoney";
import { syncOwnerPaidQueue } from "@/lib/rekap/owner-paid-sync";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

/**
 * Rencana transport event — diisi owner saat assign crew. Mobil sewa =
 * dibayar owner, jadi rekap crew ikut terisi dari sini (lihat submitRekap).
 */

const Schema = z.object({
	event_id: z.string().uuid(),
	project_id: z.string().trim().min(1).max(64),
	mode: z.enum(["rental", "online"]).nullable(),
	vehicle: z.string().trim().max(80).nullish(),
	rental_cost: z.coerce.number().int().min(0).max(100_000_000).nullish(),
	nota_url: z.string().trim().url().max(2000).nullish(),
	/** Owner yang membayar sewa (users.id) → otomatis hutang ke owner itu. */
	paid_by_owner_id: z.string().uuid().nullish(),
	/**
	 * Sewa dipotong dari saldo titipan di pemilik mobil ini
	 * (transport_vehicles.saldo_coa) — bukan hutang ke owner. Menang atas
	 * paid_by_owner_id.
	 */
	paid_from_titipan: z.boolean().nullish(),
	/**
	 * Sewa dibayar langsung dari rekening bank Tetra ini (bank_accounts.id,
	 * account_kind 'bank') — saldo rekening berkurang saat settle, tanpa
	 * hutang ke siapa pun (owner 15 Des 2026).
	 */
	paid_from_account_id: z.string().uuid().nullish(),
	/**
	 * Diganti langsung saat settle dari rekening Tetra ini (kode 1-1xx) —
	 * tanpa hutang. Kosong = jadi hutang dulu ke owner.
	 */
	reimburse_account: z.string().trim().max(20).nullish(),
	/**
	 * Event lain di hari yang sama yang memakai mobil sewa ini. Harga sewa
	 * (rental_cost) = TOTAL, dibagi rata ke semua event (transport-share.ts).
	 */
	share_event_ids: z.array(z.string().uuid()).max(10).nullish(),
});

export async function saveEventTransport(
	input: z.input<typeof Schema>,
): Promise<{ ok: true } | { ok: false; error: string }> {
	const me = await getCurrentUser();
	if (
		!me ||
		(me.profile.role !== "owner" && me.profile.role !== "super_admin")
	) {
		return { ok: false, error: "Hanya owner yang bisa mengatur transport" };
	}
	const parsed = Schema.safeParse(input);
	if (!parsed.success) {
		return {
			ok: false,
			error: parsed.error.issues.map((i) => i.message).join("; "),
		};
	}
	const d = parsed.data;
	const rental = d.mode === "rental";
	const vehicle = rental ? d.vehicle?.trim() || null : null;
	if (rental && !vehicle) return { ok: false, error: "Pilih mobilnya dulu" };

	const supabase = await createClient();

	// Pembayar sewa harus owner aktif.
	let paidBy: string | null = null;
	if (rental && d.paid_by_owner_id) {
		const { data: o } = await supabase
			.from("users")
			.select("role")
			.eq("id", d.paid_by_owner_id)
			.maybeSingle();
		if (o?.role !== "owner" && o?.role !== "super_admin")
			return { ok: false, error: "Pembayar sewa harus owner" };
		paidBy = `${OWNER_PAYER_PREFIX}${d.paid_by_owner_id}`;
	}
	if (rental && d.paid_from_titipan) {
		const { data: v } = await supabase
			.from("transport_vehicles")
			.select("id, saldo_coa")
			.ilike("name", vehicle ?? "")
			.maybeSingle();
		if (!v?.saldo_coa)
			return { ok: false, error: "Mobil ini tidak punya saldo titipan" };
		paidBy = encodePaidFromAccount(v.id as string);
	}
	if (rental && d.paid_from_account_id) {
		const { data: acct } = await supabase
			.from("bank_accounts")
			.select("id")
			.eq("id", d.paid_from_account_id)
			.eq("account_kind", "bank")
			.eq("is_active", true)
			.maybeSingle();
		if (!acct) return { ok: false, error: "Pilih rekening Tetra yang aktif" };
		paidBy = encodePaidFromAccount(acct.id as string);
	}
	let reimburse: string | null = null;
	if (paidBy?.startsWith(OWNER_PAYER_PREFIX) && d.reimburse_account) {
		const { data: acct } = await supabase
			.from("chart_of_accounts")
			.select("account_type, is_active")
			.eq("code", d.reimburse_account)
			.maybeSingle();
		if (
			!acct?.is_active ||
			acct.account_type !== "asset" ||
			!/^1-1\d{2}$/.test(d.reimburse_account)
		)
			return { ok: false, error: "Pilih rekening Tetra yang aktif" };
		reimburse = d.reimburse_account;
	}

	// Mobil baru yang diketik langsung masuk daftar pilihan.
	if (vehicle) {
		const { data: known } = await supabase
			.from("transport_vehicles")
			.select("id")
			.ilike("name", vehicle)
			.maybeSingle();
		if (!known) {
			const { error } = await supabase
				.from("transport_vehicles")
				.insert({ name: vehicle });
			if (error) return { ok: false, error: error.message };
		}
	}

	const plan: Plan = {
		mode: d.mode,
		vehicle,
		nota: rental ? (d.nota_url ?? null) : null,
		paidBy,
		reimburse,
	};

	const res = await simpanRencana(
		supabase,
		d.event_id,
		plan,
		rental ? (d.rental_cost ?? null) : null,
		d.share_event_ids ?? [],
		me.profile.id,
	);
	if (!res.ok) return res;

	revalidatePath(`/operations/${d.project_id}`);
	revalidatePath(`/operations/${d.project_id}/rekap`);
	revalidatePath(`/crew/jadwal/${d.project_id}`);
	return { ok: true };
}

/**
 * Tombol "Mobil ini juga dipakai di" dari rekap (crew/owner). Crew tidak
 * melihat & tidak mengisi harga: rencana sewa yang sudah ada dipakai (atau
 * "sewa mobil, dibayar owner" kalau belum ada), total sewa yang sudah diisi
 * owner dibagi ulang rata. Crew hanya boleh menyentuh event yang ia pegang.
 */
export async function bagiMobilDariRekap(
	eventId: string,
	shareIds: string[],
): Promise<{ ok: true } | { ok: false; error: string }> {
	const me = await getCurrentUser();
	if (!me) return { ok: false, error: "Belum login" };
	const owner =
		me.profile.role === "owner" || me.profile.role === "super_admin";
	if (!owner && me.profile.role !== "crew")
		return { ok: false, error: "Tidak punya akses" };
	const parsed = z.array(z.string().uuid()).max(10).safeParse(shareIds);
	if (!parsed.success || !z.string().uuid().safeParse(eventId).success)
		return { ok: false, error: "Data tidak valid" };
	const ids = [...new Set([eventId, ...parsed.data])];

	// Crew tidak punya akses tulis ke events → admin client, setelah cek tugas.
	const db = createAdminClient() as unknown as Db;
	if (!owner) {
		const { data: tugas } = await db
			.from("crew_assignments")
			.select("event_id")
			.eq("user_id", me.profile.id)
			.in("event_id", ids);
		const pegang = new Set((tugas ?? []).map((t) => t.event_id as string));
		if (ids.some((id) => !pegang.has(id)))
			return { ok: false, error: "Kamu tidak bertugas di event itu" };
	}

	const { data: self } = await db
		.from("events")
		.select(EV_SELECT)
		.eq("id", eventId)
		.maybeSingle();
	if (!self) return { ok: false, error: "Event tidak ditemukan" };
	const group = self.transport_share_group as string | null;
	const { data: terlibat } = await db
		.from("events")
		.select(EV_SELECT)
		.is("deleted_at", null)
		.or(
			`id.in.(${ids.join(",")})${group ? `,transport_share_group.eq.${group}` : ""}`,
		);
	const sewa = (terlibat ?? []).filter((e) => e.transport_mode === "rental");
	// Dua sewa terpisah yang sama-sama sudah ada harganya = dua mobil berbeda;
	// menggabungkannya urusan owner.
	const ada = sewa.filter((e) => e.transport_rental_cost != null);
	const sumber = new Set(
		ada.map((e) => (e.transport_share_group as string | null) ?? e.id),
	);
	if (sumber.size > 1)
		return {
			ok: false,
			error:
				"Event itu sudah punya sewa mobil sendiri — minta owner yang menggabungkan",
		};
	const acuan = sewa.find((e) => e.id === eventId) ?? sewa[0];
	const plan: Plan = acuan
		? { ...planDari(acuan), mode: "rental" }
		: { ...KOSONG, mode: "rental" };
	const total = ada.length
		? ada.reduce((a, e) => a + Number(e.transport_rental_cost), 0)
		: null;
	return simpanRencana(db, eventId, plan, total, parsed.data, me.profile.id);
}

/**
 * Inti rencana transport (owner & crew): tulis rencana ke event + event yang
 * berbagi mobil. total = harga sewa TOTAL (null = belum diisi), dibagi rata.
 * Event yang keluar dari grup dikosongkan; sisanya membagi ulang total grup.
 */
async function simpanRencana(
	supabase: Db,
	eventId: string,
	plan: Plan,
	total: number | null,
	shareIds: string[],
	actorId: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
	const { data: self } = await supabase
		.from("events")
		.select(EV_SELECT)
		.eq("id", eventId)
		.maybeSingle();
	if (!self) return { ok: false, error: "Event tidak ditemukan" };
	const group = self.transport_share_group as string | null;
	const lama = group
		? ((
				await supabase
					.from("events")
					.select(EV_SELECT)
					.eq("transport_share_group", group)
					.is("deleted_at", null)
			).data ?? [])
		: [self];

	// Tugas: [event, rencana, bagian sewa, grup]. Event yang keluar dari
	// grup dikosongkan; sisanya membagi ulang total sewa grup.
	const tugas: Array<[Ev, Plan, number | null, string | null]> = [];
	if (plan.mode === "rental") {
		const ids = [...new Set([eventId, ...shareIds])];
		const { data: anggota } = await supabase
			.from("events")
			.select(EV_SELECT)
			.in("id", ids)
			.is("deleted_at", null)
			.neq("status", "cancelled");
		if ((anggota ?? []).length !== ids.length)
			return {
				ok: false,
				error: "Ada event yang tidak ditemukan / dibatalkan",
			};
		if (
			anggota?.some(
				(e) => e.transport_share_group && e.transport_share_group !== group,
			)
		)
			return { ok: false, error: "Ada event yang sudah berbagi mobil lain" };
		if (anggota?.some((e) => e.event_date !== self.event_date))
			return {
				ok: false,
				error: "Mobil hanya bisa dibagi dengan event di hari yang sama",
			};
		const urut = urutJam(anggota ?? []);
		const bagian = total == null ? null : bagiRata(total, urut.length);
		const g = urut.length > 1 ? (group ?? crypto.randomUUID()) : null;
		for (const [i, e] of urut.entries())
			tugas.push([e, plan, bagian?.[i] ?? null, g]);
		for (const e of lama)
			if (!ids.includes(e.id as string)) tugas.push([e, KOSONG, null, null]);
	} else {
		tugas.push([self, plan, null, null]);
		const sisa = urutJam(lama.filter((e) => e.id !== eventId));
		if (sisa.length > 0) {
			const total = lama.reduce(
				(a, e) => a + Number(e.transport_rental_cost ?? 0),
				0,
			);
			const bagian = bagiRata(total, sisa.length);
			for (const [i, e] of sisa.entries())
				tugas.push([e, planDari(e), bagian[i], sisa.length > 1 ? group : null]);
		}
	}

	const terkunci = tugas.find(([e]) => e.status === "completed");
	if (terkunci)
		return {
			ok: false,
			error: `${terkunci[0].client_name ?? "Event lain"} sudah di-settle — sewanya tidak bisa diubah lagi`,
		};

	for (const [e, p, biaya, g] of tugas) {
		const res = await terapkan(supabase, e, p, biaya, g, actorId);
		if (!res.ok) return res;
		revalidatePath(`/operations/${e.project_id}`);
		revalidatePath(`/operations/${e.project_id}/rekap`);
		revalidatePath(`/crew/jadwal/${e.project_id}`);
	}

	return { ok: true };
}

type Db = Awaited<ReturnType<typeof createClient>>;

type Plan = {
	mode: "rental" | "online" | null;
	vehicle: string | null;
	nota: string | null;
	paidBy: string | null;
	reimburse: string | null;
};
const KOSONG: Plan = {
	mode: null,
	vehicle: null,
	nota: null,
	paidBy: null,
	reimburse: null,
};

const EV_SELECT =
	"id, project_id, client_name, event_date, start_time, status, transport_mode, transport_vehicle, transport_rental_cost, transport_nota_url, transport_paid_by, transport_reimburse_account, transport_share_group";
type Ev = Record<string, unknown> & { id: string };

const urutJam = <T extends Record<string, unknown>>(xs: T[]) =>
	[...xs].sort((a, b) =>
		String(a.start_time ?? "").localeCompare(String(b.start_time ?? "")),
	);

const planDari = (e: Record<string, unknown>): Plan => ({
	mode: (e.transport_mode as Plan["mode"]) ?? null,
	vehicle: (e.transport_vehicle as string | null) ?? null,
	nota: (e.transport_nota_url as string | null) ?? null,
	paidBy: (e.transport_paid_by as string | null) ?? null,
	reimburse: (e.transport_reimburse_account as string | null) ?? null,
});

/** Tulis rencana ke satu event + samakan rekap & antrean hutang owner. */
async function terapkan(
	supabase: Db,
	e: Ev,
	p: Plan,
	biaya: number | null,
	group: string | null,
	actorId: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
	const rental = p.mode === "rental";
	const { data: updated, error } = await supabase
		.from("events")
		.update({
			transport_mode: p.mode,
			transport_vehicle: rental ? p.vehicle : null,
			transport_rental_cost: rental ? biaya : null,
			transport_nota_url: rental ? p.nota : null,
			transport_paid_by: rental ? p.paidBy : null,
			transport_reimburse_account: rental ? p.reimburse : null,
			transport_share_group: rental ? group : null,
		})
		.eq("id", e.id)
		.select("id");
	if (error) return { ok: false, error: error.message };
	if (!updated?.length) return { ok: false, error: "Event tidak ditemukan" };

	// Rekap yang sudah terkunci (settle) tidak ikut — update-nya ditolak RLS
	// tanpa error, dan itu memang yang diinginkan.
	const { data: rekap } = await supabase
		.from("crew_rekap")
		.select("id, transport_method, expense_paid_by, expense_nota_urls")
		.eq("event_id", e.id)
		.maybeSingle();
	const paid = (rekap?.expense_paid_by as Record<string, string>) ?? {};
	const notas = (rekap?.expense_nota_urls as Record<string, string>) ?? {};
	if (rekap && rental) {
		// Harga sewa diisi/diubah setelah rekap masuk → samakan bagiannya.
		await supabase
			.from("crew_rekap")
			.update({
				transport_method: "rental",
				transport_cost: biaya ?? 0,
				transport_proof_berangkat_url: null,
				transport_proof_pulang_url: null,
				// Owner tertentu → hutang ke dia (antrean settle); belum dipilih
				// → "dibayar owner" lama (dicatat manual).
				expense_paid_by: { ...paid, transport: p.paidBy ?? "owner" },
				...(p.nota
					? { expense_nota_urls: { ...notas, transport: p.nota } }
					: {}),
			})
			.eq("id", rekap.id);
	} else if (
		rekap &&
		e.transport_mode === "rental" &&
		rekap.transport_method === "rental"
	) {
		// Sewa dicabut dari event ini (mis. keluar dari grup) → biaya sewa di
		// rekapnya ikut hilang, supaya hutang ke owner tidak tercatat dobel.
		const { transport: _p, ...paidSisa } = paid;
		const { transport: _n, ...notaSisa } = notas;
		await supabase
			.from("crew_rekap")
			.update({
				transport_method: "none",
				transport_cost: 0,
				expense_paid_by: paidSisa,
				expense_nota_urls: notaSisa,
			})
			.eq("id", rekap.id);
	}
	if (rental || e.transport_mode === "rental") {
		const sync = await syncOwnerPaidQueue(e.id, actorId);
		if (!sync.ok) return sync;
	}
	return { ok: true };
}
