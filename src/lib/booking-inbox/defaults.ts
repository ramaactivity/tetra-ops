import type {
	AddonSelection,
	BackdropOption,
	BookingFormDefaults,
	PackageOption,
} from "@/components/booking/booking-form";
import { FRAME_BOT_KEYS } from "@/lib/design/frame-form";
import { parseTimeRange } from "@/lib/documents/booking-defaults";
import { formatInstagram, parseInstagram } from "@/lib/events/instagram";
import { type RevisiAddon, resolveAddon } from "@/lib/events/revisi";
import { formatPhoneLocal, formatRupiah } from "@/lib/format";
import type { InboxAddon, InboxData, InboxRow } from "./core";

/** Jam dari teks bebas: "11.00 - 14.00" → [11:00, 14:00]; "19.00" → [19:00, ""]. */
export const parseInboxTime = parseTimeRange;

/**
 * "16.00-17.00 dan 20.00-21.00" → dua sesi (acara dengan jeda). Kurang dari
 * dua rentang → [] (jam biasa, pakai parseInboxTime).
 */
export function parseSessions(
	raw: string | null | undefined,
): Array<{ start: string; end: string }> {
	const pad = (h: string, mm: string) => `${h.padStart(2, "0")}:${mm}`;
	const out = [
		...(raw ?? "").matchAll(
			/(\d{1,2})[:.](\d{2})\s*[–\-—]\s*(\d{1,2})[:.](\d{2})/g,
		),
	].map((m) => ({ start: pad(m[1], m[2]), end: pad(m[3], m[4]) }));
	return out.length >= 2 ? out : [];
}

/** "4R" / "polaroid" / "2r landscape" → enum FRAME_SIZES; tak jelas → "". */
export function parseFrameSize(raw: string | null | undefined): string {
	const s = (raw ?? "").toLowerCase();
	if (/polaroid/.test(s)) return "polaroid";
	if (/\b2\s*r\b/.test(s)) return "2R";
	if (/\b4\s*r\b/.test(s)) return "4R";
	return "";
}

/** Kategori paket dari teks paket bot; default photobooth classic. */
function packageCategory(paket: string): string {
	const s = paket.toLowerCase();
	// Mingle duluan: "Mingle Photobooth" memuat kata photobooth (DR-078).
	if (/mingle/.test(s))
		return /file\s*only|soft\s*file|tanpa cetak/.test(s)
			? "mingle_file"
			: "mingle";
	if (/video|360/.test(s)) return "videobooth_360";
	if (/magazine/.test(s)) return "magazine_combo";
	if (/photo\s*stage/.test(s)) return "photostage_combo";
	return "photobooth_classic";
}

