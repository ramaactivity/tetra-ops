-- DR-075 (Rama 2 Des, poin g): Backdrop Custom + flooring tampil di booking engine klien.
-- Flooring berharga 0 tampil "Harga dikonfirmasi admin". Idempotent.
UPDATE addons SET is_public = true
WHERE addon_group = 'backdrop_custom' AND deleted_at IS NULL AND is_public = false;
