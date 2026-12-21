"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getCurrentUser } from "@/lib/auth/get-user";
import { todayWIB } from "@/lib/dates";
import { bagiRata } from "@/lib/events/transport-share";
import { insufficientBalanceError } from "@/lib/finance/balance-guard";
import {
	alasanBelumBisaBayar,
	feeSudahSekalian,
	hitungBayarFee,
	labelTanggal,
	teksGabungan,
} from "@/lib/rekap/fee-sekalian";
import { PROOF_LABEL_RE } from "@/lib/rekap/proof-labels";
import { createClient } from "@/lib/supabase/server";

const FeeRow = z.object({
	assignment_id: z.string().uuid(),
	fee_amount: z.coerce.number().int().nonnegative(),
	bonus_amount: z.coerce.number().int().nonnegative(),
	reimbursement_amount: z.coerce.number().int().nonnegative(),
	payment_notes: z.string().trim().max(500).optional().nullable(),
	// Semua bukti transfer crew ini (boleh lebih dari satu). Kolom lama
	// payment_proof_url diisi bukti pertama demi pembaca lama.
	payment_proof_urls: z.array(z.string().url().max(2000)).max(10).default([]),
	// Jenis tiap bukti (indeks sama dengan payment_proof_urls). Satu transfer
	// bisa sekaligus beberapa jenis: "fee+bonus" (urutan fee, bonus, reimbursement).
	payment_proof_labels: z
		.array(z.string().regex(PROOF_LABEL_RE))
		.max(10)
		.default([]),
	// Ongkos transfer ke rekening crew ini — beda bank tujuan, beda ongkos.
	payment_admin_fee: z.coerce
		.number()
		.int()
		.nonnegative()
		.max(1_000_000)
		.optional(),
});

const SaveCrewFeesSchema = z.object({
	rows: z.array(FeeRow).min(1, "Minimal 1 crew"),
});

export type SaveCrewFeesResponse =
	| { ok: true; updated: number }
	| { ok: false; error: string };

export async function saveCrewFees(
	eventId: string,
	projectId: string,
	rows: Array<{
		assignment_id: string;
		fee_amount: number | string;
		bonus_amount: number | string;
		reimbursement_amount: number | string;
		payment_notes?: string | null;
		payment_proof_urls?: string[];
		payment_proof_labels?: string[];
		payment_admin_fee?: number | string;
	}>,
): Promise<SaveCrewFeesResponse> {
	const me = await getCurrentUser();
	if (!me) return { ok: false, error: "Unauthorized" };
	if (me.profile.role !== "super_admin" && me.profile.role !== "owner") {
		return {
			ok: false,
			error: "Hanya owner/super_admin yang bisa update fee crew",
		};
	}

	const parsed = SaveCrewFeesSchema.safeParse({ rows });
	if (!parsed.success) {
		return {
			ok: false,
			error: parsed.error.issues.map((i) => i.message).join("; "),
		};
	}

	const supabase = await createClient();

	// Ensure crew_assignment belongs to this event (defence in depth)
	const ids = parsed.data.rows.map((r) => r.assignment_id);
	const { data: existing, error: fetchErr } = await supabase
		.from("crew_assignments")
		.select(
			"id, event_id, payment_proof_urls, fee_gabungan, is_paid, fee_amount, bonus_amount, reimbursement_amount, payment_admin_fee",
		)
		.in("id", ids);
	if (fetchErr) return { ok: false, error: fetchErr.message };

	const mismatch = (existing ?? []).find((r) => r.event_id !== eventId);
	if (mismatch) {
		return {
			ok: false,
			error: "Salah satu crew_assignment tidak match event_id",
		};
	}

	// Fee yang sudah ditransfer sekalian di acara lain dikunci (angkanya harus
	// sama dengan yang ditransfer; bukunya menyusul saat settle). Baris itu
	// memakai angka yang tersimpan — TIDAK menolak seluruh simpanan, supaya
	// crew lain di kartu yang sama tetap bisa disimpan. Reimbursement boleh
	// ikut (diisi dari rekap; settle tetap menyamakannya dengan rekap).
	const kunci = await feeSudahSekalian(supabase, eventId, existing ?? []);
	for (const row of parsed.data.rows) {
		const lama = (existing ?? []).find((e) => e.id === row.assignment_id);
		if (!kunci[row.assignment_id] || !lama) continue;
		row.fee_amount = Number(lama.fee_amount ?? 0);
		row.bonus_amount = Number(lama.bonus_amount ?? 0);
		row.payment_admin_fee = Number(lama.payment_admin_fee ?? 0);
	}

	// Each row updates a distinct crew_assignment, so run the updates
	// concurrently (≈1 round-trip wall-clock instead of N sequential) and
	// surface the first failure.
	const feeUpdateResults = await Promise.all(
		parsed.data.rows.map((row) => {
			// Ada bukti BARU (belum tersimpan sebelumnya) → catat waktu unggah.
			const existingRow = (existing ?? []).find(
				(e) => e.id === row.assignment_id,
			);
			const existingProofs =
				(existingRow as { payment_proof_urls?: string[] | null } | undefined)
					?.payment_proof_urls ?? [];
			// Buang URL kembar sambil menjaga pasangan URL ↔ jenisnya.
			const pairs = row.payment_proof_urls
				.map((url, i) => ({ url, label: row.payment_proof_labels[i] ?? "" }))
				.filter((p, i, all) => all.findIndex((q) => q.url === p.url) === i);
			const proofs = pairs.map((p) => p.url);
			const uploadedAt = proofs.some((u) => !existingProofs.includes(u))
				? new Date().toISOString()
				: undefined;

			return supabase
				.from("crew_assignments")
				.update({
					fee_amount: row.fee_amount,
					bonus_amount: row.bonus_amount,
					reimbursement_amount: row.reimbursement_amount,
					payment_notes: row.payment_notes ?? null,
					payment_proof_urls: proofs,
					payment_proof_labels: pairs.map((p) => p.label),
					payment_proof_url: proofs[0] ?? null,
					payment_admin_fee: row.payment_admin_fee ?? 0,
					...(uploadedAt ? { payment_proof_uploaded_at: uploadedAt } : {}),
					updated_at: new Date().toISOString(),
				})
				.eq("id", row.assignment_id);
		}),
	);
	const feeUpdateErr = feeUpdateResults.find((r) => r.error)?.error;
	if (feeUpdateErr) return { ok: false, error: feeUpdateErr.message };
	const updated = parsed.data.rows.length;

	revalidatePath(`/operations/${projectId}/rekap`);
	revalidatePath(`/operations/${projectId}`);
	return { ok: true, updated };
}

