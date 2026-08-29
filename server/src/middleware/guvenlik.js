'use strict';
/**
 * Kaynak (Origin) denetimi, CORS ve CSRF.
 *
 * Kitaplık ayrı bir kökenden (localhost:8765) çalışıp API'ye
 * localhost:8790'dan istek attığı için CORS gerekiyor. Açık CORS
 * (Access-Control-Allow-Origin: *) çerezli isteklerde kullanılamaz ve
 * zaten güvensizdir; yalnız .env'de sayılan kökenlere izin verilir.
 *
 * CSRF için iki katman:
 *   1. Durum değiştiren her istekte Origin başlığı izinli listede olmalı.
 *   2. Çift gönderim: sunucu oturumla birlikte bir CSRF jetonu üretir,
 *      okunabilir çerezde tutar; istemci bunu X-CSRF-Token başlığında
 *      geri yollar. Başka bir site çereze erişemediği için başlığı
 *      dolduramaz.
 */
const config = require('../config');
const { uygulamaHatasi } = require('./hatalar');

const GUVENLI = new Set(['GET', 'HEAD', 'OPTIONS']);

function corsKur(istek, yanit, sonraki) {
  const kaynak = istek.headers.origin;
  if (kaynak && config.kaynaklar.includes(kaynak.replace(/\/+$/, ''))) {
    yanit.setHeader('Access-Control-Allow-Origin', kaynak);
    yanit.setHeader('Access-Control-Allow-Credentials', 'true');
    yanit.setHeader('Vary', 'Origin');
    yanit.setHeader('Access-Control-Allow-Headers', 'Content-Type, X-CSRF-Token');
    yanit.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
    yanit.setHeader('Access-Control-Max-Age', '600');
  }
  if (istek.method === 'OPTIONS') return yanit.sendStatus(204);
  sonraki();
}

function baslikGuvenligi(istek, yanit, sonraki) {
  yanit.setHeader('X-Content-Type-Options', 'nosniff');
  yanit.setHeader('Referrer-Policy', 'no-referrer');
  yanit.setHeader('X-Frame-Options', 'DENY');
  yanit.setHeader('Cross-Origin-Resource-Policy', 'same-site');
  /* API yalnız JSON ve dosya döndürür; komut dosyası çalıştırmaz. */
  yanit.setHeader('Content-Security-Policy', "default-src 'none'; frame-ancestors 'none'");
  sonraki();
}

function csrfDenetle(istek, yanit, sonraki) {
  if (GUVENLI.has(istek.method)) return sonraki();

  const kaynak = istek.headers.origin;
  if (!kaynak || !config.kaynaklar.includes(kaynak.replace(/\/+$/, ''))) {
    return sonraki(uygulamaHatasi(403, 'csrf', 'Kaynak izinli değil'));
  }

  /* Oturum yoksa (ör. giriş isteği) çift gönderim aranmaz. */
  if (!istek.oturum) return sonraki();

  const baslik = istek.get('x-csrf-token');
  if (!baslik || baslik !== istek.oturum.csrf) {
    return sonraki(uygulamaHatasi(403, 'csrf', 'CSRF jetonu eşleşmedi'));
  }
  sonraki();
}

module.exports = { corsKur, baslikGuvenligi, csrfDenetle };
