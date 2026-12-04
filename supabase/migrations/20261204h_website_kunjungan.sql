-- 20261204h_website_kunjungan.sql
-- Website → Pengunjung (pola Atapura Ops D-157/D-170). DR-081.
--
-- website_visits: satu baris per halaman tetraphoto.com yang dibuka orang sungguhan. Dikirim fungsi website
--   /api/kunjungan (tanpa cookie; pengunjung = kode acak harian dari IP+browser, IP tidak disimpan).
-- website_events: klik WhatsApp, terpisah supaya angka kunjungan tidak menggelembung.
--   'buka-form' = tombol WA diklik (mini-form terbuka), 'klik-wa' = WhatsApp benar-benar dibuka.
-- website_pengunjung(p_hari): semua angka halaman Pengunjung dalam satu panggilan (RLS berlaku: owner saja).
-- website_dibaca(p_hari): jumlah dibuka per path, untuk kolom "Dibaca" di Artikel Website.
--
-- Aditif & idempotent. Ditulis lewat admin client (service role) dari /api/website/kunjungan.

CREATE TABLE IF NOT EXISTS website_visits (
	id bigserial PRIMARY KEY,
	at timestamptz NOT NULL DEFAULT now(),
	path text NOT NULL,
	source text NOT NULL,
	ref_host text,
	city text,
	country text,
	device text NOT NULL,
	visitor text NOT NULL
);
CREATE INDEX IF NOT EXISTS website_visits_at_idx ON website_visits (at DESC);

CREATE TABLE IF NOT EXISTS website_events (
	id bigserial PRIMARY KEY,
	at timestamptz NOT NULL DEFAULT now(),
	event text NOT NULL CHECK (event IN ('buka-form', 'klik-wa')),
	label text,
	path text NOT NULL,
	source text NOT NULL,
	device text NOT NULL,
	visitor text NOT NULL
);
CREATE INDEX IF NOT EXISTS website_events_event_at_idx ON website_events (event, at DESC);

ALTER TABLE website_visits ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS website_visits_owner_select ON website_visits;
CREATE POLICY website_visits_owner_select ON website_visits FOR SELECT USING (is_owner_level());

ALTER TABLE website_events ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS website_events_owner_select ON website_events;
CREATE POLICY website_events_owner_select ON website_events FOR SELECT USING (is_owner_level());

CREATE OR REPLACE FUNCTION website_pengunjung(p_hari integer)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = public
AS $$
	WITH b AS (
		SELECT now() - make_interval(days => p_hari) AS sejak,
		       now() - make_interval(days => 2 * p_hari) AS sebelum
	),
	v AS (SELECT w.* FROM website_visits w, b WHERE w.at >= b.sejak),
	e AS (SELECT x.* FROM website_events x, b WHERE x.at >= b.sejak),
	wa AS (SELECT * FROM e WHERE event = 'klik-wa')
	SELECT jsonb_build_object(
		'kunjungan', (SELECT count(*) FROM v),
		'orang', (SELECT count(DISTINCT visitor) FROM v),
		'lalu', (SELECT count(*) FROM website_visits w, b WHERE w.at >= b.sebelum AND w.at < b.sejak),
		'pertama', (SELECT min(at) FROM website_visits),
		'per_hari', coalesce((
			SELECT jsonb_agg(jsonb_build_object('kunci', k, 'jumlah', n) ORDER BY k)
			FROM (SELECT to_char(at AT TIME ZONE 'Asia/Jakarta', 'YYYY-MM-DD') AS k, count(*) AS n FROM v GROUP BY 1) s
		), '[]'::jsonb),
		'halaman', coalesce((
			SELECT jsonb_agg(jsonb_build_object('kunci', path, 'jumlah', n, 'orang', o) ORDER BY n DESC)
			FROM (SELECT path, count(*) AS n, count(DISTINCT visitor) AS o FROM v GROUP BY 1 ORDER BY 2 DESC LIMIT 12) s
		), '[]'::jsonb),
		'sumber', coalesce((
			SELECT jsonb_agg(jsonb_build_object('kunci', source, 'jumlah', n) ORDER BY n DESC)
			FROM (SELECT source, count(*) AS n FROM v GROUP BY 1) s
		), '[]'::jsonb),
		'perangkat', coalesce((
			SELECT jsonb_agg(jsonb_build_object('kunci', device, 'jumlah', n) ORDER BY n DESC)
			FROM (SELECT device, count(*) AS n FROM v GROUP BY 1) s
		), '[]'::jsonb),
		'kota', coalesce((
			SELECT jsonb_agg(jsonb_build_object('kunci', k, 'jumlah', n) ORDER BY n DESC)
			FROM (SELECT coalesce(city, 'Tidak diketahui') AS k, count(*) AS n FROM v GROUP BY 1 ORDER BY 2 DESC LIMIT 8) s
		), '[]'::jsonb),
		'form', (SELECT count(*) FROM e WHERE event = 'buka-form'),
		'wa', (SELECT count(*) FROM wa),
		'wa_orang', (SELECT count(DISTINCT visitor) FROM wa),
		'wa_asal', coalesce((
			SELECT jsonb_agg(jsonb_build_object('kunci', k, 'jumlah', n) ORDER BY n DESC)
			FROM (SELECT coalesce(label, 'lain') AS k, count(*) AS n FROM wa GROUP BY 1 ORDER BY 2 DESC LIMIT 10) s
		), '[]'::jsonb),
		'wa_halaman', coalesce((
			SELECT jsonb_agg(jsonb_build_object('kunci', path, 'jumlah', n) ORDER BY n DESC)
			FROM (SELECT path, count(*) AS n FROM wa GROUP BY 1 ORDER BY 2 DESC LIMIT 8) s
		), '[]'::jsonb),
		'wa_sumber', coalesce((
			SELECT jsonb_agg(jsonb_build_object('kunci', source, 'jumlah', n) ORDER BY n DESC)
			FROM (SELECT source, count(*) AS n FROM wa GROUP BY 1) s
		), '[]'::jsonb)
	);
$$;

CREATE OR REPLACE FUNCTION website_dibaca(p_hari integer)
RETURNS TABLE (path text, jumlah bigint)
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = public
AS $$
	SELECT path, count(*) FROM website_visits WHERE at >= now() - make_interval(days => p_hari) GROUP BY path;
$$;

REVOKE EXECUTE ON FUNCTION website_pengunjung(integer) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION website_dibaca(integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION website_pengunjung(integer) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION website_dibaca(integer) TO authenticated, service_role;
