'use strict';
/**
 * Express uygulaması (dinlemeyi index.js yapar; böylece test edilebilir kalır).
 *
 * Katman sırası önemli:
 *   1. güvenlik başlıkları + CORS   (izinli köken listesi .env'den)
 *   2. gövde/çerez çözücüler
 *   3. oturum çözme                 (istek.kullanici doldurulur)
 *   4. CSRF                         (oturum bilindikten SONRA)
 *   5. yollar
 *   6. 404 ve hata yakalayıcı
 */
const express = require('express');
const cookieParser = require('cookie-parser');
const multer = require('multer');

const config = require('./config');
const { corsKur, baslikGuvenligi, csrfDenetle } = require('./middleware/guvenlik');
const { oturumCoz } = require('./middleware/kimlik');
const { sinirla } = require('./middleware/hizSiniri');
const { bulunamadi, hataYakala, uygulamaHatasi } = require('./middleware/hatalar');

const yolSaglik = require('./routes/saglik');
const yolKunye = require('./routes/kunye');
const yolKimlik = require('./routes/kimlik');
const yolKitaplar = require('./routes/kitaplar');
const yolDosyalar = require('./routes/dosyalar');
const yolPaylasim = require('./routes/paylasim');

const uygulama = express();

/* Ters vekil (nginx, Cloudflare) arkasında doğru IP ve https bilgisi için. */
uygulama.set('trust proxy', config.uretim ? 1 : false);
uygulama.disable('x-powered-by');

uygulama.use(baslikGuvenligi);
uygulama.use(corsKur);

/* Kitap içeriği (sayfa metinleri) büyük olabiliyor; JSON sınırı geniş tutuldu.
   Dosyalar buradan değil, çok parçalı yüklemeden geçiyor. */
uygulama.use(express.json({ limit: '12mb' }));
uygulama.use(cookieParser());

uygulama.use(oturumCoz);
uygulama.use(csrfDenetle);

uygulama.use('/api', sinirla({ ad: 'api', pencereMs: 60 * 1000, enFazla: 240 }));

uygulama.use('/api', yolSaglik);
/* Künye araması oturum istemiyor; kitap yönlendiricisinden ÖNCE gelmeli
   (o yönlendirici eşleşmeyen /api yollarını da giriş denetimine sokuyor). */
uygulama.use('/api', yolKunye);
uygulama.use('/api', yolKimlik);
uygulama.use('/api', yolKitaplar);
uygulama.use('/api', yolPaylasim);
uygulama.use('/api', yolDosyalar);

/* Multer'ın kendi hatalarını bizim biçimimize çevir. */
uygulama.use((h, istek, yanit, sonraki) => {
  if (h instanceof multer.MulterError) {
    const kod = h.code === 'LIMIT_FILE_SIZE' ? 'dosya_buyuk' : 'gecersiz_istek';
    const durum = h.code === 'LIMIT_FILE_SIZE' ? 413 : 400;
    return sonraki(uygulamaHatasi(durum, kod, h.message));
  }
  sonraki(h);
});

uygulama.use(bulunamadi);
uygulama.use(hataYakala);

module.exports = uygulama;
