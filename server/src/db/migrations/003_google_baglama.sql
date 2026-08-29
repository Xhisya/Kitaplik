-- ============================================================
-- Kitaplık · 003 · Google hesabı bağlama
--
-- Mevcut "identities" tablosu bu iş için zaten uygun; yeniden
-- tasarlanmadı. İstenen alanların bu şemadaki karşılığı:
--
--   google_sub        →  identities.provider_user_id  (provider = 'google')
--   google_email      →  identities.email
--   google_linked_at  →  identities.linked_at         (bu göçle ekleniyor)
--
-- UNIQUE (provider, provider_user_id) kısıtı zaten 001'de var: aynı Google
-- hesabı (aynı sub) iki farklı Kitaplık kullanıcısına bağlanamaz.
--
-- linked_at ayrı bir sütun: created_at satırın oluşturulma anı, linked_at
-- ise "bu Google hesabı bu Kitaplık hesabına ne zaman bağlandı" bilgisidir.
-- İlk kayıtta ikisi aynıdır; bağlantı kaldırılıp yeniden kurulursa
-- linked_at tazelenir.
-- ============================================================

ALTER TABLE identities ADD COLUMN IF NOT EXISTS linked_at timestamptz;

-- Var olan satırlar için geriye dönük doldurma
UPDATE identities SET linked_at = created_at WHERE linked_at IS NULL;

ALTER TABLE identities ALTER COLUMN linked_at SET DEFAULT now();

-- E-postanın doğrulanmış olup olmadığı bilgisi bağlama akışında
-- gösteriliyor; kaynağı yalnız Google'ın imzaladığı jetondur.
ALTER TABLE identities ADD COLUMN IF NOT EXISTS email_verified boolean NOT NULL DEFAULT false;
