"use client";

import {
	Check,
	CheckCircle2,
	CreditCard,
	ExternalLink,
	HandCoins,
	Info,
	Loader2,
	type LucideIcon,
	Plus,
	Upload,
	UserRound,
	Wallet,
	X,
} from "lucide-react";
import { useRouter } from "next/navigation";
import {
	type ReactNode,
	useEffect,
	useRef,
	useState,
	useTransition,
} from "react";
import {
	CorrectPayerDialog,
	type PayerOptions,
} from "@/components/rekap/correct-payer-dialog";
import { AutoSaveStatus, useAutoSave } from "@/components/rekap/use-auto-save";
import { Button } from "@/components/ui/button";
import { Combobox } from "@/components/ui/combobox";
import { Input } from "@/components/ui/input";
import { RupiahInput } from "@/components/ui/rupiah-input";
import { Switch } from "@/components/ui/switch";
import { toast } from "@/components/ui/toaster";
import {
	aturFeeGabungan,
	payCrewFee,
	payCrewFeesSekalian,
	saveCrewFees,
	unpayCrewFee,
} from "@/lib/actions/crew-fees";
import {
	queueCrewFeePayment,
	removeQueuedEntry,
} from "@/lib/actions/settle-queue";
import { todayWIB } from "@/lib/dates";
import { formatRupiah } from "@/lib/format";
import { emitCatatPrefill } from "@/lib/rekap/catat-prefill";
import type { FeeSekalian } from "@/lib/rekap/fee-sekalian";
import {
	guessProofLabel,
	proofParts,
	toggleProofPart,
} from "@/lib/rekap/proof-labels";
import { transferFeeCrew } from "@/lib/rekap/uang-jalan";
import { cn } from "@/lib/utils";

export type CrewAssignmentRow = {
	assignment_id: string;
	/** users.id — dipakai mencocokkan siapa yang submit rekap (saran reimburse). */
	user_id?: string | null;
	user_full_name: string;
	/** Nama panggilan (users.nickname) — nama yang sama dipakai di rincian biaya. */
	user_nickname?: string | null;
	role_in_event: "lead" | "asisten" | "crew_c";
	fee_amount: number;
	bonus_amount: number;
	reimbursement_amount: number;
	payment_notes: string | null;
	/** Semua bukti transfer crew ini (boleh lebih dari satu). */
	payment_proof_urls: string[];
	/** Jenis tiap bukti (indeks sama): fee | bonus | reimbursement | "". */
	payment_proof_labels: string[];
	/** Ongkos transfer ke rekening crew ini (beda bank tujuan, beda ongkos). */
	payment_admin_fee: number;
	/** Grup transfer gabungan beberapa event (DR-072). */
	fee_gabungan?: string | null;
	is_paid: boolean;
	paid_via_account?: string | null;
	paid_at?: string | null;
};

export type CashAccountOption = {
	code: string;
	name: string;
	/** Saldo live (debit−credit). Dipakai disable rekening yang tidak cukup. */
	balance?: number;
};

type Props = {
	eventId: string;
	projectId: string;
	rows: CrewAssignmentRow[];
	fieldExpenseBreakdown?: {
		total: number;
		/** Porsi yang DITALANGI crew — inilah yang perlu di-rembers. */
		crewFrontedTotal: number;
		/** Porsi yang dibayar owner langsung — bukan hutang ke crew. */
		ownerPaidTotal: number;
		/**
		 * Porsi yang dibayar langsung dari saldo perusahaan (kartu e-toll/kas/
		 * bank). Bukan hutang ke crew DAN bukan urusan Catat transaksi —
		 * settlement sudah mengkredit rekeningnya sendiri.
		 */
		cardPaidTotal: number;
		items: Array<{
			/** Kunci koreksi pembayar (transport/…/lainnya:<i>). */
			key?: string;
			/** Nilai expense_paid_by apa adanya. */
			rawPayer?: string;
			/** Owner tertentu yang membayar ('owner:<id>') — jadi hutang ke dia. */
			ownerId?: string | null;
			label: string;
			amount: number;
			paidBy: "crew" | "owner" | "card";
			/** users.id penalang — null kalau belum ditentukan siapa. */
			payerUserId: string | null;
			payerName: string | null;
			/** Deep-link Catat transaksi terprefill (item dibayar owner). */
			catatPrefill?: { categoryId: string; amount: number; note: string };
			catatRecorded?: boolean;
		}>;
		/** Total talangan per crew (users.id) — dasar auto-isi reimbursement. */
		byCrew: Record<string, number>;
		/** Talangan crew yang belum ditentukan penalangnya (rekap lama). */
		unattributedTotal: number;
	};
	/**
	 * users.id crew yang submit rekap — dia yang paling mungkin menalangi biaya
	 * lapangan, jadi dipakai untuk saran satu-klik "Isi otomatis ke …".
	 */
	submittedByUserId?: string | null;
	readOnly?: boolean;
	/**
	 * Fee yang sudah ikut "Transfer sekalian" di acara lain (feeSudahSekalian):
	 * assignment_id → nama acara. Dikunci supaya tetap sama dengan yang
	 * ditransfer; bukunya menyusul saat settle.
	 */
	terkunci?: Record<string, string>;
	/**
	 * Ada kartu e-toll/e-money terdaftar? Kalau belum, owner tidak punya cara
	 * menandai "dibayar pakai kartu" dan biayanya terpaksa jatuh ke "dibayar
	 * owner" — jadi di sinilah jalan keluarnya ditunjukkan.
	 */
	hasEmoneyCard?: boolean;
	/** Pilihan pembayar untuk dialog "Koreksi pembayar" (pre-settle saja). */
	payerOptions?: PayerOptions;
	/** Post-settle: enable per-crew "Bayar fee" (posts Dr 2-100 / Cr Bank). */
	allowPayment?: boolean;
	cashAccounts?: CashAccountOption[];
	/** Uang jalan yang akan dipotong saat bayar, per assignment_id (DR-049). */
	uangJalanPotong?: Record<string, number>;
	/**
	 * Uang jalan yang diberikan owner, per users.id (DR-049). Biaya yang
	 * "ditalangi" pemegangnya sebenarnya dibayar pakai uang jalan ini.
	 */
	uangJalanDiberi?: Record<string, number>;
	/**
	 * Sisa uang jalan di tangan crew (negatif = kurang) — angka yang sama
	 * dengan panel uang jalan. Tidak ada = sudah diperhitungkan saat bayar fee.
	 */
	uangJalanSisa?: Record<string, number>;
	/** Fee crew yang sama di event lain yang belum dibayar, per users.id — bayar sekalian. */
	feeSekalian?: Record<string, FeeSekalian[]>;
	/** Rencana bayar fee crew yang sudah diantre untuk settle (pre-settle). */
	queuedPayment?: {
		id: string;
		amount: number;
		accountCode: string;
		adminFee: number;
		postError: string | null;
	} | null;
};

const ROLE_LABEL: Record<CrewAssignmentRow["role_in_event"], string> = {
	lead: "Lead",
	asisten: "Asisten",
	crew_c: "Crew C",
};

