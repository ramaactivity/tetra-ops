-- Kode katalog frame (DR-088, kontrak bot WA): "4R-07", "2R-07A", "PL-12".
-- Diisi dari nama file unggahan ("4R-07 Floral Gold.png") atau diedit di
-- /design/templates. Sinkron Booth tidak menyentuh kolom ini. Aditif.
ALTER TABLE public.design_templates ADD COLUMN IF NOT EXISTS kode text;

DO $$ BEGIN
	ALTER TABLE public.design_templates ADD CONSTRAINT design_templates_kode_format
		CHECK (kode IS NULL OR kode ~ '^(2R|4R|PL)-[0-9]{2,3}[A-Z]?$');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE UNIQUE INDEX IF NOT EXISTS design_templates_kode_key
	ON public.design_templates (kode) WHERE kode IS NOT NULL;

COMMENT ON COLUMN public.design_templates.kode IS
	'Kode katalog frame (huruf besar, kode saja). Dicocokkan bot WA lewat GET /api/bot/frame.';

-- Bot hanya boleh bilang "kode tidak ada di katalog" setelah Rama menyalakan ini.
INSERT INTO system_config (key, value, description, category)
VALUES (
	'design.katalog_kode_lengkap',
	'false'::jsonb,
	'Katalog frame berkode sudah lengkap diunggah. Mati = bot tidak menyimpulkan kode salah ketik (GET /api/bot/frame katalog_siap).',
	'system'
)
ON CONFLICT (key) DO NOTHING;
