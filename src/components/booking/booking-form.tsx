"use client";

import {
	AlertTriangle,
	Check,
	CheckCircle2,
	Gift,
	HelpCircle,
	Loader2,
	MapPin,
	Minus,
	Plus,
	Sparkles,
	Users,
	X,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { useActionState, useEffect, useMemo, useRef, useState } from "react";
import type { NavItem } from "@/components/booking/_shared/section-nav";
import { SectionCard } from "@/components/operations/_shared/section-card";
import { SummaryRail } from "@/components/operations/_shared/summary-rail";
import { Badge } from "@/components/ui/badge";
import { Combobox, type ComboboxOption } from "@/components/ui/combobox";
import { DatePicker } from "@/components/ui/date-picker";
import { MoneyInput } from "@/components/ui/form-fields";
import Link from "@/components/ui/intent-link";
import { RichTextarea } from "@/components/ui/rich-textarea";
import { RupiahInput } from "@/components/ui/rupiah-input";
import { Switch } from "@/components/ui/switch";
import { TimePicker } from "@/components/ui/time-picker";
import { toast } from "@/components/ui/toaster";
import {
	Tooltip,
	TooltipContent,
	TooltipProvider,
	TooltipTrigger,
} from "@/components/ui/tooltip";
import type { BookingFormState, BookingInput } from "@/lib/actions/bookings";
import {
	BRIEF_KEYS,
	type BriefKey,
	FRAME_MODE_LABEL,
	FRAME_MODES,
	type FrameDesign,
	type FrameDesignDefaults,
	type FrameMode,
	type TemplateOption,
} from "@/lib/design/frame-form";
import { clearDraft, saveDraft } from "@/lib/crew/recap-draft-storage";
import { GROSS_UP_RATE_DEFAULT } from "@/lib/documents/types";
import { bonusPerPcs } from "@/lib/events/addon-label";
import { extraHoursOf } from "@/lib/events/extra-hours";
import { type ExtraPic, parseExtraPics } from "@/lib/events/extra-pics";
import {
	durationOptions,
	packageFitsFrame,
	resolvePackage,
	serviceNeedsFrame,
	swapPackageFrame,
} from "@/lib/events/frame-package";
import { isFlashdiskAddon, SOUVENIR_DEFAULT } from "@/lib/events/souvenir";
import { INFO_MENYUSUL, type InfoMenyusulKey } from "@/lib/events/tbc";
import {
	ADDON_CATEGORY_LABELS,
	CHANNEL_TYPE_LABELS,
	FRAME_SIZE_LABELS,
	formatDateID,
	formatRupiah,
	SERVICE_TYPE_LABELS,
	venueWithRoom,
} from "@/lib/format";
import {
	looksLikeFullAddress,
	parseIndonesianAddress,
} from "@/lib/geo/parse-address";
import {
	addonMax,
	addonRuleError,
	LAYOUT_POLAROID_MINGLE,
	noBackdrop,
	type PublicAddonRow,
	pickAddon,
	settleAddons,
} from "@/lib/portal/core";
import {
	activeMinutes,
	formatDuration,
	hasBreak,
	minutesToTime,
	parseSegments,
	type Segment,
	segmentGaps,
	segmentsEnvelope,
	timeToMinutes,
	validateSegments,
} from "@/lib/schedule/segments";
import { cn } from "@/lib/utils";

/** URL yang benar-benar berasal dari Google Maps (share link atau halaman peta). */
function isGoogleMapsUrl(value: string): boolean {
	return /^https?:\/\/(maps\.app\.goo\.gl|goo\.gl\/maps|(www\.)?google\.[a-z.]+\/maps)/i.test(
		value.trim(),
	);
}

const CHANNEL_OPTIONS = Object.entries(CHANNEL_TYPE_LABELS);

const FIELD_LABELS: Record<string, string> = {
	due_date: "Tenggat pelunasan",
	channel: "Sales Channel",
	client_name: "Nama Klien",
	client_wa: "WA Pembooking",
	client_email: "Email Klien",
	client_instagram: "Instagram klien",
	photo_consent: "Foto boleh ditampilkan",
	klien_wa: "WA kontak klien",
	klien_name: "Nama kontak klien",
	venue_room: "Ruangan / ballroom",
	service_type: "Jenis layanan",
	package_id: "Paket",
	frame_size: "Ukuran cetak",
	event_category: "Tipe Acara",
	event_date: "Tanggal acara",
	setup_time: "Waktu Setup",
	start_time: "Waktu Mulai",
	end_time: "Waktu Selesai",
	booker_name: "Nama Pembooking",
	venue_name: "Nama Venue",
	venue_address: "Alamat",
	venue_city: "Kota / Kabupaten",
	venue_province: "Provinsi",
	google_maps_url: "Google Maps URL",
	vendor_name: "Nama Vendor",
	vendor_pic_name: "Nama PIC Vendor",
	vendor_contact: "WA / Kontak Vendor",
	vendor_commission_mode: "Skema Komisi Vendor",
	vendor_commission_value_type: "Tipe Nilai Komisi",
	vendor_commission_value: "Nilai Komisi Vendor",
	vendor_commission_rate: "Komisi Vendor (%)",
	vendor_commission_amount: "Komisi Vendor (Rp)",
	referrer_user_id: "Relasi (User)",
	referrer_type: "Tipe Relasi",
	referrer_commission: "Komisi Relasi",
	pic_name: "Nama PIC di Lokasi",
	pic_wa: "WA PIC di Lokasi",
	backdrop_id: "Backdrop",
	vendor_decor_markup: "Markup Vendor Decor",
	base_price: "Harga paket",
	discount_amount: "Discount",
	gross_up_pph_amount: "Gross-up PPh",
	discount_type: "Tipe Diskon",
	crew_notes: "Catatan Crew",
};
const SERVICE_TYPE_OPTIONS = Object.entries(SERVICE_TYPE_LABELS);

/** Add-on Guest Cam tampil di bloknya sendiri, bukan di daftar per kategori. */
const GUEST_GROUPS = new Set([
	"guest_cam",
	"guest_print",
	"guest_print_100",
	"print_station",
	"print_station_extend",
	"guest_cam_extra",
]);
const pill = (on: boolean) =>
	`h-11 sm:h-9 rounded-full border px-4 text-[13px] font-medium transition-colors ${
		on
			? "border-transparent bg-foreground text-background"
			: "border-border-default bg-card hover:bg-secondary"
	}`;
const FRAME_SIZE_OPTIONS = Object.entries(FRAME_SIZE_LABELS);

type Action = (
	prev: BookingFormState,
	formData: FormData,
) => Promise<BookingFormState>;

export type PackageOption = {
	id: string;
	name: string;
	category: string;
	frame_size: string;
	duration_hours: number;
	base_price: number;
};

export type AddonOption = {
	id: string;
	name: string;
	category: string;
	unit: string;
	price: number;
	addon_group?: string | null;
	max_guests?: number | null;
	print_size?: string | null;
};

export type BackdropOption = {
	id: string;
	code: string;
	name: string;
	type:
		| "basic_included"
		| "rental_owned"
		| "vendor_decor"
		| "client_provided"
		| "cetak_banner";
	rental_price: number;
};

export type EventTypeOption = {
	code: string;
	label: string;
};

export type RelasiOption = {
	id: string;
	full_name: string;
	role: string;
};

/** Satu venue di master — pilihan di form + sumber auto-isi turunannya. */
export type VenueOption = {
	name: string;
	address: string | null;
	city: string | null;
	province: string | null;
	google_maps_url: string | null;
};

export type VendorOption = {
	name: string;
	pic_name: string | null;
	contact: string | null;
	/** PIC yang pernah dipakai vendor ini (master + riwayat), terbaru dulu. */
	pics?: Array<{ name: string; contact: string | null }>;
	/** Commission scheme from vendor master. Auto-fills booking form
	 * when an existing vendor is picked. Free-text new vendors send null. */
	commission_mode?: "commission" | "upfront_cut" | null;
	commission_value_type?: "percent" | "flat" | null;
	commission_value?: number | null;
	/** Legacy: percent rate (deprecated, prefer commission_value above). */
	commission_rate?: number | null;
};

export type AddonSelection = {
	addon_id: string;
	quantity: number;
	/** Harga kesepakatan (quotation / banner ukuran lain). Kosong = harga master. */
	unit_price?: number;
};
export type BonusSelection = {
	addon_id: string;
	quantity: number;
	notes?: string | null;
};

export type BookingFormDefaults = Partial<{
	channel: string;
	client_name: string;
	client_org: string;
	event_title: string;
	/** "@a, @b" — disimpan sebagai events.client_instagram (tanpa @). */
	client_instagram: string;
	/** events.photo_consent: "yes" | "no" | "" (belum ditanya). */
	photo_consent: string;
	client_wa: string;
	/** WA pemilik acara bila beda dari pembooking (mis. lewat WO). */
	klien_wa: string;
	klien_name: string;
	/** "klien,nama_acara" — events.info_menyusul (lib/events/tbc.ts). */
	info_menyusul: string;
	client_email: string;
	service_type: string;
	package_id: string;
	/** Durasi paket yang disepakati saat ukuran masih menyusul. */
	pending_package_hours: number | string;
	frame_size: string;
	event_category: string;
	event_date: string;
	/** "on" = tanggal masih perkiraan (TBC). Tanggalnya sendiri tetap wajib. */
	event_date_is_estimate: string;
	/** Tenggat pelunasan yyyy-MM-dd. */
	due_date: string;
	setup_time: string;
	start_time: string;
	end_time: string;
	/** JSON string of active session windows for acara dengan jeda. */
	session_segments: string;
	booker_name: string;
	venue_name: string;
	venue_room: string;
	venue_address: string;
	venue_city: string;
	venue_province: string;
	google_maps_url: string;
	vendor_name: string;
	vendor_pic_name: string;
	vendor_contact: string;
	vendor_commission_mode: string;
	vendor_commission_value_type: string;
	vendor_commission_value: number;
	vendor_commission_rate: number;
	vendor_commission_amount: number;
	referrer_user_id: string;
	referrer_type: string;
	referrer_commission: number;
	sales_user_id: string;
	direct_sales_commission: number;
	pic_name: string;
	pic_wa: string;
	/** JSON [{name, wa}] PIC cadangan — lihat lib/events/extra-pics. */
	extra_pics: string;
	/** events.bill_to_mode ("" = belum dipilih). */
	bill_to_mode: string;
	discount_type: string;
	backdrop_id: string;
	/** Jumlah unit/spot photobooth (1–3). */
	unit_count: number | string;
	/** JSON [{spot, frame_size, backdrop_id}] untuk spot ≥2. */
	spots: string;
	vendor_decor_markup: number;
	guest_card_design: string;
	include_flashdisk_pouch: boolean;
	/** Kenang-kenangan gratis (DR-105). Booking lama = 0. */
	souvenir_keychain_qty: number | string;
	souvenir_magnet_qty: number | string;
	base_price: number;
	discount_amount: number;
	gross_up_pph_amount: number;
	crew_notes: string;
	addons: AddonSelection[];
	bonuses: BonusSelection[];
}>;

/**
 * Tiga nama yang BERBEDA (jangan dicampur):
 *  - Klien (client_org): perusahaan/instansi/sekolah, atau pengantin/yang ultah.
 *    Tujuan KEPADA di invoice.
 *  - Nama acara (event_title): "Annual Gathering 2026", "Sweet 17". Opsional.
 *  - Pembooking (booker_name): orang yang menghubungi Tetra — di bagian Kontak.
 * client_name = judul di daftar event, dirangkai dari klien + acara.
 */
type NameTpl = {
	client: { label: string; placeholder: string };
	title: { label: string; placeholder: string };
	join?: (client: string, title: string) => string;
};

// Nama acara sudah memuat nama klien ("Jamkrindo Culture Camp 2026") → klien
// tidak diulang di judul (Rama 14 Des: "Jamkrindo — Jamkrindo Culture Camp").
const sudahMemuat = (c: string, t: string) =>
	Boolean(c && t.toLowerCase().includes(c.toLowerCase()));
const DASH_JOIN = (c: string, t: string) =>
	sudahMemuat(c, t) ? t : [c, t].filter(Boolean).join(" — ");

const NAME_TPL: Record<string, NameTpl> = {
	wedding: {
		client: { label: "Nama pengantin", placeholder: "Andi & Sari" },
		title: { label: "Nama acara (opsional)", placeholder: "Akad & Resepsi" },
		// Judul pernikahan cukup nama pengantin.
		join: (c, t) => c || t,
	},
	birthday: {
		client: { label: "Yang berulang tahun", placeholder: "Aisha" },
		title: { label: "Nama acara / tema", placeholder: "Sweet 17" },
		join: (c, t) => (sudahMemuat(c, t) ? t : [c, t].filter(Boolean).join(" ")),
	},
	wisuda: {
		client: { label: "Sekolah / kampus", placeholder: "SMA Negeri 1 Bogor" },
		title: { label: "Nama acara / angkatan", placeholder: "Wisuda 2026" },
	},
	corporate: {
		client: { label: "Perusahaan klien", placeholder: "PT Mahaka" },
		title: { label: "Nama acara", placeholder: "Annual Gathering 2026" },
	},
	instansi: {
		client: { label: "Instansi", placeholder: "Kemenag DKI" },
		title: { label: "Nama acara", placeholder: "Rapat Kerja 2026" },
	},
	keagamaan: {
		client: {
			label: "Gereja / masjid / komunitas",
			placeholder: "HKBP Jatisampurna",
		},
		title: { label: "Nama acara", placeholder: "Perayaan Natal 2026" },
	},
};
NAME_TPL.pernikahan = NAME_TPL.wedding;
NAME_TPL.gathering = NAME_TPL.corporate;

const DEFAULT_NAME_TPL: NameTpl = {
	client: {
		label: "Klien (perusahaan / instansi)",
		placeholder: "cth. Cafe Senja",
	},
	title: { label: "Nama acara", placeholder: "cth. Grand Opening" },
};

/** Pilihan tenggat pelunasan: n = hari sebelum acara (negatif = sesudah). */
const DUE_PRESETS = [
	{ n: 7, label: "H-7" },
	{ n: 3, label: "H-3" },
	{ n: 1, label: "H-1" },
	{ n: 0, label: "Hari H" },
	{ n: -1, label: "H+1" },
	{ n: -3, label: "H+3" },
	{ n: -7, label: "H+7" },
];

/** Selisih hari to − from (yyyy-MM-dd). */
function daysBetween(from: string, to: string): number {
	return Math.round(
		(Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) /
			86_400_000,
	);
}

/** yyyy-MM-dd ± n hari (UTC, tanpa zona waktu). */
function shiftIsoDate(iso: string, n: number): string {
	const d = new Date(`${iso}T00:00:00Z`);
	d.setUTCDate(d.getUTCDate() + n);
	return d.toISOString().slice(0, 10);
}

/**
 * Segmented toggle for "Tipe Nilai" — Persentase (%) vs Nominal (Rp).
 * Shared by both commission schemes (Komisi Langsung & Potongan Langsung)
 * so the two stay visually and behaviourally identical. Emits a hidden
 * input named `name` so the value rides along with the form submit.
 */
function ValueTypeToggle({
	value,
	onChange,
	name,
}: {
	value: "percent" | "flat";
	onChange: (v: "percent" | "flat") => void;
	name: string;
}) {
	return (
		<div className="space-y-1.5">
			<span className="text-[13px] font-medium text-foreground">
				Tipe Nilai
			</span>
			<div
				role="radiogroup"
				className="inline-flex rounded-md border border-border-default bg-card p-0.5"
			>
				{(["percent", "flat"] as const).map((t) => (
					<button
						key={t}
						type="button"
						role="radio"
						aria-checked={value === t}
						onClick={() => onChange(t)}
						className={`inline-flex h-8 items-center rounded-[4px] px-3 text-[12.5px] font-medium leading-none transition-colors ${
							value === t
								? "bg-[#059669] text-white"
								: "text-muted-foreground hover:text-foreground"
						}`}
					>
						{t === "percent" ? "Persentase (%)" : "Nominal (Rp)"}
					</button>
				))}
			</div>
			<input type="hidden" name={name} value={value} />
		</div>
	);
}

export const DISCOUNT_TYPE_OPTIONS: Array<{ value: string; label: string }> = [
	{ value: "", label: "Pilih tipe diskon" },
	{ value: "promo", label: "Promo (musiman / campaign)" },
	{ value: "loyalty", label: "Loyalty (klien repeat)" },
	{ value: "relasi", label: "Relasi (kenalan / referral)" },
	// Kartu nama Tetra bertuliskan "diskon 10% — hubungi admin". Dipisah dari
	// promo/relasi karena inilah ukuran apakah booth kita sendiri menghasilkan
	// booking baru.
	{ value: "kartu_nama", label: "Kartu nama Tetra (10% dari kartu nama)" },
	{ value: "owner_override", label: "Owner Override (diskon manual)" },
	{ value: "package_deal", label: "Package Deal (bundling)" },
	{ value: "other", label: "Lainnya" },
];

/**
 * Nominal komisi sales yang paling sering dipakai. Rp0 sengaja ikut jadi
 * pilihan sekali klik — banyak event yang sales-nya memang tidak ambil komisi,
 * dan nominalnya baru pasti waktu settle. Sama dengan chip di dialog settle.
 */
const SALES_COMMISSION_PRESETS = [
	{ amount: 0, label: "Tanpa komisi" },
	{ amount: 50_000, label: "Rp 50.000" },
	{ amount: 100_000, label: "Rp 100.000" },
];

export function BookingForm({
	action,
	packages,
	addons,
	guestCards = [],
	backdrops,
	eventTypes,
	relasiOptions = [],
	vendorOptions = [],
	venueOptions = [],
	grossupRate = GROSS_UP_RATE_DEFAULT,
	defaults,
	submitLabel = "Simpan draf",
	sourceQuotationId,
	sourceInvoiceId,
	sourceInboxId,
	sourceDoc,
	frameTemplates = [],
	frameDesign,
	draftKey,
	restoredValues,
}: {
	action: Action;
	packages: PackageOption[];
	addons: AddonOption[];
	/** Katalog desain kartu QR Guest Cam dari Booth (v0.9). */
	guestCards?: Array<{
		id: string;
		name: string;
		hint?: string;
		preview_url: string;
	}>;
	backdrops: BackdropOption[];
	eventTypes: EventTypeOption[];
	relasiOptions?: RelasiOption[];
	vendorOptions?: VendorOption[];
	venueOptions?: VenueOption[];
	grossupRate?: number;
	defaults?: BookingFormDefaults;
	submitLabel?: string;
	/** Booking lahir dari quotation ini → invoice dibuat otomatis saat simpan. */
	sourceQuotationId?: string;
	/** Booking lahir dari invoice DP ini → invoice ditautkan ke event saat simpan. */
	sourceInvoiceId?: string;
	/** Booking lahir dari Booking Masuk (bot WA) → item ditandai jadi event. */
	sourceInboxId?: string;
	/** Quotation/invoice DP asal: total yang sudah disepakati klien. */
	sourceDoc?: { number: string; total: number };
	/** Template frame aktif (pilihan desain frame, DR-088). */
	frameTemplates?: TemplateOption[];
	/** Desain frame event (design_requests spot 1) / isian Booking Masuk. */
	frameDesign?: FrameDesignDefaults | null;
	/**
	 * Simpan isian ke browser (localStorage) selama mengetik — supaya error /
	 * muat ulang tidak menghapus isian. Dihapus setelah berhasil disimpan.
	 */
	draftKey?: string;
	/** Isian draf yang dipulihkan (lihat BookingFormDraft). */
	restoredValues?: Record<string, string> | null;
}) {
	const [state, formAction, pending] = useActionState(action, undefined);
	const router = useRouter();

	// Narrow union: success state has `ok`; failure state has `errors`/`values`.
	const stateValues =
		state && "values" in state ? state.values : (restoredValues ?? undefined);
	const stateErrors = state && "errors" in state ? state.errors : undefined;
	const stateOk = state && "ok" in state ? state : null;

	const get = (key: keyof BookingInput, fallback?: string) =>
		stateValues?.[key] ??
		(
			defaults?.[key as keyof BookingFormDefaults] as
				| string
				| number
				| undefined
		)?.toString() ??
		fallback ??
		"";

	const err = (key: keyof BookingInput) => stateErrors?.[key]?.[0];

	// Save feedback popup state machine
	const [saveOverlay, setSaveOverlay] = useState<
		| { kind: "saving" }
		| { kind: "success"; projectId: string; isUpdate: boolean }
		| {
				kind: "error";
				message: string;
				fields: Array<{ name: string; label: string; message: string }>;
		  }
		| null
	>(null);

	useEffect(() => {
		if (pending) {
			setSaveOverlay({ kind: "saving" });
		}
	}, [pending]);

	useEffect(() => {
		if (pending) return;
		if (stateOk) {
			setSaveOverlay({
				kind: "success",
				projectId: stateOk.projectId,
				isUpdate: Boolean(stateOk.isUpdate),
			});
			const timer = setTimeout(() => {
				router.push(
					stateOk.invoiceId
						? `/finance/dokumen/${stateOk.invoiceId}`
						: `/operations/${stateOk.projectId}`,
				);
			}, 1100);
			return () => clearTimeout(timer);
		}
		if (stateErrors) {
			const formErr = stateErrors._form?.[0];
			const fieldEntries = Object.entries(stateErrors)
				.filter(([k, v]) => k !== "_form" && Array.isArray(v) && v.length > 0)
				.map(([k, v]) => ({
					name: k,
					label: FIELD_LABELS[k] ?? k,
					message: (v as string[])[0] ?? "Field tidak valid",
				}));
			const headline =
				formErr ??
				(fieldEntries.length > 0
					? `Ada ${fieldEntries.length} field yang belum valid:`
					: "Gagal menyimpan. Coba lagi.");
			setSaveOverlay({
				kind: "error",
				message: headline,
				fields: fieldEntries,
			});
		}
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [state, pending]);

	// Draf di browser: simpan tiap ada isian berubah (ketik/klik chip), dan
	// tepat sebelum kirim — kalau simpan gagal (mis. versi app baru), isian aman.
	const formRef = useRef<HTMLFormElement>(null);
	useEffect(() => {
		const form = formRef.current;
		if (!draftKey || !form) return;
		const simpan = () => {
			const out: Record<string, string> = {};
			for (const [k, v] of new FormData(form))
				if (typeof v === "string" && !(k in out)) out[k] = v;
			for (const el of form.querySelectorAll<HTMLInputElement>(
				"input[type=checkbox][name]",
			))
				if (!(el.name in out)) out[el.name] = "";
			saveDraft(draftKey, out);
		};
		let t: number | undefined;
		const nanti = () => {
			window.clearTimeout(t);
			t = window.setTimeout(simpan, 800);
		};
		form.addEventListener("input", nanti);
		form.addEventListener("change", nanti);
		form.addEventListener("click", nanti);
		form.addEventListener("submit", simpan, true);
		return () => {
			window.clearTimeout(t);
			form.removeEventListener("input", nanti);
			form.removeEventListener("change", nanti);
			form.removeEventListener("click", nanti);
			form.removeEventListener("submit", simpan, true);
		};
	}, [draftKey]);
	useEffect(() => {
		if (draftKey && stateOk) clearDraft(draftKey);
	}, [draftKey, stateOk]);

	// === Channel & Referrer
	const [channel, setChannel] = useState(get("channel", "direct"));
	const [vendorName, setVendorName] = useState(get("vendor_name"));
	const [vendorPicName, setVendorPicName] = useState(get("vendor_pic_name"));
	const [vendorContact, setVendorContact] = useState(get("vendor_contact"));
	// "Ditujukan kepada" dokumen (events.bill_to_mode). Form ini cuma memilih
	// vendor vs klien langsung; pilihan lain (pembooking/custom) dari editor
	// invoice dipertahankan.
	const initialBillTo = get("bill_to_mode", "");
	const [billToVendor, setBillToVendor] = useState(initialBillTo === "vendor");
	// New commission model — see migration 20260520_vendor_commission_mode.sql
	const [vendorCommissionMode, setVendorCommissionMode] = useState<
		"commission" | "upfront_cut"
	>(() => {
		const v = get("vendor_commission_mode", "commission");
		return v === "upfront_cut" ? "upfront_cut" : "commission";
	});
	const [vendorCommissionValueType, setVendorCommissionValueType] = useState<
		"percent" | "flat"
	>(() => {
		const v = get("vendor_commission_value_type", "percent");
		return v === "flat" ? "flat" : "percent";
	});
	const [vendorCommissionValue, setVendorCommissionValue] = useState(
		get("vendor_commission_value", "10"),
	);
	const [referrerUserId, setReferrerUserId] = useState(get("referrer_user_id"));
	const [referrerCommission, setReferrerCommission] = useState(
		get("referrer_commission"),
	);
	// Sales Tetra — nominalnya TENTATIF: boleh Rp0 / tanpa komisi sama sekali,
	// boleh juga dikosongkan sekarang lalu diisi saat settle. Makanya booking
	// baru mulai kosong; Rp100.000 cuma disarankan begitu sales-nya dipilih.
	const [salesUserId, setSalesUserId] = useState(get("sales_user_id"));
	const [salesCommission, setSalesCommission] = useState(() =>
		get("direct_sales_commission"),
	);

	// === Event Category + sub-fields
	const [eventCategory, setEventCategory] = useState(get("event_category", ""));
	const nameTpl = NAME_TPL[eventCategory] ?? DEFAULT_NAME_TPL;

	// === Klien + nama acara → judul event (client_name, bisa di-override)
	const [clientOrg, setClientOrg] = useState(get("client_org"));
	const [eventTitle, setEventTitle] = useState(get("event_title"));
	const [clientInstagram, setClientInstagram] = useState(
		get("client_instagram"),
	);
	const [photoConsent, setPhotoConsent] = useState(get("photo_consent", ""));
	const [klienWa, setKlienWa] = useState(get("klien_wa"));
	const [klienName, setKlienName] = useState(get("klien_name"));
	// Info klien/acara yang ditandai "Menyusul" (lib/events/tbc.ts INFO_MENYUSUL).
	// Pola sama dengan venueTbc: klik = kosongkan + kunci; isinya jadi bahan
	// "Minta data" ke EO/WO di halaman event.
	const [infoMenyusul, setInfoMenyusul] = useState<InfoMenyusulKey[]>(() =>
		get("info_menyusul")
			.split(",")
			.filter((k): k is InfoMenyusulKey => k in INFO_MENYUSUL),
	);
	const menyusul = (k: InfoMenyusulKey) => infoMenyusul.includes(k);
	const toggleMenyusul = (k: InfoMenyusulKey, kosongkan: () => void) => {
		if (menyusul(k)) {
			setInfoMenyusul(infoMenyusul.filter((x) => x !== k));
			return;
		}
		setInfoMenyusul([...infoMenyusul, k]);
		kosongkan();
	};
	const [clientName, setClientName] = useState(get("client_name"));
	const [clientNameTouched, setClientNameTouched] = useState(() => {
		const cur = get("client_name");
		if (!cur) return false;
		// Judul lama yang memang hasil rangkaian → tetap ikut otomatis.
		const tpl = NAME_TPL[get("event_category", "")] ?? DEFAULT_NAME_TPL;
		const org = get("client_org");
		const title = get("event_title");
		// Judul dobel versi lama ("X — X Acara") juga hasil otomatis → dirapikan.
		return (
			cur !== (tpl.join ?? DASH_JOIN)(org, title) &&
			cur !== [org, title].filter(Boolean).join(" — ")
		);
	});

	useEffect(() => {
		if (clientNameTouched) return;
		const joined = (nameTpl.join ?? DASH_JOIN)(
			clientOrg.trim(),
			eventTitle.trim(),
		);
		if (joined) setClientName(joined);
	}, [clientOrg, eventTitle, nameTpl, clientNameTouched]);

	// === Service & Package
	const [serviceType, setServiceType] = useState(get("service_type", ""));
	const [frameSize, setFrameSize] = useState(get("frame_size", ""));
	const initialPkgId = stateValues?.package_id ?? defaults?.package_id ?? "";
	const [packageId, setPackageId] = useState(initialPkgId);
	// Paket sementara saat ukuran masih menyusul: DURASI saja, tanpa ukuran.
	// Aturan mainnya di lib/events/frame-package.ts — event tidak boleh punya
	// paket ber-ukuran sementara frame size-nya belum pasti (8 Agu 2026: paket
	// 2R terpilih, klien ternyata minta 4R, ketahuan di hari-H).
	const [pendingHours, setPendingHours] = useState(
		String(
			stateValues?.pending_package_hours ??
				defaults?.pending_package_hours ??
				"",
		),
	);
	const initialBase = Number(
		stateValues?.base_price ?? defaults?.base_price ?? 0,
	);
	const [basePrice, setBasePrice] = useState(initialBase);
	// Apakah owner sudah mengetik harga sendiri? Kalau belum, ganti paket wajib
	// menarik ulang harga paket baru. Sebelumnya syaratnya
	// `basePrice === 0 || basePrice === initialBase`, yang langsung false
	// setelah paket PERTAMA dipilih — jadi ganti Paket A (2jt) ke Paket B
	// (3,5jt) menyisakan harga 2jt secara diam-diam, dan invoice/DP/komisi
	// ikut kurang 1,5jt.
	const [basePriceTouched, setBasePriceTouched] = useState(false);

	// === Multi-unit: 2–3 photobooth (spot) di satu event. Harga = paket × unit.
	const [unitCount, setUnitCount] = useState<number>(() =>
		Math.min(3, Math.max(1, Number(get("unit_count", "1")) || 1)),
	);
	type SpotRow = { spot: number; frame_size: string; backdrop_id: string };
	const [spots, setSpots] = useState<SpotRow[]>(() => {
		try {
			const raw = JSON.parse(get("spots", "[]") || "[]") as Array<
				Partial<SpotRow>
			>;
			return raw
				.filter((x) => typeof x.spot === "number")
				.map((x) => ({
					spot: x.spot as number,
					frame_size: x.frame_size ?? "",
					backdrop_id: x.backdrop_id ?? "",
				}));
		} catch {
			return [];
		}
	});
	const spotRow = (n: number): SpotRow =>
		spots.find((x) => x.spot === n) ?? {
			spot: n,
			frame_size: "",
			backdrop_id: "",
		};
	const patchSpot = (n: number, patch: Partial<SpotRow>) =>
		setSpots((prev) => [
			...prev.filter((x) => x.spot !== n),
			{ ...spotRow(n), ...patch },
		]);

	const selectedPkg = useMemo(
		() => packages.find((p) => p.id === packageId),
		[packageId, packages],
	);

	// Paket yang boleh dipilih: sesuai service, dan ukurannya cocok dengan frame
	// size event. Selama ukuran masih menyusul, HANYA paket yang memang tanpa
	// cetak frame (Videobooth, Photo Stage) yang boleh dipilih langsung —
	// sisanya dipilih sebagai durasi (lihat durationChoices di bawah).
	const filteredPackages = useMemo(() => {
		return packages.filter((p) => {
			if (serviceType && p.category !== serviceType) return false;
			return packageFitsFrame(p.frame_size, frameSize || null);
		});
	}, [packages, serviceType, frameSize]);

	/** Service ini memang mencetak frame? (Videobooth 360 tidak) */
	const frameRelevan = useMemo(
		() => serviceNeedsFrame(packages, serviceType || null),
		[packages, serviceType],
	);

	/** Pilihan "durasi saja" — dipakai saat ukuran belum pasti. */
	const durationChoices = useMemo(
		() => (frameSize ? [] : durationOptions(packages, serviceType || null)),
		[packages, serviceType, frameSize],
	);

	// If currently selected paket no longer in filter, clear it
	useEffect(() => {
		if (!packageId) return;
		const stillVisible = filteredPackages.some((p) => p.id === packageId);
		if (!stillVisible) {
			setPackageId("");
		}
	}, [filteredPackages, packageId]);

	// Idem untuk durasi sementara: ganti service type bisa membuat durasinya
	// tidak ada di pricelist. Kalau dibiarkan, input tersembunyi tetap terkirim
	// dan server menolak dengan pesan yang membingungkan.
	useEffect(() => {
		if (!pendingHours || frameSize) return; // frame terisi → urusan handleFrameChange
		const exists = durationChoices.some(
			(d) => d.hours === Number(pendingHours),
		);
		if (!exists) setPendingHours("");
	}, [durationChoices, pendingHours, frameSize]);

	const initialAddons = useMemo(() => {
		const map: Record<string, number> = {};
		for (const a of defaults?.addons ?? []) map[a.addon_id] = a.quantity;
		return map;
	}, [defaults?.addons]);
	const [selectedAddons, setSelectedAddons] =
		useState<Record<string, number>>(initialAddons);
	// Harga kesepakatan per add-on (dari quotation yang di-deal, harga khusus
	// event lama, atau diketik di sini). Dulu selalu harga master → break time
	// Rp300rb di quotation jadi Rp150rb di booking.
	const [addonPrices, setAddonPrices] = useState<Record<string, number>>(() => {
		const map: Record<string, number> = {};
		for (const a of defaults?.addons ?? [])
			if (typeof a.unit_price === "number") map[a.addon_id] = a.unit_price;
		return map;
	});
	const priceOf = (a: AddonOption) => addonPrices[a.id] ?? a.price;

	const addonsTotal = useMemo(() => {
		let sum = 0;
		for (const a of addons) {
			const qty = selectedAddons[a.id];
			if (qty) sum += (addonPrices[a.id] ?? a.price) * qty;
		}
		return sum;
	}, [addons, selectedAddons, addonPrices]);

	const addonsJson = useMemo(
		() =>
			JSON.stringify(
				Object.entries(selectedAddons)
					.filter(([, qty]) => qty > 0)
					.map(([addon_id, quantity]) =>
						addonPrices[addon_id] !== undefined
							? { addon_id, quantity, unit_price: addonPrices[addon_id] }
							: { addon_id, quantity },
					),
			),
		[selectedAddons, addonPrices],
	);

	// === Bonus (item gratis untuk klien, internal-only)
	type BonusRow = { addon_id: string; quantity: number; notes: string };
	const initialBonuses = useMemo<BonusRow[]>(
		() =>
			(defaults?.bonuses ?? []).map((b) => ({
				addon_id: b.addon_id,
				quantity: b.quantity,
				notes: b.notes ?? "",
			})),
		[defaults?.bonuses],
	);
	const [bonusRows, setBonusRows] = useState<BonusRow[]>(initialBonuses);

	// Jam tambahan di luar paket: add-on / bonus "Tambahan Durasi" (mis. bonus
	// free 1 jam). Jam selesai & target durasi sesi = paket + tambahan.
	const extraHours = useMemo(() => {
		const byId = new Map(addons.map((a) => [a.id, a] as const));
		return extraHoursOf([
			...Object.entries(selectedAddons).map(([id, quantity]) => ({
				quantity,
				addon: byId.get(id),
			})),
			...bonusRows.map((b) => ({
				quantity: b.quantity,
				addon: byId.get(b.addon_id),
			})),
		]);
	}, [addons, selectedAddons, bonusRows]);

	// === Schedule (auto-fill setup/end)
	const [eventDate, setEventDate] = useState(get("event_date", ""));
	// Tenggat pelunasan: disimpan sebagai H-n (hari sebelum acara; negatif =
	// setelah acara) supaya ikut bergeser saat tanggal acara diganti. Default H-1.
	const [dueHMinus, setDueHMinus] = useState<number>(() => {
		const due = get("due_date");
		const ev = get("event_date");
		if (!due || !ev) return 1;
		return daysBetween(due, ev);
	});
	const dueDate = eventDate ? shiftIsoDate(eventDate, -dueHMinus) : "";
	const [dueCustom, setDueCustom] = useState(
		() => !DUE_PRESETS.some((p) => p.n === dueHMinus),
	);
	// Tanggal TETAP wajib (kunci jadwal, availability, cutoff, KPI). Yang
	// ditandai TBC cuma kepastiannya — lihat 20260805_booking_tbc_venue_date.sql.
	const [dateIsEstimate, setDateIsEstimate] = useState(
		get("event_date_is_estimate") === "on",
	);
	const [setupTime, setSetupTime] = useState(get("setup_time", ""));
	const [startTime, setStartTime] = useState(get("start_time", ""));
	const [endTime, setEndTime] = useState(get("end_time", ""));
	// Sama seperti venueTbc: eksplisit & default MATI — picker jamnya langsung
	// bisa dipakai, menyusul cuma kalau owner sengaja menandainya.
	const [startTbc, setStartTbc] = useState(false);
	const [setupTouched, setSetupTouched] = useState(Boolean(get("setup_time")));
	const [endTouched, setEndTouched] = useState(Boolean(get("end_time")));

	// Mode "acara dengan jeda" mengisi start_time dari envelope sesi, di luar
	// TimePicker. Tanpa ini, picker bisa tetap terkunci abu-abu padahal jamnya
	// sudah ada — TBC dan isi tidak boleh hidup bersamaan.
	useEffect(() => {
		if (startTime) setStartTbc(false);
	}, [startTime]);

	// Auto-derive setup = start - 1h on start change (unless owner manually touched)
	useEffect(() => {
		if (!startTime || setupTouched) return;
		const [hh, mm] = startTime.split(":").map(Number);
		if (Number.isNaN(hh)) return;
		const setupHour = hh === 0 ? 23 : hh - 1;
		const newSetup = `${String(setupHour).padStart(2, "0")}:${String(mm).padStart(2, "0")}`;
		setSetupTime(newSetup);
	}, [startTime, setupTouched]);

	// Auto-derive end = start + durasi paket + jam tambahan (bonus/extend)
	useEffect(() => {
		if (!startTime || endTouched) return;
		const dur = selectedPkg?.duration_hours
			? selectedPkg.duration_hours + extraHours
			: 0;
		if (!dur) return;
		const [hh, mm] = startTime.split(":").map(Number);
		if (Number.isNaN(hh)) return;
		const endHour = (hh + dur) % 24;
		const newEnd = `${String(endHour).padStart(2, "0")}:${String(mm).padStart(2, "0")}`;
		setEndTime(newEnd);
	}, [startTime, selectedPkg, endTouched, extraHours]);

	// === Session split — acara dengan JEDA (booth buka → tutup → buka lagi) ===
	// Sesi aktif per-segmen; jeda antar-sesi diturunkan dari selisih (tentatif).
	const initialSegments = parseSegments(
		stateValues?.session_segments ?? defaults?.session_segments,
	);
	const [splitMode, setSplitMode] = useState<boolean>(
		hasBreak(initialSegments),
	);
	const [sessions, setSessions] = useState<Segment[]>(initialSegments ?? []);

	// Saat split aktif: start/end acara = envelope (mulai sesi pertama → selesai
	// sesi terakhir). Ini menjaga setup auto-fill (−1 jam dari mulai) tetap jalan
	// dan hidden input start_time/end_time otomatis benar untuk semua pembaca lama.
	useEffect(() => {
		if (!splitMode) return;
		const env = sessions.length ? segmentsEnvelope(sessions) : null;
		if (!env) return;
		setStartTime(env.start);
		setEndTime(env.end);
		setEndTouched(true);
	}, [splitMode, sessions]);

	const sessionValidation = useMemo(
		() => (splitMode && sessions.length ? validateSegments(sessions) : null),
		[splitMode, sessions],
	);
	const sessionActiveMin = useMemo(() => activeMinutes(sessions), [sessions]);
	const sessionGaps = useMemo(() => segmentGaps(sessions), [sessions]);

	// Masuk mode jeda: seed Sesi 1 = window sekarang (start..end), lalu owner
	// tinggal "+ Tambah sesi" yang auto-isi jeda default + sisa jam paket.
	function enterSplitMode() {
		let seed: Segment[] = sessions;
		if (!seed.length) {
			if (startTime && endTime) seed = [{ start: startTime, end: endTime }];
			else if (startTime)
				seed = [
					{
						start: startTime,
						end: minutesToTime((timeToMinutes(startTime) ?? 0) + 60),
					},
				];
			else seed = [];
		}
		setSessions(seed);
		setSplitMode(true);
	}

	// Keluar mode jeda: kembali ke satu blok, pakai envelope sebagai window.
	function exitSplitMode() {
		const env = sessions.length ? segmentsEnvelope(sessions) : null;
		if (env) {
			setStartTime(env.start);
			setEndTime(env.end);
			setEndTouched(true);
		}
		setSplitMode(false);
		setSessions([]);
	}

	// Tambah sesi: mulai = selesai sesi terakhir + jeda default 30 menit,
	// durasi = sisa jam paket yang belum terjadwal (min 30 menit).
	function addSession() {
		setSessions((prev) => {
			const last = prev[prev.length - 1];
			const anchorEnd = last
				? (timeToMinutes(last.end) ?? 0)
				: (timeToMinutes(startTime) ?? 0);
			const DEFAULT_GAP = 30;
			const newStart = anchorEnd + DEFAULT_GAP;
			const pkgMin = selectedPkg
				? (selectedPkg.duration_hours + extraHours) * 60
				: 0;
			const used = activeMinutes(prev);
			const remaining = pkgMin > 0 ? Math.max(30, pkgMin - used) : 60;
			const newEnd = Math.min(24 * 60, newStart + remaining);
			return [
				...prev,
				{ start: minutesToTime(newStart), end: minutesToTime(newEnd) },
			];
		});
	}

	function updateSession(i: number, patch: Partial<Segment>) {
		setSessions((prev) =>
			prev.map((s, idx) => (idx === i ? { ...s, ...patch } : s)),
		);
	}

	function removeSession(i: number) {
		setSessions((prev) => {
			const next = prev.filter((_, idx) => idx !== i);
			if (next.length < 2) {
				// Turun di bawah 2 sesi → tak ada jeda lagi. Collapse ke satu blok.
				const env = segmentsEnvelope(next.length ? next : prev);
				if (env) {
					setStartTime(env.start);
					setEndTime(env.end);
					setEndTouched(true);
				}
				setSplitMode(false);
				return [];
			}
			return next;
		});
	}

	// Tally: total jam aktif vs durasi paket (soft hint, tidak nge-block simpan).
	const pkgHours = selectedPkg ? selectedPkg.duration_hours + extraHours : null;
	const pkgMinTarget = pkgHours !== null ? pkgHours * 60 : null;
	const tallyDiff = pkgMinTarget !== null ? sessionActiveMin - pkgMinTarget : 0;
	const sessionEnvelope = splitMode ? segmentsEnvelope(sessions) : null;
	const serializedSegments =
		splitMode && sessions.length >= 2 ? JSON.stringify(sessions) : "";

	// === Customization
	const [backdropId, setBackdropId] = useState(get("backdrop_id"));
	const initialVendorMarkup = Number(
		stateValues?.vendor_decor_markup ?? defaults?.vendor_decor_markup ?? 0,
	);
	const [vendorMarkup, setVendorMarkup] = useState(initialVendorMarkup);
	const selectedBackdrop = useMemo(
		() => backdrops.find((b) => b.id === backdropId),
		[backdrops, backdropId],
	);
	const isVendorDecor = selectedBackdrop?.type === "vendor_decor";
	const backdropContribution = useMemo(() => {
		// Sewa backdrop spot 2/3 (kalau premium) ikut ditagih.
		const spotRental = spots
			.filter((x) => x.spot <= unitCount && x.backdrop_id)
			.reduce((sum, x) => {
				const b = backdrops.find((bd) => bd.id === x.backdrop_id);
				return sum + (b?.type === "rental_owned" ? b.rental_price : 0);
			}, 0);
		if (!selectedBackdrop) return spotRental;
		if (selectedBackdrop.type === "rental_owned")
			return selectedBackdrop.rental_price + spotRental;
		if (selectedBackdrop.type === "vendor_decor")
			return vendorMarkup + spotRental;
		return spotRental;
	}, [selectedBackdrop, vendorMarkup, spots, unitCount, backdrops]);

	// === Location
	const [venueName, setVenueName] = useState(get("venue_name"));
	const [venueRoom, setVenueRoom] = useState(get("venue_room"));
	// Status TBC disimpan EKSPLISIT, bukan diturunkan dari "venueName kosong",
	// supaya tiap klik selalu mengubah sesuatu yang kelihatan (input aktif ⇄
	// input dikunci).
	//
	// Default MATI, bukan mengikuti kolom yang masih kosong: menandai menyusul
	// itu keputusan sadar owner. Kalau nyala duluan, tiap kali mau mengetik
	// venue harus mematikannya dulu — itu kerja tambahan untuk kasus yang
	// justru paling sering. Kolom kosong tetap kebaca TBC lewat banner di
	// bawah field + lib/events/tbc.ts (reminder H-7/H-3 & tampilan crew).
	const [venueTbc, setVenueTbc] = useState(false);
	const [venueAddress, setVenueAddress] = useState(get("venue_address"));
	const [venueCity, setVenueCity] = useState(get("venue_city"));
	const [venueProvince, setVenueProvince] = useState(get("venue_province"));
	const [mapsUrl, setMapsUrl] = useState(get("google_maps_url"));
	const [addressTouched, setAddressTouched] = useState(
		Boolean(get("venue_address")),
	);
	const [cityTouched, setCityTouched] = useState(Boolean(get("venue_city")));

	// === Aturan add-on (sama dengan wizard booking, src/lib/portal/core.ts):
	// form hanya menampilkan pilihan yang sah; yang lolos (event lama) diberi
	// peringatan, simpan tetap boleh (keputusan owner 8 Okt 2026).
	const ruleRows = useMemo<PublicAddonRow[]>(
		() => addons.map((a) => ({ ...a, min_qty: null })),
		[addons],
	);
	const addonCtx = {
		category: serviceType || null,
		frame: frameSize && frameSize !== "none" ? frameSize : null,
		city: venueCity || null,
	};
	const bonusIds = new Set(bonusRows.map((b) => b.addon_id));
	const isOnRule = (a: PublicAddonRow) =>
		(selectedAddons[a.id] ?? 0) > 0 || bonusIds.has(a.id);
	const settledAddons = settleAddons(ruleRows, isOnRule, addonCtx);
	const visibleAddonIds = new Set(settledAddons.visible.map((a) => a.id));
	const addonWarning = addonRuleError(ruleRows.filter(isOnRule), addonCtx);
	const isGuestCamEvent = serviceType === "guest_cam";
	const guestTier =
		settledAddons.chosen.find((a) => a.addon_group === "guest_cam") ?? null;
	const guestTiers = ruleRows
		.filter((a) => a.addon_group === "guest_cam")
		.sort((a, b) => (a.max_guests ?? 1e9) - (b.max_guests ?? 1e9));
	const addonsByCategory = (() => {
		const groups = new Map<string, AddonOption[]>();
		for (const a of addons) {
			if (GUEST_GROUPS.has(a.addon_group ?? "")) continue;
			if (!visibleAddonIds.has(a.id) && !selectedAddons[a.id]) continue;
			if (!groups.has(a.category)) groups.set(a.category, []);
			groups.get(a.category)?.push(a);
		}
		return Array.from(groups.entries());
	})();
	const guestOrder = [
		"guest_print",
		"guest_print_100",
		"print_station",
		"print_station_extend",
		"guest_cam_extra",
	];
	const guestRows = addons
		.filter(
			(a) =>
				visibleAddonIds.has(a.id) &&
				GUEST_GROUPS.has(a.addon_group ?? "") &&
				a.addon_group !== "guest_cam",
		)
		.sort(
			(a, b) =>
				guestOrder.indexOf(a.addon_group ?? "") -
				guestOrder.indexOf(b.addon_group ?? ""),
		);
	const [guestCard, setGuestCard] = useState(get("guest_card_design", ""));
	const [provinceTouched, setProvinceTouched] = useState(
		Boolean(get("venue_province")),
	);
	const mapsWindowRef = useRef<Window | null>(null);
	const [resolvingMaps, setResolvingMaps] = useState(false);
	const [resolveStatus, setResolveStatus] = useState<
		| "idle"
		| "ok"
		| "noop"
		| "search_only"
		| "share_google"
		| "no_coordinates"
		| "geocode_failed"
		| "error"
	>("idle");
	// Alamat dari data Google sendiri vs perkiraan OpenStreetMap. Owner berhak
	// tahu mana yang boleh dipercaya mentah-mentah dan mana yang perlu dicek.
	const [addressSource, setAddressSource] = useState<"google" | "osm" | null>(
		null,
	);
	/** Baru saja memecah alamat Google yang ditempel — untuk pesan konfirmasi. */
	const [addressPasteSplit, setAddressPasteSplit] = useState(false);

	// Debounced auto-resolve Maps URL → alamat + kota
	useEffect(() => {
		if (!mapsUrl || !/^https?:\/\//.test(mapsUrl)) {
			setResolveStatus("idle");
			return;
		}
		let cancelled = false;
		const timer = setTimeout(async () => {
			setResolvingMaps(true);
			try {
				const { resolveMapsUrl } = await import("@/lib/actions/maps");
				const result = await resolveMapsUrl(mapsUrl);
				if (cancelled) return;
				if (!result.ok) {
					setResolveStatus("error");
					return;
				}
				// Non-ok reasons short-circuit to specific hint state
				if (result.reason !== "ok") {
					setResolveStatus(result.reason);
					return;
				}
				setAddressSource(result.source ?? null);
				let hydratedSomething = false;
				// Only override if user hasn't manually typed
				if (!addressTouched && result.address) {
					setVenueAddress(result.address);
					hydratedSomething = true;
				}
				if (!cityTouched && result.city) {
					setVenueCity(result.city);
					hydratedSomething = true;
				}
				if (!provinceTouched && result.province) {
					setVenueProvince(result.province);
					hydratedSomething = true;
				}
				if (!venueName && result.venue) {
					setVenueName(result.venue);
					hydratedSomething = true;
				}
				setResolveStatus(hydratedSomething ? "ok" : "noop");
			} catch {
				if (!cancelled) setResolveStatus("error");
			} finally {
				if (!cancelled) setResolvingMaps(false);
			}
		}, 800);
		return () => {
			cancelled = true;
			clearTimeout(timer);
		};
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [mapsUrl]);

	// === Contacts
	const [clientWa, setClientWa] = useState(get("client_wa"));
	const [bookerName, setBookerName] = useState(get("booker_name"));
	const [bookerSameAsClient, setBookerSameAsClient] = useState(false);
	// Edit event vendor yang pembookingnya PIC vendor itu sendiri → langsung
	// tampil tercentang, supaya jelas pembooking ini orang vendor, bukan klien.
	const [bookerSameAsVendor, setBookerSameAsVendor] = useState(() => {
		const digits = (x: string) => x.replace(/\D/g, "").slice(-9);
		const b = get("booker_name").trim().toLowerCase();
		return (
			get("channel") === "vendor" &&
			!!b &&
			b === get("vendor_pic_name").trim().toLowerCase() &&
			digits(get("client_wa")) === digits(get("vendor_contact"))
		);
	});
	// DR-105: flashdisk tidak lagi bagian paket. Saklar ini hanya untuk booking
	// lama yang memang dijanjikan flashdisk; booking baru (defaults tanpa kunci
	// ini) mulai mati — flashdisk lewat add-on. bookingDefaultsFromEvent sudah
	// membuang tanda ini untuk event yang flashdisk-nya dari add-on.
	const fdAddon = addons.find((a) => isFlashdiskAddon(a.name)) ?? null;
	const fdLegacyAwal = defaults?.include_flashdisk_pouch === true;
	const [flashdisk, setFlashdisk] = useState(
		stateValues ? stateValues.include_flashdisk_pouch === "on" : fdLegacyAwal,
	);
	const [keychainQty, setKeychainQty] = useState(() =>
		Number(get("souvenir_keychain_qty", String(SOUVENIR_DEFAULT.keychain))),
	);
	const [magnetQty, setMagnetQty] = useState(() =>
		Number(get("souvenir_magnet_qty", String(SOUVENIR_DEFAULT.magnet))),
	);
	const [picName, setPicName] = useState(get("pic_name"));
	const [picWa, setPicWa] = useState(get("pic_wa"));
	const [picSameAsBooker, setPicSameAsBooker] = useState(false);
	const [extraPics, setExtraPics] = useState<ExtraPic[]>(() =>
		parseExtraPics(get("extra_pics", "[]")),
	);
	const setExtraPic = (i: number, patch: Partial<ExtraPic>) =>
		setExtraPics((list) =>
			list.map((p, j) => (j === i ? { ...p, ...patch } : p)),
		);
	// Pola sama dengan venueTbc/startTbc: eksplisit & default MATI.
	const [picTbc, setPicTbc] = useState(false);
	const picInputRef = useRef<HTMLInputElement>(null);

	// Toggle: pembooking sama dengan klien (yang punya acara)
	useEffect(() => {
		if (bookerSameAsClient) {
			setBookerName(klienName || clientOrg || clientName);
			if (klienWa) setClientWa(klienWa);
		}
	}, [bookerSameAsClient, klienName, klienWa, clientOrg, clientName]);

	// Toggle: pembooking adalah vendor (channel vendor — kami nggak komunikasi
	// langsung sama klien, semua via PIC vendor)
	useEffect(() => {
		if (bookerSameAsVendor) {
			setBookerName(vendorPicName || vendorName);
			if (vendorContact) setClientWa(vendorContact);
		}
	}, [bookerSameAsVendor, vendorPicName, vendorName, vendorContact]);

	// Channel ganti ke non-vendor → reset toggle vendor
	useEffect(() => {
		if (channel !== "vendor" && bookerSameAsVendor) {
			setBookerSameAsVendor(false);
		}
	}, [channel, bookerSameAsVendor]);

	// Toggle: PIC sama dengan pembooking
	useEffect(() => {
		if (picSameAsBooker) {
			setPicName(bookerName || clientName);
			setPicWa(clientWa);
		}
	}, [picSameAsBooker, bookerName, clientName, clientWa]);

	// === Financial
	const initialDiscount = Number(
		stateValues?.discount_amount ?? defaults?.discount_amount ?? 0,
	);
	const [discount, setDiscount] = useState(initialDiscount);
	const [discountType, setDiscountType] = useState(get("discount_type", ""));
	const initialGrossUp = Number(
		stateValues?.gross_up_pph_amount ?? defaults?.gross_up_pph_amount ?? 0,
	);
	const [grossUp, setGrossUp] = useState(initialGrossUp);

	const addonLines = useMemo(() => {
		const lines: Array<{ name: string; qty: number; total: number }> = [];
		for (const a of addons) {
			const qty = selectedAddons[a.id];
			if (qty && qty > 0) {
				lines.push({
					name: a.name,
					qty,
					total: (addonPrices[a.id] ?? a.price) * qty,
				});
			}
		}
		return lines.sort((x, y) => y.total - x.total);
	}, [addons, selectedAddons, addonPrices]);

	function addBonusRow(addonId: string) {
		setBonusRows((prev) => {
			if (prev.some((r) => r.addon_id === addonId)) return prev;
			return [...prev, { addon_id: addonId, quantity: 1, notes: "" }];
		});
	}
	function setBonusQty(addonId: string, qty: number) {
		setBonusRows((prev) =>
			prev.map((r) =>
				r.addon_id === addonId ? { ...r, quantity: Math.max(1, qty) } : r,
			),
		);
	}
	function setBonusNotes(addonId: string, notes: string) {
		setBonusRows((prev) =>
			prev.map((r) => (r.addon_id === addonId ? { ...r, notes } : r)),
		);
	}
	function removeBonusRow(addonId: string) {
		setBonusRows((prev) => prev.filter((r) => r.addon_id !== addonId));
	}
	const bonusesJson = useMemo(
		() =>
			JSON.stringify(
				bonusRows
					.filter((r) => r.quantity > 0)
					.map((r) => ({
						addon_id: r.addon_id,
						quantity: r.quantity,
						notes: r.notes.trim() || null,
					})),
			),
		[bonusRows],
	);
	const bonusAddonMap = useMemo(
		() => new Map(addons.map((a) => [a.id, a])),
		[addons],
	);

	const grandTotal = useMemo(
		() =>
			Math.max(
				0,
				basePrice + addonsTotal + backdropContribution - discount + grossUp,
			),
		[basePrice, addonsTotal, backdropContribution, discount, grossUp],
	);

	// === Summary panel derived values ===
	// Format event date as "24 Mei 2026" (Indonesian locale)
	const eventDateLabel = useMemo(() => {
		if (!eventDate) return undefined;
		const d = new Date(eventDate);
		if (Number.isNaN(d.getTime())) return undefined;
		return d.toLocaleDateString("id-ID", {
			day: "numeric",
			month: "long",
			year: "numeric",
		});
	}, [eventDate]);

	const eventTimeRange = useMemo(() => {
		if (splitMode && sessions.length >= 2) {
			return sessions
				.map((s) => `${s.start.slice(0, 5)}–${s.end.slice(0, 5)}`)
				.join(" · ");
		}
		if (!startTime && !endTime) return undefined;
		const fmt = (t: string) => (t ? t.slice(0, 5) : "—");
		return `${fmt(startTime)}–${fmt(endTime)}`;
	}, [splitMode, sessions, startTime, endTime]);

	// Vendor commission preview (mirrors server-side computeVendorCommissionAmount)
	const vendorCommissionAmount = useMemo(() => {
		if (channel !== "vendor") return 0;
		const v = Number(vendorCommissionValue) || 0;
		if (vendorCommissionMode === "upfront_cut") {
			// Potongan langsung — percent is off the package base price.
			return vendorCommissionValueType === "percent"
				? Math.round(((basePrice || 0) * v) / 100)
				: Math.round(v);
		}
		if (vendorCommissionValueType === "percent") {
			return Math.round((grandTotal * v) / 100);
		}
		return Math.round(v);
	}, [
		channel,
		vendorCommissionMode,
		vendorCommissionValueType,
		vendorCommissionValue,
		grandTotal,
		basePrice,
	]);
	// Yang benar-benar ditagih ke klien/vendor (= tagihan Billing): potongan
	// langsung vendor mengurangi, komisi biasa tidak.
	const billedToClient =
		grandTotal -
		(vendorCommissionMode === "upfront_cut" ? vendorCommissionAmount : 0);

	// Section progress — derived from state + server errors.
	const navItems = useMemo<NavItem[]>(() => {
		const errCount = (...keys: string[]) =>
			keys.reduce(
				(n, k) => (stateErrors?.[k as keyof typeof stateErrors] ? n + 1 : n),
				0,
			);

		// A: Yang booking & klien (sumber/EO + klien + kontak pembooking)
		const aErrN = errCount(
			"channel",
			"vendor_name",
			"referrer_user_id",
			"event_category",
			"client_name",
			"client_wa",
		);
		// Lewat EO tapi klien acara belum diisi = belum lengkap (bukan error,
		// tetap bisa disimpan) — jangan beri centang hijau palsu.
		const aOk = Boolean(
			channel &&
				(channel === "direct" ||
					(channel === "vendor" && vendorName) ||
					(channel === "relasi" && referrerUserId)) &&
				(channel !== "vendor" || clientOrg.trim()) &&
				eventCategory &&
				clientName &&
				clientWa,
		);
		// B: Jadwal & lokasi. Jam & venue boleh TBC; tanggal wajib.
		const bErrN = errCount("event_date", "start_time", "venue_name");
		const bOk = Boolean(eventDate);
		// C: Paket. Durasi tanpa ukuran = sudah lengkap: harga sama untuk semua
		// ukuran (Rama 19 Nov) — ukuran boleh menyusul.
		const cErrN = errCount("service_type", "package_id");
		const cOk = Boolean(serviceType && (packageId || pendingHours));
		// D: Harga
		const dErrN = errCount("base_price");
		const dOk = basePrice > 0;

		const item = (id: string, label: string, errN: number, ok: boolean) => ({
			id,
			label,
			status: (errN > 0 ? "error" : ok ? "ok" : "empty") as NavItem["status"],
			issueCount: errN,
		});
		return [
			item(
				"cluster-source",
				channel === "vendor" && vendorName && !clientOrg.trim()
					? infoMenyusul.includes("klien")
						? "Klien menyusul"
						: "Klien belum diisi"
					: "Yang booking & klien",
				aErrN,
				aOk,
			),
			item("cluster-event", "Jadwal & lokasi", bErrN, bOk),
			item("cluster-service", "Paket", cErrN, cOk),
			item("cluster-price", "Harga", dErrN, dOk),
		];
	}, [
		stateErrors,
		channel,
		vendorName,
		referrerUserId,
		eventCategory,
		eventDate,
		serviceType,
		packageId,
		pendingHours,
		clientName,
		clientOrg,
		clientWa,
		basePrice,
		infoMenyusul,
	]);

	function handleCancel() {
		router.push("/operations");
	}

	/** Satu baris add-on (checkbox + qty); peringatan kalau tidak cocok paket. */
	function renderAddonRow(addon: AddonOption) {
		const qty = selectedAddons[addon.id];
		const enabled = qty !== undefined;
		const misfit = enabled && !visibleAddonIds.has(addon.id);
		return (
			<label
				key={addon.id}
				className={`flex cursor-pointer items-center gap-3 px-3 py-2.5 transition-colors hover:bg-muted/40 ${misfit ? "bg-amber-500/10" : ""}`}
				title={misfit ? "Tidak cocok dengan paket/pilihan ini" : undefined}
			>
				<input
					type="checkbox"
					checked={enabled}
					onChange={(e) => toggleAddon(addon.id, e.target.checked)}
					className="peer sr-only"
				/>
				<span
					aria-hidden
					className={`grid size-5 shrink-0 place-items-center rounded-md border transition-colors peer-focus-visible:ring-2 peer-focus-visible:ring-ring ${
						enabled
							? "border-[#059669] bg-[#059669] text-white"
							: "border-border-strong bg-card"
					}`}
				>
					{enabled ? <Check className="size-3.5" strokeWidth={3} /> : null}
				</span>
				<div className="min-w-0 flex-1">
					<div className="text-[13.5px] font-medium leading-snug text-foreground">
						{addon.name}
					</div>
					<div className="text-[12px] text-muted-foreground">
						<span data-nominal>{formatRupiah(addon.price)}</span> per{" "}
						{addon.unit}
						{enabled && addonPrices[addon.id] !== undefined ? (
							<span className="text-amber-700"> · harga kesepakatan</span>
						) : null}
					</div>
				</div>
				{enabled ? (
					<>
						{/* Harga satuan bisa diubah (kesepakatan / banner ukuran lain). */}
						{/* biome-ignore lint/a11y/noStaticElementInteractions: hanya menahan klik agar checkbox label tidak ikut */}
						<span
							onClick={(e) => e.preventDefault()}
							onKeyDown={(e) => e.stopPropagation()}
						>
							<MoneyInput
								value={priceOf(addon)}
								onValueChange={(v) =>
									setAddonPrices((prev) => {
										const next = { ...prev };
										if (v === addon.price) delete next[addon.id];
										else next[addon.id] = v;
										return next;
									})
								}
								className="h-8 w-28 shrink-0"
								aria-label={`Harga ${addon.name}`}
							/>
						</span>
						<input
							type="number"
							min={1}
							max={99}
							value={qty}
							onChange={(e) => setAddonQty(addon.id, Number(e.target.value))}
							onClick={(e) => e.stopPropagation()}
							className={`${inputClass.replace("w-full", "")} tabular h-8 w-16 shrink-0 text-right`}
						/>
						<span
							className="tabular shrink-0 text-right text-[13px] font-medium text-foreground"
							data-nominal
						>
							{formatRupiah(priceOf(addon) * qty)}
						</span>
					</>
				) : null}
			</label>
		);
	}

	function applyAddonPatch(patch: Record<string, number>) {
		setSelectedAddons((prev) => {
			const next = { ...prev };
			for (const [k, q] of Object.entries(patch)) {
				if (q > 0) next[k] = q;
				else delete next[k];
			}
			return next;
		});
	}

	function toggleAddon(id: string, enabled: boolean) {
		applyAddonPatch(
			pickAddon(
				ruleRows,
				(r) => selectedAddons[r] ?? 0,
				id,
				enabled ? selectedAddons[id] || 1 : 0,
				addonCtx,
			),
		);
	}

	function setAddonQty(id: string, qty: number) {
		const a = ruleRows.find((r) => r.id === id);
		const max = a ? addonMax(a) : null;
		setSelectedAddons((prev) => ({
			...prev,
			[id]: Math.max(1, max === null ? qty : Math.min(max, qty)),
		}));
	}

	/**
	 * Satu dropdown, dua jenis pilihan: paket konkret (uuid) atau paket
	 * sementara berbasis durasi ("dur:2") saat ukuran masih menyusul.
	 */
	// Ganti jumlah unit → harga dasar = harga paket × unit (selama belum diketik
	// manual). Harga khusus cukup lewat kolom diskon.
	// biome-ignore lint/correctness/useExhaustiveDependencies: hanya bereaksi ke jumlah unit
	useEffect(() => {
		if (basePriceTouched) return;
		const perUnit =
			selectedPkg?.base_price ??
			durationChoices.find((d) => String(d.hours) === pendingHours)?.price;
		if (perUnit) setBasePrice(perUnit * unitCount);
	}, [unitCount]);

	// Mingle Polaroid: Layout Polaroid (khusus Mingle) ikut terpilih otomatis —
	// add-on itulah selisih harganya (Rama 4 Des 2026). Lepas sendiri saat
	// ukuran/paket berganti karena aturan add-on menyembunyikannya.
	const layoutPolaroidId = addons.find(
		(a) => a.name === LAYOUT_POLAROID_MINGLE,
	)?.id;
	useEffect(() => {
		if (!layoutPolaroidId) return;
		const need = serviceType === "mingle" && frameSize === "polaroid";
		setSelectedAddons((prev) => {
			if (need === Boolean(prev[layoutPolaroidId])) return prev;
			const next = { ...prev };
			if (need) next[layoutPolaroidId] = 1;
			else delete next[layoutPolaroidId];
			return next;
		});
	}, [serviceType, frameSize, layoutPolaroidId]);

	// Guest Cam tanpa booth: satu paket (harga dari tier), tanpa ukuran & unit.
	// biome-ignore lint/correctness/useExhaustiveDependencies: hanya bereaksi ke service type
	useEffect(() => {
		if (serviceType !== "guest_cam") return;
		const only = packages.find((p) => p.category === "guest_cam");
		setUnitCount(1);
		if (only && packageId !== only.id) {
			setFrameSize("none");
			handlePackageChange(only.id);
		}
	}, [serviceType]);

	function handlePackageChange(value: string) {
		if (value.startsWith("dur:")) {
			const hours = Number(value.slice(4));
			setPackageId("");
			setPendingHours(String(hours));
			const opt = durationChoices.find((d) => d.hours === hours);
			if (opt && !basePriceTouched) setBasePrice(opt.price * unitCount);
			return;
		}
		setPackageId(value);
		setPendingHours("");
		if (value) {
			const pkg = packages.find((p) => p.id === value);
			// Ikuti harga paket selama owner belum menimpanya manual — termasuk
			// saat berpindah antar-paket berkali-kali.
			if (pkg && !basePriceTouched) {
				setBasePrice(pkg.base_price * unitCount);
			}
		}
	}

	/**
	 * Ganti ukuran = ganti paket, otomatis dan terlihat.
	 *
	 * • menyusul → 2R : durasi sementara dikunci jadi paket 2R durasi yang sama
	 * • 2R → 4R       : paket ditukar ke padanannya di 4R (durasi dipertahankan)
	 * • 2R → menyusul : paket dilepas, tinggal durasinya
	 *
	 * Tujuannya satu: tidak pernah ada momen di mana ukuran event dan ukuran
	 * paket berbeda isi.
	 */
	function handleFrameChange(next: string) {
		setFrameSize(next);

		if (packageId) {
			const swapped = swapPackageFrame(packages, packageId, next || null);
			if (swapped) {
				if (swapped.id !== packageId) {
					setPackageId(swapped.id);
					if (!basePriceTouched) setBasePrice(swapped.base_price * unitCount);
					toast.success(`Paket ikut disesuaikan → ${swapped.name}`);
				}
				setPendingHours("");
				return;
			}
			// Tidak ada padanan (mis. ukuran dikosongkan lagi): simpan durasinya
			// supaya kesepakatan dengan klien tidak hilang, paketnya dilepas.
			const cur = packages.find((p) => p.id === packageId);
			setPackageId("");
			if (cur) {
				setPendingHours(String(cur.duration_hours));
				toast.info(
					next
						? `Belum ada paket ${cur.duration_hours} jam untuk ukuran ${next} — pilih paketnya manual.`
						: `Ukuran jadi menyusul — paket disimpan sebagai "${cur.duration_hours} jam · ukuran menyusul".`,
				);
			}
			return;
		}

		if (pendingHours && next) {
			const exact = resolvePackage(
				packages,
				serviceType || null,
				Number(pendingHours),
				next,
			);
			if (exact) {
				setPackageId(exact.id);
				setPendingHours("");
				if (!basePriceTouched) setBasePrice(exact.base_price * unitCount);
				toast.success(`Ukuran ${next} → paket dikunci: ${exact.name}`);
			}
		}
	}

	/** PIC milik vendor terpilih (satu vendor bisa punya beberapa sales). */
	const vendorPics =
		vendorOptions.find(
			(v) => v.name.trim().toLowerCase() === vendorName.trim().toLowerCase(),
		)?.pics ?? [];

	function handleVendorAutoFill(name: string) {
		// Match against vendor master by case-insensitive trimmed name —
		// users may free-text-type with slight casing variance.
		const lookup = name.trim().toLowerCase();
		const found = vendorOptions.find(
			(v) => v.name.trim().toLowerCase() === lookup,
		);
		setVendorName(name);
		if (found?.pic_name) setVendorPicName(found.pic_name);
		if (found?.contact) setVendorContact(found.contact);
		// Harga sudah disepakati di quotation/invoice DP → jangan pasang komisi
		// default vendor diam-diam; diskon di dokumen itu bisa jadi sudah jatah
		// vendor (PT. BIPO, 28 Okt 2026: 250rb terpotong dua kali).
		if (sourceDoc) {
			setVendorCommissionValue("0");
			return;
		}
		// Apply commission scheme defaults from vendor master.
		if (found?.commission_mode) setVendorCommissionMode(found.commission_mode);
		if (found?.commission_value_type) {
			setVendorCommissionValueType(found.commission_value_type);
		}
		if (found?.commission_value != null) {
			setVendorCommissionValue(String(found.commission_value));
		} else if (found?.commission_rate != null) {
			// Legacy fallback (vendor master without new fields populated)
			setVendorCommissionValue(String(found.commission_rate));
		}
	}

	/**
	 * Yang terisi sebagai klien ternyata EO/WO (kasus invoice Labiru Tour):
	 * pindahkan nama + orang + WA-nya ke blok EO sekali klik, kosongkan klien
	 * supaya owner mengisi pemilik acara yang sebenarnya.
	 */
	function switchToEo(dariDaftar = false) {
		const eo = clientOrg.trim();
		const person = (bookerName || picName).trim();
		setChannel("vendor");
		if (eo) handleVendorAutoFill(eo);
		if (person && !vendorPicName) setVendorPicName(person);
		if (clientWa && !vendorContact) setVendorContact(clientWa);
		// Dokumennya sudah ditujukan ke EO itu → invoice tetap ke EO.
		if (eo) setBillToVendor(true);
		setBookerSameAsClient(false);
		setBookerSameAsVendor(true);
		setClientOrg("");
		setClientNameTouched(false);
		toast.success(
			eo
				? `${eo}${dariDaftar ? " ada di daftar EO, jadi" : ""} dipindah ke bagian EO. Isi klien pemilik acaranya.`
				: "Isi nama EO di bagian 2, lalu klien pemilik acaranya.",
		);
		requestAnimationFrame(() =>
			document.getElementById("client_org_input")?.focus(),
		);
	}

	// Dokumen ditujukan ke nama yang ada di daftar EO/rekanan (mis. Labiru Tour
	// setelah sekali tersimpan) → langsung jadikan EO, sekali saat form dibuka.
	const autoEoDone = useRef(false);
	// biome-ignore lint/correctness/useExhaustiveDependencies: sekali saat mount
	useEffect(() => {
		if (autoEoDone.current || !sourceDoc || channel !== "direct") return;
		autoEoDone.current = true;
		const name = clientOrg.trim().toLowerCase();
		if (name && vendorOptions.some((v) => v.name.trim().toLowerCase() === name))
			switchToEo(true);
	}, []);

	/**
	 * Venue dipilih dari master → alamat/kota/provinsi/Maps ikut terisi.
	 *
	 * Hanya mengisi yang MASIH KOSONG. Owner yang sudah mengetik alamat khusus
	 * untuk event ini (mis. "Ballroom lantai 3") tidak boleh ketimpa alamat
	 * umum venue cuma karena namanya cocok.
	 */
	function handleVenueAutoFill(name: string) {
		setVenueName(name);
		const lookup = name.trim().toLowerCase();
		const found = venueOptions.find(
			(v) => v.name.trim().toLowerCase() === lookup,
		);
		if (!found) return;
		if (found.address && !venueAddress.trim()) {
			setVenueAddress(found.address);
			setAddressTouched(true);
		}
		if (found.city && !venueCity.trim()) {
			setVenueCity(found.city);
			setCityTouched(true);
		}
		if (found.province && !venueProvince.trim()) {
			setVenueProvince(found.province);
		}
		if (found.google_maps_url && !mapsUrl.trim()) {
			setMapsUrl(found.google_maps_url);
		}
	}

	/**
	 * Tab Maps dibuka TANPA `noopener` supaya handle-nya bisa disimpan — itu
	 * satu-satunya cara menutupnya lagi begitu URL-nya ditempel balik ke form.
	 * Yang dibuka cuma google.com/maps (tujuan tetap, bukan URL dari data), jadi
	 * risiko reverse-tabnabbing tidak berlaku di sini.
	 */
	function openMapsSearch() {
		const query = [venueName, venueCity].filter(Boolean).join(", ");
		if (!query) return;
		const url = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`;
		mapsWindowRef.current = window.open(url, "tetra-maps-picker");
	}

	/** Tutup tab Maps yang kita buka sendiri (kalau masih terbuka). */
	function closeMapsTab() {
		const w = mapsWindowRef.current;
		mapsWindowRef.current = null;
		if (!w || w.closed) return;
		try {
			w.close();
		} catch {
			// Browser menolak menutup tab — bukan hal fatal, biarkan terbuka.
		}
	}

	/**
	 * Paste URL Maps = pekerjaan di tab sebelah sudah selesai → tutup tabnya,
	 * balikkan fokus ke form. Hanya untuk URL yang benar-benar dari Maps.
	 */
	function handleMapsUrlChange(value: string) {
		setMapsUrl(value);
		if (isGoogleMapsUrl(value)) closeMapsTab();
	}

	const showReferrerBlock = channel === "vendor" || channel === "relasi";
	const [grossUpOpen, setGrossUpOpen] = useState(false);
	const showGrossUp =
		grossUpOpen ||
		grossUp > 0 ||
		["corporate", "gathering", "instansi"].includes(eventCategory);

	// Nomor bagian dihitung dari urutan yang tampil — tanpa lompatan saat
	// bagian EO/relasi atau desain frame tidak muncul.
	const frameShown = frameRelevan && frameSize !== "none";
	const stepOrder = [
		"source",
		showReferrerBlock && "referrer",
		"sales",
		"klien",
		"kontak",
		"jadwal",
		"lokasi",
		"layanan",
		"backdrop",
		frameShown && "desain",
		"addon",
		"bonus",
		"harga",
	].filter(Boolean);
	const stepOf = (k: string) => stepOrder.indexOf(k) + 1;

	const backdropMissing = !backdropId;

	function handleDismissError() {
		if (saveOverlay?.kind === "error" && saveOverlay.fields.length > 0) {
			const firstField = saveOverlay.fields[0]?.name;
			if (firstField) {
				// 1) Prefer the <label htmlFor={name}> — always visible if its
				//    Section is rendered. Hidden inputs share `name` with their
				//    visible siblings, so matching on label avoids landing on a
				//    display:none element.
				let target: HTMLElement | null = document.querySelector<HTMLElement>(
					`label[for="${firstField}"]`,
				);
				// 2) Fallback: first VISIBLE input with this name (skip hidden).
				if (!target) {
					const candidates = document.querySelectorAll<HTMLElement>(
						`[name="${firstField}"]`,
					);
					for (const el of Array.from(candidates)) {
						const isHidden =
							el instanceof HTMLInputElement && el.type === "hidden";
						if (!isHidden && el.offsetParent !== null) {
							target = el;
							break;
						}
					}
				}
				if (target) {
					const targetEl = target;
					targetEl.scrollIntoView({ behavior: "smooth", block: "center" });
					setTimeout(() => {
						const focusable = (
							targetEl.matches("input,textarea,select,button")
								? targetEl
								: targetEl.parentElement?.querySelector(
										"input:not([type=hidden]),textarea,select,button",
									)
						) as HTMLInputElement | null;
						focusable?.focus({ preventScroll: true });
					}, 350);
				}
			}
		}
		setSaveOverlay(null);
	}

	return (
		<TooltipProvider>
			{saveOverlay && (
				<SavePopup state={saveOverlay} onDismissError={handleDismissError} />
			)}
			<div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_280px]">
				<form
					ref={formRef}
					id="booking-form"
					action={formAction}
					className="space-y-8"
					onKeyDown={(e) => {
						// Block accidental Enter-to-submit dari text/number/tel inputs
						// (esp. Combobox di mana Enter biasanya commit free-text input,
						// bukan kirim form). User wajib klik tombol "Save as draft" di
						// bottom bar. Textarea + submit button tetap berperilaku normal.
						if (e.key !== "Enter") return;
						const target = e.target as HTMLElement;
						if (target.tagName === "TEXTAREA") return;
						if (
							target.tagName === "BUTTON" &&
							(target as HTMLButtonElement).type === "submit"
						) {
							return;
						}
						e.preventDefault();
					}}
				>
					<MobileGroupNav items={navItems} />
					{stateErrors?._form && (
						<div className="rounded-md border border-destructive bg-destructive/10 p-3">
							<p className="text-fluid-body font-medium text-destructive">
								{stateErrors!._form[0]}
							</p>
						</div>
					)}

					{/* === 1. CHANNEL (Cluster A anchor — id on the section itself so
					    it's the first flow child; a separate empty div would push
					    Section 1 down by space-y-8 and misalign it with the rail). === */}
					<GroupHeading id="cluster-source" title="Yang booking & klien" />
					<Section
						step={stepOf("source")}
						title="Sumber booking"
						description="Pilih dulu dari mana booking ini datang — selanjutnya form akan menyesuaikan."
					>
						<Field
							label="Sumber"
							name="channel"
							error={err("channel")}
							required
						>
							<Combobox
								value={channel}
								onValueChange={setChannel}
								options={CHANNEL_OPTIONS.map(([value, label]) => ({
									value,
									label,
								}))}
								placeholder="Pilih channel"
								allowFreeText={false}
								aria-invalid={!!err("channel")}
							/>
							<input type="hidden" name="channel" value={channel} required />
							{sourceInvoiceId ? (
								<input
									type="hidden"
									name="source_invoice_id"
									value={sourceInvoiceId}
								/>
							) : null}
							{sourceQuotationId ? (
								<input
									type="hidden"
									name="source_quotation_id"
									value={sourceQuotationId}
								/>
							) : null}
							{sourceInboxId ? (
								<input
									type="hidden"
									name="source_inbox_id"
									value={sourceInboxId}
								/>
							) : null}
						</Field>
					</Section>

					{/* === 2. REFERRER (dependent on channel) === */}
					{showReferrerBlock && (
						<div className="fade-in-on-mount">
							<Section
								step={stepOf("referrer")}
								title={
									channel === "vendor"
										? "EO / WO / vendor yang booking"
										: "Direferensikan oleh"
								}
								description={
									channel === "vendor"
										? "Pilih vendor existing atau ketik manual (otomatis tersimpan untuk booking berikutnya)."
										: "Pilih relasi yang mereferensikan klien ini ke kita."
								}
							>
								{channel === "vendor" && (
									<div className="fade-in-on-mount space-y-4">
										<Field
											label="Nama EO / vendor (perusahaan)"
											name="vendor_name"
											error={err("vendor_name")}
											hint="Pilih dari daftar, atau ketik nama baru (tersimpan otomatis)."
											required
										>
											<Combobox
												value={vendorName}
												onValueChange={handleVendorAutoFill}
												options={vendorOptions.map(
													(v): ComboboxOption => ({
														value: v.name,
														label: v.name,
														sublabel: [
															v.pic_name,
															v.contact,
															v.commission_rate != null
																? `${v.commission_rate}%`
																: null,
														]
															.filter(Boolean)
															.join(" · "),
													}),
												)}
												placeholder="cth. Partner Organizer"
												allowFreeText
												emptyMessage="Vendor baru — akan auto-create di master saat save"
												aria-label="Nama vendor"
											/>
											<input
												type="hidden"
												name="vendor_name"
												value={vendorName}
											/>
										</Field>
										<div className="grid gap-6 md:grid-cols-2">
											<Field
												label="Nama orangnya (PIC)"
												name="vendor_pic_name"
												error={err("vendor_pic_name")}
												tooltip="Orang yang kita kontak dari vendor (mis. nama salesnya)."
											>
												<Combobox
													value={vendorPicName}
													onValueChange={(name) => {
														setVendorPicName(name);
														// PIC lama → WA-nya ikut terisi; nama baru biarkan
														// WA diketik manual (tersimpan untuk booking berikutnya).
														const pic = vendorPics.find(
															(p) =>
																p.name.toLowerCase() ===
																name.trim().toLowerCase(),
														);
														if (pic?.contact) setVendorContact(pic.contact);
													}}
													options={vendorPics.map((p) => ({
														value: p.name,
														label: p.name,
														sublabel: p.contact ?? undefined,
													}))}
													placeholder="Pilih atau ketik PIC baru"
													allowFreeText
													emptyMessage="PIC baru — tersimpan untuk booking berikutnya"
													aria-label="Nama PIC vendor"
												/>
												<input
													type="hidden"
													name="vendor_pic_name"
													value={vendorPicName}
												/>
											</Field>
											<Field
												label="WA PIC"
												name="vendor_contact"
												error={err("vendor_contact")}
												tooltip="Kontak utama buat koordinasi event. Format bebas, dirapikan otomatis."
											>
												<input
													type="tel"
													value={vendorContact}
													onChange={(e) => setVendorContact(e.target.value)}
													placeholder="0812-3456-7890"
													className={`${inputClass} tabular`}
												/>
												<input
													type="hidden"
													name="vendor_contact"
													value={vendorContact}
												/>
											</Field>
										</div>
										<div className="space-y-2">
											<div className="space-y-1">
												<span className="text-[13px] font-medium text-foreground">
													Invoice & kuitansi ditujukan ke
												</span>
												<p className="text-[12px] text-muted-foreground">
													Vendor = ditagih ke {vendorName || "vendor"}, u.p. PIC
													vendor. Klien langsung = vendor meneruskan ke
													kliennya.
												</p>
											</div>
											<div className="flex flex-wrap gap-2">
												{(
													[
														[true, "Vendor"],
														[false, "Klien langsung"],
													] as const
												).map(([v, label]) => (
													<button
														key={label}
														type="button"
														onClick={() => setBillToVendor(v)}
														aria-pressed={billToVendor === v}
														className={`h-11 sm:h-9 rounded-full border px-4 text-fluid-caption font-medium transition ${
															billToVendor === v
																? "border-[#059669] bg-[#059669] text-white"
																: "border-border-default text-foreground/70 hover:bg-secondary"
														}`}
													>
														{label}
													</button>
												))}
											</div>
										</div>
										{sourceDoc ? (
											<p className="text-[12px] text-muted-foreground">
												Harga sudah disepakati di {sourceDoc.number}, jadi
												komisi vendor tidak diisi otomatis. Isi hanya kalau
												memang ada komisi di luar diskon dokumen itu.
											</p>
										) : null}
										{discount > 0 && vendorCommissionAmount > 0 ? (
											<div className="flex items-start gap-2 rounded-md border border-amber-500/30 bg-amber-500/10 p-3 text-fluid-caption text-amber-900 dark:text-amber-200">
												<AlertTriangle className="mt-0.5 size-4 shrink-0" />
												<p>
													Ada diskon{" "}
													<span className="tabular">
														{formatRupiah(discount)}
													</span>{" "}
													dan{" "}
													{vendorCommissionMode === "upfront_cut"
														? "potongan"
														: "komisi"}{" "}
													vendor{" "}
													<span className="tabular">
														{formatRupiah(vendorCommissionAmount)}
													</span>{" "}
													sekaligus. Kalau diskon itu sudah jatah vendor, isi
													komisi 0 supaya tidak terpotong dua kali.
												</p>
											</div>
										) : null}
										{/* Commission scheme — mode + type segmented controls */}
										<div className="space-y-3">
											<div className="space-y-1">
												<span className="text-[13px] font-medium text-foreground">
													Skema Komisi
												</span>
												<p className="text-[12px] text-muted-foreground">
													Default dari master vendor; override per event kalau
													perlu.
												</p>
											</div>
											<div className="grid gap-2 sm:grid-cols-2">
												<button
													type="button"
													role="radio"
													aria-checked={vendorCommissionMode === "commission"}
													onClick={() => setVendorCommissionMode("commission")}
													className={`flex items-start gap-2.5 rounded-md border p-3 text-left transition-colors ${
														vendorCommissionMode === "commission"
															? "border-primary bg-primary/5"
															: "border-border-default bg-card hover:border-border-strong hover:bg-secondary/40"
													}`}
												>
													<span
														className={`mt-0.5 grid size-4 shrink-0 place-items-center rounded-full border-2 transition-colors ${
															vendorCommissionMode === "commission"
																? "border-primary"
																: "border-border-strong"
														}`}
													>
														{vendorCommissionMode === "commission" && (
															<span className="size-2 rounded-full bg-primary" />
														)}
													</span>
													<span className="flex flex-col gap-0.5">
														<span className="text-[13px] font-medium text-foreground">
															Komisi Langsung
														</span>
														<span className="text-[11px] leading-snug text-muted-foreground">
															Klien bayar Tetra full, Tetra transfer komisi ke
															vendor.
														</span>
													</span>
												</button>
												<button
													type="button"
													role="radio"
													aria-checked={vendorCommissionMode === "upfront_cut"}
													onClick={() => setVendorCommissionMode("upfront_cut")}
													className={`flex items-start gap-2.5 rounded-md border p-3 text-left transition-colors ${
														vendorCommissionMode === "upfront_cut"
															? "border-primary bg-primary/5"
															: "border-border-default bg-card hover:border-border-strong hover:bg-secondary/40"
													}`}
												>
													<span
														className={`mt-0.5 grid size-4 shrink-0 place-items-center rounded-full border-2 transition-colors ${
															vendorCommissionMode === "upfront_cut"
																? "border-primary"
																: "border-border-strong"
														}`}
													>
														{vendorCommissionMode === "upfront_cut" && (
															<span className="size-2 rounded-full bg-primary" />
														)}
													</span>
													<span className="flex flex-col gap-0.5">
														<span className="text-[13px] font-medium text-foreground">
															Potongan Langsung
														</span>
														<span className="text-[11px] leading-snug text-muted-foreground">
															Vendor potong dari base price — nominal tetap atau
															persen. Tetra terima sisanya.
														</span>
													</span>
												</button>
											</div>
											<input
												type="hidden"
												name="vendor_commission_mode"
												value={vendorCommissionMode}
											/>
										</div>

										{vendorCommissionMode === "commission" ? (
											<div className="grid gap-4 md:grid-cols-2">
												<ValueTypeToggle
													value={vendorCommissionValueType}
													onChange={setVendorCommissionValueType}
													name="vendor_commission_value_type"
												/>
												<Field
													label={
														vendorCommissionValueType === "percent"
															? "Komisi Vendor (%)"
															: "Komisi Vendor (Rp)"
													}
													name="vendor_commission_value"
													error={err("vendor_commission_value")}
													hint={
														vendorCommissionValueType === "percent"
															? "Persentase dari grand total. Standar 10%."
															: "Nominal flat yang Tetra bayar ke vendor per event."
													}
												>
													<div className="relative">
														{vendorCommissionValueType === "flat" && (
															<span className="absolute left-3 top-1/2 -translate-y-1/2 text-[13px] text-muted-foreground">
																Rp
															</span>
														)}
														{vendorCommissionValueType === "percent" ? (
															<input
																type="number"
																min={0}
																max={100}
																step={0.5}
																value={vendorCommissionValue}
																onChange={(e) =>
																	setVendorCommissionValue(e.target.value)
																}
																placeholder="10"
																className={`${inputClass} tabular`}
															/>
														) : (
															<RupiahInput
																value={vendorCommissionValue}
																onValueChange={(n) =>
																	setVendorCommissionValue(
																		n > 0 ? String(n) : "",
																	)
																}
																prefixLabel={null}
																placeholder="500.000"
																className={`${inputClass} pl-9`}
															/>
														)}
														{vendorCommissionValueType === "percent" && (
															<span className="absolute right-3 top-1/2 -translate-y-1/2 text-[13px] text-muted-foreground">
																%
															</span>
														)}
													</div>
													<input
														type="hidden"
														name="vendor_commission_value"
														value={vendorCommissionValue}
													/>
												</Field>
											</div>
										) : (
											<div className="space-y-3">
												<div className="grid gap-4 md:grid-cols-2">
													<ValueTypeToggle
														value={vendorCommissionValueType}
														onChange={setVendorCommissionValueType}
														name="vendor_commission_value_type"
													/>
													<Field
														label={
															vendorCommissionValueType === "percent"
																? "Potongan Vendor (%)"
																: "Potongan Vendor (Rp)"
														}
														name="vendor_commission_value"
														error={err("vendor_commission_value")}
														hint={
															vendorCommissionValueType === "percent"
																? "Persentase dari base price paket. Standar 10%."
																: "Nominal tetap yang vendor potong dari base price per event."
														}
													>
														<div className="relative">
															{vendorCommissionValueType === "flat" && (
																<span className="absolute left-3 top-1/2 -translate-y-1/2 text-[13px] text-muted-foreground">
																	Rp
																</span>
															)}
															{vendorCommissionValueType === "percent" ? (
																<input
																	type="number"
																	min={0}
																	max={100}
																	step={0.5}
																	value={vendorCommissionValue}
																	onChange={(e) =>
																		setVendorCommissionValue(e.target.value)
																	}
																	placeholder="10"
																	className={`${inputClass} tabular`}
																/>
															) : (
																<RupiahInput
																	value={vendorCommissionValue}
																	onValueChange={(n) =>
																		setVendorCommissionValue(
																			n > 0 ? String(n) : "",
																		)
																	}
																	prefixLabel={null}
																	placeholder="500.000"
																	className={`${inputClass} pl-9`}
																/>
															)}
															{vendorCommissionValueType === "percent" && (
																<span className="absolute right-3 top-1/2 -translate-y-1/2 text-[13px] text-muted-foreground">
																	%
																</span>
															)}
															<input
																type="hidden"
																name="vendor_commission_value"
																value={vendorCommissionValue}
															/>
														</div>
													</Field>
												</div>

												{/* Live preview of vendor cut math. Numbers update as user
									    edits base_price (in Financial section), the percent/flat
									    toggle, or the potongan value. */}
												<div className="rounded-md border border-border-default bg-surface-3/40 p-3">
													<div className="eyebrow mb-1.5">Skema potongan</div>
													<dl className="space-y-1 text-[13px]">
														<div className="flex items-baseline justify-between gap-3">
															<dt className="text-muted-foreground">
																Base price (paket)
															</dt>
															<dd className="tabular font-medium text-foreground">
																{formatRupiah(basePrice || 0)}
															</dd>
														</div>
														<div className="flex items-baseline justify-between gap-3">
															<dt className="text-muted-foreground">
																Potongan vendor
																{vendorCommissionValueType === "percent" &&
																Number(vendorCommissionValue) > 0
																	? ` (${Number(vendorCommissionValue)}%)`
																	: ""}
															</dt>
															<dd className="tabular font-medium text-rose-600 dark:text-rose-400">
																− {formatRupiah(vendorCommissionAmount)}
															</dd>
														</div>
														<div className="flex items-baseline justify-between gap-3 border-t border-border-default pt-1.5">
															<dt className="text-[13px] font-medium text-foreground">
																Tetra terima
															</dt>
															<dd className="tabular font-semibold text-emerald-600 dark:text-emerald-400">
																{formatRupiah(
																	Math.max(
																		0,
																		(basePrice || 0) - vendorCommissionAmount,
																	),
																)}
															</dd>
														</div>
													</dl>
													<p className="mt-2 text-[11px] leading-snug text-muted-foreground">
														Beda dari{" "}
														<span className="font-medium">Discount</span> di
														section Financial: discount = potongan untuk klien
														(klien bayar lebih sedikit). Potongan vendor =
														vendor ambil fee dari payment flow.
													</p>
												</div>
											</div>
										)}

										{/* Legacy hidden inputs for back-compat with the server action
							    schema. vendor_commission_rate filled only for
							    commission+percent mode to preserve old aggregation paths. */}
										<input
											type="hidden"
											name="vendor_commission_rate"
											value={
												vendorCommissionMode === "commission" &&
												vendorCommissionValueType === "percent"
													? vendorCommissionValue
													: ""
											}
										/>
										<input
											type="hidden"
											name="vendor_commission_amount"
											value=""
										/>
									</div>
								)}
								{channel === "relasi" && (
									<>
										<Field
											label="Relasi (User Tetra)"
											name="referrer_user_id"
											error={err("referrer_user_id")}
											hint="Cari nama owner/crew."
											required
										>
											<Combobox
												value={referrerUserId}
												onValueChange={setReferrerUserId}
												options={relasiOptions.map(
													(r): ComboboxOption => ({
														value: r.id,
														label: r.full_name,
														sublabel: r.role,
													}),
												)}
												placeholder="Cari nama relasi…"
												allowFreeText={false}
												emptyMessage="Nggak ketemu — cek daftar di Settings → Tim"
												aria-label="Cari relasi"
											/>
											<input
												type="hidden"
												name="referrer_user_id"
												value={referrerUserId}
											/>
											<input type="hidden" name="referrer_type" value="owner" />
										</Field>
										<Field
											label="Komisi relasi"
											name="referrer_commission"
											error={err("referrer_commission")}
											hint="Biasanya Rp100.000, boleh diubah."
										>
											<RupiahInput
												value={referrerCommission}
												onValueChange={(n) =>
													setReferrerCommission(n > 0 ? String(n) : "")
												}
												placeholder="100.000"
												className={inputClass}
											/>
											<input
												type="hidden"
												name="referrer_commission"
												value={referrerCommission}
											/>
										</Field>
									</>
								)}
							</Section>
						</div>
					)}
					{/* Komisi sales Tetra berlaku di SEMUA channel: event dari vendor/
					    relasi pun sales/admin yang closing tetap dapat komisinya sendiri
					    (di luar komisi mitra). Boleh dikosongkan & diisi saat settle. */}
					{
						<div className="fade-in-on-mount">
							<Section
								step={stepOf("sales")}
								defaultOpen={Boolean(get("sales_user_id"))}
								title="Sales Tetra"
								description="Opsional — sales/admin yang closing acara ini."
							>
								<Field
									label="Sales Tetra"
									name="sales_user_id"
									error={err("sales_user_id")}
								>
									<Combobox
										value={salesUserId}
										onValueChange={(v) => {
											setSalesUserId(v);
											// Sales baru dipilih & nominal masih kosong → sarankan
											// 100rb (tetap boleh diubah/dinolkan). Sales dikosongkan
											// → nolkan juga, jangan tinggalkan komisi tanpa penerima.
											if (v && salesCommission.trim() === "") {
												setSalesCommission("100000");
											} else if (!v) {
												setSalesCommission("");
											}
										}}
										options={relasiOptions.map(
											(r): ComboboxOption => ({
												value: r.id,
												label: r.full_name,
												sublabel: r.role,
											}),
										)}
										placeholder="Cari nama sales…"
										allowFreeText={false}
										emptyMessage="Nggak ketemu — cek daftar di Settings → Tim"
										aria-label="Cari sales"
									/>
									<input
										type="hidden"
										name="sales_user_id"
										value={salesUserId}
									/>
								</Field>
								<Field
									label="Komisi sales"
									name="direct_sales_commission"
									error={err("direct_sales_commission")}
									hint="Boleh Rp0 atau diisi nanti saat settle. Biasanya Rp50.000–100.000."
								>
									<div className="space-y-2">
										<div className="flex flex-wrap gap-1.5">
											{SALES_COMMISSION_PRESETS.map((preset) => {
												const active =
													(Number(salesCommission) || 0) === preset.amount &&
													salesCommission.trim() !== "";
												return (
													<button
														key={preset.amount}
														type="button"
														onClick={() =>
															setSalesCommission(String(preset.amount))
														}
														className={`press-down tabular h-11 sm:h-8 rounded-full border px-3 text-[13px] transition-colors ${
															active
																? "border-primary bg-primary text-primary-foreground"
																: "border-border-default bg-background text-muted-foreground hover:bg-muted hover:text-foreground"
														}`}
													>
														{preset.label}
													</button>
												);
											})}
										</div>
										<RupiahInput
											value={salesCommission}
											onValueChange={(n) =>
												setSalesCommission(n > 0 ? String(n) : "")
											}
											className={inputClass}
										/>
										{(Number(salesCommission) || 0) > 0 && !salesUserId ? (
											<p className="text-[11px] font-medium text-rose-600">
												Pilih dulu sales penerimanya — kalau tidak, komisinya
												tidak dicatat.
											</p>
										) : null}
									</div>
									<input
										type="hidden"
										name="direct_sales_commission"
										value={
											salesCommission.trim() === "" ? "0" : salesCommission
										}
									/>
								</Field>
							</Section>
						</div>
					}
					{!showReferrerBlock && (
						<>
							<input type="hidden" name="vendor_name" value="" />
							<input type="hidden" name="vendor_pic_name" value="" />
							<input type="hidden" name="vendor_contact" value="" />
							<input type="hidden" name="vendor_commission_rate" value="" />
							<input type="hidden" name="vendor_commission_amount" value="" />
							<input type="hidden" name="referrer_user_id" value="" />
							<input type="hidden" name="referrer_type" value="" />
							<input type="hidden" name="referrer_commission" value="" />
						</>
					)}

					{/* === 3. EVENT TYPE + Category sub-fields === */}
					<Section
						step={stepOf("klien")}
						title="Klien & acara"
						description={
							channel === "vendor"
								? `Klien = pemilik acara (perusahaan, pengantin, yang ultah), bukan EO${vendorName ? ` ${vendorName}` : ""}. Kosongkan kalau EO belum menyebutkan kliennya.`
								: "Klien = pemilik acara (perusahaan, pengantin, yang ultah). Pembooking diisi di bagian Kontak."
						}
					>
						<Field
							label="Kategori acara"
							name="event_category"
							error={err("event_category")}
							required
						>
							<Combobox
								value={eventCategory}
								onValueChange={(v) => {
									setEventCategory(v);
								}}
								placeholder="Pilih kategori"
								options={eventTypes.map((t) => ({
									value: t.code,
									label: t.label,
								}))}
								allowFreeText={false}
								aria-invalid={!!err("event_category")}
							/>
							<input
								type="hidden"
								name="event_category"
								value={eventCategory}
								required
							/>
						</Field>

						{channel !== "vendor" ? (
							<div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-border-default bg-surface-2 px-3 py-2">
								<span className="text-[13px] text-muted-foreground">
									Yang booking EO / WO atas nama kliennya?
								</span>
								<button
									type="button"
									onClick={() => switchToEo()}
									className="h-11 sm:h-9 rounded-full border border-border-default bg-card px-3 text-[13px] font-medium transition-colors hover:bg-secondary"
								>
									{clientOrg.trim()
										? `${clientOrg.trim()} itu EO, bukan klien`
										: "Ya, dibooking EO / WO"}
								</button>
							</div>
						) : null}

						<div className="grid gap-3 sm:grid-cols-2">
							<Field
								label={nameTpl.client.label}
								name="client_org"
								error={err("client_org")}
								tooltip="Pemilik acara. Bukan nama acara, bukan orang yang booking, bukan vendor/EO."
								hint={
									channel === "vendor"
										? "Opsional untuk acara lewat EO"
										: undefined
								}
							>
								<div className="flex items-stretch gap-2">
									<input
										id="client_org_input"
										type="text"
										name="client_org"
										value={clientOrg}
										onChange={(e) => setClientOrg(e.target.value)}
										readOnly={menyusul("klien")}
										placeholder={
											menyusul("klien")
												? "Menyusul"
												: nameTpl.client.placeholder
										}
										className={`${inputClass} min-w-0 flex-1 ${menyusul("klien") ? "opacity-60" : ""}`}
									/>
									<TbcToggle
										active={menyusul("klien")}
										onClick={() =>
											toggleMenyusul("klien", () => setClientOrg(""))
										}
									/>
								</div>
							</Field>
							<Field
								label={nameTpl.title.label}
								name="event_title"
								error={err("event_title")}
							>
								<div className="flex items-stretch gap-2">
									<input
										type="text"
										name="event_title"
										value={eventTitle}
										onChange={(e) => setEventTitle(e.target.value)}
										readOnly={menyusul("nama_acara")}
										placeholder={
											menyusul("nama_acara")
												? "Menyusul"
												: nameTpl.title.placeholder
										}
										className={`${inputClass} min-w-0 flex-1 ${menyusul("nama_acara") ? "opacity-60" : ""}`}
									/>
									<TbcToggle
										active={menyusul("nama_acara")}
										onClick={() =>
											toggleMenyusul("nama_acara", () => setEventTitle(""))
										}
									/>
								</div>
							</Field>
						</div>

						<Field
							label="Judul di daftar event"
							name="client_name"
							error={err("client_name")}
							tooltip="Yang tampil di list operations, kalender, bot & notifikasi. Otomatis dari klien + nama acara."
							hint={
								clientNameTouched ? (
									<button
										type="button"
										onClick={() => setClientNameTouched(false)}
										className="text-link hover:underline"
									>
										Kembalikan ke otomatis
									</button>
								) : (
									"Otomatis dari klien + nama acara. Boleh diubah."
								)
							}
							required
						>
							<input
								type="text"
								required
								value={clientName}
								onChange={(e) => {
									setClientName(e.target.value);
									setClientNameTouched(true);
								}}
								placeholder="cth. PT Mahaka — Annual Gathering 2026"
								className={inputClass}
							/>
							<input
								type="hidden"
								name="client_name"
								value={clientName}
								required
							/>
						</Field>

						<Field
							label="Instagram klien"
							name="client_instagram"
							error={err("client_instagram")}
							tooltip="Supaya tim sosmed bisa nge-tag klien waktu posting. Crew juga bisa lihat."
							hint="Lebih dari satu? Pisahkan dengan koma."
						>
							<div className="flex items-stretch gap-2">
								<input
									type="text"
									name="client_instagram"
									value={clientInstagram}
									onChange={(e) => setClientInstagram(e.target.value)}
									readOnly={menyusul("instagram")}
									placeholder={
										menyusul("instagram")
											? "Menyusul"
											: "@namapengantin, @pasangannya"
									}
									autoCapitalize="none"
									autoCorrect="off"
									spellCheck={false}
									className={`${inputClass} min-w-0 flex-1 ${menyusul("instagram") ? "opacity-60" : ""}`}
								/>
								<TbcToggle
									active={menyusul("instagram")}
									onClick={() =>
										toggleMenyusul("instagram", () => setClientInstagram(""))
									}
								/>
							</div>
						</Field>

						<Field
							label="Foto boleh ditampilkan"
							name="photo_consent"
							error={err("photo_consent")}
							tooltip="Izin klien supaya beberapa foto acaranya boleh ditampilkan di Instagram & galeri Tetra. Booking dari web terisi otomatis dari centang klien."
						>
							<div className="flex flex-wrap gap-2">
								{(
									[
										["", "Belum ditanya"],
										["yes", "Boleh"],
										["no", "Tidak"],
									] as const
								).map(([v, l]) => (
									<button
										key={v || "none"}
										type="button"
										onClick={() => setPhotoConsent(v)}
										aria-pressed={photoConsent === v}
										className={`h-11 sm:h-9 rounded-full border px-4 text-[13px] font-medium transition-colors ${
											photoConsent === v
												? "border-transparent bg-foreground text-background"
												: "border-border-default bg-card hover:bg-secondary"
										}`}
									>
										{l}
									</button>
								))}
							</div>
							<input type="hidden" name="photo_consent" value={photoConsent} />
						</Field>

						<div className="grid gap-3 sm:grid-cols-2">
							<Field
								label="Nama kontak klien"
								name="klien_name"
								error={err("klien_name")}
								tooltip="Orang di pihak klien (mis. Bu Rina, HR). Nama perusahaan tetap di kolom Klien."
								hint={
									channel === "vendor"
										? "Orang klien, bukan orang EO. Isi kalau EO memberi kontaknya."
										: "Kosongkan kalau sama dengan Pembooking."
								}
							>
								<input
									type="text"
									name="klien_name"
									value={klienName}
									onChange={(e) => setKlienName(e.target.value)}
									readOnly={menyusul("kontak_klien")}
									placeholder={
										menyusul("kontak_klien") ? "Menyusul" : "cth. Bu Rina (HR)"
									}
									className={`${inputClass} ${menyusul("kontak_klien") ? "opacity-60" : ""}`}
								/>
							</Field>
							<Field
								label="WA kontak klien"
								name="klien_wa"
								error={err("klien_wa")}
								tooltip="Nomor pemilik acara. Tagihan & pengingat tetap ke WA Pembooking di bagian Kontak."
							>
								<div className="flex items-stretch gap-2">
									<input
										type="tel"
										name="klien_wa"
										value={klienWa}
										onChange={(e) => setKlienWa(e.target.value)}
										readOnly={menyusul("kontak_klien")}
										placeholder={
											menyusul("kontak_klien") ? "Menyusul" : "0812-3456-7890"
										}
										className={`${inputClass} tabular min-w-0 flex-1 ${menyusul("kontak_klien") ? "opacity-60" : ""}`}
									/>
									<TbcToggle
										active={menyusul("kontak_klien")}
										onClick={() =>
											toggleMenyusul("kontak_klien", () => {
												setKlienName("");
												setKlienWa("");
											})
										}
									/>
								</div>
							</Field>
						</div>
						<input
							type="hidden"
							name="info_menyusul"
							value={infoMenyusul.join(",")}
						/>
						{infoMenyusul.length > 0 ? (
							<PendingNote>
								Menyusul:{" "}
								{(Object.keys(INFO_MENYUSUL) as InfoMenyusulKey[])
									.filter(menyusul)
									.map((k) => INFO_MENYUSUL[k])
									.join(", ")}
								. Ikut ditanyakan ke {channel === "vendor" ? "EO/WO" : "klien"}{" "}
								lewat tombol &quot;Minta data&quot; di halaman event.
							</PendingNote>
						) : null}
					</Section>

					{/* === 9. CONTACTS === */}
					<Section
						step={stepOf("kontak")}
						title="Kontak"
						description="Pembooking (yang booking + utama untuk billing) + PIC di lapangan untuk koordinasi crew hari-H."
					>
						<div className="grid gap-6 md:grid-cols-2">
							<Field
								label="Nama Pembooking"
								name="booker_name"
								error={err("booker_name")}
								tooltip="Yang booking — bisa klien, kakak, panitia, atau vendor/WO. Jadi kontak utama untuk billing."
								hint={
									bookerSameAsVendor
										? `Terisi dari PIC EO (${vendorPicName || vendorName || "—"})`
										: bookerSameAsClient
											? `Sama dengan klien (${klienName || clientOrg || clientName || "—"})`
											: undefined
								}
							>
								<input
									type="text"
									value={bookerName}
									onChange={(e) => {
										setBookerName(e.target.value);
										setBookerSameAsClient(false);
										setBookerSameAsVendor(false);
									}}
									placeholder="cth. Andi (kakak pengantin)"
									disabled={bookerSameAsClient || bookerSameAsVendor}
									className={`${inputClass} ${bookerSameAsClient || bookerSameAsVendor ? "opacity-60" : ""}`}
								/>
								<input type="hidden" name="booker_name" value={bookerName} />
							</Field>
							<Field
								label="WA Pembooking"
								name="client_wa"
								error={err("client_wa")}
								tooltip="Kontak utama untuk tagihan & pengingat. Format bebas, dirapikan otomatis."
								hint={
									bookerSameAsVendor
										? "Terisi dari WA PIC EO."
										: undefined
								}
								required
							>
								<input
									type="tel"
									required
									value={clientWa}
									onChange={(e) => {
										setClientWa(e.target.value);
										setBookerSameAsVendor(false);
									}}
									placeholder="0812-3456-7890"
									className={`${inputClass} tabular`}
								/>
								<input
									type="hidden"
									name="client_wa"
									value={clientWa}
									required
								/>
							</Field>
						</div>

						<div className="space-y-2">
							<ToggleRow
								title="Pembooking sama dengan klien"
								hint="Klien booking sendiri"
								checked={bookerSameAsClient}
								onChange={(v) => {
									setBookerSameAsClient(v);
									if (v) setBookerSameAsVendor(false);
								}}
							/>
							{channel === "vendor" && (
								<ToggleRow
									title="Pembooking adalah PIC EO"
									hint="Semua komunikasi lewat EO, bukan langsung ke klien"
									checked={bookerSameAsVendor}
									onChange={(v) => {
										setBookerSameAsVendor(v);
										if (v) setBookerSameAsClient(false);
									}}
								/>
							)}
						</div>

						<div className="space-y-3 rounded-lg border border-border-default bg-surface-2 p-4">
							<div className="flex items-baseline justify-between gap-2">
								<div className="flex items-center gap-2 text-fluid-body font-medium">
									<Users className="size-4 text-primary" />
									PIC di Lokasi (WO / EO / Panitia / Keluarga)
								</div>
								<TbcToggle
									active={picTbc}
									onClick={() => {
										if (picTbc) {
											setPicTbc(false);
											requestAnimationFrame(() => picInputRef.current?.focus());
											return;
										}
										// Ke TBC — kunci + kosongkan, sekaligus lepas "sama dengan
										// pembooking" supaya tidak diam-diam terisi ulang.
										setPicTbc(true);
										setPicSameAsBooker(false);
										setPicName("");
										setPicWa("");
									}}
								/>
							</div>
							<p className="text-fluid-caption text-muted-foreground">
								Orang yang crew koordinasi di lapangan hari-H. Bisa pembooking
								sendiri, WO, atau keluarga.
							</p>

							{picTbc ? (
								<PendingNote>
									PIC menyusul — crew bisa menekan &quot;Ingatkan owner&quot; di
									jadwalnya. Diingatkan H-7 &amp; H-3.
								</PendingNote>
							) : null}

							<ToggleRow
								title="PIC sama dengan pembooking"
								checked={picSameAsBooker}
								disabled={picTbc}
								onChange={setPicSameAsBooker}
							/>

							<div className="grid gap-3 md:grid-cols-2">
								<Field
									label="Nama PIC"
									name="pic_name"
									error={err("pic_name")}
									tooltip="Opsional — orang yang crew koordinasi di lapangan hari-H (WO, EO, panitia, atau keluarga)."
								>
									<input
										ref={picInputRef}
										type="text"
										value={picName}
										onChange={(e) => {
											setPicName(e.target.value);
											setPicSameAsBooker(false);
										}}
										placeholder={
											picTbc
												? "Menyusul — belum ditentukan"
												: "cth. Bu Hanna (WO)"
										}
										disabled={picSameAsBooker || picTbc}
										className={`${inputClass} ${picSameAsBooker || picTbc ? "cursor-not-allowed opacity-60" : ""}`}
									/>
									<input type="hidden" name="pic_name" value={picName} />
								</Field>
								<Field
									label="WA PIC"
									name="pic_wa"
									error={err("pic_wa")}
									tooltip="Dipakai di pesan pengingat crew. Format bebas, dirapikan otomatis."
								>
									<input
										type="tel"
										value={picWa}
										onChange={(e) => {
											setPicWa(e.target.value);
											setPicSameAsBooker(false);
										}}
										placeholder={picTbc ? "Menyusul" : "0812-3456-7890"}
										disabled={picSameAsBooker || picTbc}
										className={`${inputClass} tabular ${picSameAsBooker || picTbc ? "cursor-not-allowed opacity-60" : ""}`}
									/>
									<input type="hidden" name="pic_wa" value={picWa} />
								</Field>
							</div>

							<input
								type="hidden"
								name="bill_to_mode"
								value={
									channel === "vendor" && billToVendor
										? "vendor"
										: initialBillTo === "vendor"
											? "auto"
											: initialBillTo
								}
							/>
							{/* PIC cadangan: dihubungi crew kalau PIC utama slow respon. */}
							<input
								type="hidden"
								name="extra_pics"
								value={JSON.stringify(extraPics)}
							/>
							{extraPics.map((p, i) => (
								<div
									// biome-ignore lint/suspicious/noArrayIndexKey: baris tanpa id, urutan hanya berubah lewat hapus
									key={i}
									className="fade-in-on-mount space-y-2 border-t border-border-subtle pt-3"
								>
									<div className="flex items-center justify-between">
										<p className="text-fluid-caption font-medium">
											PIC cadangan {extraPics.length > 1 ? i + 1 : ""}
										</p>
										<button
											type="button"
											onClick={() =>
												setExtraPics((list) => list.filter((_, j) => j !== i))
											}
											className="inline-flex size-7 items-center justify-center rounded-full text-muted-foreground hover:bg-secondary hover:text-foreground"
											aria-label="Hapus PIC cadangan"
										>
											<X className="size-4" />
										</button>
									</div>
									<div className="grid gap-3 md:grid-cols-2">
										<input
											type="text"
											value={p.name}
											onChange={(e) => setExtraPic(i, { name: e.target.value })}
											placeholder="Nama, cth. Pak Budi (keluarga)"
											aria-label="Nama PIC cadangan"
											className={inputClass}
										/>
										<input
											type="tel"
											value={p.wa}
											onChange={(e) => setExtraPic(i, { wa: e.target.value })}
											placeholder="0812-3456-7890"
											aria-label="WA PIC cadangan"
											className={`${inputClass} tabular`}
										/>
									</div>
								</div>
							))}
							{extraPics.length < 5 ? (
								<button
									type="button"
									onClick={() =>
										setExtraPics((list) => [...list, { name: "", wa: "" }])
									}
									className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-dashed border-border-strong py-2 text-fluid-caption font-medium text-foreground/70 transition hover:border-primary/40 hover:bg-card hover:text-foreground"
								>
									<Plus className="size-4" /> Tambah PIC cadangan
								</button>
							) : null}
							<p className="text-fluid-caption text-muted-foreground">
								Dihubungi crew kalau PIC utama slow respon atau ada kendala.
							</p>
						</div>
					</Section>

					<GroupHeading id="cluster-event" title="Jadwal & lokasi" />

					{/* === 4. SCHEDULE === */}
					<Section
						step={stepOf("jadwal")}
						title="Jadwal"
						description="Jam setup otomatis 1 jam sebelum mulai. Ada jeda? Acara bisa dipecah jadi beberapa sesi."
					>
						{/* Hidden inputs — selalu ada di kedua mode. Saat split aktif,
						    start/end = envelope (disinkron dari sesi via effect). */}
						<input type="hidden" name="event_date" value={eventDate} required />
						<input type="hidden" name="due_date" value={dueDate} />
						{dateIsEstimate && (
							<input type="hidden" name="event_date_is_estimate" value="on" />
						)}
						<input type="hidden" name="start_time" value={startTime} />
						<input type="hidden" name="setup_time" value={setupTime} />
						<input type="hidden" name="end_time" value={endTime} />
						<input
							type="hidden"
							name="session_segments"
							value={serializedSegments}
						/>

						<div className="grid gap-6 md:grid-cols-2">
							<Field
								label="Tanggal acara"
								name="event_date"
								error={err("event_date")}
								required
								hint={
									dateIsEstimate
										? "Ditandai perkiraan — tetap dipakai buat jadwal & cek bentrok"
										: "Klien belum pasti? Klik 'Masih perkiraan'"
								}
							>
								<div className="flex items-stretch gap-2">
									<div className="min-w-0 flex-1">
										<DatePicker
											value={eventDate}
											onValueChange={setEventDate}
											placeholder="Pilih tanggal"
											aria-invalid={!!err("event_date")}
										/>
									</div>
									<button
										type="button"
										onClick={() => setDateIsEstimate((v) => !v)}
										aria-pressed={dateIsEstimate}
										className={`shrink-0 rounded-md border px-3 text-fluid-caption font-medium transition ${
											dateIsEstimate
												? "border-amber-500/60 bg-amber-500/15 text-amber-900 dark:text-amber-200"
												: "border-border-default text-foreground/70 hover:border-amber-500/50 hover:bg-amber-500/10 hover:text-amber-900 dark:hover:text-amber-200"
										}`}
									>
										{dateIsEstimate ? (
											<span className="inline-flex items-center gap-1">
												<Check className="size-3.5" aria-hidden />
												Perkiraan
											</span>
										) : (
											"Masih perkiraan?"
										)}
									</button>
								</div>
							</Field>

							<Field
								label="Tenggat pelunasan"
								name="due_date"
								error={err("due_date")}
								hint={
									dueDate
										? `Jatuh tempo ${formatDateID(dueDate)} — dipakai Billing, invoice & pengingat.`
										: "Pilih tanggal event dulu."
								}
							>
								<div className="flex flex-wrap gap-2">
									{DUE_PRESETS.map(({ n, label }) => {
										const active = !dueCustom && dueHMinus === n;
										return (
											<button
												key={n}
												type="button"
												onClick={() => {
													setDueHMinus(n);
													setDueCustom(false);
												}}
												aria-pressed={active}
												className={`h-10 rounded-md border px-4 text-fluid-caption font-medium transition ${
													active
														? "border-[#059669] bg-[#059669] text-white"
														: "border-border-default text-foreground/70 hover:bg-secondary"
												}`}
											>
												{label}
											</button>
										);
									})}
									<button
										type="button"
										onClick={() => setDueCustom(true)}
										aria-pressed={dueCustom}
										className={`h-10 rounded-md border px-4 text-fluid-caption font-medium transition ${
											dueCustom
												? "border-[#059669] bg-[#059669] text-white"
												: "border-dashed border-border-default text-foreground/70 hover:bg-secondary"
										}`}
									>
										Tanggal lain
									</button>
								</div>
								{dueCustom ? (
									<div className="fade-in-on-mount mt-2">
										<DatePicker
											value={dueDate || undefined}
											onValueChange={(d) => {
												if (eventDate) setDueHMinus(daysBetween(d, eventDate));
											}}
											disabled={!eventDate}
											placeholder="Pilih tanggal jatuh tempo"
											aria-label="Tanggal jatuh tempo"
										/>
									</div>
								) : null}
							</Field>

							{splitMode ? (
								<Field
									label="Setup"
									name="setup_time"
									error={err("setup_time")}
									hint={
										setupTouched
											? "Diisi manual"
											: "Otomatis 1 jam sebelum mulai"
									}
								>
									<TimePicker
										value={setupTime}
										onValueChange={(v) => {
											setSetupTime(v);
											setSetupTouched(true);
										}}
										aria-invalid={!!err("setup_time")}
									/>
								</Field>
							) : (
								<Field
									label="Jam Mulai"
									name="start_time"
									error={err("start_time")}
									hint={
										startTbc
											? "Ditandai TBC — klik 'Menyusul' lagi kalau mau isi sekarang"
											: startTime
												? "Isi ini dulu, jam setup & selesai ikut terisi"
												: undefined
									}
								>
									<div className="flex items-stretch gap-2">
										<div className="flex-1">
											<TimePicker
												value={startTime}
												disabled={startTbc}
												onValueChange={(v) => {
													setStartTime(v);
													if (v) {
														setSetupTouched(false);
														setEndTouched(false);
													}
												}}
												aria-invalid={!!err("start_time")}
											/>
										</div>
										<TbcToggle
											active={startTbc}
											onClick={() => {
												if (startTbc) {
													// Balik ke isi manual — cukup buka kuncinya; picker
													// yang tadinya redup jadi aktif, jelas terlihat.
													setStartTbc(false);
													return;
												}
												// Ke TBC — kunci + clear semua waktu sekaligus, karena
												// setup + selesai derive dari start
												setStartTbc(true);
												setStartTime("");
												setSetupTime("");
												setEndTime("");
												setSetupTouched(false);
												setEndTouched(false);
											}}
										/>
									</div>
								</Field>
							)}
						</div>

						{dateIsEstimate ? (
							<div className="fade-in-on-mount flex items-start gap-2 rounded-md border border-amber-500/30 bg-amber-500/10 p-3 text-fluid-caption text-amber-900 dark:text-amber-200">
								<AlertTriangle className="mt-0.5 size-4 shrink-0" />
								<div>
									<p className="font-medium">Tanggal masih perkiraan (TBC)</p>
									<p className="text-amber-900/80 dark:text-amber-200/80">
										Tanggalnya tetap dipakai buat jadwal &amp; cek bentrok alat
										/ crew, jadi slot ini aman ditahan. Event ditandai TBC di
										Operations dan sistem reminder H-7 + H-3 sampai klien
										memastikan.
									</p>
								</div>
							</div>
						) : null}

						{!splitMode && !startTime ? (
							<PendingNote>
								Jam mulai menyusul — setup &amp; selesai terisi setelah jamnya
								diisi. Diingatkan H-7 &amp; H-3.
							</PendingNote>
						) : null}

						{!splitMode && startTime ? (
							<div className="grid gap-6 md:grid-cols-2">
								<Field
									label="Setup"
									name="setup_time"
									error={err("setup_time")}
									hint={
										setupTouched
											? "Diisi manual"
											: "Otomatis 1 jam sebelum mulai"
									}
								>
									<TimePicker
										value={setupTime}
										onValueChange={(v) => {
											setSetupTime(v);
											setSetupTouched(true);
										}}
										aria-invalid={!!err("setup_time")}
									/>
								</Field>
								<Field
									label="Selesai"
									name="end_time"
									error={err("end_time")}
									hint={
										endTouched
											? "Diisi manual"
											: selectedPkg
												? extraHours > 0
													? `Otomatis: mulai + ${selectedPkg.duration_hours + extraHours} jam (paket ${selectedPkg.duration_hours} + tambahan ${extraHours})`
													: `Otomatis: mulai + ${selectedPkg.duration_hours} jam (durasi paket)`
												: "Pilih paket dulu, jam selesai ikut terisi"
									}
								>
									<TimePicker
										value={endTime}
										onValueChange={(v) => {
											setEndTime(v);
											setEndTouched(true);
										}}
										aria-invalid={!!err("end_time")}
									/>
								</Field>
							</div>
						) : null}

						{/* Toggle "Ada jeda?" — muncul kalau jam mulai sudah diisi. */}
						{startTime || splitMode ? (
							<div className="flex items-center justify-between gap-3 rounded-xl border border-border-default bg-secondary/40 px-3.5 py-3">
								<div className="flex items-start gap-2.5">
									<Sparkles className="mt-0.5 size-4 shrink-0 text-primary" />
									<div>
										<p className="text-fluid-body font-medium">
											Ada jeda di tengah acara?
										</p>
										<p className="text-fluid-caption text-muted-foreground">
											Booth buka, tutup pas dinner/sambutan, buka lagi. Durasi
											paket dihitung dari total jam aktif.
										</p>
									</div>
								</div>
								<Switch
									checked={splitMode}
									onCheckedChange={() =>
										splitMode ? exitSplitMode() : enterSplitMode()
									}
									aria-label="Ada jeda di tengah acara"
								/>
							</div>
						) : null}

						{/* Split mode: daftar sesi + tally */}
						{splitMode ? (
							<div className="fade-in-on-mount space-y-3 rounded-xl border border-border-default bg-secondary/30 p-3 sm:p-4">
								<div className="space-y-1.5">
									{sessions.map((s, i) => {
										const dMin = Math.max(
											0,
											(timeToMinutes(s.end) ?? 0) -
												(timeToMinutes(s.start) ?? 0),
										);
										const gapBefore = i > 0 ? (sessionGaps[i - 1] ?? 0) : 0;
										return (
											<div key={`sesi-${i}`}>
												{i > 0 ? (
													<div className="flex items-center gap-2 py-1 pl-3.5 text-fluid-caption text-muted-foreground">
														<span className="h-4 w-px bg-border-strong" />
														<span>
															{gapBefore > 0
																? `jeda ${formatDuration(gapBefore)}`
																: "langsung lanjut (tanpa jeda)"}
														</span>
													</div>
												) : null}
												<div className="flex flex-wrap items-center gap-x-2 gap-y-1.5 rounded-lg bg-card px-3 py-2.5 shadow-[var(--shadow-level-1)]">
													<span className="w-12 shrink-0 text-fluid-caption font-semibold">
														Sesi {i + 1}
													</span>
													<div className="flex items-center gap-1.5">
														<div className="w-[104px]">
															<TimePicker
																value={s.start}
																onValueChange={(v) =>
																	updateSession(i, { start: v })
																}
																aria-label={`Sesi ${i + 1} mulai`}
															/>
														</div>
														<span className="text-muted-foreground">–</span>
														<div className="w-[104px]">
															<TimePicker
																value={s.end}
																onValueChange={(v) =>
																	updateSession(i, { end: v })
																}
																aria-label={`Sesi ${i + 1} selesai`}
															/>
														</div>
													</div>
													<span className="tabular ml-auto text-fluid-caption text-muted-foreground">
														{formatDuration(dMin)}
													</span>
													<button
														type="button"
														onClick={() => removeSession(i)}
														aria-label={`Hapus sesi ${i + 1}`}
														className="shrink-0 rounded-full p-1 text-muted-foreground transition hover:bg-rose-500/10 hover:text-rose-700"
													>
														<X className="size-4" />
													</button>
												</div>
											</div>
										);
									})}
								</div>

								<button
									type="button"
									onClick={addSession}
									className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-dashed border-border-strong py-2 text-fluid-caption font-medium text-foreground/70 transition hover:border-primary/40 hover:bg-card hover:text-foreground"
								>
									<Plus className="size-4" /> Tambah sesi
								</button>

								{sessionValidation && !sessionValidation.ok ? (
									<p className="flex items-center gap-1.5 text-fluid-caption font-medium text-rose-700">
										<AlertTriangle className="size-3.5 shrink-0" />
										{sessionValidation.error}
									</p>
								) : null}

								<div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 border-t border-border-subtle pt-2.5">
									<span
										className={cn(
											"inline-flex items-center gap-1.5 text-fluid-caption font-medium",
											pkgMinTarget === null
												? "text-muted-foreground"
												: tallyDiff === 0
													? "text-emerald-800 dark:text-emerald-300"
													: "text-amber-800 dark:text-amber-300",
										)}
									>
										{pkgMinTarget !== null && tallyDiff === 0 ? (
											<CheckCircle2 className="size-3.5 shrink-0" />
										) : null}
										{pkgMinTarget === null
											? `Total aktif ${formatDuration(sessionActiveMin)}`
											: tallyDiff === 0
												? `Total aktif ${formatDuration(sessionActiveMin)} · pas paket ${pkgHours} jam`
												: tallyDiff < 0
													? `Total aktif ${formatDuration(sessionActiveMin)} · paket ${pkgHours} jam — kurang ${formatDuration(-tallyDiff)}`
													: `Total aktif ${formatDuration(sessionActiveMin)} · paket ${pkgHours} jam — lebih ${formatDuration(tallyDiff)}`}
									</span>
									{sessionEnvelope ? (
										<span className="tabular text-fluid-caption text-muted-foreground">
											Acara {sessionEnvelope.start}–{sessionEnvelope.end}
											{setupTime ? ` · setup ${setupTime}` : ""}
										</span>
									) : null}
								</div>
							</div>
						) : null}
					</Section>

					{/* === 8. LOCATION === */}
					<Section
						step={stepOf("lokasi")}
						title="Lokasi acara"
						description="Venue + alamat. Klik 'Cari di Google Maps' buat pin lokasi & paste URL kembali ke kolom."
					>
						<Field
							label="Nama Venue"
							name="venue_name"
							error={err("venue_name")}
							hint={
								venueTbc
									? "Ditandai TBC — klik 'Menyusul' lagi kalau mau isi sekarang"
									: "Pilih venue lama (alamat & Maps ikut terisi) atau ketik baru. Belum tahu tempatnya? Klik Menyusul."
							}
						>
							<div className="flex items-stretch gap-2">
								<div className="min-w-0 flex-1">
									<Combobox
										id="venue_name_input"
										value={venueName}
										onValueChange={(v) => handleVenueAutoFill(v ?? "")}
										options={venueOptions.map(
											(v): ComboboxOption => ({
												value: v.name,
												label: v.name,
												sublabel:
													[v.city, v.address].filter(Boolean).join(" · ") ||
													undefined,
											}),
										)}
										disabled={venueTbc}
										placeholder={
											venueTbc
												? "Menyusul — belum ditentukan"
												: "cth. Grand Ballroom Hotel ABC"
										}
										allowFreeText
										emptyMessage="Venue baru — akan tersimpan di master saat save"
										aria-label="Nama venue"
									/>
								</div>
								<TbcToggle
									active={venueTbc}
									onClick={() => {
										if (venueTbc) {
											// Balik ke isi manual — buka kuncinya lalu taruh kursor
											// di sana, jadi perubahannya langsung terasa.
											setVenueTbc(false);
											// Combobox tidak menerima ref — fokus lewat id yang
											// dipasang di input-nya.
											requestAnimationFrame(() =>
												document.getElementById("venue_name_input")?.focus(),
											);
											return;
										}
										// Ke TBC — kunci input + kosongkan venue beserta
										// turunannya supaya tak ada sisa alamat/kota dari lokasi
										// yang batal.
										setVenueTbc(true);
										setVenueName("");
										setVenueRoom("");
										setVenueAddress("");
										setVenueCity("");
										setVenueProvince("");
										setMapsUrl("");
									}}
								/>
							</div>
							<input type="hidden" name="venue_name" value={venueName} />
						</Field>
						{venueTbc ? (
							<input type="hidden" name="venue_room" value="" />
						) : (
							<Field
								label="Ruangan / ballroom"
								name="venue_room"
								error={err("venue_room")}
								hint="Opsional, untuk venue yang punya banyak ruangan."
							>
								<input
									type="text"
									name="venue_room"
									value={venueRoom}
									onChange={(e) => setVenueRoom(e.target.value)}
									placeholder="cth. Kayu Manis Room / Grand Ballroom lt. 3"
									className={inputClass}
								/>
							</Field>
						)}

						{/* Peringatan amber muncul kalau memang ditandai menyusul, atau saat
						    mengedit event lama yang venue-nya masih kosong. Di booking baru
						    yang belum sempat diketik, tidak perlu diomeli duluan — panel
						    amber yang selalu nongol justru bikin state tombol Menyusul
						    susah dibedakan. */}
						{venueTbc || (defaults && !venueName) ? (
							<PendingNote>
								Lokasi menyusul — booking tetap bisa disimpan, crew melihat
								&quot;Lokasi menyusul&quot;. Diingatkan H-7 &amp; H-3.
							</PendingNote>
						) : null}
						<Field
							label="Google Maps URL"
							name="google_maps_url"
							error={err("google_maps_url")}
							hint={mapsHint(resolvingMaps, resolveStatus, addressSource)}
						>
							<div className="flex gap-2">
								<input
									type="url"
									value={mapsUrl}
									onChange={(e) => handleMapsUrlChange(e.target.value)}
									// onPaste menutup tab lebih cepat dari onChange (nilai input
									// belum diperbarui saat paste), tanpa ikut menyetel nilainya.
									onPaste={(e) => {
										if (isGoogleMapsUrl(e.clipboardData.getData("text"))) {
											closeMapsTab();
										}
									}}
									placeholder="https://maps.app.goo.gl/..."
									className={`${inputClass} flex-1`}
								/>
								<button
									type="button"
									onClick={openMapsSearch}
									disabled={!venueName}
									title={
										venueName
											? `Cari "${venueName}${venueCity ? `, ${venueCity}` : ""}" di Google Maps`
											: "Isi nama venue dulu"
									}
									className="press-down inline-flex h-10 shrink-0 items-center gap-1.5 rounded-md border border-border-default bg-surface-2 px-3 text-fluid-caption font-medium transition-colors hover:bg-surface-3 disabled:cursor-not-allowed disabled:opacity-40"
								>
									<MapPin className="size-4" />
									Cari di Maps
								</button>
							</div>
							<input type="hidden" name="google_maps_url" value={mapsUrl} />
						</Field>

						<Field
							label="Alamat"
							name="venue_address"
							error={err("venue_address")}
							hint={
								addressPasteSplit
									? <HintStatus tone="ok">Alamat dipecah ke alamat, kota, dan provinsi</HintStatus>
									: addressTouched
										? "Diisi manual"
										: venueAddress
											? "Terisi dari Maps, boleh diubah."
											: "Tempel alamat lengkap dari Maps, kota & provinsi ikut terisi."
							}
						>
							<input
								type="text"
								value={venueAddress}
								onChange={(e) => {
									setVenueAddress(e.target.value);
									setAddressTouched(true);
									setAddressPasteSplit(false);
								}}
								// Alamat versi Google sudah terpampang di layar owner dan
								// tinggal disalin — jauh lebih akurat daripada tebakan
								// koordinat. Kalau yang ditempel memang alamat lengkap, dipecah
								// ke tiga kolom sekaligus.
								onPaste={(e) => {
									const pasted = e.clipboardData.getData("text");
									if (!looksLikeFullAddress(pasted)) return;
									e.preventDefault();
									const parsed = parseIndonesianAddress(pasted);
									if (parsed.address) setVenueAddress(parsed.address);
									if (parsed.city) setVenueCity(parsed.city);
									if (parsed.province) setVenueProvince(parsed.province);
									setAddressTouched(true);
									setCityTouched(true);
									setProvinceTouched(true);
									setAddressPasteSplit(true);
								}}
								placeholder="Jl. ..."
								className={inputClass}
							/>
							<input type="hidden" name="venue_address" value={venueAddress} />
						</Field>
						<div className="grid gap-6 md:grid-cols-2">
							<Field
								label="Kota / Kabupaten"
								name="venue_city"
								error={err("venue_city")}
								hint={
									cityTouched
										? "Diisi manual"
										: venueCity
											? "Terisi dari Maps, boleh diubah"
											: "cth. Kota Bogor / Kabupaten Bogor"
								}
							>
								<input
									type="text"
									value={venueCity}
									onChange={(e) => {
										setVenueCity(e.target.value);
										setCityTouched(true);
									}}
									placeholder="Kabupaten Bogor"
									className={inputClass}
								/>
								<input type="hidden" name="venue_city" value={venueCity} />
							</Field>
							<Field
								label="Provinsi"
								name="venue_province"
								error={err("venue_province")}
								hint={
									provinceTouched
										? "Diisi manual"
										: venueProvince
											? "Terisi dari Maps, boleh diubah"
											: "Opsional"
								}
							>
								<input
									type="text"
									value={venueProvince}
									onChange={(e) => {
										setVenueProvince(e.target.value);
										setProvinceTouched(true);
									}}
									placeholder="Jawa Barat"
									className={inputClass}
								/>
								<input
									type="hidden"
									name="venue_province"
									value={venueProvince}
								/>
							</Field>
						</div>
					</Section>

					<GroupHeading id="cluster-service" title="Paket & perlengkapan" />

					{/* === 5. SERVICE & PACKAGE === */}
					<Section
						step={stepOf("layanan")}
						title="Layanan & paket"
						description="Jenis layanan dan paket dari pricelist."
					>
						<div className="grid gap-6 md:grid-cols-2">
							<Field
								label="Jenis layanan"
								name="service_type"
								error={err("service_type")}
								required
							>
								<Combobox
									value={serviceType}
									onValueChange={setServiceType}
									placeholder="Pilih layanan"
									options={SERVICE_TYPE_OPTIONS.map(([value, label]) => ({
										value,
										label,
									}))}
									allowFreeText={false}
									aria-invalid={!!err("service_type")}
								/>
								<input
									type="hidden"
									name="service_type"
									value={serviceType}
									required
								/>
							</Field>
							{serviceType === "guest_cam" ? (
								<input type="hidden" name="frame_size" value={frameSize} />
							) : (
								<Field
									label="Ukuran cetak"
									name="frame_size"
									error={err("frame_size")}
									hint={
										frameSize
											? "Paket ikut ukuran ini — ganti ukuran, paket otomatis menyesuaikan."
											: undefined
									}
								>
									<Combobox
										value={frameSize}
										onValueChange={handleFrameChange}
										placeholder="Pilih frame"
										options={[
											{ value: "", label: "Menyusul / belum ditentukan" },
											...FRAME_SIZE_OPTIONS.map(([value, label]) => ({
												value,
												label: label === "—" ? "None" : label,
											})),
										]}
										allowFreeText={false}
										aria-invalid={!!err("frame_size")}
									/>
									<input type="hidden" name="frame_size" value={frameSize} />
								</Field>
							)}
						</div>

						{!frameSize && frameRelevan && (
							<PendingNote>
								Ukuran menyusul — cukup pilih durasi paket dulu (harganya sama).
								Diingatkan tiap hari di Telegram sampai diisi.
							</PendingNote>
						)}
						<Field
							label="Paket"
							name="package_id"
							error={err("package_id") ?? err("pending_package_hours")}
							hint={
								!serviceType
									? "Pilih jenis layanan dulu."
									: !frameSize && frameRelevan
										? "Ukuran masih menyusul — pilih durasinya saja. Paket final dikunci otomatis begitu ukuran diisi."
										: filteredPackages.length === 0
											? "Tidak ada paket yang cocok dengan kombinasi ini — pakai custom."
											: `${filteredPackages.length} paket cocok.`
							}
						>
							<Combobox
								value={packageId || (pendingHours ? `dur:${pendingHours}` : "")}
								onValueChange={(v) => handlePackageChange(v)}
								placeholder="Custom / belum dipilih"
								options={[
									{ value: "", label: "Custom / belum dipilih" },
									...durationChoices.map((d) => ({
										value: `dur:${d.hours}`,
										label: `${d.hours} Jam · ${d.priceVaries ? "mulai " : ""}${formatRupiah(d.price)} · ukuran menyusul`,
									})),
									...filteredPackages.map((pkg) => ({
										value: pkg.id,
										label: `${pkg.name} · ${pkg.duration_hours}j · ${formatRupiah(pkg.base_price)}`,
									})),
								]}
								allowFreeText={false}
							/>
							<input type="hidden" name="package_id" value={packageId} />
							<input
								type="hidden"
								name="pending_package_hours"
								value={packageId ? "" : pendingHours}
							/>
						</Field>

						{serviceType === "guest_cam" ? (
							<>
								<input type="hidden" name="unit_count" value={1} />
								<input type="hidden" name="spots" value="[]" />
							</>
						) : (
							<Field
								label="Jumlah unit / spot"
								name="unit_count"
								hint={
									unitCount > 1
										? `${unitCount} photobooth di lokasi yang sama — harga otomatis paket × ${unitCount}. Harga khusus? Isi di kolom Diskon.`
										: "Klien pesan lebih dari 1 photobooth di acara yang sama? Pilih 2 atau 3."
								}
							>
								<div className="flex flex-wrap gap-2">
									{[1, 2, 3].map((n) => (
										<button
											key={n}
											type="button"
											onClick={() => setUnitCount(n)}
											aria-pressed={unitCount === n}
											className={`h-11 sm:h-9 rounded-full border px-4 text-[13px] font-medium transition-colors ${
												unitCount === n
													? "border-transparent bg-foreground text-background"
													: "border-border-default bg-card hover:bg-secondary"
											}`}
										>
											{n} unit
										</button>
									))}
								</div>
								<input type="hidden" name="unit_count" value={unitCount} />
								<input
									type="hidden"
									name="spots"
									value={JSON.stringify(
										spots
											.filter((x) => x.spot <= unitCount)
											.map((x) => ({
												spot: x.spot,
												frame_size: x.frame_size || null,
												backdrop_id: x.backdrop_id || null,
											})),
									)}
								/>
							</Field>
						)}

						{unitCount > 1 ? (
							<div className="fade-in-on-mount space-y-3 rounded-xl border border-border-default bg-secondary/40 p-3">
								<p className="text-[12.5px] text-muted-foreground">
									<b className="text-foreground">Spot 1</b> memakai Frame Size &
									Backdrop utama di form ini. Spot lain boleh beda ukuran frame
									(kosong = ikut Spot 1). Tiap spot butuh backdrop fisik sendiri
									— warna sama hanya bisa kalau pcs-nya cukup di master
									Backdrop.
								</p>
								{Array.from({ length: unitCount - 1 }, (_, i) => i + 2).map(
									(n) => (
										<div
											key={n}
											className="grid gap-3 sm:grid-cols-[80px_1fr_1fr] sm:items-center"
										>
											<span className="text-[13.5px] font-semibold">
												Spot {n}
											</span>
											<Combobox
												value={spotRow(n).frame_size}
												onValueChange={(v) => patchSpot(n, { frame_size: v })}
												placeholder="Frame ikut Spot 1"
												options={[
													{ value: "", label: "Frame ikut Spot 1" },
													...FRAME_SIZE_OPTIONS.filter(
														([v]) => v !== "none",
													).map(([value, label]) => ({
														value,
														label: `Frame ${label}`,
													})),
												]}
												allowFreeText={false}
												aria-label={`Frame spot ${n}`}
											/>
											<Combobox
												value={spotRow(n).backdrop_id}
												onValueChange={(v) => patchSpot(n, { backdrop_id: v })}
												placeholder="Backdrop menyusul"
												options={[
													{ value: "", label: "Backdrop menyusul" },
													...backdrops.map((b) => ({
														value: b.id,
														label:
															b.type === "rental_owned" && b.rental_price > 0
																? `${b.name} · ${formatRupiah(b.rental_price)}`
																: b.name,
													})),
												]}
												allowFreeText={false}
												aria-label={`Backdrop spot ${n}`}
											/>
										</div>
									),
								)}
							</div>
						) : null}
					</Section>

					{/* === 6. CUSTOMIZATION & BACKDROP === */}
					<Section
						step={stepOf("backdrop")}
						title="Backdrop & untuk klien"
						description="Backdrop + yang diserahkan ke klien setelah acara. Bisa di-update nanti kalau klien belum mutusin."
					>
						{noBackdrop(serviceType) ? (
							<input type="hidden" name="backdrop_id" value="" />
						) : (
							<>
								<Field
									label="Backdrop"
									name="backdrop_id"
									error={err("backdrop_id")}
									hint={
										selectedBackdrop?.type === "rental_owned"
											? `Sewa premium, ${formatRupiah(selectedBackdrop.rental_price)} ikut ke grand total`
											: selectedBackdrop?.type === "vendor_decor"
												? "Tetra carikan vendor. Isi markup Tetra di bawah (harga vendor belum termasuk)."
												: selectedBackdrop?.type === "client_provided"
													? "Klien bawa vendor dekor sendiri, tanpa markup."
													: selectedBackdrop?.type === "basic_included"
														? "Backdrop standar, sudah termasuk paket."
														: selectedBackdrop?.type === "cetak_banner"
															? "Banner dicetak Tetra dari desain klien — pastikan add-on Cetak Backdrop Banner ikut di daftar add-on."
															: undefined
									}
								>
									<Combobox
										value={backdropId}
										onValueChange={setBackdropId}
										placeholder="Belum ditentukan / nyusul"
										options={[
											{ value: "", label: "Belum ditentukan / nyusul" },
											// Sort priority: client_provided ("Dari Klien") di paling
											// atas karena paling sering dipilih owner. Lalu basic,
											// vendor_decor, rental_owned. Within same type → by name.
											...[...backdrops]
												.sort((a, b) => {
													const order: Record<string, number> = {
														client_provided: 0,
														cetak_banner: 0.5,
														basic_included: 1,
														vendor_decor: 2,
														rental_owned: 3,
													};
													const pa = order[a.type] ?? 99;
													const pb = order[b.type] ?? 99;
													if (pa !== pb) return pa - pb;
													return a.name.localeCompare(b.name);
												})
												.map((b) => ({
													value: b.id,
													// Label: cuma {name} + suffix yang BENAR-BENAR informatif.
													// Hindari repetisi nama vs type label ("Vendor Decor ·
													// Vendor Decor"). Suffix cuma untuk rental price.
													label:
														b.type === "rental_owned" && b.rental_price > 0
															? `${b.name} · ${formatRupiah(b.rental_price)}`
															: b.name,
												})),
										]}
										allowFreeText={false}
									/>
									<input type="hidden" name="backdrop_id" value={backdropId} />
								</Field>

								{backdropMissing && (
									<PendingNote>
										Backdrop menyusul — diingatkan H-7 &amp; H-3.
									</PendingNote>
								)}
							</>
						)}

						{isVendorDecor && (
							<div className="fade-in-on-mount">
								<Field
									label="Markup Vendor Decor"
									name="vendor_decor_markup"
									error={err("vendor_decor_markup")}
									hint="Ikut ditambahkan ke grand total."
								>
									<RupiahInput
										name="vendor_decor_markup"
										value={vendorMarkup}
										onValueChange={setVendorMarkup}
										placeholder="300.000"
										className={inputClass}
									/>
								</Field>
							</div>
						)}
						{!isVendorDecor && (
							<input
								type="hidden"
								name="vendor_decor_markup"
								value={String(vendorMarkup || 0)}
							/>
						)}

						{/* DR-105: yang diserahkan ke klien setelah acara. Pouch selalu;
						    keychain & magnet gratis per event; flashdisk = add-on. */}
						<div className="space-y-2">
							<p className="text-[13px] font-medium text-foreground">
								Untuk klien setelah acara
							</p>
							<div className="divide-y divide-border-default overflow-hidden rounded-2xl border border-border-default bg-surface-2">
								<div className="flex min-h-11 items-center justify-between gap-3 px-3 py-2">
									<span className="text-[13px] font-medium text-foreground">
										Pouch
									</span>
									<span className="text-[12px] text-muted-foreground">
										Selalu, gratis
									</span>
								</div>
								<QtyRow
									label="Keychain foto"
									hint="Gratis"
									value={keychainQty}
									onChange={setKeychainQty}
								/>
								<QtyRow
									label="Photo magnet"
									hint="Gratis"
									value={magnetQty}
									onChange={setMagnetQty}
								/>
							</div>
							{fdAddon ? (
								<ToggleRow
									title="Flashdisk + box · add-on berbayar"
									hint="Ikut ditagihkan sesuai harga add-on. Tercentang juga di bagian Add-on."
									checked={selectedAddons[fdAddon.id] !== undefined}
									onChange={(v) => toggleAddon(fdAddon.id, v)}
								/>
							) : null}
							{fdLegacyAwal ? (
								<ToggleRow
									title="Flashdisk + pouch termasuk paket (booking lama)"
									hint="Dijanjikan sebelum 14 Des 2026, tanpa biaya. Matikan kalau klien tidak jadi pakai."
									checked={flashdisk}
									onChange={setFlashdisk}
								/>
							) : null}
						</div>
						<input
							type="hidden"
							name="souvenir_keychain_qty"
							value={keychainQty}
						/>
						<input type="hidden" name="souvenir_magnet_qty" value={magnetQty} />
						{flashdisk ? (
							<input type="hidden" name="include_flashdisk_pouch" value="on" />
						) : null}
					</Section>

					{frameRelevan && frameSize !== "none" && (
						<Section
							step={stepOf("desain")}
							title="Desain frame"
							description="Template katalog, custom, atau desain dari klien. Masuk ke Antrean Desain."
						>
							<FrameDesignFields
								templates={frameTemplates}
								defaults={frameDesign ?? null}
								frameSize={frameSize}
							/>
						</Section>
					)}

					{/* === 10. ADD-ONS === */}
					<Section
						step={stepOf("addon")}
						title="Add-on"
						description="Voucher, print extras, Snapbook (Guest Cam), dll. Yang tampil hanya pilihan yang cocok dengan paket."
					>
						<input type="hidden" name="addons_json" value={addonsJson} />
						<input type="hidden" name="guest_card_design" value={guestCard} />
						{addons.length === 0 ? (
							<p className="text-fluid-body italic text-muted-foreground">
								Belum ada add-on aktif. Tambah dari Operations → Add-on.
							</p>
						) : (
							<div className="space-y-4">
								{addonWarning && (
									<div className="flex items-start gap-2 rounded-md border border-amber-500/30 bg-amber-500/10 p-3 text-fluid-caption text-amber-900 dark:text-amber-200">
										<AlertTriangle className="mt-0.5 size-4 shrink-0" />
										<p>
											{addonWarning} Tetap bisa disimpan, tapi cek lagi — data
											ini dikirim ke Tetra Booth.
										</p>
									</div>
								)}

								{guestTiers.length > 0 && (
									<div className="space-y-3 rounded-xl border border-border-default bg-surface-2 p-4">
										<div>
											<h4 className="text-fluid-body font-semibold">
												Snapbook (Guest Cam)
												{isGuestCamEvent ? " · wajib pilih" : ""}
											</h4>
											<p className="text-fluid-caption text-muted-foreground">
												Tamu memotret dari HP lewat QR. Jumlah tamu = batas di
												Tetra Booth.
											</p>
										</div>
										<div className="flex flex-wrap gap-2">
											{!isGuestCamEvent && (
												<button
													type="button"
													onClick={() =>
														guestTier && toggleAddon(guestTier.id, false)
													}
													aria-pressed={!guestTier}
													className={pill(!guestTier)}
												>
													Tanpa
												</button>
											)}
											{guestTiers.map((t) => {
												const on = guestTier?.id === t.id;
												const viaBonus = on && bonusIds.has(t.id);
												return (
													<button
														key={t.id}
														type="button"
														onClick={() => !viaBonus && toggleAddon(t.id, !on)}
														aria-pressed={on}
														className={pill(on)}
														title={
															viaBonus ? "Dari bonus (campaign)" : undefined
														}
													>
														{t.max_guests
															? `${t.max_guests} tamu`
															: "Tak terbatas"}{" "}
														<span className="tabular opacity-70" data-nominal>
															{viaBonus ? "bonus" : formatRupiah(t.price)}
														</span>
													</button>
												);
											})}
										</div>
										{guestRows.length > 0 && (
											<div className="grid grid-cols-1 gap-1.5 xl:grid-cols-[repeat(auto-fill,minmax(320px,1fr))]">
												{guestRows.map((a) => renderAddonRow(a))}
											</div>
										)}
										{guestTier && guestCards.length > 0 && (
											<div className="space-y-1.5">
												<p className="text-fluid-caption font-medium">
													Desain kartu QR{" "}
													<span className="font-normal text-muted-foreground">
														(klien juga bisa memilih di dashboard)
													</span>
												</p>
												<div className="flex flex-wrap gap-2">
													{guestCards.map((c) => (
														<button
															key={c.id}
															type="button"
															onClick={() =>
																setGuestCard(guestCard === c.id ? "" : c.id)
															}
															aria-pressed={guestCard === c.id}
															className={`flex items-center gap-2 rounded-lg border p-1.5 pr-3 text-[13px] ${guestCard === c.id ? "border-foreground bg-card font-semibold" : "border-border-default bg-card/60"}`}
														>
															{/* biome-ignore lint/performance/noImgElement: SVG dari Booth */}
															<img
																src={c.preview_url}
																alt=""
																width={40}
																height={56}
																className="h-14 w-auto rounded border border-border-default"
															/>
															{c.name}
														</button>
													))}
												</div>
											</div>
										)}
									</div>
								)}

								{addonsByCategory.map(([category, items]) => (
									<div key={category} className="space-y-1.5">
										<h4 className="text-[12px] font-semibold text-muted-foreground">
											{ADDON_CATEGORY_LABELS[category] ?? category}
										</h4>
										<div className="divide-y divide-border-subtle overflow-hidden rounded-xl border border-border-default bg-card">
											{items.map((addon) => renderAddonRow(addon))}
										</div>
									</div>
								))}
								<div className="flex items-center justify-between rounded-md bg-muted px-4 py-2 text-fluid-body">
									<span className="text-muted-foreground">Subtotal add-on</span>
									<span className="tabular font-medium">
										{formatRupiah(addonsTotal)}
									</span>
								</div>
							</div>
						)}
					</Section>

					{/* === BONUS (free items, internal only) === */}
					<Section
						step={stepOf("bonus")}
						defaultOpen={initialBonuses.length > 0}
						title={
							<span className="inline-flex items-center gap-2">
								<Gift className="size-5 text-primary" />
								Bonus untuk Klien
								<Badge variant="secondary" className="text-[10px]">
									Internal
								</Badge>
							</span>
						}
						description="Item gratis yang kita kasih sebagai itikad baik — klien gak perlu tahu, tapi crew harus tahu biar bisa kasih hari-H. Tidak masuk grand total."
					>
						<input type="hidden" name="bonuses_json" value={bonusesJson} />

						{addons.length === 0 ? (
							<p className="text-fluid-body italic text-muted-foreground">
								Belum ada item aktif di katalog. Tambah dulu dari Operations →
								Add-on.
							</p>
						) : (
							<div className="space-y-3">
								<div className="flex items-end gap-2">
									<div className="flex-1">
										<label
											htmlFor="bonus-picker"
											className="mb-1 block text-fluid-caption font-medium text-foreground"
										>
											Tambah Bonus
										</label>
										<Combobox
											id="bonus-picker"
											value=""
											placeholder="Pilih item bonus"
											allowFreeText={false}
											emptyMessage="Tidak ada item — coba reset filter atau tambah Add-on di Operations."
											onValueChange={(v) => {
												if (v) addBonusRow(v);
											}}
											options={addons
												.filter(
													(a) => !bonusRows.some((r) => r.addon_id === a.id),
												)
												.map((a) => ({
													value: a.id,
													label: `${ADDON_CATEGORY_LABELS[a.category] ?? a.category} · ${a.name}`,
												}))}
										/>
									</div>
								</div>

								{bonusRows.length === 0 ? (
									<p className="rounded-md border border-dashed border-border-default bg-surface-2 p-4 text-center text-fluid-caption italic text-muted-foreground">
										Belum ada bonus. Pilih item dari dropdown di atas.
									</p>
								) : (
									<div className="space-y-2">
										{bonusRows.map((row) => {
											const addon = bonusAddonMap.get(row.addon_id);
											if (!addon) return null;
											return (
												<div
													key={row.addon_id}
													className="fade-in-on-mount space-y-2 rounded-md border border-border-default bg-surface-2 p-3"
												>
													<div className="flex items-start gap-3">
														<div className="min-w-0 flex-1">
															<div className="text-fluid-body font-medium leading-snug">
																{addon.name}
															</div>
															<div className="text-fluid-caption text-muted-foreground">
																{ADDON_CATEGORY_LABELS[addon.category] ??
																	addon.category}{" "}
																·{" "}
																{bonusPerPcs(addon.unit)
																	? "dihitung per pcs"
																	: addon.unit}
															</div>
														</div>
														<div className="flex items-center gap-2">
															<label className="text-fluid-caption text-muted-foreground">
																{bonusPerPcs(addon.unit) ? "pcs" : "Qty"}
															</label>
															<input
																type="number"
																min={1}
																max={99}
																value={row.quantity}
																onChange={(e) =>
																	setBonusQty(
																		row.addon_id,
																		Number(e.target.value),
																	)
																}
																className={`${inputClass} tabular h-8 w-16 text-right`}
															/>
															<button
																type="button"
																onClick={() => removeBonusRow(row.addon_id)}
																title="Hapus bonus"
																className="press-down inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-border-default bg-surface-3 text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive"
															>
																<X className="size-4" />
															</button>
														</div>
													</div>
													<RichTextarea
														value={row.notes}
														onChange={(v) => setBonusNotes(row.addon_id, v)}
														placeholder="Catatan (opsional) — cth. 'kasih saat sesi family', 'pre-print sebelum acara'"
														rows={1}
														toolbar={false}
													/>
												</div>
											);
										})}
									</div>
								)}

								{bonusRows.length > 0 && (
									<p className="rounded-md bg-muted px-4 py-2 text-fluid-caption text-muted-foreground">
										<span className="font-medium text-foreground">
											{bonusRows.length} item
										</span>{" "}
										akan dicatat sebagai bonus. Crew akan lihat di reminder
										WhatsApp + halaman jadwal.
									</p>
								)}
							</div>
						)}
					</Section>

					<GroupHeading id="cluster-price" title="Harga" />

					{/* === 12. FINANCIAL === */}
					<Section
						step={stepOf("harga")}
						title="Harga"
						description="Harga paket, diskon, dan catatan untuk crew."
					>
						{sourceDoc ? (
							<div
								className={`flex items-start gap-2 rounded-md border p-3 text-fluid-caption ${
									billedToClient === sourceDoc.total
										? "border-emerald-500/30 bg-emerald-500/10 text-emerald-900 dark:text-emerald-200"
										: "border-rose-500/40 bg-rose-500/10 text-rose-900 dark:text-rose-200"
								}`}
							>
								{billedToClient === sourceDoc.total ? (
									<Check className="mt-0.5 size-4 shrink-0" />
								) : (
									<AlertTriangle className="mt-0.5 size-4 shrink-0" />
								)}
								<p>
									Total di {sourceDoc.number}:{" "}
									<span className="tabular font-medium">
										{formatRupiah(sourceDoc.total)}
									</span>
									{" · "}tagihan event ini:{" "}
									<span className="tabular font-medium">
										{formatRupiah(billedToClient)}
									</span>
									.{" "}
									{billedToClient === sourceDoc.total
										? "Sama — invoice & kuitansi akan cocok."
										: "Beda! Invoice & kuitansi akan ikut angka event, bukan angka yang sudah dikirim ke klien. Cek diskon, potongan vendor, dan harga."}
								</p>
							</div>
						) : null}
						<Field
							label="Harga paket"
							name="base_price"
							error={err("base_price")}
							hint="Terisi dari paket, boleh diubah."
						>
							<RupiahInput
								name="base_price"
								value={basePrice}
								onValueChange={(n) => {
									setBasePrice(n);
									setBasePriceTouched(true);
								}}
								placeholder="3.000.000"
								className={inputClass}
							/>
						</Field>

						<div className="grid gap-6 md:grid-cols-2">
							<Field
								label="Diskon"
								name="discount_amount"
								error={err("discount_amount")}
							>
								<RupiahInput
									name="discount_amount"
									value={discount}
									onValueChange={setDiscount}
									className={inputClass}
								/>
							</Field>
							{showGrossUp ? (
							<Field
								label="Gross-up PPh"
								name="gross_up_pph_amount"
								error={err("gross_up_pph_amount")}
								hint={`Pajak PPh untuk klien kantor. Tombol Auto = ${String(grossupRate).replace(".", ",")}%.`}
							>
								<div className="flex gap-2">
									<RupiahInput
										name="gross_up_pph_amount"
										value={grossUp}
										onValueChange={setGrossUp}
										wrapperClassName="flex-1"
										className={inputClass}
									/>
									<button
										type="button"
										onClick={() =>
											setGrossUp(
												Math.round(
													(basePrice * grossupRate) / (100 - grossupRate),
												),
											)
										}
										disabled={basePrice <= 0}
										title={`Hitung otomatis ${grossupRate}% gross-up dari base price (formula: base × ${grossupRate} / ${100 - grossupRate})`}
										className="press-down inline-flex h-10 shrink-0 items-center rounded-md border border-border-default bg-surface-2 px-3 text-fluid-caption font-medium transition-colors hover:bg-surface-3 disabled:cursor-not-allowed disabled:opacity-40"
									>
										Auto {String(grossupRate).replace(".", ",")}%
									</button>
								</div>
							</Field>
							) : (
								<div className="flex items-end">
									<input type="hidden" name="gross_up_pph_amount" value="0" />
									<button
										type="button"
										onClick={() => setGrossUpOpen(true)}
										className="h-11 rounded-full border border-dashed border-border-default px-4 text-[13px] font-medium text-muted-foreground transition-colors hover:bg-secondary sm:h-9"
									>
										+ Gross-up PPh
									</button>
								</div>
							)}
						</div>

						{discount > 0 && (
							<div className="fade-in-on-mount">
								<Field
									label="Tipe Diskon"
									name="discount_type"
									error={err("discount_type")}
									hint="Untuk laporan diskon per jenis."
									required
								>
									<Combobox
										value={discountType}
										onValueChange={setDiscountType}
										placeholder="Pilih tipe diskon"
										options={DISCOUNT_TYPE_OPTIONS}
										allowFreeText={false}
									/>
									<input
										type="hidden"
										name="discount_type"
										value={discountType}
									/>
								</Field>
							</div>
						)}
						{discount === 0 && (
							<input type="hidden" name="discount_type" value="" />
						)}

						<Field
							label="Catatan untuk Crew"
							name="crew_notes"
							error={err("crew_notes")}
						>
							<RichTextarea
								name="crew_notes"
								rows={2}
								maxLength={2000}
								defaultValue={get("crew_notes")}
								placeholder="cth. Akses parkir di basement, tanya security PIC: Pak Agus"
								toolbar={false}
							/>
						</Field>
					</Section>

					{/* Di HP bar naik di atas menu bawah (dulu tombol Simpan ketutup menu). */}
					<div className="sticky bottom-[calc(3.875rem+env(safe-area-inset-bottom))] z-30 -mx-3 flex items-center justify-between gap-3 border-t border-border-default bg-surface-2 px-4 py-3 backdrop-blur supports-[backdrop-filter]:bg-surface-2/85 md:bottom-0 lg:hidden">
						<dl className="flex items-baseline gap-6 text-fluid-body">
							<div>
								<dt className="text-[10px] uppercase tracking-wider text-muted-foreground">
									Grand Total
								</dt>
								<dd className="tabular text-xl font-semibold text-foreground">
									{formatRupiah(grandTotal)}
								</dd>
							</div>
							<div className="hidden text-[11px] text-muted-foreground sm:block">
								{formatRupiah(basePrice)}
								{addonsTotal > 0 && <> + {formatRupiah(addonsTotal)} addons</>}
								{backdropContribution > 0 && (
									<> + {formatRupiah(backdropContribution)} backdrop</>
								)}
								{discount > 0 && <> − {formatRupiah(discount)}</>}
								{grossUp > 0 && <> + {formatRupiah(grossUp)} PPh</>}
							</div>
						</dl>
						<div className="flex items-center gap-3">
							<Link
								href="/operations"
								className="hidden h-11 rounded-md border border-border-default bg-surface-2 px-4 text-fluid-body font-medium leading-[2.75rem] hover:bg-muted sm:inline-block"
							>
								Batal
							</Link>
							<button
								type="submit"
								disabled={
									pending || Boolean(sessionValidation && !sessionValidation.ok)
								}
								className="press-down h-11 rounded-md bg-[#059669] dark:bg-[#0b9e6a] px-5 text-fluid-body font-medium text-white transition-colors hover:bg-[#047857] dark:hover:bg-[#059669] disabled:opacity-60"
							>
								{pending ? "Menyimpan…" : submitLabel}
							</button>
						</div>
					</div>
				</form>
				{/* Sticky summary panel — desktop only (≥lg). Mobile + tablet
		    keep the form's existing sticky bottom footer for save action. */}
				<div className="hidden lg:block">
					<SummaryRail
						width="sm"
						eventDate={eventDateLabel}
						eventTimeRange={eventTimeRange}
						eventTimeline={{
							setup: setupTime || undefined,
							start: startTime || undefined,
							end: endTime || undefined,
						}}
						venueName={venueWithRoom(venueName, venueRoom) || undefined}
						venueCity={venueCity || undefined}
						clientName={
							clientOrg ||
							(channel === "vendor"
								? menyusul("klien")
									? "Klien menyusul"
									: undefined
								: clientName) ||
							undefined
						}
						eoName={(channel === "vendor" && vendorName.trim()) || undefined}
						picName={picName || undefined}
						picContact={picWa || undefined}
						basePrice={basePrice}
						addonsTotal={addonsTotal}
						addonLines={addonLines}
						backdropContribution={backdropContribution}
						discount={discount}
						grossUp={grossUp}
						grandTotal={grandTotal}
						vendor={
							channel === "vendor" && Number(vendorCommissionValue) > 0
								? {
										mode: vendorCommissionMode,
										valueType: vendorCommissionValueType,
										value: Number(vendorCommissionValue),
										amount: vendorCommissionAmount,
									}
								: undefined
						}
						navItems={navItems}
						pending={pending}
						submitLabel={submitLabel}
						onCancel={handleCancel}
					/>
				</div>
			</div>
		</TooltipProvider>
	);
}

function SavePopup({
	state,
	onDismissError,
}: {
	state:
		| { kind: "saving" }
		| { kind: "success"; projectId: string; isUpdate: boolean }
		| {
				kind: "error";
				message: string;
				fields: Array<{ name: string; label: string; message: string }>;
		  };
	onDismissError: () => void;
}) {
	return (
		<div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 backdrop-blur-sm">
			<div className="fade-in-on-mount max-h-[90vh] w-full max-w-md overflow-y-auto rounded-lg border border-border-default bg-surface-2 p-6 shadow-[var(--shadow-level-5)]">
				{state.kind === "saving" && (
					<div className="space-y-3 text-center">
						<Loader2 className="mx-auto size-10 animate-spin text-primary" />
						<div>
							<p className="text-fluid-body font-semibold tracking-tight">
								Menyimpan booking…
							</p>
							<p className="text-fluid-caption text-muted-foreground">
								Tunggu sebentar, jangan tutup tab.
							</p>
						</div>
					</div>
				)}
				{state.kind === "success" && (
					<div className="space-y-3 text-center">
						<CheckCircle2 className="mx-auto size-10 text-emerald-500" />
						<div>
							<p className="text-fluid-body font-semibold tracking-tight">
								{state.isUpdate ? "Berhasil disimpan!" : "Booking dibuat!"}
							</p>
							<p className="tabular text-fluid-caption text-muted-foreground">
								{state.projectId}
							</p>
							<p className="mt-2 text-fluid-caption text-muted-foreground">
								Mengarahkan ke halaman detail…
							</p>
						</div>
					</div>
				)}
				{state.kind === "error" && (
					<div className="space-y-4">
						<div className="space-y-2 text-center">
							<AlertTriangle className="mx-auto size-10 text-destructive" />
							<p className="text-fluid-body font-semibold tracking-tight">
								Gagal menyimpan
							</p>
							<p className="text-fluid-caption text-muted-foreground">
								{state.message}
							</p>
						</div>
						{state.fields.length > 0 && (
							<ul className="space-y-1.5 rounded-md border border-destructive/30 bg-destructive/5 p-3 text-fluid-caption">
								{state.fields.map((f) => (
									<li key={f.name} className="flex items-start gap-2">
										<span className="mt-0.5 size-1.5 shrink-0 rounded-full bg-destructive" />
										<span className="flex-1 leading-snug">
											<span className="font-medium text-foreground">
												{f.label}:
											</span>{" "}
											<span className="text-muted-foreground">{f.message}</span>
										</span>
									</li>
								))}
							</ul>
						)}
						<button
							type="button"
							onClick={onDismissError}
							className="press-down w-full rounded-md border border-border-default bg-surface-3 px-3 py-2 text-fluid-body font-medium transition-colors hover:bg-muted"
						>
							{state.fields.length > 0
								? "Tutup & ke field bermasalah"
								: "Tutup & perbaiki"}
						</button>
					</div>
				)}
			</div>
		</div>
	);
}

const inputClass =
	"h-10 w-full rounded-md border border-border-default bg-background px-3 text-fluid-body text-foreground placeholder:text-muted-foreground/60 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none";

/**
 * Tombol "Menyusul" (tandai TBC) untuk venue / jam mulai / PIC.
 *
 * Nyala = amber pekat + centang, mati = outline netral. Sengaja beda blok
 * warna (isi vs garis), bukan beda tipis kepekatan — dulu dua state-nya
 * sama-sama amber muda dan owner tidak sadar tombolnya sedang aktif.
 */
function TbcToggle({
	active,
	onClick,
	className,
	label = "Menyusul",
}: {
	active: boolean;
	onClick: () => void;
	className?: string;
	label?: string;
}) {
	return (
		<button
			type="button"
			onClick={onClick}
			aria-pressed={active}
			title={
				active
					? "Ditandai menyusul — klik lagi kalau mau isi sekarang"
					: "Klik kalau datanya belum ditentukan (menyusul)"
			}
			className={`press-down inline-flex shrink-0 items-center gap-1.5 rounded-md border px-3 text-fluid-caption font-medium transition ${
				active
					? "border-amber-600 bg-amber-500 text-amber-950 shadow-sm hover:bg-amber-600"
					: "border-border-default bg-background text-muted-foreground hover:border-amber-500/60 hover:bg-amber-500/10 hover:text-amber-900 dark:hover:text-amber-200"
			} ${className ?? ""}`}
		>
			{active ? <Check className="size-3.5" /> : null}
			{active ? label : `${label}?`}
		</button>
	);
}

function Section({
	step,
	title,
	description,
	children,
	id,
	className,
	defaultOpen = true,
}: {
	step: number;
	/** Bagian opsional yang masih kosong boleh mulai tertutup (Hick). */
	defaultOpen?: boolean;
	title: React.ReactNode;
	description: string;
	children: React.ReactNode;
	/** Optional scroll-anchor id/class. When set, wraps the card so the anchor
	    is the flow element (avoids a separate empty div that would offset the
	    first section under space-y). */
	id?: string;
	className?: string;
}) {
	const eyebrowTitle = (
		<span className="text-[14px] font-semibold text-foreground">
			<span className="tabular mr-2 font-medium text-muted-foreground">
				{step}
			</span>
			{title}
		</span>
	);
	const card = (
		<SectionCard
			title={eyebrowTitle}
			subtitle={description}
			defaultOpen={defaultOpen}
			keepMounted
		>
			<div className="space-y-4">{children}</div>
		</SectionCard>
	);
	return id || className ? (
		<div id={id} className={className}>
			{card}
		</div>
	) : (
		card
	);
}

function Field({
	label,
	name,
	hint,
	tooltip,
	error,
	required,
	children,
}: {
	label: string;
	name: string;
	hint?: React.ReactNode;
	tooltip?: string;
	error?: string;
	required?: boolean;
	children: React.ReactNode;
}) {
	// Satu gaya untuk semua isian: label di atas, 13px. Dulu sebagian label di
	// kiri (FieldGrid) dan sebagian di atas dengan ukuran lebih besar —
	// bercampur dalam satu kartu.
	return (
		<div className="space-y-1.5">
			<div className="flex items-center gap-1.5">
				<label
					htmlFor={name}
					className="text-[13px] font-medium leading-snug text-foreground"
				>
					{label}
					{required && <span className="ml-0.5 text-primary">*</span>}
				</label>
				{tooltip ? <HelpTooltip text={tooltip} label={label} /> : null}
			</div>
			{children}
			{error ? (
				<p className="text-[12px] text-destructive">{error}</p>
			) : hint ? (
				<p className="text-[12px] leading-snug text-muted-foreground">{hint}</p>
			) : null}
		</div>
	);
}

function HelpTooltip({ text, label }: { text: string; label: string }) {
	return (
		<Tooltip>
			<TooltipTrigger
				render={
					<button
						type="button"
						aria-label={`Penjelasan untuk ${label}`}
						className="press-down inline-grid size-4 shrink-0 place-items-center rounded-full text-muted-foreground/70 transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40"
					>
						<HelpCircle className="size-3.5" aria-hidden />
					</button>
				}
			/>
			<TooltipContent>{text}</TooltipContent>
		</Tooltip>
	);
}

/** Keterangan "menyusul" satu baris — pengganti panel kuning yang ramai. */
function PendingNote({ children }: { children: React.ReactNode }) {
	return (
		<p className="fade-in-on-mount flex items-start gap-1.5 text-[12px] leading-snug text-amber-800 dark:text-amber-300">
			<AlertTriangle className="mt-px size-3.5 shrink-0" aria-hidden />
			<span>{children}</span>
		</p>
	);
}

/**
 * Desain frame (DR-088): satu permintaan desain per event (design_requests
 * spot 1), sistem yang sama dengan portal klien. Semua isian terkontrol supaya
 * tidak hilang saat simpan gagal. Desainer sudah mulai → hanya ringkasan, dan
 * desain_mode tidak dikirim (server tidak menyentuh desain).
 */
function FrameDesignFields({
	templates,
	defaults,
	frameSize,
}: {
	templates: TemplateOption[];
	defaults: FrameDesignDefaults | null;
	frameSize: string;
}) {
	const [mode, setMode] = useState<FrameMode | "">(defaults?.mode ?? "");
	const [templateId, setTemplateId] = useState(defaults?.template_id ?? "");
	const [brief, setBrief] = useState<FrameDesign["brief"]>(
		defaults?.brief ?? {},
	);
	const tpl = templates.find((t) => t.id === templateId);
	const tplLabel = (t: TemplateOption) =>
		`${t.kode ? `${t.kode} · ` : ""}${t.name} · ${t.frame_size}`;
	if (defaults?.locked)
		return (
			<p className="text-fluid-caption text-muted-foreground">
				Desainer sudah mulai mengerjakan
				{defaults.mode
					? ` (${FRAME_MODE_LABEL[defaults.mode]}${tpl ? ` — ${tplLabel(tpl)}` : ""})`
					: ""}
				. Ubah brief lewat Antrean Desain supaya desainer tahu.
			</p>
		);
	const setVal = (k: BriefKey, v: string) =>
		setBrief((b) => ({ ...b, [k]: v }));
	const set = (k: BriefKey) => ({
		value: brief[k] ?? "",
		onChange: (e: React.ChangeEvent<HTMLInputElement>) =>
			setVal(k, e.target.value),
	});
	const setT = (k: BriefKey) => ({
		value: brief[k] ?? "",
		onChange: (v: string) => setVal(k, v),
	});
	const beda =
		tpl && frameSize && tpl.frame_size !== frameSize
			? `Template ${tpl.frame_size} → dibuat ukuran ${frameSize} (pesanan). Desainer menyesuaikan layout.`
			: null;
	return (
		<div className="space-y-4">
			<input type="hidden" name="desain_mode" value={mode} />
			<input
				type="hidden"
				name="desain_template_id"
				value={mode === "upload" ? "" : templateId}
			/>
			{BRIEF_KEYS.map((k) => (
				<input
					key={k}
					type="hidden"
					name={`desain_${k}`}
					value={mode === "upload" && k !== "catatan" ? "" : (brief[k] ?? "")}
				/>
			))}
			<fieldset className="flex flex-wrap gap-2">
				<legend className="sr-only">Jenis desain</legend>
				{(["", ...FRAME_MODES] as const).map((m) => (
					<button
						key={m || "belum"}
						type="button"
						onClick={() => setMode(m)}
						aria-pressed={mode === m}
						className={`h-11 sm:h-9 rounded-full border px-4 text-fluid-caption font-medium transition ${
							mode === m
								? "border-[#059669] bg-[#059669] text-white"
								: "border-border-default text-foreground/70 hover:bg-secondary"
						}`}
					>
						{m ? FRAME_MODE_LABEL[m] : "Belum dipilih"}
					</button>
				))}
			</fieldset>
			{mode === "template" || mode === "custom" ? (
				<Field
					label={mode === "template" ? "Template katalog" : "Rujukan katalog"}
					name="desain_template_pick"
					hint={
						beda ??
						(mode === "custom"
							? "Opsional — desain katalog yang jadi dasar."
							: templates.some((t) => t.kode)
								? "Cari pakai kode (mis. 4R-07) atau nama."
								: "Katalog belum berkode — cari pakai nama.")
					}
				>
					<Combobox
						value={templateId}
						onValueChange={setTemplateId}
						allowFreeText={false}
						placeholder="Pilih template"
						emptyMessage="Template tidak ketemu"
						options={[
							...(mode === "custom"
								? [{ value: "", label: "Tanpa rujukan" }]
								: []),
							...templates.map((t) => ({ value: t.id, label: tplLabel(t) })),
						]}
					/>
				</Field>
			) : null}
			{mode === "template" || mode === "custom" ? (
				<div className="grid gap-4 sm:grid-cols-2">
					<Field
						label="Nama di frame"
						name="desain_teks_frame"
						hint="Tercetak di frame, mis. nama pengantin."
					>
						<input
							id="desain_teks_frame"
							maxLength={160}
							className={inputClass}
							{...set("teks_frame")}
						/>
					</Field>
					<Field
						label="Teks lain di frame"
						name="desain_subjudul"
						hint="Tercetak juga. Kosongkan kalau tidak ada."
					>
						<input
							id="desain_subjudul"
							maxLength={80}
							className={inputClass}
							{...set("subjudul")}
						/>
					</Field>
					<Field label="Tanggal di frame" name="desain_tanggal_frame">
						<input
							id="desain_tanggal_frame"
							maxLength={60}
							placeholder="12.12.2026"
							className={inputClass}
							{...set("tanggal_frame")}
						/>
					</Field>
					<Field label="Hashtag" name="desain_hashtag">
						<input
							id="desain_hashtag"
							maxLength={60}
							placeholder="#FebiRifkiForever"
							className={inputClass}
							{...set("hashtag")}
						/>
					</Field>
					<Field label="Tema" name="desain_tema">
						<input
							id="desain_tema"
							maxLength={120}
							placeholder="Rustic, floral"
							className={inputClass}
							{...set("tema")}
						/>
					</Field>
					<Field label="Warna" name="desain_warna">
						<input
							id="desain_warna"
							maxLength={120}
							placeholder="Sage & cream"
							className={inputClass}
							{...set("warna")}
						/>
					</Field>
				</div>
			) : null}
			{mode === "custom" ? (
				<Field
					label="Ubahan dari katalog"
					name="desain_ubahan"
					hint="Permintaan klien, mis. warna dasar putih clean, dibuat versi 4R."
				>
					<RichTextarea
						rows={2}
						maxLength={500}
						toolbar={false}
						{...setT("ubahan")}
					/>
				</Field>
			) : null}
			{mode ? (
				<Field label="Catatan untuk desainer" name="desain_catatan">
					<RichTextarea
						rows={2}
						maxLength={1000}
						toolbar={false}
						placeholder={
							mode === "upload"
								? "mis. file dikirim klien lewat WA"
								: "Logo, pose, referensi"
						}
						{...setT("catatan")}
					/>
				</Field>
			) : null}
		</div>
	);
}

/** Baris sakelar on/off (pengganti checkbox bawaan browser). Seluruh baris bisa diketuk. */
function ToggleRow({
	title,
	hint,
	checked,
	onChange,
	disabled,
}: {
	title: string;
	hint?: string;
	checked: boolean;
	onChange: (v: boolean) => void;
	disabled?: boolean;
}) {
	return (
		// biome-ignore lint/a11y/useKeyWithClickEvents: keyboard lewat tombol switch di dalamnya (klik-nya naik ke sini)
		// biome-ignore lint/a11y/noStaticElementInteractions: area ketuk diperluas ke seluruh baris (Fitts)
		<div
			onClick={() => !disabled && onChange(!checked)}
			className={`flex min-h-11 items-center justify-between gap-3 rounded-2xl border border-border-default bg-surface-2 px-3 py-2 ${
				disabled ? "cursor-not-allowed opacity-60" : "cursor-pointer"
			}`}
		>
			<div className="min-w-0">
				<p className="text-[13px] font-medium text-foreground">{title}</p>
				{hint ? (
					<p className="text-[12px] text-muted-foreground">{hint}</p>
				) : null}
			</div>
			<Switch checked={checked} disabled={disabled} aria-label={title} />
		</div>
	);
}

/** Baris jumlah − n + (tanpa input number native). */
function QtyRow({
	label,
	hint,
	value,
	onChange,
}: {
	label: string;
	hint?: string;
	value: number;
	onChange: (v: number) => void;
}) {
	const btn =
		"grid size-11 place-items-center text-foreground transition-colors hover:bg-secondary disabled:opacity-30 sm:size-9";
	return (
		<div className="flex min-h-11 items-center justify-between gap-3 px-3 py-1.5">
			<div className="min-w-0">
				<p className="text-[13px] font-medium text-foreground">{label}</p>
				{hint ? (
					<p className="text-[12px] text-muted-foreground">{hint}</p>
				) : null}
			</div>
			<div className="flex shrink-0 items-center overflow-hidden rounded-full border border-border-default bg-card">
				<button
					type="button"
					className={btn}
					onClick={() => onChange(Math.max(0, value - 1))}
					disabled={value <= 0}
					aria-label={`Kurangi ${label}`}
				>
					<Minus className="size-4" aria-hidden />
				</button>
				<span className="tabular w-8 text-center text-[14px] font-semibold">
					{value}
				</span>
				<button
					type="button"
					className={btn}
					onClick={() => onChange(Math.min(99, value + 1))}
					aria-label={`Tambah ${label}`}
				>
					<Plus className="size-4" aria-hidden />
				</button>
			</div>
		</div>
	);
}

/** Keterangan berstatus dengan ikon (bukan emoji). */
function HintStatus({
	tone,
	children,
}: {
	tone: "ok" | "warn" | "busy";
	children: React.ReactNode;
}) {
	const Icon =
		tone === "ok" ? Check : tone === "warn" ? AlertTriangle : Loader2;
	return (
		<span
			className={`inline-flex items-start gap-1 ${
				tone === "warn" ? "text-amber-800 dark:text-amber-200" : ""
			}`}
		>
			<Icon
				className={`mt-0.5 size-3.5 shrink-0 ${tone === "busy" ? "animate-spin" : ""} ${
					tone === "ok" ? "text-emerald-600" : ""
				}`}
				aria-hidden
			/>
			<span>{children}</span>
		</span>
	);
}

const MAPS_WARN: Record<string, string> = {
	share_google:
		"Ini link share.google, bukan link Maps. Buka venue di Google Maps → Bagikan → Salin link.",
	search_only:
		"Ini halaman pencarian. Klik salah satu hasil di Maps dulu, lalu salin link-nya.",
	no_coordinates: "Link ini tidak berisi lokasi. Tempel link Bagikan dari Maps.",
	geocode_failed: "Pin Maps terbaca, tapi alamatnya kosong. Isi manual.",
	error: "Gagal membuka link. Cek koneksi atau tempel ulang.",
};

function mapsHint(
	resolving: boolean,
	status: string,
	source: "google" | "osm" | null,
): React.ReactNode {
	if (resolving)
		return <HintStatus tone="busy">Mengambil info dari Maps…</HintStatus>;
	if (status === "ok")
		return source === "google" ? (
			<HintStatus tone="ok">Alamat dan kota diambil dari Google Maps</HintStatus>
		) : (
			<HintStatus tone="warn">
				Alamat dan kota dari OpenStreetMap, ini perkiraan. Cek dulu.
			</HintStatus>
		);
	if (status === "noop")
		return (
			<HintStatus tone="ok">
				Pin Maps terbaca. Alamat yang sudah diisi tidak diubah.
			</HintStatus>
		);
	const warn = MAPS_WARN[status];
	if (warn) return <HintStatus tone="warn">{warn}</HintStatus>;
	return "Klik Cari di Maps → pilih lokasi → salin link → tempel di sini.";
}

/** Judul kelompok bagian form (4 kelompok = 4 item di panel kanan). */
function GroupHeading({ id, title }: { id: string; title: string }) {
	return (
		<h2
			id={id}
			className="mb-3 scroll-mt-20 px-1 pt-4 text-[12px] font-semibold uppercase tracking-wider text-muted-foreground"
		>
			{title}
		</h2>
	);
}

/**
 * Lompat antarkelompok di HP/tablet (desktop pakai panel kanan). Form ±9 layar
 * HP — tanpa ini, bagian Harga butuh guliran panjang (Fitts).
 */
/** Label pendek supaya keempatnya muat selebar HP (titik warna = status). */
const SHORT_GROUP: Record<string, string> = {
	"cluster-source": "Klien",
	"cluster-event": "Jadwal",
	"cluster-service": "Paket",
	"cluster-price": "Harga",
};

function MobileGroupNav({ items }: { items: NavItem[] }) {
	return (
		<nav
			aria-label="Bagian form"
			className="sticky top-0 z-20 -mx-3 flex gap-2 overflow-x-auto bg-surface-2/85 px-3 py-2 backdrop-blur lg:hidden"
		>
			{items.map((it) => (
				<a
					key={it.id}
					href={`#${it.id}`}
					onClick={(e) => {
						e.preventDefault();
						document
							.getElementById(it.id)
							?.scrollIntoView({ behavior: "smooth", block: "start" });
					}}
					className="inline-flex h-11 shrink-0 items-center gap-1.5 rounded-full border border-border-default bg-card px-3 text-[13px] font-medium text-foreground sm:h-9"
				>
					<span
						aria-hidden
						className={`size-2 rounded-full ${
							it.status === "ok"
								? "bg-emerald-500"
								: it.status === "error"
									? "bg-red-500"
									: "bg-border-strong"
						}`}
					/>
					{SHORT_GROUP[it.id] ?? it.label}
				</a>
			))}
		</nav>
	);
}
