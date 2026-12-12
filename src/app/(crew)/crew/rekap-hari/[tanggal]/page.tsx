import { notFound, redirect } from "next/navigation";
import type { RekapFormDefaults } from "@/components/rekap/rekap-form";
import { RekapGabung } from "@/components/rekap/rekap-gabung";
import { AppHeader, AppScreen } from "@/components/ui/mobile";
import { getRekapContext } from "@/lib/actions/rekap";
import { getCurrentUser } from "@/lib/auth/get-user";
import { getCetakBenchmark } from "@/lib/rekap/benchmark";
import { REKAP_FORM_SELECT, rekapKeDefaults } from "@/lib/rekap/form-defaults";
import { FIELD_UANG, type FieldUang, isianUangAwal } from "@/lib/rekap/gabung";
import { createClient } from "@/lib/supabase/server";

/**
 * Rekap gabungan (DR-103): semua acara crew ini di satu tanggal yang belum
 * disetujui owner, diisi dalam satu halaman — produksi per acara, biaya
 * perjalanan & uang jalan sekali.
 */
export default async function RekapHariPage({
	params,
}: {
	params: Promise<{ tanggal: string }>;
}) {
	const { tanggal } = await params;
	if (!/^\d{4}-\d{2}-\d{2}$/.test(tanggal)) notFound();
	const me = await getCurrentUser();
	if (!me) redirect("/login");

	const supabase = await createClient();
	const { data: tugas } = await supabase
		.from("crew_assignments")
		.select(
			`event:events!inner(id, project_id, client_name, start_time, venue_name,
			status, deleted_at, is_migrated_legacy)`,
		)
		.eq("user_id", me.profile.id)
		.eq("event.event_date", tanggal);
	type Ev = {
		id: string;
		project_id: string;
		client_name: string;
		start_time: string | null;
		venue_name: string | null;
		status: string;
		deleted_at: string | null;
		is_migrated_legacy: boolean | null;
	};
	const evs = (tugas ?? [])
		.map((t) => (Array.isArray(t.event) ? t.event[0] : t.event) as Ev | null)
		.filter(
			(e): e is Ev =>
				!!e &&
				!e.deleted_at &&
				e.status !== "cancelled" &&
				!e.is_migrated_legacy,
		)
		.sort((a, b) => (a.start_time ?? "").localeCompare(b.start_time ?? ""));

	const { data: rekaps } = evs.length
		? await supabase
				.from("crew_rekap")
				.select(
					`event_id, locked, gabung_group, gabung_input, ${REKAP_FORM_SELECT}`,
				)
				.in(
					"event_id",
					evs.map((e) => e.id),
				)
		: { data: [] };
	const rekapOf = new Map(
		((rekaps ?? []) as unknown as Array<Record<string, unknown>>).map((r) => [
			r.event_id as string,
			r,
		]),
	);
	// Yang sudah disetujui / dikunci tidak bisa diubah crew → tidak ikut.
	const acara = evs.filter((e) => {
		const r = rekapOf.get(e.id);
		return !r || (r.is_approved !== true && !r.locked);
	});
	if (acara.length < 2)
		redirect(
			acara[0] ? `/crew/jadwal/${acara[0].project_id}/rekap` : "/crew/jadwal",
		);

	const [contexts, benchmarks] = await Promise.all([
		Promise.all(acara.map((e) => getRekapContext(e.id))),
		Promise.all(acara.map((e) => getCetakBenchmark(e.id))),
	]);
	const gagal = contexts.find((c) => "error" in c);
	if (gagal && "error" in gagal)
		return (
			<AppScreen>
				<AppHeader
					title="Rekap hari ini"
					backHref="/crew/jadwal"
					largeTitle={false}
				/>
				<p className="mt-4 rounded-2xl border border-destructive bg-destructive/10 p-3 text-sm text-destructive">
					Gagal memuat rekap: {gagal.error}
				</p>
			</AppScreen>
		);
	const ctx = contexts.filter((c) => !("error" in c)) as Array<
		Exclude<(typeof contexts)[number], { error: string }>
	>;

	// Bagian uang: isian harian asli kalau semua acara sudah satu grup gabungan,
	// selain itu jumlah dari rekap per acara yang sudah ada.
	const rows = acara.map((e) => rekapOf.get(e.id) ?? null);
	const grup = rows[0]?.gabung_group;
	const satuGrup = !!grup && rows.every((r) => r?.gabung_group === grup);
	const input = satuGrup
		? (rows[0]?.gabung_input as Record<string, string> | null)
		: null;
	const uangAwal = isianUangAwal(
		rows.map((r) => {
			if (!r) return null;
			const d = rekapKeDefaults(r) as unknown as Record<string, string>;
			return Object.fromEntries(
				FIELD_UANG.map((k) => [k, d[k] ?? ""]),
			) as Partial<Record<FieldUang, string>>;
		}),
		input,
	);
	let alokasiAwal: Record<string, string> = {};
	try {
		alokasiAwal = JSON.parse(input?.gabung_alokasi || "{}");
	} catch {}
	const uangDefaults: RekapFormDefaults = {
		cetak_total: "0",
		media_set_used: "0",
		sleeve_used: "0",
		flashdisk_used: "0",
		pouch_used: "0",
		photomagnet_used: "0",
		keychain_used: "0",
		custom_materials: "{}",
		proof_photo_urls: "",
		crew_notes: "",
		transport_cost: "0",
		transport_proof_berangkat_url: "",
		transport_proof_pulang_url: "",
		bensin_cost: "0",
		toll_cost: "0",
		parking_cost: "0",
		konsumsi_cost: "0",
		lainnya_items: "[]",
		...uangAwal,
		transport_method:
			uangAwal.transport_method === "online" ||
			uangAwal.transport_method === "rental"
				? uangAwal.transport_method
				: "none",
	};

	// Konteks bagian uang: acara pertama + uang jalan & crew dari semua acara.
	const given = new Map<string, { amount: number; method: string | null }>();
	for (const c of ctx)
		for (const g of c.uangJalan.given) {
			const cur = given.get(g.user_id) ?? { amount: 0, method: null };
			given.set(g.user_id, {
				amount: cur.amount + g.amount,
				method: g.method ?? cur.method,
			});
		}
	const crew = new Map(ctx.flatMap((c) => c.crew.map((x) => [x.user_id, x])));
	const uangContext = {
		...ctx[0],
		crew: [...crew.values()],
		transport: ctx.find((c) => c.transport)?.transport ?? null,
		uangJalan: {
			...ctx[0].uangJalan,
			given: [...given].map(([user_id, v]) => ({ user_id, ...v })),
		},
	};

	return (
		<AppScreen>
			<AppHeader
				title="Rekap hari ini"
				backHref="/crew/jadwal"
				largeTitle={false}
			/>
			<RekapGabung
				tanggal={tanggal}
				acara={acara.map((e, i) => {
					const r = rekapOf.get(e.id);
					return {
						id: e.id,
						projectId: e.project_id,
						name: e.client_name,
						time: e.start_time ? e.start_time.slice(0, 5) : null,
						venue: e.venue_name,
						mode: r ? "update" : "create",
						defaults: r ? rekapKeDefaults(r) : undefined,
						context: ctx[i],
						benchmark: benchmarks[i],
						dikembalikan:
							r?.is_approved === false
								? ((r.review_notes as string | null) ?? "")
								: null,
					};
				})}
				uang={{
					defaults: uangDefaults,
					mode: rows.every(Boolean) ? "update" : "create",
					context: uangContext,
					alokasiAwal,
				}}
			/>
		</AppScreen>
	);
}
