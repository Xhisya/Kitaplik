/* ============================================================
   Kitaplık · hesap senkronizasyonu
   ------------------------------------------------------------
   IndexedDB kaldırılmadı: kitaplar hâlâ cihazda duruyor ve çevrimdışıyken
   her şey eskisi gibi çalışıyor. Bu dosya yalnız "bulut kopyası" katmanı:

     * gonder(id)        bir kitabı sunucuya yazar (künye + içerik + dosyalar)
     * hepsiniGonder()   hesabın bütün kitaplarını yollar
     * cek()             sunucuda olup cihazda olmayanları indirir
     * aktar(idler)      cihazdaki kitapları hesaba bağlar (geri alınabilir)

   Sahiplik burada değil SUNUCUDA belirlenir; buradaki "sahip" alanı yalnız
   hangi kitabın hangi hesapla ilişkilendirildiğini yerelde hatırlamak için.
   ============================================================ */
window.KT = window.KT || {};

(function (KT) {
  'use strict';

  var BEKLEYEN = 'kitaplik.bekleyen';   /* çevrimdışıyken biriken kitap kimlikleri */
  var calisiyor = false;

  /* ---------- bekleyen kuyruğu ---------- */

  function bekleyenler() {
    try { return JSON.parse(localStorage.getItem(BEKLEYEN) || '[]'); } catch (h) { return []; }
  }
  function bekleyenYaz(liste) {
    try { localStorage.setItem(BEKLEYEN, JSON.stringify(liste.slice(0, 500))); } catch (h) {}
  }
  function kuyrugaKoy(id) {
    var l = bekleyenler();
    if (l.indexOf(id) < 0) { l.push(id); bekleyenYaz(l); }
  }
  function kuyruktanCikar(id) {
    bekleyenYaz(bekleyenler().filter(function (x) { return x !== id; }));
  }

  function hesapId() {
    var d = KT.hesap && KT.hesap.durum ? KT.hesap.durum() : null;
    return (d && d.kullanici && d.kullanici.id) || null;
  }

  /* ---------- gönderme ---------- */

  /** Tek kitabı sunucuya yazar. Çevrimdışıysa kuyruğa alır ve sessizce döner. */
  function gonder(id, secenek) {
    secenek = secenek || {};
    var sahip = hesapId();
    if (!sahip) return Promise.resolve({ atlandi: 'girisyok' });

    return KT.depo.kitap(id).then(function (kitap) {
      if (!kitap) return { atlandi: 'yok' };
      if (kitap.sahip && kitap.sahip !== sahip) return { atlandi: 'baskasinin' };

      return KT.depo.icerik(id).then(function (icerik) {
        var govde = {
          kitap: {
            id: kitap.id, ad: kitap.ad, yazar: kitap.yazar, tur: kitap.tur,
            icerik: kitap.icerik, sayfaSayisi: kitap.sayfaSayisi, oran: kitap.oran,
            yogunluk: kitap.yogunluk, harf: kitap.harf, renk: kitap.renk,
            kapakTipi: kitap.kapakTipi, okunanSayfa: kitap.okunanSayfa, sira: kitap.sira,
            isbn: kitap.isbn, yayinevi: kitap.yayinevi, yayinYili: kitap.yayinYili,
            baskiNotu: kitap.baskiNotu, ciltNotu: kitap.ciltNotu,
            onKapakUrl: kitap.onKapakUrl, arkaKapakUrl: kitap.arkaKapakUrl, sirtUrl: kitap.sirtUrl,
            baskiKaynak: kitap.baskiKaynak, baskiSkor: kitap.baskiSkor,
            kalinlikCarpani: kitap.kalinlikCarpani, boyCarpani: kitap.boyCarpani,
            guncelleme: kitap.guncelleme
          },
          icerik: {
            sayfalar: icerik.sayfalar || [],
            bicimler: icerik.bicimler || [],
            renkler: icerik.renkler || [],
            gorseller: icerik.gorseller || [],
            stickerlar: icerik.stickerlar || [],
            kutular: icerik.kutular || []
          }
        };
        return KT.api.yaz('/api/books/' + encodeURIComponent(id), govde);
      }).then(function (yanit) {
        kuyruktanCikar(id);
        return (secenek.dosyalarla === false ? Promise.resolve() : dosyalariGonder(kitap))
          .catch(function (h) {
            /* Künye gitti, dosya gitmediyse kitap kaybolmaz; tekrar denenir. */
            console.warn('[senk] dosya yüklenemedi:', h && h.mesaj || h);
            kuyrugaKoy(id);
          })
          .then(function () {
            return KT.depo.senkDamgala(id, Date.now(), yanit && yanit.kitap && yanit.kitap.surum);
          })
          .then(function () { return { tamam: true, kitap: yanit && yanit.kitap }; });
      });
    }).catch(function (h) {
      if (h && (h.kod === 'agkapali' || h.kod === 'zamanasimi')) {
        kuyrugaKoy(id);
        return { atlandi: 'cevrimdisi' };
      }
      throw h;
    });
  }

  /** PDF, kapak ve sayfa görsellerini çok parçalı olarak yollar. */
  function dosyalariGonder(kitap) {
    var yol = '/api/books/' + encodeURIComponent(kitap.id) + '/dosyalar';

    return KT.depo.dosya(kitap.id).then(function (d) {
      var isler = [];
      if (d && d.pdf) isler.push({ tur: 'pdf', blob: d.pdf, ref: null });
      if (d && d.kapak) isler.push({ tur: 'kapak', blob: d.kapak, ref: null });
      if (d && d.arkaKapak) isler.push({ tur: 'arkakapak', blob: d.arkaKapak, ref: null });
      if (d && d.sirt) isler.push({ tur: 'sirt', blob: d.sirt, ref: null });
      /* Kullanıcının yüklediği yazı tipleri: sıra biçim kayıtlarındaki font
         diziniyle eşleştiği için ref = dizin. Böylece başka cihazda ve
         paylaşımda kitabın kendi fontlarıyla açılır. */
      if (d && Array.isArray(d.fontlar)) {
        d.fontlar.forEach(function (f, i) {
          if (f && f.veri) isler.push({ tur: 'font', blob: f.veri, ref: 'f' + i, ad: f.ad });
        });
      }

      return KT.depo.kitapGorselleri(kitap.id).then(function (gorseller) {
        gorseller.forEach(function (g) {
          if (g.ham) isler.push({ tur: 'gorsel', blob: g.ham, ref: g.id });
          if (g.eskiz) isler.push({ tur: 'eskiz', blob: g.eskiz, ref: g.id });
        });
        /* Sırayla: aynı anda çok sayıda büyük yükleme sunucuyu da tarayıcıyı da yorar. */
        return isler.reduce(function (zincir, is) {
          return zincir.then(function () {
            var form = new FormData();
            form.append('tur', is.tur);
            if (is.ref) form.append('ref', is.ref);
            form.append('dosya', is.blob, is.tur + '.bin');
            return KT.api.gonder(yol, form);
          });
        }, Promise.resolve());
      });
    });
  }

  /** Hesabın bütün kitaplarını yollar. */
  function hepsiniGonder(ilerleme) {
    var sahip = hesapId();
    if (!sahip) return Promise.resolve({ gonderilen: 0 });

    return KT.depo.tumKitaplar().then(function (liste) {
      var benim = liste.filter(function (k) { return k.sahip === sahip; });
      var sayac = 0;
      return benim.reduce(function (zincir, k, i) {
        return zincir.then(function () {
          if (ilerleme) ilerleme(i, benim.length, k.ad);
          return gonder(k.id).then(function (s) { if (s && s.tamam) sayac++; });
        });
      }, Promise.resolve()).then(function () { return { gonderilen: sayac, toplam: benim.length }; });
    });
  }

  /** Kuyrukta bekleyenleri boşaltır (bağlantı geri geldiğinde). */
  function kuyrugaBak() {
    if (calisiyor || !hesapId() || !navigator.onLine) return Promise.resolve(0);
    var liste = bekleyenler();
    if (!liste.length) return Promise.resolve(0);

    calisiyor = true;
    return liste.reduce(function (zincir, id) {
      return zincir.then(function () { return gonder(id).catch(function () {}); });
    }, Promise.resolve()).then(function () {
      calisiyor = false;
      return liste.length;
    }, function () { calisiyor = false; return 0; });
  }

  /* ---------- indirme ---------- */

  /**
   * Sunucudaki kitapları cihaza indirir (B bilgisayarı senaryosu).
   * Yerelde daha yeni bir sürüm varsa üzerine YAZILMAZ; kullanıcının
   * yazdığı son metni kaybetmemek her zaman önce gelir.
   */
  function cek(ilerleme) {
    var sahip = hesapId();
    if (!sahip) return Promise.resolve({ inen: 0 });

    return KT.api.al('/api/books').then(function (yanit) {
      var uzak = (yanit && yanit.kitaplar) || [];
      var sayac = 0;

      return uzak.reduce(function (zincir, u, i) {
        return zincir.then(function () {
          if (ilerleme) ilerleme(i, uzak.length, u.ad);
          return KT.depo.kitap(u.id).then(function (yerel) {
            if (yerel && (yerel.guncelleme || 0) >= (u.guncelleme || 0)) return null;
            return kitabiIndir(u, sahip).then(function () { sayac++; });
          });
        });
      }, Promise.resolve()).then(function () { return { inen: sayac, toplam: uzak.length }; });
    });
  }

  function kitabiIndir(u, sahip) {
    var kitap = {
      id: u.id, ad: u.ad, yazar: u.yazar, tur: u.tur, icerik: u.icerik,
      sayfaSayisi: u.sayfaSayisi, oran: u.oran, yogunluk: u.yogunluk, harf: u.harf,
      renk: u.renk, kapakTipi: u.kapakTipi, okunanSayfa: u.okunanSayfa, sira: u.sira,
      isbn: u.isbn, yayinevi: u.yayinevi, yayinYili: u.yayinYili,
      baskiNotu: u.baskiNotu, ciltNotu: u.ciltNotu,
      onKapakUrl: u.onKapakUrl, arkaKapakUrl: u.arkaKapakUrl, sirtUrl: u.sirtUrl,
      baskiKaynak: u.baskiKaynak, baskiSkor: u.baskiSkor,
      kalinlikCarpani: u.kalinlikCarpani, boyCarpani: u.boyCarpani,
      olusturma: u.olusturma || Date.now(), guncelleme: u.guncelleme || Date.now(),
      sahip: sahip, senkSurum: u.surum, senkDamga: Date.now()
    };

    return KT.api.al('/api/books/' + encodeURIComponent(u.id) + '/icerik')
      .catch(function () { return null; })
      .then(function (ic) {
        var i = (ic && ic.icerik) || null;
        return KT.depo.kaydet(kitap).then(function () {
          if (!i || !i.sayfalar) return null;
          return KT.depo.metinYaz(u.id, i.sayfalar, {
            bicimler: i.bicimler, gorseller: i.gorseller, renkler: i.renkler,
            stickerlar: i.stickerlar, kutular: i.kutular
          });
        });
      })
      .then(function () { return dosyalariIndir(u.id); })
      .then(function () { return kitap; });
  }

  /* İnen bir dosyayı türüne göre yerel depoya yerleştirir. Görseller ve
     fontlar tek tek gelmeyip kovalarda toplanır (bir görselin ham+eskiz'i,
     fontların hepsi bir dizi); indirme bitince finalize() yazar. Böylece
     hem normal eşitleme hem paylaşım aynı mantığı kullanır. */
  function dosyaYerlestir(kitapId, tur, ref, blob, kova) {
    if (tur === 'pdf') return KT.depo.dosyaYaz(kitapId, { pdf: blob });
    if (tur === 'kapak') return KT.depo.dosyaYaz(kitapId, { kapak: blob });
    if (tur === 'arkakapak') return KT.depo.dosyaYaz(kitapId, { arkaKapak: blob });
    if (tur === 'sirt') return KT.depo.dosyaYaz(kitapId, { sirt: blob });
    if (tur === 'font') {
      /* ref = 'f' + dizin: fontlar dizideki yerine oturmalı ki biçim
         kayıtlarındaki font dizini doğru fonta işaret etsin. */
      var i = parseInt(String(ref || '').replace(/^f/, ''), 10);
      if (isFinite(i)) kova.fontlar[i] = { ad: 'font-' + i, veri: blob };
      return null;
    }
    if (ref) {
      var g = kova.gorsel[ref] || (kova.gorsel[ref] = { id: ref, kitapId: kitapId });
      g[tur === 'eskiz' ? 'eskiz' : 'ham'] = blob;
    }
    return null;
  }

  function dosyalariFinalize(kitapId, kova) {
    var isler = Object.keys(kova.gorsel).map(function (a) {
      return KT.depo.gorselYaz(kova.gorsel[a]);
    });
    var fontlar = kova.fontlar.filter(Boolean);
    if (fontlar.length) isler.push(KT.depo.dosyaYaz(kitapId, { fontlar: fontlar }));
    return Promise.all(isler);
  }

  function dosyalariIndir(kitapId) {
    return KT.api.al('/api/books/' + encodeURIComponent(kitapId) + '/dosyalar')
      .catch(function () { return { dosyalar: [] }; })
      .then(function (y) {
        var liste = (y && y.dosyalar) || [];
        var kova = { gorsel: {}, fontlar: [] };
        return liste.reduce(function (zincir, d) {
          return zincir.then(function () {
            return KT.api.al('/api/files/' + d.id, { ham: true })
              .then(function (blob) { return dosyaYerlestir(kitapId, d.tur, d.ref, blob, kova); })
              .catch(function (h) { console.warn('[senk] dosya inmedi:', d.id, h && h.mesaj || h); });
          });
        }, Promise.resolve()).then(function () { return dosyalariFinalize(kitapId, kova); });
      });
  }

  /* Paylaşımla gelen kitabın ikili dosyalarını, paylaşım kapılı uçtan indirir
     (alıcı gönderenin dosyalarına yalnız bu onaylı paylaşım üzerinden erişir). */
  function paylasimDosyalariIndir(shareId, kitapId) {
    var taban = '/api/paylasim/' + encodeURIComponent(shareId);
    return KT.api.al(taban + '/dosyalar')
      .catch(function () { return { dosyalar: [] }; })
      .then(function (y) {
        var liste = (y && y.dosyalar) || [];
        var kova = { gorsel: {}, fontlar: [] };
        return liste.reduce(function (zincir, d) {
          return zincir.then(function () {
            return KT.api.al(taban + '/dosya/' + encodeURIComponent(d.id), { ham: true })
              .then(function (blob) { return dosyaYerlestir(kitapId, d.tur, d.ref, blob, kova); })
              .catch(function (h) { console.warn('[paylasim] dosya inmedi:', d.id, h && h.mesaj || h); });
          });
        }, Promise.resolve()).then(function () { return dosyalariFinalize(kitapId, kova); });
      });
  }

  /* ---------- aktarım (cihazdaki kitapları hesaba bağlama) ---------- */

  /**
   * Cihazdaki sahipsiz kitapları hesaba aktarır.
   * Sıra: önce yerelde sahip yazılır, sonra sunucuya gönderilir. Gönderim
   * başarısızsa sahip alanı GERİ ALINIR — kitap yine cihazda görünür kalır.
   * Hiçbir aşamada yerel veri silinmez.
   */
  function aktar(idler, ilerleme) {
    var sahip = hesapId();
    if (!sahip) return Promise.reject(new Error('Önce giriş yapmalısın.'));
    idler = (idler || []).slice();
    if (!idler.length) return Promise.resolve({ aktarilan: 0, basarisiz: [] });

    var basarili = [];
    var basarisiz = [];

    return KT.depo.sahipAta(idler, sahip).then(function () {
      return idler.reduce(function (zincir, id, i) {
        return zincir.then(function () {
          if (ilerleme) ilerleme(i, idler.length);
          return gonder(id).then(function (s) {
            if (s && s.tamam) basarili.push(id);
            else if (s && s.atlandi === 'cevrimdisi') basarili.push(id); /* kuyrukta, kaybolmadı */
            else basarisiz.push(id);
          }).catch(function () { basarisiz.push(id); });
        });
      }, Promise.resolve());
    }).then(function () {
      /* Gönderilemeyenlerin sahipliğini geri al: yarım kalmış bir aktarım,
         kitabı kullanıcının gözünden kaybetmemeli. */
      if (!basarisiz.length) return null;
      return KT.depo.sahipKaldir(basarisiz);
    }).then(function () {
      return { aktarilan: basarili.length, basarisiz: basarisiz };
    });
  }

  /* ---------- kancalar ---------- */

  var geciktirme = {};

  /**
   * Kitap değiştiğinde çağrılır. Yazarken her tuşta sunucuya gitmemek için
   * kitap başına 2,5 saniye geciktirilir; kullanıcı hiçbir şey beklemez.
   */
  function degisti(id) {
    if (!hesapId()) return;
    if (geciktirme[id]) clearTimeout(geciktirme[id]);
    geciktirme[id] = setTimeout(function () {
      delete geciktirme[id];
      gonder(id).catch(function (h) {
        console.warn('[senk] gönderilemedi:', (h && (h.mesaj || h.message)) || h);
      });
    }, 2500);
  }

  /**
   * Elle sıralamayı tek istekte yollar. Kitap içeriği ve dosyaları
   * gönderilmez — sıra değişikliği için 40 kitabı yeniden yüklemek anlamsız.
   * Sunucu yoksa sessizce vazgeçilir: sıra yerelde zaten kayıtlı.
   */
  function siraGonder(ciftler) {
    if (!hesapId() || !ciftler || !ciftler.length) return Promise.resolve(null);
    return KT.api.yaz('/api/books/sira', { sira: ciftler }).catch(function (h) {
      if (h && (h.kod === 'agkapali' || h.kod === 'zamanasimi')) return null;
      console.warn('[senk] sıra iletilemedi:', (h && (h.mesaj || h.message)) || h);
      return null;
    });
  }

  /** Kitap yerelden silindiğinde sunucudan da düşürülür. */
  function silindi(id) {
    if (!hesapId()) return;
    if (geciktirme[id]) { clearTimeout(geciktirme[id]); delete geciktirme[id]; }
    kuyruktanCikar(id);
    KT.api.sil('/api/books/' + encodeURIComponent(id)).catch(function (h) {
      /* Sunucuda yoksa (404) ya da çevrimdışıysak sorun değil. */
      if (h && h.durum !== 404) console.warn('[senk] silme iletilemedi:', (h && (h.mesaj || h.message)) || h);
    });
  }

  window.addEventListener('online', function () { kuyrugaBak(); });

  KT.senk = {
    gonder: gonder,
    hepsiniGonder: hepsiniGonder,
    cek: cek,
    aktar: aktar,
    degisti: degisti,
    silindi: silindi,
    siraGonder: siraGonder,
    paylasimDosyalariIndir: paylasimDosyalariIndir,
    kuyrugaBak: kuyrugaBak,
    bekleyenler: bekleyenler
  };

})(window.KT);
