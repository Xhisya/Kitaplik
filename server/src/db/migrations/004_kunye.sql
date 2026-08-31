-- ============================================================
-- Kitaplık · 004 · kitap künyesi (baskı) bilgisi
--
-- İki parça:
--   1. book_metadata_cache — dış servislerden (Google Books, Open Library)
--      dönen aday listeleri. Aynı kitap tekrar yüklendiğinde API'lere
--      yeniden gidilmesin diye. Anahtar, sorgunun SHA-256 özeti.
--   2. books tablosuna baskı alanları — bulunan baskı kitapla
--      ilişkilendirilerek saklanır. Kapak GÖRSELLERİ kopyalanmaz,
--      yalnız adresleri tutulur (servislerin kullanım şartlarına uygun).
-- ============================================================

CREATE TABLE IF NOT EXISTS book_metadata_cache (
  cache_key   text PRIMARY KEY,
  sorgu       jsonb NOT NULL,
  adaylar     jsonb NOT NULL DEFAULT '[]'::jsonb,
  fetched_at  timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS book_metadata_cache_zaman_idx
  ON book_metadata_cache (fetched_at);

-- ---------- kitaba bağlı baskı bilgisi ----------
ALTER TABLE books ADD COLUMN IF NOT EXISTS isbn            text;
ALTER TABLE books ADD COLUMN IF NOT EXISTS publisher       text;
ALTER TABLE books ADD COLUMN IF NOT EXISTS published_year  integer;
ALTER TABLE books ADD COLUMN IF NOT EXISTS edition_note    text;      -- "3. Baskı"
ALTER TABLE books ADD COLUMN IF NOT EXISTS volume_note     text;      -- "Cilt II"
ALTER TABLE books ADD COLUMN IF NOT EXISTS edition_source  text;      -- googlebooks | openlibrary
ALTER TABLE books ADD COLUMN IF NOT EXISTS edition_score   integer;   -- eşleşme güveni 0-100
ALTER TABLE books ADD COLUMN IF NOT EXISTS front_cover_url text;
ALTER TABLE books ADD COLUMN IF NOT EXISTS back_cover_url  text;
ALTER TABLE books ADD COLUMN IF NOT EXISTS spine_url       text;

-- ---------- kullanıcının estetik boyut ayarı ----------
-- Sayfa sayısını DEĞİŞTİRMEZ; yalnız 3B modelin görünümünü ölçekler.
ALTER TABLE books ADD COLUMN IF NOT EXISTS thickness_scale real;
ALTER TABLE books ADD COLUMN IF NOT EXISTS height_scale    real;
