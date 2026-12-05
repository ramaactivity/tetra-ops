import type {
	BackdropOption,
	BookingFormDefaults,
} from "@/components/booking/booking-form";
import {
	INBOX_DATA_KEYS,
	INBOX_DATA_LABEL,
	type InboxAddon,
	type InboxData,
	type InboxDataKey,
} from "@/lib/booking-inbox/core";
import {
	inboxAddonLine,
	matchBackdrop,
	NOTE_KEYS,
	parseFrameSize,
	parseInboxTime,
	parsePic,
	parseSessions,
	parseUnitCount,
} from "@/lib/booking-inbox/defaults";
import { parseExtraPics } from "@/lib/events/extra-pics";
import { formatInstagram, parseInstagram } from "@/lib/events/instagram";
import { formatDateID, formatRupiah as rp } from "@/lib/format";
import { applyRevisi, type RevisiAddon, type RevisiPackage } from "./revisi";

/**
 * Info dari chat klien → event yang sudah ada (permintaan Rama 2 Des, pemetaan
 * B1 disetujui). Murni, tanpa DB: satu kiriman bot → rencana per kolom.
 *
 *  - note   → baris catatan crew (tidak pernah menimpa) → langsung diisi
 *  - set    → kolom event. Kosong & tidak krusial (AUTO_SET) → langsung diisi;
 *             selain itu usulan, owner Terapkan sekali klik (updateBookingCore)
 *  - edit   → usulan yang dibuka di Edit booking (tanggal, lokasi, jumlah unit,
 *             jeda multi-sesi, event multi-unit) supaya cek bentrok tetap di form
 *  - skip   → sudah sama / tidak dipakai
 */

/** Kolom event_bot_updates: kunci data bot, atau "addon" (nilai = JSON add-on). */
export type BotKolom = InboxDataKey | "addon";

/** Label untuk owner (tanggal_iso tampil sebagai "Tanggal"). */
export const botLabel = (k: BotKolom) =>
	k === "addon"
		? "Add-on"
		: k === "tanggal_iso"
			? "Tanggal"
			: INBOX_DATA_LABEL[k];

/** Kolom kosong yang boleh langsung diisi tanpa owner. */
export const AUTO_SET = new Set<InboxDataKey>([
	"instagram",
	"nama_acara",
	"instansi",
	"maps",
	"pic",
]);

export type BotCatalog = {
	packages: RevisiPackage[];
	addons: RevisiAddon[];
	grossupRate: number;
	backdrops: Array<Pick<BackdropOption, "id" | "code" | "name">>;
};

type Patch = Partial<BookingFormDefaults>;

export type BotPlan =
	| { kind: "skip" }
	| { kind: "note"; line: string }
	| {
			kind: "set" | "edit";
			label: string;
			lama: string;
			baru: string;
			patch: Patch;
			/** Kolom event masih kosong (dasar AUTO). */
			kosong: boolean;
			/** Alasan tidak bisa sekali klik (edit kind dari kegagalan). */
			catatan?: string;
	  };

const norm = (s: unknown) =>
	String(s ?? "")
		.trim()
		.replace(/\s+/g, " ")
		.toLowerCase();
const digits9 = (s: unknown) =>
	String(s ?? "")
		.replace(/\D/g, "")
		.slice(-9);
const noteLabel = new Map(NOTE_KEYS);
const noteOf = (
	k: InboxDataKey,
	v: string,
	cur: BookingFormDefaults,
): BotPlan => {
	const label = noteLabel.get(k) ?? INBOX_DATA_LABEL[k];
	const line = `${label}: ${v}`;
	return norm(cur.crew_notes).includes(norm(line))
		? { kind: "skip" }
		: { kind: "note", line: `- ${line}` };
};

function backdropName(cat: BotCatalog, id: string | undefined) {
	return cat.backdrops.find((b) => b.id === id)?.name ?? "";
}

