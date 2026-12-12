-- 20261212_crew_briefings_owner_h1.sql
-- Cek persiapan H-1 ke grup WA owner (Rama 12 Des 2026: crew lupa bawa backdrop). Jenis baru 'owner_h1' = kunci
-- idempoten per event untuk pesan itu. Aditif: hanya melonggarkan CHECK. Idempotent.
ALTER TABLE crew_briefings DROP CONSTRAINT IF EXISTS crew_briefings_kind_check;
ALTER TABLE crew_briefings ADD CONSTRAINT crew_briefings_kind_check
	CHECK (kind IN ('h1', 'hari_h', 'selesai', 'owner_h1'));
