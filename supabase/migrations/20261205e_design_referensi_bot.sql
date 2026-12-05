-- DR-090: referensi desain (poster, flyer, banner, key visual, logo) yang
-- diteruskan bot WA (kontrak Hermes t_6c485d90). Idempoten per wa_msg_id.
-- Acara sudah diketahui → langsung jadi design_files; tahap booking → tertahan
-- di kartu Booking Masuk dan dipindah ke design_files saat kartu jadi event.

ALTER TABLE design_files ADD COLUMN IF NOT EXISTS keterangan text;

CREATE TABLE IF NOT EXISTS design_referensi_bot (
	id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	wa_msg_id text NOT NULL UNIQUE,
	phone text,
	event_id uuid REFERENCES events(id) ON DELETE SET NULL,
	booking_inbox_id uuid REFERENCES booking_inbox(id) ON DELETE SET NULL,
	design_file_id uuid REFERENCES design_files(id) ON DELETE SET NULL,
	path text NOT NULL,
	mime text NOT NULL,
	caption text,
	isi text,
	waktu_pesan timestamptz,
	created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS design_referensi_bot_inbox_idx
	ON design_referensi_bot (booking_inbox_id) WHERE design_file_id IS NULL;

ALTER TABLE design_referensi_bot ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS design_referensi_bot_owner_select ON design_referensi_bot;
CREATE POLICY design_referensi_bot_owner_select ON design_referensi_bot FOR SELECT
	USING (is_owner_level());
