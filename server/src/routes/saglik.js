'use strict';
/**
 * Sağlık ve açık yapılandırma uçları.
 *
 *   GET /api/saglik        backend + veritabanı ayakta mı
 *   GET /api/yapilandirma  tarayıcının bilmesi gereken AÇIK ayarlar
 *
 * /api/yapilandirma yalnız gizli olmayan değerleri verir. Google istemci
 * kimliği zaten herkese açıktır (tarayıcıda görünür); client secret gibi
 * gizli değerler buradan ASLA gönderilmez — bu akışta zaten kullanılmıyor.
 */
const express = require('express');
const config = require('../config');
const { sorgu } = require('../db/pool');

const yonlendirici = express.Router();

yonlendirici.get('/saglik', async (istek, yanit) => {
  try {
    await sorgu('SELECT 1');
    yanit.json({ tamam: true, veritabani: true, zaman: Date.now() });
  } catch (h) {
    console.error('[saglik] veritabanı yanıt vermiyor:', h.message);
    yanit.status(503).json({ tamam: false, veritabani: false, zaman: Date.now() });
  }
});

yonlendirici.get('/yapilandirma', (istek, yanit) => {
  yanit.json({
    googleIstemciKimligi: config.google.istemciKimligi,
    oturumGun: config.oturum.gun,
    enFazlaDosyaMb: Math.round(config.depo.enFazlaBayt / (1024 * 1024))
  });
});

module.exports = yonlendirici;
