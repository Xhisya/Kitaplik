/* ============================================================
   Kitaplık · sunucu iletişimi
   ------------------------------------------------------------
   Tek fetch sarmalayıcısı. Buradaki üç kural bütün uygulamada geçerli:

     1. credentials:'include' — oturum HttpOnly çerezle taşınır.
        Hiçbir kimlik jetonu localStorage'a yazılmaz.
     2. Durum değiştiren isteklere X-CSRF-Token başlığı eklenir; değeri
        sunucunun okunabilir çerezinden gelir (çift gönderim yöntemi).
     3. 401 gelirse oturum bitmiştir: dinleyiciler uyarılır, YEREL KİTAPLAR
        ASLA SİLİNMEZ; uygulama çevrimdışı gibi çalışmaya devam eder.
   ============================================================ */
window.KT = window.KT || {};

(function (KT) {
  'use strict';

  var ANAHTAR_TABAN = 'kitaplik.api';
  var VARSAYILAN = 'https://kitaplik.onrender.com';
  var ZAMAN_ASIMI = 20000;

  var oturumBittiDinleyici = [];
  var saglikOnbellek = { zaman: 0, deger: null };

  /* ---------- adres ---------- */

  function taban() {
    try {
      var el = localStorage.getItem(ANAHTAR_TABAN);
      if (el) return el.replace(/\/+$/, '');
    } catch (h) {}
    var etiket = document.querySelector('meta[name="kitaplik-api"]');
    if (etiket && etiket.content) return etiket.content.replace(/\/+$/, '');
    /* Aynı kökenden servis ediliyorsa (üretim) göreli kullan. */
    if (location.protocol === 'https:') return '';
    return VARSAYILAN;
  }

  function tabanYaz(adres) {
    try {
      if (adres) localStorage.setItem(ANAHTAR_TABAN, String(adres).replace(/\/+$/, ''));
      else localStorage.removeItem(ANAHTAR_TABAN);
    } catch (h) {}
    saglikOnbellek = { zaman: 0, deger: null };
  }

  /* ---------- çerez ---------- */

  function cerez(ad) {
    var kalip = new RegExp('(?:^|; )' + ad.replace(/([.$?*|{}()[\]\/+^])/g, '\$1') + '=([^;]*)');
    var e = document.cookie.match(kalip);
    return e ? decodeURIComponent(e[1]) : null;
  }

  /* ---------- hata ---------- */

  function hata(kod, mesaj, durum) {
    var h = new Error(mesaj);
    h.kod = kod;
    h.durum = durum || 0;
    return h;
  }

  var MESAJ = {
    agkapali: 'Sunucuya ulaşılamadı. Çevrimdışı çalışmaya devam ediyorsun.',
    zamanasimi: 'Sunucu yanıt vermedi. Bağlantını denetle.',
    yetkisiz: 'Oturumun sona ermiş. Yeniden giriş yapman gerekiyor.',
    csrf: 'Güvenlik denetimi geçilemedi. Sayfayı yenile.',
    cok_istek: 'Çok fazla istek gönderildi, biraz bekle.',
    sunucu_hatasi: 'Sunucuda bir sorun oldu. Biraz sonra tekrar dene.'
  };

  /* ---------- ana istek ---------- */

  function istek(yol, secenek) {
    secenek = secenek || {};
    var yontem = (secenek.yontem || 'GET').toUpperCase();
    var baslik = {};
    var govde = null;

    if (secenek.govde !== undefined && secenek.govde !== null) {
      if (secenek.govde instanceof FormData) {
        govde = secenek.govde;              /* Content-Type'ı tarayıcı koyar */
      } else {
        baslik['Content-Type'] = 'application/json';
        govde = JSON.stringify(secenek.govde);
      }
    }
    if (yontem !== 'GET' && yontem !== 'HEAD') {
      var jeton = cerez('kitaplik_csrf');
      if (jeton) baslik['X-CSRF-Token'] = jeton;
    }
    Object.keys(secenek.baslik || {}).forEach(function (a) { baslik[a] = secenek.baslik[a]; });

    var kesici = new AbortController();
    var saat = setTimeout(function () { kesici.abort(); }, secenek.zamanAsimi || ZAMAN_ASIMI);

    return fetch(taban() + yol, {
      method: yontem,
      credentials: 'include',
      headers: baslik,
      body: govde,
      signal: kesici.signal,
      cache: 'no-store'
    }).then(function (yanit) {
      clearTimeout(saat);
      return yanitiCoz(yanit, secenek);
    }, function (h) {
      clearTimeout(saat);
      if (h && h.name === 'AbortError') throw hata('zamanasimi', MESAJ.zamanasimi);
      throw hata('agkapali', MESAJ.agkapali);
    });
  }

  function yanitiCoz(yanit, secenek) {
    if (secenek.ham) {
      if (!yanit.ok) return hataFirlat(yanit);
      return yanit.blob();
    }
    var tip = yanit.headers.get('content-type') || '';
    var sozJson = tip.indexOf('application/json') >= 0 ? yanit.json().catch(function () { return null; })
                                                       : Promise.resolve(null);
    return sozJson.then(function (veri) {
      if (yanit.ok) return veri;

      var kod = (veri && veri.hata && veri.hata.kod) || 'sunucu_hatasi';
      var mesaj = (veri && veri.hata && veri.hata.mesaj) || MESAJ[kod] || MESAJ.sunucu_hatasi;

      if (yanit.status === 401) {
        kod = 'yetkisiz';
        mesaj = MESAJ.yetkisiz;
        oturumBitti();
      }
      throw hata(kod, mesaj, yanit.status);
    });
  }

  function hataFirlat(yanit) {
    if (yanit.status === 401) oturumBitti();
    throw hata(yanit.status === 401 ? 'yetkisiz' : 'sunucu_hatasi',
      yanit.status === 401 ? MESAJ.yetkisiz : MESAJ.sunucu_hatasi, yanit.status);
  }

  function oturumBitti() {
    oturumBittiDinleyici.forEach(function (f) {
      try { f(); } catch (h) {}
    });
  }

  /* ---------- kolaylıklar ---------- */

  function al(yol, secenek) { return istek(yol, secenek); }
  function gonder(yol, govde, secenek) {
    return istek(yol, Object.assign({ yontem: 'POST', govde: govde }, secenek || {}));
  }
  function yaz(yol, govde, secenek) {
    return istek(yol, Object.assign({ yontem: 'PUT', govde: govde }, secenek || {}));
  }
  function sil(yol, secenek) {
    return istek(yol, Object.assign({ yontem: 'DELETE' }, secenek || {}));
  }

  /** Sunucu ayakta mı? Sonuç 15 sn önbelleklenir (her panelde sormayalım). */
  function saglik(zorla) {
    var simdi = Date.now();
    if (!zorla && saglikOnbellek.deger !== null && simdi - saglikOnbellek.zaman < 15000) {
      return Promise.resolve(saglikOnbellek.deger);
    }
    if (!navigator.onLine) {
      saglikOnbellek = { zaman: simdi, deger: false };
      return Promise.resolve(false);
    }
    return istek('/api/saglik', { zamanAsimi: 6000 })
      .then(function (v) {
        var tamam = !!(v && v.tamam);
        saglikOnbellek = { zaman: Date.now(), deger: tamam };
        return tamam;
      })
      .catch(function () {
        saglikOnbellek = { zaman: Date.now(), deger: false };
        return false;
      });
  }

  KT.api = {
    taban: taban,
    tabanYaz: tabanYaz,
    istek: istek,
    al: al,
    gonder: gonder,
    yaz: yaz,
    sil: sil,
    saglik: saglik,
    oturumBitince: function (f) { oturumBittiDinleyici.push(f); },
    mesaj: MESAJ
  };

})(window.KT);
