-- ============================================================
-- Kitaplık · 005 · Kitaplık ID + kitap paylaşımı + engelleme
--
-- Üç parça:
--   1. users.public_id — 8 haneli benzersiz "Kitaplık ID". Kullanıcının
--      başkalarına verdiği paylaşım kimliği. E-posta/sub gizli kalır;
--      paylaşım yalnız bu numarayla yapılır.
--   2. book_shares — bir kitabın başka bir hesaba gönderilme talebi.
--      İki kip:
--        'kopya' → talep anındaki anlık görüntü (snapshot) gönderilir;
--                  karşı tarafın değişiklikleri göndereni etkilemez.
--        'ortak' → onaylanınca iki kitap birbirine bağlanır; birindeki
--                  değişiklik kitap kaydedildikçe ötekine yansır.
--   3. user_blocks — bir kullanıcının başka bir kullanıcıyı engellemesi.
--      Engellenen, engelleyene bir daha kitap gönderme talebi yollayamaz.
-- ============================================================

-- ---------- 1) Kitaplık ID ----------
ALTER TABLE users ADD COLUMN IF NOT EXISTS public_id text UNIQUE;

-- Çakışmayı tablodan okuyarak benzersiz 8 haneli numara üretir. 90M'lik
-- havuzda bu ölçekte çakışma neredeyse imkânsız; yine de döngü garanti
-- veriyor. İlk hane 0 olmasın diye 10000000–99999999 aralığı.
CREATE OR REPLACE FUNCTION kitaplik_id_uret() RETURNS text AS $$
DECLARE aday text;
BEGIN
  LOOP
    aday := (floor(random() * 90000000) + 10000000)::bigint::text;
    EXIT WHEN NOT EXISTS (SELECT 1 FROM users WHERE public_id = aday);
  END LOOP;
  RETURN aday;
END;
$$ LANGUAGE plpgsql;

-- Var olan kullanıcıları geriye dönük doldur.
DO $$
DECLARE r record;
BEGIN
  FOR r IN SELECT id FROM users WHERE public_id IS NULL LOOP
    UPDATE users SET public_id = kitaplik_id_uret() WHERE id = r.id;
  END LOOP;
END $$;

-- Yeni kullanıcıda otomatik doldurma. DEFAULT olarak veremeyiz (üretici
-- tabloyu okuyor); INSERT öncesi tetikleyici güvenli ağdır. Servis kodu
-- public_id yollamaz, bu tetikleyiciye bırakır.
CREATE OR REPLACE FUNCTION users_public_id_doldur() RETURNS trigger AS $$
BEGIN
  IF NEW.public_id IS NULL THEN
    NEW.public_id := kitaplik_id_uret();
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS users_public_id ON users;
CREATE TRIGGER users_public_id BEFORE INSERT ON users
  FOR EACH ROW EXECUTE FUNCTION users_public_id_doldur();

-- ---------- 2) Kitap paylaşımları ----------
CREATE TABLE IF NOT EXISTS book_shares (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  sender_id     uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  recipient_id  uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  mode          text NOT NULL DEFAULT 'kopya',    -- 'kopya' | 'ortak'
  note          text NOT NULL DEFAULT '',
  status        text NOT NULL DEFAULT 'bekliyor', -- 'bekliyor'|'onaylandi'|'reddedildi'
  book_title    text NOT NULL DEFAULT '',
  book_author   text NOT NULL DEFAULT '',
  -- Talep anındaki anlık görüntü: { kitap:{...}, icerik:{sayfalar,bicimler,renkler,gorseller} }
  snapshot      jsonb NOT NULL DEFAULT '{}'::jsonb,
  -- Ortak kullanımda birbirine bağlanan iki kitabın veritabanı kimlikleri.
  sender_book_id    uuid REFERENCES books(id) ON DELETE SET NULL,
  recipient_book_id uuid REFERENCES books(id) ON DELETE SET NULL,
  created_at    timestamptz NOT NULL DEFAULT now(),
  responded_at  timestamptz
);

CREATE INDEX IF NOT EXISTS book_shares_recipient_idx
  ON book_shares (recipient_id, status, created_at DESC);
CREATE INDEX IF NOT EXISTS book_shares_sender_idx
  ON book_shares (sender_id, created_at DESC);
-- Ortak yansıtma sorgusu bağlı kitaplardan gider.
CREATE INDEX IF NOT EXISTS book_shares_sender_book_idx
  ON book_shares (sender_book_id) WHERE mode = 'ortak';
CREATE INDEX IF NOT EXISTS book_shares_recipient_book_idx
  ON book_shares (recipient_book_id) WHERE mode = 'ortak';

-- ---------- 3) Engellemeler ----------
-- blocker engelledi → blocked artık blocker'a talep gönderemez.
CREATE TABLE IF NOT EXISTS user_blocks (
  blocker_id  uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  blocked_id  uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at  timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (blocker_id, blocked_id)
);

CREATE INDEX IF NOT EXISTS user_blocks_blocked_idx ON user_blocks (blocked_id);