export function CrewFeeForm({
	eventId,
	projectId,
	rows: initialRows,
	fieldExpenseBreakdown,
	submittedByUserId,
	readOnly = false,
	terkunci,
	hasEmoneyCard = false,
	payerOptions,
	allowPayment = false,
	cashAccounts = [],
	queuedPayment = null,
	uangJalanPotong = {},
	uangJalanDiberi = {},
	uangJalanSisa = {},
	feeSekalian = {},
}: Props) {
	const router = useRouter();
	// Transfer gabungan (DR-072): biaya admin di kartu = untuk SATU transfer
	// gabungan → tampilkan totalnya (tersimpan terbagi rata per event).
	const lainEvent = (r: CrewAssignmentRow) =>
		r.user_id ? (feeSekalian[r.user_id] ?? []) : [];
	const baseRows = initialRows.map((r) => {
		const satuGrup = r.fee_gabungan
			? lainEvent(r).filter((x) => x.gabungan === r.fee_gabungan)
			: [];
		return satuGrup.length
			? {
					...r,
					payment_admin_fee:
						r.payment_admin_fee + satuGrup.reduce((t, x) => t + x.admin, 0),
				}
			: r;
	});
	const [rows, setRows] = useState<CrewAssignmentRow[]>(baseRows);
	// Event lain yang ikut transfer gabungan, per assignment. Bawaan: grup yang
	// sudah tersimpan; belum ada grup → event lain di hari yang sama (rekomendasi
	// satu transfer per crew per hari). Event beda hari bawaannya tidak ikut —
	// owner pilih sendiri (bayar mingguan). Tersimpan otomatis (useAutoSave).
	const gabAwal: Record<string, string[]> = Object.fromEntries(
		initialRows
			.filter((r) => lainEvent(r).length > 0)
			.map((r) => [
				r.assignment_id,
				lainEvent(r)
					.filter((x) =>
						r.fee_gabungan ? x.gabungan === r.fee_gabungan : x.hariSama,
					)
					.map((x) => x.assignmentId),
			]),
	);
	const [gab, setGab] = useState(gabAwal);
	// Fee event lain yang diisi manual di kotak gabungan (mis. event kedua
	// paketnya lebih lama → fee lebih besar). Tersimpan otomatis.
	const [feeLain, setFeeLain] = useState<Record<string, number>>({});
	const [bonusLain, setBonusLain] = useState<Record<string, number>>({});
	const feeOf = (x: FeeSekalian) => feeLain[x.assignmentId] ?? x.fee;
	const bonusOf = (x: FeeSekalian) => bonusLain[x.assignmentId] ?? x.bonus;
	const feeLainBerubah = (r: CrewAssignmentRow) =>
		lainEvent(r)
			.filter((x) => feeOf(x) !== x.fee || bonusOf(x) !== x.bonus)
			.map((x) => ({ id: x.assignmentId, fee: feeOf(x), bonus: bonusOf(x) }));
	// Kotak gabungan tertutup dulu: owner menyalakan "Transfer sekalian" baru
	// rinciannya muncul. Sudah tergabung (dari event mana pun) → menyala.
	const [gabOn, setGabOn] = useState<Record<string, boolean>>(() =>
		Object.fromEntries(
			initialRows.map((r) => [r.assignment_id, Boolean(r.fee_gabungan)]),
		),
	);
	const ikutEfektif = (k: string) => (gabOn[k] ? (gab[k] ?? []) : []);

	// Post-settle (readOnly): re-sync dari server setelah router.refresh() — mis.
	// status lunas berubah sehabis Bayar. useState(initialRows) tidak auto-update
	// saat prop berubah, jadi tanpa ini banner "belum dibayar" jadi basi. Aman di
	// mode readOnly karena field dikunci (tidak ada edit lokal yang ke-clobber).
	useEffect(() => {
		if (readOnly) setRows(initialRows);
	}, [initialRows, readOnly]);

	// ── Rencana bayar fee crew saat settle ────────────────────────────────────
	// Sama perlakuannya dengan komisi sales: rekening + biaya admin diisi di
	// kartu ini, transfernya baru jalan saat Konfirmasi settle.
	const [planEnabled, setPlanEnabled] = useState(Boolean(queuedPayment));
	const [planAccount, setPlanAccount] = useState(
		() =>
			queuedPayment?.accountCode ??
			cashAccounts.find((a) => /bca/i.test(a.name))?.code ??
			cashAccounts.find((a) => /bank/i.test(a.name))?.code ??
			cashAccounts[0]?.code ??
			"",
	);

	const unpaidRows = rows.filter(
		(r) =>
			!r.is_paid && r.fee_amount + r.bonus_amount + r.reimbursement_amount > 0,
	);
	// Yang benar-benar keluar dari rekening: pemegang uang jalan sudah memegang
	// sebagian, jadi yang ditransfer hanya sisanya (sama dengan baris crew).
	const unpaidTotal = unpaidRows.reduce(
		(s, r) =>
			s +
			(rinciUangJalan(r)?.transfer ??
				r.fee_amount + r.bonus_amount + r.reimbursement_amount),
		0,
	);
	// Sudah ditransfer sekalian di acara lain: dicatat saat settle, bukan
	// transfer baru (feeSudahSekalian).
	const sudahSekalian = unpaidRows.filter((r) => terkunci?.[r.assignment_id]);
	const sudahSekalianTotal = sudahSekalian.reduce(
		(s, r) => s + r.fee_amount + r.bonus_amount + r.reimbursement_amount,
		0,
	);
	// Total ongkos transfer = jumlah biaya admin tiap crew yang akan ditransfer
	// (bukan satu angka dikali jumlah crew — tiap bank tujuan beda ongkosnya).
	const planAdminTotal = unpaidRows.reduce(
		(sum, r) => sum + (r.payment_admin_fee ?? 0),
		0,
	);
	const planAcct = cashAccounts.find((a) => a.code === planAccount);
	const planInsufficient =
		planAcct?.balance !== undefined &&
		planAcct.balance < unpaidTotal + planAdminTotal;

	function update(id: string, patch: Partial<CrewAssignmentRow>) {
		setRows((rs) =>
			rs.map((r) => (r.assignment_id === id ? { ...r, ...patch } : r)),
		);
	}

	function applyExpenseToReimbursement(id: string, amount: number) {
		update(id, { reimbursement_amount: amount });
	}

	// Auto-isi reimbursement SESUAI PENALANG: tiap crew menerima persis jumlah
	// yang dia talangi (dipilih per item di form rekap). Yang mengisi rekap
	// belum tentu yang membayar, jadi ini bukan tebakan — datanya eksplisit.
	function applyPayerAttribution() {
		const byCrew = fieldExpenseBreakdown?.byCrew ?? {};
		setRows((rs) =>
			rs.map((r) =>
				r.user_id && byCrew[r.user_id] !== undefined
					? { ...r, reimbursement_amount: byCrew[r.user_id] }
					: r,
			),
		);
	}

	// Ditawarkan saat ada talangan ber-penalang yang belum tersalin ke kolom
	// Reimbursement. Begitu semuanya cocok, tombolnya hilang (tidak ada yang
	// perlu dikerjakan) — dan owner tetap bebas mengoreksi manual.
	const attributionPending =
		!readOnly &&
		Object.keys(fieldExpenseBreakdown?.byCrew ?? {}).length > 0 &&
		rows.some(
			(r) =>
				r.user_id &&
				fieldExpenseBreakdown?.byCrew[r.user_id] !== undefined &&
				r.reimbursement_amount !== fieldExpenseBreakdown.byCrew[r.user_id],
		);

	// Fallback rekap lama (penalang belum ditentukan): saran ke crew yang
	// submit, hanya kalau semua reimburse masih 0.
	// Biaya yang dicatat atas nama pemegang uang jalan = dibayar pakai uang
	// jalan (pembukuannya tetap talangan → dipotong otomatis saat bayar fee).
	const pakaiUj = (it: { paidBy: string; payerUserId: string | null }) =>
		it.paidBy === "crew" &&
		!!it.payerUserId &&
		(uangJalanDiberi[it.payerUserId] ?? 0) > 0;
	const ujItems = (fieldExpenseBreakdown?.items ?? []).filter(pakaiUj);
	const ujTotal = ujItems.reduce((t, it) => t + it.amount, 0);
	const ujHolders = [
		...new Set(ujItems.map((it) => it.payerUserId as string)),
	].map((id) => {
		const diberi = uangJalanDiberi[id] ?? 0;
		const terpakai = ujItems
			.filter((it) => it.payerUserId === id)
			.reduce((t, it) => t + it.amount, 0);
		return {
			id,
			name: ujItems.find((it) => it.payerUserId === id)?.payerName ?? "crew",
			diberi,
			terpakai,
			sisa: uangJalanSisa[id] as number | undefined,
		};
	});
	/**
	 * Perkiraan pembayaran pemegang uang jalan (pre-settle): reimbursement
	 * mengikuti talangan rekap (disalin saat settle), lalu uang jalan yang
	 * masih ada dipotong — hasilnya transfer dari rekening. Bonus dari sisa
	 * uang jalan dengan begitu tidak menambah uang keluar dari rekening.
	 */
	function rinciUangJalan(row: CrewAssignmentRow) {
		if (!row.user_id) return null;
		return transferFeeCrew(
			row,
			uangJalanSisa[row.user_id],
			fieldExpenseBreakdown?.byCrew[row.user_id],
		);
	}
	/**
	 * Pemegang uang jalan: biaya lapangan yang dia bayar sudah tertutup uang
	 * jalan — itu BUKAN uang tambahan ke crew. Di kartu, reimbursement-nya cuma
	 * bagian uang pribadinya (kekurangan uang jalan). Angka di DB tetap talangan
	 * penuh (disamakan saat settle) karena bayar fee memotong seluruh uang jalan;
	 * transfernya sama (lihat rinciUangJalan).
	 */
	const ujHolderOf = (uid?: string | null) =>
		uid ? ujHolders.find((h) => h.id === uid) : undefined;
	function reimbShown(row: CrewAssignmentRow) {
		const h = ujHolderOf(row.user_id);
		if (!h) return row.reimbursement_amount;
		if (h.sisa !== undefined) return Math.max(0, -h.sisa);
		return Math.max(
			0,
			row.reimbursement_amount - Math.min(h.terpakai, h.diberi),
		);
	}
	const rowTotal = (row: CrewAssignmentRow) =>
		row.fee_amount + row.bonus_amount + reimbShown(row);
	const crewOnlyTotal =
		(fieldExpenseBreakdown?.crewFrontedTotal ?? 0) - ujTotal;

	const suggestedRow =
		!readOnly &&
		submittedByUserId &&
		(fieldExpenseBreakdown?.unattributedTotal ?? 0) > 0 &&
		rows.every((r) => r.reimbursement_amount === 0)
			? rows.find((r) => r.user_id === submittedByUserId)
			: undefined;

	/**
	 * Satu simpan untuk seluruh kartu: angka fee + rencana bayar + transfer
	 * gabungan. Sejak 12 Des 2026 jalan otomatis (useAutoSave) — semua langkah
	 * aman diulang: saveCrewFees update, queueCrewFeePayment hapus-lalu-tulis,
	 * aturFeeGabungan memakai grup yang sama & bukti tanpa kembar.
	 */
	const digabung = useRef(new Set<string>());
	async function simpan(): Promise<string | null> {
		const result = await saveCrewFees(
			eventId,
			projectId,
			rows.map((r) => ({
				assignment_id: r.assignment_id,
				fee_amount: r.fee_amount,
				bonus_amount: r.bonus_amount,
				reimbursement_amount: r.reimbursement_amount,
				payment_notes: r.payment_notes,
				payment_proof_urls: r.payment_proof_urls,
				payment_proof_labels: r.payment_proof_labels,
				payment_admin_fee: r.payment_admin_fee,
			})),
		);
		if (!result.ok) return result.error || "Gagal simpan fee crew";

		// Rencana bayar ikut disimpan/dicabut di aksi yang sama.
		if (planEnabled && unpaidTotal > 0 && planAccount) {
			const res = await queueCrewFeePayment({
				event_id: eventId,
				project_id: projectId,
				amount: unpaidTotal,
				account_code: planAccount,
				// Ongkosnya per crew (crew_assignments.payment_admin_fee); kolom di
				// antrian dibiarkan 0 supaya tidak ada dua sumber angka.
				admin_fee: 0,
			});
			if (!res.ok) return res.error;
		} else if (!planEnabled && queuedPayment) {
			const res = await removeQueuedEntry({
				id: queuedPayment.id,
				project_id: projectId,
			});
			if (!res.ok) return res.error;
		}

		// Transfer gabungan: grup + bukti + admin dibagi rata + rencana bayar
		// di event lain (aturFeeGabungan).
		for (const r of rows) {
			if (!gab[r.assignment_id]) continue;
			// Belum pernah tergabung & sakelar mati → tidak ada yang diatur.
			// `digabung`: tergabung lewat simpan otomatis di sesi ini (rows
			// lokal tidak ikut refresh), supaya mematikan sakelar melepas grup.
			if (
				!gabOn[r.assignment_id] &&
				!r.fee_gabungan &&
				!digabung.current.has(r.assignment_id)
			)
				continue;
			const res = await aturFeeGabungan({
				assignment_id: r.assignment_id,
				ikut_ids: ikutEfektif(r.assignment_id),
				admin_total: r.payment_admin_fee ?? 0,
				plan_account: planEnabled && planAccount ? planAccount : null,
				fee_lain: gabOn[r.assignment_id] ? feeLainBerubah(r) : [],
			});
			if (!res.ok) return `${r.user_full_name}: ${res.error}`;
			if (res.anggota > 0) digabung.current.add(r.assignment_id);
		}

		router.refresh();
		kabariTabLain();
		return null;
	}
	const sigOf = (
		rows: CrewAssignmentRow[],
		gab: Record<string, string[]>,
		gabOn: Record<string, boolean>,
		feeLain: Record<string, number>,
		bonusLain: Record<string, number>,
	) =>
		JSON.stringify([
			rows.map((r) => [
				r.assignment_id,
				r.fee_amount,
				r.bonus_amount,
				r.reimbursement_amount,
				r.payment_notes ?? "",
				r.payment_proof_urls,
				r.payment_proof_labels,
				r.payment_admin_fee,
			]),
			planEnabled,
			planAccount,
			gab,
			gabOn,
			feeLain,
			bonusLain,
		]);
	const autosave = useAutoSave({
		sig: sigOf(rows, gab, gabOn, feeLain, bonusLain),
		disabled: readOnly,
		blocked:
			planEnabled && planInsufficient
				? "saldo rekening untuk rencana bayar kurang"
				: null,
		save: simpan,
	});

	// Dua rekap terbuka (Rama 21 Des: ubah fee di tab Ruang Raya, tab Yeki
	// tidak ikut berubah). Tab yang menyimpan mengabari tab lain lewat
	// BroadcastChannel; tab lain mengambil ulang data — tanpa polling server.
	// Kembali ke tab ini juga mengambil ulang (perubahan dari perangkat lain).
	// Ada isian yang belum tersimpan → tidak diambil ulang, supaya ketikan
	// tidak tertimpa.
	const sibuk = useRef(false);
	sibuk.current = autosave.changed || autosave.saving;
	useEffect(() => {
		if (readOnly) return;
		const segarkan = () => {
			if (!sibuk.current) router.refresh();
		};
		const ch =
			typeof BroadcastChannel === "undefined"
				? null
				: new BroadcastChannel(KANAL_REKAP);
		const dariTabLain = (e: MessageEvent) => {
			if (e.data !== TAB_INI) segarkan();
		};
		ch?.addEventListener("message", dariTabLain);
		const saatTerlihat = () => {
			if (document.visibilityState === "visible") segarkan();
		};
		document.addEventListener("visibilitychange", saatTerlihat);
		return () => {
			ch?.close();
			document.removeEventListener("visibilitychange", saatTerlihat);
		};
	}, [readOnly, router]);
	// Data server baru (refresh di atas / sesudah simpan) → samakan isian kalau
	// tidak ada yang sedang diubah. adopt: hasil penyamaan bukan perubahan baru.
	// biome-ignore lint/correctness/useExhaustiveDependencies: hanya saat data server berubah.
	useEffect(() => {
		if (readOnly || sibuk.current) return;
		const on = Object.fromEntries(
			initialRows.map((r) => [r.assignment_id, Boolean(r.fee_gabungan)]),
		);
		autosave.adopt(sigOf(baseRows, gabAwal, on, {}, {}));
		setRows(baseRows);
		setGab(gabAwal);
		setGabOn(on);
		setFeeLain({});
		setBonusLain({});
	}, [initialRows, feeSekalian]);

	if (rows.length === 0) {
		return (
			<section className="rounded-lg border border-border-default bg-surface-2 p-5">
				<header className="mb-3">
					<h2 className="text-fluid-h3 font-semibold tracking-tight">
						Fee crew
					</h2>
				</header>
				<p className="text-sm text-muted-foreground">
					Belum ada crew yang di-assign ke event ini. Buka halaman Crew
					Assignment untuk menambah crew.
				</p>
			</section>
		);
	}

	return (
		<section className="rounded-lg border border-border-default bg-surface-2 p-5">
			<header className="mb-4">
				<h2 className="text-fluid-h3 font-semibold tracking-tight">Fee crew</h2>
				<p className="mt-1 text-xs text-muted-foreground">
					Fee tiap crew. Biaya lapangan yang mereka bayar ikut diganti bersama
					fee.
				</p>
			</header>

			{allowPayment &&
				(() => {
					// Yang masih harus ditransfer (uang jalan yang dipegang crew sudah
					// dipotong) — sama dengan angka "Transfer dari rekening" tiap crew.
					const unpaid = unpaidTotal;
					if (unpaid <= 0) return null;
					return (
						<div className="mb-4 flex items-start gap-2.5 rounded-md border border-amber-300/70 bg-amber-50 p-3 dark:border-amber-900 dark:bg-amber-950/30">
							<Info className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
							<div className="space-y-1 text-xs leading-relaxed text-amber-900 dark:text-amber-200">
								<p className="font-semibold">
									Belum dibayar ke crew:{" "}
									<span data-nominal>{formatRupiah(unpaid)}</span>
								</p>
								<p>
									Fee + reimbursement crew{" "}
									<span className="font-medium">sudah tercatat</span> sebagai{" "}
									<span className="font-medium">Hutang Crew</span> waktu event
									di-settle. Tapi saldo{" "}
									<span className="font-medium">
										Kas &amp; Bank belum berkurang
									</span>{" "}
									— uangnya masih di tangan kamu sampai benar-benar ditransfer.
								</p>
								<p>
									Klik <span className="font-medium">Bayar</span> di tiap crew
									saat kamu sudah transfer → kas berkurang &amp; utang ke crew
									lunas.
								</p>
							</div>
						</div>
					);
				})()}

			{fieldExpenseBreakdown && (
				<div className="mb-4 rounded-xl bg-secondary/50 p-4">
					<div className="flex flex-wrap items-center justify-between gap-2">
						<p className="text-[13px] font-semibold text-foreground">
							Biaya lapangan dari rekap crew
						</p>
						{!readOnly && payerOptions ? (
							<CorrectPayerDialog
								eventId={eventId}
								options={payerOptions}
								items={fieldExpenseBreakdown.items
									.filter((it) => it.key)
									.map((it) => ({
										key: it.key as string,
										rawPayer: it.rawPayer ?? "crew",
										label: it.label,
										amount: it.amount,
										catatRecorded: it.catatRecorded,
									}))}
							/>
						) : null}
					</div>
					<ul className="mt-1 divide-y divide-border-subtle">
						{ujTotal > 0 && (
							<PayerGroup
								icon={Wallet}
								title={
									ujHolders.length === 1
										? `Pakai uang jalan ${ujHolders[0].name}`
										: "Pakai uang jalan"
								}
								total={ujTotal}
								items={ujItems}
							>
								{ujHolders.map((h) => {
									// Nama panggilan dari konteks rekap — jangan dipotong: kata
									// pertama nama lengkap bisa sama dengan nama owner.
									const first = h.name;
									const row = rows.find(
										(r) => r.user_id === h.id && !r.is_paid,
									);
									const sisa = h.sisa ?? 0;
									// Sisa uang jalan: bawaannya jadi bagian fee (transfer tinggal
									// sisanya); atau jadi bonus → crew menyimpan sisanya & fee
									// tetap ditransfer penuh (tercatat sebagai biaya event).
									const bonusSel = Boolean(
										row && sisa > 0 && row.bonus_amount >= sisa,
									);
									const pilih = (bonus: boolean) => {
										if (!row || bonus === bonusSel) return;
										const next = bonus
											? row.bonus_amount + sisa
											: Math.max(0, row.bonus_amount - sisa);
										update(row.assignment_id, { bonus_amount: next });
										const tf = rinciUangJalan({
											...row,
											bonus_amount: next,
										})?.transfer;
										toast.success(
											`${bonus ? `Sisa ${formatRupiah(sisa)} jadi bonus ${first}` : `Sisa ${formatRupiah(sisa)} jadi bagian fee ${first}`}${tf !== undefined ? ` — transfer jadi ${formatRupiah(tf)}` : ""}.`,
										);
									};
									return (
										<div key={h.id} className="space-y-1.5">
											<p>
												{ujHolders.length > 1 && `${first}: `}
												{h.sisa === undefined ? (
													"Sudah diperhitungkan saat bayar fee."
												) : sisa > 0 ? (
													<>
														Sisa uang jalan <Money v={sisa} /> masih di {first}.
													</>
												) : sisa === 0 ? (
													"Uang jalan habis terpakai."
												) : (
													<>
														Kurang <Money v={-sisa} />, dibayar bersama fee{" "}
														{first}.
													</>
												)}
											</p>
											{row &&
												sisa > 0 &&
												(readOnly || terkunci?.[row.assignment_id] ? (
													<p>
														{bonusSel
															? `Jadi bonus ${first}.`
															: `Dipotong dari fee ${first}.`}
													</p>
												) : (
													<div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
														<fieldset className="inline-flex rounded-full bg-card p-0.5 ring-1 ring-border-default">
															<legend className="sr-only">
																Sisa uang jalan dipakai untuk
															</legend>
															{(
																[
																	[false, "Potong dari fee"],
																	[true, "Jadikan bonus"],
																] as const
															).map(([bonus, label]) => (
																<button
																	key={label}
																	type="button"
																	aria-pressed={bonusSel === bonus}
																	onClick={() => pilih(bonus)}
																	className={`h-7 rounded-full px-3 text-[12px] font-medium transition-colors ${
																		bonusSel === bonus
																			? "bg-foreground text-background"
																			: "text-muted-foreground hover:text-foreground"
																	}`}
																>
																	{label}
																</button>
															))}
														</fieldset>
														<span>
															Transfer ke {first}:{" "}
															<span className="font-medium text-foreground">
																<Money v={rinciUangJalan(row)?.transfer ?? 0} />
															</span>
														</span>
													</div>
												))}
										</div>
									);
								})}
							</PayerGroup>
						)}
						{crewOnlyTotal > 0 && (
							<PayerGroup
								icon={HandCoins}
								title="Uang pribadi crew"
								total={crewOnlyTotal}
								items={fieldExpenseBreakdown.items
									.filter((it) => it.paidBy === "crew" && !pakaiUj(it))
									.map((it) => ({
										label: it.label,
										amount: it.amount,
										note: it.payerName ? (
											<span className="text-muted-foreground">
												{" "}
												({it.payerName})
											</span>
										) : (
											<span className="text-amber-700 dark:text-amber-400">
												{" "}
												(penalang belum dipilih)
											</span>
										),
									}))}
							>
								<p>
									{readOnly
										? "Sudah masuk Hutang Crew, dibayar bersama fee."
										: "Ikut dibayar bersama fee crew yang menalangi."}
								</p>
								{(attributionPending || suggestedRow) && (
									<div className="flex flex-wrap gap-2 pt-1">
										{/* Auto-isi sesuai penalang yang dipilih di form rekap. */}
										{attributionPending && (
											<button
												type="button"
												onClick={applyPayerAttribution}
												className={PILL}
											>
												Isi reimbursement sesuai penalang
											</button>
										)}
										{/* Fallback rekap lama: penalang belum dipilih per item. */}
										{suggestedRow && (
											<button
												type="button"
												onClick={() =>
													applyExpenseToReimbursement(
														suggestedRow.assignment_id,
														fieldExpenseBreakdown.crewFrontedTotal,
													)
												}
												className={PILL}
											>
												Isi ke {suggestedRow.user_full_name} (yang submit rekap)
											</button>
										)}
									</div>
								)}
							</PayerGroup>
						)}
						{fieldExpenseBreakdown.ownerPaidTotal > 0 && (
							<PayerGroup
								icon={UserRound}
								title="Uang pribadi owner"
								total={fieldExpenseBreakdown.ownerPaidTotal}
							>
								<ul className="space-y-1">
									{fieldExpenseBreakdown.items
										.filter((it) => it.paidBy === "owner")
										.map((it) => (
											<li
												key={`${it.label}|${it.amount}`}
												className="flex items-baseline justify-between gap-3"
											>
												<span className="flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-1">
													<span>{it.label}</span>
													{it.ownerId ? (
														<span>· {it.payerName}</span>
													) : it.catatRecorded ? (
														<span>· sudah dicatat</span>
													) : it.catatPrefill ? (
														<button
															type="button"
															onClick={() => {
																const detail = it.catatPrefill;
																if (detail) emitCatatPrefill(detail);
															}}
															className={PILL}
															title="Isi ke kartu Pemasukan / pengeluaran lain di halaman ini"
														>
															Catat ke pembukuan
														</button>
													) : null}
												</span>
												<Money v={it.amount} />
											</li>
										))}
								</ul>
								{!readOnly &&
									fieldExpenseBreakdown.items.some(
										(it) =>
											it.paidBy === "owner" && !it.ownerId && !it.catatRecorded,
									) && (
										<p>
											Pilih owner-nya lewat Koreksi pembayar, atau catat ke
											pembukuan supaya bebannya ikut masuk.
										</p>
									)}
								{!hasEmoneyCard && !readOnly ? (
									<p>
										Dibayar pakai kartu e-toll?{" "}
										<a
											href="/finance/bank-accounts"
											className="font-medium text-foreground underline underline-offset-2"
										>
											Daftarkan kartunya
										</a>{" "}
										dulu, nanti saldo kartu berkurang otomatis saat settle.
									</p>
								) : null}
							</PayerGroup>
						)}
						{fieldExpenseBreakdown.cardPaidTotal > 0 && (
							<PayerGroup
								icon={CreditCard}
								title="Dibayar dari saldo Tetra"
								total={fieldExpenseBreakdown.cardPaidTotal}
								items={fieldExpenseBreakdown.items.filter(
									(it) => it.paidBy === "card",
								)}
							>
								<p>
									Saldo kartu e-toll / titipan sewa mobil berkurang otomatis
									saat settle.
								</p>
							</PayerGroup>
						)}
					</ul>
				</div>
			)}

			<div className="space-y-4">
				{rows.map((row) => {
					const total = rowTotal(row);
					const holder = ujHolderOf(row.user_id);
					const sekalianDi = terkunci?.[row.assignment_id];
					const ro = readOnly || Boolean(sekalianDi);
					return (
						<div
							key={row.assignment_id}
							className="rounded-lg border border-border-default bg-surface-1 p-4"
						>
							<div className="mb-3 flex items-baseline justify-between">
								<div>
									<p className="text-sm font-semibold text-foreground">
										{row.user_full_name}
									</p>
									<p className="text-xs text-muted-foreground">
										{row.user_nickname &&
										row.user_nickname !== row.user_full_name
											? `${row.user_nickname} · `
											: null}
										{ROLE_LABEL[row.role_in_event]}
										{row.is_paid && (
											<span className="ml-2 inline-flex items-center rounded-full bg-surface-3 px-1.5 py-0.5 text-[10px] font-medium uppercase tracking-wider text-foreground">
												Paid
											</span>
										)}
									</p>
								</div>
								<div className="text-right">
									<span className="tabular text-base font-semibold text-foreground">
										{formatRupiah(total)}
									</span>
									{(() => {
										// Pemegang uang jalan: sebagian dibayar dari uang jalan yang
										// sudah di tangannya — rekening Tetra cuma mentransfer sisanya.
										const ujRow = rinciUangJalan(row);
										// Angka yang menyambung ke total di atas: total − transfer.
										// (dariUj ikut menghitung uang jalan yang sudah habis untuk
										// biaya lapangan — benar untuk hitungan, membingungkan dibaca.)
										const potong = ujRow ? total - ujRow.transfer : 0;
										return ujRow ? (
											<p className="text-[11px] leading-snug text-muted-foreground">
												Transfer dari rekening{" "}
												<span
													data-nominal
													className="tabular font-medium text-foreground"
												>
													{formatRupiah(ujRow.transfer)}
												</span>
												{potong !== 0 && (
													<>
														<br />
														{potong > 0
															? "dipotong sisa uang jalan "
															: "+ ganti talangan crew "}
														<span data-nominal className="tabular">
															{formatRupiah(Math.abs(potong))}
														</span>
													</>
												)}
											</p>
										) : null;
									})()}
								</div>
							</div>

							{sekalianDi && (
								<p className="mb-3 rounded-xl bg-emerald-500/10 px-3 py-2 text-[12.5px] text-emerald-800 dark:text-emerald-300">
									Sudah ditransfer sekalian di {sekalianDi}. Fee dikunci supaya
									sama dengan yang ditransfer; tercatat lunas saat acara ini
									di-settle.
								</p>
							)}
							<div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
								<FeeField
									label="Base fee"
									value={row.fee_amount}
									onChange={(v) => update(row.assignment_id, { fee_amount: v })}
									readOnly={ro}
								/>
								<FeeField
									label="Bonus"
									value={row.bonus_amount}
									onChange={(v) =>
										update(row.assignment_id, { bonus_amount: v })
									}
									readOnly={ro}
								/>
								<FeeField
									label="Reimbursement"
									value={holder ? reimbShown(row) : row.reimbursement_amount}
									onChange={(v) =>
										update(row.assignment_id, { reimbursement_amount: v })
									}
									readOnly={ro || Boolean(holder)}
								/>
								{/* Settle selalu menyamakan reimbursement crew yang belum
								    dibayar dengan talangannya di rekap — isi manual cuma
								    pratinjau, jadi cukup satu tombol, tanpa chip per item. */}
								{holder && holder.terpakai > 0 && (
									<p className="col-span-full -mt-1 text-[12px] text-muted-foreground">
										Biaya lapangan <Money v={holder.terpakai} /> dibayar pakai
										uang jalan, jadi tidak ditransfer lagi.
										{holder.sisa !== undefined && holder.sisa < 0 && (
											<>
												{" "}
												Kekurangannya <Money v={-holder.sisa} /> pakai uang
												pribadi crew, diganti di Reimbursement.
											</>
										)}
									</p>
								)}
								{!ro &&
									!holder &&
									fieldExpenseBreakdown &&
									row.user_id &&
									(fieldExpenseBreakdown.byCrew[row.user_id] ?? 0) > 0 &&
									row.reimbursement_amount !==
										fieldExpenseBreakdown.byCrew[row.user_id] && (
										<p className="col-span-full -mt-1 text-[12px] text-muted-foreground">
											Reimbursement otomatis jadi{" "}
											<Money v={fieldExpenseBreakdown.byCrew[row.user_id]} />{" "}
											saat settle (biaya lapangan yang dia bayar).{" "}
											<button
												type="button"
												onClick={() =>
													applyExpenseToReimbursement(
														row.assignment_id,
														fieldExpenseBreakdown.byCrew[row.user_id as string],
													)
												}
												className="font-medium text-foreground underline underline-offset-2 hover:no-underline"
											>
												Isi sekarang
											</button>
										</p>
									)}
							</div>

							<div className="mt-3 grid grid-cols-1 gap-3 md:grid-cols-2">
								<div>
									<label
										htmlFor={`notes-${row.assignment_id}`}
										className="mb-1 block text-xs font-medium text-muted-foreground"
									>
										Catatan pembayaran (optional)
									</label>
									<Input
										id={`notes-${row.assignment_id}`}
										value={row.payment_notes ?? ""}
										onChange={(e) =>
											update(row.assignment_id, {
												payment_notes: e.target.value || null,
											})
										}
										placeholder="Mis. Transfer BCA 2026-05-20"
										disabled={ro}
									/>
								</div>
								<PaymentProofUpload
									projectId={projectId}
									crewRow={row}
									totalFee={total}
									onChange={(urls, labels) =>
										update(row.assignment_id, {
											payment_proof_urls: urls,
											payment_proof_labels: labels,
										})
									}
									readOnly={ro}
								/>
								{!ro && (
									<div className="md:col-span-2">
										<span className="mb-1 block text-xs font-medium text-muted-foreground">
											Biaya admin bank ke rekening {row.user_full_name}{" "}
											(opsional)
										</span>
										<div className="flex items-center gap-1.5">
											{[0, 1000, 2500].map((v) => (
												<button
													key={v}
													type="button"
													onClick={() =>
														update(row.assignment_id, {
															payment_admin_fee: v,
														})
													}
													className={`inline-flex h-9 shrink-0 items-center rounded-full border px-3 text-[12px] font-medium ${
														row.payment_admin_fee === v
															? "border-emerald-500 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
															: "border-border-default bg-surface-1 text-muted-foreground hover:bg-surface-2"
													}`}
												>
													{v === 0 ? (
														"Gratis"
													) : (
														<span data-nominal>{formatRupiah(v)}</span>
													)}
												</button>
											))}
											<RupiahInput
												value={row.payment_admin_fee}
												onValueChange={(n) =>
													update(row.assignment_id, { payment_admin_fee: n })
												}
												prefixLabel={null}
												placeholder="lain"
												aria-label={`Biaya admin transfer ${row.user_full_name}`}
												className="h-8 rounded-lg px-2.5 text-right md:text-sm"
											/>
										</div>
									</div>
								)}
							</div>

							{!allowPayment && !ro && gab[row.assignment_id] && (
								<div className="mt-3 space-y-2 rounded-xl border border-border-default bg-surface-1 p-3">
									<PemberitahuanGabungan
										crewName={row.user_full_name}
										items={lainEvent(row)}
										on={gabOn[row.assignment_id] ?? false}
										terhubung={Boolean(row.fee_gabungan)}
										onChange={(v) => {
											setGabOn((g) => ({ ...g, [row.assignment_id]: v }));
											// Menyalakan sakelar = mau transfer sekalian: semua
											// acara di daftar langsung ikut (bisa dikeluarkan satu-satu).
											if (v && (gab[row.assignment_id] ?? []).length === 0)
												setGab((g) => ({
													...g,
													[row.assignment_id]: lainEvent(row).map(
														(x) => x.assignmentId,
													),
												}));
										}}
									/>
									{gabOn[row.assignment_id] &&
										(() => {
											const ikut = gab[row.assignment_id];
											const awal = Math.max(
												0,
												total - (uangJalanPotong[row.assignment_id] ?? 0),
											);
											const items = lainEvent(row);
											const totalTf =
												awal +
												items
													.filter((x) => ikut.includes(x.assignmentId))
													.reduce(
														(t, x) =>
															t + hitungLain(x, feeOf(x), bonusOf(x)).bersih,
														0,
													);
											return (
												<>
													<DaftarGabungan
														awal={awal}
														items={items}
														ikut={ikut}
														onToggle={(id) =>
															setGab((g) => ({
																...g,
																[row.assignment_id]: ikut.includes(id)
																	? ikut.filter((x) => x !== id)
																	: [...ikut, id],
															}))
														}
														total={totalTf}
														mode="rencana"
														feeOf={feeOf}
														bonusOf={bonusOf}
														onFee={(id, n) =>
															setFeeLain((f) => ({ ...f, [id]: n }))
														}
														onBonus={(id, n) =>
															setBonusLain((f) => ({ ...f, [id]: n }))
														}
													/>
													{ikut.length > 0 && (
														<p className="text-[12px] leading-snug text-muted-foreground">
															Transfer{" "}
															<span
																className="font-medium text-foreground"
																data-nominal
															>
																{formatRupiah(totalTf)}
															</span>{" "}
															sekali, unggah buktinya di atas. Biaya admin di
															atas untuk satu transfer itu, dibagi rata ke{" "}
															{ikut.length + 1} event.{" "}
															{planEnabled
																? "Saat tiap event di-settle, fee-nya tercatat lunas dengan bukti ini."
																: "Nyalakan “Transfer fee crew saat settle” di bawah supaya fee tercatat lunas saat settle."}
														</p>
													)}
												</>
											);
										})()}
								</div>
							)}

							{allowPayment && (
								<CrewPayPanel
									assignmentId={row.assignment_id}
									projectId={projectId}
									crewName={row.user_full_name}
									totalFee={total}
									defaultAdminFee={row.payment_admin_fee ?? 0}
									isPaid={row.is_paid}
									paidViaAccount={row.paid_via_account ?? null}
									paidAt={row.paid_at ?? null}
									cashAccounts={cashAccounts}
									potongUangJalan={uangJalanPotong[row.assignment_id] ?? 0}
									sekalian={row.user_id ? (feeSekalian[row.user_id] ?? []) : []}
									terhubung={Boolean(row.fee_gabungan)}
									proof={{
										urls: row.payment_proof_urls,
										labels: row.payment_proof_labels,
									}}
								/>
							)}
						</div>
					);
				})}
			</div>

			{/* Rencana bayar saat settle — bagian dari kartu ini, ikut tersimpan
			    otomatis bersama fee (bukan simpan kedua). */}
			{!readOnly && unpaidTotal > 0 && cashAccounts.length > 0 && (
				<div className="mt-4 rounded-xl border border-border-default bg-surface-1 p-3">
					<div className="flex items-start justify-between gap-3">
						<div className="min-w-0">
							<p className="flex items-center gap-1.5 text-sm font-medium text-foreground">
								<Wallet className="h-4 w-4 text-muted-foreground" />
								Transfer fee crew saat settle
							</p>
							<p className="mt-0.5 text-xs text-muted-foreground">
								Kalau dimatikan, fee jadi Hutang Crew & bisa dibayar kapan saja
								dari kartu ini setelah event ditutup.
							</p>
						</div>
						<Switch
							checked={planEnabled}
							onCheckedChange={() => setPlanEnabled((v) => !v)}
						/>
					</div>

					{planEnabled && (
						<div className="mt-3 space-y-2">
							<div className="space-y-1">
								<span className="block text-xs font-medium text-muted-foreground">
									Bayar dari rekening
								</span>
								<Combobox
									value={planAccount}
									onValueChange={(v) => setPlanAccount(v ?? "")}
									options={cashAccounts.map((a) => ({
										value: a.code,
										label:
											a.balance !== undefined
												? `${a.code} · ${a.name} — ${formatRupiah(a.balance)}`
												: `${a.code} · ${a.name}`,
									}))}
									placeholder="Pilih rekening"
									allowFreeText={false}
								/>
							</div>
							<p className="tabular text-[11px] text-muted-foreground">
								{planInsufficient ? (
									<span className="font-medium text-rose-600">
										Saldo {planAcct?.name} tidak cukup (
										{formatRupiah(planAcct?.balance ?? 0)}) untuk{" "}
										{formatRupiah(unpaidTotal + planAdminTotal)} — pilih
										rekening lain.
									</span>
								) : (
									<>
										{unpaidRows.length - sudahSekalian.length} transfer · fee{" "}
										{formatRupiah(unpaidTotal - sudahSekalianTotal)}
										{planAdminTotal > 0
											? ` + admin ${formatRupiah(planAdminTotal)} (dijumlah dari tiap crew)`
											: ""}{" "}
										· total{" "}
										{formatRupiah(
											unpaidTotal - sudahSekalianTotal + planAdminTotal,
										)}{" "}
										keluar saat settle.
										{sudahSekalian.map((r) => (
											<span key={r.assignment_id} className="block">
												{r.user_nickname || r.user_full_name}{" "}
												{formatRupiah(
													r.fee_amount +
														r.bonus_amount +
														r.reimbursement_amount,
												)}{" "}
												sudah ditransfer sekalian di{" "}
												{terkunci?.[r.assignment_id]} — dicatat lunas saat
												settle, tidak ditransfer lagi.
											</span>
										))}
									</>
								)}
							</p>
							{queuedPayment?.postError && (
								<p className="text-[11px] font-medium text-rose-600">
									Gagal saat settle terakhir: {queuedPayment.postError}
								</p>
							)}
						</div>
					)}
				</div>
			)}

			{!readOnly && (
				<div className="mt-4 flex justify-end">
					<AutoSaveStatus s={autosave} />
				</div>
			)}
		</section>
	);
}

