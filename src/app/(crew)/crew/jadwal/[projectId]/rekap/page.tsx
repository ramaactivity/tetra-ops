import {
	CheckCircle2,
	ChevronRight,
	ExternalLink,
	Image,
	Info,
	Layers,
} from "lucide-react";
import { notFound, redirect } from "next/navigation";
import { RekapForm } from "@/components/rekap/rekap-form";
import { RekapHeroCard } from "@/components/rekap/rekap-hero-card";
import Link from "@/components/ui/intent-link";
import { AppHeader, AppScreen } from "@/components/ui/mobile";
import { getRekapContext } from "@/lib/actions/rekap";
import { getCurrentUser } from "@/lib/auth/get-user";
import { todayWIB } from "@/lib/dates";
import { ownerIdOfPayer, paidFromAccountId } from "@/lib/finance/emoney";
import { formatRupiah } from "@/lib/format";
import { getCetakBenchmark } from "@/lib/rekap/benchmark";
import { labelPembayar, rekapExpenseItems } from "@/lib/rekap/expense-items";
import { pemegangUangJalan } from "@/lib/rekap/reimbursement";
import { createAdminClient } from "@/lib/supabase/admin";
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
	custom_materials: Record<string, number> | null;
	proof_photo_urls: string[];
	crew_notes: string | null;
	is_approved: boolean | null;
	reviewed_at: string | null;
	review_notes: string | null;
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
	gabung_group: string | null;
};

