-- DR-082 (owner 5 Des 2026): kontak belum terdaftar bisa dijadikan nomor WO/EO
-- (Ariso & Friends WO — rekanan yang membawa klien, bukan klien/PIC acara).
-- Nomornya masuk master vendor (contacts type='vendor'); di sini cuma peran
-- 'wo' yang diizinkan. Melebarkan CHECK, tidak ada data yang berubah.
ALTER TABLE public.kontak_usulan DROP CONSTRAINT IF EXISTS kontak_usulan_peran_check;
ALTER TABLE public.kontak_usulan ADD CONSTRAINT kontak_usulan_peran_check
	CHECK (peran IS NULL OR peran IN ('klien', 'pic', 'wo'));
