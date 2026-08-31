'use strict';
/**
 * Kitap künyesi arama ucu.
 *
 *   GET /api/kunye/ara?isbn=…&ad=…&yazar=…&yayinevi=…&yil=…
 *
 * Oturum GEREKTİRMEZ: kullanıcıya ait hiçbir veri okunmuyor, yalnız
 * genel kitap künyeleri aranıyor ve giriş yapmamış kullanıcı da PDF
 * ekleyebiliyor. Kötüye kullanıma karşı hız sınırı var.
 */
const express = require('express');
const kunye = require('../services/kunye');
const { sinirla } = require('../middleware/hizSiniri');
const { uygulamaHatasi } = require('../middleware/hatalar');

const yonlendirici = express.Router();

const metin = (v, enFazla) => (v === undefined || v === null ? '' : String(v).slice(0, enFazla).trim());

yonlendirici.get('/kunye/ara',
  sinirla({ ad: 'kunye', pencereMs: 60 * 1000, enFazla: 40 }),
  async (istek, yanit, sonraki) => {
    try {
      const s = istek.query || {};
      const isbn = metin(s.isbn, 20).replace(/[^0-9Xx]/g, '').toUpperCase();
      const istekAlanlari = {
        isbn: isbn || null,
        ad: metin(s.ad, 300),
        yazar: metin(s.yazar, 200),
        yayinevi: metin(s.yayinevi, 120),
        yil: /^\d{4}$/.test(metin(s.yil, 4)) ? Number(s.yil) : null
      };

      if (!istekAlanlari.isbn && !istekAlanlari.ad) {
        throw uygulamaHatasi(400, 'gecersiz_istek', 'Arama için en az ISBN ya da kitap adı gerekli');
      }

      const sonuc = await kunye.ara(istekAlanlari);
      yanit.json({
        adaylar: sonuc.adaylar,
        onbellekten: sonuc.onbellekten,
        googleAcik: require('../config').kunye.googleAnahtar ? true : false
      });
    } catch (h) {
      sonraki(h);
    }
  });

module.exports = yonlendirici;
