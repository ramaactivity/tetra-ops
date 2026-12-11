import { CalendarDays, Package, User } from "lucide-react";
import {
	PortalRequestActions,
	PortalReviewActions,
} from "@/components/portal/admin-review-actions";
import Link from "@/components/ui/intent-link";
import { formatDateID, formatRupiah } from "@/lib/format";
import {
	BOOKING_ANTREAN_COLS,
	type BookingAntrean,
	bookingWebTerbuka,
	keAntrean,
} from "@/lib/portal/antrean";
import { PRODUCT_LABELS } from "@/lib/portal/core";
import { phoneTail } from "@/lib/portal/vendor-signup-core";
import { createClient } from "@/lib/supabase/server";

const KARTU =
	"space-y-3 rounded-[16px] border border-border-subtle bg-card p-4 shadow-[var(--shadow-level-1)]";

/**
 * Antrean dari halaman booking web (audit portal P1 #10): bukti DP/pelunasan yang menunggu dicek, permintaan
 * klien, dan draf belum DP. Dipakai Booking Masuk (antrean tunggal owner) dan Booking Portal — satu sumber.
 * Klien yang juga punya kartu bot terbuka diberi tanda supaya tidak diproses dua kali.
 */
export async function WebQueue({
	semua = true,
}: {
	/** Tautan ke halaman Booking Portal (dimatikan di halaman itu sendiri). */
	semua?: boolean;
}) {
	const supabase = await createClient();
	const [subsRes, reqRes, inboxRes, terbuka] = await Promise.all([
		supabase
			.from("payment_submissions")
			.select(
				"id, amount, kind, created_at, booking_id, bank:bank_accounts(bank_name)",
			)
			.eq("status", "menunggu")
			.order("created_at"),
		supabase
			.from("booking_requests")
			.select(
				"id, kind, new_date, new_start, reason, refund_estimate, created_at, booking_id",
			)
			.eq("status", "baru")
			.order("created_at"),
		supabase
			.from("booking_inbox")
			.select("id, client_wa, client_booking_id")
			.in("status", ["baru", "diproses"])
			.is("event_id", null),
		bookingWebTerbuka(supabase).then(
			(rows) => ({ rows, error: null }),
			(e: Error) => ({ rows: [], error: e }),
		),
	]);
	// Booking yang dirujuk bukti bayar / permintaan (bisa sudah resmi). Demo tidak masuk antrean.
	const ids = [
		...new Set([
			...(subsRes.data ?? []).map((s) => s.booking_id as string),
			...(reqRes.data ?? []).map((r) => r.booking_id as string),
		]),
	];
	const refRes = ids.length
		? await supabase
				.from("client_bookings")
				.select(BOOKING_ANTREAN_COLS)
				.in("id", ids)
				.eq("is_demo", false)
		: { data: [], error: null };
	const byId = new Map<string, BookingAntrean>(
		(refRes.data ?? []).map((b) => {
			const x = keAntrean(b as Record<string, unknown>);
			return [x.id, x];
		}),
	);
	const kartuBot = new Map<string, string>();
	// Kartu chat yang ditempel ke booking web (kode_web): booking id → kartu.
	const tempelan = new Map<string, string>();
	for (const it of inboxRes.data ?? []) {
		if (it.client_booking_id) {
			tempelan.set(it.client_booking_id as string, it.id as string);
			continue;
		}
		const t = phoneTail(it.client_wa as string | null);
		if (t.length === 9) kartuBot.set(t, it.id as string);
	}
	const subs = (subsRes.data ?? []).filter((s) => byId.has(s.booking_id));
	const requests = (reqRes.data ?? []).filter((r) => byId.has(r.booking_id));
	const draf = terbuka.rows.filter((b) => b.status === "draft");
	const error =
		subsRes.error ??
		reqRes.error ??
		refRes.error ??
		inboxRes.error ??
		terbuka.error;

	return (
		<section className="space-y-2">
			<div className="flex items-baseline justify-between gap-3 pt-2">
				<h2 className="text-[15px] font-semibold">Dari halaman booking web</h2>
				{semua ? (
					<Link
						href="/operations/portal"
						className="shrink-0 text-[13px] font-medium underline"
					>
						Semua booking web
					</Link>
				) : null}
			</div>
			{error ? (
				<p className="rounded-xl bg-rose-50 px-4 py-3 text-[13px] text-rose-800">
					Antrean web gagal dimuat: {error.message}
				</p>
			) : null}

			<h3 className="text-[13px] font-semibold text-muted-foreground">
				Bukti bayar perlu dicek ({subs.length})
			</h3>
			{subs.length === 0 ? (
				<p className="text-[13px] text-muted-foreground">
					Tidak ada bukti bayar web yang menunggu.
				</p>
			) : (
				<ul className="space-y-2">
					{subs.map((s) => {
						const b = byId.get(s.booking_id) as BookingAntrean;
						const bank = (s.bank as unknown as { bank_name: string } | null)
							?.bank_name;
						return (
							<li key={s.id} className={KARTU}>
								<BookingSummary b={b} kartuBot={kartuBot} tempelan={tempelan} />
								<p className="text-[13px]">
									{s.kind === "dp" ? "DP" : "Pembayaran"}{" "}
									<span data-nominal className="font-semibold tabular-nums">
										{formatRupiah(Number(s.amount))}
									</span>{" "}
									ke {bank ?? "?"} · dari total{" "}
									<span data-nominal className="tabular-nums">
										{formatRupiah(Number(b.quoted_total))}
									</span>{" "}
									· diajukan {formatDateID(s.created_at)}
								</p>
								<PortalReviewActions
									id={s.id}
									kind={s.kind}
									summary={`${b.detail.nama_acara ?? b.public_code} — ${s.kind === "dp" ? "DP" : "pembayaran"} ${formatRupiah(Number(s.amount))}`}
								/>
							</li>
						);
					})}
				</ul>
			)}

			{requests.length > 0 ? (
				<>
					<h3 className="pt-1 text-[13px] font-semibold text-muted-foreground">
						Permintaan klien ({requests.length})
					</h3>
					<p className="text-[12.5px] text-muted-foreground">
						Ubah tanggal atau batalkan event di halaman event seperti biasa
						(refund juga manual), lalu tandai selesai di sini. Jadwal baru
						disalin otomatis ke dashboard klien.
					</p>
					<ul className="space-y-2">
						{requests.map((r) => {
							const b = byId.get(r.booking_id) as BookingAntrean;
							return (
								<li key={r.id} className={KARTU}>
									<BookingSummary
										b={b}
										kartuBot={kartuBot}
										tempelan={tempelan}
									/>
									<p className="text-[13px]">
										{r.kind === "batal" ? (
											<>
												<b>Minta batal</b> · perkiraan refund (kebijakan
												website){" "}
												<span data-nominal className="tabular-nums">
													{formatRupiah(Number(r.refund_estimate ?? 0))}
												</span>
											</>
										) : (
											<>
												<b>Minta pindah tanggal</b> ke{" "}
												{formatDateID(r.new_date as string)}
												{r.new_start
													? ` jam ${String(r.new_start).slice(0, 5)}`
													: ""}
											</>
										)}
										{r.reason ? ` · "${r.reason}"` : ""} · diajukan{" "}
										{formatDateID(r.created_at)}
									</p>
									{b.event ? (
										<Link
											href={`/operations/${b.event.project_id}`}
											className="inline-block text-[13px] font-medium underline"
										>
											Buka event {b.event.project_id}
										</Link>
									) : null}
									<PortalRequestActions id={r.id} />
								</li>
							);
						})}
					</ul>
				</>
			) : null}

			{draf.length > 0 ? (
				<>
					<h3 className="pt-1 text-[13px] font-semibold text-muted-foreground">
						Draf, belum DP ({draf.length})
					</h3>
					<p className="text-[12.5px] text-muted-foreground">
						Tidak menahan slot. Kedaluwarsa otomatis kalau tidak DP.
					</p>
					<ul className="space-y-2">
						{draf.map((b) => (
							<li key={b.id} className={KARTU}>
								<BookingSummary
									b={{ ...b, event: null }}
									kartuBot={kartuBot}
									tempelan={tempelan}
								/>
								<p className="text-[12.5px] text-muted-foreground">
									Kedaluwarsa {formatDateID(b.expires_at)}
								</p>
							</li>
						))}
					</ul>
				</>
			) : null}
		</section>
	);
}

