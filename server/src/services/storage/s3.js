'use strict';
/**
 * S3 uyumlu depolar için taslak sürücü (AWS S3, Cloudflare R2, Supabase
 * Storage, MinIO...). Arayüz yerelDisk ile birebir aynıdır; STORAGE_DRIVER=s3
 * yapıldığında index.js bunu seçer.
 *
 * Bilerek TAMAMLANMADI: çalışması için `@aws-sdk/client-s3` paketi ve gerçek
 * kimlik bilgileri gerekir. Sahte bir kimlik bilgisi üretmemek ve kurulmamış
 * bir paketi "çalışıyor" gibi göstermemek için, eksik yapılandırmada açık bir
 * hata veriyor. Doldurmak için:
 *
 *   1. cd server && npm install @aws-sdk/client-s3
 *   2. .env içine S3_ENDPOINT / S3_REGION / S3_BUCKET / S3_ACCESS_KEY_ID /
 *      S3_SECRET_ACCESS_KEY yazın (değerleri sağlayıcınızın panelinden alın)
 *   3. Aşağıdaki TODO'ları doldurun.
 */
const crypto = require('crypto');
const config = require('../../config');

function eksik() {
  throw new Error(
    'S3 sürücüsü henüz bağlanmadı. server/src/services/storage/s3.js dosyasındaki\n' +
    'adımları tamamlayın ya da .env içinde STORAGE_DRIVER=local bırakın.'
  );
}

async function hazirla() {
  const s = config.depo.s3;
  if (!s.bucket || !s.anahtar || !s.gizli) eksik();
  /* TODO: S3Client oluştur ve HeadBucket ile erişimi doğrula. */
  eksik();
}

function anahtarUret(kullaniciId, kitapId, uzanti) {
  const temiz = String(uzanti || 'bin').toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 8) || 'bin';
  return [kullaniciId, kitapId || 'genel', crypto.randomBytes(16).toString('hex') + '.' + temiz].join('/');
}

async function yaz() { eksik(); }   /* TODO: PutObjectCommand */
async function oku() { eksik(); }   /* TODO: GetObjectCommand → Buffer */
function akis() { eksik(); }        /* TODO: GetObjectCommand → Body akışı */
async function varMi() { eksik(); } /* TODO: HeadObjectCommand */
async function sil() { eksik(); }   /* TODO: DeleteObjectCommand */

module.exports = { ad: 's3', hazirla, anahtarUret, yaz, oku, akis, varMi, sil };
