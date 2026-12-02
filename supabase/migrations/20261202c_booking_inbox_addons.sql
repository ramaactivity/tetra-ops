-- 20261202c_booking_inbox_addons.sql
-- Add-on dari chat (bot WA) — dulu hilang di 3 tempat (skill Hermes, bot,
-- INBOX_DATA_KEYS) sehingga Buat Event tidak pernah mengisi add-on (Yeki 2 Des:
-- Break Time 3 jam Rp300.000 hanya di catatan). Satu elemen:
-- {nama, jumlah, qty, harga_sepakat (TOTAL baris), disetujui_oleh, kutipan}.
-- Aditif & idempotent.
ALTER TABLE booking_inbox
	ADD COLUMN IF NOT EXISTS addons jsonb NOT NULL DEFAULT '[]'::jsonb;