function CrewPayPanel({
	assignmentId,
	projectId,
	crewName,
	totalFee,
	defaultAdminFee = 0,
	isPaid,
	paidViaAccount,
	paidAt,
	cashAccounts,
	potongUangJalan = 0,
	sekalian = [],
	proof,
	terhubung = false,
}: {
	/** Fee ini sudah tergabung (fee_gabungan) dengan event lain. */
	terhubung?: boolean;
	potongUangJalan?: number;
	/** Fee crew yang sama di event lain (belum dibayar) — bayar sekalian. */
	sekalian?: FeeSekalian[];
	/** Bukti transfer di kartu ini — ikut menempel di semua event saat bayar sekalian. */
	proof?: { urls: string[]; labels: string[] };
	assignmentId: string;
	projectId: string;
	crewName: string;
	totalFee: number;
	defaultAdminFee?: number;
	isPaid: boolean;
	paidViaAccount: string | null;
	paidAt: string | null;
	cashAccounts: CashAccountOption[];
}) {
	const router = useRouter();
	const [pending, startTransition] = useTransition();
	// Default rekening = yang saldonya cukup dulu — bukan asal index 0 (Kas
	// Tunai). Dulu default buta ini yang bikin fee crew kepotong dari Kas Tunai
	// bersaldo Rp0 → saldo minus.
	const [bankCode, setBankCode] = useState<string>(
		cashAccounts.find((a) => (a.balance ?? 0) >= totalFee)?.code ??
			cashAccounts[0]?.code ??
			"",
	);
	// Prefill dari yang sudah diisi di kartu (ongkos transfer ke crew ini).
	const [adminFee, setAdminFee] = useState<string>(
		defaultAdminFee > 0 ? String(defaultAdminFee) : "",
	);
	// Optimistic paid-state override. useState(initialRows) di parent tidak
	// re-sync setelah router.refresh(), jadi tombol Bayar tetap kelihatan walau
	// sukses → rawan klik dua kali. Override lokal langsung flip UI ke "lunas"
	// (dan balik saat batalkan). Server tetap punya guard (is_paid) sbg jaring.
	const [override, setOverride] = useState<{
		paid: boolean;
		account?: string;
		at?: string;
	} | null>(null);

	const feeNum = Number(adminFee) || 0;
	// Bayar sekalian: event lain yang sudah di-settle. Bawaan ikut hanya yang
	// hari sama; beda hari dipilih owner sendiri.
	const siap = sekalian.filter((s) => !s.alasan);
	const [ikut, setIkut] = useState<string[]>(() =>
		siap.filter((s) => s.hariSama).map((s) => s.assignmentId),
	);
	const [gabung, setGabung] = useState(terhubung);
	const dipilih = gabung
		? siap.filter((s) => ikut.includes(s.assignmentId))
		: [];
	const [rincian, setRincian] = useState<string | null>(null);
	const cashOut =
		Math.max(0, totalFee - potongUangJalan) +
		dipilih.reduce((t, s) => t + Math.max(0, s.total - s.potong), 0) +
		feeNum;
	const bankName = (code: string | null) =>
		cashAccounts.find((a) => a.code === code)?.name ?? code ?? "—";
	const selectedAcct = cashAccounts.find((a) => a.code === bankCode);
	const insufficient =
		selectedAcct?.balance !== undefined && selectedAcct.balance < cashOut;

	const effectivePaid = override ? override.paid : isPaid;
	const effectiveAccount = override?.account ?? paidViaAccount;
	const effectivePaidAt = override?.at ?? paidAt;

	function handlePay() {
		if (!bankCode) {
			toast.error("Pilih rekening sumber dulu");
			return;
		}
		if (dipilih.length > 0) return handlePaySekalian();
		startTransition(async () => {
			const res = await payCrewFee({
				assignment_id: assignmentId,
				project_id: projectId,
				bank_account_code: bankCode,
				admin_fee: feeNum,
				payment_date: todayWIB(),
			});
			if (!res.ok) {
				toast.error(res.error);
				return;
			}
			toast.success(
				`Fee ${crewName} dibayar${res.journalRef ? ` · jurnal ${res.journalRef}` : ""}`,
			);
			setOverride({
				paid: true,
				account: bankCode,
				at: new Date().toISOString(),
			});
			router.refresh();
		});
	}

	function handlePaySekalian() {
		startTransition(async () => {
			const res = await payCrewFeesSekalian({
				assignment_ids: [assignmentId, ...dipilih.map((s) => s.assignmentId)],
				bank_account_code: bankCode,
				admin_fee: feeNum,
				payment_date: todayWIB(),
				proof_urls: proof?.urls ?? [],
				proof_labels: proof?.labels ?? [],
			}).catch(() => ({
				ok: false as const,
				error: "Gagal memproses — cek sinyal lalu muat ulang halaman.",
			}));
			if (!res.ok) {
				toast.error(res.error);
				router.refresh();
				return;
			}
			toast.success(
				`Fee ${crewName} untuk ${res.dibayar} event dibayar sekaligus (${formatRupiah(res.transfer)})`,
			);
			setRincian(res.rincian);
			setOverride({
				paid: true,
				account: bankCode,
				at: new Date().toISOString(),
			});
			router.refresh();
		});
	}

	function handleUnpay() {
		startTransition(async () => {
			const res = await unpayCrewFee({
				assignment_id: assignmentId,
				project_id: projectId,
			});
			if (!res.ok) {
				toast.error(res.error);
				return;
			}
			toast.success(`Pembayaran ${crewName} dibatalkan`);
			setOverride({ paid: false });
			router.refresh();
		});
	}

	if (effectivePaid) {
		return (
			<div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-md border border-emerald-300 bg-emerald-50 px-3 py-2 text-xs dark:border-emerald-900 dark:bg-emerald-950/30">
				<span className="inline-flex items-center gap-1.5 font-medium text-emerald-800 dark:text-emerald-200">
					<CheckCircle2 className="h-3.5 w-3.5" />
					Lunas — dibayar via {bankName(effectiveAccount)}
					{effectivePaidAt ? ` · ${effectivePaidAt.slice(0, 10)}` : ""}
				</span>
				{rincian && (
					<button
						type="button"
						onClick={() =>
							navigator.clipboard
								.writeText(rincian)
								.then(() =>
									toast.success("Rincian disalin — tempel ke WA crew"),
								)
								.catch(() => toast.error("Gagal menyalin"))
						}
						className="rounded-md border border-emerald-400 bg-white px-2 py-1 font-medium text-emerald-800 hover:bg-emerald-100 dark:bg-transparent dark:text-emerald-200"
					>
						Salin rincian untuk crew
					</button>
				)}
				<button
					type="button"
					onClick={handleUnpay}
					disabled={pending}
					className="rounded-md border border-border-default bg-surface-1 px-2 py-1 font-medium text-muted-foreground hover:bg-surface-3 hover:text-foreground disabled:opacity-50"
				>
					{pending ? "Membatalkan…" : "Batalkan"}
				</button>
			</div>
		);
	}

	return (
		<div className="mt-3 rounded-md border border-border-default bg-surface-3 p-3">
			<div className="mb-2 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
				<Wallet className="h-3.5 w-3.5" /> Bayar fee crew ini
			</div>
			{sekalian.length > 0 && (
				<div className="mb-3 space-y-2 rounded-xl border border-border-default bg-card p-3">
					<PemberitahuanGabungan
						crewName={crewName}
						items={sekalian}
						on={gabung}
						terhubung={terhubung}
						onChange={setGabung}
					/>
					{gabung && (
						<DaftarGabungan
							awal={Math.max(0, totalFee - potongUangJalan)}
							items={sekalian}
							ikut={ikut}
							onToggle={(id) =>
								setIkut((xs) =>
									xs.includes(id) ? xs.filter((x) => x !== id) : [...xs, id],
								)
							}
							total={cashOut - feeNum}
							mode="bayar"
						/>
					)}
					{dipilih.length > 0 && (
						<p className="text-[12px] text-muted-foreground">
							Pembukuan tetap per event (biaya admin dibagi rata).{" "}
							{proof?.urls.length
								? "Bukti transfer di kartu ini ikut tersimpan di semua event."
								: "Unggah bukti transfer di kartu ini dulu supaya ikut tersimpan di semua event."}
						</p>
					)}
				</div>
			)}
			<div className="grid grid-cols-1 gap-3 sm:grid-cols-[1fr_1fr]">
				<div className="space-y-1">
					<label className="block text-xs font-medium text-muted-foreground">
						Bayar dari
					</label>
					<Combobox
						value={bankCode}
						onValueChange={(v) => setBankCode(v ?? "")}
						options={cashAccounts.map((a) => ({
							value: a.code,
							label:
								a.balance !== undefined
									? `${a.code} · ${a.name} — ${formatRupiah(a.balance)}`
									: `${a.code} · ${a.name}`,
							disabled: a.balance !== undefined && a.balance < cashOut,
						}))}
						placeholder="Pilih rekening"
						allowFreeText={false}
					/>
				</div>
				<div className="space-y-1">
					<label className="block text-xs font-medium text-muted-foreground">
						Biaya admin (opsional)
					</label>
					<div className="flex items-center gap-1.5">
						{[1000, 2500].map((v) => {
							const active = feeNum === v;
							return (
								<button
									key={v}
									type="button"
									onClick={() => setAdminFee(active ? "" : String(v))}
									className={`inline-flex h-9 shrink-0 items-center rounded-full border px-3 text-[12px] font-medium ${
										active
											? "border-emerald-500 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
											: "border-border-default bg-surface-1 text-muted-foreground hover:bg-surface-2"
									}`}
								>
									<span data-nominal>{formatRupiah(v)}</span>
								</button>
							);
						})}
						<RupiahInput
							value={adminFee}
							onValueChange={(n) => setAdminFee(n > 0 ? String(n) : "")}
							prefixLabel={null}
							placeholder="lain"
							aria-label="Biaya admin lain"
							className="h-8 rounded-lg px-2.5 text-right md:text-sm"
						/>
					</div>
				</div>
			</div>
			<div className="mt-3 flex flex-wrap items-center justify-between gap-2">
				<p className="text-[11px] text-muted-foreground">
					{insufficient ? (
						<span className="font-medium text-rose-600">
							Saldo {bankName(bankCode)} tidak cukup (
							<span data-nominal>
								{formatRupiah(selectedAcct?.balance ?? 0)}
							</span>
							) untuk keluar <span data-nominal>{formatRupiah(cashOut)}</span> —
							pilih rekening lain.
						</span>
					) : (
						<>
							Saat dibayar: saldo{" "}
							<span className="font-medium text-foreground">
								{bankName(bankCode)}
							</span>{" "}
							berkurang{" "}
							<span className="font-medium text-foreground" data-nominal>
								{formatRupiah(cashOut)}
							</span>
							{feeNum > 0 ? (
								<>
									{" "}
									(termasuk biaya admin{" "}
									<span data-nominal>{formatRupiah(feeNum)}</span>)
								</>
							) : null}{" "}
							· utang ke crew lunas{" "}
							<span data-nominal>
								{formatRupiah(
									totalFee + dipilih.reduce((t, s) => t + s.total, 0),
								)}
							</span>
						</>
					)}
				</p>
				{potongUangJalan > 0 && (
					<p className="w-full text-[12px] text-emerald-700 dark:text-emerald-300">
						Dipotong uang jalan yang masih dipegang crew{" "}
						<span className="tabular font-semibold" data-nominal>
							{formatRupiah(potongUangJalan)}
						</span>{" "}
						— transfer cukup{" "}
						<span className="tabular font-semibold" data-nominal>
							{formatRupiah(Math.max(0, totalFee - potongUangJalan))}
						</span>
						.
					</p>
				)}
				<Button
					onClick={handlePay}
					disabled={pending || totalFee <= 0 || insufficient}
					className="gap-2"
				>
					{pending ? (
						<>
							<Loader2 className="h-4 w-4 animate-spin" /> Memproses…
						</>
					) : (
						<>
							<Wallet className="h-4 w-4" /> Bayar{" "}
							<span data-nominal>{formatRupiah(cashOut)}</span>
							{dipilih.length > 0 ? ` · ${dipilih.length + 1} event` : ""}
						</>
					)}
				</Button>
			</div>
		</div>
	);
}

