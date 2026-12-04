-- Migration: paket Mingle Photobooth (pricelist "PRICELIST MINGLE 2026", ACC Rama 4 Des 2026).
-- Mingle = crew keliling ke tamu bawa kamera portable, tanpa booth/backdrop.
-- Dua kategori karena isinya beda:
--   mingle      = Cetak + File: 2 crew + meja cetak (printer DNP) → MAKAN jatah unit booth.
--   mingle_file = File Only: 1 crew, tanpa cetak → TIDAK makan jatah unit booth.
-- Harga: Cetak 2/3/4 jam = 2,3/2,8/3,3 jt; File Only = 1,6/2,0/2,4 jt; > 4 jam +500rb/jam.
-- Durasi mengikuti booth: 2–6 & 8 jam publik, 9–12 jam internal.
-- Polaroid = add-on "Layout Polaroid (Mingle)" Rp500rb (khusus Mingle; booth Polaroid tetap gratis).
-- Extend hari H Mingle Rp600rb/jam (booth Rp500rb).
-- Semua baris baru is_public=false; dibuka oleh 20261204b setelah kode baru ter-deploy.
-- Voucher Photobooth naik 25rb → 35rb (event lama aman: event_addons menyimpan unit_price sendiri).
-- Idempotent. Dijalankan per statement (apply-migration) → ADD VALUE sudah commit sebelum dipakai.

ALTER TYPE service_type ADD VALUE IF NOT EXISTS 'mingle';
ALTER TYPE service_type ADD VALUE IF NOT EXISTS 'mingle_file';

INSERT INTO packages (name, category, frame_size, duration_hours, base_price, description, is_active, is_public, public_sort)
SELECT v.name, v.cat::service_type, v.frame::frame_size, v.h, v.price, v.descr, true, false, v.sort
FROM (
  SELECT
    'Mingle ' || f.label || ' Unlimited ' || h || ' Jam' AS name,
    'mingle' AS cat, f.frame, h,
    2300000 + 500000 * (h - 2) AS price,
    'Mingle photobooth (crew keliling) cetak ' || f.label || ' unlimited + soft file selama ' || h || ' jam' AS descr,
    80 AS sort
  FROM (VALUES ('Strip 2R', '2R'), ('4R', '4R'), ('Polaroid', 'polaroid')) AS f(label, frame),
       unnest(ARRAY[2,3,4,5,6,8,9,10,11,12]) AS h
  UNION ALL
  SELECT
    'Mingle File Only ' || h || ' Jam', 'mingle_file', 'none', h,
    CASE WHEN h <= 4 THEN (ARRAY[1600000, 2000000, 2400000])[h - 1]
         ELSE 2400000 + 500000 * (h - 4) END,
    'Mingle photobooth (crew keliling) soft file only selama ' || h || ' jam',
    85
  FROM unnest(ARRAY[2,3,4,5,6,8,9,10,11,12]) AS h
) AS v
WHERE NOT EXISTS (SELECT 1 FROM packages p WHERE p.name = v.name AND p.deleted_at IS NULL);

-- Durasi panjang (9–12 jam) tetap internal seperti booth; yang lain dibuka di 20261204b.
UPDATE packages SET public_description = 'Crew keliling menghampiri tamu dengan kamera portable, foto langsung dicetak di meja cetak. Tanpa antre, tanpa booth.'
WHERE category = 'mingle' AND deleted_at IS NULL AND public_description IS NULL;
UPDATE packages SET public_description = 'Crew keliling memotret tamu, soft file diambil lewat scan QR. Tanpa cetak, tanpa booth.'
WHERE category = 'mingle_file' AND deleted_at IS NULL AND public_description IS NULL;

INSERT INTO addons (name, unit, price, category, requires_extra_crew, is_active, is_public)
SELECT v.name, v.unit, v.price, v.cat::addon_category, false, true, false
FROM (VALUES
  ('Layout Polaroid (Mingle)', 'acara', 500000, 'print_extras'),
  ('Tambahan Durasi 1 Jam (Mingle)', '1 Jam', 600000, 'time_extras')
) AS v(name, unit, price, cat)
WHERE NOT EXISTS (SELECT 1 FROM addons a WHERE a.name = v.name AND a.deleted_at IS NULL);

UPDATE addons SET price = 35000
WHERE name = 'Voucher Photobooth' AND deleted_at IS NULL AND price = 25000;
