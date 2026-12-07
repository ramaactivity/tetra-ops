-- Migration: link booking terisi per nomor WA (Rama ACC 7 Des 2026, lewat sesi HERMES).
-- Bot WA sudah mengumpulkan data acara → POST /api/bot/booking-link → /booking?t=<token>.
-- Wizard terisi (paket, tanggal, jam, jenis acara, venue/kota, nama klien, nama acara) dan
-- nomor WA dianggap terverifikasi (chat datang dari nomor itu, prinsip DR-027).
-- Aturan: berlaku 48 jam, SEKALI PAKAI (dihabiskan saat booking dikirim, bukan saat dibuka —
-- pratinjau link WhatsApp tidak menghabiskannya), tidak membuka dasbor booking lain.
-- Tabel terpisah dari portal_invites: token ini tidak boleh bisa dipakai di /akun/masuk.
CREATE TABLE IF NOT EXISTS portal_booking_links (
	id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	token_hash text NOT NULL UNIQUE,
	person_id uuid NOT NULL REFERENCES portal_people(id) ON DELETE CASCADE,
	-- { paket, durasi_jam, tanggal, jam, jenis_acara, kota, venue, nama, nama_acara }
	prefill jsonb NOT NULL DEFAULT '{}'::jsonb,
	booking_inbox_id uuid REFERENCES booking_inbox(id) ON DELETE SET NULL,
	external_id text,
	-- Pembuat: bot (POST /api/bot/booking-link) atau admin dari kartu Booking Masuk.
	created_by text NOT NULL DEFAULT 'bot' CHECK (created_by IN ('bot', 'admin')),
	created_by_user uuid REFERENCES users(id),
	-- Cabut link = expires_at diisi now().
	expires_at timestamptz NOT NULL,
	-- Dibuka klien: dicatat dari browser (bukan render server — pratinjau WA ikut membuka URL).
	opened_at timestamptz,
	used_at timestamptz,
	client_booking_id uuid REFERENCES client_bookings(id) ON DELETE SET NULL,
	created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS portal_booking_links_person_idx ON portal_booking_links (person_id);
CREATE INDEX IF NOT EXISTS portal_booking_links_inbox_idx ON portal_booking_links (booking_inbox_id)
	WHERE booking_inbox_id IS NOT NULL;
ALTER TABLE portal_booking_links ENABLE ROW LEVEL SECURITY;
