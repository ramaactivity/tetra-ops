-- DR-075 (Rama 2 Des): harga katalog flooring per m² — sebelumnya 0 (diisi admin per dokumen).
-- Idempotent; hanya 2 baris add-on grup backdrop_custom.
UPDATE addons SET price = 50000
WHERE name = 'Flooring Melaminto' AND addon_group = 'backdrop_custom' AND deleted_at IS NULL;
UPDATE addons SET price = 25000
WHERE name = 'Flooring Karpet' AND addon_group = 'backdrop_custom' AND deleted_at IS NULL;
