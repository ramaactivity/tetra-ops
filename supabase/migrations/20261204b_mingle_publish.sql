-- Migration: buka katalog Mingle ke booking publik (Rama 4 Des 2026: "langsung buka publik").
-- Jalankan SETELAH kode 20261204a ter-deploy (wizard lama tidak mengenal kategori mingle). Idempotent.
UPDATE packages SET is_public = true
WHERE category IN ('mingle', 'mingle_file') AND deleted_at IS NULL AND duration_hours <= 8;
UPDATE addons SET is_public = true
WHERE name IN ('Layout Polaroid (Mingle)', 'Tambahan Durasi 1 Jam (Mingle)') AND deleted_at IS NULL;