/**
 * Rincian transfer gabungan fee satu crew untuk beberapa event (boleh beda hari): Event
 * ini, tiap event lain (fee/bonus/reimburse/potongan uang jalan + Buka rekap +
 * Ikut/Tidak), lalu Total transfer. Dipakai sebelum settle (rencana transfer)
 * dan sesudah settle (Bayar sekalian).
 * mode "bayar": event yang belum di-settle tidak bisa ikut (belum ada Hutang
 * Crew-nya). mode "rencana": boleh — dibayar saat event itu di-settle.
 */
/**
 * Pemberitahuan sebelum rincian gabungan (owner 1 Des 2026): crew ini juga
 * bertugas di event lain + sakelar "Transfer sekalian". Rincian baru
 * muncul kalau dinyalakan. Sudah tergabung → menyala & menyebut pasangannya
 * (grupnya sama dilihat dari event mana pun).
 */
function PemberitahuanGabungan({
	crewName,
	items,
	on,
	terhubung,
	onChange,
}: {
	crewName: string;
	items: FeeSekalian[];
	on: boolean;
	terhubung: boolean;
	onChange: (v: boolean) => void;
}) {
	const satuHari = items.every((x) => x.hariSama);
	const nama = items
		.map((x) => (x.hariSama ? x.eventName : `${x.eventName} (${x.tanggal})`))
		.join(", ");
	return (
		<div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
			<div className="min-w-0 flex-1 basis-56">
				<p className="text-[12.5px] font-medium text-foreground">
					{satuHari
						? `${crewName} juga bertugas di ${nama} hari ini`
						: `Fee ${crewName} yang belum dibayar juga ada di ${nama}`}
				</p>
				<p className="text-[12px] text-muted-foreground">
					{terhubung && on
						? `Tergabung dengan ${nama} — fee dibayar dalam satu transfer.`
						: on
							? "Satu transfer untuk semua event ini. Tersimpan otomatis."
							: "Mau ditransfer sekalian dalam satu transfer?"}
				</p>
			</div>
			<label className="flex shrink-0 items-center gap-2 text-[12.5px] font-medium text-foreground">
				Transfer sekalian
				<Switch checked={on} onCheckedChange={() => onChange(!on)} />
			</label>
		</div>
	);
}