// ── Per-crew fee payment (one-stop dari form Fee crew) ─────────────────────
// Cash-basis: settlement meng-akrual fee+bonus+field-expense ke 2-100 Hutang
// Crew. Membayar crew = melunasi porsi crew itu → Dr 2-100 / Cr Bank. Biaya
// admin bank (transfer/VA) ditanggung perusahaan → Dr 5-600 terpisah.
//   per-crew total = fee + bonus + reimbursement (= porsi crew di 2-100).

function newJournalRef(date: Date): string {
	const yyyymmdd = date.toISOString().slice(0, 10).replace(/-/g, "");
	const rand = Math.floor(Math.random() * 0xffffffff)
		.toString(16)
		.padStart(8, "0")
		.toUpperCase();
	return `JE-${yyyymmdd}-${rand}`;
}

const PayCrewFeeSchema = z.object({
	assignment_id: z.string().uuid(),
	// project_id = kode proyek human ("PRJ-20260628-30644"), BUKAN UUID. Hanya
	// dipakai untuk revalidatePath, jadi validasi cukup string non-kosong.
	// (Dulu .uuid() → "Invalid UUID" saat klik Bayar / bayar-sambil-settle.)
	project_id: z.string().trim().min(1).max(64),
	bank_account_code: z.string().trim().min(2).max(20),
	admin_fee: z.coerce.number().int().nonnegative().max(1_000_000).default(0),
	payment_date: z.string().trim().min(8),
	payment_notes: z.string().trim().max(500).optional().nullable(),
	/** Bayar sekalian: keterangan transfer gabungan, ikut di keterangan jurnal. */
	gabungan: z.string().trim().max(200).optional(),
});

export type PayCrewFeeResponse =
	| { ok: true; journalRef?: string }
	| { ok: false; error: string };

