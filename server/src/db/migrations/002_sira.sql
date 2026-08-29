-- ============================================================
-- Kitaplık · 002 · elle sıralama
--
-- Kullanıcının rafta kitapları sürükleyerek dizdiği sıra. NULL ise
-- kitap "henüz elle yerleştirilmemiş" demektir ve listenin sonunda
-- oluşturma tarihine göre durur.
-- ============================================================

ALTER TABLE books ADD COLUMN IF NOT EXISTS sort_index integer;

CREATE INDEX IF NOT EXISTS books_sira_idx ON books (user_id, sort_index NULLS LAST);
