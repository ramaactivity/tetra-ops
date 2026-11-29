-- 20261129_event_transport_share.sql — satu mobil sewa dipakai beberapa event
-- di hari yang sama (owner 29 Nov 2026: "dibagi rata tanggungan sewa mobilnya
-- oleh event2 yang pake mobil sama").
--
-- Event yang berbagi mobil memegang transport_share_group yang sama.
-- transport_rental_cost tiap event = BAGIAN event itu (total dibagi rata, sisa
-- pembulatan ke event paling awal), jadi rekap, hutang ke owner, dan untung
-- per event tetap membaca kolom yang sama. Harga total = jumlah bagian grup.
-- Aditif & idempoten.

ALTER TABLE events ADD COLUMN IF NOT EXISTS transport_share_group uuid;

COMMENT ON COLUMN events.transport_share_group IS
	'Grup event yang memakai mobil sewa yang sama (hari yang sama). transport_rental_cost = bagian event ini; total sewa = SUM grup.';

CREATE INDEX IF NOT EXISTS events_transport_share_group_idx
	ON events (transport_share_group) WHERE transport_share_group IS NOT NULL;
