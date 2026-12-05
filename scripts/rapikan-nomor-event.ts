/**
 * Rapikan format nomor HP lama di events (audit kontak #3, DR-085).
 * Kolom: client_wa, klien_wa, pic_wa, vendor_contact, extra_pics[].wa →
 * bentuk simpan "08…" lewat rapikanNomor (aturan yang sama dengan form).
 * Isian non-nomor ("-", teks) tidak disentuh.
 *
 *   npx tsx --env-file=.env.local scripts/rapikan-nomor-event.ts          # DRY-RUN
 *   npx tsx --env-file=.env.local scripts/rapikan-nomor-event.ts --apply  # satu UPDATE atomik
 *
 * --apply hanya setelah Rama setuju hasil dry-run. Baris yang berubah di
 * antara dry-run & apply dilewati (guard nilai lama).
 */
import { createClient } from "@supabase/supabase-js";
import { rapikanNomor } from "../src/lib/format";

const COLS = ["client_wa", "klien_wa", "pic_wa", "vendor_contact"] as const;
type Pic = { name?: string; wa?: string };
type Row = Record<(typeof COLS)[number], string | null> & {
	id: string;
	project_id: string;
	deleted_at: string | null;
	extra_pics: Pic[] | null;
};

// Tanpa top-level await: tsx memuat skrip .ts sebagai CJS.
async function main() {
	const sb = createClient(
		process.env.NEXT_PUBLIC_SUPABASE_URL as string,
		process.env.SUPABASE_SERVICE_ROLE_KEY as string,
	);
	const rows: Row[] = [];
	for (let f = 0; ; f += 1000) {
		const { data, error } = await sb
			.from("events")
			.select(`id, project_id, deleted_at, extra_pics, ${COLS.join(", ")}`)
			.order("id")
			.range(f, f + 999);
		if (error) throw error;
		rows.push(...(data as unknown as Row[]));
		if (data.length < 1000) break;
	}

	const fix = (v: string | null) => (v ? rapikanNomor(v) || null : v);
	const perKolom: Record<string, { n: number; contoh: string[] }> = {};
	const catat = (k: string, a: unknown, b: unknown) => {
		perKolom[k] ??= { n: 0, contoh: [] };
		perKolom[k].n++;
		if (perKolom[k].contoh.length < 4)
			perKolom[k].contoh.push(`${JSON.stringify(a)} → ${JSON.stringify(b)}`);
	};
	const q = (v: unknown) =>
		v == null ? "NULL" : `'${String(v).replace(/'/g, "''")}'`;

	const changes: string[] = [];
	let aktif = 0;
	for (const r of rows) {
		const set: string[] = [];
		const guard: string[] = [];
		for (const c of COLS) {
			const b = fix(r[c]);
			if (b === r[c]) continue;
			catat(c, r[c], b);
			set.push(`${c} = ${q(b)}`);
			guard.push(`${c} IS NOT DISTINCT FROM ${q(r[c])}`);
		}
		const pics = r.extra_pics ?? [];
		const picsBaru = pics.map((p) =>
			p.wa ? { ...p, wa: rapikanNomor(p.wa) } : p,
		);
		if (JSON.stringify(picsBaru) !== JSON.stringify(pics)) {
			pics.forEach((p, i) => {
				if (p.wa !== picsBaru[i].wa)
					catat("extra_pics.wa", p.wa, picsBaru[i].wa);
			});
			set.push(`extra_pics = ${q(JSON.stringify(picsBaru))}::jsonb`);
			guard.push(
				`extra_pics IS NOT DISTINCT FROM ${q(JSON.stringify(pics))}::jsonb`,
			);
		}
		if (!set.length) continue;
		if (!r.deleted_at) aktif++;
		changes.push(
			`UPDATE public.events SET ${set.join(", ")} WHERE id = ${q(r.id)} AND ${guard.join(" AND ")};`,
		);
	}

	console.log(
		`Event dibaca: ${rows.length}. Event yang nomornya dirapikan: ${changes.length} (${aktif} aktif, ${changes.length - aktif} sudah dihapus).`,
	);
	for (const [k, v] of Object.entries(perKolom))
		console.log(`- ${k}: ${v.n} nomor, contoh ${v.contoh.join(" | ")}`);

	if (!process.argv.includes("--apply")) {
		console.log(
			"\nDRY-RUN — tidak ada yang diubah. Tambah --apply setelah disetujui.",
		);
	} else if (changes.length) {
		const sql = `DO $$ BEGIN\n${changes.join("\n")}\nEND $$;`;
		const { error } = await sb.rpc("admin_exec_sql", { p_sql: sql });
		if (error) throw error;
		console.log(`\nAPPLIED: ${changes.length} event dalam satu transaksi.`);
	}
}

main().catch((e) => {
	console.error(e);
	process.exit(1);
});
