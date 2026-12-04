-- 20261204g_seo_website.sql
-- Website → SEO & GEO + Artikel website (pola Tiska Ops D-248/D-249, Atapura Ops).
--
-- seo_checks: hasil cek harian cron /api/cron/seo. Satu putaran berbagi checked_at.
--   kind 'teknis'    = kesehatan situs tetraphoto.com (bisa dibuka, boleh diindeks, sitemap, llms.txt, PageSpeed)
--   kind 'indeks'    = status indeks Google per halaman sitemap (Search Console URL Inspection)
--   kind 'peringkat' = posisi Google.co.id + AI Overview per kata kunci (SerpApi, tiap Senin)
-- website_index_requests: catatan "Minta pengindeksan" yang sudah diklik di Search Console,
--   supaya jatah ±10/hari tidak dipakai dua kali untuk halaman yang sama.
--
-- Aditif & idempotent. RLS: owner/super_admin baca; tanda indeks ditulis owner; cron menulis lewat admin client.

CREATE TABLE IF NOT EXISTS seo_checks (
	id bigserial PRIMARY KEY,
	checked_at timestamptz NOT NULL,
	kind text NOT NULL CHECK (kind IN ('teknis', 'indeks', 'peringkat')),
	query text NOT NULL,
	position integer,
	found_url text,
	ai_overview boolean,
	ai_cited boolean,
	ok boolean,
	detail jsonb,
	note text
);
CREATE INDEX IF NOT EXISTS seo_checks_kind_query_checked_at_idx
	ON seo_checks (kind, query, checked_at DESC);
CREATE INDEX IF NOT EXISTS seo_checks_kind_checked_at_idx
	ON seo_checks (kind, checked_at DESC);

ALTER TABLE seo_checks ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS seo_checks_owner_select ON seo_checks;
CREATE POLICY seo_checks_owner_select ON seo_checks FOR SELECT
	USING (is_owner_level());

CREATE TABLE IF NOT EXISTS website_index_requests (
	id bigserial PRIMARY KEY,
	path text NOT NULL,
	requested_at timestamptz NOT NULL DEFAULT now(),
	user_id uuid REFERENCES users(id)
);
CREATE INDEX IF NOT EXISTS website_index_requests_requested_at_idx
	ON website_index_requests (requested_at DESC);

ALTER TABLE website_index_requests ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS website_index_requests_owner_select ON website_index_requests;
CREATE POLICY website_index_requests_owner_select ON website_index_requests FOR SELECT
	USING (is_owner_level());
DROP POLICY IF EXISTS website_index_requests_owner_insert ON website_index_requests;
CREATE POLICY website_index_requests_owner_insert ON website_index_requests FOR INSERT
	WITH CHECK (is_owner_level());
-- Batalkan hanya untuk salah pencet (24 jam terakhir).
DROP POLICY IF EXISTS website_index_requests_owner_delete ON website_index_requests;
CREATE POLICY website_index_requests_owner_delete ON website_index_requests FOR DELETE
	USING (is_owner_level() AND requested_at >= now() - interval '24 hours');