export async function payCrewFee(input: {
	assignment_id: string;
	project_id: string;
	bank_account_code: string;
	admin_fee?: number | string;
	payment_date: string;
	payment_notes?: string | null;
	gabungan?: string;
}): Promise<PayCrewFeeResponse> {
	const me = await getCurrentUser();
	if (!me) return { ok: false, error: "Unauthorized" };
	if (me.profile.role !== "super_admin" && me.profile.role !== "owner") {
		return { ok: false, error: "Hanya owner yang bisa bayar fee crew" };
	}

	const parsed = PayCrewFeeSchema.safeParse(input);
	if (!parsed.success) {
		return {
			ok: false,
			error: parsed.error.issues.map((i) => i.message).join("; "),
		};
	}
	const { assignment_id, project_id, bank_account_code, payment_date } =
		parsed.data;
	const adminFee = parsed.data.admin_fee;

	const supabase = await createClient();

	// Read assignment + crew name
	const { data: a, error: aErr } = await supabase
		.from("crew_assignments")
		.select(
			`id, event_id, user_id, fee_amount, bonus_amount, reimbursement_amount, is_paid,
			user:users!crew_assignments_user_id_fkey(full_name)`,
		)
		.eq("id", assignment_id)
		.maybeSingle();
	if (aErr) return { ok: false, error: aErr.message };
	if (!a) return { ok: false, error: "Crew assignment tidak ditemukan" };
	if (a.is_paid) return { ok: false, error: "Fee crew ini sudah dibayar" };

	const total =
		Number(a.fee_amount ?? 0) +
		Number(a.bonus_amount ?? 0) +
		Number(a.reimbursement_amount ?? 0);
	if (total <= 0) {
		return {
			ok: false,
			error: "Total fee crew ini Rp0 — tidak ada yang dibayar",
		};
	}

	// Gate: fee crew WAJIB sudah ter-akrual ke 2-100 Hutang Crew (lihat
	// alasanBelumBisaBayar) — satu aturan untuk bayar satu & bayar sekalian.
	const alasan = await alasanBelumBisaBayar(supabase, a.event_id as string);
	if (alasan) return { ok: false, error: alasan };

	// Validate bank account (kas/bank, aktif)
	const { data: bank, error: bankErr } = await supabase
		.from("chart_of_accounts")
		.select("code, name, is_active, account_type")
		.eq("code", bank_account_code)
		.maybeSingle();
	if (bankErr || !bank) {
		return {
			ok: false,
			error: `Rekening ${bank_account_code} tidak ditemukan`,
		};
	}
	if (!bank.is_active) {
		return { ok: false, error: `Rekening ${bank_account_code} nonaktif` };
	}
	if (bank.account_type !== "asset") {
		return { ok: false, error: "Rekening pembayaran harus kas/bank" };
	}

	const u = Array.isArray(a.user) ? a.user[0] : a.user;
	const crewName = (u as { full_name?: string } | null)?.full_name ?? "crew";
	// Uang jalan yang masih dipegang crew dipotong dari transfer (Cr 1-320).
	const { potong } = await hitungBayarFee(supabase, {
		event_id: a.event_id as string,
		user_id: a.user_id as string,
		fee_amount: a.fee_amount,
		bonus_amount: a.bonus_amount,
		reimbursement_amount: a.reimbursement_amount,
	});
	const cashOut = total - potong + adminFee;

	// Guard saldo: rekening sumber tidak boleh minus gara-gara bayar fee.
	// (Kasus nyata: Kas Tunai Rp0 dipakai bayar 2 fee crew → saldo −383rb.)
	const saldoErr =
		cashOut > 0
			? await insufficientBalanceError(
					supabase,
					bank_account_code,
					(bank.name as string) ?? bank_account_code,
					cashOut,
				)
			: null;
	if (saldoErr) return { ok: false, error: saldoErr };

	// Post journal: Dr 2-100 (total) [+ Dr 5-600 (admin)] / Cr Bank (cashOut)
	const refId = newJournalRef(new Date(payment_date));
	const { data: entry, error: entryErr } = await supabase
		.from("journal_entries")
		.insert({
			ref_id: refId,
			entry_date: payment_date,
			entry_type: "asset_out",
			description: `Bayar fee crew — ${crewName}${parsed.data.gabungan ? ` · ${parsed.data.gabungan}` : ""}`,
			source_type: "crew_payment",
			source_id: assignment_id,
			source_event_id: a.event_id,
			total_amount: total + adminFee,
			created_by: me.profile.id,
		})
		.select("id")
		.single();
	if (entryErr || !entry) {
		return {
			ok: false,
			error: `Gagal catat jurnal: ${entryErr?.message ?? "unknown"}`,
		};
	}

	const lines: Array<{
		entry_id: string;
		account_code: string;
		debit_amount: number;
		credit_amount: number;
		description: string;
		line_order: number;
	}> = [
		{
			entry_id: entry.id,
			account_code: "2-100",
			debit_amount: total,
			credit_amount: 0,
			description: "Pelunasan fee crew (Hutang Crew turun)",
			line_order: 1,
		},
	];
	if (adminFee > 0) {
		lines.push({
			entry_id: entry.id,
			account_code: "5-600",
			debit_amount: adminFee,
			credit_amount: 0,
			description: "Biaya admin/transfer bank",
			line_order: 2,
		});
	}
	if (potong > 0)
		lines.push({
			entry_id: entry.id,
			account_code: "1-320",
			debit_amount: 0,
			credit_amount: potong,
			description: "Dipotong dari uang jalan yang dipegang crew",
			line_order: lines.length + 1,
		});
	if (cashOut > 0)
		lines.push({
			entry_id: entry.id,
			account_code: bank_account_code,
			debit_amount: 0,
			credit_amount: cashOut,
			description: "Pembayaran kas/bank",
			line_order: lines.length + 1,
		});

	const { error: linesErr } = await supabase
		.from("journal_lines")
		.insert(lines);
	if (linesErr) {
		await supabase.from("journal_entries").delete().eq("id", entry.id);
		return { ok: false, error: `Gagal catat jurnal: ${linesErr.message}` };
	}

	// Mark paid + payment metadata
	const { error: updErr } = await supabase
		.from("crew_assignments")
		.update({
			is_paid: true,
			paid_at: new Date().toISOString(),
			paid_via_account: bank_account_code,
			...(parsed.data.payment_notes !== undefined
				? { payment_notes: parsed.data.payment_notes }
				: {}),
			updated_at: new Date().toISOString(),
		})
		.eq("id", assignment_id);
	if (updErr) {
		// Roll back the journal so we never mark-unpaid-but-posted.
		await supabase.from("journal_lines").delete().eq("entry_id", entry.id);
		await supabase.from("journal_entries").delete().eq("id", entry.id);
		return { ok: false, error: `Gagal tandai lunas: ${updErr.message}` };
	}

	if (potong > 0)
		await supabase.from("uang_jalan").insert({
			event_id: a.event_id,
			user_id: a.user_id,
			kind: "potong_fee",
			amount: potong,
			journal_id: entry.id,
			created_by: me.profile.id,
			note: "Dipotong saat bayar fee",
		});

	revalidatePath(`/operations/${project_id}/rekap`);
	revalidatePath(`/operations/${project_id}`);
	revalidatePath("/finance");
	revalidatePath("/finance/reconciliation");
	return { ok: true, journalRef: refId };
}

