-- 20261212b_crew_rekap_gabung.sql
-- Rekap gabungan (DR-103, Rama 12 Des 2026): crew yang pegang 2+ acara sehari mengisi rekap SEKALI. Data tetap satu
-- baris crew_rekap per acara (settle/stok/buku tidak berubah); baris yang diisi bersama ditandai satu gabung_group,
-- dan isian uang harian aslinya (sebelum dibagi) disimpan di gabung_input supaya form gabungan bisa dibuka ulang
-- persis seperti yang diketik crew. Aditif + idempotent.
ALTER TABLE crew_rekap ADD COLUMN IF NOT EXISTS gabung_group uuid;
ALTER TABLE crew_rekap ADD COLUMN IF NOT EXISTS gabung_input jsonb;
CREATE INDEX IF NOT EXISTS crew_rekap_gabung_group_idx ON crew_rekap (gabung_group) WHERE gabung_group IS NOT NULL;
