-- Ruang e-meterai di dokumen (18 Des 2026). Aktif → blok tanda tangan PDF
-- diberi ruang kosong ±75×77pt di kiri tanda tangan supaya kotak e-meterai
-- portal (±60pt) muat tanpa menimpa ketentuan/nama. Aditif, default mati.
alter table public.documents
  add column if not exists meterai_enabled boolean not null default false;

comment on column public.documents.meterai_enabled is
  'Cetak ruang e-meterai di kiri tanda tangan (dokumen > Rp5 juta).';

-- Invoice PT Ruang Raya (INV-TP-08-14122026) sudah dibubuhi e-meterai
-- dengan tata letak ini → tandai supaya unduhan ulang tetap sama.
update public.documents set meterai_enabled = true
  where doc_number = 'INV-TP-08-14122026' and meterai_enabled = false;