const BACKDROP_WORDS: Array<[RegExp, string]> = [
	// Banner dicetak Tetra (desain klien) — dicek dulu: teksnya sering memuat
	// "dari klien" (Yessi 19 Nov jatuh ke Dari Klien).
	[/cetak|banner|print/, "BG-CETAK-BANNER"],
	[/luxury\s*#?0?1\b/, "BG-RENTAL-LUX-01"],
	[/luxury\s*#?0?2\b/, "BG-RENTAL-LUX-02"],
	// Dekor disiapkan klien/WO/venue = Dari Klien (skill bot tugas-sistem-cs).
	// "Vendor Decor" (rekanan Tetra, isian admin) hanya lewat nama persis.
	[
		/dekor|dari klien|\bklien\b|vendor|dari (wo|eo)\b|sendiri/,
		"CLIENT-PROVIDED",
	],
	[/putih|white/, "BG-BASIC-WHITE"],
	[/merah|red/, "BG-BASIC-RED"],
	[/gold|emas/, "BG-BASIC-GOLD"],
	[/silver|perak/, "BG-BASIC-SILVER"],
	[/emerald|hijau|green/, "BG-BASIC-EMERALD"],
	[/biru|blue/, "BG-BASIC-BLUE"],
];

/** Nama backdrop bebas → id backdrop Tetra; "dekorasi acara" → Dari Klien. */
export function matchBackdrop(
	raw: string | null | undefined,
	backdrops: Array<
		Pick<BackdropOption, "id" | "code"> & { name?: string | null }
	>,
): string {
	const s = (raw ?? "").trim().toLowerCase();
	if (!s) return "";
	// Nama/kode master persis (skill bot mengirim nama master) menang duluan.
	const persis = backdrops.find(
		(b) => b.code.toLowerCase() === s || b.name?.trim().toLowerCase() === s,
	);
	if (persis) return persis.id;
	// Klien belum memutuskan ("masih dibahas: silver atau banner") → jangan menebak.
	if (/masih|belum|\batau\b|\bor\b/.test(s)) return "";
	const hit = BACKDROP_WORDS.find(([re]) => re.test(s));
	return (hit && backdrops.find((b) => b.code === hit[1])?.id) || "";
}

/** "Dimas 0813-1111-2222" → { name: "Dimas", wa: "081311112222" }. */
export function parsePic(raw: string | null | undefined): {
	name: string;
	wa: string;
} {
	const s = raw ?? "";
	const phone = /(\+?\d[\d\s.-]{7,}\d)/.exec(s)?.[1] ?? "";
	const name = s
		.replace(phone, "")
		.replace(/[()\-–:,/]+/g, " ")
		.replace(/\s+/g, " ")
		.trim();
	return { name, wa: phone ? formatPhoneLocal(phone) : "" };
}

/**
 * Kategori event (master event_types) dari isian bot. `jenis` (6 grup bot:
 * wedding / keluarga / korporat / sekolah / keagamaan / lainnya) dibaca dulu;
 * kata kunci nama acara/catatan memperjelas. Jenis terisi tapi tak spesifik →
 * "event" (Yeki 2 Des: "Keagamaan/Komunitas" jatuh ke "" → Buat Event gagal
 * "Tipe Acara minimal 2 karakter"). Keagamaan/komunitas → tipe sendiri
 * (Rama 2 Des). Jenis kosong & tak ada kata kunci → "" (owner memilih).
 */
export function guessCategory(data: InboxData): string {
	const byName = guessFromName(data);
	const jenis = (data.jenis ?? "").toLowerCase();
	if (!jenis) return byName;
	if (/wedding|nikah|pernikahan/.test(jenis))
		return byName === "engagement" ? "engagement" : "wedding";
	if (/korporat|corporate|perusahaan|kantor/.test(jenis))
		return byName === "gathering" ? "gathering" : "corporate";
	if (/keagamaan|agama|komunitas/.test(jenis)) return "keagamaan";
	return byName || "event";
}

function guessFromName(data: InboxData): string {
	const s = `${data.nama_acara ?? ""} ${data.catatan ?? ""}`.toLowerCase();
	if (/lamaran|tunangan|engagement/.test(s)) return "engagement";
	if (/wedding|nikah|resepsi|akad|pengantin|ngunduh/.test(s)) return "wedding";
	if (/wisuda|graduation|kelulusan|perpisahan/.test(s)) return "wisuda";
	if (/ulang tahun|ultah|birthday|sweet\s*\d+|\b\d{1,2}(th|st|nd)\b/.test(s))
		return "birthday";
	if (/gathering|outing/.test(s)) return "gathering";
	if (/\bpt\b|\bcv\b|corporate|kantor|company|anniversary/.test(s))
		return "corporate";
	if (
		/natal|paskah|gereja|jemaat|pengajian|majelis|masjid|halal\s*bihalal/.test(
			s,
		)
	)
		return "keagamaan";
	// "Rizky & Nadia" — pasangan tanpa kata kunci lain.
	if (/\S\s*&\s*\S/.test(s)) return "wedding";
	return "";
}

/**
 * "2", "2 unit", "dua booth" → 2 (dibatasi 1–3, batas unit per event).
 * Kosong/tak terbaca → 1. Permintaan > 3 tetap dicatat mentah di catatan.
 */
export function parseUnitCount(v: string | null | undefined): number {
	const words: Record<string, number> = { satu: 1, dua: 2, tiga: 3 };
	const s = (v ?? "").toLowerCase();
	const n =
		Number(/\d+/.exec(s)?.[0]) ||
		(Object.entries(words).find(([w]) => s.includes(w))?.[1] ?? 1);
	return Math.min(3, Math.max(1, n));
}

/** Kunci bot tanpa kolom event sendiri → baris catatan crew (juga dipakai bot-updates). */
export const NOTE_KEYS: Array<[keyof InboxData, string]> = [
	["jumlah_tamu", "Jumlah tamu"],
	["kontak_wo", "Kontak WO"],
	["orientasi", "Orientasi frame"],
	["desain_frame", "Desain frame"],
	["teks_frame", "Teks frame"],
	["nama_frame", "Nama di frame"],
	["tanggal_frame", "Tanggal di frame"],
	["hashtag", "Hashtag"],
	["pose", "Jumlah pose"],
	["tema", "Tema / key visual"],
	["logo", "Logo & elemen visual"],
	["catatan", "Catatan"],
];

/**
 * Isi awal form booking dari item Booking Masuk. Konvensi nama ikut 7128360:
 * pernikahan → klien = nama pengantin; selain itu nama acara = event_title dan
 * klien = yang chat (owner koreksi bila perusahaan). Yang tak bisa dipetakan
 * ke kolom events masuk crew_notes sebagai satu blok "Dari bot WA".
 */
export function inboxToBookingDefaults(
	item: Pick<InboxRow, "client_name" | "client_wa" | "data"> & {
		addons?: InboxAddon[] | null;
	},
	packages: PackageOption[],
	backdrops: Pick<BackdropOption, "id" | "code">[],
	addonCatalog: RevisiAddon[] = [],
	/** Isian frame sudah masuk bagian Desain frame (DR-088) → tidak dicatat dobel. */
	opts: { frameDiDesain?: boolean } = {},
): BookingFormDefaults {
	const d = item.data ?? {};
	const category = guessCategory(d);
	const namaAcara = d.nama_acara?.trim() ?? "";
	const chatName = item.client_name?.trim() ?? "";
	const [start1, end1] = parseInboxTime(d.jam);
	// Jeda: sesi pertama → sesi terakhir jadi jam acara, sesi masuk toggle jeda.
	const sessions = parseSessions(d.jam);
	const start = sessions[0]?.start ?? start1;
	const end = sessions.at(-1)?.end ?? end1;
	const frame = parseFrameSize(d.ukuran_frame);
	const pic = parsePic(d.pic);
	const units = parseUnitCount(d.jumlah_unit);

	// Paket: jam dari teks ("3 jam") + ukuran frame → paket unlimited yang pas.
	const hours = Number(/(\d+)\s*jam/i.exec(d.paket ?? "")?.[1] ?? 0);
	const serviceType = d.paket ? packageCategory(d.paket) : "";
	const pkg = hours
		? packages.find(
				(p) =>
					p.category === serviceType &&
					p.duration_hours === hours &&
					(p.frame_size === "none" || p.frame_size === frame),
			)
		: undefined;

	// Tanggal: tanpa tanggal_iso atau ditulis "belum pasti/sekitar" → perkiraan.
	const tentative = /belum|kira|sekitar|tentatif|tbc/i.test(d.tanggal ?? "");
	const isEstimate = !d.tanggal_iso || tentative;

	const backdropId = matchBackdrop(d.backdrop, backdrops);
	const notes = NOTE_KEYS.filter(
		([k]) =>
			d[k] &&
			!(
				opts.frameDiDesain && (FRAME_BOT_KEYS as readonly string[]).includes(k)
			),
	).map(([k, label]) => `- ${label}: ${d[k]}`);
	// Instagram punya kolom sendiri (Rama 5 Des); teks yang bukan akun IG
	// tetap dicatat supaya tidak hilang.
	const instagram = parseInstagram(d.instagram);
	if (d.instagram?.trim() && !instagram.length)
		notes.unshift(`- Instagram: ${d.instagram}`);
	if (d.backdrop && !backdropId)
		notes.push(`- Backdrop diminta: ${d.backdrop}`);
	if (d.paket && !pkg) notes.push(`- Paket diminta: ${d.paket}`);
	if (d.jumlah_unit && Number(/\d+/.exec(d.jumlah_unit)?.[0]) > 3)
		notes.push(`- Jumlah unit diminta: ${d.jumlah_unit} (maks 3 per event)`);
	if (d.tanggal && isEstimate) notes.push(`- Tanggal dari klien: ${d.tanggal}`);
	// Add-on: yang cocok katalog masuk form (harga kesepakatan ikut); yang tidak
	// cocok dicatat TANPA harga (catatan crew dibaca crew).
	const addonLines: AddonSelection[] = [];
	for (const a of item.addons ?? []) {
		const r = inboxAddonLine(a, addonCatalog);
		if ("error" in r)
			notes.push(
				`- Add-on diminta (belum ada di katalog): ${[a.nama, a.jumlah].filter(Boolean).join(" ")}`,
			);
		else if (!addonLines.some((x) => x.addon_id === r.line.addon_id))
			addonLines.push(r.line);
	}

	const lokasi = d.lokasi?.trim() ?? "";
	const cityPart = lokasi.includes(",") ? lokasi.split(",").pop()?.trim() : "";
	const mapsUrl = /^https?:\/\//i.test(d.maps ?? "") ? (d.maps as string) : "";

	return {
		channel: "direct",
		event_category: category,
		client_org: category === "wedding" ? namaAcara : chatName,
		event_title: category === "wedding" ? "" : namaAcara,
		booker_name: chatName,
		client_instagram: formatInstagram(instagram),
		client_wa: item.client_wa ? formatPhoneLocal(item.client_wa) : "",
		event_date: d.tanggal_iso ?? "",
		event_date_is_estimate: isEstimate ? "on" : "",
		start_time: start,
		end_time: end,
		session_segments: sessions.length ? JSON.stringify(sessions) : "",
		venue_name: cityPart
			? lokasi.slice(0, lokasi.lastIndexOf(",")).trim()
			: lokasi,
		venue_city: cityPart ?? "",
		google_maps_url: mapsUrl,
		service_type: pkg?.category ?? serviceType,
		package_id: pkg?.id ?? "",
		// Durasi sementara hanya sah selama ukuran frame belum pasti
		// (lib/events/frame-package.ts); ukuran pasti tanpa paket cocok → catatan.
		pending_package_hours: !pkg && hours && !frame ? hours : "",
		// Event multi-unit: harga paket × unit (sama dengan form booking).
		unit_count: units,
		base_price: (pkg?.base_price ?? 0) * units,
		frame_size: frame,
		backdrop_id: backdropId,
		pic_name: pic.name,
		pic_wa: pic.wa,
		crew_notes: notes.length ? `Dari bot WA:\n${notes.join("\n")}` : "",
		...(addonLines.length ? { addons: addonLines } : {}),
	};
}

/**
 * Add-on dari chat → baris form. `harga_sepakat` = total baris: satuan =
 * total ÷ qty; tidak habis dibagi → 1 × total. Harga sama dengan katalog →
 * unit_price kosong (harga master). `selisih` untuk owner, bukan crew.
 */
export function inboxAddonLine(
	a: InboxAddon,
	catalog: RevisiAddon[],
):
	| { line: AddonSelection; addon: RevisiAddon; selisih: string | null }
	| { error: string } {
	const addon = resolveAddon(catalog, a.nama);
	if ("error" in addon)
		return {
			error: addon.error.includes("tidak ditemukan")
				? `Add-on "${a.nama}" belum ada di katalog.`
				: addon.error,
		};
	// Qty pecahan (luas m² backdrop 7,2) → dibulatkan ke atas (qty integer).
	let quantity = a.qty ? Math.ceil(a.qty) : 1;
	let unit = addon.price;
	if (a.harga_sepakat != null) {
		if (a.harga_sepakat % quantity !== 0) quantity = 1;
		unit = a.harga_sepakat / quantity;
	}
	return {
		line: {
			addon_id: addon.id,
			quantity,
			...(unit !== addon.price ? { unit_price: unit } : {}),
		},
		addon,
		selisih:
			unit !== addon.price
				? `harga katalog ${formatRupiah(addon.price)}, disepakati ${formatRupiah(unit)}`
				: null,
	};
}

/** Kolom yang lebih dipercaya dari chat (Booking Masuk) daripada dokumen. */
const INBOX_WINS = [
	"session_segments",
	"start_time",
	"end_time",
	"pic_name",
	"pic_wa",
	"crew_notes",
	"event_category",
	"event_title",
	"google_maps_url",
	"backdrop_id",
] as const;

const isFilled = (v: unknown) =>
	v !== undefined &&
	v !== null &&
	v !== "" &&
	v !== 0 &&
	!(Array.isArray(v) && v.length === 0);

/**
 * Buat Event dari Booking Masuk yang kliennya sudah punya invoice/quotation:
 * harga, paket, add-on, diskon, tenggat & identitas klien dari DOKUMEN (yang
 * sudah dijanjikan ke klien); jam/sesi jeda, PIC, catatan, nama acara, maps &
 * backdrop dari CHAT (koreksi klien terbaru). Kasus Yessi 19 Nov: jalur
 * Booking Masuk saja kehilangan banner + break time (Rp2jt vs invoice Rp2,7jt).
 */
export function mergeDocAndInbox(
	doc: BookingFormDefaults,
	inbox: BookingFormDefaults,
): BookingFormDefaults {
	const out: Record<string, unknown> = { ...inbox };
	for (const [k, v] of Object.entries(doc)) if (isFilled(v)) out[k] = v;
	for (const k of INBOX_WINS) if (isFilled(inbox[k])) out[k] = inbox[k];
	return out as BookingFormDefaults;
}
