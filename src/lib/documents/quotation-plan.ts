/**
 * buat_quotation (B2) — bagian murni tanpa I/O: kontrak input agent/bot,
 * pemetaan layanan → paket master, aturan durasi, isian admin, dan hitungan
 * total. Server (quotation-core.ts) hanya memuat katalog lalu menyimpan.
 *
 * Aturan uang (keputusan Rama 27 Sep 2026):
 *  - harga SELALU dari packages.base_price / addons.price — agent tidak
 *    pernah menentukan harga;
 *  - transport Magazine Box / luar Jabodetabek & backdrop Luxury = isian admin
 *    (unit_price 0 + needs_admin_price) → dokumen tak bisa dikirim sebelum diisi;
 *  - usulan diskon disimpan terpisah, TIDAK mengurangi total.
 */
import { z } from "zod";
import { isJabodetabek } from "@/lib/availability";
import { matchBackdrop } from "@/lib/booking-inbox/defaults";
import { formatRupiah } from "@/lib/format";
import { extendAddonFor, LAYOUT_POLAROID_MINGLE } from "@/lib/portal/core";
import { hargaDurasi } from "@/lib/pricing/paket";
import {
	BACKDROP_CUSTOM_GROUP,
	parseUkuranM,
	tenggatPasti,
	ukuranLine,
} from "./backdrop-custom";
import { computeTotals } from "./totals";
import {
	addDays,
	DEFAULT_INCLUDES_BY_CATEGORY,
	type DocClient,
	type DocEventInfo,
	type DocItem,
	defaultTerms,
	PENDING_PREFIX,
	type ProposedDiscount,
	QUOTATION_VALID_DAYS,
} from "./types";

/** Jam tambahan yang dibooking dari awal (pricelist 2027: "Lebih dari 4 jam: +Rp500.000/jam (booking di awal)"). */
export const EXTRA_HOUR_PRICE = 500_000;
/**
 * Tarif jam tambahan di quotation = jam yang dibooking DARI AWAL. Booth 2 crew, 360 & Mingle: +Rp500rb/jam (sama
 * dengan tangga harga paket), BUKAN add-on extend — add-on itu tarif extend di hari H (Rp600rb sejak DR-116). Combo
 * 3+ crew ikut add-on "Tambahan Durasi 1 Jam (3+ crew)" (DR-041, cadangan Rp750rb kalau add-on hilang/nonaktif).
 */
export function extraHourPrice(
	category: string,
	addons: Pick<CatalogAddon, "name" | "price" | "is_active">[] = [],
): number {
	if (category !== "photostage_combo" && category !== "magazine_combo")
		return EXTRA_HOUR_PRICE;
	const a = addons.find(
		(x) => x.name === extendAddonFor(category) && x.is_active !== false,
	);
	return a ? Number(a.price) : 750_000;
}

export const SERVICE_CATEGORIES = [
	"photobooth_classic",
	"videobooth_360",
	"magazine_combo",
	"magazine_box_only",
	"photostage_only",
	"photostage_combo",
	"guest_cam",
	"mingle",
	"mingle_file",
] as const;
export type ServiceCategory = (typeof SERVICE_CATEGORIES)[number];

export const SERVICE_LABEL: Record<ServiceCategory, string> = {
	photobooth_classic: "Photobooth Classic",
	videobooth_360: "Videobooth 360",
	magazine_combo: "Magazine Box + Photobooth",
	magazine_box_only: "Magazine Box Only",
	photostage_only: "Photo Stage Only",
	photostage_combo: "Photo Stage + Photobooth",
	guest_cam: "Snapbook (tanpa booth)",
	mingle: "Mingle Photobooth (Cetak + File)",
	mingle_file: "Mingle Photobooth (File Only)",
};

const MAGAZINE = new Set<string>(["magazine_combo", "magazine_box_only"]);

const opt = (max: number) =>
	z
		.string()
		.trim()
		.max(max)
		.nullish()
		.transform((v) => v || null);

