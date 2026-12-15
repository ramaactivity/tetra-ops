import { formatRupiah } from "@/lib/format";
import { transferFeeCrew } from "@/lib/rekap/uang-jalan";

/** Satu baris kartu "Yang perlu ditransfer". */
export type TransferRow = {
	key: string;
	name: string;
	/** Untuk apa — satu baris pendek. */
	what: string;
	amount: number;
	/** users.bank_account apa adanya ("BCA 123… a.n. …"), kalau tercatat. */
	rekening: string | null;
	paid: boolean;
};

type CrewRow = {
	assignment_id: string;
	user_id?: string | null;
	user_full_name: string;
	user_nickname?: string | null;
	fee_amount: number;
	bonus_amount: number;
	reimbursement_amount: number;
	is_paid: boolean;
};

type Commission = {
	payeeName: string | null;
	amount: number;
	isPaid: boolean;
	paidAmount: number;
};

/**
 * Susun daftar transfer satu acara. Crew memakai transferFeeCrew (rumus yang
 * sama dengan kartu Fee crew), komisi dari state kartu Komisi, sewa mobil
 * hanya kalau dibayar dari rekening Tetra (dibayar owner = hutang ke owner,
 * bukan transfer dari rekening).
 */
export function susunDaftarTransfer(input: {
	crew: CrewRow[];
	uangJalanSisa: Record<string, number>;
	byCrew: Record<string, number> | undefined;
	partner: (Commission & { kind: "vendor" | "relasi" }) | null;
	partnerUserId: string | null;
	sales: Commission & { userId: string | null };
	rekeningOf: (userId: string) => string | null;
	sewa: {
		vehicle: string;
		dari: string;
		total: number;
		acara: number;
		/** Acara lain di grup mobil yang sama yang sudah di-settle (transfernya di sana). */
		lunasDi?: string | null;
	} | null;
	/**
	 * Hutang Tetra ke owner yang BELUM lunas dari acara ini (sisa per item dari
	 * kartu Hutang-piutang owner — pelunasan menutup item paling lama dulu).
	 */
	owners?: Array<{
		id: string;
		name: string;
		sisa: number;
		/** Total hutang acara ini (termasuk yang sudah dilunasi). */
		total?: number;
		items: string[];
	}>;
	/** Pengeluaran lain yang antre dibayar dari kas/bank Tetra saat settle. */
	lain?: Array<{ id: string; name: string; amount: number }>;
	/**
	 * Fee yang sudah ikut "Transfer sekalian" (DR-072) dari acara lain: uangnya
	 * sudah keluar, bukunya menyusul saat acara ini di-settle. assignment_id →
	 * nama acara tempat transfernya.
	 */
	sekalian?: Record<string, string>;
	/**
	 * Acara lain yang ikut "Transfer sekalian" crew ini (grup fee_gabungan yang
	 * sama, belum dibayar): satu transfer, jadi nominalnya dijumlah di sini.
	 * assignment_id → [{ nama acara, nominal bersih }].
	 */
	gabung?: Record<string, Array<{ nama: string; bersih: number }>>;
	isSettled: boolean;
}): TransferRow[] {
	const rows: TransferRow[] = [];

	for (const r of input.crew) {
		const total = r.fee_amount + r.bonus_amount + r.reimbursement_amount;
		const uj = r.user_id
			? transferFeeCrew(
					r,
					input.uangJalanSisa[r.user_id],
					input.byCrew?.[r.user_id],
				)
			: null;
		const amount = uj?.transfer ?? total;
		if (amount <= 0 && !r.is_paid) continue;
		const ganti = r.user_id ? (input.byCrew?.[r.user_id] ?? 0) : 0;
		const sekalian = r.is_paid ? undefined : input.sekalian?.[r.assignment_id];
		if (sekalian) {
			rows.push({
				key: `crew:${r.assignment_id}`,
				name: r.user_nickname || r.user_full_name,
				what: `Sudah ditransfer sekalian di ${sekalian} · tercatat saat settle`,
				amount,
				rekening: r.user_id ? input.rekeningOf(r.user_id) : null,
				paid: true,
			});
			continue;
		}
		const ikut = r.is_paid ? [] : (input.gabung?.[r.assignment_id] ?? []);
		rows.push({
			key: `crew:${r.assignment_id}`,
			name: r.user_nickname || r.user_full_name,
			what: [
				ganti > 0 || r.reimbursement_amount > 0
					? "Fee + ganti biaya lapangan"
					: "Fee crew",
				ikut.length > 0
					? `sekalian ${ikut.map((g) => `${g.nama} ${formatRupiah(g.bersih)}`).join(", ")}`
					: null,
				// Hanya kalau SISA uang jalan ikut dipotong (bukan sekadar biaya
				// lapangan yang memang dibayar pakai uang jalan).
				uj && uj.dariUj > ganti ? "sudah dipotong sisa uang jalan" : null,
			]
				.filter(Boolean)
				.join(" · "),
			amount: amount + ikut.reduce((t, g) => t + g.bersih, 0),
			rekening: r.user_id ? input.rekeningOf(r.user_id) : null,
			paid: r.is_paid,
		});
	}

	const p = input.partner;
	if (p && p.amount > 0)
		rows.push({
			key: "komisi:partner",
			name: p.payeeName || (p.kind === "vendor" ? "Vendor" : "Relasi"),
			what: p.kind === "vendor" ? "Komisi vendor" : "Komisi relasi",
			amount: p.isPaid && p.paidAmount > 0 ? p.paidAmount : p.amount,
			rekening: input.partnerUserId
				? input.rekeningOf(input.partnerUserId)
				: null,
			paid: p.isPaid,
		});

	const s = input.sales;
	if (s.userId && s.amount > 0)
		rows.push({
			key: "komisi:sales",
			name: s.payeeName || "Sales",
			what: "Komisi sales",
			amount: s.isPaid && s.paidAmount > 0 ? s.paidAmount : s.amount,
			rekening: input.rekeningOf(s.userId),
			paid: s.isPaid,
		});

	const w = input.sewa;
	if (w && w.total > 0)
		rows.push({
			key: "sewa",
			name: w.vehicle,
			what: `Sewa mobil dari rekening ${w.dari}${w.acara > 1 ? ` · total ${w.acara} acara` : ""}${!input.isSettled && w.lunasDi ? ` · sudah dibayar di ${w.lunasDi}` : ""}`,
			amount: w.total,
			rekening: null,
			paid: input.isSettled || Boolean(w.lunasDi),
		});

	for (const o of input.owners ?? [])
		if (o.sisa > 0 || (o.total ?? 0) > 0)
			rows.push({
				key: `owner:${o.id}`,
				name: o.name,
				what: `Hutang ke owner · ${o.items.join(", ")}`,
				amount: o.sisa > 0 ? o.sisa : (o.total ?? 0),
				rekening: input.rekeningOf(o.id),
				paid: o.sisa <= 0,
			});

	for (const l of input.lain ?? [])
		if (l.amount > 0)
			rows.push({
				key: `lain:${l.id}`,
				name: l.name,
				what: "Pengeluaran lain · dibayar saat settle",
				amount: l.amount,
				rekening: null,
				paid: false,
			});

	// Belum dibayar dulu; urutan asli dipertahankan di dalam tiap kelompok.
	return [...rows.filter((r) => !r.paid), ...rows.filter((r) => r.paid)];
}
