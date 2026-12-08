-- 20261208b_event_venue_room_klien_name.sql
-- Rama 8 Des 2026:
--   venue_room = ruangan/ballroom di dalam venue ("Kayu Manis Room"). Satu
--     venue (master `venues`) punya banyak ruangan; dulu ditulis menempel di
--     nama venue ("Pullman … — Kayu Manis Room") sehingga master venue dobel.
--   klien_name = nama orang di pihak klien (pemilik acara), pasangan klien_wa.
--     client_org tetap nama perusahaan/instansi/pengantin. Untuk booking lewat
--     EO, orang EO-nya ada di vendor_pic_name; ini orang di pihak kliennya.
-- Aditif, nullable, idempotent.
ALTER TABLE events
	ADD COLUMN IF NOT EXISTS venue_room TEXT,
	ADD COLUMN IF NOT EXISTS klien_name TEXT;

COMMENT ON COLUMN events.venue_room IS
	'Ruangan / ballroom di dalam venue (opsional). venue_name = gedung/hotel.';
COMMENT ON COLUMN events.klien_name IS
	'Nama orang di pihak klien (pemilik acara), pasangan klien_wa. Opsional.';