export function planBotUpdate(
	kolom: InboxDataKey,
	nilai: string,
	cur: BookingFormDefaults,
	cat: BotCatalog,
	/** Seluruh isi kiriman yang sama (paket butuh jam, tanggal butuh teksnya). */
	kiriman: InboxData,
): BotPlan {
	const v = nilai.trim();
	if (!v) return { kind: "skip" };
	const label = botLabel(kolom);
	const multiUnit = (Number(cur.unit_count) || 1) > 1;
	const set = (
		lama: string,
		baru: string,
		patch: Patch,
		kosong: boolean,
		kind: "set" | "edit" = "set",
	): BotPlan =>
		norm(lama) === norm(baru)
			? { kind: "skip" }
			: { kind, label, lama, baru, patch, kosong };

	if (noteLabel.has(kolom)) return noteOf(kolom, v, cur);

	switch (kolom) {
		case "instagram": {
			// Akun ditambahkan, tidak pernah dihapus (dua pengantin bisa
			// datang di kiriman berbeda). Teks yang bukan akun → catatan.
			const baru = parseInstagram(v);
			if (!baru.length) return noteOf(kolom, v, cur);
			const lama = parseInstagram(cur.client_instagram ?? "");
			if (baru.every((h) => lama.includes(h))) return { kind: "skip" };
			const gabung = formatInstagram(parseInstagram([...lama, ...baru]));
			return set(
				formatInstagram(lama),
				gabung,
				{ client_instagram: gabung },
				!lama.length,
			);
		}
		case "nama_acara": {
			const f = cur.event_category === "wedding" ? "client_org" : "event_title";
			const lama = String(cur[f] ?? "");
			return set(lama, v, { [f]: v }, !lama.trim());
		}
		case "instansi": {
			if (cur.event_category === "wedding") return noteOf(kolom, v, cur);
			const lama = String(cur.client_org ?? "");
			return set(lama, v, { client_org: v }, !lama.trim());
		}
		case "maps": {
			if (!/^https?:\/\//i.test(v)) return noteOf(kolom, v, cur);
			const lama = String(cur.google_maps_url ?? "");
			return set(lama, v, { google_maps_url: v }, !lama.trim());
		}
		case "pic": {
			const p = parsePic(v);
			if (!p.name && !p.wa) return { kind: "skip" };
			const known = [
				{ name: cur.pic_name ?? "", wa: cur.pic_wa ?? "" },
				...parseExtraPics(cur.extra_pics ?? "[]"),
			];
			const same = known.some((k) =>
				p.wa ? digits9(k.wa) === digits9(p.wa) : norm(k.name) === norm(p.name),
			);
			if (same) return { kind: "skip" };
			const lama = [cur.pic_name, cur.pic_wa].filter(Boolean).join(" · ");
			const baru = [p.name, p.wa].filter(Boolean).join(" · ");
			return set(
				lama,
				baru,
				{ pic_name: p.name, pic_wa: p.wa },
				!cur.pic_name && !cur.pic_wa,
			);
		}
		case "jenis":
			// Kosakata jenis bot (6 grup Hermes) ≠ kategori event — diatur owner.
			return { kind: "skip" };
		case "tanggal":
			// Tanggal pasti datang lewat tanggal_iso; teks saja = catatan.
			return kiriman.tanggal_iso && !/belum|kira|sekitar|tentatif|tbc/i.test(v)
				? { kind: "skip" }
				: noteOf(kolom, v, cur);
		case "tanggal_iso": {
			if (/belum|kira|sekitar|tentatif|tbc/i.test(kiriman.tanggal ?? ""))
				return { kind: "skip" };
			const est = cur.event_date_is_estimate === "on";
			const lama = cur.event_date
				? `${formatDateID(cur.event_date)}${est ? " (perkiraan)" : ""}`
				: "";
			return set(
				lama,
				formatDateID(v),
				{ event_date: v, event_date_is_estimate: "" },
				!cur.event_date,
				"edit",
			);
		}
		case "jam": {
			const lama = [cur.start_time, cur.end_time].filter(Boolean).join("–");
			const sesi = parseSessions(v);
			if (sesi.length)
				return set(
					lama,
					sesi.map((s) => `${s.start}–${s.end}`).join(", "),
					{
						start_time: sesi[0].start,
						end_time: sesi[sesi.length - 1].end,
						session_segments: JSON.stringify(sesi),
					},
					!cur.start_time,
					"edit",
				);
			const [s, e] = parseInboxTime(v);
			if (!s) return noteOf(kolom, v, cur);
			const end = e || String(cur.end_time ?? "");
			return set(
				lama,
				[s, end].filter(Boolean).join("–"),
				{ start_time: s, end_time: end, session_segments: "" },
				!cur.start_time,
				cur.session_segments ? "edit" : "set",
			);
		}
		case "paket": {
			const hours = Number(/(\d+)\s*jam/i.exec(v)?.[1] ?? 0);
			if (!hours) return noteOf(kolom, v, cur);
			const [s, e] = parseInboxTime(kiriman.jam);
			const r = applyRevisi(
				cur,
				{
					durasi_jam: hours,
					...(s ? { jam_mulai: s } : {}),
					...(e ? { jam_selesai: e } : {}),
				},
				cat,
			);
			const curHours =
				cat.packages.find((p) => p.id === cur.package_id)?.duration_hours ??
				(Number(cur.pending_package_hours) || null);
			if (curHours === hours) return { kind: "skip" };
			const lama = curHours ? `${curHours} jam` : "";
			if ("error" in r)
				return {
					kind: "edit",
					label,
					lama,
					baru: v,
					patch: {},
					kosong: !curHours,
					catatan: r.error,
				};
			const d = r.defaults;
			return {
				kind: "set",
				label,
				lama,
				baru: `${hours} jam`,
				patch: {
					package_id: d.package_id,
					pending_package_hours: d.pending_package_hours,
					base_price: d.base_price,
					gross_up_pph_amount: d.gross_up_pph_amount,
					start_time: d.start_time,
					end_time: d.end_time,
				},
				kosong: !curHours,
				...(r.peringatan.length ? { catatan: r.peringatan.join(" ") } : {}),
			};
		}
		case "jumlah_unit": {
			const n = parseUnitCount(v);
			return set(
				String(Number(cur.unit_count) || 1),
				String(n),
				{ unit_count: n },
				false,
				"edit",
			);
		}
		case "ukuran_frame": {
			const f = parseFrameSize(v);
			if (!f) return noteOf(kolom, v, cur);
			const lama = String(cur.frame_size ?? "");
			return set(lama, f, { frame_size: f }, !lama, multiUnit ? "edit" : "set");
		}
		case "backdrop": {
			const id = matchBackdrop(v, cat.backdrops);
			if (!id) return noteOf(kolom, `${v} (belum cocok master)`, cur);
			return set(
				backdropName(cat, cur.backdrop_id),
				backdropName(cat, id),
				{ backdrop_id: id },
				!cur.backdrop_id,
				multiUnit ? "edit" : "set",
			);
		}
		case "lokasi": {
			const comma = v.lastIndexOf(",");
			const venue = comma > 0 ? v.slice(0, comma).trim() : v;
			const city = comma > 0 ? v.slice(comma + 1).trim() : "";
			return set(
				String(cur.venue_name ?? ""),
				venue,
				{ venue_name: venue, ...(city ? { venue_city: city } : {}) },
				!cur.venue_name,
				"edit",
			);
		}
		default:
			return noteOf(kolom, v, cur);
	}
}

/** Nilai baris add-on: JSON stabil tanpa kutipan (dasar dedupe). */
export const addonNilai = (a: InboxAddon) =>
	JSON.stringify({
		nama: a.nama,
		jumlah: a.jumlah ?? null,
		qty: a.qty ?? null,
		harga_sepakat: a.harga_sepakat ?? null,
		disetujui_oleh: a.disetujui_oleh ?? null,
	});

/**
 * Add-on dari chat → selalu usulan (mengubah total). Sudah ada di event
 * dengan jumlah & harga sama → skip ("sama"). Nama tak ada di katalog →
 * dibuka di Edit booking.
 */
export function planAddon(
	a: InboxAddon,
	cur: BookingFormDefaults,
	cat: BotCatalog,
): BotPlan {
	const label = "Add-on";
	const oleh = a.disetujui_oleh
		? `Disetujui ${a.disetujui_oleh} di chat.`
		: null;
	const r = inboxAddonLine(a, cat.addons);
	if ("error" in r)
		return {
			kind: "edit",
			label,
			lama: "",
			baru: [a.nama, a.jumlah].filter(Boolean).join(" "),
			patch: {},
			kosong: true,
			catatan: [r.error, oleh].filter(Boolean).join(" "),
		};
	const list = cur.addons ?? [];
	const i = list.findIndex((x) => x.addon_id === r.addon.id);
	const fmt = (q: number, unit: number) =>
		`${r.addon.name} · ${q} × ${rp(unit)}`;
	const unitBaru = r.line.unit_price ?? r.addon.price;
	const old = i >= 0 ? list[i] : null;
	if (
		old &&
		old.quantity === r.line.quantity &&
		(old.unit_price ?? r.addon.price) === unitBaru
	)
		return { kind: "skip" };
	const next = [...list];
	if (old) next[i] = r.line;
	else next.push(r.line);
	return {
		kind: "set",
		label,
		lama: old ? fmt(old.quantity, old.unit_price ?? r.addon.price) : "",
		baru: fmt(r.line.quantity, unitBaru),
		patch: { addons: next },
		kosong: !old,
		...(r.selisih || oleh
			? {
					catatan: [r.selisih && `Selisih: ${r.selisih}.`, oleh]
						.filter(Boolean)
						.join(" "),
				}
			: {}),
	};
}

/** Satu baris tersimpan → rencana dari isi event sekarang. */
export function planRow(
	kolom: BotKolom,
	nilai: string,
	cur: BookingFormDefaults,
	cat: BotCatalog,
	kiriman: InboxData,
): BotPlan {
	if (kolom !== "addon") return planBotUpdate(kolom, nilai, cur, cat, kiriman);
	try {
		return planAddon(JSON.parse(nilai) as InboxAddon, cur, cat);
	} catch {
		return { kind: "skip" };
	}
}

export type PlannedRow = {
	kolom: BotKolom;
	nilai: string;
	plan: Exclude<BotPlan, { kind: "skip" }>;
	mode: "auto" | "usulan";
	/** Kutipan khusus baris ini (add-on membawa kutipannya sendiri). */
	kutipan?: string | null;
};

/** Satu kiriman → baris yang perlu dicatat (urut INBOX_DATA_KEYS). */
export function planKiriman(
	kiriman: InboxData,
	cur: BookingFormDefaults,
	cat: BotCatalog,
	/** `${kolom}\u0000${nilai}` yang sudah pernah dicatat (dedupe). */
	seen: Set<string>,
	addons: InboxAddon[] = [],
	/** Pengirim WO/vendor: tidak ada yang diisi otomatis. */
	hanyaUsulan = false,
): { rows: PlannedRow[]; sama: BotKolom[] } {
	const rows: PlannedRow[] = [];
	const sama: BotKolom[] = [];
	for (const k of INBOX_DATA_KEYS) {
		const nilai = kiriman[k]?.trim();
		if (!nilai) continue;
		if (seen.has(`${k}\u0000${nilai}`)) {
			sama.push(k);
			continue;
		}
		const plan = planBotUpdate(k, nilai, cur, cat, kiriman);
		if (plan.kind === "skip") {
			sama.push(k);
			continue;
		}
		const auto =
			!hanyaUsulan &&
			(plan.kind === "note" ||
				(plan.kind === "set" && plan.kosong && AUTO_SET.has(k)));
		rows.push({ kolom: k, nilai, plan, mode: auto ? "auto" : "usulan" });
	}
	for (const a of addons) {
		const nilai = addonNilai(a);
		const plan = seen.has(`addon\u0000${nilai}`)
			? ({ kind: "skip" } as const)
			: planAddon(a, cur, cat);
		if (plan.kind === "skip") sama.push("addon");
		else
			rows.push({
				kolom: "addon",
				nilai,
				plan,
				mode: "usulan",
				kutipan: a.kutipan,
			});
	}
	return { rows, sama };
}

/** Isian form setelah baris AUTO diterapkan (catatan crew ditambah satu blok). */
export function applyAuto(
	cur: BookingFormDefaults,
	rows: PlannedRow[],
	tanggal: string,
): BookingFormDefaults {
	const out: BookingFormDefaults = { ...cur };
	const lines: string[] = [];
	for (const r of rows) {
		if (r.mode !== "auto") continue;
		if (r.plan.kind === "note") lines.push(r.plan.line);
		else Object.assign(out, r.plan.patch);
	}
	if (lines.length) {
		const prev = String(cur.crew_notes ?? "").trimEnd();
		out.crew_notes = `${prev ? `${prev}\n\n` : ""}Dari chat klien (${tanggal}):\n${lines.join("\n")}`;
	}
	return out;
}

/** PIC usulan dijadikan PIC cadangan, PIC utama tetap. */
export function asExtraPic(
	cur: BookingFormDefaults,
	patch: Patch,
): Patch | null {
	if (!patch.pic_name && !patch.pic_wa) return null;
	const list = parseExtraPics(cur.extra_pics ?? "[]");
	return {
		extra_pics: JSON.stringify([
			...list,
			{ name: patch.pic_name ?? "", wa: patch.pic_wa ?? "" },
		]),
	};
}

export type BotUpdateTap = "terapkan" | "cadangan" | "abaikan";

/** Tombol kartu Telegram: "bu:t|c|x:<uuid>". */
export function parseBotUpdateCallback(
	data: string | null | undefined,
): { action: BotUpdateTap; id: string } | null {
	const m = /^bu:([tcx]):([0-9a-f-]{36})$/i.exec(data ?? "");
	if (!m) return null;
	const action = ({ t: "terapkan", c: "cadangan", x: "abaikan" } as const)[
		m[1].toLowerCase() as "t" | "c" | "x"
	];
	return { action, id: m[2] };
}