const SekalianSchema = z.object({
	assignment_ids: z.array(z.string().uuid()).min(2).max(10),
	bank_account_code: z.string().trim().min(2).max(20),
	admin_fee: z.coerce.number().int().nonnegative().max(1_000_000).default(0),
	payment_date: z.string().trim().min(8),
	proof_urls: z.array(z.string().url().max(2000)).max(10).default([]),
	proof_labels: z.array(z.string().regex(PROOF_LABEL_RE)).max(10).default([]),
});

/**
 * Bayar fee satu crew untuk beberapa event dengan SATU transfer (owner 30 Nov
 * 2026; lintas tanggal sejak 12 Des 2026 — bayar crew mingguan). Pembukuan tetap per event: tiap event satu
 * jurnal bayar fee (Hutang Crew event itu lunas, potongan uang jalan di event
 * asalnya), biaya admin dibagi rata (bukan dobel), jadi jumlah Cr bank semua
 * jurnal = angka transfer. Bukti transfer yang sama menempel di semua event.
 */
export async function payCrewFeesSekalian(
	input: z.input<typeof SekalianSchema>,
): Promise<
	| { ok: true; dibayar: number; transfer: number; rincian: string }
	| { ok: false; error: string }
> {
	const me = await getCurrentUser();
	if (!me) return { ok: false, error: "Unauthorized" };
	if (me.profile.role !== "super_admin" && me.profile.role !== "owner")
		return { ok: false, error: "Hanya owner yang bisa bayar fee crew" };
	const parsed = SekalianSchema.safeParse(input);
	if (!parsed.success)
		return {
			ok: false,
			error: parsed.error.issues.map((i) => i.message).join("; "),
		};
	const d = parsed.data;
	const supabase = await createClient();

	const { data: rows, error } = await supabase
		.from("crew_assignments")
		.select(
			`id, event_id, user_id, fee_amount, bonus_amount, reimbursement_amount, is_paid, payment_proof_urls, payment_proof_labels,
			user:users!crew_assignments_user_id_fkey(full_name),
			event:events(project_id, client_name, event_date, start_time)`,
		)
		.in("id", d.assignment_ids);
	if (error) return { ok: false, error: error.message };
	const list = (rows ?? []).map((r) => ({
		...r,
		ev: (Array.isArray(r.event) ? r.event[0] : r.event) as {
			project_id: string;
			client_name: string | null;
			event_date: string;
			start_time: string | null;
		},
	}));
	if (list.length !== d.assignment_ids.length)
		return { ok: false, error: "Ada fee crew yang tidak ditemukan" };
	if (new Set(list.map((r) => r.user_id)).size > 1)
		return { ok: false, error: "Bayar sekalian hanya untuk satu crew" };

	// Cek SEMUA dulu sebelum ada yang dibayar — supaya tidak setengah jalan.
	for (const r of list) {
		const nama = r.ev.client_name ?? "event";
		if (r.is_paid) return { ok: false, error: `Fee di ${nama} sudah dibayar` };
		const alasan = await alasanBelumBisaBayar(supabase, r.event_id as string);
		if (alasan) return { ok: false, error: `${nama}: ${alasan}` };
	}
	const urut = [...list].sort(
		(a, b) =>
			a.ev.event_date.localeCompare(b.ev.event_date) ||
			String(a.ev.start_time ?? "").localeCompare(
				String(b.ev.start_time ?? ""),
			),
	);
	const hitung = await Promise.all(
		urut.map((r) =>
			hitungBayarFee(supabase, {
				event_id: r.event_id as string,
				user_id: r.user_id as string,
				fee_amount: r.fee_amount,
				bonus_amount: r.bonus_amount,
				reimbursement_amount: r.reimbursement_amount,
			}),
		),
	);
	if (hitung.some((h) => h.total <= 0))
		return { ok: false, error: "Ada event dengan total fee Rp0" };
	const transfer = hitung.reduce(
		(t, h) => t + Math.max(0, h.total - h.potong),
		0,
	);
	const admin = bagiRata(d.admin_fee, urut.length);
	const nama = (r: (typeof urut)[number]) => r.ev.client_name ?? "event";
	const gabungan = teksGabungan(urut.map(nama));

	const dibayar: string[] = [];
	for (const [i, r] of urut.entries()) {
		const res = await payCrewFee({
			assignment_id: r.id as string,
			project_id: r.ev.project_id,
			bank_account_code: d.bank_account_code,
			admin_fee: admin[i],
			payment_date: d.payment_date,
			gabungan,
		});
		if (!res.ok)
			return {
				ok: false,
				error: `${nama(r)}: ${res.error}${dibayar.length ? ` — yang sudah terbayar: ${dibayar.join(", ")} (bisa dibatalkan per event)` : ""}`,
			};
		dibayar.push(nama(r));
	}

	// Bukti transfer yang sama menempel di semua event (tanpa kembar).
	if (d.proof_urls.length > 0) {
		const now = new Date().toISOString();
		for (const r of urut) {
			const pairs = [
				...((r.payment_proof_urls as string[] | null) ?? []).map((url, i) => ({
					url,
					label: ((r.payment_proof_labels as string[] | null) ?? [])[i] ?? "",
				})),
				...d.proof_urls.map((url, i) => ({
					url,
					label: d.proof_labels[i] ?? "",
				})),
			].filter((p, i, all) => all.findIndex((q) => q.url === p.url) === i);
			await supabase
				.from("crew_assignments")
				.update({
					payment_proof_urls: pairs.map((p) => p.url),
					payment_proof_labels: pairs.map((p) => p.label),
					payment_proof_url: pairs[0]?.url ?? null,
					payment_proof_uploaded_at: now,
					updated_at: now,
				})
				.eq("id", r.id as string);
			revalidatePath(`/operations/${r.ev.project_id}/rekap`);
		}
	}

	const u = Array.isArray(urut[0].user) ? urut[0].user[0] : urut[0].user;
	const satuHari = new Set(urut.map((r) => r.ev.event_date)).size === 1;
	const tgl = new Date(`${urut[0].ev.event_date}T00:00:00Z`).toLocaleDateString(
		"id-ID",
		{ day: "numeric", month: "long", timeZone: "UTC" },
	);
	const rp = (n: number) => `Rp${n.toLocaleString("id-ID")}`;
	const potongTotal = hitung.reduce((t, h) => t + h.potong, 0);
	const rincian = [
		`Fee ${(u as { full_name?: string } | null)?.full_name ?? "crew"}${satuHari ? ` ${tgl}` : ""}:`,
		...urut.map(
			(r, i) =>
				`• ${satuHari ? "" : `${labelTanggal(r.ev.event_date)} · `}${nama(r)} ${rp(hitung[i].total)}`,
		),
		...(potongTotal > 0 ? [`Dipotong sisa uang jalan ${rp(potongTotal)}`] : []),
		`Ditransfer ${rp(transfer)}`,
	].join("\n");
	return { ok: true, dibayar: dibayar.length, transfer, rincian };
}

