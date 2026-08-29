'use strict';
/**
 * Basit, belleğe dayalı hız sınırlayıcı.
 * Amacı kaba kuvvet denemelerini ve kazara oluşan istek fırtınalarını
 * yavaşlatmak. Birden fazla sunucu örneği çalıştırılacaksa Redis'e
 * taşınmalı (bkz. README → bilinen sınırlamalar).
 */
const { uygulamaHatasi } = require('./hatalar');

function sinirla({ pencereMs = 60000, enFazla = 60, ad = 'genel' } = {}) {
  const sayaclar = new Map();

  /* sızıntı olmasın diye seyrek temizlik */
  setInterval(() => {
    const simdi = Date.now();
    for (const [anahtar, kayit] of sayaclar) {
      if (kayit.sifirlanir <= simdi) sayaclar.delete(anahtar);
    }
  }, pencereMs).unref();

  return function (istek, yanit, sonraki) {
    const anahtar = ad + ':' + (istek.ip || 'bilinmeyen');
    const simdi = Date.now();
    let kayit = sayaclar.get(anahtar);

    if (!kayit || kayit.sifirlanir <= simdi) {
      kayit = { adet: 0, sifirlanir: simdi + pencereMs };
      sayaclar.set(anahtar, kayit);
    }
    kayit.adet++;

    if (kayit.adet > enFazla) {
      yanit.setHeader('Retry-After', Math.ceil((kayit.sifirlanir - simdi) / 1000));
      return sonraki(uygulamaHatasi(429, 'cok_istek', 'Hız sınırı aşıldı'));
    }
    sonraki();
  };
}

module.exports = { sinirla };