export const QuotationRequestSchema = z.object({
	klien: z.object({
		nama: z.string().trim().min(1, "klien.nama wajib").max(160),
		organisasi: opt(160),
		attn: opt(160),
		wa: opt(40),
		email: opt(160),
	}),
	bill_to: z.enum(["auto", "client", "booker"]).nullish(),
	acara: z
		.object({
			judul: opt(160),
			jenis: opt(40),
			tanggal: z.iso.date().nullish(),
			jam_mulai: z
				.string()
				.regex(/^\d{1,2}[:.]\d{2}$/)
				.nullish(),
			jam_selesai: z
				.string()
				.regex(/^\d{1,2}[:.]\d{2}$/)
				.nullish(),
			venue: opt(200),
			kota: opt(100),
			jumlah_tamu: opt(60),
		})
		.prefault({}),
	layanan: z
		.array(
			z.object({
				package_id: z.uuid().nullish(),
				kategori: z.enum(SERVICE_CATEGORIES).nullish(),
				jam: z.number().int().min(1).max(24).nullish(),
				format: z
					.string()
					.trim()
					.transform((v) => v.toLowerCase())
					.pipe(z.enum(["2r", "4r", "polaroid"]))
					.nullish(),
				qty: z.number().int().min(1).max(10).default(1),
			}),
		)
		.min(1, "minimal satu layanan")
		.max(6),
	addons: z
		.array(
			z.object({
				addon_id: z.uuid().nullish(),
				nama: opt(120),
				qty: z.number().int().min(1).max(999).default(1),
				/** Add-on per m² (Backdrop Custom, lantai): "3x3" meter → qty = luas. */
				ukuran: opt(30),
			}),
		)
		.max(20)
		.default([]),
	backdrop: opt(60),
	gross_up: z.boolean().default(false),
	usulan_diskon: z
		.object({
			persen: z.number().min(0).max(100).nullish(),
			nominal: z.number().int().min(0).nullish(),
			alasan: z.string().trim().min(3).max(300),
		})
		.refine((d) => d.persen != null || d.nominal != null, {
			message: "usulan_diskon butuh persen atau nominal",
		})
		.nullish(),
	/**
	 * Harga yang SUDAH disepakati owner/admin di chat (mis. "2.8 deh gapapa kak"),
	 * total sebelum pajak. Selisih dari pricelist jadi potongan yang masuk total
	 * (owner 4 Des: "gua di chat sudah mengiyakan"). `bukti` = kutipan kalimat
	 * owner/admin. Usulan agent sendiri tetap lewat usulan_diskon.
	 */
	harga_disepakati: z
		.object({
			total: z.number().int().min(1),
			bukti: z.string().trim().min(3).max(300),
		})
		.nullish(),
	catatan: opt(1000),
	sumber: z.object({
		jenis: z.enum(["wa_bot", "telegram"]),
		wa_jid: opt(200),
		lead_id: opt(64),
	}),
});
export type QuotationRequest = z.output<typeof QuotationRequestSchema>;

export type CatalogPackage = {
	id: string;
	name: string;
	category: string;
	frame_size: string;
	duration_hours: number;
	base_price: number;
	is_active?: boolean;
	quotation_includes?: string[] | null;
};
export type CatalogAddon = {
	id: string;
	name: string;
	unit: string | null;
	price: number;
	is_active?: boolean;
	min_qty?: number | null;
	/** Rincian isi (katalog) untuk klien. */
	includes?: string[] | null;
	addon_group?: string | null;
};
export type CatalogBackdrop = {
	code: string;
	name: string;
	type: string;
	is_active: boolean;
};
export type Catalog = {
	packages: CatalogPackage[];
	addons: CatalogAddon[];
	backdrops: CatalogBackdrop[];
};

