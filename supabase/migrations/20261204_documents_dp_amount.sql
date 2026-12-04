-- Invoice dari quotation (keputusan Hermes t_386b9db7, owner 4 Des 2026): uang muka ditulis satu baris
-- "Uang Muka (DP)" dengan nominalnya. Aditif, nullable: dokumen lama tidak berubah.
alter table public.documents
  add column if not exists dp_amount integer;
alter table public.documents
  drop constraint if exists documents_dp_amount_positive;
alter table public.documents
  add constraint documents_dp_amount_positive check (dp_amount is null or dp_amount > 0);