export function BookingSummary({
	b,
	kartuBot,
	tempelan,
}: {
	b: BookingAntrean;
	/** 9 digit nomor → id kartu Booking Masuk (bot) yang masih terbuka. */
	kartuBot?: Map<string, string>;
	/** booking id → kartu chat bot yang ditempel ke booking ini (kode_web). */
	tempelan?: Map<string, string>;
}) {
	const pemesan = b.pemesan;
	const chat = tempelan?.get(b.id);
	const bot =
		!chat && kartuBot
			? b.nomor.map((t) => kartuBot.get(t)).find(Boolean)
			: undefined;
	return (
		<div>
			<p className="truncate text-[15px] font-semibold">
				{b.detail.nama_acara || "Acara tanpa nama"}{" "}
				<span className="font-mono text-[12px] text-muted-foreground">
					{b.public_code}
				</span>
			</p>
			<div className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1 text-[13px] text-foreground/80">
				<span className="inline-flex items-center gap-1.5">
					<CalendarDays className="size-3.5 text-muted-foreground" />
					{formatDateID(b.event_date)}
					{b.start_time ? ` · ${b.start_time.slice(0, 5)}` : " · jam menyusul"}
					{b.venue_city ? ` · ${b.venue_city}` : ""}
				</span>
				<span className="inline-flex items-center gap-1.5">
					<Package className="size-3.5 text-muted-foreground" />
					{PRODUCT_LABELS[b.service_type] ?? b.service_type} {b.package_hours}{" "}
					jam
					{b.unit_count > 1 ? ` · ${b.unit_count} unit` : ""}
				</span>
				<span className="inline-flex items-center gap-1.5">
					<User className="size-3.5 text-muted-foreground" />
					{pemesan ? `${pemesan.name ?? "-"} · ${pemesan.phone}` : "-"}
				</span>
			</div>
			{chat ? (
				<Link
					href={`/operations/booking-masuk/${chat}`}
					className="mt-1.5 inline-flex h-6 items-center rounded-full bg-sky-100 px-2.5 text-[12px] font-semibold text-sky-800"
				>
					Data dari chat WA ditempel di sini · lihat
				</Link>
			) : null}
			{bot ? (
				<Link
					href={`/operations/booking-masuk/${bot}`}
					className="mt-1.5 inline-flex h-6 items-center rounded-full bg-sky-100 px-2.5 text-[12px] font-semibold text-sky-800"
				>
					Klien ini juga punya kartu dari bot WA
				</Link>
			) : null}
			{b.promo ? (
				<p className="mt-1.5 text-[12.5px]">
					<span className="rounded-full bg-emerald-500/10 px-2 py-0.5 font-medium text-emerald-700">
						Promo {b.promo.code}
					</span>{" "}
					{b.promo.label}
					{b.promo.discount_idr > 0 ? (
						<>
							{" "}
							· potongan{" "}
							<span data-nominal className="tabular-nums">
								{formatRupiah(b.promo.discount_idr)}
							</span>
						</>
					) : null}
					{b.promo.redeemed_at ? " · sudah ditandai di Booth" : ""}
					{b.promo.whatsapp_match === false ? (
						<span className="ml-1 text-amber-700">
							· kode milik nomor lain (cek wajar/tidak)
						</span>
					) : null}
				</p>
			) : null}
		</div>
	);
}
