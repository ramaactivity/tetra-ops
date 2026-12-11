-- Arsip foto terbaik per acara (Rama 11 Des 2026, DR-099): galeri Booth dihapus ±3 bulan
-- setelah acara, jadi 5–15 foto terbaik (wedding: pengantin) disalin ke R2 Ops
-- `stok-foto/<project_id>/…` dan dicatat di sini. Dipilih Studio Konten lewat
-- POST /api/studio-konten/arsip; jaring pengaman cron /api/cron/arsip-foto menyimpan
-- 10 foto otomatis kalau 14 hari sebelum dihapus belum ada yang dipilih.
CREATE TABLE IF NOT EXISTS public.foto_arsip (
	id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	project_id text NOT NULL,
	path text NOT NULL UNIQUE,
	session_id text NOT NULL,
	kind text NOT NULL,
	idx integer NOT NULL DEFAULT 0,
	taken_at timestamptz,
	catatan text,
	sumber text NOT NULL DEFAULT 'studio_konten' CHECK (sumber IN ('studio_konten', 'otomatis')),
	created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS foto_arsip_project_idx ON public.foto_arsip (project_id);
-- Hanya service role (API & cron); tanpa policy = tertutup untuk user biasa.
ALTER TABLE public.foto_arsip ENABLE ROW LEVEL SECURITY;
