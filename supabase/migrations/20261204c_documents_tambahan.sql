-- Invoice tambahan (Rama 4 Des 2026, kasus Yessi — voucher dipesan setelah lunas).
-- Invoice tambahan = invoice berdiri sendiri (event_id NULL) yang menunjuk ke
-- event asalnya lewat kolom ini, supaya semua pencarian "invoice aktif event"
-- (event_id = …) tetap menemukan invoice utama saja. Aditif.
ALTER TABLE public.documents
  ADD COLUMN IF NOT EXISTS tambahan_event_id uuid REFERENCES public.events(id);

CREATE INDEX IF NOT EXISTS documents_tambahan_event_id_idx
  ON public.documents (tambahan_event_id)
  WHERE tambahan_event_id IS NOT NULL;

COMMENT ON COLUMN public.documents.tambahan_event_id IS
  'Invoice tambahan setelah event lunas: event asal. event_id dibiarkan NULL.';
