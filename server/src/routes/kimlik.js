'use strict';
/**
 * Kimlik doğrulama uçları.
 *
 *   POST /api/auth/google   Google ID jetonunu doğrular, oturum açar
 *   POST /api/auth/cikis    Oturumu sunucuda gerçekten siler
 *   GET  /api/me            Oturumdaki kullanıcı (yoksa 401)
 *
 * Akış: tarayıcıdaki Google Identity Services bir ID jetonu (JWT) verir,
 * istemci bunu buraya yollar, sunucu Google'ın açık anahtarlarıyla doğrular.
 * İstemcinin gönderdiği e-posta/ad/kimlik alanlarına bakılmaz — hepsi
 * jetonun doğrulanmış gövdesinden okunur.
 */
const express = require('express');
const googleToken = require('../auth/googleToken');
const oturum = require('../auth/session');
const kullanicilar = require('../services/kullanicilar');
const { gerekliGiris } = require('../middleware/kimlik');
const { sinirla } = require('../middleware/hizSiniri');
const { uygulamaHatasi } = require('../middleware/hatalar');
const config = require('../config');

const yonlendirici = express.Router();

/* Kaba kuvvet ve jeton deneme fırtınalarına karşı. */
const girisSiniri = sinirla({ ad: 'giris', pencereMs: 5 * 60 * 1000, enFazla: 30 });

yonlendirici.post('/auth/google', girisSiniri, async (istek, yanit, sonraki) => {
  try {
    const jeton = istek.body && istek.body.credential;
    if (!jeton) throw uygulamaHatasi(400, 'gecersiz_istek', 'Google jetonu gelmedi');

    /* 1) Google'ın imzasıyla doğrula (hata → 401 gecersiz_jeton) */
    const kimlik = await googleToken.dogrula(jeton);

    /* 2) Kullanıcıyı (provider, sub) çiftine göre bul ya da aç */
    const { kullanici, yeniMi, ayniEpostaBaskaHesap } =
      await kullanicilar.bulVeyaOlustur(kimlik, kullanicilar.SAGLAYICI_GOOGLE);

    /* 3) Varsa eski oturum çerezini geçersiz kıl, YENİ jeton üret.
          Her girişte yeni jeton = oturum sabitleme saldırısı kapalı. */
    const eski = istek.cookies && istek.cookies[config.oturum.cerezAdi];
    if (eski) await oturum.sil(eski).catch(() => {});

    const { jeton: yeniJeton, csrf, biter } = await oturum.olustur(kullanici.id, istek);
    oturum.cerezKoy(yanit, yeniJeton, csrf, biter);

    yanit.json({ kullanici, yeniMi, ayniEpostaBaskaHesap, biter });
  } catch (h) {
    sonraki(h);
  }
});

yonlendirici.post('/auth/cikis', async (istek, yanit, sonraki) => {
  try {
    const jeton = istek.cookies && istek.cookies[config.oturum.cerezAdi];
    if (jeton) await oturum.sil(jeton);      /* satır silinir → oturum ölür */
    oturum.cerezSil(yanit);
    yanit.json({ tamam: true });
  } catch (h) {
    sonraki(h);
  }
});

/** Bütün cihazlardan çıkış. */
yonlendirici.post('/auth/cikis-hepsi', gerekliGiris, async (istek, yanit, sonraki) => {
  try {
    await oturum.hepsiniSil(istek.kullanici.id);
    oturum.cerezSil(yanit);
    yanit.json({ tamam: true });
  } catch (h) {
    sonraki(h);
  }
});


/* ============================================================
   Google hesabını MEVCUT Kitaplık hesabına bağlama
   ------------------------------------------------------------
   Bu üç uç, yukarıdaki "Google ile giriş" akışından AYRIDIR:
     * giriş  → jetondan kullanıcı bulunur ya da AÇILIR, oturum verilir
     * bağlama → oturum ZATEN vardır, jeton yalnız kimlik eklemek için
   Bağlama uçlarının hiçbiri yeni kullanıcı açmaz ve kitaplara dokunmaz.

   Kullanıcı kimliği her zaman oturumdan (istek.kullanici.id) gelir;
   gövdeden kullanıcı kimliği KABUL EDİLMEZ. CSRF ve oturum denetimi
   uygulamanın genel katmanlarından (app.js) zaten geçiyor.
   ============================================================ */

/** Bağlama sırasında jeton hatası, girişten farklı bir mesaj göstermeli. */
function baglanamadiHatasi(h) {
  if (h && h.kod === 'gecersiz_jeton') {
    const y = uygulamaHatasi(400, 'baglanamadi', 'Google hesabı doğrulanamadı');
    y.asilHata = h.message;
    return y;
  }
  return h;
}

yonlendirici.post('/auth/google/link', gerekliGiris, girisSiniri, async (istek, yanit, sonraki) => {
  try {
    const jeton = istek.body && istek.body.credential;
    if (!jeton) throw uygulamaHatasi(400, 'baglanamadi', 'Google jetonu gelmedi');

    /* Girişte kullanılan doğrulamanın AYNISI: imza, iss, aud, exp, iat,
       sub, email, email_verified. İstemcinin yolladığı e-postaya bakılmaz. */
    let kimlik;
    try {
      kimlik = await googleToken.dogrula(jeton);
    } catch (h) {
      console.warn('[bağlama] jeton doğrulanamadı:', h.message);
      throw baglanamadiHatasi(h);
    }

    const sonuc = await kullanicilar.kimlikBagla(
      istek.kullanici.id, kimlik, kullanicilar.SAGLAYICI_GOOGLE
    );

    yanit.json({
      tamam: true,
      zatenBagli: sonuc.durum === 'zaten',
      google: {
        eposta: kimlik.email,
        epostaDogrulandi: kimlik.emailVerified === true
      },
      baglantilar: await kullanicilar.kimlikler(istek.kullanici.id)
    });
  } catch (h) {
    sonraki(h);
  }
});

yonlendirici.get('/auth/google/status', gerekliGiris, async (istek, yanit, sonraki) => {
  try {
    const hepsi = await kullanicilar.kimlikler(istek.kullanici.id);
    const google = hepsi.filter((k) => k.saglayici === kullanicilar.SAGLAYICI_GOOGLE);

    yanit.json({
      linked: google.length > 0,
      email: google.length ? google[0].eposta : undefined,
      /* Kitaplık şu an yalnız Google ile giriş yapıyor: son giriş yöntemi
         kaldırılamaz. Arayüz düğmeyi buna göre kapatıyor. */
      cozulebilir: hepsi.length > 1,
      baglantilar: google
    });
  } catch (h) {
    sonraki(h);
  }
});

yonlendirici.post('/auth/google/unlink', gerekliGiris, async (istek, yanit, sonraki) => {
  try {
    /* sub isteğe bağlı: birden çok Google hesabı bağlıysa hangisinin
       kaldırılacağını seçer. Sorgu her hâlükârda oturumun kullanıcı
       kimliğiyle kısıtlı — başkasının bağlantısı kaldırılamaz. */
    const sub = istek.body && istek.body.sub ? String(istek.body.sub).slice(0, 128) : null;
    await kullanicilar.kimlikCoz(istek.kullanici.id, sub, kullanicilar.SAGLAYICI_GOOGLE);

    yanit.json({
      tamam: true,
      baglantilar: await kullanicilar.kimlikler(istek.kullanici.id)
    });
  } catch (h) {
    sonraki(h);
  }
});

yonlendirici.get('/me', gerekliGiris, (istek, yanit) => {
  yanit.json({ kullanici: istek.kullanici });
});

module.exports = yonlendirici;
