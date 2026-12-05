-- WA klien (pemilik acara) bila beda dari pembooking (Rama 5 Des 2026, audit
-- kontak). client_wa = "WA Pembooking" (tagihan & pengingat) — pada event lewat
-- WO isinya nomor WO, sehingga nomor pengantin/klien asli tidak punya tempat.
-- Aditif: nullable, tanpa backfill.
ALTER TABLE public.events ADD COLUMN IF NOT EXISTS klien_wa text;
COMMENT ON COLUMN public.events.klien_wa IS
	'WA pemilik acara bila beda dari pembooking (client_wa), mis. booking lewat WO. Opsional.';
