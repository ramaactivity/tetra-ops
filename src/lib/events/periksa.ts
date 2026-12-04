import type { SupabaseClient } from "@supabase/supabase-js";
import {
	activeMinutes,
	parseSegments,
	timeToMinutes,
} from "@/lib/schedule/segments";
import { type BotKolom, botLabel } from "./bot-updates";
import { durationLabel, extraHoursOf } from "./extra-hours";

/**
 * Final checker data event (Rama 4 Des): hal yang saling bertentangan atau
 * belum diputuskan owner, sebelum crew dikabari. Contoh asal: paket 3 jam
 * tapi jam acara 11.00–13.00 (bot salah baca chat klien).
 *
 * Satu definisi untuk halaman event, respons /api/bot/booking (bot bertanya
 * ulang ke klien), dan kabar owner saat briefing crew terkirim.
 */

export type PeriksaInput = {
	start_time: string | null;
	end_time: string | null;
	setup_time: string | null;
	session_segments: unknown;
	/** Durasi paket (jam); null = paket belum pasti → durasi tidak dicek. */
	package_hours: number | null;
	/** Tambahan Durasi (dibeli + bonus). */
	extra_hours: number;
	/** event_bot_updates berstatus menunggu (usulan dari chat). */
	menunggu?: Array<{
		kolom: BotKolom;
		nilai: string;
		nilai_lama: string | null;
		nilai_baru: string | null;
	}>;
};

const hm = (t: string) => t.slice(0, 5).replace(":", ".");
const jam = (min: number) =>
	`${`${Math.round((min / 60) * 10) / 10}`.replace(".", ",")} jam`;

export function periksaEvent(e: PeriksaInput): string[] {
	const out: string[] = [];
	const a = timeToMinutes(e.start_time);
	const b = timeToMinutes(e.end_time);
	const seg = parseSegments(e.session_segments);
	const aktif =
		seg && seg.length >= 2
			? activeMinutes(seg)
			: a !== null && b !== null && a !== b
				? (b - a + 1440) % 1440
				: null;
	if (aktif !== null && e.package_hours) {
		const target = (e.package_hours + e.extra_hours) * 60;
		if (aktif !== target)
			out.push(
				`Jam acara ${hm(e.start_time ?? "")}–${hm(e.end_time ?? "")} = ${jam(aktif)}${seg && seg.length >= 2 ? " aktif" : ""}, padahal durasinya ${durationLabel(e.package_hours, 0, e.extra_hours)}`,
			);
	}
	const s = timeToMinutes(e.setup_time);
	if (s !== null && a !== null && s >= a)
		out.push(
			`Jam setup ${hm(e.setup_time ?? "")} tidak sebelum jam mulai ${hm(e.start_time ?? "")}`,
		);
	for (const r of e.menunggu ?? []) {
		const baru = r.nilai_baru ?? r.nilai;
		out.push(
			`Usulan dari chat belum diputuskan — ${botLabel(r.kolom)}: ${r.nilai_lama ? `${r.nilai_lama} → ${baru}` : baru}`,
		);
	}
	return out;
}

type AddonRow = {
	event_id: string;
	quantity: number;
	addon: unknown;
};
const one = <T>(x: T | T[] | null | undefined): T | null =>
	Array.isArray(x) ? (x[0] ?? null) : (x ?? null);

/** periksaEvent untuk beberapa event sekaligus. Gagal baca → throw (jangan "aman" palsu). */
export async function periksaEvents(
	db: SupabaseClient,
	ids: string[],
): Promise<Map<string, string[]>> {
	const res = new Map<string, string[]>();
	if (!ids.length) return res;
	const addonSel = "event_id, quantity, addon:addons(name, unit, category)";
	const [ev, adds, bon, wait] = await Promise.all([
		db
			.from("events")
			.select(
				"id, start_time, end_time, setup_time, session_segments, package:packages(duration_hours)",
			)
			.in("id", ids),
		db.from("event_addons").select(addonSel).in("event_id", ids),
		db.from("event_bonuses").select(addonSel).in("event_id", ids),
		db
			.from("event_bot_updates")
			.select("event_id, kolom, nilai, nilai_lama, nilai_baru")
			.in("event_id", ids)
			.eq("status", "menunggu")
			.order("created_at"),
	]);
	const err = ev.error ?? adds.error ?? bon.error ?? wait.error;
	if (err) throw new Error(`periksa event: ${err.message}`);
	for (const e of ev.data ?? []) {
		const rows = [
			...((adds.data ?? []) as AddonRow[]),
			...((bon.data ?? []) as AddonRow[]),
		].filter((r) => r.event_id === e.id);
		const pkg = one(
			e.package as unknown as { duration_hours: number | null } | null,
		);
		res.set(
			e.id,
			periksaEvent({
				...e,
				package_hours: pkg?.duration_hours ? Number(pkg.duration_hours) : null,
				extra_hours: extraHoursOf(
					rows.map((r) => ({
						quantity: r.quantity,
						addon: one(r.addon as { name: string } | null),
					})),
				),
				menunggu: (wait.data ?? []).filter((w) => w.event_id === e.id),
			}),
		);
	}
	return res;
}