/**
 * Angka satu event lain di transfer gabungan. Fee boleh diganti owner (event
 * belum di-settle): total & potongan uang jalan dihitung ulang dari sisa uang
 * jalannya — rumus sama dengan potongPraSettle.
 */
const KANAL_REKAP = "tetra-rekap";
/** Penanda tab ini — pesan dari tab sendiri diabaikan (refresh sudah jalan). */
const TAB_INI = Math.random().toString(36).slice(2);
function kabariTabLain() {
	if (typeof BroadcastChannel === "undefined") return;
	const ch = new BroadcastChannel(KANAL_REKAP);
	ch.postMessage(TAB_INI);
	ch.close();
}

function hitungLain(
	s: FeeSekalian,
	fee: number = s.fee,
	bonus: number = s.bonus,
) {
	const total = fee + bonus + s.reimburse;
	const potong =
		s.sisaUj === null ? s.potong : Math.max(0, Math.min(s.sisaUj, total));
	return { total, potong, bersih: Math.max(0, total - potong) };
}

function DaftarGabungan({
	awal,
	items,
	ikut,
	onToggle,
	total,
	mode,
	feeOf,
	bonusOf,
	onFee,
	onBonus,
}: {
	awal: number;
	items: FeeSekalian[];
	ikut: string[];
	onToggle: (assignmentId: string) => void;
	total: number;
	mode: "bayar" | "rencana";
	/** Fee yang sedang diisi owner (belum disimpan). */
	feeOf?: (s: FeeSekalian) => number;
	/** Ada = fee event lain (belum di-settle) bisa diisi manual. */
	onFee?: (assignmentId: string, fee: number) => void;
	bonusOf?: (s: FeeSekalian) => number;
	onBonus?: (assignmentId: string, bonus: number) => void;
}) {
	return (
		<ul className="divide-y divide-border-subtle rounded-lg border border-border-subtle bg-card">
			<li className="flex items-center justify-between gap-3 px-3 py-2 text-[12.5px]">
				<span className="font-medium text-foreground">Event ini</span>
				<span className="tabular font-medium" data-nominal>
					{formatRupiah(awal)}
				</span>
			</li>
			{items.map((s) => {
				const on = ikut.includes(s.assignmentId);
				const bisa = mode === "rencana" || !s.alasan;
				const fee = feeOf ? feeOf(s) : s.fee;
				const bonus = bonusOf ? bonusOf(s) : s.bonus;
				const h = hitungLain(s, fee, bonus);
				const bisaUbah = Boolean(onFee) && s.sisaUj !== null;
				const rincian = [
					bisaUbah ? null : `Fee ${formatRupiah(fee)}`,
					!bisaUbah && bonus > 0 ? `Bonus ${formatRupiah(bonus)}` : null,
					s.reimburse > 0 ? `Reimburse ${formatRupiah(s.reimburse)}` : null,
					h.potong > 0 ? `dipotong uang jalan ${formatRupiah(h.potong)}` : null,
				]
					.filter(Boolean)
					.join(" · ");
				return (
					<li key={s.assignmentId} className="px-3 py-2 text-[12.5px]">
						<div className="flex items-center justify-between gap-3">
							<p className="min-w-0 truncate font-medium text-foreground">
								{s.eventName}
							</p>
							<div className="flex shrink-0 items-center gap-2">
								<span
									className={cn(
										"tabular whitespace-nowrap font-medium",
										!(on && bisa) && "text-muted-foreground",
									)}
									data-nominal
								>
									{formatRupiah(h.bersih)}
								</span>
								{bisa && (
									<button
										type="button"
										aria-pressed={on}
										onClick={() => onToggle(s.assignmentId)}
										className={cn(
											"h-7 rounded-full border px-2.5 text-[12px] font-medium transition-colors",
											on
												? "border-[#059669] bg-[#059669] text-white"
												: "border-[#059669] bg-card text-[#059669] hover:bg-[#059669]/10",
										)}
									>
										{on ? (
											<span className="inline-flex items-center gap-1">
												<Check className="size-3.5" aria-hidden />
												Ikut
											</span>
										) : (
											<span className="inline-flex items-center gap-1">
												<Plus className="size-3.5" aria-hidden />
												Ikutkan
											</span>
										)}
									</button>
								)}
							</div>
						</div>
						<div className="mt-1 flex flex-wrap items-center gap-x-1.5 gap-y-1 text-[12px] text-muted-foreground">
							{!s.hariSama && (
								<>
									<span className="font-medium text-foreground">
										{s.tanggal}
									</span>
									<span aria-hidden>·</span>
								</>
							)}
							{bisaUbah && (
								<span className="inline-flex items-center gap-1.5">
									Fee
									<RupiahInput
										value={fee}
										onValueChange={(n) => onFee?.(s.assignmentId, n)}
										prefixLabel={null}
										aria-label={`Fee ${s.eventName}`}
										wrapperClassName="w-28"
										className="h-7 rounded-full px-2.5 text-right text-[12.5px] md:text-[12.5px]"
									/>
								</span>
							)}
							{bisaUbah && onBonus && (
								<span className="inline-flex items-center gap-1.5">
									Bonus
									<RupiahInput
										value={bonus}
										onValueChange={(n) => onBonus(s.assignmentId, n)}
										prefixLabel={null}
										aria-label={`Bonus ${s.eventName}`}
										wrapperClassName="w-24"
										className="h-7 rounded-full px-2.5 text-right text-[12.5px] md:text-[12.5px]"
									/>
								</span>
							)}
							{rincian ? <span data-nominal>{rincian}</span> : null}
							{rincian || bisaUbah ? <span aria-hidden>·</span> : null}
							<a
								href={`/operations/${s.projectId}/rekap`}
								target="_blank"
								rel="noopener noreferrer"
								className="underline underline-offset-2 hover:text-foreground"
							>
								Buka rekap
							</a>
						</div>
						{s.alasan && mode === "bayar" && (
							<p className="text-[12px] text-amber-700 dark:text-amber-300">
								Belum di-settle — angka bisa berubah, settle dulu supaya bisa
								ikut dibayar.
							</p>
						)}
						{s.alasan && mode === "rencana" && on && (
							<p className="text-[12px] text-muted-foreground">
								Dibayar saat event ini di-settle.
							</p>
						)}
					</li>
				);
			})}
			<li className="flex items-center justify-between gap-3 bg-secondary/40 px-3 py-2 text-[12.5px] font-semibold">
				<span>Total transfer</span>
				<span className="tabular whitespace-nowrap" data-nominal>
					{formatRupiah(total)}
				</span>
			</li>
		</ul>
	);
}

