import type {
	AddonOption,
	BackdropOption,
	EventTypeOption,
	PackageOption,
	RelasiOption,
	VendorOption,
} from "@/components/booking/booking-form";
import { BookingFormDraft } from "@/components/booking/booking-form-draft";
import {
	type SourceDocOption,
	SourceDocPicker,
} from "@/components/booking/source-doc-picker";
import { Container } from "@/components/layout/container";
import { PageHeader } from "@/components/operations/_shared/page-header";
import { createBooking } from "@/lib/actions/bookings";
import { getCurrentUser } from "@/lib/auth/get-user";
import type { InboxRow } from "@/lib/booking-inbox/core";
import {
	inboxToBookingDefaults,
	mergeDocAndInbox,
} from "@/lib/booking-inbox/defaults";
import { fetchGuestCards } from "@/lib/booth-sync";
import { loadTemplateOptions } from "@/lib/design/frame-design-server";
import { frameDesignFromBot } from "@/lib/design/frame-form";
import {
	quotationToBookingDefaults,
	TRANSPORT_ADDON_NAME,
} from "@/lib/documents/booking-defaults";
import { loadDocument } from "@/lib/documents/load";
import { computeTotals } from "@/lib/documents/totals";
import { parseGrossUpRate } from "@/lib/documents/types";
import {
	fetchSalesCandidates,
	fetchVendorCandidates,
	fetchVenueCandidates,
} from "@/lib/events/booking-candidates";
import { createClient } from "@/lib/supabase/server";

