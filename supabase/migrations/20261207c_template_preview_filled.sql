-- Pratinjau template yang lubang fotonya sudah diisi foto acara asli (galeri katalog + portal).
-- Aditif. File frame asli (preview_path) tidak berubah; null = tampilkan frame kosong.
-- Saat gambar frame diganti, kolom ini dikosongkan oleh app supaya pratinjau tidak basi.
ALTER TABLE design_templates ADD COLUMN IF NOT EXISTS preview_filled_path text;
