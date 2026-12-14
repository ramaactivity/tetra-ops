-- 20261214_events_info_menyusul.sql
-- Rama 14 Des 2026: info klien & acara (klien, nama acara, kontak klien, Instagram) boleh ditandai "Menyusul" di form
-- booking, lalu jadi bahan pertanyaan ke EO/WO lewat tombol "Minta data". Kunci yang sah ada di lib/events/tbc.ts
-- (INFO_MENYUSUL); tanda dianggap gugur begitu kolomnya terisi (dicek saat dibaca). Aditif + idempotent.
ALTER TABLE events ADD COLUMN IF NOT EXISTS info_menyusul text[];
COMMENT ON COLUMN events.info_menyusul IS 'Kunci info klien/acara yang ditandai menyusul: klien, nama_acara, kontak_klien, instagram (lib/events/tbc.ts)';