const GabunganSchema = z.object({
	assignment_id: z.string().uuid(),
	/** Fee crew yang sama di event lain yang ikut satu transfer. Kosong = lepas grup. */
	ikut_ids: z.array(z.string().uuid()).max(10),
	admin_total: z.coerce.number().int().nonnegative().max(1_000_000).default(0),
	/** Rekening rencana "transfer saat settle" — dinyalakan juga di event lain. */
	plan_account: z.string().trim().min(2).max(20).nullish(),
	/**
	 * Fee crew yang sama di event lain hari itu, diisi manual owner di kotak
	 * gabungan (mis. paket event kedua lebih lama). Hanya event yang belum
	 * di-settle & fee belum dibayar.
	 */
	fee_lain: z
		.array(
			z.object({
				id: z.string().uuid(),
				fee: z.coerce.number().int().nonnegative().max(100_000_000),
				// Bonus event lain juga bisa diatur dari kotak gabungan (Rama 21 Des).
				bonus: z.coerce
					.number()
					.int()
					.nonnegative()
					.max(100_000_000)
					.optional(),
			}),
		)
		.max(10)
		.default([]),
});

/**
 * Transfer gabungan SEBELUM settle (owner 30 Nov 2026, DR-072): owner transfer
 * sekali untuk beberapa event crew itu (lintas tanggal sejak 12 Des 2026), unggah bukti sekali. Di sini:
 * semua fee itu ditandai satu grup, bukti ditempel ke semuanya, biaya admin
 * dibagi rata (payment_admin_fee per event), dan rencana "transfer saat
 * settle" dinyalakan di event lain yang belum di-settle. Uangnya baru masuk
 * buku saat tiap event di-settle (postSettleQueue → payCrewFee).
 */
