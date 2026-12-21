import {
	Boxes,
	Camera,
	Car,
	CheckSquare,
	FileText,
	History,
	Lock,
	Pencil,
} from "lucide-react";
import { notFound, redirect } from "next/navigation";
import { Container } from "@/components/layout/container";
import { TopbarEntityPortal } from "@/components/layouts/topbar-entity-portal";
import { EventTransportPlan } from "@/components/operations/event-transport-plan";
import { AddonSplitForm } from "@/components/rekap/addon-split-form";
import { RekapApprovalPreview } from "@/components/rekap/approval-preview";
import {
	ComplimentToggle,
	OwnerPoolToggle,
} from "@/components/rekap/compliment-toggle";
import type { CrewAssignmentRow } from "@/components/rekap/crew-fee-form";
import { CrewFeeForm } from "@/components/rekap/crew-fee-form";
import { DaftarTransferCard } from "@/components/rekap/daftar-transfer-card";
import {
	EventExtraTransactions,
	type OwnerPaidPending,
} from "@/components/rekap/event-extra-transactions";
import { KesiapanSettleCard } from "@/components/rekap/kesiapan-settle-card";
import {
	PartnerCommissionCard,
	type PartnerCommissionState,
} from "@/components/rekap/partner-commission-card";
import { ProfitPreviewCard } from "@/components/rekap/profit-preview-card";
import { RekapAuditTab } from "@/components/rekap/rekap-audit-tab";
import { RekapForm } from "@/components/rekap/rekap-form";
import { RekapGabungCard } from "@/components/rekap/rekap-gabung-card";
import { RekapHeroCard } from "@/components/rekap/rekap-hero-card";
import { RekapProofGallery } from "@/components/rekap/rekap-proof-gallery";
import { RekapSummaryTab } from "@/components/rekap/rekap-summary-tab";
import { RekapCard, SectionHeader } from "@/components/rekap/rekap-ui";
import { RekapReviewButtons } from "@/components/rekap/review-buttons";
import {
	SalesCommissionCard,
	type SalesCommissionState,
} from "@/components/rekap/sales-commission-card";
import { SettleButton } from "@/components/rekap/settle-button";
import { SettledBanner } from "@/components/rekap/settled-banner";
import { TagihkanExtendButton } from "@/components/rekap/tagihkan-extend-button";
import { UangJalanPanel } from "@/components/rekap/uang-jalan-panel";
import { CollapsibleCard } from "@/components/ui/collapsible-card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { getProfitPreview } from "@/lib/actions/profit-preview";
import {
	getRekapApprovalPreview,
	getRekapContext,
	previewRekapHpp,
} from "@/lib/actions/rekap";
import { getCurrentUser } from "@/lib/auth/get-user";
import { fetchSalesCandidates } from "@/lib/events/booking-candidates";
import { cetakPerUkuran } from "@/lib/events/spots";
import { loadTransportPlanProps } from "@/lib/events/transport-plan-props";
import {
	filterEmoneyAccounts,
	isOwnerPaid,
	ownerIdOfPayer,
	paidFromAccountId,
} from "@/lib/finance/emoney";
import { formatRupiah } from "@/lib/format";
import { EXTEND_NAMES, extendAddonFor } from "@/lib/portal/core";
import { loadDaftarTransfer } from "@/lib/rekap/daftar-transfer";
import { catatPrefill, rekapExpenseItems } from "@/lib/rekap/expense-items";
import { feeSudahSekalian, loadFeeSekalian } from "@/lib/rekap/fee-sekalian";
import { cekKesiapan } from "@/lib/rekap/kesiapan";
import {
	potongFee,
	potongPraSettle,
	saldoUangJalan,
} from "@/lib/rekap/uang-jalan";
import { loadUangJalanPanel } from "@/lib/rekap/uang-jalan-panel-data";
import { createClient } from "@/lib/supabase/server";

type RekapRow = {
	id: string;
	cetak_total: number;
	media_set_used: number;
	sleeve_used: number;
	flashdisk_used: number;
	pouch_used: number;
	photomagnet_used: number;
	keychain_used: number;
	photomagnet_paid: number;
	photomagnet_bonus: number;
	keychain_paid: number;
	keychain_bonus: number;
	custom_materials: Record<string, number> | null;
	proof_photo_urls: string[];
	crew_notes: string | null;
	is_approved: boolean | null;
	reviewed_at: string | null;
	review_notes: string | null;
	stock_committed_at: string | null;
	stock_movement_batch_id: string | null;
	hpp_snapshot_total: number | null;
	created_at: string;
	status: "draft" | "submitted" | "reviewed" | "rejected" | "settled";
	locked: boolean | null;
	transport_method: "online" | "rental" | "none" | null;
	transport_cost: number | string | null;
	transport_proof_berangkat_url: string | null;
	transport_proof_pulang_url: string | null;
	bensin_cost: number | string | null;
	toll_cost: number | string | null;
	parking_cost: number | string | null;
	konsumsi_cost: number | string | null;
	extend_jam: number | null;
	lainnya_items: Array<{
		note: string;
		amount: number;
		// "owner" | users.id penalang | "crew" (belum ditentukan) — lihat
		// ExpensePaidBy di lib/actions/rekap.ts.
		paid_by?: string;
		nota_url?: string | null;
	}> | null;
	expense_paid_by: Record<string, string> | null;
	expense_nota_urls: Record<string, string> | null;
	uj_terima: number | null;
	spot_cetak?: unknown;
	uj_metode: string | null;
	uj_holder: string | null;
	uj_sisa: string | null;
	uj_bukti_url: string | null;
	uj_kembali_metode: string | null;
	uj_kembali_bukti_url: string | null;
	uj_rincian: unknown;
	uj_kembali_owner: string | null;
	uj_kembali_jumlah: number | null;
	uj_kembali_tanggal: string | null;
	submitted_by: string | null;
	submitted_by_user: { full_name: string } | null;
	reviewer: { full_name: string } | null;
};

type AssignmentJoin = {
	id: string;
	user_id: string | null;
	role_in_event: "lead" | "asisten" | "crew_c";
	fee_amount: number | null;
	bonus_amount: number | null;
	reimbursement_amount: number | null;
	payment_notes: string | null;
	payment_proof_url: string | null;
	payment_proof_urls: string[] | null;
	payment_proof_labels: string[] | null;
	payment_admin_fee: number | null;
	fee_gabungan?: string | null;
	is_paid: boolean | null;
	paid_via_account: string | null;
	paid_at: string | null;
	user:
		| { full_name: string; nickname?: string | null }
		| { full_name: string; nickname?: string | null }[]
		| null;
};

