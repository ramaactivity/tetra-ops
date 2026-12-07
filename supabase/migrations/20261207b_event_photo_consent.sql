-- Izin foto acara ditampilkan Tetra (Rama 7 Des 2026): centang opsional di form booking web
-- (client_bookings.detail.izin_portofolio) ikut ke event saat booking dikonversi, dan admin bisa
-- mengisinya untuk booking dari chat. NULL = belum ditanya, true = boleh, false = tidak diizinkan.
ALTER TABLE public.events ADD COLUMN IF NOT EXISTS photo_consent boolean;
COMMENT ON COLUMN public.events.photo_consent IS
	'Klien mengizinkan foto acaranya ditampilkan di Instagram/galeri Tetra. NULL = belum ditanya.';
