'use strict';
/**
 * Kullanıcı ve kimlik (identity) işlemleri.
 *
 * Kimlik anahtarı (provider, provider_user_id) çiftidir; Google için bu,
 * doğrulanmış ID jetonundaki "sub" alanıdır. E-POSTA TEK BAŞINA KİMLİK
 * DEĞİLDİR: kullanıcı Google hesabının e-postasını değiştirebilir, ya da
 * aynı e-posta ileride başka bir sağlayıcıda görünebilir.
 *
 * Aynı e-postayla gelen ama farklı sub taşıyan bir giriş, otomatik olarak
 * eski hesaba BAĞLANMAZ — bu, hesap ele geçirmeye açık bir davranış olurdu.
 * Bunun yerine yeni kullanıcı açılır ve durum "eslesme" alanıyla bildirilir.
 */
const { sorgu, islem } = require('../db/pool');

const SAGLAYICI_GOOGLE = 'google';

/**
 * Doğrulanmış kimlik bilgisiyle kullanıcıyı bulur ya da oluşturur.
 * @param {{sub, email, name, picture}} kimlik  — googleToken.dogrula çıktısı
 * @param {string} saglayici
 * @returns {Promise<{kullanici, yeniMi, ayniEpostaBaskaHesap}>}
 */
async function bulVeyaOlustur(kimlik, saglayici = SAGLAYICI_GOOGLE) {
  return islem(async (istemci) => {
    /* 1) Bu sağlayıcı kimliği daha önce görülmüş mü? */
    const mevcut = await istemci.query(
      `SELECT u.*
         FROM identities i
         JOIN users u ON u.id = i.user_id
        WHERE i.provider = $1 AND i.provider_user_id = $2`,
      [saglayici, kimlik.sub]
    );

    if (mevcut.rows[0]) {
      /* Tanıdık kullanıcı: profil bilgisi Google'da değişmiş olabilir. */
      const g = await istemci.query(
        `UPDATE users
            SET email        = COALESCE($2, email),
                name         = COALESCE($3, name),
                picture_url  = $4,
                last_login_at = now()
          WHERE id = $1
        RETURNING *`,
        [mevcut.rows[0].id, kimlik.email, kimlik.name, kimlik.picture]
      );
      await istemci.query(
        `UPDATE identities SET email = COALESCE($3, email)
          WHERE provider = $1 AND provider_user_id = $2`,
        [saglayici, kimlik.sub, kimlik.email]
      );
      return { kullanici: bicimle(g.rows[0]), yeniMi: false, ayniEpostaBaskaHesap: false };
    }

    /* 2) İlk giriş. Aynı e-postalı başka bir hesap var mı? Yalnız bilgi
          amaçlı bakılır; otomatik birleştirme YAPILMAZ. */
    let ayniEposta = false;
    if (kimlik.email) {
      const b = await istemci.query(
        'SELECT 1 FROM users WHERE lower(email) = lower($1) LIMIT 1',
        [kimlik.email]
      );
      ayniEposta = b.rowCount > 0;
    }

    const y = await istemci.query(
      `INSERT INTO users (email, name, picture_url, last_login_at)
       VALUES ($1, $2, $3, now())
       RETURNING *`,
      [kimlik.email, kimlik.name, kimlik.picture]
    );
    await istemci.query(
      `INSERT INTO identities (user_id, provider, provider_user_id, email, email_verified, linked_at)
       VALUES ($1, $2, $3, $4, $5, now())`,
      [y.rows[0].id, saglayici, kimlik.sub, kimlik.email, kimlik.emailVerified === true]
    );

    return { kullanici: bicimle(y.rows[0]), yeniMi: true, ayniEpostaBaskaHesap: ayniEposta };
  });
}


/* ============================================================
   Google hesabını MEVCUT Kitaplık hesabına bağlama
   ------------------------------------------------------------
   Bu akış "Google ile giriş"ten ayrıdır ve asla yeni kullanıcı açmaz.
   Kullanıcı kimliği her zaman oturumdan gelir; istemcinin gönderdiği
   hiçbir kullanıcı kimliği ya da e-posta kullanılmaz.

   Google hesabının benzersiz kimliği "sub" değeridir (identities tablosunda
   provider_user_id). E-posta yalnız gösterim içindir; kimlik olarak
   kullanılmaz — kullanıcı Google hesabının e-postasını değiştirebilir.
   ============================================================ */

/** Kullanıcının bağlı kimlikleri (giriş yöntemleri). */
async function kimlikler(kullaniciId) {
  const { rows } = await sorgu(
    `SELECT provider, provider_user_id, email, email_verified, linked_at, created_at
       FROM identities
      WHERE user_id = $1
      ORDER BY linked_at NULLS LAST, created_at`,
    [kullaniciId]
  );
  return rows.map((r) => ({
    saglayici: r.provider,
    sub: r.provider_user_id,
    eposta: r.email,
    epostaDogrulandi: r.email_verified === true,
    baglanma: r.linked_at || r.created_at
  }));
}

/** Bu Google hesabı (sub) hangi kullanıcıya bağlı? Bağlı değilse null. */
async function kimlikSahibi(saglayici, sub) {
  const { rows } = await sorgu(
    'SELECT user_id FROM identities WHERE provider = $1 AND provider_user_id = $2',
    [saglayici, sub]
  );
  return rows[0] ? rows[0].user_id : null;
}