/**
 * Jenis bukti transfer — owner bisa transfer fee & bonus terpisah, atau
 * sekaligus dalam satu transfer (label gabungan "fee+bonus").
 */
const PROOF_LABEL: Record<string, string> = {
	fee: "Fee",
	bonus: "Bonus",
	reimbursement: "Reimburse",
};

/**
 * Bukti transfer fee crew — boleh lebih dari satu (transfer dipecah, bukti
 * fee & reimbursement terpisah, dll). Tiap file diunggah ke folder Drive event
 * dengan nama otomatis; urutan = urutan unggah.
 */
function PaymentProofUpload({
	projectId,
	crewRow,
	totalFee,
	onChange,
	readOnly,
}: {
	projectId: string;
	crewRow: CrewAssignmentRow;
	totalFee: number;
	onChange: (urls: string[], labels: string[]) => void;
	readOnly?: boolean;
}) {
	const inputRef = useRef<HTMLInputElement>(null);
	const [uploading, setUploading] = useState(false);
	const urls = crewRow.payment_proof_urls;
	const labels = urls.map((_, i) => crewRow.payment_proof_labels[i] ?? "");
	const MAX = 10;

	// Tebakan jenis untuk bukti baru: semua yang dibayar dan belum punya bukti
	// sekaligus (biasanya fee + bonus ditransfer dalam satu kali). Owner tetap
	// bisa mengubahnya lewat chip.
	function guessLabel(taken: string[]): string {
		return guessProofLabel(taken, {
			bonus: crewRow.bonus_amount > 0,
			reimbursement: crewRow.reimbursement_amount > 0,
		});
	}

	async function uploadOne(file: File): Promise<string> {
		const fd = new FormData();
		fd.set("file", file);
		fd.set("kind", "crew_fee");
		fd.set("crew_name", crewRow.user_full_name ?? "");
		fd.set("role", crewRow.role_in_event ?? "");
		fd.set("payment_date", todayWIB());
		fd.set("amount", String(totalFee));
		const res = await fetch(`/api/drive/upload/${projectId}`, {
			method: "POST",
			body: fd,
		});
		if (!res.ok) {
			const text = await res.text().catch(() => "");
			throw new Error(text || `HTTP ${res.status}`);
		}
		return ((await res.json()) as { url: string }).url;
	}

	async function handleFiles(files: FileList | null) {
		if (!files || files.length === 0) return;
		const picked = Array.from(files).slice(0, MAX - urls.length);
		setUploading(true);
		const added: string[] = [];
		try {
			// Berurutan: nama file otomatis di Drive ikut urutan unggah.
			for (const f of picked) added.push(await uploadOne(f));
			toast.success(
				added.length > 1
					? `${added.length} bukti transfer ${crewRow.user_full_name} ter-upload`
					: `Bukti transfer ${crewRow.user_full_name} ter-upload`,
			);
		} catch (err) {
			toast.error(
				`Upload gagal: ${err instanceof Error ? err.message : "Unknown error"}`,
			);
		} finally {
			// Yang sudah berhasil tetap disimpan meski file berikutnya gagal.
			if (added.length) {
				const nextLabels = [...labels];
				for (const _ of added) nextLabels.push(guessLabel(nextLabels));
				onChange([...urls, ...added], nextLabels);
			}
			setUploading(false);
			if (inputRef.current) inputRef.current.value = "";
		}
	}

	return (
		<div className="space-y-1">
			<span className="block text-xs font-medium text-muted-foreground">
				Bukti transfer (optional)
			</span>
			<input
				ref={inputRef}
				type="file"
				multiple
				accept="image/*,application/pdf"
				className="hidden"
				onChange={(e) => handleFiles(e.target.files)}
				disabled={readOnly || uploading}
			/>
			{urls.map((url, i) => (
				<div
					key={url}
					className="flex flex-wrap items-center gap-2 rounded-md border border-emerald-200 bg-emerald-50 px-2 py-1.5 text-xs dark:border-emerald-900 dark:bg-emerald-950/30"
				>
					<CheckCircle2 className="h-3.5 w-3.5 text-emerald-700 dark:text-emerald-300" />
					<a
						href={url}
						target="_blank"
						rel="noopener noreferrer"
						className="flex-1 truncate text-emerald-900 hover:underline dark:text-emerald-200"
					>
						{proofParts(labels[i]).length > 0
							? `Bukti ${proofParts(labels[i])
									.map((p) => PROOF_LABEL[p]?.toLowerCase() ?? p)
									.join(" + ")}`
							: urls.length > 1
								? `Bukti ${i + 1}`
								: "Lihat bukti"}
					</a>
					{!readOnly && (
						<div className="flex gap-1">
							{Object.entries(PROOF_LABEL).map(([v, t]) => (
								<button
									key={v}
									type="button"
									aria-pressed={proofParts(labels[i]).includes(v)}
									onClick={() =>
										onChange(
											urls,
											labels.map((l, j) =>
												j === i ? toggleProofPart(l, v) : l,
											),
										)
									}
									className={cn(
										"rounded-full border px-2 py-0.5 text-[11px] font-medium transition-colors",
										proofParts(labels[i]).includes(v)
											? "border-emerald-700 bg-emerald-700 text-white"
											: "border-emerald-300 bg-white text-emerald-800 hover:bg-emerald-100 dark:bg-transparent dark:text-emerald-200",
									)}
								>
									{t}
								</button>
							))}
						</div>
					)}
					<a
						href={url}
						target="_blank"
						rel="noopener noreferrer"
						className="text-emerald-700 hover:text-emerald-900 dark:text-emerald-300"
						aria-label={`Buka bukti ${i + 1}`}
					>
						<ExternalLink className="h-3 w-3" />
					</a>
					{!readOnly && (
						<button
							type="button"
							onClick={() =>
								onChange(
									urls.filter((_, j) => j !== i),
									labels.filter((_, j) => j !== i),
								)
							}
							className="text-emerald-700 hover:text-rose-700 dark:text-emerald-300"
							aria-label={`Hapus bukti ${i + 1}`}
						>
							<X className="h-3 w-3" />
						</button>
					)}
				</div>
			))}
			{!readOnly && urls.length < MAX ? (
				<button
					type="button"
					onClick={() => inputRef.current?.click()}
					disabled={uploading}
					className="flex h-9 w-full items-center justify-center gap-2 rounded-md border border-dashed border-border-default bg-surface-1 px-3 text-xs text-muted-foreground hover:border-border-strong hover:bg-surface-3 disabled:opacity-50"
				>
					{uploading ? (
						<>
							<Loader2 className="h-3.5 w-3.5 animate-spin" />
							Uploading…
						</>
					) : urls.length > 0 ? (
						<>
							<Plus className="h-3.5 w-3.5" />
							Tambah bukti transfer
						</>
					) : (
						<>
							<Upload className="h-3.5 w-3.5" />
							Upload bukti transfer · bisa lebih dari satu
						</>
					)}
				</button>
			) : null}
		</div>
	);
}