export async function aturFeeGabungan(
	input: z.input<typeof GabunganSchema>,
): Promise<{ ok: true; anggota: number } | { ok: false; error: string }> {
	const me = await getCurrentUser();
	if (!me) return { ok: false, error: "Unauthorized" };
	if (me.profile.role !== "super_admin" && me.profile.role !== "owner")
		return { ok: false, error: "Hanya owner yang bisa mengatur ini" };
	const parsed = GabunganSchema.safeParse(input);
	if (!parsed.success)
		return {
			ok: false,
			error: parsed.error.issues.map((i) => i.message).join("; "),
		};
	const d = parsed.data;
	const supabase = await createClient();
	const SEL = `id, event_id, user_id, is_paid, fee_amount, bonus_amount, reimbursement_amount, fee_gabungan, payment_proof_urls, payment_proof_labels,
		event:events(project_id, client_name, event_date, start_time, status, deleted_at)`;
	type Ev = {
		project_id: string;
		client_name: string | null;
		event_date: string;
		start_time: string | null;
		status: string;
		deleted_at: string | null;
	};
	const ev = (r: { event: unknown }) =>
		(Array.isArray(r.event) ? r.event[0] : r.event) as Ev;

	const { data: self } = await supabase
		.from("crew_assignments")
		.select(SEL)
		.eq("id", d.assignment_id)
		.maybeSingle();
	if (!self) return { ok: false, error: "Fee crew tidak ditemukan" };

	// Fee event lain yang diubah owner — sebelum grup diatur, supaya angka di
	// event itu (rekap, rencana bayar, settle) langsung ikut yang baru.
	if (d.fee_lain.length) {
		const { data: target } = await supabase
			.from("crew_assignments")
			.select(SEL)
			.in(
				"id",
				d.fee_lain.map((f) => f.id),
			);
		for (const f of d.fee_lain) {
			const t = (target ?? []).find((x) => x.id === f.id);
			if (!t) return { ok: false, error: "Fee event lain tidak ditemukan" };
			const nama = ev(t).client_name ?? "Event lain";
			if (t.user_id !== self.user_id)
				return { ok: false, error: `${nama}: bukan crew yang sama` };
			if (t.is_paid || ev(t).status === "completed" || ev(t).deleted_at)
				return {
					ok: false,
					error: `${nama} sudah di-settle / fee sudah dibayar — ubah fee-nya di rekap ${nama}`,
				};
			const { error } = await supabase
				.from("crew_assignments")
				.update({
					fee_amount: f.fee,
					...(f.bonus === undefined ? {} : { bonus_amount: f.bonus }),
					updated_at: new Date().toISOString(),
				})
				.eq("id", f.id);
			if (error) return { ok: false, error: error.message };
			revalidatePath(`/operations/${ev(t).project_id}/rekap`);
		}
	}

	const lama = self.fee_gabungan
		? ((
				await supabase
					.from("crew_assignments")
					.select("id")
					.eq("fee_gabungan", self.fee_gabungan as string)
			).data ?? [])
		: [];

	const ids = [...new Set([d.assignment_id, ...d.ikut_ids])];
	const lepas = lama
		.map((r) => r.id as string)
		.filter((id) => !ids.includes(id) || d.ikut_ids.length === 0);
	if (lepas.length)
		await supabase
			.from("crew_assignments")
			.update({ fee_gabungan: null })
			.in("id", lepas);
	if (d.ikut_ids.length === 0) return { ok: true, anggota: 0 };

	const { data: rows } = await supabase
		.from("crew_assignments")
		.select(SEL)
		.in("id", ids);
	const anggota = (rows ?? []).sort(
		(a, b) =>
			ev(a).event_date.localeCompare(ev(b).event_date) ||
			String(ev(a).start_time ?? "").localeCompare(
				String(ev(b).start_time ?? ""),
			),
	);
	if (anggota.length !== ids.length)
		return { ok: false, error: "Ada fee crew yang tidak ditemukan" };
	if (new Set(anggota.map((r) => r.user_id)).size > 1)
		return { ok: false, error: "Transfer gabungan hanya untuk satu crew" };
	const masalah = anggota.find(
		(r) => r.is_paid || ev(r).deleted_at || ev(r).status === "cancelled",
	);
	if (masalah)
		return {
			ok: false,
			error: `${ev(masalah).client_name ?? "Event"}: fee sudah dibayar atau event dibatalkan`,
		};

	const grup = (self.fee_gabungan as string | null) ?? crypto.randomUUID();
	const admin = bagiRata(d.admin_total, anggota.length);
	const bukti = ((self.payment_proof_urls as string[] | null) ?? []).map(
		(url, i) => ({
			url,
			label: ((self.payment_proof_labels as string[] | null) ?? [])[i] ?? "",
		}),
	);
	for (const [i, r] of anggota.entries()) {
		const pairs = [
			...((r.payment_proof_urls as string[] | null) ?? []).map((url, j) => ({
				url,
				label: ((r.payment_proof_labels as string[] | null) ?? [])[j] ?? "",
			})),
			...bukti,
		].filter((p, j, all) => all.findIndex((q) => q.url === p.url) === j);
		const { error } = await supabase
			.from("crew_assignments")
			.update({
				fee_gabungan: grup,
				payment_admin_fee: admin[i],
				payment_proof_urls: pairs.map((p) => p.url),
				payment_proof_labels: pairs.map((p) => p.label),
				payment_proof_url: pairs[0]?.url ?? null,
				updated_at: new Date().toISOString(),
			})
			.eq("id", r.id as string);
		if (error) return { ok: false, error: error.message };
		revalidatePath(`/operations/${ev(r).project_id}/rekap`);
	}

	// Rencana "transfer saat settle" di event lain yang belum di-settle —
	// rekening yang sudah dipilih owner di sana tidak ditimpa.
	if (d.plan_account) {
		for (const r of anggota) {
			if (r.event_id === self.event_id || ev(r).status === "completed")
				continue;
			const { data: ada } = await supabase
				.from("event_settle_queue")
				.select("id")
				.eq("event_id", r.event_id as string)
				.eq("kind", "crew_fee")
				.is("posted_at", null)
				.maybeSingle();
			if (ada) continue;
			const { data: semua } = await supabase
				.from("crew_assignments")
				.select("fee_amount, bonus_amount, reimbursement_amount, is_paid")
				.eq("event_id", r.event_id as string);
			const amount = (semua ?? [])
				.filter((x) => !x.is_paid)
				.reduce(
					(t, x) =>
						t +
						Number(x.fee_amount ?? 0) +
						Number(x.bonus_amount ?? 0) +
						Number(x.reimbursement_amount ?? 0),
					0,
				);
			if (amount <= 0) continue;
			const { error } = await supabase.from("event_settle_queue").insert({
				event_id: r.event_id,
				kind: "crew_fee",
				amount,
				account_code: d.plan_account,
				admin_fee: 0,
				created_by: me.profile.id,
			});
			if (error) return { ok: false, error: error.message };
		}
	}
	return { ok: true, anggota: anggota.length };
}