/**
 * Doğrulanmış Google kimliğini mevcut kullanıcıya bağlar.
 *
 * Durumlar:
 *   A) Hiçbir hesaba bağlı değil        → bağlanır, {durum:'baglandi'}
 *   B) Zaten BU hesaba bağlı            → yeni kayıt açılmaz, {durum:'zaten'}
 *   C) BAŞKA bir hesaba bağlı           → hata (bağlantı taşınmaz)
 *   D) E-posta aynı ama sub farklı      → yalnız e-posta eşleşmesiyle
 *                                          bağlanmaz; kural yine sub'dır
 *
 * @param {string} kullaniciId  oturumdan gelen kimlik
 * @param {{sub, email, emailVerified, name, picture}} kimlik  doğrulanmış jeton gövdesi
 */
async function kimlikBagla(kullaniciId, kimlik, saglayici = SAGLAYICI_GOOGLE) {
  return islem(async (istemci) => {
    /* Aynı sub için satırı kilitleyerek okuyoruz: iki istek aynı anda
       gelirse ikincisi birincinin sonucunu görsün. */
    const mevcut = await istemci.query(
      `SELECT user_id FROM identities
        WHERE provider = $1 AND provider_user_id = $2
        FOR UPDATE`,
      [saglayici, kimlik.sub]
    );

    if (mevcut.rows[0]) {
      if (mevcut.rows[0].user_id !== kullaniciId) {
        /* Durum C — bağlantı ASLA otomatik taşınmaz. */
        const h = new Error('Google hesabı başka kullanıcıya bağlı');
        h.durum = 409;
        h.kod = 'baska_hesap';
        throw h;
      }
      /* Durum B — yeni kayıt açma, e-posta bilgisini tazelemekle yetin. */
      await istemci.query(
        `UPDATE identities
            SET email = COALESCE($3, email), email_verified = $4
          WHERE provider = $1 AND provider_user_id = $2`,
        [saglayici, kimlik.sub, kimlik.email, kimlik.emailVerified === true]
      );
      return { durum: 'zaten', eposta: kimlik.email };
    }

    /* Durum A — bağla. Kullanıcının kendi kaydına DOKUNULMUYOR:
       kitaplar, ayarlar, kullanıcı kimliği olduğu gibi kalıyor. */
    await istemci.query(
      `INSERT INTO identities (user_id, provider, provider_user_id, email, email_verified, linked_at)
       VALUES ($1, $2, $3, $4, $5, now())`,
      [kullaniciId, saglayici, kimlik.sub, kimlik.email, kimlik.emailVerified === true]
    );

    /* Profilde e-posta/ad boşsa Google'dan gelenle doldurulur; dolu olan
       alanlar ezilmez — kullanıcının kendi bilgisi korunur. */
    await istemci.query(
      `UPDATE users
          SET email = COALESCE(email, $2),
              name  = COALESCE(name, $3),
              picture_url = COALESCE(picture_url, $4)
        WHERE id = $1`,
      [kullaniciId, kimlik.email, kimlik.name, kimlik.picture]
    );

    return { durum: 'baglandi', eposta: kimlik.email };
  });
}

/**
 * Bağlantıyı kaldırır.
 * Kitaplık şu an YALNIZ Google ile giriş yapıyor; son giriş yöntemini
 * kaldırmak kullanıcıyı hesabından kilitler. Bu yüzden geriye en az bir
 * kimlik kalmıyorsa işlem reddedilir.
 */
async function kimlikCoz(kullaniciId, sub, saglayici = SAGLAYICI_GOOGLE) {
  return islem(async (istemci) => {
    const hepsi = await istemci.query(
      'SELECT provider, provider_user_id FROM identities WHERE user_id = $1 FOR UPDATE',
      [kullaniciId]
    );

    const hedef = hepsi.rows.find(
      (r) => r.provider === saglayici && (!sub || r.provider_user_id === sub)
    );
    if (!hedef) {
      const h = new Error('Bağlı Google hesabı yok');
      h.durum = 404;
      h.kod = 'bulunamadi';
      throw h;
    }

    if (hepsi.rows.length <= 1) {
      const h = new Error('Son giriş yöntemi kaldırılamaz');
      h.durum = 409;
      h.kod = 'son_kimlik';
      throw h;
    }

    /* user_id koşulu şart: başka kullanıcının bağlantısı silinemesin. */
    await istemci.query(
      'DELETE FROM identities WHERE user_id = $1 AND provider = $2 AND provider_user_id = $3',
      [kullaniciId, saglayici, hedef.provider_user_id]
    );
    return { durum: 'kaldirildi', sub: hedef.provider_user_id };
  });
}

/** Kitaplık ID (8 haneli public_id) ile kullanıcıyı bulur. Yalnız paylaşım
    için gereken en az bilgi döner; e-posta/sub sızmaz. */
async function publicIdIleBul(publicId) {
  const kimlik = String(publicId || '').trim();
  if (!/^[0-9]{8}$/.test(kimlik)) return null;
  const { rows } = await sorgu(
    'SELECT id, name, public_id FROM users WHERE public_id = $1', [kimlik]
  );
  return rows[0] ? { id: rows[0].id, ad: rows[0].name, kitaplikId: rows[0].public_id } : null;
}

async function getir(kullaniciId) {
  const { rows } = await sorgu('SELECT * FROM users WHERE id = $1', [kullaniciId]);
  return rows[0] ? bicimle(rows[0]) : null;
}

/** Veritabanı satırını istemciye gidecek biçime çevirir (iç alanlar sızmaz). */
function bicimle(satir) {
  return {
    id: satir.id,
    eposta: satir.email,
    ad: satir.name,
    resim: satir.picture_url,
    kitaplikId: satir.public_id,
    olusturma: satir.created_at,
    sonGiris: satir.last_login_at
  };
}

module.exports = {
  bulVeyaOlustur, getir, bicimle, SAGLAYICI_GOOGLE,
  kimlikler, kimlikSahibi, kimlikBagla, kimlikCoz, publicIdIleBul
};
