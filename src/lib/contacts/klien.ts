import { formatPhoneLocal } from "@/lib/format";
import { phoneTail } from "@/lib/leads/contacts";

/**
 * Daftar klien diturunkan dari event (audit kontak #5, 5 Des 2026) — bukan
 * tabel isian manual yang basi. Satu klien = nomor orangnya (klien_wa, kalau
 * kosong client_wa). Nomor yang ternyata nomor WO/vendor (event lewat vendor
 * yang belum punya klien_wa) tidak dipakai sebagai kunci → klien dikelompokkan
 * per nama dan ditandai "nomor klien belum ada". Murni supaya bisa dites.
 */
export type EventKontak = {
	project_id: string;
	event_title: string | null;
	event_date: string;
	status: string | null;
	channel: string | null;
	vendor_name: string | null;
	vendor_contact: string | null;
	client_name: string | null;
	client_org: string | null;
	client_wa: string | null;
	klien_wa: string | null;
	client_instagram: string[] | null;
};

export type AcaraRingkas = {
	project_id: string;
	judul: string;
	tanggal: string;
};

export type Klien = {
	kunci: string;
	nama: string;
	/** Nomor klien (format 08…); null = belum ada / yang tercatat nomor WO. */
	wa: string | null;
	/** Nomor pemesan kalau beda dengan nomor klien (WO, keluarga, kantor). */
	pemesan: string | null;
	instagram: string[];
	/** Vendor/WO yang membawa klien ini. */
	lewat: string[];
	jumlah: number;
	mendatang: number;
	berikut: AcaraRingkas | null;
	terakhir: AcaraRingkas | null;
};

const ringkas = (e: EventKontak): AcaraRingkas => ({
	project_id: e.project_id,
	judul: (
		e.event_title ||
		e.client_org ||
		e.client_name ||
		e.project_id
	).trim(),
	tanggal: e.event_date,
});

export function daftarKlien(
	events: EventKontak[],
	todayISO: string,
	/** 9 digit terakhir nomor vendor/WO yang terdaftar. */
	nomorVendor: ReadonlySet<string>,
): Klien[] {
	// Nomor WO = nomor vendor terdaftar + nomor yang di salah satu event sama
	// dengan kontak vendornya (ikut menandai event lain yang nama vendornya kosong).
	const nomorWoSet = new Set(nomorVendor);
	for (const e of events) {
		const t = phoneTail(e.client_wa);
		if (e.channel === "vendor" && t && t === phoneTail(e.vendor_contact))
			nomorWoSet.add(t);
	}
	const per = new Map<string, { evs: EventKontak[]; tail: string | null }>();
	for (const e of events) {
		if (e.status === "cancelled") continue;
		const tailKlien = phoneTail(e.klien_wa);
		const tailPemesan = phoneTail(e.client_wa);
		const nomorWo =
			!tailKlien &&
			!!tailPemesan &&
			e.channel === "vendor" &&
			nomorWoSet.has(tailPemesan);
		const tail = tailKlien ?? (nomorWo ? null : tailPemesan);
		const nama = (e.client_org || e.client_name || "").trim().toLowerCase();
		const kunci = tail ? `wa:${tail}` : nama ? `nama:${nama}` : null;
		if (!kunci) continue;
		const g = per.get(kunci) ?? { evs: [], tail };
		g.evs.push(e);
		per.set(kunci, g);
	}
	const out: Klien[] = [];
	for (const [kunci, { evs, tail }] of per) {
		evs.sort((a, b) => a.event_date.localeCompare(b.event_date));
		const akhir = evs[evs.length - 1];
		const lalu = evs.filter((e) => e.event_date < todayISO);
		const nanti = evs.filter((e) => e.event_date >= todayISO);
		const nomorKlien = tail
			? (evs
					.map((e) => (phoneTail(e.klien_wa) === tail ? e.klien_wa : null))
					.findLast(Boolean) ??
				evs
					.map((e) => (phoneTail(e.client_wa) === tail ? e.client_wa : null))
					.findLast(Boolean))
			: null;
		const pemesan = evs
			.map((e) => e.client_wa)
			.findLast((w) => w && phoneTail(w) && phoneTail(w) !== tail);
		out.push({
			kunci,
			nama:
				(akhir.client_org || akhir.client_name || "").trim() || "Tanpa nama",
			wa: nomorKlien ? formatPhoneLocal(nomorKlien) : null,
			pemesan: pemesan ? formatPhoneLocal(pemesan) : null,
			instagram: [...new Set(evs.flatMap((e) => e.client_instagram ?? []))],
			lewat: [
				...new Set(
					evs
						.filter((e) => e.channel === "vendor" && e.vendor_name?.trim())
						.map((e) => (e.vendor_name as string).trim()),
				),
			],
			jumlah: evs.length,
			mendatang: nanti.length,
			berikut: nanti[0] ? ringkas(nanti[0]) : null,
			terakhir: lalu.at(-1) ? ringkas(lalu.at(-1) as EventKontak) : null,
		});
	}
	// Yang punya acara mendatang dulu (terdekat), lalu yang terakhir paling baru.
	return out.sort((a, b) =>
		a.berikut && b.berikut
			? a.berikut.tanggal.localeCompare(b.berikut.tanggal)
			: a.berikut
				? -1
				: b.berikut
					? 1
					: (b.terakhir?.tanggal ?? "").localeCompare(
							a.terakhir?.tanggal ?? "",
						),
	);
}
