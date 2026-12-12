import type { RekapFormDefaults } from "@/components/rekap/rekap-form";

/** Kolom crew_rekap yang dibaca form rekap (crew & rekap gabungan). */
export const REKAP_FORM_SELECT = `id, cetak_total, spot_cetak, media_set_used, sleeve_used,
	flashdisk_used, pouch_used, photomagnet_used, keychain_used,
	custom_materials,
	proof_photo_urls, crew_notes, is_approved, reviewed_at, review_notes,
	transport_method, transport_cost,
	transport_proof_berangkat_url, transport_proof_pulang_url,
	bensin_cost, toll_cost, parking_cost, konsumsi_cost, extend_jam, lainnya_items,
	expense_paid_by, expense_nota_urls, uj_terima, uj_metode, uj_holder, uj_sisa, uj_bukti_url, uj_kembali_metode, uj_kembali_bukti_url, uj_rincian, uj_kembali_owner, uj_kembali_jumlah, uj_kembali_tanggal`;

type Row = Record<string, unknown>;
const str = (v: unknown, fallback = "") =>
	v === null || v === undefined ? fallback : String(v);
const json = (v: unknown, fallback: string) =>
	v === null || v === undefined ? fallback : JSON.stringify(v);

/** Baris crew_rekap → isian awal form rekap. */
export function rekapKeDefaults(r: Row): RekapFormDefaults {
	const method = r.transport_method;
	return {
		cetak_total: str(r.cetak_total, "0"),
		spot_cetak: json(r.spot_cetak, "{}"),
		media_set_used: str(r.media_set_used, "0"),
		sleeve_used: str(r.sleeve_used, "0"),
		flashdisk_used: str(r.flashdisk_used, "0"),
		pouch_used: str(r.pouch_used, "0"),
		photomagnet_used: str(r.photomagnet_used, "0"),
		keychain_used: str(r.keychain_used, "0"),
		custom_materials: json(r.custom_materials, "{}"),
		proof_photo_urls: ((r.proof_photo_urls as string[] | null) ?? []).join(
			"\n",
		),
		crew_notes: str(r.crew_notes),
		transport_method:
			method === "online" || method === "rental" ? method : "none",
		transport_cost: str(r.transport_cost, "0"),
		transport_proof_berangkat_url: str(r.transport_proof_berangkat_url),
		transport_proof_pulang_url: str(r.transport_proof_pulang_url),
		bensin_cost: str(r.bensin_cost, "0"),
		toll_cost: str(r.toll_cost, "0"),
		parking_cost: str(r.parking_cost, "0"),
		konsumsi_cost: str(r.konsumsi_cost, "0"),
		extend_jam: str(r.extend_jam, "0"),
		lainnya_items: json(r.lainnya_items, "[]"),
		expense_paid_by: json(r.expense_paid_by, "{}"),
		expense_nota_urls: json(r.expense_nota_urls, "{}"),
		uj_terima: str(r.uj_terima, "0"),
		uj_metode: str(r.uj_metode),
		uj_holder: str(r.uj_holder),
		uj_sisa: str(r.uj_sisa),
		uj_bukti_url: str(r.uj_bukti_url),
		uj_kembali_metode: str(r.uj_kembali_metode),
		uj_kembali_bukti_url: str(r.uj_kembali_bukti_url),
		uj_rincian: r.uj_rincian ? JSON.stringify(r.uj_rincian) : "",
		uj_kembali_owner: str(r.uj_kembali_owner),
		uj_kembali_jumlah:
			r.uj_kembali_jumlah != null ? String(r.uj_kembali_jumlah) : "",
		uj_kembali_tanggal: str(r.uj_kembali_tanggal),
	};
}
