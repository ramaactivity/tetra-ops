-- DR-075 lanjutan (Rama 2 Des): istilah klien di quotation lama = "Flooring".
-- Mengganti nama 2 add-on lantai yang dibuat di 20261202d (belum dipakai event/dokumen
-- mana pun saat diganti). Idempotent.
UPDATE addons SET name = 'Flooring Melaminto'
WHERE name = 'Lantai Melaminto' AND addon_group = 'backdrop_custom' AND deleted_at IS NULL;
UPDATE addons SET name = 'Flooring Karpet'
WHERE name = 'Lantai Karpet' AND addon_group = 'backdrop_custom' AND deleted_at IS NULL;
