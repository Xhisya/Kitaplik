'use strict';
/**
 * Ortam yapılandırması.
 * Tek giriş noktası: .env okunur, doğrulanır, dondurulmuş bir nesne olarak verilir.
 * Eksik/hatalı ayar varsa sunucu AÇILMADAN hata verir — yarı çalışan bir kimlik
 * doğrulama sisteminden daha iyisi hiç açılmamasıdır.
 */
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });

function gerekli(ad) {
  const v = (process.env[ad] || '').trim();
  if (!v) {
    throw new Error(
      `Eksik ortam değişkeni: ${ad}\n` +
      `server/.env.example dosyasını "server/.env" adıyla kopyalayıp doldurun.`
    );
  }
  return v;
}

function sayi(ad, varsayilan) {
  const v = parseInt(process.env[ad], 10);
  return Number.isFinite(v) ? v : varsayilan;
}

const uretim = (process.env.NODE_ENV || 'development') === 'production';

const kaynaklar = (process.env.ALLOWED_ORIGINS || 'http://localhost:8765')
  .split(',')
  .map((s) => s.trim().replace(/\/+$/, ''))
  .filter(Boolean);

const config = Object.freeze({
  uretim,
  port: sayi('PORT', 8790),
  kaynaklar,

  google: Object.freeze({
    /** GIS "ID token" akışı için yeterli. Client secret gerekmez. */
    istemciKimligi: gerekli('GOOGLE_CLIENT_ID'),
    jwksUrl: 'https://www.googleapis.com/oauth2/v3/certs',
    gecerliIss: Object.freeze(['accounts.google.com', 'https://accounts.google.com'])
  }),

  db: Object.freeze({
    url: gerekli('DATABASE_URL')
  }),

  oturum: Object.freeze({
    sir: gerekli('SESSION_SECRET'),
    gun: sayi('SESSION_DAYS', 30),
    cerezAdi: 'kitaplik_sid',
    csrfCerezAdi: 'kitaplik_csrf'
  }),

  /* Kitap künyesi arama. Google Books anahtarı İSTEĞE BAĞLI: yoksa o
     kaynak atlanır, Open Library anahtarsız çalışmayı sürdürür. */
  kunye: Object.freeze({
    googleAnahtar: (process.env.GOOGLE_BOOKS_API_KEY || '').trim()
  }),

  depo: Object.freeze({
    surucu: (process.env.STORAGE_DRIVER || 'local').toLowerCase(),
    yerelDizin: path.resolve(__dirname, '..', process.env.STORAGE_LOCAL_DIR || './storage'),
    enFazlaBayt: sayi('STORAGE_MAX_MB', 64) * 1024 * 1024,
    s3: Object.freeze({
      endpoint: process.env.S3_ENDPOINT || '',
      region: process.env.S3_REGION || '',
      bucket: process.env.S3_BUCKET || '',
      anahtar: process.env.S3_ACCESS_KEY_ID || '',
      gizli: process.env.S3_SECRET_ACCESS_KEY || ''
    })
  })
});

if (config.oturum.sir.length < 24) {
  throw new Error('SESSION_SECRET en az 24 karakter olmalı. Üretmek için:\n' +
    '  node -e "console.log(require(\'crypto\').randomBytes(48).toString(\'base64url\'))"');
}

module.exports = config;
