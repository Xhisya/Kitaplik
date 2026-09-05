'use strict';
/**
 * Sunucu tarafı oturum yönetimi.
 *
 *  * Çerezde opak, rastgele bir jeton taşınır (HttpOnly, SameSite=Lax,
 *    üretimde Secure). Tarayıcıdaki JavaScript bu jetonu okuyamaz;
 *    localStorage'a hiçbir kimlik bilgisi yazılmaz.
 *  * Veritabanında jetonun kendisi değil SHA-256 ÖZETİ durur. Veritabanı
 *    sızsa bile oturumlar ele geçirilemez.
 *  * Çıkışta satır silinir → oturum gerçekten geçersiz olur.
 *  * Girişte her seferinde yeni jeton üretilir → oturum sabitleme
 *    (session fixation) saldırısına yer kalmaz.
 */
const crypto = require('crypto');
const { sorgu } = require('../db/pool');
const config = require('../config');

const JETON_BAYT = 32;

/**
 * Jetonun veritabanında saklanan karşılığı.
 * Düz SHA-256 yerine SESSION_SECRET ile anahtarlanmış HMAC: veritabanı
 * sızsa bile, sunucudaki sır olmadan özetlerden jeton üretilemez.
 */
function ozet(jeton) {
  return crypto.createHmac('sha256', config.oturum.sir).update(jeton).digest('hex');
}

function jetonUret() {
  return crypto.randomBytes(JETON_BAYT).toString('base64url');
}

/** Yeni oturum açar; ham jetonu ve CSRF jetonunu döndürür. */
async function olustur(kullaniciId, istek) {
  const jeton = jetonUret();
  const csrf = crypto.randomBytes(24).toString('base64url');
  const biter = new Date(Date.now() + config.oturum.gun * 24 * 3600 * 1000);

  await sorgu(
    `INSERT INTO sessions (id, user_id, csrf_token, expires_at, user_agent, ip)
     VALUES ($1, $2, $3, $4, $5, $6)`,
    [
      ozet(jeton),
      kullaniciId,
      csrf,
      biter,
      (istek.get('user-agent') || '').slice(0, 400),
      istemciIp(istek)
    ]
  );
  return { jeton, csrf, biter };
}

/** Jetondan oturumu ve kullanıcıyı çözer. Süresi dolmuşsa siler. */
async function coz(jeton) {
  if (!jeton || typeof jeton !== 'string') return null;
  const { rows } = await sorgu(
    `SELECT s.id, s.user_id, s.csrf_token, s.expires_at,
            u.email, u.name, u.picture_url, u.public_id
       FROM sessions s
       JOIN users u ON u.id = s.user_id
      WHERE s.id = $1`,
    [ozet(jeton)]
  );
  const o = rows[0];
  if (!o) return null;

  if (new Date(o.expires_at).getTime() <= Date.now()) {
    await sorgu('DELETE FROM sessions WHERE id = $1', [o.id]);
    return null;
  }

  /* Son görülme bilgisini seyrek güncelle (her istekte yazmaya değmez). */
  sorgu('UPDATE sessions SET last_seen_at = now() WHERE id = $1 AND last_seen_at < now() - interval \'5 minutes\'', [o.id])
    .catch(() => {});

  return {
    oturumId: o.id,
    csrf: o.csrf_token,
    kullanici: {
      id: o.user_id,
      eposta: o.email,
      ad: o.name,
      resim: o.picture_url,
      kitaplikId: o.public_id
    }
  };
}

async function sil(jeton) {
  if (!jeton) return;
  await sorgu('DELETE FROM sessions WHERE id = $1', [ozet(jeton)]);
}

/** Kullanıcının bütün oturumlarını kapatır (parola değişimi benzeri durumlar). */
async function hepsiniSil(kullaniciId) {
  await sorgu('DELETE FROM sessions WHERE user_id = $1', [kullaniciId]);
}

/** Süresi dolmuş oturumları temizler. */
async function temizle() {
  const { rowCount } = await sorgu('DELETE FROM sessions WHERE expires_at < now()');
  return rowCount;
}

/* ---------- çerezler ---------- */

function cerezKoy(yanit, jeton, csrf, biter) {
  yanit.cookie(config.oturum.cerezAdi, jeton, {
    httpOnly: true,
    sameSite: 'lax',
    secure: config.uretim,
    path: '/',
    expires: biter
  });
  /* CSRF jetonu okunabilir olmalı: tarayıcı bunu başlıkta geri gönderir. */
  yanit.cookie(config.oturum.csrfCerezAdi, csrf, {
    httpOnly: false,
    sameSite: 'lax',
    secure: config.uretim,
    path: '/',
    expires: biter
  });
}

function cerezSil(yanit) {
  const ayar = { httpOnly: true, sameSite: 'lax', secure: config.uretim, path: '/' };
  yanit.clearCookie(config.oturum.cerezAdi, ayar);
  yanit.clearCookie(config.oturum.csrfCerezAdi, { ...ayar, httpOnly: false });
}

function istemciIp(istek) {
  const ham = (istek.ip || '').replace(/^::ffff:/, '');
  return /^[0-9a-f.:]+$/i.test(ham) ? ham : null;
}

module.exports = { olustur, coz, sil, hepsiniSil, temizle, cerezKoy, cerezSil };