export type UnpayCrewFeeResponse = { ok: true } | { ok: false; error: string };

/** Batalkan pembayaran fee crew: reversing journal + buka kembali status. */
export async function unpayCrewFee(input: {
	assignment_id: string;
	project_id: string;
}): Promise<UnpayCrewFeeResponse> {
	const me = await getCurrentUser();
	if (!me) return { ok: false, error: "Unauthorized" };
	if (me.profile.role !== "super_admin" && me.profile.role !== "owner") {
		return { ok: false, error: "Hanya owner yang bisa batalkan pembayaran" };
	}
	const { assignment_id, project_id } = input;

	const supabase = await createClient();
	const { data: a } = await supabase
		.from("crew_assignments")
		.select("id, is_paid")
		.eq("id", assignment_id)
		.maybeSingle();
	if (!a) return { ok: false, error: "Crew assignment tidak ditemukan" };
	if (!a.is_paid) return { ok: false, error: "Fee crew ini belum dibayar" };

	// Find the (non-reversed) payment journal posted by payCrewFee.
	const { data: entry, error: entryErr } = await supabase
		.from("journal_entries")
		.select("id, total_amount, entry_date")
		.eq("source_type", "crew_payment")
		.eq("source_id", assignment_id)
		.eq("is_reversed", false)
		.order("created_at", { ascending: false })
		.limit(1)
		.maybeSingle();

	// Kalau read ini gagal dan error-nya dibuang, `entry` jadi null → SELURUH
	// blok pembalikan di bawah dilewati → crew ditandai belum dibayar dan
	// fungsi mengembalikan { ok: true }, sementara jurnal kas keluar aslinya
	// tetap terposting. Owner lalu membayar fee yang sama untuk KEDUA kalinya.
	if (entryErr) {
		return {
			ok: false,
			error: `Gagal membaca jurnal pembayaran: ${entryErr.message}. Pembatalan dibatalkan supaya fee tidak terbayar dua kali.`,
		};
	}

	if (entry) {
		const { data: origLines, error: origLinesErr } = await supabase
			.from("journal_lines")
			.select("account_code, debit_amount, credit_amount, description")
			.eq("entry_id", entry.id);

		// Tanpa baris asli, pembalikan akan tercipta sebagai header bertotal
		// tapi tanpa satu pun baris → jurnal tidak balance.
		if (origLinesErr) {
			return {
				ok: false,
				error: `Gagal membaca baris jurnal: ${origLinesErr.message}. Pembatalan dibatalkan.`,
			};
		}

		const today = todayWIB();
		const { data: rev, error: revErr } = await supabase
			.from("journal_entries")
			.insert({
				ref_id: newJournalRef(new Date()),
				entry_date: today,
				entry_type: "reversal",
				description: "Pembatalan bayar fee crew",
				source_type: "crew_payment_reversal",
				source_id: assignment_id,
				source_event_id: null,
				total_amount: entry.total_amount,
				created_by: me.profile.id,
			})
			.select("id")
			.single();
		if (revErr || !rev) {
			return {
				ok: false,
				error: `Gagal buat jurnal pembalik: ${revErr?.message ?? "unknown"}`,
			};
		}
		// Mirror lines: swap debit ↔ credit.
		const reversed = (origLines ?? []).map((l, i) => ({
			entry_id: rev.id,
			account_code: l.account_code as string,
			debit_amount: Number(l.credit_amount ?? 0),
			credit_amount: Number(l.debit_amount ?? 0),
			description: `Pembalik — ${l.description ?? ""}`.slice(0, 200),
			line_order: i + 1,
		}));
		if (reversed.length > 0) {
			const { error: revLinesErr } = await supabase
				.from("journal_lines")
				.insert(reversed);
			if (revLinesErr) {
				await supabase.from("journal_entries").delete().eq("id", rev.id);
				return {
					ok: false,
					error: `Gagal buat jurnal pembalik: ${revLinesErr.message}`,
				};
			}
		}
		await supabase
			.from("journal_entries")
			.update({ is_reversed: true, reversed_by_entry_id: rev.id })
			.eq("id", entry.id);
		// Potongan uang jalan ikut batal → uang jalan kembali tercatat dipegang crew.
		await supabase
			.from("uang_jalan")
			.update({ is_reversed: true })
			.eq("journal_id", entry.id)
			.eq("kind", "potong_fee");
	}

	const { error: updErr } = await supabase
		.from("crew_assignments")
		.update({
			is_paid: false,
			paid_at: null,
			paid_via_account: null,
			updated_at: new Date().toISOString(),
		})
		.eq("id", assignment_id);
	if (updErr) return { ok: false, error: updErr.message };

	revalidatePath(`/operations/${project_id}/rekap`);
	revalidatePath(`/operations/${project_id}`);
	revalidatePath("/finance");
	revalidatePath("/finance/reconciliation");
	return { ok: true };
}