export default async function NewBookingPage({
	searchParams,
}: {
	searchParams: Promise<{
		fromQuotation?: string;
		fromInvoice?: string;
		fromInbox?: string;
	}>;
}) {
	const { fromQuotation, fromInvoice, fromInbox } = await searchParams;
	const supabase = await createClient();
	const [
		{ data: packages },
		{ data: addons },
		{ data: backdrops },
		{ data: eventTypes },
		relasiCandidates,
		vendorOptions,
		venueOptions,
		{ data: grossupConfig },
		frameTemplates,
	] = await Promise.all([
		supabase
			.from("packages")
			.select("id, name, category, frame_size, duration_hours, base_price")
			.eq("is_active", true)
			.is("deleted_at", null)
			.order("category", { ascending: true })
			.order("base_price", { ascending: true }),
		supabase
			.from("addons")
			.select(
				"id, name, category, unit, price, addon_group, max_guests, print_size",
			)
			.eq("is_active", true)
			.is("deleted_at", null)
			.order("category", { ascending: true })
			.order("price", { ascending: true }),
		supabase
			.from("backdrops")
			.select("id, code, name, type, rental_price")
			.eq("is_active", true)
			.order("display_order", { ascending: true }),
		supabase
			.from("event_types")
			.select("code, label")
			.eq("is_active", true)
			.order("display_order", { ascending: true }),
		// Sales/relasi + vendor master — keduanya diurutkan dari yang paling
		// sering dipakai (lihat src/lib/events/booking-candidates.ts), bukan
		// abjad, supaya nama yang tiap minggu dipakai ada di paling atas.
		fetchSalesCandidates(supabase),
		fetchVendorCandidates(supabase),
		fetchVenueCandidates(supabase),
		// Tarif gross-up PPh (config; cadangan GROSS_UP_RATE_DEFAULT)
		supabase
			.from("system_config")
			.select("value")
			.eq("key", "tax.default_grossup_rate_pct")
			.maybeSingle(),
		loadTemplateOptions(),
	]);

	const grossupRate = parseGrossUpRate(grossupConfig?.value);

	// Isi dari dokumen: invoice DP (ditautkan ke event) atau quotation yang
	// di-deal (invoice baru dari isinya). Lihat createBooking.
	const sourceId = fromInvoice ?? fromQuotation ?? null;
	const sourceDoc = sourceId ? await loadDocument(sourceId) : null;
	const validSource =
		sourceDoc &&
		sourceDoc.status !== "void" &&
		((sourceDoc.doc_type === "invoice" && !sourceDoc.event_id) ||
			sourceDoc.doc_type === "quotation")
			? sourceDoc
			: null;
	// Booking Masuk dari bot WA (klien sudah DP). Item yang sudah jadi event /
	// dibatalkan tidak dipakai lagi — mencegah event dobel.
	const { data: inboxRaw } = fromInbox
		? await supabase
				.from("booking_inbox")
				.select("*")
				.eq("id", fromInbox)
				.in("status", ["baru", "diproses"])
				.maybeSingle()
		: { data: null };
	// Kartu yang ditempel ke booking web terbuka (kode_web) tidak boleh jadi event dari sini: DP-nya
	// diputuskan lewat Terima DP di kartu web, yang membuat event dan menandai kartu ini.
	const webTerbuka = (inboxRaw as InboxRow | null)?.client_booking_id
		? await supabase
				.from("client_bookings")
				.select("id")
				.eq("id", (inboxRaw as InboxRow).client_booking_id as string)
				.in("status", ["draft", "menunggu_konfirmasi"])
				.is("event_id", null)
				.maybeSingle()
				.then((r) => Boolean(r.data))
		: false;
	const inboxItem = webTerbuka ? null : (inboxRaw as InboxRow | null);

	const docDefaults = validSource
		? quotationToBookingDefaults(
				validSource,
				(packages ?? []) as PackageOption[],
				(addons ?? []).find((a) => a.name === TRANSPORT_ADDON_NAME)?.id as
					| string
					| undefined,
			)
		: undefined;
	// Desain frame dari chat (DR-088) → bagian Desain frame, bukan catatan crew.
	const inboxFrame = inboxItem
		? frameDesignFromBot(inboxItem.data ?? {}, frameTemplates)
		: null;
	const inboxDefaults = inboxItem
		? inboxToBookingDefaults(
				inboxItem,
				(packages ?? []) as PackageOption[],
				(backdrops ?? []) as BackdropOption[],
				(addons ?? []).map((a) => ({
					id: a.id as string,
					name: a.name as string,
					price: Number(a.price),
				})),
				{ frameDiDesain: Boolean(inboxFrame?.design) },
			)
		: undefined;
	// Dokumen + Booking Masuk sekaligus → gabungan (harga dari dokumen, jam/PIC
	// dari chat). Booking dari bot WA = direct lewat nomor WA Tetra yang
	// dipegang owner → sales default = owner yang membuat event (Rama 19 Nov).
	const merged =
		docDefaults && inboxDefaults
			? mergeDocAndInbox(docDefaults, inboxDefaults)
			: (docDefaults ?? inboxDefaults);
	// Dokumen yang disepakati memuat add-on cetak banner → backdrop Cetak Banner
	// (kalau belum ditentukan). Kasus Yessi: jatuh ke "Dari Klien".
	if (merged && !merged.backdrop_id) {
		const bannerAddon = (addons ?? []).find((a) =>
			/banner/i.test(a.name as string),
		);
		const bannerBg = (backdrops ?? []).find(
			(b) => b.code === "BG-CETAK-BANNER",
		);
		if (
			bannerAddon &&
			bannerBg &&
			merged.addons?.some((a) => a.addon_id === bannerAddon.id)
		)
			merged.backdrop_id = bannerBg.id as string;
	}
	const me = inboxItem ? await getCurrentUser() : null;
	const sourceDefaults =
		merged && me && merged.channel === "direct" && !merged.sales_user_id
			? {
					...merged,
					sales_user_id: me.profile.id,
					direct_sales_commission: 100_000,
				}
			: merged;

	// Pilihan dokumen yang belum punya event: invoice DP & quotation terbuka.
	const { data: openDocs } =
		validSource || inboxItem
			? { data: [] }
			: await supabase
					.from("documents")
					.select("id, doc_type, doc_number, client, event_info")
					.is("event_id", null)
					// Invoice tambahan punya event asal — bukan invoice DP.
					.is("tambahan_event_id", null)
					.in("doc_type", ["invoice", "quotation"])
					.not("status", "in", "(void,accepted,rejected)")
					.order("created_at", { ascending: false })
					.limit(50);
	const sourceOptions: SourceDocOption[] = (openDocs ?? []).map((d) => ({
		id: d.id as string,
		doc_type: d.doc_type as "invoice" | "quotation",
		doc_number: d.doc_number as string,
		client_name: ((d.client as { name?: string }) ?? {}).name ?? "",
		event_date: ((d.event_info as { date?: string }) ?? {}).date ?? null,
	}));

	return (
		<Container size="xl" className="space-y-3">
			<PageHeader
				title="New Booking"
				backHref="/operations"
				backLabel="Operations"
				description="Booking baru disimpan sebagai draft. Lu bisa lengkapi detail crew dan DP setelah save."
			/>
			{validSource ? (
				<div className="rounded-2xl border border-emerald-300 bg-emerald-50 px-4 py-3 text-[13px] text-emerald-900">
					Diisi dari{" "}
					{validSource.doc_type === "invoice" ? "invoice" : "quotation"}{" "}
					<span className="font-semibold">{validSource.doc_number}</span>.{" "}
					{inboxItem
						? "Harga, paket & add-on dari dokumen; jam/sesi, PIC & catatan dari Booking Masuk bot WA. "
						: ""}
					{validSource.doc_type === "invoice"
						? "Lengkapi yang kurang lalu simpan — invoice ini akan tertaut ke event (nomor tetap)."
						: "Lengkapi yang kurang lalu simpan — invoice dibuat otomatis dari quotation ini."}
				</div>
			) : inboxItem ? (
				<div className="rounded-2xl border border-emerald-300 bg-emerald-50 px-4 py-3 text-[13px] text-emerald-900">
					Diisi dari <span className="font-semibold">Booking Masuk</span> bot WA
					({inboxItem.client_name ?? inboxItem.client_wa ?? "klien"}). Cek ulang
					semua isian — terutama paket, jam & backdrop — lalu simpan. Detail
					yang tak punya kolom ada di Catatan Crew.
					{inboxFrame?.peringatan ? (
						<p className="mt-1 font-medium text-amber-800">
							{inboxFrame.peringatan}
						</p>
					) : null}
				</div>
			) : (
				<SourceDocPicker options={sourceOptions} />
			)}
			<div>
				<BookingFormDraft
					draftKey={`booking-baru:${fromInvoice ?? fromQuotation ?? fromInbox ?? "kosong"}`}
					action={createBooking}
					defaults={sourceDefaults}
					frameTemplates={frameTemplates}
					frameDesign={
						inboxFrame?.design ? { ...inboxFrame.design, locked: false } : null
					}
					sourceQuotationId={
						validSource?.doc_type === "quotation" ? validSource.id : undefined
					}
					sourceInvoiceId={
						validSource?.doc_type === "invoice" ? validSource.id : undefined
					}
					sourceInboxId={inboxItem?.id}
					sourceDoc={
						validSource
							? {
									number: validSource.doc_number ?? "dokumen asal",
									total: computeTotals(
										validSource.items,
										validSource.discount,
										{
											enabled: validSource.gross_up_enabled,
											ratePct: Number(validSource.gross_up_rate),
										},
									).total,
								}
							: undefined
					}
					packages={(packages ?? []) as PackageOption[]}
					addons={(addons ?? []) as AddonOption[]}
					guestCards={await fetchGuestCards()}
					backdrops={(backdrops ?? []) as BackdropOption[]}
					eventTypes={(eventTypes ?? []) as EventTypeOption[]}
					relasiOptions={
						relasiCandidates.map((u) => ({
							id: u.id,
							full_name: u.full_name,
							role: u.role,
						})) as RelasiOption[]
					}
					vendorOptions={vendorOptions as VendorOption[]}
					venueOptions={venueOptions}
					grossupRate={grossupRate}
				/>
			</div>
		</Container>
	);
}
