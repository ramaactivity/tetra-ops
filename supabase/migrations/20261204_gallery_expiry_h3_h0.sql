-- 20261204_gallery_expiry_h3_h0.sql
-- Pengingat galeri klien (owner 4 Des): jadwal H-7, H-3, hari terakhir 16.00 WIB, dan
-- penanda `galeri_aman` (klien bilang sudah download → sisa pengingat event berhenti).
-- Aditif: hanya menambah nilai yang diizinkan; galeri_h1 lama tetap sah.
ALTER TABLE event_messages DROP CONSTRAINT IF EXISTS event_messages_kind_check;
ALTER TABLE event_messages ADD CONSTRAINT event_messages_kind_check
	CHECK (kind IN ('galeri', 'galeri_kosong', 'galeri_h7', 'galeri_h1', 'galeri_h3', 'galeri_h0', 'galeri_aman'));
UPDATE system_config SET description = 'Pengingat galeri klien mau habis (H-7 & H-3 10.00, hari terakhir 16.00 WIB)'
	WHERE key = 'gallery_expiry_enabled';
