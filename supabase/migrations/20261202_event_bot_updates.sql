-- 20261202_event_bot_updates.sql
-- Info dari chat klien (bot WA → POST /api/bot/booking) untuk event yang sudah
-- ada. Satu baris = satu kolom dari satu kiriman bot:
--   mode 'auto'   → kolom event masih kosong & tidak krusial → langsung diisi
--                   (status 'diterapkan', atau 'gagal' + catatan)
--   mode 'usulan' → krusial / menimpa isi lama → menunggu owner
--                   (Terapkan / Abaikan; tanggal, lokasi, unit lewat Edit booking)
-- Jejak + bukti (kutipan chat) untuk owner. Bot tidak pernah menulis events
-- langsung. Aditif & idempotent.

CREATE TABLE IF NOT EXISTS event_bot_updates (
	id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	event_id uuid NOT NULL REFERENCES events(id),
	booking_inbox_id uuid REFERENCES booking_inbox(id),
	-- Kunci data bot (INBOX_DATA_KEYS), mis. 'pic', 'jam', 'catatan'.
	kolom text NOT NULL,
	-- Nilai mentah dari bot (dasar dedupe & penerapan ulang).
	nilai text NOT NULL,
	-- Tampilan untuk owner: isi event saat dicatat → isi baru.
	nilai_lama text,
	nilai_baru text,
	kutipan text,
	-- Isi data seluruh kiriman (paket butuh jam dari kiriman yang sama).
	kiriman jsonb NOT NULL DEFAULT '{}'::jsonb,
	mode text NOT NULL CHECK (mode IN ('auto', 'usulan')),
	status text NOT NULL
		CHECK (status IN ('diterapkan', 'menunggu', 'diabaikan', 'gagal')),
	catatan text,
	created_at timestamptz NOT NULL DEFAULT now(),
	diputuskan_at timestamptz,
	diputuskan_oleh uuid REFERENCES users(id)
);

CREATE INDEX IF NOT EXISTS event_bot_updates_event_idx
	ON event_bot_updates (event_id, created_at DESC);
CREATE INDEX IF NOT EXISTS event_bot_updates_menunggu_idx
	ON event_bot_updates (status) WHERE status = 'menunggu';

-- RLS: owner/super_admin saja (crew tidak melihat). Tulis lewat admin client.
ALTER TABLE event_bot_updates ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS event_bot_updates_owner_select ON event_bot_updates;
CREATE POLICY event_bot_updates_owner_select ON event_bot_updates FOR SELECT
	USING (is_owner_level());

DROP POLICY IF EXISTS event_bot_updates_owner_update ON event_bot_updates;
CREATE POLICY event_bot_updates_owner_update ON event_bot_updates FOR UPDATE
	USING (is_owner_level()) WITH CHECK (is_owner_level());