export type QuotationPlan = {
	client: DocClient;
	event_info: DocEventInfo;
	items: DocItem[];
	gross_up_enabled: boolean;
	gross_up_rate: number;
	proposed_discount: ProposedDiscount | null;
	/** Dicetak di dokumen klien — hanya fakta untuk klien. */
	notes: string | null;
	/** Catatan agent untuk owner (konteks chat) — disimpan di origin, tidak dicetak. */
	catatan_bot: string | null;
	terms: string;
	issued_at: string;
	valid_until: string;
	/** Nama item yang harganya wajib diisi Rama sebelum dikirim. */
	butuh_isian_admin: string[];
	/** Catatan pilihan server (paket 13 jam lebih hemat, format menyusul, …). */
	catatan_server: string[];
	subtotal: number;
	total: number;
	/** Nilai rupiah usulan diskon (informasi; tidak masuk total). */
	usulan_diskon_rp: number | null;
	/** Potongan (Rp) dari harga_disepakati, sudah masuk total. */
	diskon_disepakati: number;
};

type PlanResult =
	| { ok: true; plan: QuotationPlan }
	| { ok: false; error: string };

/**
 * Pilih paket untuk (kategori, format, jam). Paket berdurasi persis = pakai.
 * Selain itu: termurah di antara "paket lebih pendek + tambahan durasi" dan
 * "paket lebih panjang"; seri → paket lebih panjang (baris lebih sedikit).
 * Contoh 2R 12 jam: 8 jam + 4 jam (7 jt) < 13 jam (7,5 jt).
 */
export function pickPackage(
	packages: CatalogPackage[],
	category: string,
	format: string | null,
	hours: number,
	addons: CatalogAddon[] = [],
): { pkg: CatalogPackage; extraHours: number } | null {
	const fmt = format?.toLowerCase() ?? null;
	const pool = packages.filter(
		(p) =>
			p.is_active !== false &&
			p.category === category &&
			(p.frame_size === "none" ||
				fmt === null ||
				p.frame_size.toLowerCase() === fmt),
	);
	// Format belum dipilih: harga semua format sama per durasi → acuan 4R
	// (2R-only seperti 13 jam tetap boleh bila memang itu satu-satunya).
	const byFormat =
		fmt === null && pool.some((p) => p.frame_size === "4R")
			? pool.filter((p) => p.frame_size === "4R" || p.frame_size === "none")
			: pool;
	if (byFormat.length === 0) return null;
	const harga = hargaDurasi(byFormat, category, hours);
	const exact = byFormat.find(
		(p) => p.duration_hours === hours && Number(p.base_price) === harga,
	);
	if (exact) return { pkg: exact, extraHours: 0 };
	let best: { pkg: CatalogPackage; extraHours: number; cost: number } | null =
		null;
	for (const p of byFormat) {
		const extra = Math.max(0, hours - p.duration_hours);
		const cost = p.base_price + extra * extraHourPrice(p.category, addons);
		if (
			!best ||
			cost < best.cost ||
			(cost === best.cost && p.duration_hours > best.pkg.duration_hours)
		)
			best = { pkg: p, extraHours: extra, cost };
	}
	return best ? { pkg: best.pkg, extraHours: best.extraHours } : null;
}

function formatLine(category: string, frame: string, fmt: string | null) {
	if (frame === "none") return null;
	if (category !== "photobooth_classic" && category !== "mingle")
		return `Format ${frame.toUpperCase()}`;
	if (!fmt)
		return category === "mingle"
			? `${PENDING_PREFIX} Pilihan format cetak: 2R atau 4R (Polaroid dengan tambahan Layout Polaroid)`
			: `${PENDING_PREFIX} Pilihan format cetak: 2R, 4R, atau Polaroid (harga sama)`;
	return fmt === "polaroid" ? "Format Polaroid" : `Format ${fmt.toUpperCase()}`;
}

