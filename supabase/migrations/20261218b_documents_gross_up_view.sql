-- Cara tampil gross-up di dokumen (18 Des 2026, permintaan PT Ruang Raya).
--   tambah  : harga dasar + baris "Gross-up PPh r%", Total = bruto (bawaan lama)
--   potong  : harga ditulis bruto, "PPh r% (dipotong klien)" sebagai potongan,
--             Total = netto (yang ditransfer klien)
--   lebur   : harga ditulis bruto tanpa rincian pajak, Total = bruto
-- Hanya tampilan dokumen; tagihan event tidak berubah.
-- Menggantikan kolom boolean gross_up_withheld yang dibuat beberapa menit
-- sebelumnya di hari yang sama (belum pernah dipakai kode yang tayang; isinya
-- hanya tanda di INV-TP-08-14122026, dipindah ke 'potong' di bawah).
alter table public.documents
  add column if not exists gross_up_view text not null default 'tambah'
  check (gross_up_view in ('tambah', 'potong', 'lebur'));

comment on column public.documents.gross_up_view is
  'Tampilan gross-up: tambah (baris gross-up) | potong (PPh dipotong klien) | lebur (termasuk harga).';

update public.documents set gross_up_view = 'potong'
  where doc_number = 'INV-TP-08-14122026' and gross_up_view = 'tambah';

alter table public.documents drop column if exists gross_up_withheld;
