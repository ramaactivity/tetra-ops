import { Container } from "@/components/layout/container";
import { BookingSummary, WebQueue } from "@/components/portal/web-queue";
import Link from "@/components/ui/intent-link";
import { formatDateID, formatRupiah } from "@/lib/format";
import { BOOKING_ANTREAN_COLS, keAntrean } from "@/lib/portal/antrean";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

/**
 * Semua booking dari halaman booking web (DR-026). Antrean yang perlu tindakan (bukti bayar, permintaan, draf)
 * = WebQueue, komponen yang sama dengan di Booking Masuk (audit portal P1 #10). Di sini tambahan: yang berhenti
 * sebelum kirim dan yang sudah resmi.
 */
export default async function PortalBookingsPage() {
	const supabase = await createClient();
	const since = new Date(Date.now() - 30 * 86_400_000).toISOString();
	const quiet = new Date(Date.now() - 15 * 60_000).toISOString();
	const [resmiRes, leadsRes] = await Promise.all([
		supabase
			.from("client_bookings")
			.select(BOOKING_ANTREAN_COLS)
			.eq("status", "resmi")
			.eq("is_demo", false) // Mode Demo: dicoba lewat /settings/demo
			.order("event_date")
			.limit(300),
		supabase
			.from("booking_leads")
			.select(
				"id, snapshot, last_screen, updated_at, person:portal_people(name, phone)",
			)
			.is("converted_booking_id", null)
			.gte("updated_at", since)
			.lte("updated_at", quiet)
			.order("updated_at", { ascending: false })
			.limit(100),
	]);
	const leads = (leadsRes.data ?? []) as unknown as Array<{
		id: string;
		snapshot: Record<string, unknown>;
		last_screen: string | null;
		updated_at: string;
		person: { name: string | null; phone: string } | null;
	}>;
	const resmi = (resmiRes.data ?? []).map((b) =>
		keAntrean(b as Record<string, unknown>),
	);
	const error = resmiRes.error ?? leadsRes.error;

	return (
		<Container size="lg" className="space-y-3 pb-6">
			<div>
				<h1 className="text-[20px] font-semibold tracking-[-0.01em]">
					Booking Portal
				</h1>
				<p className="text-[13px] text-muted-foreground">
					Booking yang dibuat klien sendiri di halaman booking. Yang perlu dicek
					juga tampil di Booking Masuk.
				</p>
			</div>

			{error && (
				<p className="rounded-xl bg-rose-50 px-4 py-3 text-[13px] text-rose-800">
					Gagal memuat: {error.message}
				</p>
			)}

			<WebQueue semua={false} />

			{leads.length > 0 && (
				<>
					<h2 className="pt-2 text-[15px] font-semibold">
						Berhenti sebelum kirim ({leads.length})
					</h2>
					<p className="text-[12.5px] text-muted-foreground">
						Sudah verifikasi WhatsApp di halaman booking tapi belum menekan
						Kirim booking (30 hari terakhir). Bagus untuk di-follow-up.
					</p>
					<ul className="space-y-2">
						{leads.map((l) => {
							const sn = l.snapshot as Record<string, string | number | null>;
							const nama = l.person?.name ?? (sn.nama as string) ?? "Klien";
							const isi = [
								sn.acara,
								sn.tanggal ? formatDateID(String(sn.tanggal)) : null,
								sn.paket
									? `${sn.paket}${sn.durasi ? ` ${sn.durasi} jam` : ""}`
									: null,
								sn.kota,
							]
								.filter(Boolean)
								.join(" · ");
							const text = `Halo ${nama}, ini admin Tetra Photobooth. Kami lihat kamu sempat mengisi booking${sn.acara ? ` untuk ${String(sn.acara).toLowerCase()}` : ""}${sn.tanggal ? ` tanggal ${formatDateID(String(sn.tanggal))}` : ""}. Ada yang bisa kami bantu supaya tanggalnya aman?`;
							return (
								<li
									key={l.id}
									className="space-y-2 rounded-[16px] border border-border-subtle bg-card p-4"
								>
									<p className="text-[15px] font-semibold">
										{nama}{" "}
										<span className="font-mono text-[12px] text-muted-foreground">
											+{l.person?.phone}
										</span>
									</p>
									<p className="text-[13px] text-foreground/80">
										{isi || "Belum memilih acara"}
									</p>
									<p className="text-[12px] text-muted-foreground">
										Berhenti di langkah {l.last_screen ?? "-"} ·{" "}
										{formatDateID(l.updated_at)}
										{typeof sn.total === "number" && sn.total > 0 ? (
											<>
												{" "}
												· perkiraan{" "}
												<span data-nominal className="tabular-nums">
													{formatRupiah(sn.total)}
												</span>
											</>
										) : null}
									</p>
									{l.person?.phone && (
										<a
											href={`https://wa.me/${l.person.phone}?text=${encodeURIComponent(text)}`}
											target="_blank"
											rel="noopener noreferrer"
											className="inline-flex h-9 items-center rounded-full bg-foreground px-4 text-[13px] font-semibold text-background"
										>
											Chat di WhatsApp
										</a>
									)}
								</li>
							);
						})}
					</ul>
				</>
			)}

			<h2 className="pt-2 text-[15px] font-semibold">
				Sudah resmi ({resmi.length})
			</h2>
			<ul className="space-y-2">
				{resmi.map((b) => (
					<li
						key={b.id}
						className="rounded-[16px] border border-border-subtle bg-card p-4"
					>
						<BookingSummary b={b} />
						{b.event && (
							<Link
								href={`/operations/${b.event.project_id}`}
								className="mt-1.5 inline-block text-[13px] font-medium underline"
							>
								Buka event {b.event.project_id}
							</Link>
						)}
					</li>
				))}
			</ul>
		</Container>
	);
}
