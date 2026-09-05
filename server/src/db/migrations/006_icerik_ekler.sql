-- ============================================================
-- Kitaplık · 006 · sayfa sticker'ları ve metin kutuları
--
-- Şimdiye dek sticker'lar ve metin kutuları yalnız cihazda (IndexedDB
-- metinler kaydında) duruyordu; sunucuya hiç gitmiyordu. Bu, hem başka
-- cihaza eşitlemede hem de kitap paylaşımında eksik aktarıma yol açıyordu.
--
-- İki yeni jsonb sütun eklenir. Var olan içerikler boş dizi olarak başlar;
-- eski kayıtlar olduğu gibi çalışmayı sürdürür.
-- ============================================================

ALTER TABLE book_contents ADD COLUMN IF NOT EXISTS stickers jsonb NOT NULL DEFAULT '[]'::jsonb;
ALTER TABLE book_contents ADD COLUMN IF NOT EXISTS boxes    jsonb NOT NULL DEFAULT '[]'::jsonb;
