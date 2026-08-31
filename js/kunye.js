/* ============================================================
   Kitaplık · kitap künyesi ve baskı eşleştirme
   ------------------------------------------------------------
   Yüklenen PDF'in hangi gerçek kitaba — mümkünse hangi BASKIYA — ait
   olduğunu bulmaya çalışır. Bulursa 3B kitap o baskının gerçek kapağıyla
   kurulur; bulamazsa mevcut sistem hiç değişmeden çalışmayı sürdürür.

   İki aşama:
     1. ÇIKARMA  PDF künyesinden ve ilk/son sayfaların metninden
                 ISBN, yayınevi, yıl, baskı, cilt bilgisi toplanır.
     2. EŞLEŞTİRME  Bulunanlar kitap servislerinde aranır ve dönen
                 baskılarla KARŞILAŞTIRILIR; yeterli güven yoksa
                 hiçbir kapak kullanılmaz.

   Güven eşiği bilinçli olarak yüksek: yanlış baskının kapağını
   göstermektense PDF'in kendi ilk sayfasını kullanmak daha doğru.
   ============================================================ */
window.KT = window.KT || {};

(function (KT) {
  'use strict';

  var ONBELLEK = 'kitaplik.kunye';
  var ONBELLEK_SINIRI = 120;
  var TARANAN_ON = 8;        /* künye sayfaları genelde başta */
  var TARANAN_SON = 4;       /* bazı kitaplarda arka kapak içinde */

  /* ============================================================
     ŞU AN DEVRE DIŞI
     ------------------------------------------------------------
     PDF'i araştırıp uygun kapağı otomatik ekleme mekanizması kapalı.
     Kod SİLİNMEDİ; yeniden açmak için tek yapılacak şey bu bayrağı
     true yapmak. Kapalıyken:
       * hiçbir dış servise istek gitmez
       * sihirbazda "Kitap bilgileri aranıyor…" satırı görünmez
       * kapak, eskisi gibi PDF'in ilk sayfasından üretilir
     Kullanıcının elle eklediği kapak / arka kapak / sırt görselleri
     bu bayraktan etkilenmez, olduğu gibi çalışmayı sürdürür.
     ============================================================ */
  var ETKIN = false;

  /* Güven eşikleri (0–100) */
  var ESIK_KULLAN = 70;      /* bunun altındaki eşleşme KULLANILMAZ */
  var GUVEN = {
    isbn: 100,               /* ISBN birebir → aynı baskı */
    tamKunye: 82,            /* ad + yazar + yayınevi + yıl */
    adYazarYil: 74,
    adYazar: 55,
    adYalniz: 25
  };

  /* ---------- küçük yardımcılar ---------- */

  function sadeMetin(s) {
    return String(s || '')
      .toLocaleLowerCase('tr-TR')
      .replace(/[\u2018\u2019\u201c\u201d'"`]/g, '')
      .replace(/[^0-9a-zçğıöşü\s]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  /** İki başlığın benzerliği (0–1): ortak kelime oranı. */
  function benzerlik(a, b) {
    var x = sadeMetin(a).split(' ').filter(Boolean);
    var y = sadeMetin(b).split(' ').filter(Boolean);
    if (!x.length || !y.length) return 0;
    var kume = {};
    y.forEach(function (k) { kume[k] = true; });
    var ortak = x.filter(function (k) { return kume[k]; }).length;
    return ortak / Math.max(x.length, y.length);
  }

  /* ---------- ISBN ---------- */

  /** ISBN-10 / ISBN-13 sağlama toplamı. Yanlış eşleşmeyi baştan keser. */
  function isbnGecerli(ham) {
    var s = String(ham || '').replace(/[^0-9Xx]/g, '').toUpperCase();
    var i, t = 0;
    if (s.length === 10) {
      for (i = 0; i < 9; i++) {
        if (s[i] < '0' || s[i] > '9') return false;
        t += (10 - i) * (+s[i]);
      }
      t += s[9] === 'X' ? 10 : (+s[9]);
      return t % 11 === 0;
    }
    if (s.length === 13) {
      if (!/^\d{13}$/.test(s)) return false;
      for (i = 0; i < 12; i++) t += (+s[i]) * (i % 2 ? 3 : 1);
      return (10 - (t % 10)) % 10 === (+s[12]);
    }
    return false;
  }

  function isbnSadelestir(ham) {
    return String(ham || '').replace(/[^0-9Xx]/g, '').toUpperCase();
  }

  /**
   * Metinden geçerli ISBN'leri toplar.
   *
   * Dikkat: PDF'ten çıkan metin tek satır hâlinde akıyor, yani ISBN'in
   * ardından başka sayılar geliyor ("… 978-0-14-032872-1 3. Baskı 1988").
   * Açgözlü bir yakalama bu sayıları da içine alıp sağlama toplamını
   * bozuyordu. Bu yüzden geniş bir pencere alınıp içindeki rakam dizisinin
   * önce 13, sonra 10 haneli başlangıcı sınanıyor.
   */
  function isbnBul(metin) {
    var bulunan = [];

    function pencereyiSina(parca) {
      var s = isbnSadelestir(parca);
      [13, 10].forEach(function (n) {
        if (s.length >= n) {
          var aday = s.slice(0, n);
          if (isbnGecerli(aday) && bulunan.indexOf(aday) < 0) bulunan.push(aday);
        }
      });
    }

    var kalip = /ISBN[^0-9]{0,12}([0-9][0-9\s\-–—Xx]{8,26})/gi, e;
    while ((e = kalip.exec(metin))) pencereyiSina(e[1]);

    /* "ISBN" yazmadan duran 978/979 ile başlayan diziler de değerlendirilir. */
    var kalip2 = /\b(97[89][0-9\s\-–—]{10,22})/g;
    while ((e = kalip2.exec(metin))) pencereyiSina(e[1]);

    return bulunan.sort(function (a, b) { return b.length - a.length; });
  }

  /* ---------- künye alanları ---------- */

  /* Yayınevi kalıpları. PDF metni tek satır hâlinde aktığı için yakalama
     dar tutuluyor: "Yayınları" sözcüğünden ÖNCEKİ en çok üç kelime.
     Geniş bir yakalama bütün künye satırını yayınevi sanıyordu. */
  var YAYINEVI_KALIP = [
    /yay[ıi]n(?:lar[ıi]|evi|c[ıi]l[ıi]k)\s*[:\-]\s*([^\n,;]{2,50})/i,
    /((?:[^\s,;:]+\s+){0,2}[^\s,;:]+)\s+yay[ıi]n(?:lar[ıi]|evi|c[ıi]l[ıi]k)\b/i,
    /publisher\s*[:\-]?\s*([^\n,;]{2,50})/i
  ];

  function yayineviBul(metin) {
    for (var i = 0; i < YAYINEVI_KALIP.length; i++) {
      var e = YAYINEVI_KALIP[i].exec(metin);
      if (e && e[1]) {
        var t = e[1].replace(/\s+/g, ' ').trim();
        /* Kitap adının tamamını yayınevi sanmayalım: en çok üç kelime. */
        if (t.length >= 2 && t.length <= 50 && t.split(' ').length <= 3) {
          return YAYINEVI_KALIP[i] === YAYINEVI_KALIP[1] ? t + ' Yayınları' : t;
        }
      }
    }
    return '';
  }

  /** Yayın yılı: 1450–bugün arası, künye bağlamındaki ilk makul yıl. */
  function yilBul(metin) {
    var simdi = new Date().getFullYear();
    var adaylar = [];
    var kalip = /\b(1[4-9]\d{2}|20\d{2})\b/g, e;
    while ((e = kalip.exec(metin))) {
      var y = +e[1];
      if (y >= 1450 && y <= simdi + 1) adaylar.push(y);
    }
    if (!adaylar.length) return null;
    /* Künyede birden çok yıl olur (telif, ilk basım, bu basım);
       en yenisi genelde bu baskının yılıdır. */
    return Math.max.apply(null, adaylar);
  }

  function baskiBul(metin) {
    var e = /(\d+)\s*\.?\s*(?:bas[ıi]m|bask[ıi]|edition)/i.exec(metin);
    return e ? (e[1] + '. Baskı') : '';
  }

  function ciltBul(metin) {
    var e = /\bcilt\s*[:\-]?\s*([IVXLC]+|\d+)/i.exec(metin) ||
            /\bvolume\s*[:\-]?\s*([IVXLC]+|\d+)/i.exec(metin);
    return e ? ('Cilt ' + e[1].toUpperCase()) : '';
  }

  /* ---------- PDF'ten çıkarma ---------- */

  /**
   * PDF'in künyesini ve ilk/son sayfalarının metnini tarayarak kitap
   * kimliğini toplar.
   * @returns {Promise<{isbnler, ad, yazar, yayinevi, yil, baski, cilt, sayfaSayisi}>}
   */
  function pdftenCikar(belge, pdfKunyesi) {
    var n = belge.numPages;
    var sayfalar = [];
    var i;
    for (i = 1; i <= Math.min(TARANAN_ON, n); i++) sayfalar.push(i);
    for (i = Math.max(1, n - TARANAN_SON + 1); i <= n; i++) {
      if (sayfalar.indexOf(i) < 0) sayfalar.push(i);
    }

    var sira = Promise.resolve('');
    sayfalar.forEach(function (no) {
      sira = sira.then(function (birikmis) {
        return belge.getPage(no).then(function (sf) {
          return sf.getTextContent().then(function (ic) {
            sf.cleanup();
            var satir = (ic.items || []).map(function (o) { return o.str; }).join(' ');
            return birikmis + '\n' + satir;
          });
        }).catch(function () { return birikmis; });
      });
    });

    return sira.then(function (metin) {
      var k = pdfKunyesi || {};
      return {
        isbnler: isbnBul(metin),
        ad: (k.baslik || '').trim() || basliktanTahmin(metin),
        yazar: (k.yazar || '').trim(),
        yayinevi: yayineviBul(metin),
        yil: yilBul(metin),
        baski: baskiBul(metin),
        cilt: ciltBul(metin),
        sayfaSayisi: n
      };
    });
  }

  /** PDF künyesinde başlık yoksa ilk sayfanın en uzun anlamlı satırı. */
  function basliktanTahmin(metin) {
    var satirlar = String(metin || '').split('\n')[1] || '';
    var parcalar = satirlar.split(/\s{2,}/).map(function (s) { return s.trim(); });
    var aday = '';
    parcalar.forEach(function (p) {
      if (p.length > aday.length && p.length <= 90 && /[a-zçğıöşüA-ZÇĞİÖŞÜ]{3}/.test(p)) aday = p;
    });
    return aday;
  }

  /* ---------- önbellek ---------- */

  function onbellegiOku() {
    try { return JSON.parse(localStorage.getItem(ONBELLEK) || '{}'); } catch (h) { return {}; }
  }

  function onbellekAnahtari(bilgi) {
    if (bilgi.isbnler && bilgi.isbnler.length) return 'isbn:' + bilgi.isbnler[0];
    return 'q:' + sadeMetin(bilgi.ad) + '|' + sadeMetin(bilgi.yazar) + '|' + (bilgi.yil || '');
  }

  function onbellegeYaz(anahtar, veri) {
    var o = onbellegiOku();
    o[anahtar] = { veri: veri, zaman: Date.now() };
    var anahtarlar = Object.keys(o);
    if (anahtarlar.length > ONBELLEK_SINIRI) {
      anahtarlar.sort(function (a, b) { return (o[a].zaman || 0) - (o[b].zaman || 0); })
        .slice(0, anahtarlar.length - ONBELLEK_SINIRI)
        .forEach(function (a) { delete o[a]; });
    }
    try { localStorage.setItem(ONBELLEK, JSON.stringify(o)); } catch (h) {}
  }

  /* ---------- kaynaklar ---------- */

  function getir(adres, zamanAsimi) {
    var kesici = new AbortController();
    var saat = setTimeout(function () { kesici.abort(); }, zamanAsimi || 9000);
    return fetch(adres, { signal: kesici.signal, cache: 'no-store' })
      .then(function (y) { clearTimeout(saat); if (!y.ok) throw new Error('HTTP ' + y.status); return y.json(); },
            function (h) { clearTimeout(saat); throw h; });
  }

  /** Open Library — anahtar gerektirmez, CORS açıktır, doğrudan çağrılır. */
  function openLibraryIsbn(isbn) {
    var adres = 'https://openlibrary.org/api/books?bibkeys=ISBN:' +
      encodeURIComponent(isbn) + '&format=json&jscmd=data';
    return getir(adres).then(function (v) {
      var k = v && v['ISBN:' + isbn];
      return k ? olBicimle(k, isbn) : null;
    }).catch(function () { return null; });
  }

  function openLibraryArama(ad, yazar) {
    var q = [ad, yazar].filter(Boolean).join(' ');
    if (!q.trim()) return Promise.resolve([]);
    var adres = 'https://openlibrary.org/search.json?q=' + encodeURIComponent(q) +
      '&limit=5&fields=title,author_name,first_publish_year,publisher,isbn,cover_i,number_of_pages_median';
    return getir(adres).then(function (v) {
      return ((v && v.docs) || []).map(function (d) {
        return {
          kaynak: 'openlibrary',
          ad: d.title || '',
          yazarlar: d.author_name || [],
          yayinevleri: d.publisher || [],
          yil: d.first_publish_year || null,
          isbnler: (d.isbn || []).slice(0, 12).map(isbnSadelestir),
          sayfaSayisi: d.number_of_pages_median || null,
          onKapak: d.cover_i ? 'https://covers.openlibrary.org/b/id/' + d.cover_i + '-L.jpg' : null,
          arkaKapak: null,
          olcu: null
        };
      });
    }).catch(function () { return []; });
  }

  function olBicimle(k, isbn) {
    return {
      kaynak: 'openlibrary',
      ad: k.title || '',
      yazarlar: (k.authors || []).map(function (a) { return a.name; }),
      yayinevleri: (k.publishers || []).map(function (p) { return p.name || p; }),
      yil: yilCikar(k.publish_date),
      isbnler: [isbnSadelestir(isbn)],
      sayfaSayisi: k.number_of_pages || null,
      onKapak: (k.cover && (k.cover.large || k.cover.medium)) || null,
      arkaKapak: null,          /* Open Library arka kapak sunmuyor */
      olcu: null,
      adres: k.url || null
    };
  }

  function yilCikar(s) {
    var e = /\b(1[4-9]\d{2}|20\d{2})\b/.exec(String(s || ''));
    return e ? +e[1] : null;
  }

  /**
   * Sunucu üzerinden arama (Google Books dahil).
   * Google Books anonim kotası tükenmiş durumda ve gerçek kullanım için
   * API anahtarı istiyor; anahtar YALNIZ sunucuda (.env) durur, tarayıcıya
   * hiç inmez. Sunucu kapalıysa bu adım sessizce atlanır ve yalnız
   * Open Library ile devam edilir.
   */
  function sunucudanAra(bilgi) {
    var s = new URLSearchParams();
    if (bilgi.isbnler && bilgi.isbnler.length) s.set('isbn', bilgi.isbnler[0]);
    if (bilgi.ad) s.set('ad', bilgi.ad);
    if (bilgi.yazar) s.set('yazar', bilgi.yazar);
    if (bilgi.yayinevi) s.set('yayinevi', bilgi.yayinevi);
    if (bilgi.yil) s.set('yil', String(bilgi.yil));

    return KT.api.al('/api/kunye/ara?' + s.toString(), { zamanAsimi: 9000 })
      .then(function (v) { return (v && v.adaylar) || []; })
      .catch(function () { return []; });
  }

  /* ---------- güven skoru ---------- */

  /**
   * PDF'ten çıkan bilgiyle bulunan baskıyı karşılaştırır.
   * Aynı kitabın farklı baskıları birbirine karışmasın diye yayınevi ve
   * yıl da tartılır; yalnız ada dayanan eşleşme düşük güven sayılır.
   * @returns {{skor:number, gerekce:string}}
   */
  function guvenSkoru(bilgi, aday) {
    /* ISBN birebir: aynı baskı olduğu kesindir. */
    if (bilgi.isbnler && bilgi.isbnler.length && aday.isbnler && aday.isbnler.length) {
      var kume = {};
      aday.isbnler.forEach(function (i) { kume[isbnSadelestir(i)] = true; });
      for (var i = 0; i < bilgi.isbnler.length; i++) {
        if (kume[bilgi.isbnler[i]]) return { skor: GUVEN.isbn, gerekce: 'isbn' };
      }
    }

    var adBenzer = benzerlik(bilgi.ad, aday.ad);
    if (adBenzer < 0.5) return { skor: 0, gerekce: 'ad-uyusmadi' };

    var yazarBenzer = 0;
    (aday.yazarlar || []).forEach(function (y) {
      yazarBenzer = Math.max(yazarBenzer, benzerlik(bilgi.yazar, y));
    });

    var yayineviUydu = false;
    if (bilgi.yayinevi) {
      (aday.yayinevleri || []).forEach(function (y) {
        if (benzerlik(bilgi.yayinevi, y) >= 0.5) yayineviUydu = true;
      });
    }
    var yilUydu = !!(bilgi.yil && aday.yil && Math.abs(bilgi.yil - aday.yil) <= 1);

    if (adBenzer >= 0.75 && yazarBenzer >= 0.6 && yayineviUydu && yilUydu) {
      return { skor: GUVEN.tamKunye, gerekce: 'ad+yazar+yayınevi+yıl' };
    }
    if (adBenzer >= 0.75 && yazarBenzer >= 0.6 && (yilUydu || yayineviUydu)) {
      return { skor: GUVEN.adYazarYil, gerekce: yilUydu ? 'ad+yazar+yıl' : 'ad+yazar+yayınevi' };
    }
    if (adBenzer >= 0.7 && yazarBenzer >= 0.6) {
      return { skor: GUVEN.adYazar, gerekce: 'ad+yazar' };
    }
    return { skor: GUVEN.adYalniz, gerekce: 'yalnız-ad' };
  }

  /* ---------- ana akış ---------- */

  /**
   * PDF'i inceleyip baskıyı bulmaya çalışır.
   * @param {Object} belge  pdf.js PDFDocumentProxy
   * @param {Object} pdfKunyesi  KT.pdf.kunye çıktısı
   * @param {Function} [ilerleme] durum metni bildirimi
   * @returns {Promise<{bulundu, baski, skor, gerekce, bilgi}>}
   *   Hiçbir koşulda reddetmez: hata olursa {bulundu:false} döner ve
   *   çağıran taraf mevcut davranışını sürdürür.
   */
  function baskiBulmayaCalis(belge, pdfKunyesi, ilerleme) {
    var bilgi = null;

    /* Mekanizma kapalıysa hiçbir şey yapılmaz: PDF taranmaz, dış servise
       istek gitmez. Çağıran taraf "bulunamadı" görüp mevcut davranışını
       sürdürür — yani kapak PDF'in ilk sayfasından üretilir. */
    if (!ETKIN) return Promise.resolve({ bulundu: false, kapali: true, bilgi: null });

    return pdftenCikar(belge, pdfKunyesi).then(function (b) {
      bilgi = b;
      if (ilerleme) ilerleme('Kitap bilgileri aranıyor…', bilgi);

      var anahtar = onbellekAnahtari(bilgi);
      var o = onbellegiOku()[anahtar];
      if (o && o.veri) return { onbellekten: true, sonuc: o.veri };

      if (navigator.onLine === false) return { sonuc: null };

      return adaylariTopla(bilgi).then(function (adaylar) {
        var enIyi = null;
        adaylar.forEach(function (a) {
          var s = guvenSkoru(bilgi, a);
          if (!enIyi || s.skor > enIyi.skor) {
            enIyi = { skor: s.skor, gerekce: s.gerekce, baski: a };
          }
        });
        var sonuc = (enIyi && enIyi.skor >= ESIK_KULLAN) ? enIyi : null;
        onbellegeYaz(anahtar, sonuc);
        return { sonuc: sonuc };
      });
    }).then(function (paket) {
      var s = paket && paket.sonuc;
      if (!s) return { bulundu: false, bilgi: bilgi };
      return { bulundu: true, baski: s.baski, skor: s.skor, gerekce: s.gerekce, bilgi: bilgi };
    }).catch(function (h) {
      /* Arama hiçbir zaman yüklemeyi düşürmez. */
      console.warn('[künye] baskı aranamadı:', h && h.message);
      return { bulundu: false, bilgi: bilgi };
    });
  }

  /** ISBN varsa önce onunla, yoksa ad+yazarla aday toplar. */
  function adaylariTopla(bilgi) {
    var isler = [];

    if (bilgi.isbnler && bilgi.isbnler.length) {
      bilgi.isbnler.slice(0, 2).forEach(function (i) {
        isler.push(openLibraryIsbn(i).then(function (k) { return k ? [k] : []; }));
      });
    }
    isler.push(sunucudanAra(bilgi));
    if (bilgi.ad) isler.push(openLibraryArama(bilgi.ad, bilgi.yazar));

    return Promise.all(isler).then(function (kumeler) {
      var hepsi = [];
      kumeler.forEach(function (k) { (k || []).forEach(function (a) { if (a) hepsi.push(a); }); });
      return hepsi;
    });
  }

  KT.kunye = {
    baskiBulmayaCalis: baskiBulmayaCalis,
    pdftenCikar: pdftenCikar,
    guvenSkoru: guvenSkoru,
    isbnBul: isbnBul,
    isbnGecerli: isbnGecerli,
    benzerlik: benzerlik,
    ETKIN: ETKIN,
    ESIK_KULLAN: ESIK_KULLAN,
    GUVEN: GUVEN,
    onbellegiTemizle: function () {
      try { localStorage.removeItem(ONBELLEK); } catch (h) {}
    }
  };

})(window.KT);
