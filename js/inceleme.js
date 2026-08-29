/* ============================================================
   Kitaplık · PDF incelemesi ve yol kararı
   ------------------------------------------------------------
   Yüklenen PDF iki yoldan biriyle kitaba dönüşür:

     METİN  → PDF'teki bütün harfler okunup boş bir cilde baştan yazılır.
              Yazı vektörel kalır: her yakınlaştırmada keskin görünür,
              punto/tema/okuma ışığı çalışır. Roman, deneme, hikâye.
     GÖRSEL → Sayfalar PDF'teki hâliyle çizilir. Tablolar, şemalar,
              resimli sayfalar ve taranmış kitaplar için tek doğru yol;
              metne çevirmek düzeni bozardı.

   Karar, sayfa örneklemi üzerinde ölçülerek veriliyor:
     * metin katmanı var mı
     * sayfayı kaplayan görsel oranı (küçük bir logo eleme sebebi değil)
     * çizgi/kutu yoğunluğu (tablo ve çerçeve göstergesi)
     * aynı satırda geniş boşluklarla ayrılmış sütunlar (tablo satırı)

   Bütün sayfalar taranmaz: 900 sayfalık bir kitapta her sayfanın çizim
   listesini çıkarmak dakikalar sürer, eşit aralıklı örneklem saniyeler.
   ============================================================ */
window.KT = window.KT || {};

