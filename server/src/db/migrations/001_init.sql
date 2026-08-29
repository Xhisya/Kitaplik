-- ============================================================
-- Kitaplık · 001 · başlangıç şeması
--
-- Tasarım notları
--  * Kullanıcı kimliği e-posta DEĞİL. Kimlik "identities" tablosunda
--    (provider, provider_user_id) çiftiyle tutulur; Google için bu, ID
--    jetonundaki "sub" alanıdır. E-posta değişebilir, sub değişmez.
--  * provider sütunu sayesinde ileride Apple/GitHub/e-posta gibi başka
--    giriş yöntemleri aynı kullanıcıya bağlanabilir.
--  * Oturumlar sunucuda tutulur (opak jeton). Çıkışta satır silinir,
--    böylece oturum gerçekten geçersiz olur.
--  * Kitaplarda "client_id" tarayıcıdaki IndexedDB kimliğidir; yerel
--    kitaplığın hesaba aktarılması (claim) bu eşleşmeyle yapılır.
--  * "revision" ileride çakışma çözümü için: her yazmada artar.
-- ============================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;   -- gen_random_uuid()

-- ---------- kullanıcılar ----------
CREATE TABLE IF NOT EXISTS users (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email          text,
  name           text,
  picture_url    text,
  created_at     timestamptz NOT NULL DEFAULT now(),
  updated_at     timestamptz NOT NULL DEFAULT now(),
  last_login_at  timestamptz
);

-- E-posta benzersizliği zorunlu değil (aynı kişi farklı sağlayıcıyla
-- gelebilir); yine de arama için indeks.
CREATE INDEX IF NOT EXISTS users_email_idx ON users (lower(email));

-- ---------- giriş kimlikleri ----------
CREATE TABLE IF NOT EXISTS identities (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id           uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  provider          text NOT NULL,              -- 'google', ileride 'apple' vb.
  provider_user_id  text NOT NULL,              -- Google ID jetonundaki "sub"
  email             text,
  created_at        timestamptz NOT NULL DEFAULT now(),
  UNIQUE (provider, provider_user_id)
);

CREATE INDEX IF NOT EXISTS identities_user_idx ON identities (user_id);

-- ---------- oturumlar ----------
-- id: rastgele jetonun HMAC-SHA256 özeti (anahtar: SESSION_SECRET). Ham jeton
-- yalnız çerezde yaşar; veritabanı sızsa bile oturum çalınamaz.
CREATE TABLE IF NOT EXISTS sessions (
  id           text PRIMARY KEY,
  user_id      uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  csrf_token   text NOT NULL,
  created_at   timestamptz NOT NULL DEFAULT now(),
  last_seen_at timestamptz NOT NULL DEFAULT now(),
  expires_at   timestamptz NOT NULL,
  user_agent   text,
  ip           inet
);

CREATE INDEX IF NOT EXISTS sessions_user_idx ON sessions (user_id);
CREATE INDEX IF NOT EXISTS sessions_expires_idx ON sessions (expires_at);

-- ---------- kitaplar ----------
CREATE TABLE IF NOT EXISTS books (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id       uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  client_id     text NOT NULL,                  -- IndexedDB'deki kitap kimliği
  title         text NOT NULL DEFAULT '',
  author        text NOT NULL DEFAULT '',
  kind          text NOT NULL DEFAULT 'yazma',  -- 'yazma' | 'pdf'
  content_kind  text NOT NULL DEFAULT 'metin',  -- 'metin' | 'gorsel'
  page_count    integer NOT NULL DEFAULT 1,
  ratio         real NOT NULL DEFAULT 0.707,
  density       integer NOT NULL DEFAULT 0,
  letters       integer NOT NULL DEFAULT 0,
  color         text,
  cover_kind    text,
  read_page     integer NOT NULL DEFAULT 1,
  revision      integer NOT NULL DEFAULT 1,
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now(),
  deleted_at    timestamptz,
  UNIQUE (user_id, client_id)
);

CREATE INDEX IF NOT EXISTS books_user_idx ON books (user_id, updated_at DESC);

-- ---------- kitap içeriği ----------
-- Sayfa metinleri ve yerleşim verisi. Kitap üst bilgisinden ayrı tutuluyor
-- çünkü liste görünümünde (raf) içeriğe gerek yok.
CREATE TABLE IF NOT EXISTS book_contents (
  book_id     uuid PRIMARY KEY REFERENCES books(id) ON DELETE CASCADE,
  pages       jsonb NOT NULL DEFAULT '[]'::jsonb,   -- ["sayfa metni", ...]
  formats     jsonb NOT NULL DEFAULT '[]'::jsonb,   -- sayfa biçimleri
  colors      jsonb NOT NULL DEFAULT '[]'::jsonb,   -- imleçle boyanan aralıklar
  images      jsonb NOT NULL DEFAULT '[]'::jsonb,   -- sayfadaki görsel yerleşimleri
  updated_at  timestamptz NOT NULL DEFAULT now()
);

-- ---------- dosyalar ----------
-- İkili veriler veritabanında DEĞİL, dosya deposunda durur; burada yalnız
-- künyesi tutulur. storage_key kullanıcı girdisinden türetilmez (yol
-- gezinme saldırısı için yer yok).
CREATE TABLE IF NOT EXISTS files (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id      uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  book_id      uuid REFERENCES books(id) ON DELETE CASCADE,
  kind         text NOT NULL,                 -- 'pdf' | 'kapak' | 'gorsel' | 'eskiz'
  client_ref   text,                          -- görselin IndexedDB kimliği
  mime         text NOT NULL,
  bytes        bigint NOT NULL,
  sha256       text,
  storage_key  text NOT NULL,
  created_at   timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS files_user_idx ON files (user_id);
CREATE INDEX IF NOT EXISTS files_book_idx ON files (book_id);
CREATE UNIQUE INDEX IF NOT EXISTS files_book_kind_ref_idx
  ON files (book_id, kind, coalesce(client_ref, ''));

-- ---------- updated_at tetikleyicisi ----------
CREATE OR REPLACE FUNCTION set_updated_at() RETURNS trigger AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS users_updated_at ON users;
CREATE TRIGGER users_updated_at BEFORE UPDATE ON users
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

DROP TRIGGER IF EXISTS books_updated_at ON books;
CREATE TRIGGER books_updated_at BEFORE UPDATE ON books
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();
