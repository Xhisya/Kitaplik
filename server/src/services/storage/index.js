'use strict';
/**
 * Dosya deposu soyutlaması.
 *
 * PDF'ler ve görseller veritabanına BLOB olarak yazılmaz; ayrı bir depoda
 * durur, veritabanında yalnız künyeleri (storage_key, boyut, mime) tutulur.
 * Böylece yedekleme, taşıma ve ölçekleme kolaylaşır.
 *
 * Sürücü .env'deki STORAGE_DRIVER ile seçilir:
 *   local → server/storage altında dosya sistemi (geliştirme)
 *   s3    → S3 uyumlu nesne deposu (üretim; bkz. s3.js)
 *
 * Bütün sürücüler aynı arayüzü uygular:
 *   hazirla(), anahtarUret(kullaniciId, kitapId, uzanti),
 *   yaz(anahtar, veri), oku(anahtar), akis(anahtar), varMi(anahtar), sil(anahtar)
 */
const config = require('../../config');

const SURUCULER = {
  local: () => require('./yerelDisk'),
  s3: () => require('./s3')
};

const secilen = SURUCULER[config.depo.surucu];
if (!secilen) {
  throw new Error(
    `Bilinmeyen STORAGE_DRIVER: "${config.depo.surucu}". ` +
    `Seçenekler: ${Object.keys(SURUCULER).join(', ')}`
  );
}

module.exports = secilen();