export default async function CrewRekapPage({
	params,
}: {
	params: Promise<{ projectId: string }>;
}) {
	const { projectId } = await params;
	const me = await getCurrentUser();
	if (!me) redirect("/login");

	const supabase = await createClient();

	const { data: event } = await supabase
		.from("events")
		.select(
			`id, project_id, client_name, event_date, venue_name, status,
			crew_assignments:crew_assignments!inner(
				role_in_event,
				user:users!crew_assignments_user_id_fkey(id)
			)`,
		)
		.eq("project_id", projectId)
		.maybeSingle();

	if (!event) notFound();

	// Security: must be the assigned crew for this event
	const crewAssignments = (event.crew_assignments ?? []) as Array<{
		role_in_event: string;
		user: { id: string } | Array<{ id: string }> | null;
	}>;
	const isAssigned = crewAssignments.some((a) => {
		const u = Array.isArray(a.user) ? a.user[0] : a.user;
		return u?.id === me.profile.id;
	});
	if (!isAssigned) notFound();

	// Existing rekap (if any)
	const { data: rekapData } = await supabase
		.from("crew_rekap")
		.select(
			`id, cetak_total, spot_cetak, media_set_used, sleeve_used,
			flashdisk_used, pouch_used, photomagnet_used, keychain_used,
			custom_materials,
			proof_photo_urls, crew_notes, is_approved, reviewed_at, review_notes,
			transport_method, transport_cost,
			transport_proof_berangkat_url, transport_proof_pulang_url,
			bensin_cost, toll_cost, parking_cost, konsumsi_cost, extend_jam, lainnya_items,
			expense_paid_by, expense_nota_urls, uj_terima, uj_metode, uj_holder, uj_sisa, uj_bukti_url, uj_kembali_metode, uj_kembali_bukti_url, uj_rincian, uj_kembali_owner, uj_kembali_jumlah, uj_kembali_tanggal, gabung_group`,
		)
		.eq("event_id", event.id)
		.maybeSingle();

	const rekap = rekapData as RekapRow | null;
	const mode: "create" | "update" = rekap ? "update" : "create";

	// Pengeluaran + "dibayar pakai uang siapa" untuk ringkasan rekap yang sudah
	// di-approve — bahasa yang sama dengan pemilih di form.
	const pengeluaran = rekap ? rekapExpenseItems(rekap) : [];
	const ujHolder = rekap ? pemegangUangJalan(rekap, []) : null;
	const payerIds = [
		...new Set(
			pengeluaran
				.flatMap((it) => [
					ownerIdOfPayer(it.rawPayer),
					/^[0-9a-f-]{36}$/i.test(it.rawPayer) ? it.rawPayer : null,
				])
				.concat(ujHolder),
		),
	].filter((x): x is string => Boolean(x));
	const cardIds = pengeluaran
		.map((it) => paidFromAccountId(it.rawPayer))
		.filter((x): x is string => Boolean(x));
	const admin = createAdminClient();
	const [{ data: payerUsers }, { data: payerCards }, { data: payerCars }] =
		await Promise.all([
			payerIds.length
				? admin
						.from("users")
						.select("id, full_name, nickname")
						.in("id", payerIds)
				: Promise.resolve({ data: [] }),
			cardIds.length
				? admin
						.from("bank_accounts")
						.select("id, account_name, account_kind")
						.in("id", cardIds)
				: Promise.resolve({ data: [] }),
			// Sewa yang dipotong dari saldo titipan pemilik mobil (acct:<id mobil>).
			cardIds.length
				? admin.from("transport_vehicles").select("id, name").in("id", cardIds)
				: Promise.resolve({ data: [] }),
		]);
	const namaOf = new Map(
		(payerUsers ?? []).map((u) => [
			u.id as string,
			((u.nickname as string | null) || (u.full_name as string)) ?? "",
		]),
	);
	const kartuOf = new Map([
		...(payerCards ?? []).map(
			(c) =>
				[
					c.id as string,
					`${c.account_kind === "emoney" ? "Kartu" : "Rekening"} ${c.account_name}`,
				] as const,
		),
		...(payerCars ?? []).map(
			(v) => [v.id as string, `Saldo titipan ${v.name}`] as const,
		),
	]);

	// Load context (paket spec + bonuses + mappings + custom inventory pool)
	const context = await getRekapContext(event.id as string);
	// Cetak benchmark for the soft "is this number sane?" warning (best-effort).
	const cetakBenchmark = await getCetakBenchmark(event.id as string);
	if ("error" in context) {
		return (
			<div className="mx-auto w-full max-w-md px-4 py-6">
				<div className="rounded-2xl border border-destructive bg-destructive/10 p-3">
					<p className="text-sm font-medium text-destructive">
						Gagal load konteks rekap: {context.error}
					</p>
				</div>
			</div>
		);
	}

	const todayISO = todayWIB();
	const isPastEvent = event.event_date <= todayISO;

	// Rekap gabungan (DR-103): acara lain hari itu yang ia pegang & rekapnya
	// belum disetujui → tawarkan rekap sekaligus.
	const { data: rekapLain } = context.sameDay.length
		? await admin
				.from("crew_rekap")
				.select("event_id, is_approved, locked")
				.in(
					"event_id",
					context.sameDay.map((e) => e.id),
				)
		: { data: [] };
	const terkunci = new Set(
		(rekapLain ?? [])
			.filter((r) => r.is_approved === true || r.locked)
			.map((r) => r.event_id as string),
	);
	const acaraLain = context.sameDay.filter((e) => !terkunci.has(e.id));
	const tawarGabung = rekap?.is_approved !== true && acaraLain.length > 0;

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
				proof_photo_urls: rekap.proof_photo_urls.join("\n"),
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

	return (
		<AppScreen>
			<AppHeader
				title="Rekap"
				backHref={`/crew/jadwal/${projectId}`}
				largeTitle={false}
			/>

			<div className="mt-3 space-y-4">
				<RekapHeroCard
					clientName={event.client_name}
					projectId={event.project_id}
					eventDate={event.event_date}
					venueName={event.venue_name}
					pkg={context.pkg}
					unitCount={context.spots.unitCount}
					isApproved={rekap?.is_approved}
					submitted={Boolean(rekap)}
				/>

				{!isPastEvent && !rekap && (
					<div className="flex items-start gap-2 rounded-2xl border border-amber-200 bg-amber-50/50 p-3 dark:border-amber-900 dark:bg-amber-950/20">
						<Info className="mt-0.5 h-4 w-4 shrink-0 text-amber-700 dark:text-amber-400" />
						<p className="text-foreground/80 text-xs leading-relaxed">
							Event belum lewat. Lo bisa submit rekap setelah event selesai.
							Form ini boleh kepake duluan kalau memang event-nya udah beres.
						</p>
					</div>
				)}

				{tawarGabung && (
					<Link
						href={`/crew/rekap-hari/${event.event_date}`}
						className="press tap flex items-center gap-3 rounded-2xl border border-primary/30 bg-primary/5 p-3.5"
					>
						<span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-primary/10">
							<Layers className="size-4.5 text-primary" aria-hidden />
						</span>
						<div className="min-w-0 flex-1">
							<p className="type-body-strong">
								{rekap?.gabung_group
									? "Rekap ini digabung — buka rekap hari ini"
									: "Rekap sekaligus dengan acara lain hari ini"}
							</p>
							<p className="type-secondary line-clamp-2">
								{rekap?.gabung_group
									? "Ubah di sana supaya pembagian biayanya tetap benar"
									: `Juga ${acaraLain.map((e) => e.name).join(", ")} — biaya jalan cukup diisi sekali`}
							</p>
						</div>
						<ChevronRight
							className="size-4 shrink-0 text-primary"
							aria-hidden
						/>
					</Link>
				)}

				{rekap?.is_approved === false && rekap.review_notes && (
					<div className="space-y-1 rounded-2xl border border-rose-200 bg-rose-50/50 p-3 dark:border-rose-900 dark:bg-rose-950/20">
						<p className="text-rose-900 dark:text-rose-200 text-[11px] font-semibold uppercase tracking-wider">
							Dikembalikan owner — tolong dibetulkan
						</p>
						<p className="text-foreground/80 text-xs leading-relaxed">
							{rekap.review_notes}
						</p>
					</div>
				)}

				{rekap?.is_approved === true ? (
					<div className="space-y-3 rounded-2xl border border-border-default bg-surface-2 p-4">
						<div className="flex items-center gap-2">
							<CheckCircle2 className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
							<p className="text-foreground text-sm font-medium">
								Rekap sudah disetujui owner
							</p>
						</div>
						<dl className="grid grid-cols-2 gap-3 text-xs">
							<DetailRow label="Cetak total" value={rekap.cetak_total} />
							<DetailRow label="Media set" value={rekap.media_set_used} />
							<DetailRow label="Sleeve" value={rekap.sleeve_used} />
							<DetailRow label="Flashdisk" value={rekap.flashdisk_used} />
							<DetailRow label="Pouch" value={rekap.pouch_used} />
							<DetailRow label="Photomagnet" value={rekap.photomagnet_used} />
							<DetailRow label="Keychain" value={rekap.keychain_used} />
						</dl>
						{pengeluaran.length > 0 && (
							<div className="space-y-1.5">
								<p className="text-muted-foreground text-[11px] uppercase tracking-wider">
									Pengeluaran
								</p>
								<ul className="space-y-1.5">
									{pengeluaran.map((it) => (
										<li key={it.key} className="text-xs">
											<div className="flex justify-between gap-3">
												<span className="text-foreground">{it.label}</span>
												<span className="tabular text-foreground font-medium">
													{formatRupiah(it.amount)}
												</span>
											</div>
											<p className="text-muted-foreground text-[11px]">
												{labelPembayar(
													it.rawPayer,
													(id) => namaOf.get(id),
													(id) => kartuOf.get(id),
													ujHolder,
												)}
											</p>
										</li>
									))}
								</ul>
							</div>
						)}
						{rekap.proof_photo_urls.length > 0 && (
							<div className="space-y-1.5">
								<p className="text-muted-foreground text-[11px] uppercase tracking-wider">
									<Image className="mr-1 inline h-3 w-3" />
									Foto bukti ({rekap.proof_photo_urls.length})
								</p>
								<ul className="space-y-1">
									{rekap.proof_photo_urls.map((url, i) => (
										<li key={`${url}-${i}`}>
											<a
												href={url}
												target="_blank"
												rel="noopener noreferrer"
												className="text-primary inline-flex items-center gap-1 truncate text-xs hover:underline"
											>
												{url}
												<ExternalLink className="h-3 w-3 shrink-0" />
											</a>
										</li>
									))}
								</ul>
							</div>
						)}
						{rekap.crew_notes && (
							<div className="space-y-0.5">
								<p className="text-muted-foreground text-[11px] uppercase tracking-wider">
									Catatan
								</p>
								<p className="text-foreground/80 whitespace-pre-line text-xs leading-relaxed">
									{rekap.crew_notes}
								</p>
							</div>
						)}
						<p className="text-muted-foreground text-[10px] italic">
							Sudah disetujui — tidak bisa diubah lagi.
						</p>
					</div>
				) : (
					<RekapForm
						eventId={event.id}
						projectId={event.project_id}
						defaults={defaults}
						mode={mode}
						context={context}
						audience="crew"
						cetakBenchmark={cetakBenchmark}
					/>
				)}
			</div>
		</AppScreen>
	);
}

function DetailRow({ label, value }: { label: string; value: number }) {
	return (
		<div className="space-y-0.5">
			<dt className="text-muted-foreground text-[10px] uppercase tracking-wider">
				{label}
			</dt>
			<dd className="text-foreground tabular text-sm font-semibold">
				{value.toLocaleString("id-ID")}
			</dd>
		</div>
	);
}
