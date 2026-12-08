-- Kategori (jenis acara) desain frame yang dikelola owner dari Template Frame, dipakai
-- chip filter galeri katalog. Satu frame boleh masuk beberapa kategori (tabel penghubung).
-- Terpisah dari design_templates.category: kolom itu milik sync Booth dan ditimpa tiap sync.
-- Aditif. Hapus kategori = baris penghubung ikut hilang (CASCADE), frame tetap ada.
CREATE TABLE IF NOT EXISTS design_categories (
	id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	name text NOT NULL UNIQUE CHECK (length(btrim(name)) BETWEEN 1 AND 40),
	sort int NOT NULL DEFAULT 0,
	created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS design_template_categories (
	template_id uuid NOT NULL REFERENCES design_templates (id) ON DELETE CASCADE,
	category_id uuid NOT NULL REFERENCES design_categories (id) ON DELETE CASCADE,
	PRIMARY KEY (template_id, category_id)
);
CREATE INDEX IF NOT EXISTS design_template_categories_cat_idx
	ON design_template_categories (category_id);

ALTER TABLE design_categories ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS design_categories_owner_select ON design_categories;
CREATE POLICY design_categories_owner_select ON design_categories FOR SELECT
	USING (is_owner_level());
ALTER TABLE design_template_categories ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS design_template_categories_owner_select ON design_template_categories;
CREATE POLICY design_template_categories_owner_select ON design_template_categories FOR SELECT
	USING (is_owner_level());

-- Isi awal = pengelompokan 174 kode katalog (8 Des 2026); owner menyesuaikan sendiri nanti.
INSERT INTO design_categories (name, sort) VALUES
	('Pernikahan', 1), ('Ulang tahun', 2), ('Wisuda', 3),
	('Kantor & instansi', 4), ('Natal', 5), ('Umum', 6)
ON CONFLICT (name) DO NOTHING;

INSERT INTO design_template_categories (template_id, category_id)
SELECT t.id, c.id
FROM design_templates t
JOIN design_categories c ON c.name = CASE t.category
	WHEN 'Wedding' THEN 'Pernikahan'
	WHEN 'Birthday' THEN 'Ulang tahun'
	WHEN 'Sweet 17' THEN 'Ulang tahun'
	WHEN 'Graduation' THEN 'Wisuda'
	WHEN 'Corporate' THEN 'Kantor & instansi'
	WHEN 'Natal' THEN 'Natal'
	WHEN 'Umum' THEN 'Umum'
END
WHERE t.kode IS NOT NULL
ON CONFLICT DO NOTHING;
