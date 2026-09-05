/* ============================================================
   Kitaplık · Google ile giriş ve hesap
   ------------------------------------------------------------
   Giriş artık gerçek: tarayıcı Google'dan bir kimlik jetonu (ID token)
   alır, bunu sunucuya yollar, SUNUCU jetonu Google'ın açık anahtarlarıyla
   doğrular ve HttpOnly çerezli bir oturum açar.

   Bu dosyada TUTULMAYAN şeyler:
     * kimlik jetonu / erişim jetonu — hiçbiri localStorage'a yazılmaz,
       oturum yalnız HttpOnly çerezde yaşar
     * kullanıcı kimliğine dayalı yetki kararı — sahiplik sunucuda belirlenir

   Burada tutulan tek şey, çevrimdışıyken arayüzün kimin kitaplığını
   göstereceğini bilmesi için profil özeti (ad, e-posta, resim, kimlik).
   Bu bir yetki belgesi değildir; sunucu her istekte kendi denetimini yapar.
   ============================================================ */
window.KT = window.KT || {};

(function (KT) {
  'use strict';

  var el = KT.el;
  var ANAHTAR = 'kitaplik.hesap';
  var BETIK = 'https://accounts.google.com/gsi/client';

  var durum = {
    kullanici: null,        /* {id, ad, eposta, resim} — profil özeti */
    sonSenk: 0,
    oturumBitti: false      /* çerez düşmüş; kitaplar duruyor, giriş gerekli */
  };

  var yapilandirma = null;  /* sunucudan gelen açık ayarlar */
  var betikSozu = null;
  var yapSozu = null;
  var dinleyiciler = [];
  var gisHazir = false;
  var gisKipi = 'giris';    /* 'giris' | 'baglama' — aşağıda gisKur'da açıklandı */

  /* ---------- profil özeti (yalnız arayüz için) ---------- */

  function oku() {
    try {
      var ham = localStorage.getItem(ANAHTAR);
      if (ham) {
        var v = JSON.parse(ham);
        if (v.kullanici && v.kullanici.id) durum.kullanici = v.kullanici;
        if (v.sonSenk) durum.sonSenk = v.sonSenk;
      }
    } catch (h) {}
    return durum;
  }

  function yaz() {
    try {
      localStorage.setItem(ANAHTAR, JSON.stringify({
        kullanici: durum.kullanici, sonSenk: durum.sonSenk
      }));
    } catch (h) {}
  }

  function unut() {
    baglantiDurumu = null;      /* başka hesap girince eski bağlantı durumu kalmasın */
    durum.kullanici = null;
    durum.sonSenk = 0;
    durum.oturumBitti = false;
    try { localStorage.removeItem(ANAHTAR); } catch (h) {}
  }

  function degisince(f) { dinleyiciler.push(f); }
  function duyur() {
    dinleyiciler.forEach(function (f) { try { f(durum); } catch (h) {} });
  }

  /* ---------- sunucu ayarları ---------- */

  function ayarlariAl() {
    if (yapilandirma) return Promise.resolve(yapilandirma);
    if (yapSozu) return yapSozu;
    yapSozu = KT.api.al('/api/yapilandirma').then(function (v) {
      yapilandirma = v || null;
      yapSozu = null;
      return yapilandirma;
    }, function (h) {
      yapSozu = null;
      throw h;
    });
    return yapSozu;
  }

  function kimlikVarMi() {
    return !!(yapilandirma && yapilandirma.googleIstemciKimligi);
  }

  /* ---------- Google betiği ---------- */

  function betigiYukle() {
    if (window.google && window.google.accounts && window.google.accounts.id) return Promise.resolve();
    if (betikSozu) return betikSozu;
    betikSozu = new Promise(function (coz, red) {
      var s = document.createElement('script');
      s.src = BETIK;
      s.async = true;
      s.defer = true;
      s.onload = function () { coz(); };
      s.onerror = function () {
        betikSozu = null;
        red(yeniHata('agkapali', 'Google giriş betiği yüklenemedi. İnternet bağlantını denetle.'));
      };
      document.head.appendChild(s);
    });
    return betikSozu;
  }

  function yeniHata(kod, mesaj) {
    var h = new Error(mesaj);
    h.kod = kod;
    return h;
  }

  /**
   * GIS'i bir kez kurar. Google'dan jeton geldiğinde hangi akışın
   * çalışacağını "gisKipi" belirler:
   *
   *   'giris'   → Google ile giriş: jetondan kullanıcı bulunur/açılır
   *   'baglama' → Google hesabını bağlama: oturum ZATEN var, jeton yalnız
   *               mevcut hesaba kimlik eklemek için kullanılır
   *
   * İki akış aynı Google düzeneğini paylaşır ama birbirine karışmaz:
   * her giriş noktası kendi kipini yazar (girisDugmesi/hesapSec 'giris',
   * baglaDugmesi 'baglama'), jeton geldiğinde de kip 'giris'e döner.
   */
  function gisKur(kip) {
    gisKipi = (kip === 'baglama') ? 'baglama' : 'giris';
    return ayarlariAl().then(betigiYukle).then(function () {
      if (gisHazir) return;
      window.google.accounts.id.initialize({
        client_id: yapilandirma.googleIstemciKimligi,
        callback: function (yanit) {
          var secilen = gisKipi;
          gisKipi = 'giris';               /* kip tek kullanımlık */
          if (secilen === 'baglama') googleBagla(yanit);
          else girisIsle(yanit);
        },
        auto_select: true,                 /* tek hesap varsa sormadan devam */
        use_fedcm_for_prompt: true,        /* tarayıcının kendi hesap seçicisi */
        cancel_on_tap_outside: false,
        itp_support: true
      });
      gisHazir = true;
    });
  }

  /* ---------- giriş ---------- */

  /**
   * Google'ın verdiği kimlik jetonunu sunucuya götürür.
   * Jetonun içindeki e-posta/ad burada OKUNMAZ; kullanıcı bilgisi
   * sunucunun doğruladığı yanıttan gelir.
   */
  function girisIsle(yanit) {
    var jeton = yanit && yanit.credential;
    if (!jeton) return Promise.resolve(null);

    return KT.api.gonder('/api/auth/google', { credential: jeton })
      .then(function (v) {
        var oncekiId = durum.kullanici && durum.kullanici.id;
        durum.kullanici = v.kullanici;
        durum.oturumBitti = false;
        yaz();
        duyur();

        KT.bildir('Hoş geldin, ' + (v.kullanici.ad || v.kullanici.eposta || 'kitapsever') + '.');

        /* Başka bir hesaba geçildiyse rafın tazelenmesi gerekiyor. */
        if (KT.raf && KT.raf.yenile && oncekiId !== v.kullanici.id) KT.raf.yenile();

        return girisSonrasi(v);
      })
      .catch(function (h) {
        KT.bildir(h.mesaj || h.message || 'Giriş tamamlanamadı.', 'hata');
        throw h;
      });
  }

  /** Girişten sonra: cihazdaki kitapları sor, sonra senkronu başlat. */
  function girisSonrasi(v) {
    return KT.depo.sahipsizler().then(function (sahipsiz) {
      if (sahipsiz.length) return aktarimiSor(sahipsiz);
      return null;
    }).then(function () {
      return senkronBaslat();
    }).then(function () { return v; });
  }

  function senkronBaslat() {
    if (!durum.kullanici) return Promise.resolve();
    return KT.senk.kuyrugaBak()
      .then(function () { return KT.senk.cek(); })
      .then(function (s) {
        durum.sonSenk = Date.now();
        yaz();
        if (s && s.inen) {
          KT.bildir(s.inen + ' kitap hesabından indirildi.');
          if (KT.raf && KT.raf.yenile) KT.raf.yenile();
        }
      })
      .catch(function (h) {
        if (h && h.kod === 'agkapali') return;   /* çevrimdışı: sorun değil */
        console.warn('[hesap] senkron yapılamadı:', h && (h.mesaj || h.message));
      });
  }

  /* ---------- cihazdaki kitapları hesaba aktarma ---------- */

  /**
   * "Bu cihazda X kitap bulundu, hesabına aktaralım mı?"
   * Hayır denirse hiçbir şey olmaz: kitaplar cihazda kalır, görünmeye
   * devam eder. Evet denirse aktarım yapılır; başarısız olanların
   * sahipliği geri alınır (senk.aktar içinde). Hiçbir aşamada yerel
   * veri silinmez.
   */
  function aktarimiSor(sahipsiz) {
    var adet = sahipsiz.length;
    return KT.onay(
      'Bu cihazda ' + KT.sayi(adet) + ' kitap bulundu',
      'Bunları hesabına aktarmak ister misin? Aktarılan kitaplar başka ' +
      'bilgisayarda da açılır. Aktarmazsan kitaplar bu cihazda durmaya devam eder; ' +
      'hiçbir şey silinmez.',
      'Hesabıma aktar'
    ).then(function (evet) {
      if (!evet) return null;
      return aktar(sahipsiz.map(function (k) { return k.id; }));
    });
  }

  function aktar(idler) {
    KT.bildir("Kitaplar aktarılıyor…");
    return KT.senk.aktar(idler, function (yapilan, toplam) {
      if (yapilan === 0) console.log("[hesap] aktarım başladı:", toplam, "kitap");
    }).then(function (s) {
      if (s.basarisiz.length) {
        KT.bildir(
          KT.sayi(s.aktarilan) + ' kitap aktarıldı, ' + KT.sayi(s.basarisiz.length) +
          ' tanesi aktarılamadı. Aktarılamayanlar bu cihazda duruyor, sonra tekrar denenebilir.',
          'hata'
        );
      } else if (s.aktarilan) {
        KT.bildir(KT.sayi(s.aktarilan) + ' kitap hesabına aktarıldı.');
      }
      if (KT.raf && KT.raf.yenile) KT.raf.yenile();
      return s;
    }).catch(function (h) {
      KT.bildir(h.mesaj || h.message || 'Aktarım tamamlanamadı. Kitapların yerinde duruyor.', 'hata');
      throw h;
    });
  }

  /* ---------- açılış ---------- */

  /**
   * Sayfa açıldığında oturumu geri kurar.
   *   200 → giriş sürüyor, senkron başlar
   *   401 → oturum yok/bitmiş; YEREL VERİYE DOKUNULMAZ
   *   ağ yok → çevrimdışı kip; en son bilinen profil kullanılır
   */
  function otomatikGiris() {
    oku();

    return KT.api.al('/api/me', { zamanAsimi: 8000 }).then(function (v) {
      durum.kullanici = v.kullanici;
      durum.oturumBitti = false;
      yaz();
      duyur();
      if (KT.raf && KT.raf.yenile) KT.raf.yenile();
      return senkronBaslat();
    }).catch(function (h) {
      if (h && h.kod === 'yetkisiz') {
        /* Çerez düşmüş. Profil özeti duruyor ki kullanıcının kitapları
           rafta görünmeye devam etsin; yalnız "yeniden giriş" istenir. */
        if (durum.kullanici) {
          durum.oturumBitti = true;
          duyur();
          KT.bildir('Oturumun sona ermiş. Kitapların burada; senkron için yeniden giriş yap.', 'bilgi');
        } else {
          /* Hiç giriş yapılmamış: sessizce tek dokunuşluk girişi dene. */
          tekDokunusDene();
        }
        return null;
      }
      /* Ağ yok ya da sunucu kapalı: çevrimdışı kip. */
      console.warn('[hesap] sunucuya ulaşılamadı, çevrimdışı kip.');
      duyur();
      return null;
    });
  }

  /** One Tap: tarayıcıda etkin Google hesabı varsa sessizce sorar. */
  function tekDokunusDene() {
    return gisKur('giris').then(function () {
      window.google.accounts.id.prompt();
    }).catch(function () { /* betik yoksa sessiz geç */ });
  }

  /** Kullanıcı "Google ile devam et"e bastığında hesap seçtirir. */
  function hesapSec() {
    return gisKur('giris').then(function () {
      window.google.accounts.id.prompt();
    });
  }

  /**
   * Google'ın kendi düğmesini basar. Marka kuralları (logo, tipografi,
   * "Google ile" metni) Google tarafından üretilir; biz yalnız ölçü ve
   * genişlik veriyoruz.
   */
  function girisDugmesi(yuva, secenek) {
    secenek = secenek || {};
    return gisKur('giris').then(function () {
      yuva.innerHTML = '';
      window.google.accounts.id.renderButton(yuva, {
        type: 'standard',
        theme: secenek.koyu ? 'filled_black' : 'outline',
        size: 'large',
        text: 'continue_with',      /* "Google ile devam et" */
        shape: 'pill',
        logo_alignment: 'left',
        locale: 'tr',
        width: secenek.genislik || 280
      });
    }).catch(function (h) {
      /* Uyarıyı çağıran taraf gösterir; burada yuva boş bırakılır ki
         aynı ileti iki kez yazılmasın. */
      yuva.innerHTML = '';
      throw h;
    });
  }


  /* ============================================================
     Google hesabını MEVCUT Kitaplık hesabına bağlama
     ------------------------------------------------------------
     "Google ile giriş"ten ayrı bir akış: burada oturum ZATEN var.
     Google'dan gelen jeton yalnız sunucuya taşınır; e-posta ve kimlik
     bilgisi jetondan DEĞİL, sunucunun doğruladığı yanıttan okunur.
     Kullanıcı kimliği hiçbir zaman gönderilmez — sunucu oturumdan alır.
     ============================================================ */

  var baglantiDurumu = null;   /* {linked, email, cozulebilir, baglantilar} */
  var baglantiDinleyici = [];

  function baglantiDegisince(f) { baglantiDinleyici.push(f); }
  function baglantiDuyur() {
    baglantiDinleyici.forEach(function (f) {
      try { f(baglantiDurumu); } catch (h) {}
    });
  }

  /** Sunucudan bağlantı durumunu alır. */
  function googleDurumu(zorla) {
    if (baglantiDurumu && !zorla) return Promise.resolve(baglantiDurumu);
    if (!durum.kullanici) return Promise.resolve(null);
    return KT.api.al('/api/auth/google/status').then(function (v) {
      baglantiDurumu = v;
      baglantiDuyur();
      return v;
    });
  }

  /** Bağlama düğmesine basıldığında Google hesap seçicisini açar. */
  function baglaDugmesi(yuva, secenek) {
    secenek = secenek || {};
    return gisKur('baglama').then(function () {
      yuva.innerHTML = '';
      window.google.accounts.id.renderButton(yuva, {
        type: 'standard',
        theme: 'outline',
        size: 'large',
        text: 'continue_with',
        shape: 'pill',
        logo_alignment: 'left',
        locale: 'tr',
        width: secenek.genislik || 260
      });
    }).catch(function (h) {
      yuva.innerHTML = '';
      throw h;
    });
  }

  /**
   * Google'ın verdiği jetonu bağlama ucuna götürür.
   * Sunucu jetonu doğrular, sub'ı çıkarır ve mevcut hesaba bağlar.
   */
  function googleBagla(yanit) {
    var jeton = yanit && yanit.credential;
    if (!jeton) return Promise.resolve(null);

    return KT.api.gonder('/api/auth/google/link', { credential: jeton })
      .then(function (v) {
        baglantiDurumu = null;
        return googleDurumu(true).then(function () {
          if (v.zatenBagli) {
            KT.bildir('Bu Google hesabı zaten bağlı.');
          } else {
            KT.bildir('Google hesabın başarıyla bağlandı.');
          }
          return v;
        });
      })
      .catch(function (h) {
        /* Sunucu zaten kullanıcı dostu bir mesaj döndürüyor; teknik
           ayrıntı yalnız sunucu günlüğünde. */
        KT.bildir(h.mesaj || h.message || 'Google hesabı bağlanamadı. Lütfen tekrar deneyin.', 'hata');
        throw h;
      });
  }

  /** Bağlantıyı kaldırır. Sunucu, son giriş yöntemiyse reddeder. */
  function googleCoz(sub) {
    return KT.api.gonder('/api/auth/google/unlink', sub ? { sub: sub } : {})
      .then(function () {
        baglantiDurumu = null;
        return googleDurumu(true).then(function (v) {
          KT.bildir('Google hesabının bağlantısı kaldırıldı.');
          return v;
        });
      })
      .catch(function (h) {
        KT.bildir(h.mesaj || h.message || 'Bağlantı kaldırılamadı.', 'hata');
        throw h;
      });
  }

  /* ---------- çıkış ---------- */

  function cikisYap(sessiz) {
    var vardi = !!durum.kullanici;
    return KT.api.gonder('/api/auth/cikis', {}).catch(function () { /* çevrimdışı da olsa yerelde çık */ })
      .then(function () {
        try {
          if (window.google && window.google.accounts && window.google.accounts.id) {
            window.google.accounts.id.disableAutoSelect();
          }
        } catch (h) {}
        unut();
        duyur();
        if (KT.raf && KT.raf.yenile) KT.raf.yenile();
        if (vardi && !sessiz) KT.bildir('Çıkış yapıldı. Kitapların bu cihazda duruyor.');
      });
  }

  /* Sunucu 401 dediğinde (oturum düştü): yerel veri korunur. */
  KT.api.oturumBitince(function () {
    if (!durum.kullanici) return;
    durum.oturumBitti = true;
    duyur();
  });

  /* ============================================================
     Dosyaya yedek — sunucu olmadan da çalışır
     ============================================================ */

  function blobBase64(blob) {
    return new Promise(function (coz) {
      var o = new FileReader();
      o.onload = function () { coz(o.result.split(',')[1]); };
      o.onerror = function () { coz(null); };
      o.readAsDataURL(blob);
    });
  }

  function base64Blob(b64, tip) {
    var ham = atob(b64);
    var d = new Uint8Array(ham.length);
    for (var i = 0; i < ham.length; i++) d[i] = ham.charCodeAt(i);
    return new Blob([d], { type: tip || 'application/octet-stream' });
  }

  /** Bütün kitaplığı tek bir JSON paketine toplar. */
  function paketle(ilerleme) {
    var paket = { surum: 1, tarih: Date.now(), kitaplar: [], ayar: null };
    try { paket.ayar = JSON.parse(localStorage.getItem('kitaplik.ayar') || 'null'); } catch (h) {}

    return KT.depo.tumKitaplar().then(function (liste) {
      var sira = Promise.resolve();
      liste.forEach(function (k, i) {
        sira = sira.then(function () {
          var kayit = { ust: k, icerik: null, dosya: null, gorseller: [] };
          return KT.depo.icerik(k.id).then(function (ic) {
            kayit.icerik = ic;
            return KT.depo.dosya(k.id);
          }).then(function (dd) {
            if (!dd) return null;
            var isler = [];
            kayit.dosya = {};
            if (dd.kapak) isler.push(blobBase64(dd.kapak).then(function (b) {
              kayit.dosya.kapak = { veri: b, tip: dd.kapak.type };
            }));
            if (dd.pdf) isler.push(blobBase64(dd.pdf).then(function (b) {
              kayit.dosya.pdf = { veri: b, tip: dd.pdf.type };
            }));
            return Promise.all(isler);
          }).then(function () {
            return KT.depo.kitapGorselleri(k.id);
          }).then(function (gorseller) {
            return Promise.all((gorseller || []).map(function (g) {
              var kg = { id: g.id, kitapId: g.kitapId, oran: g.oran };
              var isler = [];
              if (g.ham) isler.push(blobBase64(g.ham).then(function (b) { kg.ham = { veri: b, tip: g.ham.type }; }));
              if (g.eskiz) isler.push(blobBase64(g.eskiz).then(function (b) { kg.eskiz = { veri: b, tip: g.eskiz.type }; }));
              return Promise.all(isler).then(function () { kayit.gorseller.push(kg); });
            }));
          }).then(function () {
            paket.kitaplar.push(kayit);
            if (ilerleme) ilerleme(i + 1, liste.length);
          });
        });
      });
      return sira;
    }).then(function () { return paket; });
  }

  /** Paketi yerel depoya geri yazar (aynı kimlikli kitapların üstüne yazar). */
  function paketiAc(paket, ilerleme) {
    if (!paket || !paket.kitaplar) throw new Error('Yedek okunamadı');
    var sira = Promise.resolve();
    paket.kitaplar.forEach(function (kayit, i) {
      sira = sira.then(function () {
        return KT.depo.kaydet(kayit.ust).then(function () {
          if (kayit.icerik && kayit.icerik.sayfalar) {
            return KT.depo.metinYaz(kayit.ust.id, kayit.icerik.sayfalar, {
              bicimler: kayit.icerik.bicimler,
              gorseller: kayit.icerik.gorseller,
              renkler: kayit.icerik.renkler
            });
          }
        }).then(function () {
          if (!kayit.dosya) return null;
          var alanlar = {};
          if (kayit.dosya.kapak) alanlar.kapak = base64Blob(kayit.dosya.kapak.veri, kayit.dosya.kapak.tip);
          if (kayit.dosya.pdf) alanlar.pdf = base64Blob(kayit.dosya.pdf.veri, kayit.dosya.pdf.tip);
          return Object.keys(alanlar).length ? KT.depo.dosyaYaz(kayit.ust.id, alanlar) : null;
        }).then(function () {
          return Promise.all((kayit.gorseller || []).map(function (g) {
            return KT.depo.gorselYaz({
              id: g.id, kitapId: g.kitapId, oran: g.oran,
              ham: g.ham ? base64Blob(g.ham.veri, g.ham.tip) : null,
              eskiz: g.eskiz ? base64Blob(g.eskiz.veri, g.eskiz.tip) : null
            });
          }));
        }).then(function () {
          if (ilerleme) ilerleme(i + 1, paket.kitaplar.length);
        });
      });
    });
    return sira;
  }

  function dosyayaYedekle(ilerleme) {
    return paketle(ilerleme).then(function (paket) {
      var blob = new Blob([JSON.stringify(paket)], { type: 'application/json' });
      KT.pdfYaz.indir(blob, 'kitaplik-yedek.json');
      return blob.size;
    });
  }

  function dosyadanGeriYukle(dosya, ilerleme) {
    return dosya.text().then(function (metin) {
      return paketiAc(JSON.parse(metin), ilerleme);
    });
  }

  /** Hesabın bütün kitaplarını sunucuya yollar (elle tetikleme). */
  function buluta(ilerleme) {
    if (!durum.kullanici) return Promise.reject(new Error('Önce Google ile giriş yap.'));
    return KT.senk.hepsiniGonder(function (yapilan, toplam) {
      if (ilerleme) ilerleme(yapilan + 1, toplam);
    }).then(function (s) {
      durum.sonSenk = Date.now();
      yaz();
      return s;
    });
  }

  /** Sunucudaki kitapları bu cihaza indirir. */
  function buluttan(ilerleme) {
    if (!durum.kullanici) return Promise.reject(new Error('Önce Google ile giriş yap.'));
    return KT.senk.cek(function (yapilan, toplam) {
      if (ilerleme) ilerleme(yapilan + 1, toplam);
    }).then(function (s) {
      durum.sonSenk = Date.now();
      yaz();
      return s;
    });
  }

  /* ============================================================
     Hesap penceresi
     ============================================================ */

  function pencere() {
    var govde = el('div');

    var kutu = el('div', { sinif: 'hesap-kutu' });
    govde.appendChild(kutu);
    kutuCiz(kutu);

    /* --- hesapla eşitleme --- */
    var senkYazi = el('div', { sinif: 'ayar-satiri__alt', metin: senkYazisi() });

    var gonderD = el('button', {
      sinif: 'dugme dugme--kucuk', html: KT.simge('yukle') + ' Hesaba yolla',
      onclick: function () { calistir(gonderD, buluta, 'Kitaplık hesabına yollandı.'); }
    });
    var cekD = el('button', {
      sinif: 'dugme dugme--kucuk dugme--hayalet', metin: 'Hesaptan indir',
      onclick: function () {
        KT.onay('Hesaptaki kitaplar indirilsin mi?',
          'Hesabındaki kitaplar bu cihaza yazılır. Burada daha yeni bir sürümü olan ' +
          'kitaplara dokunulmaz; hiçbir şey silinmez.',
          'İndir').then(function (evet) {
            if (evet) calistir(cekD, buluttan, 'Hesaptaki kitaplar indirildi.', true);
          });
      }
    });

    var senkSatiri = el('div', { sinif: 'ayar-satiri' },
      el('div', null,
        el('div', { sinif: 'ayar-satiri__ad', metin: 'Hesabında sakla' }),
        senkYazi
      ),
      el('div', { sinif: 'hesap-dugmeler' }, gonderD, cekD)
    );
    if (!durum.kullanici) senkSatiri.classList.add('ayar-satiri--pasif');
    govde.appendChild(senkSatiri);

    /* --- Google hesabı bağlama --- */
    /* Bağlama mevcut oturumu gerektiriyor; giriş yapılmamışken
       bölüm hiç çizilmez. */
    if (durum.kullanici) govde.appendChild(googleBolumu());

    /* --- engellenen kullanıcılar (giriş varsa) --- */
    if (durum.kullanici && KT.paylasim && KT.paylasim.engellenenlerBolumu) {
      govde.appendChild(KT.paylasim.engellenenlerBolumu());
    }

    /* --- dosyaya yedek (hesapsız) --- */
    var dosyaD = el('button', {
      sinif: 'dugme dugme--kucuk', html: KT.simge('kaydet') + ' Dosyaya yedekle',
      onclick: function () { calistir(dosyaD, dosyayaYedekle, 'Yedek dosyası indirildi.'); }
    });
    var geriD = el('button', {
      sinif: 'dugme dugme--kucuk dugme--hayalet', metin: 'Dosyadan geri yükle',
      onclick: function () {
        KT.dosyaSec('application/json,.json').then(function (dosya) {
          if (!dosya) return;
          calistir(geriD, function (il) { return dosyadanGeriYukle(dosya, il); }, 'Yedek geri yüklendi.', true);
        });
      }
    });
    govde.appendChild(el('div', { sinif: 'ayar-satiri' },
      el('div', null,
        el('div', { sinif: 'ayar-satiri__ad', metin: 'Bilgisayara yedekle' }),
        el('div', { sinif: 'ayar-satiri__alt', metin: 'Hesap gerekmez; kitaplığın tek bir dosyaya iner.' })
      ),
      el('div', { sinif: 'hesap-dugmeler' }, dosyaD, geriD)
    ));

    KT.kipAc({
      ustlik: 'Hesap',
      baslik: durum.kullanici ? 'Kitaplığın seninle' : 'Kitaplığını hesabına bağla',
      altlik: 'Kitaplar bu tarayıcıda durur ve internet olmadan da açılır. ' +
              'Google hesabına bağlarsan aynı kitaplık başka bilgisayarda da açılır.',
      govde: govde
    });

    function calistir(dugme, is, basariMesaji, yenile) {
      var eski = dugme.innerHTML;
      dugme.setAttribute('disabled', 'disabled');
      dugme.textContent = 'Çalışıyor…';
      is(function (yapilan, toplam) {
        dugme.textContent = yapilan + ' / ' + toplam;
      }).then(function () {
        KT.bildir(basariMesaji);
        senkYazi.textContent = senkYazisi();
        if (yenile) return KT.raf.yenile();
      }).catch(function (h) {
        console.error(h);
        KT.bildir(h.mesaj || h.message || 'İşlem tamamlanamadı.', 'hata');
      }).then(function () {
        dugme.removeAttribute('disabled');
        dugme.innerHTML = eski;
      });
    }
  }


  /* ============================================================
     "Google Hesabı" bölümü — hesap penceresinde
     ============================================================ */

  /**
   * Bölümü çizer ve sunucudan gelen duruma göre tazeler.
   * Sayfa yeniden yüklenmez: bağlama/kaldırma sonrası yalnız bu bölüm
   * kendini yeniden çizer.
   */
  function googleBolumu() {
    var kok = el('div', { sinif: 'ayar-satiri ayar-satiri--google' });
    ciz({ yukleniyor: true });

    googleDurumu(true).then(ciz).catch(function (h) {
      ciz({ hata: h });
    });
    baglantiDegisince(function (d) { if (d) ciz(d); });

    function ciz(d) {
      kok.innerHTML = '';
      var sol = el('div', null,
        el('div', { sinif: 'ayar-satiri__ad', metin: 'Google Hesabı' })
      );
      var sag = el('div', { sinif: 'hesap-dugmeler' });

      if (d && d.yukleniyor) {
        sol.appendChild(el('div', { sinif: 'ayar-satiri__alt', metin: 'Durum alınıyor…' }));
        kok.appendChild(sol);
        return;
      }

      if (d && d.hata) {
        sol.appendChild(el('div', { sinif: 'ayar-satiri__alt',
          metin: 'Bağlantı durumu alınamadı. Sunucu kapalı olabilir.' }));
        kok.appendChild(sol);
        return;
      }

      if (d && d.linked) {
        sol.appendChild(el('div', { sinif: 'hesap-baglanti' },
          el('span', { sinif: 'hesap-baglanti__im', metin: '✓' }),
          el('span', { metin: 'Google hesabı bağlı' })
        ));
        if (d.email) {
          sol.appendChild(el('div', { sinif: 'hesap-baglanti__eposta', metin: d.email }));
        }

        var kaldir = el('button', {
          sinif: 'dugme dugme--kucuk dugme--hayalet',
          metin: 'Google hesabının bağlantısını kaldır',
          onclick: function () {
            KT.onay('Google bağlantısı kaldırılsın mı?',
              'Kitapların ve hesabın olduğu gibi kalır; yalnız bu Google hesabıyla ' +
              'giriş yapılamaz.', 'Kaldır', true).then(function (evet) {
                if (!evet) return;
                kaldir.setAttribute('disabled', 'disabled');
                googleCoz(d.baglantilar && d.baglantilar[0] ? d.baglantilar[0].sub : null)
                  .catch(function () {})
                  .then(function () { kaldir.removeAttribute('disabled'); });
              });
          }
        });

        /* Kitaplık'a yalnız Google ile giriliyor: son giriş yöntemi
           kaldırılırsa kullanıcı hesabına bir daha giremez. */
        if (!d.cozulebilir) {
          kaldir.setAttribute('disabled', 'disabled');
          sol.appendChild(el('div', { sinif: 'ayar-satiri__alt',
            metin: 'Bu, hesabına giriş yapabildiğin tek yöntem; kaldırılamaz.' }));
        }
        sag.appendChild(kaldir);
        kok.appendChild(sol);
        kok.appendChild(sag);
        return;
      }

      /* Bağlı değil */
      sol.appendChild(el('div', { sinif: 'ayar-satiri__alt',
        metin: 'Google hesabı bağlı değil. Google hesabını Kitaplık hesabına bağlayabilirsin.' }));
      var yuva = el('div', { sinif: 'hesap-giris hesap-giris--dar' });
      sag.appendChild(yuva);
      kok.appendChild(sol);
      kok.appendChild(sag);

      baglaDugmesi(yuva).catch(function (h) {
        yuva.appendChild(el('div', { sinif: 'ayar-satiri__alt', metin: sunucuUyarisi(h) }));
      });
    }

    return kok;
  }

  function senkYazisi() {
    if (!durum.kullanici) return 'Giriş yapılmadı.';
    if (durum.oturumBitti) return 'Oturum sona ermiş; yeniden giriş yapılmalı.';
    var bekleyen = KT.senk.bekleyenler().length;
    if (bekleyen) return bekleyen + ' kitap gönderilmeyi bekliyor.';
    if (!durum.sonSenk) return 'Henüz eşitlenmedi.';
    return 'Son eşitleme: ' + new Date(durum.sonSenk).toLocaleString('tr-TR');
  }

  /** Pencerenin üst kutusu: giriş düğmesi ya da profil kartı. */
  function kutuCiz(kutu) {
    kutu.innerHTML = '';

    if (durum.kullanici) {
      var bas = el('div', { sinif: 'hesap-avatar' });
      if (durum.kullanici.resim) {
        var resim = el('img', { src: durum.kullanici.resim, alt: '' });
        resim.referrerPolicy = 'no-referrer';
        /* Google profil fotoğrafı olmayan hesaplarda baş harfe düşülür. */
        resim.onerror = function () { resim.remove(); bas.textContent = basHarf(); };
        bas.appendChild(resim);
      } else {
        bas.textContent = basHarf();
      }

      kutu.appendChild(el('div', { sinif: 'hesap-profil' },
        bas,
        el('div', { sinif: 'hesap-profil__yazi' },
          el('div', { sinif: 'hesap-profil__ad', metin: durum.kullanici.ad || 'Kitapsever' }),
          el('div', { sinif: 'hesap-profil__eposta', metin: durum.kullanici.eposta || '' }),
          kimlikSatiri(kutu)
        ),
        el('button', {
          sinif: 'dugme dugme--kucuk dugme--hayalet', metin: 'Çıkış',
          onclick: function () { cikisYap().then(function () { kutuCiz(kutu); }); }
        })
      ));

      if (durum.oturumBitti) {
        kutu.appendChild(el('div', { sinif: 'hesap-uyari' },
          el('span', { metin: 'Oturumun sona ermiş. Kitapların yerinde duruyor; eşitleme için yeniden giriş yap.' })
        ));
        var yuvaY = el('div', { sinif: 'hesap-giris' });
        kutu.appendChild(yuvaY);
        girisDugmesi(yuvaY).catch(function () {});
      }
      return;
    }

    /* Giriş yapılmamış */
    kutu.appendChild(el('p', { sinif: 'hesap-aciklama', metin:
      'Google hesabınla devam edersen kitaplığın hesabına bağlanır ve başka ' +
      'bilgisayarda da açılır. Bu cihazdaki kitaplar silinmez; istersen hesabına aktarılır.' }));

    var yuva = el('div', { sinif: 'hesap-giris' });
    kutu.appendChild(yuva);

    var bekle = el('div', { sinif: 'ayar-satiri__alt', metin: 'Google giriş düğmesi hazırlanıyor…' });
    kutu.appendChild(bekle);

    girisDugmesi(yuva).then(function () {
      bekle.remove();
    }).catch(function (h) {
      bekle.remove();
      kutu.appendChild(el('div', { sinif: 'hesap-uyari' }, el('span', { metin: sunucuUyarisi(h) })));
    });
  }

  /* Kitaplık ID satırı. Girişliyken HER ZAMAN gösterilir: ID varsa hap +
     kopyala; henüz gelmediyse (eski önbellek ya da sunucu güncel değil) bir
     kez /api/me ile tazelenir, gelmezse ne durumda olduğu yazılır — kullanıcı
     boş bir yerle karşılaşmasın. */
  function kimlikSatiri(kutu) {
    var id = durum.kullanici && durum.kullanici.kitaplikId;
    if (id) {
      return el('div', { sinif: 'hesap-profil__id' },
        el('span', { metin: 'Kitaplık ID' }),
        el('strong', { metin: id }),
        el('button', {
          sinif: 'hesap-id-kopya', type: 'button',
          title: 'Kitaplık ID\'ini kopyala', 'aria-label': 'Kitaplık ID kopyala',
          html: KT.simge('kopya'),
          onclick: function () { kimlikKopyala(id); }
        })
      );
    }
    kimlikTazele(kutu);
    return el('div', { sinif: 'hesap-profil__id hesap-profil__id--bekliyor' },
      el('span', { metin: 'Kitaplık ID' }),
      el('em', { metin: durum.oturumBitti ? 'yeniden giriş gerek' : 'alınıyor…' })
    );
  }

  /* ID profil özetinde yoksa sunucudan çeker (giriş, ID'yi getiren sürümden
     önce yapıldıysa özet ID içermez). Tek denemede gelmezse sessizce bırakılır;
     sunucu güncel değilse zaten hiç gelmez. */
  var kimlikDeneniyor = false;
  function kimlikTazele(kutu) {
    if (kimlikDeneniyor || !durum.kullanici || durum.kullanici.kitaplikId || durum.oturumBitti) return;
    kimlikDeneniyor = true;
    KT.api.al('/api/me').then(function (v) {
      kimlikDeneniyor = false;
      if (v && v.kullanici && v.kullanici.kitaplikId) {
        durum.kullanici = v.kullanici;
        yaz(); duyur();
        if (kutu && kutu.isConnected) kutuCiz(kutu);
      }
    }).catch(function () { kimlikDeneniyor = false; });
  }

  function kimlikKopyala(id) {
    try {
      navigator.clipboard.writeText(String(id));
      KT.bildir('Kitaplık ID kopyalandı.');
    } catch (h) {
      KT.bildir('Kitaplık ID: ' + id, 'bilgi');
    }
  }

  function basHarf() {
    var k = durum.kullanici || {};
    return KT.buyukTR(String(k.ad || k.eposta || '?').trim().charAt(0));
  }

  function sunucuUyarisi(h) {
    if (h && (h.kod === 'agkapali' || h.kod === 'zamanasimi')) {
      return 'Giriş sunucusu çalışmıyor. Google ile giriş, "server" klasöründeki ' +
             'sunucu açıkken yapılabiliyor (kurulum: server/README.md). Kitaplığın ' +
             'bu arada çevrimdışı çalışmaya devam ediyor; kitapların yerinde.';
    }
    return (h && (h.mesaj || h.message)) || 'Giriş şu an kullanılamıyor.';
  }

  KT.hesap = {
    pencere: pencere,
    oku: oku,
    durum: function () { return durum; },
    kullaniciId: function () { return durum.kullanici ? durum.kullanici.id : null; },
    kimlikVarMi: kimlikVarMi,
    girisDugmesi: girisDugmesi,
    hesapSec: hesapSec,
    otomatikGiris: otomatikGiris,
    degisince: degisince,
    cikisYap: cikisYap,
    aktar: aktar,
    buluta: buluta,
    buluttan: buluttan,
    dosyayaYedekle: dosyayaYedekle,
    dosyadanGeriYukle: dosyadanGeriYukle,
    /* Google hesabı bağlama (giriş akışından ayrı) */
    googleDurumu: googleDurumu,
    googleBagla: googleBagla,
    googleCoz: googleCoz,
    baglaDugmesi: baglaDugmesi,
    baglantiDegisince: baglantiDegisince
  };

  oku();

})(window.KT);