const AddonSplitSchema = z.object({
	photomagnet_paid: z.coerce.number().int().nonnegative(),
	photomagnet_bonus: z.coerce.number().int().nonnegative(),
	keychain_paid: z.coerce.number().int().nonnegative(),
	keychain_bonus: z.coerce.number().int().nonnegative(),
});

export type SaveAddonSplitResponse =
	| { ok: true }
	| { ok: false; error: string };

export async function saveAddonSplit(
	recapId: string,
	eventId: string,
	projectId: string,
	input: {
		photomagnet_paid: number | string;
		photomagnet_bonus: number | string;
		keychain_paid: number | string;
		keychain_bonus: number | string;
	},
): Promise<SaveAddonSplitResponse> {
	const me = await getCurrentUser();
	if (!me) return { ok: false, error: "Unauthorized" };
	if (me.profile.role !== "super_admin" && me.profile.role !== "owner") {
		return {
			ok: false,
			error: "Hanya owner/super_admin yang bisa update split addon",
		};
	}

	const parsed = AddonSplitSchema.safeParse(input);
	if (!parsed.success) {
		return {
			ok: false,
			error: parsed.error.issues.map((i) => i.message).join("; "),
		};
	}

	const supabase = await createClient();

	// Block update if recap already locked
	const { data: recap, error: fetchErr } = await supabase
		.from("crew_rekap")
		.select("id, locked, event_id")
		.eq("id", recapId)
		.maybeSingle();
	if (fetchErr) return { ok: false, error: fetchErr.message };
	if (!recap) return { ok: false, error: "Recap tidak ditemukan" };
	if (recap.event_id !== eventId)
		return { ok: false, error: "Recap tidak match event" };
	if (recap.locked) {
		return {
			ok: false,
			error: "Recap sudah locked. Reopen settlement dulu kalau perlu edit.",
		};
	}

	const { error } = await supabase
		.from("crew_rekap")
		.update({
			photomagnet_paid: parsed.data.photomagnet_paid,
			photomagnet_bonus: parsed.data.photomagnet_bonus,
			keychain_paid: parsed.data.keychain_paid,
			keychain_bonus: parsed.data.keychain_bonus,
			updated_at: new Date().toISOString(),
		})
		.eq("id", recapId);
	if (error) return { ok: false, error: error.message };

	revalidatePath(`/operations/${projectId}/rekap`);
	revalidatePath(`/operations/${projectId}`);
	return { ok: true };
}
