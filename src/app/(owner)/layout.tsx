import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { DialogKirimHost } from "@/components/documents/send-to-client";
import { OwnerBottomNav } from "@/components/layouts/owner-bottom-nav";
import { OwnerSidebar } from "@/components/layouts/owner-sidebar";
import { OwnerTopBar } from "@/components/layouts/owner-topbar";
import { BotDownBanner } from "@/components/leads/bot-down-banner";
import { InstallPrompt } from "@/components/push/install-prompt";
import type { Theme } from "@/lib/actions/theme";
import { getCurrentUser } from "@/lib/auth/get-user";
import { loadPendingApprovals } from "@/lib/documents/pending-approval";
import { createClient } from "@/lib/supabase/server";

export default async function OwnerLayout({
	children,
}: {
	children: React.ReactNode;
}) {
	const result = await getCurrentUser();
	if (!result) redirect("/login");

	const { profile } = result;
	if (profile.role === "crew") redirect("/crew");
	if (profile.role === "pending_approval") redirect("/pending");

	const cookieStore = await cookies();
	const theme: Theme =
		cookieStore.get("theme")?.value === "dark" ? "dark" : "light";

	// Initial bot health for the app-wide "bot mati" banner; the client then
	// keeps it live via realtime + a 60s staleness poll.
	const supabase = await createClient();
	const [
		{ data: botStatusRow },
		{ count: inboxBaru },
		{ count: portalCek },
		{ count: portalReq },
		{ count: designQueue },
		approvals,
		{ count: billAlerts },
		{ count: dpWaiting },
	] = await Promise.all([
		supabase
			.from("bot_status")
			.select("connection, updated_at, alert_notified_at")
			.eq("id", 1)
			.maybeSingle(),
		// Badge "Booking Masuk": booking DP dari bot yang belum disentuh owner.
		supabase
			.from("booking_inbox")
			.select("id", { count: "exact", head: true })
			.eq("status", "baru"),
		// Badge "Booking Portal": bukti DP dari portal klien yang belum dicek.
		supabase
			.from("payment_submissions")
			.select("id", { count: "exact", head: true })
			.eq("status", "menunggu"),
		// + permintaan pindah tanggal / batal dari klien.
		supabase
			.from("booking_requests")
			.select("id", { count: "exact", head: true })
			.eq("status", "baru"),
		// Badge "Antrean Desain": brief / revisi portal yang harus dikerjakan.
		supabase
			.from("design_requests")
			.select("id", { count: "exact", head: true })
			.in("stage", ["dikerjakan", "revisi"]),
		// Badge "Dokumen": dokumen yang menunggu persetujuan kirim ke klien.
		loadPendingApprovals(supabase),
		// Badge "Tagihan rutin": pengingat tagihan yang belum beres (lonceng).
		supabase
			.from("notifications")
			.select("id", { count: "exact", head: true })
			.eq("user_id", profile.id)
			.eq("entity_type", "recurring_bill")
			.eq("is_resolved", false),
		// Badge "Uang Masuk": bukti transfer dari WA yang menunggu konfirmasi.
		supabase
			.from("payment_drafts")
			.select("id", { count: "exact", head: true })
			.eq("status", "menunggu"),
	]);

	return (
		// UpGradely floating frame: ambient gradient margin around a white
		// sidebar card + a content column (search topbar card + page content).
		<div className="flex min-h-dvh gap-3 p-3 pt-[max(0.75rem,env(safe-area-inset-top))]">
			<OwnerSidebar
				badges={{
					// Antrean tunggal (P1 #10): bukti bayar & permintaan web ikut di Booking Masuk.
					"/operations/booking-masuk":
						(inboxBaru ?? 0) + (portalCek ?? 0) + (portalReq ?? 0),
					"/billing/uang-masuk": dpWaiting ?? 0,
					"/design/portal": designQueue ?? 0,
					"/finance/dokumen": approvals.length,
					"/finance/tagihan-rutin": billAlerts ?? 0,
				}}
			/>
			{/* min-w-0 so the flex item shrinks below intrinsic content width on
			    smaller laptops (otherwise Container max-w caps push past viewport). */}
			<div className="flex min-w-0 flex-1 flex-col gap-3">
				<OwnerTopBar
					name={profile.full_name}
					email={result.email}
					role={profile.role}
				/>
				<main className="min-w-0 flex-1 space-y-3 pb-[calc(3.5rem+env(safe-area-inset-bottom))] md:pb-0">
					{botStatusRow ? (
						<BotDownBanner
							initial={{
								connection: botStatusRow.connection,
								updated_at: botStatusRow.updated_at,
							}}
							alerted={Boolean(botStatusRow.alert_notified_at)}
						/>
					) : null}
					{children}
				</main>
			</div>
			<OwnerBottomNav
				name={profile.full_name}
				email={result.email}
				role={profile.role}
				theme={theme}
			/>
			<InstallPrompt />
			<DialogKirimHost />
		</div>
	);
}