export default async function EventRekapPage({
	params,
	searchParams,
}: {
	params: Promise<{ projectId: string }>;
	searchParams: Promise<{ koreksi?: string }>;
}) {
	const { projectId } = await params;
	// "Ubah / bukti" dari kartu hutang-piutang owner → Koreksi rekap terbuka.
	const bukaKoreksi = (await searchParams).koreksi === "1";

	const me = await getCurrentUser();
	if (!me) redirect("/login");
	const isOwnerLevel =
		me.profile.role === "super_admin" || me.profile.role === "owner";
	if (!isOwnerLevel) redirect("/login");
	const isSuperAdmin = me.profile.role === "super_admin";

	const supabase = await createClient();

	const { data: event } = await supabase
		.from("events")
		.select(
			`id, project_id, client_name, event_date, venue_name, status, grand_total,
			total_paid, remaining_balance, frame_size, gross_up_pph_amount,
			channel, vendor_name, vendor_commission_mode, vendor_commission_amount,
			referrer_user_id, referrer_commission,
			sales_user_id, direct_sales_commission, is_compliment, owner_pool_enabled,
			service_type, transport_mode, transport_vehicle, transport_rental_cost,
			transport_nota_url, transport_paid_by, transport_share_group`,
		)
		.eq("project_id", projectId)
		.maybeSingle();

	if (!event) notFound();

	const [{ data: rekapData }, { data: assignments }, { data: settlement }] =
		await Promise.all([
			supabase
				.from("crew_rekap")
				.select(
					`id, cetak_total, spot_cetak, media_set_used, sleeve_used,
					flashdisk_used, pouch_used, photomagnet_used, keychain_used,
					photomagnet_paid, photomagnet_bonus, keychain_paid, keychain_bonus,
					custom_materials, status, locked,
					proof_photo_urls, crew_notes, is_approved, reviewed_at, review_notes,
					stock_committed_at, stock_movement_batch_id, hpp_snapshot_total, created_at,
					transport_method, transport_cost,
					transport_proof_berangkat_url, transport_proof_pulang_url,
					bensin_cost, toll_cost, parking_cost, konsumsi_cost, extend_jam, lainnya_items,
					expense_paid_by, expense_nota_urls, submitted_by, uj_terima, uj_metode, uj_holder, uj_sisa, uj_bukti_url, uj_kembali_metode, uj_kembali_bukti_url, uj_rincian, uj_kembali_owner, uj_kembali_jumlah, uj_kembali_tanggal, gabung_group,
					submitted_by_user:users!crew_rekap_submitted_by_fkey(full_name),
					reviewer:users!crew_rekap_reviewed_by_fkey(full_name)`,
				)
				.eq("event_id", event.id)
				.maybeSingle(),
			supabase
				.from("crew_assignments")
				.select(
					`id, user_id, role_in_event, fee_amount, bonus_amount, reimbursement_amount,
					payment_notes, payment_proof_url, payment_proof_urls, payment_proof_labels, payment_admin_fee, fee_gabungan, is_paid, paid_via_account, paid_at,
					user:users!crew_assignments_user_id_fkey(full_name, nickname)`,
				)
				.eq("event_id", event.id),
			supabase
				.from("event_settlements")
				.select(
					`id, journal_entry_id, closed_at, is_reopened, reopen_reason,
					net_profit, closed_by_user:users!event_settlements_closed_by_fkey(full_name)`,
				)
				.eq("event_id", event.id)
				.maybeSingle(),
		]);

	const context = await getRekapContext(event.id as string);
	if ("error" in context) {
		return (
			<Container size="xl">
				<div className="rounded-md border border-amber-300 bg-amber-50 p-3 dark:border-amber-900 dark:bg-amber-950/30">
					<p className="text-sm font-medium text-foreground">
						Gagal load konteks rekap: {context.error}
					</p>
				</div>
			</Container>
		);
	}

	const rekap = rekapData
		? ({
				...rekapData,
				submitted_by_user: Array.isArray(rekapData.submitted_by_user)
					? rekapData.submitted_by_user[0]
					: rekapData.submitted_by_user,
				reviewer: Array.isArray(rekapData.reviewer)
					? rekapData.reviewer[0]
					: rekapData.reviewer,
			} as RekapRow)
		: null;

	const isSettled = event.status === "completed";
	// Atur sewa mobil & pembayarannya langsung dari rekap (owner 6 Des 2026).
	const transportPlan = isSettled
		? null
		: await loadTransportPlanProps(supabase, event);
	// Approved iff is_approved is actually true (or already settled). Don't trust
	// status==='reviewed' alone: reopen_settlement sets is_approved=false but
	// leaves status='reviewed', so a reopened+uncommitted rekap must NOT read as
	// approved (it needs re-approval before settle).
	const recapApproved =
		rekap?.is_approved === true || rekap?.status === "settled";
	const recapLocked = rekap?.locked === true || isSettled;

	const settlementClosedBy = settlement?.closed_by_user
		? Array.isArray(settlement.closed_by_user)
			? settlement.closed_by_user[0]?.full_name
			: (settlement.closed_by_user as { full_name: string }).full_name
		: null;

	// Fee crew cuma boleh dibayar kalau event benar-benar ter-akrual ke 2-100
	// Hutang Crew di buku SEKARANG: punya settlement, closed_at >= finance cutoff,
	// dan belum di-reopen. Event lama yang ditutup pre-cutoff (frozen, tanpa
	// posting buku) tidak boleh — kalau dibayar, 2-100 jadi minus. payCrewFee juga
	// menolak server-side (defense in depth); ini menyembunyikan tombol Bayar-nya.
	const { data: cutoffCfg } = await supabase
		.from("system_config")
		.select("value")
		.eq("key", "finance_cutoff_date")
		.maybeSingle();
	const financeCutoff =
		typeof cutoffCfg?.value === "string" && cutoffCfg.value.length > 0
			? cutoffCfg.value
			: null;
	const settlementClosedDay =
		typeof settlement?.closed_at === "string"
			? settlement.closed_at.slice(0, 10)
			: null;
	const crewPayable = Boolean(
		settlementClosedDay &&
			!settlement?.is_reopened &&
			(!financeCutoff || settlementClosedDay >= financeCutoff),
	);

	// Profit preview only fetched if rekap exists (avoid empty RPC calls)
	const profitPreviewResult = rekap?.id
		? await getProfitPreview(event.id as string)
		: null;
	const profitPreview =
		profitPreviewResult && profitPreviewResult.ok
			? profitPreviewResult.data
			: null;

	// Crew fee rows — normalize joined user
	const crewFeeRows: CrewAssignmentRow[] = (assignments ?? []).map((a) => {
		const aj = a as unknown as AssignmentJoin;
		const u = Array.isArray(aj.user) ? aj.user[0] : aj.user;
		return {
			assignment_id: aj.id,
			user_id: aj.user_id ?? null,
			user_full_name: u?.full_name ?? "—",
			user_nickname: u?.nickname?.trim() || null,
			role_in_event: aj.role_in_event,
			fee_amount: Number(aj.fee_amount ?? 0),
			bonus_amount: Number(aj.bonus_amount ?? 0),
			reimbursement_amount: Number(aj.reimbursement_amount ?? 0),
			payment_notes: aj.payment_notes ?? null,
			// Semua bukti; baris lama tanpa array → bukti tunggal di kolom lama.
			payment_proof_urls: aj.payment_proof_urls?.length
				? aj.payment_proof_urls
				: aj.payment_proof_url
					? [aj.payment_proof_url]
					: [],
			payment_proof_labels: aj.payment_proof_labels ?? [],
			payment_admin_fee: Number(aj.payment_admin_fee ?? 0),
			fee_gabungan: (aj.fee_gabungan as string | null) ?? null,
			is_paid: Boolean(aj.is_paid),
			paid_via_account: aj.paid_via_account ?? null,
			paid_at: aj.paid_at ?? null,
		};
	});

	// Kas/bank + uang jalan crew (DR-049) — pemuat yang sama dengan halaman event.
	const uj = await loadUangJalanPanel(supabase, event.id as string);
	const {
		cashAccounts,
		ledger: ujLedger,
		owners: ujOwnerOptions,
		talangan: talanganOwner,
		talanganSemua,
		penerima: ujPenerima,
		pemegang: ujPemegang,
		sudahPotong: ujSudahPotong,
		terpakaiRekap: ujTerpakaiRekap,
		queuedEntries,
		extraTxnRows,
		sisaUangJalan,
	} = uj;
	// Kartu e-toll cuma alat bayar kebutuhan transportasi. Semua kartu pembayaran
	// lain (fee crew, komisi, hutang) memakai daftar tanpa kartu; hanya kartu
	// "Pemasukan / pengeluaran lain" yang menerimanya, dan di sana pun disaring
	// lagi per kategori biaya.
	const cashAccountsNoCard = filterEmoneyAccounts(cashAccounts, false);
	// Fee crew yang sama di event lain hari ini — transfer gabungan sebelum
	// settle (DR-072) & "Bayar sekalian" sesudah settle (DR-071).
	const feeSekalian =
		event.status !== "cancelled"
			? await loadFeeSekalian(
					supabase,
					event.id as string,
					event.event_date as string,
					[
						...new Set(
							(assignments ?? [])
								.map((a) => a.user_id as string | null)
								.filter((u): u is string => !!u),
						),
					],
				)
			: {};
	const uangJalanSumber = uj.sumberUangJalan.map((u) => ({
		...u,
		name: context.crew.find((c) => c.user_id === u.user_id)?.name ?? "crew",
	}));
	// Sisa uang jalan yang masih di tangan crew (negatif = kurang, ditalangi
	// crew) — angka yang SAMA di panel uang jalan & kartu Fee crew. Kosong
	// untuk crew yang uang jalannya sudah diperhitungkan saat bayar fee.
	const uangJalanSisa: Record<string, number> = Object.fromEntries(
		ujPenerima
			.filter((u) => !ujSudahPotong(u))
			.map((u) => [u, sisaUangJalan(u)]),
	);
	// Uang jalan yang diberikan per crew — biaya atas nama pemegangnya
	// ditampilkan "dibayar pakai uang jalan" di kartu Fee crew.
	const uangJalanDiberi: Record<string, number> = {};
	for (const l of ujLedger)
		if (l.kind === "beri" && !l.is_reversed)
			uangJalanDiberi[l.user_id] = (uangJalanDiberi[l.user_id] ?? 0) + l.amount;
	const uangJalanPotong = Object.fromEntries(
		crewFeeRows.map((r) => [
			r.assignment_id,
			r.is_paid || !r.user_id
				? 0
				: potongFee({
						saldo: saldoUangJalan(
							ujLedger.filter((l) => l.user_id === r.user_id),
						),
						total: r.fee_amount + r.bonus_amount + r.reimbursement_amount,
						reimbursement: r.reimbursement_amount,
						sisa:
							(rekap?.uj_sisa as "potong_fee" | "kembalikan" | null) ?? null,
					}),
		]),
	);

	// Komisi yang menempel di event ini — untuk opsi "sekalian bayar komisi" di
	// dialog settle (biar owner tidak perlu mampir ke Finance › Komisi). Vendor
	// "Potongan Langsung" dilewati: komisinya sudah dipotong dari aliran uang.
	// Kalau sudah ada pembayaran aktif sebelum settle, itu pasti uang muka →
	// tidak perlu ditawari bayar lagi, cukup diberitahu.
	// Komisi mitra (vendor/relasi) — kartunya sendiri di halaman ini. Vendor
	// "Potongan Langsung" dilewati: komisinya sudah dipotong dari aliran uang,
	// bukan utang yang perlu dibayar.
	const { data: activePayouts } = await supabase
		.from("commission_payouts")
		.select("kind, amount, payment_date, proof_url, is_advance")
		.eq("event_id", event.id)
		.eq("is_reversed", false);
	const payoutByKind = new Map(
		(activePayouts ?? []).map((p) => [p.kind as string, p]),
	);

	let partnerCommission: PartnerCommissionState | null = null;
	{
		const channel = event.channel as string | null;
		let kind: "vendor" | "relasi" | null = null;
		let amount = 0;
		let payeeName = "";
		let payeeUserId: string | null = null;
		if (
			channel === "vendor" &&
			event.vendor_commission_mode !== "upfront_cut"
		) {
			kind = "vendor";
			amount = Number(event.vendor_commission_amount ?? 0);
			payeeName = (event.vendor_name as string) ?? "Vendor";
		} else if (channel === "relasi") {
			kind = "relasi";
			amount = Number(event.referrer_commission ?? 0);
			payeeUserId = (event.referrer_user_id as string | null) ?? null;
			payeeName = "Relasi";
		}
		if (kind && amount > 0) {
			if (payeeUserId) {
				const { data: payee } = await supabase
					.from("users")
					.select("full_name")
					.eq("id", payeeUserId)
					.maybeSingle();
				payeeName = (payee?.full_name as string) ?? payeeName;
			}
			const payout = payoutByKind.get(kind);
			partnerCommission = {
				kind,
				payeeName,
				amount,
				isPaid: Boolean(payout),
				paidAmount: Number(payout?.amount ?? 0),
				paidDate: (payout?.payment_date as string | null) ?? null,
				proofUrl: (payout?.proof_url as string | null) ?? null,
				isAdvance: payout?.is_advance === true,
			};
		}
	}

	// Komisi sales Tetra — kartunya sendiri di halaman ini (bukan di dialog
	// settle). Berlaku di semua channel: event vendor pun sales/admin yang
	// closing tetap dapat komisi, terpisah dari komisi mitra.
	const salesUserId = (event.sales_user_id as string | null) ?? null;
	const [{ data: salesPayee }, teamUsers] = await Promise.all([
		salesUserId
			? supabase
					.from("users")
					.select("full_name, nickname")
					.eq("id", salesUserId)
					.maybeSingle()
			: Promise.resolve({ data: null }),
		// Urut dari yang paling sering closing, bukan abjad — sama dengan
		// picker di form booking.
		fetchSalesCandidates(supabase),
	]);
	const salesCandidates = teamUsers.map((u) => ({
		id: u.id,
		name: u.nickname?.trim() || u.full_name || "Tanpa nama",
		role: u.role,
	}));
	const salesPayout = payoutByKind.get("sales");
	const salesCommissionState: SalesCommissionState = {
		userId: salesUserId,
		payeeName:
			(salesPayee?.nickname as string | null)?.trim() ||
			(salesPayee?.full_name as string | null) ||
			null,
		amount: Number(event.direct_sales_commission ?? 0),
		isPaid: Boolean(salesPayout),
		paidAmount: Number(salesPayout?.amount ?? 0),
		paidDate: (salesPayout?.payment_date as string | null) ?? null,
		proofUrl: (salesPayout?.proof_url as string | null) ?? null,
		isAdvance: salesPayout?.is_advance === true,
	};

	const proofCount = rekap?.proof_photo_urls?.length ?? 0;

	// Estimasi HPP — use the CANONICAL number so the hero matches the committed
	// snapshot and the settlement exactly. Prefer the frozen hpp_snapshot_total
	// (once approved); before approval fall back to previewRekapHpp, which runs
	// the same planRekapDeduction engine the approval/settle use. (The old
	// mapping-based computeRekapCost diverged from the canonical planner.)
	let hppTotal = 0;
	if (rekap) {
		if (rekap.hpp_snapshot_total != null) {
			hppTotal = Number(rekap.hpp_snapshot_total);
		} else {
			const hpp = await previewRekapHpp(event.id as string);
			hppTotal = hpp?.total ?? 0;
		}
	}

	// Canonical consumption lines — the SAME array the "Stok" tab + settlement
	// use (planRekapDeduction). Feeds the "Ringkasan" tab so both tabs show
	// identical qty + HPP (incl. assembly-bundled pouch/box). Was previously
	// computed from the divergent field-based computeRekapCost.
	const rekapPreview = rekap
		? await getRekapApprovalPreview(rekap.id as string)
		: null;
	const rekapLines = rekapPreview?.ok ? rekapPreview.lines : [];

	// Field expense breakdown — ditampilkan sebagai INFO di Fee crew form,
	// DIPILAH per pembayar (flag dari form rekap): talangan crew = perlu
	// di-rembers via kolom Reimburse; dibayar owner = uang perusahaan sudah
	// keluar, TIDAK ikut Hutang Crew di settlement (owner catat via Catat
	// transaksi). Owner attribute reimburse manual ke crew yang benar-benar
	// bayar (mis. transport dibayar Lead, konsumsi dibayar Asisten).
	let fieldExpenseBreakdown:
		| {
				total: number;
				crewFrontedTotal: number;
				ownerPaidTotal: number;
				cardPaidTotal: number;
				items: Array<{
					/** Kunci koreksi: transport/bensin/toll/parking/konsumsi/lainnya:<i>. */
					key: string;
					/** Nilai expense_paid_by apa adanya. */
					rawPayer: string;
					label: string;
					amount: number;
					paidBy: "crew" | "owner" | "card";
					/** users.id penalang — null kalau crew tapi belum ditentukan siapa. */
					payerUserId: string | null;
					/** Owner tertentu yang membayar ('owner:<id>') — jadi hutang ke dia. */
					ownerId?: string | null;
					payerName: string | null;
					/** Prefill kartu "Pemasukan / pengeluaran lain" — item dibayar owner. */
					catatPrefill?: {
						categoryId: string;
						amount: number;
						note: string;
						proofUrl: string | null;
					};
					/** Sudah pernah dicatat ke pembukuan (jurnal dgn keterangan sama). */
					catatRecorded?: boolean;
				}>;
				/** Total talangan per crew (users.id) — dasar auto-isi reimbursement. */
				byCrew: Record<string, number>;
				/** Talangan crew yang belum ditentukan penalangnya (data lama). */
				unattributedTotal: number;
		  }
		| undefined;
	if (rekap) {
		const crewNameById = new Map(
			context.crew.map((c) => [c.user_id, c.name] as const),
		);
		const items: Array<{
			key: string;
			rawPayer: string;
			label: string;
			amount: number;
			/** "card" = dibayar langsung dari saldo perusahaan (kartu e-toll/kas/bank). */
			paidBy: "crew" | "owner" | "card";
			payerUserId: string | null;
			ownerId?: string | null;
			payerName: string | null;
			catatPrefill?: {
				categoryId: string;
				amount: number;
				note: string;
				proofUrl: string | null;
			};
			catatRecorded?: boolean;
		}> = [];
		// Biaya yang dibayar owner TIDAK masuk OpEx settlement (by design), jadi
		// harus dibukukan lewat Catat transaksi. Prefill ini mengisi kartu
		// "Pemasukan / pengeluaran lain" di halaman yang sama — dulu deep-link ke
		// /finance, yang berarti owner keluar dari halaman rekap di tengah proses.
		// Sudah masuk buku ATAU sudah antre untuk dibukukan saat settle — dua-duanya
		// berarti "jangan catat lagi".
		const recordedNotes = new Set([
			...extraTxnRows
				.filter((r) => r.isOut)
				.map((r) => r.description.trim().toLowerCase()),
			// Antrean dari rekap (fromRekap) dikelola syncOwnerPaidQueue: ikut
			// terhapus saat pembayar dikoreksi, jadi bukan "catatan yang harus
			// dihapus manual" (dulu memicu peringatan dobel palsu, 14 Nov 2026).
			...queuedEntries
				.filter(
					(q) =>
						q.kind === "expense" && q.direction === "keluar" && !q.fromRekap,
				)
				.map((q) => (q.note ?? "").trim().toLowerCase()),
		]);
		const ownerNameById = new Map(
			ujOwnerOptions.map((o) => [o.id, o.name] as const),
		);
		for (const it of rekapExpenseItems(rekap)) {
			// Empat dunia: kartu (acct:), owner (owner / owner:<id>), crew. Tanpa
			// cabang "card", uuid rekening terbaca sebagai id penalang.
			const ownerId = ownerIdOfPayer(it.rawPayer);
			const paidBy: "crew" | "owner" | "card" =
				paidFromAccountId(it.rawPayer) !== null
					? "card"
					: isOwnerPaid(it.rawPayer)
						? "owner"
						: "crew";
			// Tanpa penalang + ada uang jalan → pemegang uang jalan (aturan yang
			// sama dengan form crew & settle).
			const payerUserId =
				paidBy !== "crew"
					? null
					: it.rawPayer !== "crew"
						? it.rawPayer
						: ujPemegang;
			const pre = catatPrefill(it, event.client_name as string);
			items.push({
				key: it.key,
				rawPayer: it.rawPayer,
				label: it.label,
				amount: it.amount,
				paidBy,
				payerUserId,
				ownerId,
				payerName: ownerId
					? (ownerNameById.get(ownerId) ?? "owner")
					: payerUserId
						? (crewNameById.get(payerUserId) ?? null)
						: null,
				// Owner tertentu → otomatis jadi hutang ke owner itu lewat antrean
				// settle (syncOwnerPaidQueue), jadi tanpa tombol Catat.
				catatPrefill: paidBy === "owner" && !ownerId ? pre : undefined,
				// Keterangannya deterministik: transaksi lain dgn keterangan persis
				// sama = biaya ini sudah dibukukan / diantre.
				catatRecorded:
					paidBy === "owner" && recordedNotes.has(pre.note.toLowerCase()),
			});
		}
		const total = items.reduce((s, x) => s + x.amount, 0);
		const crewFrontedTotal = items
			.filter((x) => x.paidBy === "crew")
			.reduce((s, x) => s + x.amount, 0);
		const ownerPaidSum = items
			.filter((x) => x.paidBy === "owner")
			.reduce((s, x) => s + x.amount, 0);
		const cardPaidSum = items
			.filter((x) => x.paidBy === "card")
			.reduce((s, x) => s + x.amount, 0);
		// Talangan dikelompokkan per penalang → owner tinggal satu klik untuk
		// mengisi reimbursement tiap crew sesuai yang benar-benar dia bayar.
		const byCrew: Record<string, number> = {};
		let unattributedTotal = 0;
		for (const it of items) {
			if (it.paidBy !== "crew") continue;
			if (it.payerUserId) {
				byCrew[it.payerUserId] = (byCrew[it.payerUserId] ?? 0) + it.amount;
			} else {
				unattributedTotal += it.amount;
			}
		}
		if (total > 0) {
			fieldExpenseBreakdown = {
				total,
				crewFrontedTotal,
				// Dihitung eksplisit, bukan sisa pengurangan: sejak ada pembayar
				// kartu, "bukan talangan crew" tidak lagi sama dengan "dibayar owner".
				ownerPaidTotal: ownerPaidSum,
				cardPaidTotal: cardPaidSum,
				items,
				byCrew,
				unattributedTotal,
			};
		}
	}

	// Settle gating — name exactly what's blocking so the owner doesn't have to
	// scroll back and hunt for it.
	const roleLabel: Record<CrewAssignmentRow["role_in_event"], string> = {
		lead: "Lead",
		asisten: "Asisten",
		crew_c: "Crew",
	};
	const crewMissingFee = crewFeeRows.filter((r) => r.fee_amount <= 0);
	// Biaya dibayar owner yang BELUM dibukukan — bahan tombol "Catat semua" di
	// kartu Pemasukan/pengeluaran lain. Mencatat satu per satu bikin owner malas,
	// dan beban yang tidak pernah dicatat = laba kelihatan lebih besar dari
	// aslinya (biaya ini sengaja tidak ikut Hutang Crew di settlement).
	const ownerPaidPendingList: OwnerPaidPending[] = (
		fieldExpenseBreakdown?.items ?? []
	)
		.filter(
			(it) => it.paidBy === "owner" && it.catatPrefill && !it.catatRecorded,
		)
		.map((it) => ({
			label: it.label,
			categoryId: it.catatPrefill?.categoryId ?? "operasional-lain",
			amount: it.catatPrefill?.amount ?? it.amount,
			note: it.catatPrefill?.note ?? it.label,
			proofUrl: it.catatPrefill?.proofUrl ?? null,
		}));
	const ownerPaidPending = ownerPaidPendingList;
	const ownerPaidPendingTotal = ownerPaidPendingList.reduce(
		(s, p) => s + p.amount,
		0,
	);

	// Fee yang sudah ikut transfer sekalian di acara lain → dikunci & "Sudah".
	const feeLunasSekalian = await feeSudahSekalian(
		supabase,
		event.id as string,
		crewFeeRows.map((r) => ({
			id: r.assignment_id,
			fee_gabungan: r.fee_gabungan,
			is_paid: r.is_paid,
		})),
	);
	// Kartu "Yang perlu ditransfer" — angka dari state kartu Fee crew/Komisi.
	const daftarTransfer = rekap
		? await loadDaftarTransfer(supabase, {
				crew: crewFeeRows,
				sekalian: feeLunasSekalian,
				gabung: Object.fromEntries(
					crewFeeRows
						.filter((r) => r.fee_gabungan && r.user_id)
						.map((r) => [
							r.assignment_id,
							(feeSekalian[r.user_id as string] ?? [])
								.filter((x) => x.gabungan === r.fee_gabungan)
								.map((x) => ({
									nama: x.eventName,
									bersih: Math.max(0, x.total - x.potong),
								})),
						]),
				),
				uangJalanSisa,
				byCrew: fieldExpenseBreakdown?.byCrew,
				partner: partnerCommission,
				partnerUserId:
					partnerCommission?.kind === "relasi"
						? ((event.referrer_user_id as string | null) ?? null)
						: null,
				sales: salesCommissionState,
				talangan: talanganSemua,
				queued: queuedEntries,
				event: event as Parameters<typeof loadDaftarTransfer>[1]["event"],
				isSettled,
			})
		: [];

	const settleDisabledReason = !rekap
		? "Rekap belum di-submit. Input data rekap dulu."
		: !recapApproved
			? "Approve rekap dulu sebelum settle."
			: proofCount < 1
				? "Minimal 1 foto bukti diperlukan."
				: crewFeeRows.length === 0
					? "Belum ada crew di-assign — assign crew dulu sebelum settle."
					: crewMissingFee.length > 0
						? `Fee belum diisi: ${crewMissingFee
								.map(
									(r) => `${r.user_full_name} (${roleLabel[r.role_in_event]})`,
								)
								.join(", ")}.`
						: undefined;

	const defaults = rekap
		? {
				cetak_total: String(rekap.cetak_total),
				spot_cetak: JSON.stringify(
					(rekap as { spot_cetak?: unknown }).spot_cetak ?? {},
				),
				media_set_used: String(rekap.media_set_used),
				sleeve_used: String(rekap.sleeve_used),
				flashdisk_used: String(rekap.flashdisk_used),
				pouch_used: String(rekap.pouch_used),
				photomagnet_used: String(rekap.photomagnet_used),
				keychain_used: String(rekap.keychain_used),
				custom_materials: JSON.stringify(rekap.custom_materials ?? {}),
				proof_photo_urls: (rekap.proof_photo_urls ?? []).join("\n"),
				crew_notes: rekap.crew_notes ?? "",
				transport_method: (rekap.transport_method ?? "none") as
					| "online"
					| "rental"
					| "none",
				transport_cost: String(rekap.transport_cost ?? 0),
				transport_proof_berangkat_url:
					rekap.transport_proof_berangkat_url ?? "",
				transport_proof_pulang_url: rekap.transport_proof_pulang_url ?? "",
				bensin_cost: String(rekap.bensin_cost ?? 0),
				toll_cost: String(rekap.toll_cost ?? 0),
				parking_cost: String(rekap.parking_cost ?? 0),
				konsumsi_cost: String(rekap.konsumsi_cost ?? 0),
				extend_jam: String(rekap.extend_jam ?? 0),
				lainnya_items: JSON.stringify(rekap.lainnya_items ?? []),
				expense_paid_by: JSON.stringify(rekap.expense_paid_by ?? {}),
				expense_nota_urls: JSON.stringify(rekap.expense_nota_urls ?? {}),
				uj_terima: String(rekap.uj_terima ?? 0),
				uj_metode: rekap.uj_metode ?? "",
				uj_holder: rekap.uj_holder ?? "",
				uj_sisa: rekap.uj_sisa ?? "",
				uj_bukti_url: rekap.uj_bukti_url ?? "",
				uj_kembali_metode: rekap.uj_kembali_metode ?? "",
				uj_kembali_bukti_url: rekap.uj_kembali_bukti_url ?? "",
				uj_rincian: rekap.uj_rincian ? JSON.stringify(rekap.uj_rincian) : "",
				uj_kembali_owner: rekap.uj_kembali_owner ?? "",
				uj_kembali_jumlah:
					rekap.uj_kembali_jumlah != null
						? String(rekap.uj_kembali_jumlah)
						: "",
				uj_kembali_tanggal: rekap.uj_kembali_tanggal ?? "",
			}
		: undefined;

	// Kesiapan settle (owner 24 Nov 2026): yang bikin angka settle salah
	// tampil di atas, lengkap dengan biaya lapangan sebelum rekap disetujui.
	// Nama saldo Tetra yang membayar: kartu e-toll (bank_accounts) atau saldo
	// titipan di pemilik mobil sewa (transport_vehicles, DR-092).
	const [{ data: titipanCars }, { data: rekeningTetra }] = await Promise.all([
		supabase
			.from("transport_vehicles")
			.select("id, name")
			.not("saldo_coa", "is", null),
		// Sewa mobil dibayar langsung dari rekening bank Tetra.
		supabase
			.from("bank_accounts")
			.select("id, account_name")
			.eq("account_kind", "bank"),
	]);
	const saldoName = new Map<string, string>([
		...context.cards.map((c) => [c.id, `Kartu ${c.name}`] as const),
		...(rekeningTetra ?? []).map(
			(r) => [r.id as string, `Rekening ${r.account_name}`] as const,
		),
		...(titipanCars ?? []).map(
			(v) => [v.id as string, `Saldo titipan ${v.name}`] as const,
		),
	]);
	// Satu bahasa "dibayar pakai" (owner 6 Des 2026): nama panggilan, owner
	// ditandai "(owner)", uang jalan disebut uang jalan — bukan nama lengkap.
	const labelPembayar = (
		it: NonNullable<typeof fieldExpenseBreakdown>["items"][number],
	) => {
		if (it.paidBy === "card")
			return (
				saldoName.get(paidFromAccountId(it.rawPayer) ?? "") ?? "Saldo Tetra"
			);
		if (it.paidBy === "owner")
			return it.ownerId ? `${it.payerName} (owner)` : "Owner (belum dipilih)";
		if (!it.payerUserId || !it.payerName) return "Crew (belum dipilih)";
		return (uangJalanDiberi[it.payerUserId] ?? 0) > 0
			? `Uang jalan ${it.payerName}`
			: `Uang pribadi ${it.payerName}`;
	};
	const biayaKesiapan = (fieldExpenseBreakdown?.items ?? [])
		.filter((it) => it.amount > 0)
		.map((it) => {
			const lainnya = /^lainnya:(\d+)$/.exec(it.key);
			const notaUrl = lainnya
				? (rekap?.lainnya_items?.[Number(lainnya[1])]?.nota_url ?? null)
				: (rekap?.expense_nota_urls?.[it.key] ?? null);
			// Tap kartu e-toll tak keluar struk; sewa dari saldo titipan tak
			// dibayar tunai — dua-duanya tidak dihitung kurang nota.
			const perluNota = it.paidBy !== "card";
			// Transport online: buktinya 2 (berangkat & pulang), keduanya wajib
			// (Rama 15 Des 2026) — bukan satu "Nota".
			if (it.key === "transport" && rekap?.transport_method === "online") {
				const notas = [
					{ label: "Berangkat", url: rekap.transport_proof_berangkat_url },
					{ label: "Pulang", url: rekap.transport_proof_pulang_url },
				].map((n) => ({
					label: n.label,
					url: (n.url as string | null) || null,
				}));
				return {
					label: it.label,
					amount: it.amount,
					payer: labelPembayar(it),
					notaUrl: null,
					notas,
					perluNota,
					nota: notas.every((n) => n.url) || !perluNota,
				};
			}
			return {
				label: it.label,
				amount: it.amount,
				payer: labelPembayar(it),
				notaUrl,
				perluNota,
				nota: Boolean(notaUrl) || !perluNota,
			};
		});
	// Extend hari H: laporan crew vs add-on Tambahan Durasi yang sudah ditagih.
	const extendJam = Number(rekap?.extend_jam ?? 0);
	const extendDitagihJam = context.paid_addons
		.filter((a) => EXTEND_NAMES.includes(a.name))
		.reduce((t, a) => t + a.quantity, 0);
	const extendNama = extendAddonFor(event.service_type);
	const { data: extendAddon } =
		extendJam > extendDitagihJam
			? await supabase
					.from("addons")
					.select("price")
					.eq("name", extendNama)
					.maybeSingle()
			: { data: null };
	const kesiapan = rekap
		? cekKesiapan({
				projectId,
				disetujui: recapApproved,
				transport: rekap.transport_method ?? null,
				sewaMobil: Number(event.transport_rental_cost ?? 0) || null,
				crewCount: context.crew.length,
				durasiJam: context.pkg.duration_hours ?? null,
				biaya: biayaKesiapan,
				ujDilapor: Number(rekap.uj_terima ?? 0),
				ujTercatat: ujLedger
					.filter(
						(l) =>
							l.kind === "beri" &&
							!l.is_reversed &&
							l.user_id === rekap.uj_holder,
					)
					.reduce((t, l) => t + l.amount, 0),
				sisaTagihan: Number(event.remaining_balance ?? 0),
				extendJam,
				extendDitagih: extendDitagihJam >= extendJam,
			})
		: [];

	// Rekap gabungan (DR-103): acara-acara yang biayanya diisi crew bersama.
	const gabungGroup = (rekapData as { gabung_group?: string | null } | null)
		?.gabung_group;
	const { data: gabungRows } = gabungGroup
		? await supabase
				.from("crew_rekap")
				.select(
					`is_approved, transport_cost, bensin_cost, toll_cost, parking_cost,
					konsumsi_cost, lainnya_items, expense_paid_by, expense_nota_urls,
					event:events!inner(id, project_id, client_name, start_time)`,
				)
				.eq("gabung_group", gabungGroup)
		: { data: null };
	const gabungAcara = (gabungRows ?? [])
		.map((r) => {
			const ev = (Array.isArray(r.event) ? r.event[0] : r.event) as {
				id: string;
				project_id: string;
				client_name: string;
				start_time: string | null;
			};
			return {
				projectId: ev.project_id,
				name: ev.client_name,
				jam: ev.start_time ?? "",
				biaya: rekapExpenseItems(
					r as unknown as Parameters<typeof rekapExpenseItems>[0],
				).reduce((t, it) => t + it.amount, 0),
				approved: r.is_approved === true,
				ini: ev.id === event.id,
			};
		})
		.sort((a, b) => a.jam.localeCompare(b.jam));

	return (
		<Container size="xl" className="space-y-3 pb-32">
			<TopbarEntityPortal name={event.client_name} />
			{isSettled && settlement && (
				<SettledBanner
					eventId={event.id as string}
					projectId={projectId}
					settledAt={settlement.closed_at}
					closedByName={settlementClosedBy}
					netProfit={Number(settlement.net_profit ?? 0)}
					isReopened={Boolean(settlement.is_reopened)}
					journalEntryId={settlement.journal_entry_id ?? null}
					// Reopen: owner & super_admin (RPC memakai is_owner_level()).
					isSuperAdmin
				/>
			)}

			<RekapHeroCard
				clientName={event.client_name}
				projectId={event.project_id}
				eventDate={event.event_date}
				venueName={event.venue_name}
				pkg={context.pkg}
				unitCount={context.spots.unitCount}
				isApproved={rekap?.is_approved}
				submitted={Boolean(rekap)}
				hppTotal={hppTotal}
				totalCetak={rekap?.cetak_total ?? 0}
				proofCount={proofCount}
				submittedBy={rekap?.submitted_by_user?.full_name ?? null}
				reviewedBy={rekap?.reviewer?.full_name ?? null}
			/>

			{gabungGroup && gabungAcara.length > 1 && (
				<RekapGabungCard
					group={gabungGroup}
					acara={gabungAcara}
					isSettled={isSettled}
				/>
			)}

			{daftarTransfer.length > 0 && (
				<DaftarTransferCard rows={daftarTransfer} />
			)}

			{/* === No rekap yet: owner can input manually === */}
			{!rekap && (
				<>
					<div className="flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50/60 p-4 text-[12.5px] leading-relaxed text-foreground/80 dark:border-amber-900/60 dark:bg-amber-950/20">
						<Pencil
							className="mt-0.5 size-4 shrink-0 text-amber-600 dark:text-amber-400"
							aria-hidden
						/>
						<span>
							Crew belum submit rekap. Kamu bisa input data ini secara
							retroaktif di bawah.
						</span>
					</div>
					<RekapForm
						eventId={event.id}
						projectId={projectId}
						defaults={defaults}
						mode="create"
						context={context}
					/>
				</>
			)}

			{/* === Edit recap (owner override) — only if not locked === */}
			{rekap && !recapLocked && (
				<div id="koreksi" className="scroll-mt-24">
					<CollapsibleCard
						icon={<Pencil className="size-4" aria-hidden strokeWidth={2} />}
						title="Koreksi rekap"
						subtitle="Ubah angka, pembayar, atau bukti/nota yang diisi crew kalau ada yang salah."
						defaultOpen={bukaKoreksi}
						key={bukaKoreksi ? "buka" : "tutup"}
					>
						<RekapForm
							eventId={event.id}
							projectId={projectId}
							defaults={defaults}
							mode="update"
							context={context}
						/>
					</CollapsibleCard>
				</div>
			)}

			{/* === Tabs view (display) === */}
			{rekap && (
				<Tabs defaultValue="ringkasan" className="gap-4">
					<TabsList variant="segmented">
						<TabsTrigger value="ringkasan">
							<FileText className="size-3.5" aria-hidden strokeWidth={2} />
							Ringkasan
						</TabsTrigger>
						<TabsTrigger value="stok">
							<Boxes className="size-3.5" aria-hidden strokeWidth={2} />
							Stok
						</TabsTrigger>
						<TabsTrigger value="bukti">
							<Camera className="size-3.5" aria-hidden strokeWidth={2} />
							Bukti ({proofCount})
						</TabsTrigger>
						<TabsTrigger value="audit">
							<History className="size-3.5" aria-hidden strokeWidth={2} />
							Audit
						</TabsTrigger>
					</TabsList>
					<TabsContent value="ringkasan">
						<RekapSummaryTab
							rekap={rekap}
							lines={rekapLines}
							frameSize={context.pkg.frame_size ?? ""}
							perUkuran={[
								...cetakPerUkuran(
									Number(rekap.cetak_total ?? 0),
									rekap.spot_cetak,
									context.spots.frames,
								),
							]}
						/>
						{rekap.crew_notes && (
							<RekapCard className="mt-4 space-y-1.5">
								<p className="text-[13px] font-semibold text-foreground">
									Catatan crew
								</p>
								<p className="text-foreground whitespace-pre-wrap text-[13px] leading-relaxed">
									{rekap.crew_notes}
								</p>
							</RekapCard>
						)}
					</TabsContent>
					<TabsContent value="stok">
						<RekapApprovalPreview rekapId={rekap.id} />
					</TabsContent>
					<TabsContent value="bukti">
						<RekapProofGallery urls={rekap.proof_photo_urls ?? []} />
					</TabsContent>
					<TabsContent value="audit">
						<RekapAuditTab
							submittedAt={rekap.created_at}
							submittedBy={rekap.submitted_by_user?.full_name ?? null}
							reviewedAt={rekap.reviewed_at}
							reviewedBy={rekap.reviewer?.full_name ?? null}
							isApproved={rekap.is_approved}
							reviewNotes={rekap.review_notes}
							stockCommittedAt={rekap.stock_committed_at}
							stockMovementBatchId={rekap.stock_movement_batch_id}
						/>
					</TabsContent>
				</Tabs>
			)}

			{rekap && !isSettled && (
				<KesiapanSettleCard
					cek={kesiapan}
					biaya={biayaKesiapan}
					extendAksi={
						<TagihkanExtendButton
							projectId={projectId}
							jam={extendJam - extendDitagihJam}
							harga={`${formatRupiah(Number(extendAddon?.price ?? 0))}/jam`}
						/>
					}
				/>
			)}

			{/* === Approve/Reject section (sebelum settle). Sesudah approve kartu ini
			    tetap tampil supaya ada tombol "Buka lagi" (kembalikan ke crew untuk
			    direvisi — stok yang terpotong dikembalikan otomatis). === */}
			{rekap && !isSettled && (
				<RekapCard className="space-y-4">
					<SectionHeader
						icon={CheckSquare}
						title="Review rekap"
						description="Setujui kalau isinya sudah benar — stok berkurang sesuai rekap. Kembalikan ke crew kalau ada yang perlu dibetulkan."
					/>
					<RekapReviewButtons
						rekapId={rekap.id}
						projectId={projectId}
						currentApproved={rekap.is_approved}
						stockCommittedAt={rekap.stock_committed_at ?? null}
						cetakTotal={rekap.cetak_total}
						hppTotal={hppTotal}
					/>
				</RekapCard>
			)}

			{transportPlan && (
				<RekapCard id="transport" className="scroll-mt-24">
					<SectionHeader
						icon={Car}
						title="Transport & sewa mobil"
						description="Mobil apa, harganya, dan dibayar pakai apa — termasuk potong saldo titipan pemilik mobil."
					/>
					<EventTransportPlan {...transportPlan} />
				</RekapCard>
			)}

			{context.crew.length > 0 && (
				<UangJalanPanel
					eventId={event.id as string}
					projectId={projectId}
					crew={context.crew.map((c) => ({ user_id: c.user_id, name: c.name }))}
					ledger={ujLedger}
					report={uj.report}
					cashAccounts={cashAccountsNoCard}
					owners={ujOwnerOptions}
					meId={me.profile.id}
					eventName={(event.client_name as string | null) ?? undefined}
					talangan={talanganOwner}
					terpakaiRekap={ujTerpakaiRekap}
					antre={uj.antre}
				/>
			)}

			{/* === Pre-settle workflow: crew fees + addon split + profit preview + settle button === */}
			{rekap && recapApproved && !isSettled && (
				<>
					<CrewFeeForm
						eventId={event.id as string}
						projectId={projectId}
						rows={crewFeeRows}
						terkunci={feeLunasSekalian}
						fieldExpenseBreakdown={fieldExpenseBreakdown}
						uangJalanDiberi={uangJalanDiberi}
						uangJalanSisa={uangJalanSisa}
						hasEmoneyCard={context.cards.length > 0}
						payerOptions={{
							crew: context.crew.map((c) => ({ id: c.user_id, name: c.name })),
							cards: context.cards.map((c) => ({ id: c.id, name: c.name })),
							ujHolders: Object.keys(uangJalanDiberi),
							owners: ujOwnerOptions,
						}}
						submittedByUserId={rekap.submitted_by ?? null}
						readOnly={recapLocked}
						cashAccounts={cashAccountsNoCard}
						feeSekalian={feeSekalian}
						// Sebelum settle: potongan = SISA uang jalan (biaya lapangan
						// belum jadi reimbursement) — lihat potongPraSettle.
						uangJalanPotong={Object.fromEntries(
							crewFeeRows.map((r) => [
								r.assignment_id,
								potongPraSettle(
									(r.user_id && uangJalanSisa[r.user_id]) || 0,
									r.fee_amount + r.bonus_amount + r.reimbursement_amount,
									(rekap.uj_sisa as string | null) ?? null,
								),
							]),
						)}
						queuedPayment={
							queuedEntries.find((q) => q.kind === "crew_fee")
								? {
										id: queuedEntries.find((q) => q.kind === "crew_fee")
											?.id as string,
										amount:
											queuedEntries.find((q) => q.kind === "crew_fee")
												?.amount ?? 0,
										accountCode:
											queuedEntries.find((q) => q.kind === "crew_fee")
												?.accountCode ?? "",
										adminFee:
											queuedEntries.find((q) => q.kind === "crew_fee")
												?.adminFee ?? 0,
										postError:
											queuedEntries.find((q) => q.kind === "crew_fee")
												?.postError ?? null,
									}
								: null
						}
					/>

					<AddonSplitForm
						recapId={rekap.id}
						eventId={event.id as string}
						projectId={projectId}
						photomagnetTotal={rekap.photomagnet_used}
						keychainTotal={rekap.keychain_used}
						photomagnetPaid={rekap.photomagnet_paid}
						photomagnetBonus={rekap.photomagnet_bonus}
						keychainPaid={rekap.keychain_paid}
						keychainBonus={rekap.keychain_bonus}
						readOnly={recapLocked}
					/>

					{partnerCommission && (
						<PartnerCommissionCard
							eventId={event.id as string}
							projectId={projectId}
							state={partnerCommission}
							cashAccounts={cashAccountsNoCard}
							queuedPayment={
								queuedEntries.find((q) => q.kind === "commission_partner") ??
								null
							}
							isSettled={isSettled}
						/>
					)}

					<SalesCommissionCard
						eventId={event.id as string}
						projectId={projectId}
						state={salesCommissionState}
						candidates={salesCandidates}
						cashAccounts={cashAccountsNoCard}
						queuedPayment={
							queuedEntries.find((q) => q.kind === "commission_sales") ?? null
						}
						isSettled={isSettled}
					/>

					<EventExtraTransactions
						eventId={event.id as string}
						projectId={projectId}
						rows={extraTxnRows}
						queued={queuedEntries}
						cashAccounts={cashAccounts}
						ownerPaidPending={ownerPaidPending}
						uangJalan={uangJalanSumber}
						owners={ujOwnerOptions}
						eventName={(event.client_name as string | null) ?? undefined}
						sameDay={transportPlan?.sameDay}
					/>

					<div className="flex flex-wrap justify-end gap-2">
						<OwnerPoolToggle
							eventId={event.id as string}
							projectId={projectId}
							value={event.owner_pool_enabled !== false}
						/>
						<ComplimentToggle
							eventId={event.id as string}
							projectId={projectId}
							value={Boolean(event.is_compliment)}
						/>
					</div>
					{profitPreview && (
						<ProfitPreviewCard
							preview={profitPreview}
							ownerPaidPending={ownerPaidPendingTotal}
							compliment={Boolean(event.is_compliment)}
						/>
					)}

					<RekapCard className="space-y-4">
						<SectionHeader
							icon={Lock}
							title="Settle event"
							description="Kunci angka acara ini dan bukukan semuanya ke keuangan. Kalau ada yang salah, bisa dibuka lagi lewat Reopen Settlement."
						/>
						{profitPreview ? (
							<SettleButton
								compliment={Boolean(event.is_compliment)}
								eventId={event.id as string}
								projectId={projectId}
								recapId={rekap.id}
								revenueNet={profitPreview.revenue_net}
								hppTotal={profitPreview.hpp.total}
								opexTotal={profitPreview.opex.total}
								netProfit={profitPreview.net_profit}
								sinkingEstimate={profitPreview.sinking_estimate}
								ownerPoolEstimate={profitPreview.owner_pool_estimate}
								// Hanya yang belum dibayar (mis. sudah lewat Transfer sekalian,
								// atau settle ulang) — server juga melewati yang is_paid.
								crewTotal={crewFeeRows.reduce(
									(s, r) =>
										r.is_paid
											? s
											: s +
												r.fee_amount +
												r.bonus_amount +
												r.reimbursement_amount,
									0,
								)}
								// Pengali biaya admin bank: tiap crew = satu transfer sendiri.
								crewPayCount={
									crewFeeRows.filter(
										(r) =>
											!r.is_paid &&
											r.fee_amount + r.bonus_amount + r.reimbursement_amount >
												0,
									).length
								}
								cashAccounts={cashAccountsNoCard}
								commission={
									partnerCommission && !partnerCommission.isPaid
										? {
												payeeName: partnerCommission.payeeName,
												amount: partnerCommission.amount,
												planned: queuedEntries.some(
													(q) => q.kind === "commission_partner",
												),
											}
										: null
								}
								salesCommission={
									salesCommissionState.amount > 0
										? {
												payeeName: salesCommissionState.payeeName,
												amount: salesCommissionState.amount,
												isPaid: salesCommissionState.isPaid,
											}
										: null
								}
								crewFeePlanned={
									queuedEntries.some((q) => q.kind === "crew_fee") ?? false
								}
								queued={{
									expenseOut: queuedEntries
										.filter(
											(q) => q.kind === "expense" && q.direction === "keluar",
										)
										.reduce((s, q) => s + q.amount, 0),
									expenseIn: queuedEntries
										.filter(
											(q) => q.kind === "expense" && q.direction === "masuk",
										)
										.reduce((s, q) => s + q.amount, 0),
									count: queuedEntries.length,
									salesCommissionPayment:
										queuedEntries.find((q) => q.kind === "commission_sales")
											?.amount ?? null,
								}}
								netProfitAfterExtra={
									profitPreview.net_profit_after_extra - ownerPaidPendingTotal
								}
								ownerPaidPending={ownerPaidPendingTotal}
								disabled={Boolean(settleDisabledReason)}
								disabledReason={settleDisabledReason}
							/>
						) : (
							<p className="text-[12px] text-muted-foreground">
								Profit preview tidak tersedia (cek error log).
							</p>
						)}
					</RekapCard>
				</>
			)}

			{/* === Post-settle: show profit preview + fee + addon split read-only === */}
			{rekap && isSettled && (
				<>
					<CrewFeeForm
						eventId={event.id as string}
						projectId={projectId}
						rows={crewFeeRows}
						// Sesudah settle, rincian talangan tetap ditampilkan (baca-saja):
						// owner masih perlu tahu siapa menalangi apa untuk audit &
						// memastikan biaya "dibayar owner" sudah dicatat.
						fieldExpenseBreakdown={fieldExpenseBreakdown}
						uangJalanDiberi={uangJalanDiberi}
						uangJalanSisa={uangJalanSisa}
						hasEmoneyCard={context.cards.length > 0}
						readOnly
						cashAccounts={cashAccountsNoCard}
						allowPayment={crewPayable}
						uangJalanPotong={uangJalanPotong}
						feeSekalian={feeSekalian}
					/>

					<AddonSplitForm
						recapId={rekap.id}
						eventId={event.id as string}
						projectId={projectId}
						photomagnetTotal={rekap.photomagnet_used}
						keychainTotal={rekap.keychain_used}
						photomagnetPaid={rekap.photomagnet_paid}
						photomagnetBonus={rekap.photomagnet_bonus}
						keychainPaid={rekap.keychain_paid}
						keychainBonus={rekap.keychain_bonus}
						readOnly
					/>

					{partnerCommission && (
						<PartnerCommissionCard
							eventId={event.id as string}
							projectId={projectId}
							state={partnerCommission}
							cashAccounts={cashAccountsNoCard}
							queuedPayment={
								queuedEntries.find((q) => q.kind === "commission_partner") ??
								null
							}
							isSettled={isSettled}
						/>
					)}

					<SalesCommissionCard
						eventId={event.id as string}
						projectId={projectId}
						state={salesCommissionState}
						candidates={salesCandidates}
						cashAccounts={cashAccountsNoCard}
						queuedPayment={
							queuedEntries.find((q) => q.kind === "commission_sales") ?? null
						}
						isSettled={isSettled}
					/>

					<EventExtraTransactions
						eventId={event.id as string}
						projectId={projectId}
						rows={extraTxnRows}
						queued={queuedEntries}
						cashAccounts={cashAccounts}
						ownerPaidPending={ownerPaidPending}
						uangJalan={uangJalanSumber}
						owners={ujOwnerOptions}
						eventName={(event.client_name as string | null) ?? undefined}
						sameDay={transportPlan?.sameDay}
					/>

					<div className="flex flex-wrap justify-end gap-2">
						<OwnerPoolToggle
							eventId={event.id as string}
							projectId={projectId}
							value={event.owner_pool_enabled !== false}
						/>
						<ComplimentToggle
							eventId={event.id as string}
							projectId={projectId}
							value={Boolean(event.is_compliment)}
						/>
					</div>
					{profitPreview && (
						<ProfitPreviewCard
							preview={profitPreview}
							ownerPaidPending={ownerPaidPendingTotal}
							compliment={Boolean(event.is_compliment)}
						/>
					)}
				</>
			)}
		</Container>
	);
}
