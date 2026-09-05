'use strict';
/**
 * Sunucu girişi.
 * Açılışta yapılanlar: yapılandırma doğrulanır, veritabanına bağlanılır,
 * dosya deposu hazırlanır. Bunlardan biri olmazsa sunucu AÇILMAZ — yarım
 * çalışan bir kimlik doğrulama sistemi, hiç çalışmayandan tehlikelidir.
 */
const config = require('./config');
const uygulama = require('./app');
const { pool, sorgu } = require('./db/pool');
const depo = require('./services/storage');
const oturum = require('./auth/session');

async function baslat() {
  /* 1) Veritabanı */
  try {
    await sorgu('SELECT 1');
    console.log('[db] bağlantı tamam');
  } catch (h) {
    console.error('\n[db] Veritabanına bağlanılamadı.');
    console.error('     DATABASE_URL doğru mu, PostgreSQL çalışıyor mu?');
    console.error('     Ayrıntı:', h.message, '\n');
    process.exit(1);
  }

  /* 2) Şema uygulanmış mı? */
  try {
    await sorgu('SELECT 1 FROM users LIMIT 1');
  } catch (h) {
    console.error('\n[db] Tablolar bulunamadı. Önce göçleri çalıştırın:\n');
    console.error('     cd server && npm run migrate\n');
    process.exit(1);
  }

  /* 2b) Son göçlerin sütunları var mı? Bunlar oturum çözme, Kitaplık ID ve
     paylaşım yollarında kullanılıyor; eksikse sunucu yarım çalışır (oturumlar
     çöker, ID gelmez). Açılışta net bir uyarıyla durdurulur. */
  try {
    await sorgu('SELECT public_id FROM users LIMIT 1');
    await sorgu('SELECT stickers, boxes FROM book_contents LIMIT 1');
    await sorgu('SELECT 1 FROM book_shares LIMIT 1');
  } catch (h) {
    console.error('\n[db] Yeni göçler uygulanmamış (Kitaplık ID / paylaşım / sticker).');
    console.error('     Güncel kodu çalıştırmadan önce göçleri yenileyin:\n');
    console.error('     cd server && npm run migrate\n');
    process.exit(1);
  }

  /* 3) Dosya deposu */
  try {
    await depo.hazirla();
    console.log('[depo] sürücü:', depo.ad);
  } catch (h) {
    console.error('\n[depo] Hazırlanamadı:', h.message, '\n');
    process.exit(1);
  }

  /* 4) Süresi dolmuş oturumları günde bir temizle. */
  const temizlik = setInterval(() => {
    oturum.temizle()
      .then((adet) => { if (adet) console.log('[oturum]', adet, 'süresi dolmuş oturum silindi'); })
      .catch((h) => console.warn('[oturum] temizlik hatası:', h.message));
  }, 24 * 60 * 60 * 1000);
  temizlik.unref();

  const sunucu = uygulama.listen(config.port, () => {
    console.log(`\n  Kitaplık API  →  http://localhost:${config.port}`);
    console.log(`  ortam         →  ${config.uretim ? 'üretim' : 'geliştirme'}`);
    console.log(`  izinli köken  →  ${config.kaynaklar.join(', ')}\n`);
  });

  const kapat = (isaret) => {
    console.log('\n[sunucu] kapanıyor (' + isaret + ')...');
    sunucu.close(() => pool.end().then(() => process.exit(0)).catch(() => process.exit(0)));
    setTimeout(() => process.exit(0), 5000).unref();
  };
  process.on('SIGINT', () => kapat('SIGINT'));
  process.on('SIGTERM', () => kapat('SIGTERM'));
}

baslat().catch((h) => {
  console.error('[sunucu] açılış hatası:', h);
  process.exit(1);
});