function resolveClient(r: QuotationRequest): DocClient {
	const org = r.klien.organisasi;
	const person = r.klien.nama;
	const mode = r.bill_to ?? "auto";
	const name =
		mode === "booker"
			? person
			: mode === "client"
				? (org ?? person)
				: (org ?? person);
	const attn = mode === "auto" ? (r.klien.attn ?? (org ? person : null)) : null;
	return {
		name,
		org: null,
		attn: attn && attn.toLowerCase() !== name.toLowerCase() ? attn : null,
		phone: r.klien.wa,
		email: r.klien.email,
		address: null,
	};
}

export function planQuotation(
	r: QuotationRequest,
	catalog: Catalog,
	opts: { today: string; grossUpRate: number },
): PlanResult {
	const items: DocItem[] = [];
	const catatan: string[] = [];
	const categories = new Set<string>();
	let minglePolaroid = false;

	for (const [i, l] of r.layanan.entries()) {
		let pkg: CatalogPackage | undefined;
		let extraHours = 0;
		let fmt: string | null = l.format ?? null;
		if (l.package_id) {
			pkg = catalog.packages.find((p) => p.id === l.package_id);
			if (!pkg)
				return { ok: false, error: `layanan[${i}]: paket tidak ditemukan` };
			if (pkg.is_active === false)
				return {
					ok: false,
					error: `layanan[${i}]: paket ${pkg.name} nonaktif`,
				};
			if (pkg.frame_size !== "none") fmt = pkg.frame_size.toLowerCase();
		} else {
			if (!l.kategori || !l.jam)
				return {
					ok: false,
					error: `layanan[${i}]: isi package_id, atau kategori + jam`,
				};
			const hit = pickPackage(
				catalog.packages,
				l.kategori,
				fmt,
				l.jam,
				catalog.addons,
			);
			if (!hit)
				return {
					ok: false,
					error: `layanan[${i}]: tidak ada paket ${SERVICE_LABEL[l.kategori]}${fmt ? ` format ${fmt.toUpperCase()}` : ""} di pricelist`,
				};
			pkg = hit.pkg;
			extraHours = hit.extraHours;
			if (pkg.duration_hours > l.jam)
				catatan.push(
					`${SERVICE_LABEL[l.kategori]} ${l.jam} jam memakai paket ${pkg.name} (lebih hemat dari tambahan durasi).`,
				);
			else if (pkg.duration_hours > 8 && pkg.duration_hours !== l.jam)
				catatan.push(
					`${SERVICE_LABEL[l.kategori]} ${l.jam} jam memakai paket ${pkg.name} + tambahan — tidak lebih mahal dari 8 jam + tambahan.`,
				);
			else if (pkg.duration_hours > 8)
				catatan.push(
					`${SERVICE_LABEL[l.kategori]} ${l.jam} jam memakai paket ${pkg.name} — lebih hemat dari 8 jam + ${l.jam - 8} jam tambahan.`,
				);
		}
		categories.add(pkg.category);
		if (pkg.category === "mingle" && fmt === "polaroid") minglePolaroid = true;
		const fmtLine = formatLine(pkg.category, pkg.frame_size, fmt);
		if (pkg.category === "photobooth_classic" && !fmt)
			catatan.push(
				"Format cetak belum dipilih — harga sama untuk 2R/4R/Polaroid.",
			);
		const base =
			pkg.quotation_includes && pkg.quotation_includes.length > 0
				? pkg.quotation_includes
				: (DEFAULT_INCLUDES_BY_CATEGORY[pkg.category] ?? []);
		const totalHours = pkg.duration_hours + extraHours;
		items.push({
			name:
				pkg.category === "photobooth_classic" && !fmt
					? `Photobooth Classic Unlimited ${pkg.duration_hours} Jam`
					: pkg.name,
			// Satu poin per baris; durasi cukup di nama paket kecuali ada
			// tambahan jam, format yang belum dipilih masuk "Belum ditentukan".
			includes: [
				extraHours > 0 ? `Total durasi ${totalHours} jam` : null,
				// "Format 4R" tak diulang kalau nama paket sudah menyebutnya.
				fmtLine &&
				!fmtLine.startsWith(PENDING_PREFIX) &&
				!pkg.name.toLowerCase().includes(pkg.frame_size.toLowerCase())
					? fmtLine
					: null,
				...base.map((s) => s.replace("{hours}", String(pkg.duration_hours))),
				fmtLine?.startsWith(PENDING_PREFIX) ? fmtLine : null,
			].filter((s): s is string => Boolean(s)),
			qty: l.qty,
			unit_price: pkg.base_price,
			// Format belum pasti → jangan kunci ke paket ber-ukuran saat Deal.
			package_id:
				(pkg.category === "photobooth_classic" || pkg.category === "mingle") &&
				!fmt
					? null
					: pkg.id,
		});
		if (extraHours > 0)
			items.push({
				// Harga per jam × jumlah jam di kolom Qty. "Tambahan durasi 3 jam"
				// × 3 terbaca 9 jam oleh klien (Ruangguru, 13 Nov 2026).
				name: "Tambahan durasi 1 jam",
				includes: [
					`${SERVICE_LABEL[pkg.category as ServiceCategory] ?? pkg.name} · Rp ${extraHourPrice(pkg.category, catalog.addons).toLocaleString("id-ID")}/jam`,
				],
				qty: extraHours * l.qty,
				unit_price: extraHourPrice(pkg.category, catalog.addons),
			});
	}

	for (const [i, a] of r.addons.entries()) {
		let addon: CatalogAddon | undefined;
		if (a.addon_id) addon = catalog.addons.find((x) => x.id === a.addon_id);
		else if (a.nama) {
			const q = a.nama.toLowerCase();
			const hits = catalog.addons.filter((x) =>
				x.name.toLowerCase().includes(q),
			);
			if (hits.length > 1)
				return {
					ok: false,
					error: `addons[${i}]: "${a.nama}" cocok ke ${hits.map((h) => h.name).join(", ")} — pakai addon_id`,
				};
			addon = hits[0];
		}
		if (!addon)
			return { ok: false, error: `addons[${i}]: add-on tidak ditemukan` };
		if (addon.is_active === false)
			return { ok: false, error: `addons[${i}]: ${addon.name} nonaktif` };
		let qty = a.qty;
		let name = addon.name;
		let luas: string | null = null;
		if (a.ukuran) {
			const uk = parseUkuranM(a.ukuran);
			if (!uk)
				return {
					ok: false,
					error: `addons[${i}]: ukuran "${a.ukuran}" tidak terbaca — tulis lebar×tinggi dalam meter, mis. 3x3`,
				};
			const l = ukuranLine(addon.name, uk.w, uk.h);
			({ name, qty } = l);
			luas = l.catatan;
		}
		// Klien pesan di bawah minimal → dinaikkan & dijelaskan di dokumen; kalau
		// sudah di atas minimal, poin "Minimal order" cuma membingungkan.
		const naikKeMin = Boolean(addon.min_qty && qty < addon.min_qty);
		if (addon.min_qty && qty < addon.min_qty) {
			catatan.push(
				`${addon.name}: minimal order ${addon.min_qty} — qty dinaikkan dari ${qty}.`,
			);
			qty = addon.min_qty;
		}
		// Harga katalog 0 (mis. lantai backdrop) = diisi admin per dokumen.
		const adminPrice = !(addon.price > 0);
		const tp = tenggatPasti(addon.includes ?? [], r.acara.tanggal);
		if (tp.tenggat && tp.tenggat <= opts.today)
			catatan.push(
				`${addon.name}: tenggat desain ${tp.tenggat} sudah lewat/hari ini — tanyakan vendor, lalu ubah tanggalnya di editor.`,
			);
		items.push({
			name,
			includes: [
				...(addon.unit ? [`Per ${addon.unit}`] : []),
				...tp.includes,
				...(luas ? [luas] : []),
				...(naikKeMin
					? [
							`Minimal order ${addon.min_qty}${addon.unit ? ` ${addon.unit}` : ""}`,
						]
					: []),
				...(adminPrice ? ["Harga diisi admin"] : []),
			],
			qty,
			unit_price: addon.price,
			addon_id: addon.id,
			...(adminPrice ? { needs_admin_price: true } : {}),
		});
	}

	// Mingle Polaroid: Layout Polaroid wajib (khusus Mingle, Rama 4 Des 2026).
	const layout = catalog.addons.find((x) => x.name === LAYOUT_POLAROID_MINGLE);
	if (
		minglePolaroid &&
		layout &&
		!items.some((it) => it.addon_id === layout.id)
	)
		items.push({
			name: layout.name,
			includes: layout.unit ? [`Per ${layout.unit}`] : [],
			qty: 1,
			unit_price: layout.price,
			addon_id: layout.id,
		});

	// Backdrop: basic = termasuk paket (catatan di item pertama); Luxury/tema =
	// isian admin; dekorasi klien = catatan saja.
	const bd = r.backdrop?.trim();
	if (bd) {
		const main = items[0];
		// Backdrop sudah diputuskan → buang poin "Menyusul: Backdrop …" bawaan.
		main.includes = main.includes.filter(
			(s) => !s.startsWith(`${PENDING_PREFIX} Backdrop`),
		);
		{
			// Kosakata bot ("Silver", "Luxury #01", "dekorasi_klien") → satu
			// pencocok dengan Booking Masuk: kode/nama master persis → kata kunci.
			// Dari Klien selalu dikenali walau tidak ada di katalog dokumen.
			const code = matchBackdrop(bd, [
				...catalog.backdrops.map((x) => ({
					id: x.code,
					code: x.code,
					name: x.name,
				})),
				{ id: "CLIENT-PROVIDED", code: "CLIENT-PROVIDED", name: "Dari Klien" },
			]);
			const b = catalog.backdrops.find((x) => x.code === code);
			if (code === "CLIENT-PROVIDED")
				main.includes.push("Backdrop: memakai dekorasi dari klien");
			else if (!b)
				// Tidak dikenal → baris isian admin (memblokir kirim sampai dicek),
				// bukan menggagalkan seluruh penawaran.
				items.push({
					name: `Backdrop ${bd}`,
					includes: ["Tidak ada di katalog — dicek admin"],
					qty: 1,
					unit_price: 0,
					needs_admin_price: true,
				});
			else if (!b.is_active)
				return { ok: false, error: `backdrop ${b.name} sudah tidak tersedia` };
			else if (b.type === "basic_included")
				main.includes.push(`Backdrop: ${b.name}`);
			else
				items.push({
					name: b.name,
					includes: ["Harga diisi admin"],
					qty: 1,
					unit_price: 0,
					needs_admin_price: true,
				});
		}
	}

	// Transport: gratis se-Jabodetabek kecuali Magazine Box; luar area = admin.
	const magazine = [...categories].some((c) => MAGAZINE.has(c));
	// Kota belum diketahui BUKAN berarti luar Jabodetabek (owner 18 Nov: baris "Transport — Diisi admin · kota acara
	// belum diketahui" jangan tampil di quotation). Paket sudah mencantumkan transport area Jabodetabek dan syarat
	// menyebut luar area dihitung terpisah.
	const kota = r.acara.kota?.trim() || null;
	const luar = kota !== null && !isJabodetabek(kota);
	const customBackdrop = items.some(
		(it) =>
			catalog.addons.find((x) => x.id === it.addon_id)?.addon_group ===
			BACKDROP_CUSTOM_GROUP,
	);
	// Backdrop Custom dipesan → poin "Menyusul: Backdrop basic/klien" bawaan paket salah.
	if (customBackdrop)
		items[0].includes = items[0].includes.filter(
			(s) => !s.startsWith(`${PENDING_PREFIX} Backdrop`),
		);
	// Backdrop Custom dikerjakan vendor rekanan: luar Jabodetabek = transport
	// vendor baris sendiri, diisi admin (Rama 2 Des).
	if (luar && customBackdrop)
		items.push({
			name: "Transport backdrop custom",
			includes: [`Luar Jabodetabek (${kota})`, "Harga diisi admin"],
			qty: 1,
			unit_price: 0,
			needs_admin_price: true,
		});
	if (magazine || luar) {
		const why = [
			magazine ? "Magazine Box" : null,
			luar ? `luar Jabodetabek (${kota})` : null,
		]
			.filter(Boolean)
			.join(" · ");
		items.push({
			name: "Transport",
			includes: [why, "Harga diisi admin"],
			qty: 1,
			unit_price: 0,
			needs_admin_price: true,
		});
	}

	const grossUp = { enabled: r.gross_up, ratePct: opts.grossUpRate };
	let totals = computeTotals(items, 0, grossUp);
	// Harga kesepakatan → potongan masuk total. Tidak diterapkan (dan disebut di
	// catatan owner) kalau ada harga "diisi admin" atau kesepakatan > pricelist:
	// selisihnya tidak bisa dihitung jujur.
	let diskonDisepakati = 0;
	const hd = r.harga_disepakati;
	if (hd) {
		const sepakat = `Harga kesepakatan ${formatRupiah(hd.total)} ("${hd.bukti}")`;
		if (items.some((i) => i.needs_admin_price))
			catatan.push(`${sepakat} belum diterapkan: ada harga yang diisi admin.`);
		else if (hd.total > totals.subtotal)
			catatan.push(
				`${sepakat} di atas pricelist ${formatRupiah(totals.subtotal)} — tidak diterapkan, sesuaikan di editor.`,
			);
		else {
			diskonDisepakati = totals.subtotal - hd.total;
			totals = computeTotals(items, diskonDisepakati, grossUp);
			if (diskonDisepakati)
				catatan.push(
					`${sepakat}: potongan ${formatRupiah(diskonDisepakati)} dari pricelist sudah masuk total.`,
				);
		}
	}
	const ud = r.usulan_diskon ?? null;
	const usulanRp = ud
		? (ud.nominal ?? Math.round((totals.subtotal * (ud.persen ?? 0)) / 100))
		: null;

	const a = r.acara;
	const hm = (t?: string | null) => t?.replace(".", ":").padStart(5, "0") ?? "";
	const time = [hm(a.jam_mulai), hm(a.jam_selesai)].filter(Boolean).join("–");
	// Catatan agent = ringkasan chat untuk owner (23 Des: masuk PDF klien dan
	// berisi opsi yang belum diputuskan) → tidak dicetak, lihat catatan_bot.
	const notes = a.jumlah_tamu ? `Perkiraan tamu: ${a.jumlah_tamu}` : null;

	return {
		ok: true,
		plan: {
			client: resolveClient(r),
			event_info: {
				title: a.judul,
				date: a.tanggal ?? null,
				time: time || null,
				venue: a.venue,
				city: a.kota,
			},
			items,
			gross_up_enabled: r.gross_up,
			gross_up_rate: opts.grossUpRate,
			proposed_discount: ud
				? {
						persen: ud.persen ?? null,
						nominal: ud.nominal ?? null,
						alasan: ud.alasan,
					}
				: null,
			notes,
			catatan_bot: r.catatan || null,
			terms: defaultTerms("quotation", r.gross_up, 1, opts.grossUpRate),
			issued_at: opts.today,
			valid_until: addDays(opts.today, QUOTATION_VALID_DAYS),
			butuh_isian_admin: items
				.filter((i) => i.needs_admin_price)
				.map((i) => i.name),
			catatan_server: catatan,
			subtotal: totals.subtotal,
			total: totals.total,
			usulan_diskon_rp: usulanRp,
			diskon_disepakati: diskonDisepakati,
		},
	};
}