(function (KT) {
  'use strict';

  var EN_FAZLA_ORNEK = 28;      /* incelenecek sayfa sayısı tavanı */
  var BUYUK_GORSEL = 0.22;      /* sayfanın %22'sini kaplayan görsel "büyük" */
  var COK_CIZGI = 12;           /* bu kadar çizgi/kutu → tablo/çerçeve şüphesi */
  var TABLO_BOSLUK = 0.055;     /* satır içi boşluk, sayfa genişliğinin %5,5'i */
  var TABLO_SUTUN = 3;          /* bir satırda bu kadar sütun → tablo satırı */
  var METIN_ESIGI = 40;         /* sayfada anlamlı metin sayılan en az harf */
  var DUZ_ORAN = 0.75;          /* örneklerin bu kadarı düz metinse metne çevir */
  var METINLI_ORAN = 0.55;      /* sayfaların bu kadarında metin katmanı olmalı */

  /* ---------- örneklem ---------- */

  /** Kitabın uzunluğuna göre eşit aralıklı sayfa numaraları seçer. */
  function ornekSayfalar(toplam) {
    var liste = [], i;
    if (toplam <= EN_FAZLA_ORNEK) {
      for (i = 1; i <= toplam; i++) liste.push(i);
      return liste;
    }
    var adim = toplam / EN_FAZLA_ORNEK;
    for (i = 0; i < EN_FAZLA_ORNEK; i++) {
      var no = Math.max(1, Math.min(toplam, Math.round(i * adim + adim / 2)));
      if (liste.indexOf(no) < 0) liste.push(no);
    }
    return liste;
  }

  /* ---------- çizim ölçüsü ---------- */

  /** İki 2B dönüşüm matrisini çarpar (pdf.js sırası: [a,b,c,d,e,f]). */
  function carp(m, n) {
    return [
      m[0] * n[0] + m[2] * n[1],
      m[1] * n[0] + m[3] * n[1],
      m[0] * n[2] + m[2] * n[3],
      m[1] * n[2] + m[3] * n[3],
      m[0] * n[4] + m[2] * n[5] + m[4],
      m[1] * n[4] + m[3] * n[5] + m[5]
    ];
  }

  /**
   * Sayfanın çizim listesinden görsel ve çizgi ölçülerini çıkarır.
   * Görselin sayfada kapladığı alan, o an geçerli dönüşüm matrisinin
   * determinantından geliyor: birim kare matrisle sayfaya yerleşiyor.
   */
  function cizimOlcusu(lib, islemler, genislik, yukseklik) {
    var OPS = lib.OPS;
    var sayfaAlani = Math.max(1, genislik * yukseklik);
    var olcu = { resim: 0, buyukResim: 0, resimAlani: 0, cizgi: 0 };
    var yigin = [], m = [1, 0, 0, 1, 0, 0];

    for (var i = 0; i < islemler.fnArray.length; i++) {
      var op = islemler.fnArray[i];
      var arg = islemler.argsArray[i];

      if (op === OPS.save) {
        yigin.push(m.slice());
      } else if (op === OPS.restore) {
        m = yigin.pop() || [1, 0, 0, 1, 0, 0];
      } else if (op === OPS.transform && arg && arg.length >= 6) {
        m = carp(m, arg);
      } else if (op === OPS.paintImageXObject || op === OPS.paintJpegXObject ||
                 op === OPS.paintInlineImageXObject || op === OPS.paintImageMaskXObject ||
                 op === OPS.paintImageXObjectRepeat) {
        olcu.resim++;
        var alan = Math.abs(m[0] * m[3] - m[1] * m[2]) / sayfaAlani;
        if (isFinite(alan)) {
          olcu.resimAlani += alan;
          if (alan >= BUYUK_GORSEL) olcu.buyukResim++;
        }
      } else if (op === OPS.constructPath) {
        /* arg = [altİşlemler, sayılar, sınırlar]; altİşlem sayısı kadar
           çizgi/dikdörtgen çiziliyor. Düz metin sayfasında bu sayı 0'dır. */
        olcu.cizgi += (arg && arg[0] && arg[0].length) || 1;
      }
    }
    olcu.resimAlani = Math.min(1, olcu.resimAlani);
    return olcu;
  }

  /* ---------- tablo satırı ---------- */

  /**
   * Metin ögelerini taban çizgisine göre satırlara toplar; bir satırda
   * geniş boşluklarla ayrılmış üç ya da daha çok öbek varsa bu bir tablo
   * satırıdır. Normal paragrafta kelimeler bitişik akar, bu boşluklar olmaz.
   */
  function tabloSatirlari(icerik, genislik) {
    var ogeler = (icerik.items || []).filter(function (o) {
      return o.str && o.str.trim();
    }).map(function (o) {
      return { x: o.transform[4], y: Math.round(o.transform[5]), g: o.width || 0 };
    });
    if (ogeler.length < 6) return 0;

    var satirlar = {};
    ogeler.forEach(function (o) {
      var anahtar = Math.round(o.y / 2) * 2;          /* 2 puntoluk tolerans */
      (satirlar[anahtar] = satirlar[anahtar] || []).push(o);
    });

    var esik = genislik * TABLO_BOSLUK;
    var sayac = 0;
    Object.keys(satirlar).forEach(function (a) {
      var satir = satirlar[a].sort(function (x, y) { return x.x - y.x; });
      var obek = 1;
      for (var i = 1; i < satir.length; i++) {
        var bosluk = satir[i].x - (satir[i - 1].x + satir[i - 1].g);
        if (bosluk > esik) obek++;
      }
      if (obek >= TABLO_SUTUN) sayac++;
    });
    return sayac;
  }

  /* ---------- sayfa incelemesi ---------- */

  function sayfayiIncele(lib, belge, no) {
    return belge.getPage(no).then(function (sf) {
      var g = sf.getViewport({ scale: 1 });
      return Promise.all([
        sf.getTextContent(),
        sf.getOperatorList()
      ]).then(function (sonuc) {
        var icerik = sonuc[0], islemler = sonuc[1];
        var harf = (icerik.items || []).reduce(function (t, o) {
          return t + (o.str ? o.str.length : 0);
        }, 0);
        var olcu = cizimOlcusu(lib, islemler, g.width, g.height);
        var tablo = harf > 0 ? tabloSatirlari(icerik, g.width) : 0;

        sf.cleanup();

        var metinVar = harf >= METIN_ESIGI;
        /* Metin yok + sayfayı kaplayan görsel var = taranmış sayfa. */
        var taranmis = !metinVar && (olcu.buyukResim > 0 || olcu.resimAlani >= 0.5);
        var karmasik = taranmis ||
          olcu.resimAlani >= BUYUK_GORSEL ||
          olcu.cizgi >= COK_CIZGI ||
          tablo >= TABLO_SUTUN;

        return {
          no: no, harf: harf, metinVar: metinVar, taranmis: taranmis, karmasik: karmasik,
          resim: olcu.resim, resimAlani: +olcu.resimAlani.toFixed(3),
          cizgi: olcu.cizgi, tabloSatiri: tablo
        };
      });
    }).catch(function (h) {
      console.warn('[inceleme] sayfa okunamadı:', no, h && h.message);
      return { no: no, harf: 0, metinVar: false, taranmis: false, karmasik: false,
               resim: 0, resimAlani: 0, cizgi: 0, tabloSatiri: 0, hata: true };
    });
  }

  /* ---------- karar ---------- */

  /**
   * PDF'i inceler ve hangi yolun izleneceğini söyler.
   * @param {Object} belge  pdf.js PDFDocumentProxy
   * @param {Function} [ilerleme] (yapilan, toplam) → yükleme ekranı için
   * @returns {Promise<{yol:'metin'|'gorsel', sebep:string, ozet:Object, sayfalar:Array}>}
   */
  function incele(belge, ilerleme) {
    return KT.pdf.hazir().then(function (lib) {
      var toplam = belge.numPages;
      var ornekler = ornekSayfalar(toplam);
      var sonuclar = [];

      /* Sayfalar sırayla inceleniyor: aynı anda onlarca çizim listesi
         çıkarmak belleği şişiriyor ve arayüzü dondurUYOR. */
      var sira = Promise.resolve();
      ornekler.forEach(function (no, i) {
        sira = sira.then(function () {
          return sayfayiIncele(lib, belge, no).then(function (s) {
            sonuclar.push(s);
            if (ilerleme) ilerleme(i + 1, ornekler.length);
          });
        });
      });

      return sira.then(function () { return karar(sonuclar, toplam); });
    });
  }

  function karar(sonuclar, toplam) {
    var n = Math.max(1, sonuclar.length);
    var metinli = 0, taranmis = 0, karmasik = 0, harf = 0;
    var tabloluSayfa = 0, resimliSayfa = 0;

    sonuclar.forEach(function (s) {
      if (s.metinVar) metinli++;
      if (s.taranmis) taranmis++;
      if (s.karmasik) karmasik++;
      if (s.tabloSatiri >= TABLO_SUTUN || s.cizgi >= COK_CIZGI) tabloluSayfa++;
      if (s.resimAlani >= BUYUK_GORSEL) resimliSayfa++;
      harf += s.harf;
    });

    var ozet = {
      ornek: n, toplamSayfa: toplam,
      metinliOran: metinli / n,
      taranmisOran: taranmis / n,
      duzOran: (n - karmasik) / n,
      tabloluSayfa: tabloluSayfa,
      resimliSayfa: resimliSayfa,
      ornekHarf: harf,
      tahminiHarf: Math.round(harf / n * toplam)
    };

    /* Kararı belirleyen sorular, sırayla. Sıra önemli: "karmaşık" gerekçesi
       "metin az" gerekçesinden önce gelir, çünkü tablo/görsel sayfalarda
       harf sayısı doğal olarak düşüktür ve kullanıcıya asıl sebebi
       söylemek gerekir. */
    if (ozet.taranmisOran >= 0.5 || ozet.metinliOran < METINLI_ORAN) {
      return { yol: 'gorsel', sebep: 'taranmis', ozet: ozet, sayfalar: sonuclar };
    }
    if (ozet.duzOran < DUZ_ORAN) {
      return {
        yol: 'gorsel',
        sebep: tabloluSayfa >= resimliSayfa ? 'tablo' : 'resim',
        ozet: ozet, sayfalar: sonuclar
      };
    }
    if (harf < 400) {
      return { yol: 'gorsel', sebep: 'metinyok', ozet: ozet, sayfalar: sonuclar };
    }
    return { yol: 'metin', sebep: 'duzmetin', ozet: ozet, sayfalar: sonuclar };
  }

  /** Karar gerekçesinin kullanıcıya gösterilecek karşılığı. */
  var SEBEPLER = {
    duzmetin: {
      baslik: 'Düz metin kitabı',
      not: 'Bütün harfler boş bir cilde yeniden yazılacak; yazı her yakınlaştırmada keskin kalır.'
    },
    taranmis: {
      baslik: 'Bu PDF taranmış görüntülerden oluşuyor',
      not: 'Metin katmanı yok; sayfalar PDF\u0027teki hâliyle okunacak.'
    },
    metinyok: {
      baslik: 'Kopyalanabilir metin bulunamadı',
      not: 'Sayfalar PDF\u0027teki hâliyle okunacak.'
    },
    tablo: {
      baslik: 'Sayfalarda tablo ve çizim var',
      not: 'Metne çevirmek düzeni bozardı; sayfalar PDF\u0027teki hâliyle korunacak.'
    },
    resim: {
      baslik: 'Sayfalarda büyük görseller var',
      not: 'Metne çevirmek görselleri düşürürdü; sayfalar PDF\u0027teki hâliyle korunacak.'
    }
  };

  KT.inceleme = {
    incele: incele,
    ornekSayfalar: ornekSayfalar,
    sayfayiIncele: sayfayiIncele,
    karar: karar,
    SEBEPLER: SEBEPLER,
    ESIKLER: {
      BUYUK_GORSEL: BUYUK_GORSEL, COK_CIZGI: COK_CIZGI,
      DUZ_ORAN: DUZ_ORAN, METINLI_ORAN: METINLI_ORAN
    }
  };

})(window.KT);
