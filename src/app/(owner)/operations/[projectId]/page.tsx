import {
	Activity,
	AlertTriangle,
	Archive,
	Building2,
	FileText,
	Handshake,
	Inbox,
	Mail,
	Pencil,
	Phone,
	Sparkles,
	Wallet,
} from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PaymentStatusBadge } from "@/components/badges/status-badge";
import type { AssignmentRow } from "@/components/booking/crew-assignment-list";
import { CrewSlotAssign } from "@/components/booking/crew-slot-assign";
import { DeleteEventButton } from "@/components/booking/delete-event-button";
import {
	SendWhatsAppButton,
	type WhatsAppTemplate,
} from "@/components/booking/send-wa-button";
import { StatusMenu } from "@/components/booking/status-menu";
import { InboxDpReminder } from "@/components/booking-inbox/inbox-dp-reminder";
import { DocumentMenu } from "@/components/documents/document-menu";
import { TagihanTambahanButton } from "@/components/documents/tagihan-tambahan";
import { EventDriveCard } from "@/components/drive/event-drive-card";
import { DesignCard } from "@/components/event-design/design-card";
import { BotUpdatesPanel } from "@/components/events/bot-updates-panel";
import { Container } from "@/components/layout/container";
import { TopbarEntityPortal } from "@/components/layouts/topbar-entity-portal";
import { FollowupButton } from "@/components/leads/followup-button";
import { EventActivityFeed } from "@/components/operations/activity-feed";
import { ClientDashboardCard } from "@/components/operations/client-dashboard-card";
import { EventTransportPlan } from "@/components/operations/event-transport-plan";
import {
	ProjectHeroRecap,
	type ProjectHeroRecapCrew,
} from "@/components/operations/project-hero-recap";
import {
	EventReadinessCard,
	readinessItems,
} from "@/components/operations/readiness-card";
import { EventExtraTransactions } from "@/components/rekap/event-extra-transactions";
import { EventHealth } from "@/components/rekap/event-health";
import { UangJalanPanel } from "@/components/rekap/uang-jalan-panel";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { CollapsibleCard } from "@/components/ui/collapsible-card";
import { getDriveStatus } from "@/lib/actions/drive";
import { getProfitPreview } from "@/lib/actions/profit-preview";
import { getCurrentUser } from "@/lib/auth/get-user";
import { getAssignableCrew } from "@/lib/crew/assignable";
import { applyDateTransitions } from "@/lib/event-status-transition";
import { addonQty } from "@/lib/events/addon-label";
import { extraHoursOf } from "@/lib/events/extra-hours";
import { parseExtraPics } from "@/lib/events/extra-pics";
import { instagramUrl, parseInstagram } from "@/lib/events/instagram";
import { penerimaKelengkapan } from "@/lib/events/penerima";
import { periksaEvent } from "@/lib/events/periksa";
import { spotsWithoutLead, withUnits } from "@/lib/events/spots";
import { listMissingFields } from "@/lib/events/tbc";
import { toEventForWA, type WaEventRow } from "@/lib/events/wa-event";
import { loadTitipanMobil } from "@/lib/events/titipan-sewa";
import {
	filterEmoneyAccounts,
	ownerIdOfPayer,
	paidFromAccountId,
} from "@/lib/finance/emoney";
import {
	CHANNEL_TYPE_LABELS,
	type DesignStatus,
	EVENT_STATUS_LABELS,
	FRAME_SIZE_LABELS,
	formatDateID,
	formatRupiah,
	SERVICE_TYPE_LABELS,
} from "@/lib/format";
import { loadFollowupsByNomor } from "@/lib/leads/contacts";
import { payerFromCommissionMode } from "@/lib/portal/core";
import { portalUrl } from "@/lib/portal/notify";
import { previewUrl } from "@/lib/portal/preview";
import { loadUangJalanPanel } from "@/lib/rekap/uang-jalan-panel-data";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { cn } from "@/lib/utils";
import { waLink } from "@/lib/whatsapp";

