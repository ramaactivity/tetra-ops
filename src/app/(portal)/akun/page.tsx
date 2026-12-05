import { PKG } from "@/components/portal/booking/content";
import { Onboarding } from "@/components/portal/dash/onboarding";
import { RekananDashboard } from "@/components/portal/dash/rekanan";
import { RekananWelcome } from "@/components/portal/dash/rekanan-welcome";
import { DashShell } from "@/components/portal/dash/shell";
import { btn, PageHead } from "@/components/portal/dash/ui";
import { LoginScreen } from "@/components/portal/login-screen";
import { dateLong } from "@/components/portal/status-pill";
import { getPortalPerson } from "@/lib/portal/auth";
import { daysUntil, PRODUCT_LABELS } from "@/lib/portal/core";
import { loadMyBookings, type PortalBooking } from "@/lib/portal/data";
import { linkClientEvents } from "@/lib/portal/event-booking";
import { sampleRekananRows } from "@/lib/portal/rekanan-sample";
import {
	rekananRows,
	syncVendorBookings,
	vendorContactsOf,
} from "@/lib/portal/vendor";
import { createAdminClient } from "@/lib/supabase/admin";
import { toWaPhone } from "@/lib/whatsapp";

export const dynamic = "force-dynamic";
export const metadata = { title: "Booking saya" };

export default async function AkunPage({
	searchParams,
}: {
	searchParams: Promise<{ panduan?: string }>;
}) {
	const sp = await searchParams;
	const person = await getPortalPerson();
	if (!person) {
		const { data: biz0 } = await createAdminClient()
			.from("system_config")
			.select("value")
			.eq("key", "business_phone")
			.maybeSingle();
		return (
			<LoginScreen
				adminWa={typeof biz0?.value === "string" ? toWaPhone(biz0.value) : null}
			/>
		);
	}

	// Dasbor rekanan: vendor terdaftar → semua event vendornya ikut tertaut dulu.
	const vendors = await vendorContactsOf(person.id);
	if (vendors.length) await syncVendorBookings(person.id);
	// DR-087: event yang nomor klien utamanya nomor ini ikut tertaut otomatis.
	await linkClientEvents(person).catch((e) =>
		console.error("[portal] tautan otomatis event klien:", e),
	);
	const [bookings, biz] = await Promise.all([
		loadMyBookings(person),
		createAdminClient()
			.from("system_config")
			.select("value")
			.eq("key", "business_phone")
			.maybeSingle(),
	]);
	const adminWa =
		typeof biz.data?.value === "string" ? toWaPhone(biz.data.value) : null;
	const today = new Date(Date.now() + 7 * 3600_000).toISOString().slice(0, 10);
	const isWo = vendors.length > 0 || bookings.some((b) => b.role === "wo");
	const rows = isWo ? await rekananRows(person.id, today) : [];
	// Dasbor WO (DR-028): klien yang dipegang dipisah dari booking pribadi.
	// Rekanan: klien yang dipegang tampil di dasbor rekanan; di bawahnya booking pribadi.
	const groups = [
		{ title: "Booking kamu", list: bookings.filter((b) => b.role !== "wo") },
	].filter((g) => g.list.length);
	return (
		<DashShell
			nav={[
				{ href: "/akun", label: "Booking saya", icon: "list", current: true },
				{ href: "/booking", label: "Booking baru", icon: "plus" },
			]}
			person={{ name: person.name, phone: person.phone }}
			chatUrl={adminWa ? `https://wa.me/${adminWa}` : null}
			guideHref="/akun?panduan=1"
		>
			<Onboarding
				role={isWo ? "wo" : "pemesan"}
				name={person.name}
				autoOpen={sp.panduan === "1" || !person.onboarded_at}
				clearHref={sp.panduan === "1" ? "/akun" : undefined}
			/>
			<PageHead
				title={
					isWo
						? `Dasbor rekanan${vendors.length ? ` · ${vendors.map((v) => v.name).join(", ")}` : ""}`
						: `Halo, ${person.name?.split(" ")[0] ?? "kamu"}`
				}
				meta={
					isWo
						? "Dasbor rekanan Tetra: semua booking klien kamu ada di sini. Buka satu booking untuk mengundang klien atau memantau pembayaran."
						: "Pilih booking untuk melihat dashboard-nya."
				}
				actions={
					<a href="/booking" style={btn("#F8D98B")}>
						+ Booking baru
					</a>
				}
			/>
			{isWo && rows.length === 0 && vendors.length > 0 ? (
				// Rekanan baru tanpa acara (DR-050): sambutan + contoh dasbor.
				<>
					<RekananWelcome
						vendorName={vendors[0].name}
						calon={vendors[0].calon}
						chatUrl={adminWa ? `https://wa.me/${adminWa}` : null}
					/>
					<div
						style={{
							display: "flex",
							flexWrap: "wrap",
							alignItems: "baseline",
							gap: 8,
						}}
					>
						<h2 style={{ margin: 0, fontSize: 15, fontWeight: 800 }}>
							Seperti ini dasbor kamu nanti
						</h2>
						<span
							style={{
								borderRadius: 8,
								border: "1.5px solid #1D1D1B",
								background: "#EFEDE8",
								padding: "1px 8px",
								fontSize: 11,
								fontWeight: 800,
								letterSpacing: "0.04em",
							}}
						>
							CONTOH
						</span>
						<span style={{ fontSize: 12, color: "#5F5E5A" }}>
							Data rekaan, bukan acara siapa pun.
						</span>
					</div>
					<RekananDashboard
						rows={sampleRekananRows(today)}
						today={today}
						sample
					/>
				</>
			) : (
				isWo && <RekananDashboard rows={rows} today={today} />
			)}
			{bookings.length === 0 && !isWo && (
				<p
					style={{
						margin: 0,
						padding: "16px 20px",
						borderRadius: 16,
						border: "1.5px solid #1D1D1B",
						background: "#fff",
						fontSize: 14,
					}}
				>
					Belum ada booking dengan nomor ini.
				</p>
			)}
			{groups.map((g) => (
				<section
					key={g.title}
					style={{ display: "flex", flexDirection: "column", gap: 12 }}
				>
					{(groups.length > 1 || isWo) && (
						<h2 style={{ margin: 0, fontSize: 15, fontWeight: 800 }}>
							{g.title}
						</h2>
					)}
					<div
						className="dash-stats"
						style={{
							gridTemplateColumns: "repeat(auto-fill,minmax(280px,1fr))",
						}}
					>
						{g.list.map((b) => (
							<BookingCard key={b.id} b={b} today={today} />
						))}
					</div>
				</section>
			))}
		</DashShell>
	);
}

