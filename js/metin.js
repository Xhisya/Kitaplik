/* ============================================================
   Kitaplık · PDF metin çıkarma ve yeniden dizme
   ------------------------------------------------------------
   PDF'in sayfa görüntüsü kullanılmaz. Her sayfadaki harfler
   konumlarıyla birlikte okunur, satırlara ve paragraflara geri
   çevrilir, sonra boş kitabın aynı numaralı sayfasına yazılır.
   Sayfa sınırları korunur → kitabın sayfa sayısı değişmez.
   ============================================================ */
window.KT = window.KT || {};

(function (KT) {
  'use strict';

  /* Türkçe büyük harfler dahil */
  var BUYUK = /^[A-ZÇĞİÖŞÜ«"'(\[]/;
  var CUMLE_SONU = /[.!?:;»”"')\]]\s*$/;
  var TIRE_SONU = /[-‐‑–­]$/;
  var KUCUK_BAS = /^[a-zçğıöşü]/;
  /* üstbilgi/altbilgide yalnızca sayfa numarası olan satır */
  var SADECE_NUMARA = /^[\s\-–—•|·.,]*\d{1,4}[\s\-–—•|·.,]*$/;

  function ortanca(dizi) {
    if (!dizi.length) return 0;
    var s = dizi.slice().sort(function (a, b) { return a - b; });
    return s[Math.floor(s.length / 2)];
  }

  /* ------------------------------------------------------------
     Sütun ayrımı
     İki sütunlu sayfalarda satırlar yatayda birleştirilirse metin
     karışır. Ortadaki üçte birde, hiçbir öğenin kesmediği dikey bir
     boşluk bandı varsa sayfa iki sütuna bölünür.
     ------------------------------------------------------------ */
  function sutunlaraAyir(kutular, en) {
    if (kutular.length < 40 || !en) return [kutular];

    var enIyi = null, enAzKesen = Infinity;
    for (var t = 0.34; t <= 0.66; t += 0.02) {
      var x = en * t;
      var kesen = 0;
      for (var i = 0; i < kutular.length; i++) {
        var k = kutular[i];
        if (k.x < x - 1 && k.x + k.w > x + 1) kesen++;
      }
      if (kesen <= kutular.length * 0.02 && kesen < enAzKesen) { enAzKesen = kesen; enIyi = x; }
    }
    if (enIyi === null) return [kutular];

    var sol = [], sag = [];
    kutular.forEach(function (k) { (k.x + k.w / 2 < enIyi ? sol : sag).push(k); });
    /* iki taraf da dolu değilse tek sütundur */
    if (sol.length < kutular.length * 0.3 || sag.length < kutular.length * 0.3) return [kutular];
    return [sol, sag];
  }

  /* ------------------------------------------------------------
     Bir sütunun metnini kurar
     ------------------------------------------------------------ */
  function sutunMetni(kutular, boy) {
    if (!kutular.length) return '';

    /* üstten alta, soldan sağa */
    kutular.sort(function (a, b) { return (b.y - a.y) || (a.x - b.x); });

    /* --- satırlara topla --- */
    var satirlar = [], simdiki = null;
    kutular.forEach(function (k) {
      if (simdiki && Math.abs(simdiki.y - k.y) <= Math.max(1.5, k.h * 0.5)) {
        simdiki.ogeler.push(k);
        if (k.h > simdiki.h) simdiki.h = k.h;
      } else {
        simdiki = { y: k.y, h: k.h, ogeler: [k] };
        satirlar.push(simdiki);
      }
    });

    /* --- satır metnini kur --- */
    satirlar.forEach(function (s) {
      s.ogeler.sort(function (a, b) { return a.x - b.x; });
      var m = '', sonSag = null;
      s.ogeler.forEach(function (k) {
        if (sonSag !== null) {
          var aralik = k.x - sonSag;
          /* harf genişliğinin dörtte birinden büyük boşluk = kelime arası */
          if (aralik > k.h * 0.22 && !/\s$/.test(m) && !/^\s/.test(k.s)) m += ' ';
        }
        m += k.s;
        sonSag = k.x + (k.w || 0);
      });
      s.metin = m.replace(/[ \t]+/g, ' ').trim();
      s.sol = s.ogeler[0].x;
      s.sag = sonSag;
    });

    /* --- kenardaki sayfa numaralarını at (yeni kitabın kendi numarası var) --- */
    var ustSinir = boy * 0.94, altSinir = boy * 0.06;
    satirlar = satirlar.filter(function (s) {
      if (!s.metin) return false;
      if ((s.y > ustSinir || s.y < altSinir) && SADECE_NUMARA.test(s.metin)) return false;
      return true;
    });
    if (!satirlar.length) return '';

    /* --- paragraflara birleştir --- */
    var araliklar = [], i;
    for (i = 1; i < satirlar.length; i++) {
      var a = satirlar[i - 1].y - satirlar[i].y;
      if (a > 0) araliklar.push(a);
    }
    var tipikAralik = ortanca(araliklar) || 12;
    var enGenis = 0;
    satirlar.forEach(function (s) { enGenis = Math.max(enGenis, s.sag - s.sol); });
    var enSol = Infinity;
    satirlar.forEach(function (s) { enSol = Math.min(enSol, s.sol); });

    var cikti = satirlar[0].metin;
    for (i = 1; i < satirlar.length; i++) {
      var s = satirlar[i], onceki = satirlar[i - 1];
      var bosluk = onceki.y - s.y;

      /* 1) satır aralığı belirgin biçimde açıldıysa yeni paragraf */
      var yeni = bosluk > tipikAralik * 1.45;

      /* 2) girintiyle başlayan satır */
      if (!yeni && s.sol - enSol > tipikAralik * 0.6) yeni = true;

      /* 3) önceki satır belirgin biçimde kısa kaldıysa ve cümle bittiyse.
         Eşik dar tutuldu: sağa dayanmayan (ragged) dizgilerde satır boyları
         zaten oynak olduğu için gevşek bir eşik paragrafı gereksiz bölüyor. */
      if (!yeni && (onceki.sag - onceki.sol) < enGenis * 0.8 &&
          CUMLE_SONU.test(onceki.metin) && BUYUK.test(s.metin)) yeni = true;

      if (yeni) {
        cikti += '\n\n' + s.metin;
      } else if (TIRE_SONU.test(cikti)) {
        /* satır sonu tiresi: küçük harfle devam ediyorsa kelime bölünmüştür */
        cikti = KUCUK_BAS.test(s.metin) ? cikti.replace(TIRE_SONU, '') + s.metin : cikti + s.metin;
      } else {
        cikti += ' ' + s.metin;
      }
    }
    return cikti.trim();
  }

  /* ------------------------------------------------------------
     Tek sayfanın metni
     ------------------------------------------------------------ */
  function sayfaMetni(icerik, en, boy) {
    var ogeler = (icerik && icerik.items) || [];
    var kutular = [];
    for (var i = 0; i < ogeler.length; i++) {
      var o = ogeler[i];
      if (!o.str || !o.str.trim()) continue;
      var d = o.transform;
      kutular.push({
        s: o.str,
        x: d[4],
        y: d[5],
        w: o.width || 0,
        h: Math.abs(o.height || d[3] || 10) || 10
      });
    }
    if (!kutular.length) return '';

    return sutunlaraAyir(kutular, en)
      .map(function (g) { return sutunMetni(g, boy); })
      .filter(Boolean)
      .join('\n\n');
  }

  /* ------------------------------------------------------------
     Bütün belgeyi boş kitaba yazar
     @param {Object} belge   PDFDocumentProxy
     @param {Function} ilerleme (yapilan, toplam)
     @returns {Promise<string[]>} sayfa sayısı PDF ile birebir aynı
     ------------------------------------------------------------ */
  function kitabaDok(belge, ilerleme) {
    var n = belge.numPages;
    var sayfalar = new Array(n);
    var sira = Promise.resolve();

    for (var i = 1; i <= n; i++) {
      (function (no) {
        sira = sira.then(function () {
          return belge.getPage(no).then(function (sf) {
            var g = sf.getViewport({ scale: 1 });
            return sf.getTextContent().then(function (ic) {
              sayfalar[no - 1] = sayfaMetni(ic, g.width, g.height);
              sf.cleanup();
              if (ilerleme) ilerleme(no, n);
            });
          }).catch(function () {
            sayfalar[no - 1] = '';
            if (ilerleme) ilerleme(no, n);
          });
        });
      })(i);
    }
    return sira.then(function () { return sayfalar; });
  }

  /* ------------------------------------------------------------
     Yoğunluk ölçüsü
     Kaynak kitabın sayfa boyutu büyükse sayfa başına daha çok harf
     düşer. Yeni kitapta sayfa sayısı değişmeyeceği için harfleri
     sığdıran punto bu ölçüden hesaplanır.
     ------------------------------------------------------------ */
  function agirlik(metin) {
    if (!metin) return 0;
    /* paragraf araları da yer kaplar: her paragraf ~ bir satır kadar */
    var paragraf = metin.split(/\n{2,}/).length - 1;
    return metin.length + paragraf * 42;
  }

  function olcum(sayfalar) {
    var agirliklar = sayfalar.map(agirlik).sort(function (a, b) { return a - b; });
    var toplamHarf = 0, dolu = 0;
    sayfalar.forEach(function (s) {
      toplamHarf += (s || '').length;
      if ((s || '').trim().length > 12) dolu++;
    });
    /* tepe değeri olarak %95'lik dilim: tek bir yoğun tablo sayfası
       bütün kitabın puntosunu küçültmesin */
    var dilim = agirliklar[Math.min(agirliklar.length - 1, Math.floor(agirliklar.length * 0.95))] || 0;
    return {
      yogunluk: Math.max(240, dilim),
      harf: toplamHarf,
      doluSayfa: dolu,
      sayfaBasina: sayfalar.length ? Math.round(toplamHarf / sayfalar.length) : 0
    };
  }

  KT.metin = {
    sayfaMetni: sayfaMetni,
    kitabaDok: kitabaDok,
    agirlik: agirlik,
    olcum: olcum
  };

})(window.KT);