export default async function EventDetailPage({
	params,
}: {
	params: Promise<{ projectId: string }>;
}) {
	const { projectId } = await params;
	const supabase = await createClient();
	const me = await getCurrentUser();

	// Lazy self-heal date-driven statuses (Hobby = 1 cron/day) so a directly
	// opened, just-passed event reads correctly. Best-effort, never crashes.
	try {
		await applyDateTransitions(createAdminClient());
	} catch {
		// ignore — nightly cron is the backstop
	}
	const canEdit =
		me?.profile.role === "super_admin" || me?.profile.role === "owner";

	const [
		{ data: event, error },
		{ data: templatesData },
		{ data: eventTypesData },
		driveStatus,
		{ data: vehiclesData },
		{ data: ownerRows },
		{ data: lastRentals },
	] = await Promise.all([
		supabase
			.from("events")
			.select(
				`
			id, project_id, status, channel, client_name, client_org, event_title, booker_name, bill_to_mode, client_wa, klien_wa, client_email, client_instagram, is_compliment,
			pic_name, pic_wa, pic_contact_id, extra_pics,
			service_type, frame_size, package_id, pending_package_hours,
			event_date_is_estimate, design_frame_size,
			event_category, event_date,
			transport_mode, transport_vehicle, transport_rental_cost, transport_nota_url, transport_paid_by, transport_reimburse_account, transport_share_group,
			setup_time, start_time, end_time, session_segments, venue_name, venue_address, venue_city, venue_province,
			google_maps_url, custom_package_name, backdrop_color,
			vendor_name, vendor_pic_name, vendor_contact, vendor_contact_id,
			base_price, addons_total, discount_amount, gross_up_pph_amount,
			grand_total, total_paid, remaining_balance, payment_status,
			vendor_commission_mode, vendor_commission_amount,
			include_flashdisk_pouch,
			crew_notes, created_at, updated_at,
			is_migrated_legacy, legacy_invoice_number,
			booker_contact:contacts!events_booker_contact_id_fkey(id, name, phone, type, legacy_contact_id),
			pic_contact:contacts!events_pic_contact_id_fkey(id, name, phone, type, legacy_contact_id),
			design_brief_at, design_approved_at, design_drive_folder_url, design_status,
			drive_folder_id, drive_folder_url, drive_folder_created_at,
			backdrop_id, vendor_decor_markup, unit_count, spots,
			backdrop:backdrops(name, type, rental_price),
			package:packages(id, name, base_price, duration_hours, frame_size, category),
			event_addons:event_addons(quantity, unit_price, total_price, addon:addons(name, unit, category)),
			event_bonuses:event_bonuses(quantity, notes, addon:addons(name, unit, category)),
			crew_assignments:crew_assignments(id, user_id, role_in_event, spot_no, fee_amount, bonus_amount, fee_override_reason, user:users!crew_assignments_user_id_fkey(full_name, tier, phone_wa)),
			settlement:event_settlements(
				id, revenue_net, hpp_total, opex_total, total_biaya, net_profit,
				margin_percentage, is_loss, sinking_total, owner_pool_total,
				owner_pool_per_person, operating_cash_kept, closed_at
			)
		`,
			)
			.eq("project_id", projectId)
			.maybeSingle(),
		supabase
			.from("whatsapp_templates")
			.select("code, name, description, template_body")
			.eq("is_active", true)
			.order("display_order", { ascending: true }),
		supabase.from("event_types").select("code, label").eq("is_active", true),
		getDriveStatus(),
		supabase
			.from("transport_vehicles")
			.select("name")
			.eq("is_active", true)
			.order("name"),
		// Pilihan "Dibayar oleh" sewa mobil.
		supabase
			.from("users")
			.select("id, full_name, nickname")
			.eq("role", "owner")
			.eq("is_active", true)
			.order("full_name"),
		// Harga sewa terakhir — saran harga di rencana transport.
		supabase
			.from("events")
			.select("transport_vehicle, transport_rental_cost")
			.not("transport_rental_cost", "is", null)
			.neq("project_id", projectId)
			.order("event_date", { ascending: false })
			.limit(200),
	]);

	if (error) {
		return (
			<Container size="xl">
				<div className="rounded-md border border-destructive/40 bg-destructive/10 p-4">
					<p className="text-sm font-medium text-destructive">
						Gagal memuat event: {error.message}
					</p>
				</div>
			</Container>
		);
	}

	if (!event) notFound();
	// Booking portal yang menempel ke event → link dashboard klien (owner saja).
	const portal = canEdit
		? (
				await createAdminClient()
					.from("client_bookings")
					.select("public_code, instagram")
					.eq("event_id", event.id)
					.order("created_at")
					.limit(1)
					.maybeSingle()
			).data
		: null;
	const portalCode = (portal?.public_code as string | undefined) ?? null;
	// Akun dari form booking/bot + yang klien isi sendiri di portal.
	const instagram = parseInstagram([
		...((event.client_instagram as string[] | null) ?? []),
		...((portal?.instagram as string[] | null) ?? []),
	]);

	// Orang vendor (owner/PIC/planner) + siapa yang sudah punya dasbor rekanan.
	const vendorPeople =
		canEdit && event.channel === "vendor" && event.vendor_contact_id
			? await (async () => {
					const admin = createAdminClient();
					const [{ data: c }, { data: vm }] = await Promise.all([
						admin
							.from("contacts")
							.select("vendor_pics")
							.eq("id", event.vendor_contact_id)
							.maybeSingle(),
						admin
							.from("vendor_members")
							.select("person:portal_people(phone)")
							.eq("contact_id", event.vendor_contact_id),
					]);
					return {
						people: (
							(c?.vendor_pics ?? []) as Array<{
								name: string;
								contact: string | null;
								role?: string | null;
							}>
						).map((p) => ({
							name: p.name,
							phone: p.contact ?? "",
							role: p.role ?? null,
						})),
						// to-one embed → object.
						invited: (vm ?? [])
							.map(
								(m) => (m.person as unknown as { phone: string } | null)?.phone,
							)
							.filter((x): x is string => !!x),
					};
				})()
			: null;

	// Design frames — SAME store as the Asset & Design page (event_assets), so
	// the Design card here stays in sync with that page (no separate silo).
	const { data: designFramesRaw } = await supabase
		.from("event_assets")
		.select("id, label, url, drive_file_id")
		.eq("event_id", event.id)
		.eq("asset_type", "design_frame")
		.order("created_at", { ascending: false });
	const designFrames = (designFramesRaw ?? []) as Array<{
		id: string;
		label: string;
		url: string;
		drive_file_id: string | null;
	}>;

	const eventTypeLabelByCode = new Map(
		((eventTypesData ?? []) as Array<{ code: string; label: string }>).map(
			(t) => [t.code, t.label],
		),
	);

	const pkg = Array.isArray(event.package) ? event.package[0] : event.package;

	// Data yang masih menyusul — definisi yang sama persis dengan chip di daftar
	// event, reminder Telegram, dan tampilan crew (lib/events/tbc.ts).
	const missingInfo =
		!event.is_migrated_legacy &&
		(event.status === "upcoming" || event.status === "in_progress")
			? listMissingFields({
					event_date_is_estimate: event.event_date_is_estimate,
					venue_name: event.venue_name,
					start_time: event.start_time,
					frame_size: event.frame_size,
					backdrop_id: event.backdrop_id,
					pic_name: event.pic_name,
					pic_wa: event.pic_wa,
					pic_contact_id: event.pic_contact_id,
					pending_package_hours: event.pending_package_hours,
					package_frame_size: pkg?.frame_size ?? null,
					package_category: pkg?.category ?? null,
					unit_count: event.unit_count,
					spots: event.spots,
				})
			: [];
	// Tombol "Minta data": Hermes menulis draf dari daftar di atas (bot
	// membacanya lewat /api/bot/klien per event), owner memilih penerima —
	// yang booking dulu (WO/EO, pemesan, klien, PIC) — lalu Kirim.
	const penerimaData =
		canEdit && missingInfo.length > 0 ? penerimaKelengkapan(event) : [];
	const followupMap = penerimaData.length
		? await loadFollowupsByNomor(supabase)
		: null;
	const followupData =
		penerimaData
			.map((p) => followupMap?.get(p.nomor) ?? null)
			.filter((f) => f !== null)
			.sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0] ?? null;
	const eventAddons = (event.event_addons ?? []) as Array<{
		quantity: number;
		unit_price: number;
		total_price: number;
		addon:
			| { name: string; unit: string; category: string }
			| Array<{ name: string; unit: string; category: string }>
			| null;
	}>;
	const eventBonuses = (event.event_bonuses ?? []) as Array<{
		quantity: number;
		notes: string | null;
		addon:
			| { name: string; unit: string; category: string }
			| Array<{ name: string; unit: string; category: string }>
			| null;
	}>;
	// Final checker (lib/events/periksa.ts) — jam vs paket, setup vs mulai.
	// Usulan dari chat yang menunggu sudah tampil di BotUpdatesPanel.
	const extraHours = extraHoursOf(
		[...eventAddons, ...eventBonuses].map((r) => ({
			quantity: r.quantity,
			addon: one(r.addon),
		})),
	);
	const bertentangan =
		!event.is_migrated_legacy &&
		(event.status === "upcoming" || event.status === "in_progress")
			? periksaEvent({
					start_time: event.start_time,
					end_time: event.end_time,
					setup_time: event.setup_time,
					session_segments: event.session_segments,
					package_hours: pkg?.duration_hours ?? null,
					extra_hours: extraHours,
				})
			: [];
	const crewAssignments = (event.crew_assignments ?? []) as Array<{
		id: string;
		user_id: string;
		role_in_event: string;
		spot_no: number | null;
		fee_amount: number;
		bonus_amount: number | null;
		fee_override_reason: string | null;
		user:
			| { full_name: string; tier: string | null; phone_wa: string | null }
			| Array<{
					full_name: string;
					tier: string | null;
					phone_wa: string | null;
			  }>
			| null;
	}>;
	const crewAssignmentRows: AssignmentRow[] = crewAssignments.map((row) => {
		const u = Array.isArray(row.user) ? row.user[0] : row.user;
		return {
			id: row.id,
			user_id: row.user_id,
			role_in_event: row.role_in_event,
			spot_no: row.spot_no ?? 1,
			fee_amount: row.fee_amount,
			bonus_amount: row.bonus_amount ?? 0,
			fee_override_reason: row.fee_override_reason,
			user: {
				full_name: u?.full_name ?? "—",
				tier: u?.tier ?? null,
				phone_wa: u?.phone_wa ?? null,
			},
		};
	});
	const templates = (templatesData ?? []) as WhatsAppTemplate[];
	const settlement = Array.isArray(event.settlement)
		? event.settlement[0]
		: event.settlement;
	const isMigratedLegacy = !!event.is_migrated_legacy;
	// Crew can be managed inline on this page, except for read-only legacy archives.
	const canManageCrew = canEdit && !isMigratedLegacy;
	// Biaya lapangan (transport, uang jalan, pengeluaran lain) — owner lain
	// mencatat/menitip di sini; Rama memfinalkan di rekap & settle. Pemuat &
	// panel sama dengan halaman rekap.
	const ujPanel = canManageCrew
		? await loadUangJalanPanel(supabase, event.id)
		: null;
	const isImportedLive = !isMigratedLegacy && !!event.legacy_invoice_number;
	const canSettle =
		!isMigratedLegacy &&
		!settlement &&
		(event.status === "in_progress" || event.status === "awaiting_settlement");

	const bookerContact = Array.isArray(event.booker_contact)
		? event.booker_contact[0]
		: event.booker_contact;
	const picContact = Array.isArray(event.pic_contact)
		? event.pic_contact[0]
		: event.pic_contact;
	const picDisplayName = picContact?.name ?? event.pic_name ?? null;
	const isVendorEvent = event.channel === "vendor";
	// client_wa = WA pembooking (label form "WA Pembooking").
	const bookerPhone =
		bookerContact?.phone ||
		(event.client_wa && event.client_wa !== "-" ? event.client_wa : null);
	const bookerName = (bookerContact?.name ?? event.booker_name ?? "")
		.trim()
		.toLowerCase();
	const bookerIsVendor =
		isVendorEvent &&
		!!bookerName &&
		bookerName === (event.vendor_pic_name ?? "").trim().toLowerCase();
	const picDisplayPhone = picContact?.phone ?? event.pic_wa ?? null;
	const extraPics = parseExtraPics(event.extra_pics);
	const [
		{ count: equipmentCountRaw },
		{ data: rekapData },
		assignableCrew,
		sameDayEvents,
		titipanMobil,
	] = await Promise.all([
		supabase
			.from("inventory_items")
			.select("id", { count: "exact", head: true })
			.eq("category", "fixed_asset")
			.eq("current_event_id", event.id),
		supabase
			.from("crew_rekap")
			.select("id, is_approved")
			.eq("event_id", event.id)
			.maybeSingle(),
		canManageCrew
			? getAssignableCrew(supabase, event.id, event.event_date)
			: Promise.resolve([]),
		// Event lain di hari yang sama — pilihan berbagi mobil sewa.
		canManageCrew
			? supabase
					.from("events")
					.select(
						"id, client_name, start_time, transport_share_group, transport_rental_cost",
					)
					.eq("event_date", event.event_date)
					.neq("id", event.id)
					.is("deleted_at", null)
					.neq("status", "cancelled")
					.order("start_time")
					.then((r) => r.data ?? [])
			: Promise.resolve([]),
		// Saldo titipan di pemilik mobil — pilihan "potong dari saldo titipan".
		canManageCrew ? loadTitipanMobil(supabase, event.id) : Promise.resolve([]),
	]);
	const equipmentCount = equipmentCountRaw ?? 0;
	const rekapSubmitted = !!rekapData;
	// Kesehatan rasio event — angka sama dengan kartu "Hitungan untung" di rekap.
	const preview =
		canEdit && rekapSubmitted ? await getProfitPreview(event.id) : null;
	const health = preview?.ok
		? (() => {
				const p = preview.data;
				const uangMasuk = p.revenue_net + p.extra.incomeTotal;
				const komisi =
					p.opex.komisi_vendor + p.opex.komisi_relasi + p.opex.komisi_sales;
				return {
					uangMasuk,
					bahan: p.hpp.total,
					operasional: p.opex.total - komisi,
					komisi,
					lain: p.extra.expenseTotal - (p.backdrop?.biaya ?? 0),
					backdrop: p.backdrop,
					untung: uangMasuk - p.total_biaya - p.extra.expenseTotal,
				};
			})()
		: null;

	const backdrop = Array.isArray(event.backdrop)
		? event.backdrop[0]
		: event.backdrop;

	const recapCrew: ProjectHeroRecapCrew[] = crewAssignments.map((row) => {
		const u = Array.isArray(row.user) ? row.user[0] : row.user;
		return {
			name: u?.full_name ?? "—",
			role: row.role_in_event,
			tier: u?.tier ?? null,
			fee: row.fee_amount,
		};
	});

	// Event multi-unit punya lead/asisten per spot — sebut semuanya.
	function crewByRole(role: string) {
		const names = crewAssignments
			.filter((a) => a.role_in_event === role)
			.map((ca) => (Array.isArray(ca.user) ? ca.user[0] : ca.user)?.full_name)
			.filter(Boolean);
		return names.length > 0 ? names.join(", ") : null;
	}

	const categoryLabel = event.event_category
		? (eventTypeLabelByCode.get(event.event_category) ?? event.event_category)
		: null;

	// Potongan langsung vendor (upfront_cut) — dipotong dari payment flow,
	// jadi kas yang ditunggu = grand_total − potongan ("Tetra terima").
	const vendorCutAmount =
		event.vendor_commission_mode === "upfront_cut"
			? Number(event.vendor_commission_amount) || 0
			: 0;
	const billableTotal = Math.max(0, (event.grand_total ?? 0) - vendorCutAmount);

	// One canonical spec for every header action so the whole bar reads as a
	// single, uniform control group (height, radius, surface, type all match).
	// Tagihan tambahan setelah lunas (invoice tambahan, event asal di
	// documents.tambahan_event_id).
	const isPaid =
		Number(event.remaining_balance) <= 0 && Number(event.total_paid) > 0;
	const [{ data: tambahanAddons }, { data: tambahanDocs }] = await Promise.all([
		canEdit && isPaid
			? supabase
					.from("addons")
					.select("id, name, unit, price")
					.eq("is_active", true)
					.is("deleted_at", null)
					.order("name")
			: Promise.resolve({ data: [] }),
		supabase
			.from("documents")
			.select("id, doc_number")
			.eq("tambahan_event_id", event.id)
			.neq("status", "void")
			.order("created_at"),
	]);
	const headerActionCls =
		"inline-flex h-8 items-center gap-1.5 rounded-[12px] border border-border-default bg-card px-3 text-[12.5px] font-medium text-foreground transition-colors hover:bg-secondary disabled:opacity-50";

	// Status dot tones for the emerald hero pill (light dots read on emerald).
	const HERO_STATUS_DOT: Record<string, string> = {
		upcoming: "bg-emerald-300",
		in_progress: "bg-sky-300",
		awaiting_settlement: "bg-amber-300",
		completed: "bg-emerald-300",
		cancelled: "bg-rose-300",
	};

	// Event multi-unit: tiap spot boleh beda ukuran frame & backdrop.
	const unitCount = Math.max(1, Number(event.unit_count ?? 1));
	const spotOverrides = (event.spots ?? []) as Array<{
		spot: number;
		frame_size: string | null;
		backdrop_id: string | null;
	}>;
	const spotBackdropIds = spotOverrides
		.map((x) => x.backdrop_id)
		.filter((x): x is string => Boolean(x));
	const { data: spotBackdrops } = spotBackdropIds.length
		? await supabase
				.from("backdrops")
				.select("id, name")
				.in("id", spotBackdropIds)
		: { data: [] as Array<{ id: string; name: string }> };
	// Satu baris per spot: "Spot 1 · 4R · Basic Silver".
	const spotLines = Array.from({ length: unitCount }, (_, i) => i + 1).map(
		(n) => {
			const o = n > 1 ? spotOverrides.find((x) => x.spot === n) : null;
			const frame = o?.frame_size ?? event.frame_size;
			const bd =
				n === 1
					? backdrop?.name
					: o?.backdrop_id
						? spotBackdrops?.find((b) => b.id === o.backdrop_id)?.name
						: null;
			return `Spot ${n} · ${frame ? (FRAME_SIZE_LABELS[frame] ?? frame) : "frame menyusul"} · ${bd ?? "backdrop menyusul"}`;
		},
	);

	// Satu perakit untuk semua pesan WA (klien & crew) — lihat lib/events/wa-event.ts.
	// Dulu dirakit tangan di sini dan maps + PIC kelupaan, jadi reminder ke crew
	// berangkat tanpa link lokasi & nomor PIC padahal datanya ada.
	const eventForWA = toEventForWA(event as unknown as WaEventRow, {
		crew_lead: crewByRole("lead"),
		crew_asisten: crewByRole("asisten"),
		spot_backdrop_names: Object.fromEntries(
			spotOverrides.flatMap((o) => {
				const name = spotBackdrops?.find((b) => b.id === o.backdrop_id)?.name;
				return name ? [[o.spot, name]] : [];
			}),
		),
	});

	const readinessProps = {
		projectId: event.project_id,
		eventId: event.id,
		eventDate: event.event_date,
		status: event.status,
		paymentStatus: event.payment_status,
		totalPaid: event.total_paid ?? 0,
		remainingBalance: event.remaining_balance ?? 0,
		crewCount: crewAssignments.length,
		spotsWithoutLead:
			unitCount > 1 ? spotsWithoutLead(unitCount, crewAssignments) : [],
		designStatus: (event.design_status ?? "belum") as DesignStatus,
		rekapSubmitted,
	};
	const readinessList = readinessItems(readinessProps);
	const allReady = readinessList?.every((i) => i.state === "done") === true;

	return (
		<Container size="xl" className="space-y-3">
			<TopbarEntityPortal name={event.client_name} />
			{/* === HEADER === */}
			<div className="space-y-4">
				{/* Emerald hero — the event identity, presented with a clear
				    hierarchy: eyebrow (channel · kategori) → name → project id,
				    with the status as a translucent pill on the right. */}
				<section className="overflow-hidden rounded-[20px] bg-[#059669] p-5 text-white shadow-[var(--shadow-level-3)]">
					<div className="flex items-start justify-between gap-3">
						<div className="min-w-0">
							<p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-white/70">
								{CHANNEL_TYPE_LABELS[event.channel] ?? event.channel}
								{categoryLabel ? ` · ${categoryLabel}` : ""}
							</p>
							<h1
								className="mt-2 break-words text-[28px] font-bold leading-[1.08] tracking-[-0.02em] sm:text-[34px]"
								style={{ viewTransitionName: `event-${event.project_id}` }}
							>
								{event.client_name}
							</h1>
							<p className="tabular mt-2 font-mono text-[12.5px] text-white/65">
								{event.project_id}
							</p>
						</div>
						<span className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-white/15 px-3 py-1.5 text-[12.5px] font-semibold text-white backdrop-blur-sm">
							<span
								className={cn(
									"size-1.5 rounded-full",
									HERO_STATUS_DOT[event.status] ?? "bg-white",
								)}
								aria-hidden
							/>
							{EVENT_STATUS_LABELS[event.status] ?? event.status}
						</span>
					</div>

					{(isMigratedLegacy || isImportedLive) && (
						<div className="mt-4 flex flex-wrap items-center gap-1.5">
							{isMigratedLegacy && (
								<span className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-2.5 py-1 text-[11px] font-medium text-white">
									<Archive className="size-3" strokeWidth={2} aria-hidden />
									Migrated
								</span>
							)}
							{isImportedLive && (
								<span className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-2.5 py-1 text-[11px] font-medium text-white">
									<Inbox className="size-3" strokeWidth={2} aria-hidden />
									Imported
								</span>
							)}
						</div>
					)}
				</section>

				<InboxDpReminder
					eventId={event.id}
					projectId={event.project_id}
					totalPaid={Number(event.total_paid ?? 0)}
					grandTotal={Number(event.grand_total ?? 0)}
				/>

				<BotUpdatesPanel eventId={event.id} projectId={event.project_id} />

				{/* Action toolbar — one horizontal-scroll row (no stacking) */}
				{!isMigratedLegacy && (
					<div className="hide-scrollbar -mx-1 flex items-center gap-2 overflow-x-auto px-1 [&>*]:shrink-0">
						<StatusMenu
							projectId={event.project_id}
							eventId={event.id}
							currentStatus={
								event.status as Parameters<
									typeof StatusMenu
								>[0]["currentStatus"]
							}
						/>
						<SendWhatsAppButton
							event={eventForWA}
							templates={templates}
							size="sm"
						/>
						<DocumentMenu eventId={event.id} isPaid={isPaid} />
						{(tambahanDocs ?? []).map((d) => (
							<Link
								key={d.id}
								href={`/finance/dokumen/${d.id}`}
								className={headerActionCls}
							>
								<FileText className="size-3.5" aria-hidden strokeWidth={2} />
								{d.doc_number}
							</Link>
						))}
						{canEdit && isPaid && (
							<TagihanTambahanButton
								projectId={event.project_id}
								addons={(tambahanAddons ?? []).map((a) => ({
									id: a.id as string,
									name: a.name as string,
									unit: (a.unit as string) ?? "",
									price: Number(a.price),
								}))}
								isSettled={!!settlement}
								className={headerActionCls}
							/>
						)}
						<Link
							href={`/operations/${event.project_id}/edit`}
							className={headerActionCls}
						>
							<Pencil className="size-3.5" aria-hidden strokeWidth={2} />
							Edit
						</Link>
						{!settlement && (
							<DeleteEventButton
								eventId={event.id}
								projectId={event.project_id}
								clientName={event.client_name}
							/>
						)}
					</div>
				)}

				{isMigratedLegacy && (
					<div className="flex items-start gap-2 rounded-[12px] border border-amber-500/30 bg-amber-500/5 p-3 text-[12px] text-amber-800 dark:text-amber-300">
						<Archive
							className="mt-0.5 size-3.5 shrink-0"
							aria-hidden
							strokeWidth={2}
						/>
						<div className="space-y-0.5">
							<p className="font-semibold">
								Migrated from Phase-2 (read-only archive)
							</p>
							<p className="text-amber-700/80 dark:text-amber-400/80">
								Event ini di-import dari sistem lama untuk referensi historis.
								Tidak ada records payments / settlement / journal / earnings.
								{event.legacy_invoice_number && (
									<>
										{" "}
										Original invoice:{" "}
										<span className="tabular font-mono">
											{event.legacy_invoice_number}
										</span>
										.
									</>
								)}
							</p>
						</div>
					</div>
				)}
			</div>

			{/* === HERO RECAP === */}
			<ProjectHeroRecap
				projectId={event.project_id}
				clientName={event.client_name}
				channel={event.channel}
				eventCategory={event.event_category}
				eventCategoryLabel={categoryLabel}
				eventDate={event.event_date}
				startTime={event.start_time}
				endTime={event.end_time}
				sessionSegments={event.session_segments}
				venueName={event.venue_name}
				venueCity={event.venue_city ?? null}
				venueAddress={event.venue_address ?? null}
				packageName={
					pkg?.name
						? unitCount > 1
							? `${pkg.name} × ${unitCount} unit`
							: pkg.name
						: null
				}
				packageDurationHours={
					pkg?.duration_hours ? pkg.duration_hours + extraHours : null
				}
				frameSize={
					event.frame_size
						? (FRAME_SIZE_LABELS[event.frame_size] ?? event.frame_size)
						: null
				}
				backdropName={
					unitCount > 1 ? spotLines.join("\n") : (backdrop?.name ?? null)
				}
				includeFlashdiskPouch={event.include_flashdisk_pouch}
				crewNotes={event.crew_notes}
				crewAssignments={recapCrew}
				crewSlot={
					canManageCrew ? (
						<CrewSlotAssign
							projectId={event.project_id}
							eventId={event.id}
							assignments={crewAssignmentRows}
							availableCrew={assignableCrew}
							event={eventForWA}
							unitCount={unitCount}
						/>
					) : undefined
				}
				transportSlot={
					canManageCrew ? (
						<div className="mt-3 grid gap-3 *:mt-0 md:grid-cols-2 md:items-start">
							<EventTransportPlan
								eventId={event.id}
								projectId={event.project_id}
								initial={{
									mode:
										(event.transport_mode as "rental" | "online" | null) ??
										null,
									vehicle: event.transport_vehicle ?? null,
									rentalCost: event.transport_rental_cost ?? null,
									notaUrl: event.transport_nota_url ?? null,
									paidByOwnerId: ownerIdOfPayer(event.transport_paid_by),
									paidFromTitipan:
										paidFromAccountId(event.transport_paid_by) !== null,
									shareGroup: event.transport_share_group ?? null,
								}}
								owners={(ownerRows ?? []).map((o) => ({
									id: o.id as string,
									name:
										(o.nickname as string | null) || (o.full_name as string),
								}))}
								vehicles={(vehiclesData ?? []).map((v) => v.name as string)}
								titipan={titipanMobil}
								lastPrices={(lastRentals ?? []).map((r) => ({
									vehicle: (r.transport_vehicle as string | null) ?? null,
									cost: Number(r.transport_rental_cost),
								}))}
								locked={event.status === "completed"}
								sameDay={sameDayEvents.map((e) => ({
									id: e.id as string,
									name: (e.client_name as string | null) ?? "Event",
									time: e.start_time ? String(e.start_time).slice(0, 5) : null,
									group: (e.transport_share_group as string | null) ?? null,
									cost:
										e.transport_rental_cost == null
											? null
											: Number(e.transport_rental_cost),
								}))}
							/>
							{ujPanel && crewAssignments.length > 0 && (
								<UangJalanPanel
									eventId={event.id}
									projectId={event.project_id}
									crew={crewAssignmentRows.map((c) => ({
										user_id: c.user_id,
										name: c.user.full_name,
									}))}
									ledger={ujPanel.ledger}
									report={ujPanel.report}
									cashAccounts={filterEmoneyAccounts(
										ujPanel.cashAccounts,
										false,
									)}
									owners={ujPanel.owners}
									meId={me.profile.id}
									eventName={event.client_name ?? undefined}
									talangan={ujPanel.talangan}
									terpakaiRekap={ujPanel.terpakaiRekap}
									antre={ujPanel.antre}
									compact
								/>
							)}
							{ujPanel && (
								<div className="md:col-span-2">
									<EventExtraTransactions
										eventId={event.id}
										projectId={event.project_id}
										rows={ujPanel.extraTxnRows}
										queued={ujPanel.queuedEntries}
										cashAccounts={ujPanel.cashAccounts}
										owners={ujPanel.owners}
										uangJalan={ujPanel.sumberUangJalan.map((u) => ({
											...u,
											name:
												crewAssignmentRows.find((c) => c.user_id === u.user_id)
													?.user.full_name ?? "crew",
										}))}
										eventName={event.client_name ?? undefined}
										flat
										akunSaya={
											ujPanel.owners.some(
												(o) => o.id === me.profile.id && !o.rekTetra,
											)
												? `owner:${me.profile.id}`
												: null
										}
									/>
								</div>
							)}
						</div>
					) : undefined
				}
				grandTotal={event.grand_total ?? 0}
				totalPaid={event.total_paid ?? 0}
				remainingBalance={event.remaining_balance ?? 0}
				vendorCutAmount={vendorCutAmount}
				settlement={
					settlement
						? {
								revenue_net: settlement.revenue_net,
								hpp_total: settlement.hpp_total,
								opex_total: settlement.opex_total,
								net_profit: settlement.net_profit,
								margin_percentage: settlement.margin_percentage,
								is_loss: settlement.is_loss,
								is_compliment: Boolean(event.is_compliment),
								lain_net: preview?.ok
									? preview.data.extra.expenseTotal -
										preview.data.extra.incomeTotal
									: 0,
							}
						: null
				}
				canSettle={canSettle}
				equipmentCount={equipmentCount}
				rekapSubmitted={rekapSubmitted}
				driveFolderUrl={event.drive_folder_url ?? null}
			/>

			{health && (
				<EventHealth
					{...health}
					href={`/operations/${event.project_id}/rekap`}
					className="bg-card shadow-[var(--shadow-level-2)]"
				/>
			)}

			{/* === DATA MENYUSUL — paling atas, sebelum apa pun yang lain ===
			    Miskomunikasi 8 Agu 2026 terjadi karena "masih menyusul" cuma
			    terlihat di form edit. Di sini dia jadi hal pertama yang dibaca
			    siapa pun yang membuka event, lengkap dengan tombol memperbaiki. */}
			{missingInfo.length > 0 && (
				<div className="flex flex-wrap items-start gap-3 rounded-2xl border border-amber-500/40 bg-amber-500/10 p-4">
					<AlertTriangle
						className="mt-0.5 size-5 shrink-0 text-amber-600 dark:text-amber-500"
						aria-hidden
					/>
					<div className="min-w-0 flex-1 basis-56 space-y-1">
						<p className="text-[14px] font-semibold text-amber-900 dark:text-amber-200">
							Data event belum lengkap — {missingInfo.length} hal masih menyusul
						</p>
						<p className="text-[13px] text-amber-900/85 dark:text-amber-200/85">
							{missingInfo.join(" · ")}. Konfirmasi ke klien lalu lengkapi —
							desain tidak bisa di-ACC selama ukuran belum pasti, dan grup
							Telegram akan terus diingatkan tiap pagi.
						</p>
					</div>
					<div className="flex shrink-0 flex-wrap items-center gap-2">
						{penerimaData.length > 0 && (
							<FollowupButton
								jid={null}
								nomor={penerimaData[0].nomor}
								nama={event.client_name}
								alasan="kelengkapan data acara"
								deskripsi={`Hermes menyusun pesan WhatsApp untuk melengkapi: ${missingInfo.join(", ")}. Urutannya mengikuti yang paling dibutuhkan crew.`}
								eventId={event.id}
								pilihMode
								penerima={penerimaData}
								label="Minta data"
								latest={followupData}
								className={cn(
									buttonVariants({ variant: "outline", size: "sm" }),
									"border-amber-500/50 bg-card",
								)}
							/>
						)}
						<Link
							href={`/operations/${event.project_id}/edit`}
							className={cn(
								buttonVariants({ variant: "outline", size: "sm" }),
								"border-amber-500/50 bg-card",
							)}
						>
							Lengkapi sekarang
						</Link>
					</div>
				</div>
			)}

			{/* === DATA BERTENTANGAN — mis. paket 3 jam tapi jam 11.00–13.00 === */}
			{bertentangan.length > 0 && (
				<div className="flex flex-wrap items-start gap-3 rounded-2xl border border-red-500/40 bg-red-500/10 p-4">
					<AlertTriangle
						className="mt-0.5 size-5 shrink-0 text-red-600 dark:text-red-500"
						aria-hidden
					/>
					<div className="min-w-0 flex-1 basis-56 space-y-1">
						<p className="text-[14px] font-semibold text-red-900 dark:text-red-200">
							Jadwal tidak cocok — cek sebelum crew dikabari
						</p>
						<p className="text-[13px] text-red-900/85 dark:text-red-200/85">
							{bertentangan.join(" · ")}. Pastikan ke klien mana yang benar.
						</p>
					</div>
					{canEdit && (
						<Link
							href={`/operations/${event.project_id}/edit`}
							className={cn(
								buttonVariants({ variant: "outline", size: "sm" }),
								"shrink-0 border-red-500/50 bg-card",
							)}
						>
							Perbaiki jadwal
						</Link>
					)}
				</div>
			)}

			{/* === READINESS — terbuka hanya kalau masih ada yang belum siap === */}
			{readinessList && (
				<CollapsibleCard
					icon={<Sparkles className="size-4" aria-hidden strokeWidth={2} />}
					title="Kesiapan Event"
					subtitle={
						allReady
							? `Semua siap (${readinessList.length}/${readinessList.length})`
							: "Checklist menuju hari-H — pembayaran, crew, design, rekap."
					}
					defaultOpen={!allReady}
					bodyClassName="!p-0"
				>
					<EventReadinessCard {...readinessProps} />
				</CollapsibleCard>
			)}

			{/* === DETAIL CARDS (collapsible, default closed) === */}
			<div className="space-y-3">
				{/* Two independent columns — compact (no wasted width), and each
				    column flows on its own so opening a card never leaves a blank
				    beside a still-collapsed neighbour. */}
				<div className="grid items-start gap-3 md:grid-cols-2">
					<div className="space-y-3">
						<CollapsibleCard
							icon={<Phone className="size-4" aria-hidden strokeWidth={2} />}
							title="Klien & Acara"
							subtitle="Pemilik acara, pembooking, dan PIC di lokasi."
						>
							<dl className="space-y-2.5">
								<DetailRow label="Klien">
									{event.client_org ? (
										event.client_org
									) : isVendorEvent ? (
										<span className="text-muted-foreground">
											Tidak disebutkan vendor
										</span>
									) : (
										event.client_name
									)}
								</DetailRow>
								{event.event_title && (
									<DetailRow label="Nama acara">{event.event_title}</DetailRow>
								)}
								{event.klien_wa && (
									<DetailRow label="WA klien">
										<a
											href={waLink(event.klien_wa) ?? undefined}
											target="_blank"
											rel="noopener noreferrer"
											className="tabular text-[#0070f3] hover:underline"
										>
											{event.klien_wa}
										</a>
									</DetailRow>
								)}
								{instagram.length ? (
									<DetailRow label="Instagram">
										<span className="flex flex-wrap gap-x-3 gap-y-0.5">
											{instagram.map((h) => (
												<a
													key={h}
													href={instagramUrl(h)}
													target="_blank"
													rel="noopener noreferrer"
													className="text-[#0070f3] hover:underline"
												>
													@{h}
												</a>
											))}
										</span>
									</DetailRow>
								) : null}
								{event.client_email && (
									<DetailRow label="Email">
										<a
											href={`mailto:${event.client_email}`}
											className="inline-flex items-center gap-1 text-[#0070f3] hover:underline"
										>
											<Mail className="size-3" aria-hidden strokeWidth={2} />
											{event.client_email}
										</a>
									</DetailRow>
								)}
								<DetailRow
									label={bookerIsVendor ? "Pembooking (vendor)" : "Pembooking"}
								>
									<span className="block space-y-0.5">
										<span className="block">
											{bookerContact?.name || event.booker_name || "—"}
										</span>
										{bookerPhone && (
											<a
												href={waLink(bookerPhone) ?? undefined}
												target="_blank"
												rel="noopener noreferrer"
												className="tabular inline-flex items-center gap-1 text-[11.5px] text-[#0070f3] hover:underline"
											>
												{bookerPhone}
											</a>
										)}
									</span>
								</DetailRow>
								{(picDisplayName || picDisplayPhone) && (
									<DetailRow label="PIC Event">
										<span className="block space-y-0.5">
											{picDisplayName && (
												<span className="block font-medium text-foreground">
													{picDisplayName}
												</span>
											)}
											{picDisplayPhone && (
												<a
													href={waLink(picDisplayPhone) ?? undefined}
													target="_blank"
													rel="noopener noreferrer"
													className="tabular inline-flex items-center gap-1 text-[11.5px] text-[#0070f3] hover:underline"
												>
													{picDisplayPhone}
												</a>
											)}
											<span className="block text-[10.5px] text-muted-foreground">
												Crew kontak orang ini di hari H
											</span>
										</span>
									</DetailRow>
								)}
								{extraPics.map((p, i) => (
									<DetailRow
										// biome-ignore lint/suspicious/noArrayIndexKey: daftar statis dari DB
										key={i}
										label={
											extraPics.length > 1
												? `PIC Cadangan ${i + 1}`
												: "PIC Cadangan"
										}
									>
										<span className="block space-y-0.5">
											{p.name && (
												<span className="block font-medium text-foreground">
													{p.name}
												</span>
											)}
											{p.wa && (
												<a
													href={waLink(p.wa) ?? undefined}
													target="_blank"
													rel="noopener noreferrer"
													className="tabular inline-flex items-center gap-1 text-[11.5px] text-[#0070f3] hover:underline"
												>
													{p.wa}
												</a>
											)}
										</span>
									</DetailRow>
								))}
							</dl>
						</CollapsibleCard>

						{isVendorEvent && (
							<CollapsibleCard
								icon={
									<Handshake className="size-4" aria-hidden strokeWidth={2} />
								}
								title="Vendor (WO/EO)"
								subtitle={event.vendor_name ?? "Vendor yang membawa acara"}
							>
								<dl className="space-y-2.5">
									<DetailRow label="Vendor">
										{event.vendor_name ?? "—"}
									</DetailRow>
									<DetailRow label="PIC vendor">
										<span className="block space-y-0.5">
											<span className="block">
												{event.vendor_pic_name ?? "—"}
											</span>
											{event.vendor_contact && (
												<a
													href={waLink(event.vendor_contact) ?? undefined}
													target="_blank"
													rel="noopener noreferrer"
													className="tabular inline-flex items-center gap-1 text-[11.5px] text-[#0070f3] hover:underline"
												>
													{event.vendor_contact}
												</a>
											)}
										</span>
									</DetailRow>
									<DetailRow
										label={
											event.vendor_commission_mode === "upfront_cut"
												? "Potongan langsung"
												: "Komisi vendor"
										}
									>
										<span className="tabular">
											{formatRupiah(event.vendor_commission_amount ?? 0)}
										</span>
									</DetailRow>
									<DetailRow label="Invoice ke">
										{event.bill_to_mode === "vendor"
											? `Vendor (${event.vendor_name ?? "—"})`
											: "Klien langsung"}
									</DetailRow>
								</dl>
							</CollapsibleCard>
						)}
						<CollapsibleCard
							icon={
								<Building2 className="size-4" aria-hidden strokeWidth={2} />
							}
							title="Lokasi"
							subtitle={event.venue_name}
						>
							<dl className="space-y-2.5">
								<DetailRow label="Venue">{event.venue_name}</DetailRow>
								<DetailRow label="Alamat">
									{event.venue_address ?? "—"}
								</DetailRow>
								<DetailRow label="Kota">{event.venue_city ?? "—"}</DetailRow>
								<DetailRow label="Provinsi">
									{event.venue_province ?? "—"}
								</DetailRow>
								{/* Link maps ikut terkirim ke crew lewat WA — owner harus bisa
								    melihat ada/tidaknya dari sini, bukan cuma dari form edit. */}
								<DetailRow label="Google Maps">
									{event.google_maps_url ? (
										<a
											href={event.google_maps_url}
											target="_blank"
											rel="noopener noreferrer"
											className="text-primary underline underline-offset-2"
										>
											Buka di Maps
										</a>
									) : (
										<span className="text-muted-foreground">— belum diisi</span>
									)}
								</DetailRow>
							</dl>
						</CollapsibleCard>
					</div>
					<div className="space-y-3">
						<CollapsibleCard
							icon={<FileText className="size-4" aria-hidden strokeWidth={2} />}
							title="Paket & layanan"
							subtitle={
								pkg
									? `${withUnits(pkg.name, unitCount)} · ${pkg.duration_hours}j`
									: "Custom / belum dipilih"
							}
						>
							<dl className="space-y-2.5">
								<DetailRow label="Service">
									{SERVICE_TYPE_LABELS[event.service_type] ??
										event.service_type}
								</DetailRow>
								<DetailRow label="Frame">
									{event.frame_size ? (
										(FRAME_SIZE_LABELS[event.frame_size] ?? event.frame_size)
									) : (
										<span className="text-muted-foreground">
											— belum dipilih
										</span>
									)}
								</DetailRow>
								<DetailRow label="Package">
									{pkg ? (
										<span>
											{pkg.name}
											<span className="tabular text-muted-foreground">
												{" · "}
												{pkg.duration_hours}j · {formatRupiah(pkg.base_price)}
											</span>
										</span>
									) : (
										<span className="text-muted-foreground">
											Custom / belum dipilih
										</span>
									)}
								</DetailRow>
								<DetailRow label="Backdrop">
									{(() => {
										if (!backdrop)
											return (
												<span className="text-muted-foreground">
													— belum dipilih
												</span>
											);
										const markup = event.vendor_decor_markup ?? 0;
										return (
											<span>
												{backdrop.name}
												{backdrop.type === "rental_owned" &&
													backdrop.rental_price > 0 && (
														<span className="tabular text-muted-foreground">
															{" · "}
															sewa {formatRupiah(backdrop.rental_price)}
														</span>
													)}
												{backdrop.type === "vendor_decor" && markup > 0 && (
													<span className="tabular text-muted-foreground">
														{" · "}
														markup {formatRupiah(markup)}
													</span>
												)}
											</span>
										);
									})()}
								</DetailRow>
								<DetailRow label="Flashdisk">
									{event.include_flashdisk_pouch ? (
										<span className="font-medium text-emerald-700 dark:text-emerald-400">
											Termasuk Flashdisk Pouch
										</span>
									) : (
										<span className="text-muted-foreground">
											Tidak termasuk
										</span>
									)}
								</DetailRow>
							</dl>
						</CollapsibleCard>

						<CollapsibleCard
							icon={<Wallet className="size-4" aria-hidden strokeWidth={2} />}
							title="Rincian harga"
							subtitle={`Total ${formatRupiah(event.grand_total ?? 0)} · Sisa ${formatRupiah(event.remaining_balance ?? 0)}`}
							actions={
								<Link
									href={`/operations/${event.project_id}/payments`}
									className={headerActionCls}
								>
									Kelola pembayaran
								</Link>
							}
						>
							<dl className="space-y-2.5">
								<DetailRow label="Harga paket" align="right">
									<span className="tabular text-muted-foreground">
										{event.base_price ? formatRupiah(event.base_price) : "—"}
									</span>
								</DetailRow>
								<DetailRow label="Add-on" align="right">
									<span className="tabular text-muted-foreground">
										{event.addons_total
											? formatRupiah(event.addons_total)
											: "—"}
									</span>
								</DetailRow>
								<DetailRow label="Diskon" align="right">
									<span className="tabular text-muted-foreground">
										{event.discount_amount
											? `−${formatRupiah(event.discount_amount)}`
											: "—"}
									</span>
								</DetailRow>
								<DetailRow label="Gross-up PPh" align="right">
									<span className="tabular text-muted-foreground">
										{event.gross_up_pph_amount
											? formatRupiah(event.gross_up_pph_amount)
											: "—"}
									</span>
								</DetailRow>
								<div className="border-t border-border-subtle pt-2.5">
									<DetailRow label="Total tagihan" strong align="right">
										<span className="tabular font-semibold text-foreground">
											{event.grand_total
												? formatRupiah(event.grand_total)
												: "—"}
										</span>
									</DetailRow>
								</div>
								{vendorCutAmount > 0 && (
									<>
										<DetailRow label="Potongan vendor" align="right">
											<span className="tabular text-rose-600 dark:text-rose-400">
												−{formatRupiah(vendorCutAmount)}
											</span>
										</DetailRow>
										<DetailRow label="Tetra terima" strong align="right">
											<span className="tabular font-semibold text-emerald-700 dark:text-emerald-400">
												{formatRupiah(billableTotal)}
											</span>
										</DetailRow>
									</>
								)}
								<DetailRow label="Sudah dibayar" align="right">
									<span className="tabular text-emerald-700 dark:text-emerald-400">
										{event.total_paid ? formatRupiah(event.total_paid) : "—"}
									</span>
								</DetailRow>
								<DetailRow label="Sisa tagihan" strong align="right">
									<span
										className={cn(
											"tabular font-semibold",
											(event.remaining_balance ?? 0) > 0
												? "text-rose-600 dark:text-rose-400"
												: "text-foreground",
										)}
									>
										{event.remaining_balance
											? formatRupiah(event.remaining_balance)
											: "—"}
									</span>
								</DetailRow>
								<DetailRow label="Status" align="right">
									<PaymentStatusBadge status={event.payment_status} />
								</DetailRow>
							</dl>
						</CollapsibleCard>
					</div>
				</div>

				{eventAddons.length > 0 && (
					<CollapsibleCard
						icon={<Sparkles className="size-4" aria-hidden strokeWidth={2} />}
						title="Add-ons"
						subtitle={`${eventAddons.length} item${eventAddons.length === 1 ? "" : "s"}`}
						className="md:col-span-2"
					>
						<ul className="divide-y divide-border-subtle">
							{eventAddons.map((row, idx) => {
								const addon = Array.isArray(row.addon)
									? row.addon[0]
									: row.addon;
								return (
									<li
										key={`${addon?.name ?? "addon"}-${idx}`}
										className="flex items-baseline justify-between gap-3 py-2.5 first:pt-0 last:pb-0"
									>
										<div className="min-w-0 flex-1">
											<div className="truncate text-[13px] font-semibold text-foreground">
												{addon?.name ?? "—"}
											</div>
											<div className="text-[11.5px] text-muted-foreground">
												{addon ? addonQty(row.quantity, addon) || "1×" : ""}
											</div>
										</div>
										<span className="tabular text-[13px] font-medium">
											{formatRupiah(row.total_price)}
										</span>
									</li>
								);
							})}
						</ul>
					</CollapsibleCard>
				)}

				{eventBonuses.length > 0 && (
					<CollapsibleCard
						icon={<Sparkles className="size-4" aria-hidden strokeWidth={2} />}
						title="Bonus untuk Klien"
						subtitle="Item gratis (internal). Crew harus kasih saat acara."
						className="md:col-span-2"
					>
						<div className="space-y-2">
							{eventBonuses.map((row, idx) => {
								const addon = Array.isArray(row.addon)
									? row.addon[0]
									: row.addon;
								return (
									<div
										key={`${addon?.name ?? "bonus"}-${idx}`}
										className="rounded-md border border-dashed border-emerald-500/30 bg-emerald-500/5 p-3"
									>
										<div className="flex items-baseline justify-between gap-3">
											<div className="min-w-0 flex-1">
												<div className="truncate text-[13px] font-semibold text-foreground">
													{addon?.name ?? "—"}
												</div>
												<div className="text-[11.5px] text-muted-foreground">
													{addon
														? addonQty(row.quantity, addon, true) || "1×"
														: ""}
												</div>
											</div>
											<span className="rounded-full bg-emerald-500/10 px-2 py-0.5 text-[10.5px] font-medium uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
												Gratis
											</span>
										</div>
										{row.notes && (
											<p className="mt-1.5 text-[11.5px] italic text-muted-foreground">
												"{row.notes}"
											</p>
										)}
									</div>
								);
							})}
						</div>
					</CollapsibleCard>
				)}

				{event.crew_notes && (
					<CollapsibleCard
						icon={<FileText className="size-4" aria-hidden strokeWidth={2} />}
						title="Catatan untuk Crew"
						subtitle="Briefing dari owner ke crew."
						className="md:col-span-2"
					>
						<p className="whitespace-pre-wrap text-[13px] leading-relaxed text-foreground">
							{event.crew_notes}
						</p>
					</CollapsibleCard>
				)}

				{settlement && (
					<CollapsibleCard
						icon={<Wallet className="size-4" aria-hidden strokeWidth={2} />}
						title="Settlement Detail"
						subtitle={`Ditutup ${formatDateID(settlement.closed_at)} · ${
							event.is_compliment
								? "COMPLIMENT"
								: settlement.is_loss
									? "RUGI"
									: "PROFIT"
						} ${settlement.margin_percentage}%`}
						className="md:col-span-2"
					>
						<div className="grid gap-5 sm:grid-cols-2">
							<dl className="space-y-2">
								<SettlementRow
									label="Revenue Net"
									value={formatRupiah(settlement.revenue_net)}
								/>
								<SettlementRow
									label="HPP"
									value={`−${formatRupiah(settlement.hpp_total)}`}
								/>
								<SettlementRow
									label="OpEx"
									value={`−${formatRupiah(settlement.opex_total)}`}
								/>
								<SettlementRow
									label="Total Biaya"
									value={`−${formatRupiah(settlement.total_biaya)}`}
								/>
								<div className="flex items-baseline justify-between border-t border-border-subtle pt-2.5">
									<dt className="text-[13px] font-semibold text-foreground">
										Net Profit
									</dt>
									<dd
										className={cn(
											"tabular text-[13.5px] font-semibold",
											settlement.is_loss && !event.is_compliment
												? "text-rose-600 dark:text-rose-400"
												: event.is_compliment
													? "text-foreground"
													: "text-emerald-700 dark:text-emerald-400",
										)}
									>
										{formatRupiah(settlement.net_profit)}
									</dd>
								</div>
							</dl>

							{!settlement.is_loss && (
								<dl className="space-y-2">
									<SettlementRow
										label="Sinking Funds"
										value={formatRupiah(settlement.sinking_total)}
									/>
									<SettlementRow
										label={`Owner Pool (× ${formatRupiah(
											settlement.owner_pool_per_person,
										)})`}
										value={formatRupiah(settlement.owner_pool_total)}
									/>
									<div className="flex items-baseline justify-between border-t border-border-subtle pt-2.5">
										<dt className="text-[13px] font-semibold text-foreground">
											Operating Cash
										</dt>
										<dd className="tabular text-[13.5px] font-semibold text-foreground">
											{formatRupiah(settlement.operating_cash_kept)}
										</dd>
									</div>
								</dl>
							)}
						</div>
					</CollapsibleCard>
				)}
			</div>

			{/* === DRIVE + DESIGN (always visible — have inline actions) === */}
			<div className="grid gap-3 md:grid-cols-2">
				{/* Folder sudah ada → tautannya cukup di kaki kartu Recap (dulu tampil
				    dua kali). Kartu ini hanya muncul untuk MEMBUAT folder. */}
				{!event.drive_folder_url && (
					<EventDriveCard
						projectId={event.project_id}
						folderUrl={null}
						folderCreatedAt={null}
						canEdit={canEdit}
						driveConfigured={driveStatus.configured}
						driveConfigMissing={driveStatus.missing}
					/>
				)}

				<DesignCard
					eventId={event.id}
					projectId={event.project_id}
					frames={designFrames}
					briefAt={event.design_brief_at}
					designStatus={(event.design_status ?? "belum") as DesignStatus}
					canEdit={canEdit}
				/>
				{canEdit && (
					<ClientDashboardCard
						eventId={event.id}
						link={portalCode ? portalUrl(portalCode) : null}
						previewLink={portalCode ? previewUrl(portalCode) : null}
						defaultName={event.client_name ?? ""}
						defaultPhone={event.client_wa ?? ""}
						vendor={
							event.channel === "vendor"
								? {
										name: event.vendor_pic_name || event.vendor_name || "",
										phone: event.vendor_contact ?? "",
										payer: payerFromCommissionMode(
											event.vendor_commission_mode,
										),
										people: vendorPeople?.people ?? [],
										invited: vendorPeople?.invited ?? [],
									}
								: null
						}
					/>
				)}
			</div>

			{/* === ACTIVITY FEED (collapsible, default closed) === */}
			<CollapsibleCard
				icon={<Activity className="size-4" aria-hidden strokeWidth={2} />}
				title="Riwayat"
				subtitle="Perubahan status, pembayaran, dan data acara."
				bodyClassName="!p-0"
			>
				<EventActivityFeed eventId={event.id} />
			</CollapsibleCard>
		</Container>
	);
}

function SettlementRow({ label, value }: { label: string; value: string }) {
	return (
		<div className="flex items-baseline justify-between gap-3">
			<dt
				className={cn(
					"text-[12px] text-muted-foreground",
					/\d/.test(label) && "tabular",
				)}
			>
				{label}
			</dt>
			<dd className="tabular text-[13px] text-foreground">{value}</dd>
		</div>
	);
}

function DetailRow({
	label,
	children,
	strong = false,
	align = "left",
}: {
	label: string;
	children: React.ReactNode;
	strong?: boolean;
	/** Value alignment — left for text (default), right for money columns. */
	align?: "left" | "right";
}) {
	return (
		<div className="grid grid-cols-[7rem_1fr] items-baseline gap-4">
			<dt className="eyebrow pt-px leading-snug">{label}</dt>
			<dd
				className={cn(
					"min-w-0 text-[13px] leading-snug",
					align === "right" ? "text-right" : "text-left",
					strong ? "font-semibold text-foreground" : "text-foreground",
				)}
			>
				{children}
			</dd>
		</div>
	);
}

const one = <T,>(a: T | T[] | null): T | null =>
	Array.isArray(a) ? (a[0] ?? null) : a;