function FeeField({
	label,
	value,
	onChange,
	readOnly,
}: {
	label: string;
	value: number;
	onChange: (v: number) => void;
	readOnly?: boolean;
}) {
	return (
		<div className="space-y-1">
			<label className="block text-xs font-medium text-muted-foreground">
				{label}
			</label>
			<RupiahInput
				value={value}
				onValueChange={onChange}
				prefixLabel={null}
				disabled={readOnly}
				aria-label={label}
				className="h-8 rounded-lg px-2.5 text-right md:text-sm"
			/>
		</div>
	);
}

const PILL =
	"inline-flex h-7 items-center rounded-full border border-border-default bg-card px-2.5 text-[12px] font-medium text-foreground transition-[transform,background-color] duration-150 ease-out hover:bg-secondary active:scale-[0.97]";

function Money({ v }: { v: number }) {
	return (
		<span className="tabular whitespace-nowrap" data-nominal>
			{formatRupiah(v)}
		</span>
	);
}

/** Satu kelompok pembayar di kotak "Biaya lapangan dari rekap crew". */
function PayerGroup({
	icon: Icon,
	title,
	total,
	items,
	children,
}: {
	icon: LucideIcon;
	title: string;
	total: number;
	items?: Array<{ label: string; amount: number; note?: ReactNode }>;
	children?: ReactNode;
}) {
	return (
		<li className="flex gap-3 py-3 last:pb-0">
			<Icon
				className="mt-0.5 size-4 shrink-0 text-muted-foreground"
				aria-hidden
			/>
			<div className="min-w-0 flex-1 space-y-1 text-[12.5px] text-muted-foreground">
				<div className="flex items-baseline justify-between gap-3 text-[13px] text-foreground">
					<p className="min-w-0 font-medium">{title}</p>
					<Money v={total} />
				</div>
				{items && items.length > 0 && (
					// Satu biaya satu baris, angka rata kanan (owner 6 Des 2026: deretan
					// "A Rp · B Rp · …" dalam satu paragraf susah dibaca).
					<ul className="space-y-0.5 pb-1">
						{items.map((it) => (
							<li
								key={`${it.label}|${it.amount}`}
								className="flex items-baseline justify-between gap-3"
							>
								<span className="min-w-0">
									{it.label}
									{it.note}
								</span>
								<Money v={it.amount} />
							</li>
						))}
					</ul>
				)}
				{children}
			</div>
		</li>
	);
}
