-- Backdrop Custom (DR-075, Rama 2 Des 2026). Dikerjakan vendor rekanan, ke klien
-- selalu layanan Tetra (nama vendor tidak pernah tampil). Dijual seharga vendor;
-- klien bayar ke Tetra, Tetra bayar vendor dikurangi komisi → untung = komisi.
--   - addons.includes: rincian isi yang tampil di quotation/invoice (kalimat klien).
--   - 3 add-on per m²: dinding, lantai melaminto, lantai karpet (lantai = baris
--     sendiri, luasnya bisa beda). Harga lantai 0 = diisi admin per dokumen sampai
--     Rama menetapkan harga katalog.
-- Aditif & idempotent.

ALTER TABLE addons ADD COLUMN IF NOT EXISTS includes text[];

INSERT INTO addons (name, unit, price, category, min_qty, is_public, is_active, addon_group, includes)
SELECT v.name, 'm²', v.price, 'experience', v.min_qty, false, true, 'backdrop_custom', v.includes
FROM (VALUES
	('Backdrop Custom', 300000, 4, ARRAY[
		'Rangka multiplex',
		'Desain & cetak flexy sesuai tema acara',
		'Lampu sorot backdrop',
		'Pasang & bongkar di lokasi',
		'Desain final paling lambat H-7'
	]),
	('Lantai Melaminto', 0, NULL::int, ARRAY[
		'Lantai melaminto hitam mengilap di depan backdrop',
		'Pasang & bongkar di lokasi'
	]),
	('Lantai Karpet', 0, NULL::int, ARRAY[
		'Karpet hitam di depan backdrop',
		'Pasang & bongkar di lokasi'
	])
) AS v(name, price, min_qty, includes)
WHERE NOT EXISTS (
	SELECT 1 FROM addons a WHERE a.name = v.name AND a.deleted_at IS NULL
);