const STATUS: Record<string, { label: string; bg: string; under: string }> = {
	draft: { label: "Draf", bg: "#FCE3C6", under: "#FCE3C6" },
	menunggu_konfirmasi: { label: "DP dicek", bg: "#D6EEF8", under: "#D6EEF8" },
	resmi: { label: "Resmi", bg: "#D6F1EA", under: "#8EDCCB" },
	kedaluwarsa: { label: "Kedaluwarsa", bg: "#F7D5CC", under: "#EFEDE8" },
	batal: { label: "Dibatalkan", bg: "#F7D5CC", under: "#EFEDE8" },
};

function BookingCard({ b, today }: { b: PortalBooking; today: string }) {
	const st = STATUS[b.status] ?? STATUS.draft;
	const days = daysUntil(b.event_date, today);
	return (
		<a
			href={`/akun/booking/${b.public_code}`}
			className="dash-stat"
			style={{
				display: "flex",
				flexDirection: "column",
				gap: 8,
				borderRadius: 16,
				border: "1.5px solid #1D1D1B",
				background: "#fff",
				padding: "16px 18px",
				boxShadow: `5px 5px 0 -1.5px ${st.under},5px 5px 0 0 #1D1D1B`,
				textDecoration: "none",
			}}
		>
			<div
				style={{
					display: "flex",
					justifyContent: "space-between",
					gap: 8,
					alignItems: "center",
				}}
			>
				<span className="mono" style={{ fontSize: 12, color: "#5F5E5A" }}>
					{b.public_code}
				</span>
				<span
					style={{
						borderRadius: 8,
						border: "1.5px solid #1D1D1B",
						background: st.bg,
						padding: "2px 10px",
						fontSize: 12,
						fontWeight: 700,
					}}
				>
					{st.label}
				</span>
			</div>
			<span style={{ fontSize: 18, fontWeight: 800, letterSpacing: "-0.02em" }}>
				{b.detail.nama_acara || "Acara tanpa nama"}
			</span>
			<span style={{ fontSize: 13, color: "#3A3936" }}>
				{dateLong(b.event_date)} ·{" "}
				{PKG[b.service_type]?.name ??
					PRODUCT_LABELS[b.service_type] ??
					b.service_type}{" "}
				{b.package_hours} jam
			</span>
			<span style={{ fontSize: 13, fontWeight: 700 }}>
				{days > 0
					? `${days} hari lagi`
					: days === 0
						? "Hari ini"
						: "Sudah lewat"}{" "}
				→
			</span>
		</a>
	);
}
