-- Akun Instagram klien (Rama 5 Des 2026): tim sosmed nge-tag klien saat posting.
-- Sebelumnya nyasar ke crew_notes ("Dari bot WA: - Instagram: …").
-- Aditif: kolom nullable, tanpa backfill. Isi = handle tanpa @, huruf kecil.
ALTER TABLE public.events ADD COLUMN IF NOT EXISTS client_instagram text[];
COMMENT ON COLUMN public.events.client_instagram IS
	'Akun Instagram klien tanpa @ (bisa lebih dari satu, mis. dua pengantin). Bukan data rahasia — crew boleh lihat.';
