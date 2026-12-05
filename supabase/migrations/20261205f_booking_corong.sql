-- DR-091 P2 #15: corong booking online.
--   'klik-booking' = tombol "Booking online" di website diklik (label = tombol asal, dikirim lewat /api/kunjungan website).
--   'wizard'       = langkah wizard booking.tetraphoto.com dibuka (label = nama layar), dari /api/portal/langkah.
-- website_pengunjung mendapat kunci booking, booking_asal, corong, corong_sumber.
-- Aditif: CHECK dilebarkan (nilai lama tetap sah), fungsi diganti dengan kunci lama utuh.

ALTER TABLE website_events DROP CONSTRAINT IF EXISTS website_events_event_check;
ALTER TABLE website_events ADD CONSTRAINT website_events_event_check
	CHECK (event IN ('buka-form', 'klik-wa', 'klik-booking', 'wizard'));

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
	wa AS (SELECT * FROM e WHERE event = 'klik-wa'),
	bk AS (SELECT * FROM e WHERE event = 'klik-booking'),
	wz AS (SELECT * FROM e WHERE event = 'wizard')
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
		), '[]'::jsonb),
		'booking', (SELECT count(*) FROM bk),
		'booking_asal', coalesce((
			SELECT jsonb_agg(jsonb_build_object('kunci', k, 'jumlah', n) ORDER BY n DESC)
			FROM (SELECT coalesce(label, 'lain') AS k, count(*) AS n FROM bk GROUP BY 1 ORDER BY 2 DESC LIMIT 10) s
		), '[]'::jsonb),
		-- Corong wizard: orang (kode harian) yang sampai di tiap langkah; urutan langkah diatur halaman.
		'corong', coalesce((
			SELECT jsonb_agg(jsonb_build_object('kunci', label, 'jumlah', n))
			FROM (SELECT label, count(DISTINCT visitor) AS n FROM wz WHERE label IS NOT NULL GROUP BY 1) s
		), '[]'::jsonb),
		'corong_sumber', coalesce((
			SELECT jsonb_agg(jsonb_build_object('kunci', source, 'jumlah', n) ORDER BY n DESC)
			FROM (SELECT source, count(DISTINCT visitor) AS n FROM wz GROUP BY 1) s
		), '[]'::jsonb)
	);
$$;

REVOKE EXECUTE ON FUNCTION website_pengunjung(integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION website_pengunjung(integer) TO authenticated, service_role;
