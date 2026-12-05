/**
 * Satu aturan harga paket (audit portal P1 #11): wizard (groupCatalog), event (resolveBasePrice), dan quotation bot
 * (pickPackage) memanggil fungsi yang sama. Murni, tanpa impor server — aman untuk komponen klien.
 */
export type BarisPaket = {
	category: string;
	frame_size: string | null;
	duration_hours: number;
	base_price: number | string;
	is_active?: boolean | null;
};

/**
 * Harga satu unit paket untuk kategori × durasi. `frame` diisi → hanya ukuran itu (atau paket tanpa ukuran); kosong →
 * termurah dari semua ukuran (pricelist: harga per durasi sama untuk semua ukuran; kalau ternyata beda, klien tidak
 * pernah ditagih lebih dari yang disepakati). null = tidak ada paket berdurasi persis itu.
 */
export function hargaDurasi(
	rows: BarisPaket[],
	category: string,
	hours: number,
	frame?: string | null,
): number | null {
	const f = frame?.toLowerCase() ?? null;
	const harga = rows
		.filter(
			(r) =>
				r.is_active !== false &&
				r.category === category &&
				r.duration_hours === hours &&
				(f === null ||
					!r.frame_size ||
					r.frame_size === "none" ||
					r.frame_size.toLowerCase() === f),
		)
		.map((r) => Number(r.base_price));
	return harga.length ? Math.min(...harga) : null;
}
