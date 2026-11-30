-- 20261130_crew_fee_gabungan.sql — satu transfer fee crew untuk beberapa event
-- di hari yang sama (owner 30 Nov 2026: "settle itu finalisasi semuanya, fee
-- sudah ditransfer & ada buktinya").
--
-- Fee crew yang dibayar dalam SATU transfer memegang fee_gabungan yang sama.
-- Bukti transfer menempel di semua anggota, biaya admin dibagi rata
-- (payment_admin_fee = bagian tiap event), dan saat settle anggota yang
-- event-nya sudah di-settle tapi belum dibayar ikut dilunasi. Aditif & idempoten.

ALTER TABLE crew_assignments ADD COLUMN IF NOT EXISTS fee_gabungan uuid;

COMMENT ON COLUMN crew_assignments.fee_gabungan IS
	'Grup transfer gabungan fee satu crew untuk beberapa event sehari (DR-072). payment_admin_fee = bagian admin event ini.';

CREATE INDEX IF NOT EXISTS crew_assignments_fee_gabungan_idx
	ON crew_assignments (fee_gabungan) WHERE fee_gabungan IS NOT NULL;
