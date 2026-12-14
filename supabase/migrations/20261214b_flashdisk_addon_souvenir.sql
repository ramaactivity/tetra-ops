-- 20261214b_flashdisk_addon_souvenir.sql
-- DR-105 (Rama 14 Des 2026): mulai booking baru hari ini flashdisk TIDAK lagi termasuk paket — jadi add-on berbayar
-- Rp150.000 (modal flashdisk + box ±Rp75.500). Penggantinya kenang-kenangan gratis: keychain foto & photo magnet,
-- jumlahnya diisi per event (bawaan 2 + 2). Pouch tetap gratis untuk semua event.
-- events.include_flashdisk_pouch tetap ada untuk booking lama (13 event 2027 yang sudah dijanjikan flashdisk).
-- Aditif + idempotent.

-- Kolom dibuat TANPA default dulu supaya baris lama tetap NULL (= tidak ada kenang-kenangan),
-- baru default 2 dipasang untuk insert berikutnya (form, portal, jalur lain).
ALTER TABLE events ADD COLUMN IF NOT EXISTS souvenir_keychain_qty integer;
ALTER TABLE events ADD COLUMN IF NOT EXISTS souvenir_magnet_qty integer;
ALTER TABLE events ALTER COLUMN souvenir_keychain_qty SET DEFAULT 2;
ALTER TABLE events ALTER COLUMN souvenir_magnet_qty SET DEFAULT 2;
COMMENT ON COLUMN events.souvenir_keychain_qty IS 'Keychain foto gratis untuk klien (DR-105). NULL = booking lama';
COMMENT ON COLUMN events.souvenir_magnet_qty IS 'Photo magnet gratis untuk klien (DR-105). NULL = booking lama';

-- Add-on flashdisk. Stok dipotong lewat rekap crew (flashdisk_used = flashdisk + box + pouch), bukan inventory_item_id,
-- sama seperti Keychain/Photomagnet — kalau ditautkan juga, stok terpotong dua kali.
INSERT INTO addons (name, unit, price, hpp, category, is_active, is_public, includes)
SELECT 'Flashdisk + Box Custom', 'set', 150000, 75500, 'print_extras', true, true,
       ARRAY['Berisi seluruh file foto acara']
WHERE NOT EXISTS (SELECT 1 FROM addons WHERE name = 'Flashdisk + Box Custom' AND deleted_at IS NULL);
