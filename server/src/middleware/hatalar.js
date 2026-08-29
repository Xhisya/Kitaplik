'use strict';
/**
 * Hata yönetimi.
 * Kullanıcıya anlaşılır Türkçe bir mesaj döner; ayrıntı (yığın izi, SQL
 * hatası) yalnız sunucu günlüğüne yazılır. İç ayrıntıların tarayıcıya
 * sızması bilgi ifşasıdır.
 */

/** Bilinen, kullanıcıya gösterilebilir hata üretir. */
function uygulamaHatasi(durum, kod, mesaj) {
  const h = new Error(mesaj);
  h.durum = durum;
  h.kod = kod;
  return h;
}

function bulunamadi(istek, yanit) {
  yanit.status(404).json({ hata: { kod: 'bulunamadi', mesaj: 'Böyle bir adres yok.' } });
}

/* eslint-disable-next-line no-unused-vars */
function hataYakala(h, istek, yanit, sonraki) {
  const durum = h.durum || 500;
  const kod = h.kod || 'sunucu_hatasi';

  if (durum >= 500) {
    console.error('[hata]', istek.method, istek.originalUrl, '\n', h);
  } else {
    /* Teknik ayrıntı (ör. "invalid JWT audience") YALNIZ burada kalır;
       kullanıcıya aşağıdaki eşlemeden dostane bir karşılık gider. */
    console.warn('[uyarı]', istek.method, istek.originalUrl, '→', kod,
      h.message, h.asilHata ? '· ' + h.asilHata : '');
  }

  const mesajlar = {
    gecersiz_jeton: 'Google girişi doğrulanamadı. Lütfen yeniden dene.',
    /* Bağlama akışının kendi mesajı: teknik ayrıntı (imza, aud, exp…)
       yalnız sunucu günlüğüne yazılır, kullanıcıya gösterilmez. */
    baglanamadi: 'Google hesabı bağlanamadı. Lütfen tekrar deneyin.',
    baska_hesap: 'Bu Google hesabı başka bir Kitaplık hesabına bağlı.',
    son_kimlik: 'Bu, hesabına giriş yapabildiğin tek yöntem. Kaldırırsan hesabına ' +
                'bir daha giremezsin; önce başka bir Google hesabı bağla.',
    yetkisiz: 'Bu işlem için giriş yapman gerekiyor.',
    csrf: 'Güvenlik denetimi geçilemedi. Sayfayı yenileyip tekrar dene.',
    bulunamadi: 'Aradığın kayıt bulunamadı.',
    gecersiz_istek: h.message || 'İstek geçersiz.',
    cok_istek: 'Çok fazla deneme yapıldı, biraz bekle.',
    dosya_buyuk: 'Dosya çok büyük.',
    sunucu_hatasi: 'Sunucuda bir sorun oldu. Biraz sonra tekrar dene.'
  };

  yanit.status(durum).json({
    hata: { kod, mesaj: mesajlar[kod] || mesajlar.sunucu_hatasi }
  });
}

module.exports = { uygulamaHatasi, bulunamadi, hataYakala };
