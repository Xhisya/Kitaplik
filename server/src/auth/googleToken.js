'use strict';
/**
 * Google ID jetonu (OpenID Connect) doğrulaması.
 *
 * Tarayıcı, Google Identity Services'ten aldığı ID jetonunu sunucuya yollar.
 * Sunucu bu jetonu Google'ın AÇIK ANAHTARLARIYLA doğrular. İstemcinin
 * gönderdiği e-postaya, ada ya da kullanıcı kimliğine ASLA güvenilmez;
 * kimlik yalnız imzası doğrulanmış jetonun içinden okunur.
 *
 * Denetlenenler:
 *   1. Başlıktaki alg RS256 mi (alg=none / HS256 karıştırma saldırısı kapalı)
 *   2. İmza, Google'ın kid'e karşılık gelen açık anahtarıyla doğrulanıyor mu
 *   3. iss  = accounts.google.com
 *   4. aud  = bizim istemci kimliğimiz  (jetonun başka siteye ait olmaması)
 *   5. exp  gelecekte, iat geçmişte (küçük saat kayması payıyla)
 *   6. email_verified
 *
 * Client secret gerekmez: kod (authorization code) değişimi yapılmıyor.
 */
const crypto = require('crypto');
const config = require('../config');

const SAAT_PAYI_SN = 120;          /* makineler arası saat kayması payı */
const JWKS_TAZELIK_MS = 60 * 60 * 1000;

let jwksOnbellek = { anahtarlar: null, zaman: 0, bekleyen: null };

/** Google'ın açık anahtar setini getirir (bir saat önbellekli). */
async function jwksAl(zorla) {
  const simdi = Date.now();
  if (!zorla && jwksOnbellek.anahtarlar && simdi - jwksOnbellek.zaman < JWKS_TAZELIK_MS) {
    return jwksOnbellek.anahtarlar;
  }
  if (jwksOnbellek.bekleyen) return jwksOnbellek.bekleyen;

  jwksOnbellek.bekleyen = (async () => {
    const yanit = await fetch(config.google.jwksUrl, {
      signal: AbortSignal.timeout(8000)
    });
    if (!yanit.ok) throw new Error('Google anahtarları alınamadı: HTTP ' + yanit.status);
    const veri = await yanit.json();
    if (!veri || !Array.isArray(veri.keys)) throw new Error('Google anahtar biçimi tanınmadı');
    jwksOnbellek = { anahtarlar: veri.keys, zaman: Date.now(), bekleyen: null };
    return veri.keys;
  })();

  try {
    return await jwksOnbellek.bekleyen;
  } catch (h) {
    jwksOnbellek.bekleyen = null;
    throw h;
  }
}

function base64urlCoz(s) {
  return Buffer.from(String(s).replace(/-/g, '+').replace(/_/g, '/'), 'base64');
}

function jsonCoz(bolum) {
  return JSON.parse(base64urlCoz(bolum).toString('utf8'));
}

/**
 * ID jetonunu doğrular.
 * @param {string} idToken
 * @returns {Promise<{sub, email, emailVerified, name, picture}>}
 * @throws {Error} kod alanı 'gecersiz_jeton' olan hata
 */
async function dogrula(idToken) {
  if (typeof idToken !== 'string' || idToken.length < 40 || idToken.length > 8192) {
    throw hata('Jeton biçimi geçersiz');
  }
  const bolumler = idToken.split('.');
  if (bolumler.length !== 3) throw hata('Jeton üç bölümlü değil');

  let baslik, govde;
  try {
    baslik = jsonCoz(bolumler[0]);
    govde = jsonCoz(bolumler[1]);
  } catch (h) {
    throw hata('Jeton çözülemedi');
  }

  /* 1) algoritma sabitlenir */
  if (baslik.alg !== 'RS256') throw hata('Beklenmeyen imza algoritması');
  if (!baslik.kid) throw hata('Jetonda anahtar kimliği yok');

  /* 2) imza */
  let anahtarlar = await jwksAl(false);
  let jwk = anahtarlar.find((k) => k.kid === baslik.kid);
  if (!jwk) {
    /* Google anahtarları döndürür; bilinmeyen kid'de bir kez tazeleriz. */
    anahtarlar = await jwksAl(true);
    jwk = anahtarlar.find((k) => k.kid === baslik.kid);
  }
  if (!jwk) throw hata('Jetonun anahtarı Google listesinde yok');

  const acikAnahtar = crypto.createPublicKey({ key: jwk, format: 'jwk' });
  const imzalanan = Buffer.from(bolumler[0] + '.' + bolumler[1], 'utf8');
  const imza = base64urlCoz(bolumler[2]);

  const gecerli = crypto.verify('RSA-SHA256', imzalanan, acikAnahtar, imza);
  if (!gecerli) throw hata('Jeton imzası doğrulanamadı');

  /* 3-5) iddialar */
  if (!config.google.gecerliIss.includes(govde.iss)) throw hata('Jetonun kaynağı Google değil');
  if (govde.aud !== config.google.istemciKimligi) throw hata('Jeton başka bir uygulamaya ait');

  const simdi = Math.floor(Date.now() / 1000);
  if (typeof govde.exp !== 'number' || govde.exp + SAAT_PAYI_SN < simdi) throw hata('Jetonun süresi dolmuş');
  if (typeof govde.iat === 'number' && govde.iat - SAAT_PAYI_SN > simdi) throw hata('Jeton gelecek tarihli');
  if (!govde.sub) throw hata('Jetonda kullanıcı kimliği yok');

  /* 6) doğrulanmamış e-postayla hesap eşleştirmek kimlik karıştırmaya yol açar */
  if (govde.email && govde.email_verified === false) throw hata('E-posta Google tarafından doğrulanmamış');

  return {
    sub: String(govde.sub),
    email: govde.email ? String(govde.email) : null,
    emailVerified: govde.email_verified === true,
    name: govde.name ? String(govde.name).slice(0, 200) : null,
    picture: gecerliResim(govde.picture)
  };
}

/** Profil fotoğrafı yoksa null; yalnız Google barındırdığı adresler kabul edilir. */
function gecerliResim(url) {
  if (!url || typeof url !== 'string') return null;
  try {
    const u = new URL(url);
    if (u.protocol !== 'https:') return null;
    if (!/(^|\.)googleusercontent\.com$/.test(u.hostname)) return null;
    return u.href.slice(0, 500);
  } catch (h) {
    return null;
  }
}

function hata(mesaj) {
  const h = new Error(mesaj);
  h.kod = 'gecersiz_jeton';
  h.durum = 401;
  return h;
}

module.exports = { dogrula, jwksAl };
