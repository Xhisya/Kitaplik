/* ============================================================
   Kitaplık · kitabı PDF olarak dışa aktarma
   ------------------------------------------------------------
   Her sayfa tuvale çizilir (kâğıt, yazı, renkli parçalar, sayfaya
   konan görseller, sayfa numarası) ve JPEG olarak PDF'e gömülür.
   Hazır bir kütüphane kullanılmıyor; PDF baytları elle kuruluyor.

   Neden tuval? Yazı tipi, punto, renk, görsel solukluğu ve eskiz
   birebir korunuyor ve Türkçe harfler sorunsuz çıkıyor. Standart
   PDF yazı tipleri (Helvetica/Times) ş, ğ, İ, ı taşımadığı için
   metni doğrudan gömmek Türkçe'de bozuk çıkardı.
   ============================================================ */
window.KT = window.KT || {};

(function (KT) {
  'use strict';

  /* Tuval ölçüsü dışa aktarma başında seçilir (ekran / baskı kalitesi).
     Dışa aktarma sıralı çalıştığı için modül düzeyinde tutmak yeterli. */
  var SAYFA_EN = 1240;
  var SAYFA_BOY = 1754;
  var JPEG_KALITE = 0.82;

  var KALITELER = {
    ekran:  { en: 820,  kalite: 0.76, ad: 'Ekran için', not: 'küçük dosya, ekranda ve normal baskıda rahat okunur' },
    baski:  { en: 1240, kalite: 0.85, ad: 'Baskı için',  not: '150 dpi, yaklaşık iki katı dosya boyutu' }
  };
  var NOKTA_EN = 595.28;      /* PDF punto cinsinden A4 */
  var NOKTA_BOY = 841.89;

  /* ------------------------------------------------------------
     Metin dizme (tuval üstünde)
     ------------------------------------------------------------ */

  /** Metni renkli parçalara göre kelime belirteçlerine böler. */
  function belirtecler(metin, araliklar) {
    var renkli = new Array(metin.length);
    (KT.bicim.araliklariDuzenle(araliklar) || []).forEach(function (r) {
      for (var i = Math.max(0, r.b); i < Math.min(metin.length, r.s); i++) renkli[i] = r.renk;
    });

    var liste = [], simdiki = null;
    function kapat() { if (simdiki) { liste.push(simdiki); simdiki = null; } }

    for (var i = 0; i < metin.length; i++) {
      var ch = metin[i];
      var tip = ch === '\n' ? 'satir' : (/\s/.test(ch) ? 'bosluk' : 'kelime');
      if (tip === 'satir') { kapat(); liste.push({ tip: 'satir', parcalar: [] }); continue; }
      if (!simdiki || simdiki.tip !== tip) { kapat(); simdiki = { tip: tip, parcalar: [] }; }
      var son = simdiki.parcalar[simdiki.parcalar.length - 1];
      if (son && son.renk === renkli[i]) son.yazi += ch;
      else simdiki.parcalar.push({ yazi: ch, renk: renkli[i] });
    }
    kapat();
    return liste;
  }

  function belirtecEni(ctx, b) {
    var t = 0;
    b.parcalar.forEach(function (p) { t += ctx.measureText(p.yazi).width; });
    return t;
  }

  /**
   * Metni verilen kutuya dizer.
   * @returns {number} kullanılan yükseklik
   */
  function metinDiz(ctx, metin, araliklar, k) {
    ctx.textBaseline = 'alphabetic';
    ctx.font = k.font;
    var liste = belirtecler(metin, araliklar);
    liste.forEach(function (b) { b.en = belirtecEni(ctx, b); });

    /* satırlara böl */
    var satirlar = [], simdiki = [], genislik = 0;
    function satirBitir(zorla) {
      /* satır sonundaki boşlukları at */
      while (simdiki.length && simdiki[simdiki.length - 1].tip === 'bosluk') simdiki.pop();
      satirlar.push({ ogeler: simdiki, son: !!zorla });
      simdiki = []; genislik = 0;
    }
    liste.forEach(function (b) {
      if (b.tip === 'satir') { satirBitir(true); return; }
      if (b.tip === 'bosluk' && !simdiki.length) return;          /* satır başı boşluğu */
      if (genislik + b.en > k.en && simdiki.length) satirBitir(false);
      if (b.tip === 'bosluk' && !simdiki.length) return;
      simdiki.push(b);
      genislik += b.en;
    });
    satirBitir(true);

    /* çiz */
    var y = k.y + k.punto * 0.82;
    satirlar.forEach(function (s) {
      if (y > k.y + k.boy) return;                                 /* kutuyu taşma */
      var ogeler = s.ogeler;
      var toplam = 0;
      ogeler.forEach(function (o) { toplam += o.en; });
      var bosluklar = ogeler.filter(function (o) { return o.tip === 'bosluk'; }).length;
      var ekBosluk = 0;
      var x = k.x;

      if (k.hiza === 'center') x = k.x + (k.en - toplam) / 2;
      else if (k.hiza === 'justify' && !s.son && bosluklar > 0 && toplam > k.en * 0.55) {
        ekBosluk = (k.en - toplam) / bosluklar;
      }

      ogeler.forEach(function (o) {
        o.parcalar.forEach(function (p) {
          ctx.fillStyle = p.renk || k.renk;
          ctx.fillText(p.yazi, x, y);
          x += ctx.measureText(p.yazi).width;
        });
        if (o.tip === 'bosluk') x += ekBosluk;
      });
      y += k.satirYuk;
    });
    return y - k.y;
  }

  /* ------------------------------------------------------------
     Sayfayı tuvale çiz
     ------------------------------------------------------------ */
  function sayfayiCiz(ctx, veri) {
    /* kâğıt */
    var gecis = ctx.createLinearGradient(0, 0, 0, SAYFA_BOY);
    gecis.addColorStop(0, '#F8F5EA');
    gecis.addColorStop(1, '#F1ECDC');
    ctx.fillStyle = gecis;
    ctx.fillRect(0, 0, SAYFA_EN, SAYFA_BOY);

    var b = KT.bicim.duzelt(veri.bicim);
    var punto = SAYFA_EN * 0.039 * b.punto;
    var kutu = {
      x: SAYFA_EN * 0.13, y: SAYFA_BOY * 0.12,
      en: SAYFA_EN * 0.74, boy: SAYFA_BOY * 0.77,
      punto: punto,
      satirYuk: punto * 1.85,
      hiza: b.hiza,
      renk: b.renk,
      font: punto.toFixed(1) + 'px ' + KT.bicim.FONTLAR[b.font].yigin
    };

    /* arkadaki görseller */
    (veri.gorseller || []).forEach(function (g) {
      if (g.onde || !g.im) return;
      cizGorsel(ctx, g);
    });

    metinDiz(ctx, veri.metin || '', veri.renkler, kutu);

    /* öndeki görseller */
    (veri.gorseller || []).forEach(function (g) {
      if (!g.onde || !g.im) return;
      cizGorsel(ctx, g);
    });

    /* sayfa numarası */
    ctx.globalAlpha = 1;
    ctx.fillStyle = 'rgba(42, 45, 75, .42)';
    ctx.font = (SAYFA_EN * 0.0165).toFixed(1) + "px 'Jost', sans-serif";
    ctx.textAlign = 'center';
    ctx.fillText(KT.sayi(veri.no), SAYFA_EN / 2, SAYFA_BOY * 0.955);
    ctx.textAlign = 'left';
  }

  function cizGorsel(ctx, g) {
    var x = SAYFA_EN * g.x / 100;
    var y = SAYFA_BOY * g.y / 100;
    var en = SAYFA_EN * g.en / 100;
    var boy = en * (g.im.naturalHeight / g.im.naturalWidth);
    ctx.globalAlpha = g.opaklik === undefined ? 1 : g.opaklik;
    ctx.drawImage(g.im, x, y, en, boy);
    ctx.globalAlpha = 1;
  }

  /* ------------------------------------------------------------
     PDF kurucu — baytları elle yazar
     ------------------------------------------------------------ */
  function baytlar(metin) {
    var d = new Uint8Array(metin.length);
    for (var i = 0; i < metin.length; i++) d[i] = metin.charCodeAt(i) & 0xff;
    return d;
  }

  /** PDF metin dizgesi: Türkçe için UTF-16BE onaltılık. */
  function pdfMetin(s) {
    var h = 'FEFF';
    for (var i = 0; i < s.length; i++) {
      h += ('000' + s.charCodeAt(i).toString(16).toUpperCase()).slice(-4);
    }
    return '<' + h + '>';
  }

  function pdfKur(sayfalar, kunye) {
    var parcalar = [], uzunluk = 0;
    var off = [];

    function ekle(veri) {
      var d = typeof veri === 'string' ? baytlar(veri) : veri;
      parcalar.push(d);
      uzunluk += d.length;
    }
    function nesne(no, govde, akis) {
      off[no] = uzunluk;
      ekle(no + ' 0 obj\n' + govde + '\n');
      if (akis) {
        ekle('stream\n');
        ekle(akis);
        ekle('\nendstream\n');
      }
      ekle('endobj\n');
    }

    ekle('%PDF-1.4\n%âãÏÓ\n');

    var n = sayfalar.length;
    var kids = [];
    for (var i = 0; i < n; i++) kids.push((3 + i * 3) + ' 0 R');

    nesne(1, '<< /Type /Catalog /Pages 2 0 R >>');
    nesne(2, '<< /Type /Pages /Kids [' + kids.join(' ') + '] /Count ' + n + ' >>');

    sayfalar.forEach(function (s, i) {
      var sayfaNo = 3 + i * 3, icerikNo = sayfaNo + 1, resimNo = sayfaNo + 2;
      nesne(sayfaNo,
        '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ' + NOKTA_EN.toFixed(2) + ' ' + NOKTA_BOY.toFixed(2) + ']' +
        ' /Resources << /XObject << /Im0 ' + resimNo + ' 0 R >> >> /Contents ' + icerikNo + ' 0 R >>');

      var akis = 'q ' + NOKTA_EN.toFixed(2) + ' 0 0 ' + NOKTA_BOY.toFixed(2) + ' 0 0 cm /Im0 Do Q';
      nesne(icerikNo, '<< /Length ' + akis.length + ' >>', akis);

      nesne(resimNo,
        '<< /Type /XObject /Subtype /Image /Width ' + SAYFA_EN + ' /Height ' + SAYFA_BOY +
        ' /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ' + s.length + ' >>', s);
    });

    var bilgiNo = 3 + n * 3;
    nesne(bilgiNo,
      '<< /Title ' + pdfMetin(kunye.ad || 'Kitap') +
      ' /Author ' + pdfMetin(kunye.yazar || '') +
      ' /Producer ' + pdfMetin('Kitaplık') +
      ' /CreationDate (D:' + tarihKodu() + ') >>');

    var toplam = bilgiNo;
    var xrefYeri = uzunluk;
    var xref = 'xref\n0 ' + (toplam + 1) + '\n0000000000 65535 f \n';
    for (var j = 1; j <= toplam; j++) {
      xref += ('0000000000' + (off[j] || 0)).slice(-10) + ' 00000 n \n';
    }
    ekle(xref);
    ekle('trailer\n<< /Size ' + (toplam + 1) + ' /Root 1 0 R /Info ' + bilgiNo + ' 0 R >>\n');
    ekle('startxref\n' + xrefYeri + '\n%%EOF\n');

    var hepsi = new Uint8Array(uzunluk), yer = 0;
    parcalar.forEach(function (p) { hepsi.set(p, yer); yer += p.length; });
    return new Blob([hepsi], { type: 'application/pdf' });
  }

  function tarihKodu() {
    var t = new Date();
    function ik(x) { return ('0' + x).slice(-2); }
    return t.getFullYear() + ik(t.getMonth() + 1) + ik(t.getDate()) +
           ik(t.getHours()) + ik(t.getMinutes()) + ik(t.getSeconds());
  }

  /* ------------------------------------------------------------
     Dışa aktarma
     ------------------------------------------------------------ */
  /* toBlob yerine toDataURL: geri çağrı, sayfa boyanmadığında bir saniyeye
     kadar ertelenebiliyor (arka plandaki sekmede de olur). toDataURL eşzamanlı
     çalışıyor — ölçüldü: 1240 px sayfada 1050 ms yerine 97 ms. */
  function tuvalJpeg(tuval, kalite) {
    var url = tuval.toDataURL('image/jpeg', kalite || JPEG_KALITE);
    var ham = atob(url.slice(url.indexOf(',') + 1));
    var d = new Uint8Array(ham.length);
    for (var i = 0; i < ham.length; i++) d[i] = ham.charCodeAt(i);
    return d;
  }

  /**
   * Kitabı PDF'e aktarır.
   * @param {string} kitapId
   * @param {Function} ilerleme (yapilan, toplam)
   * @returns {Promise<Blob>}
   */
  function disaAktar(kitapId, ilerleme, kaliteAdi) {
    var kitap, icerik, gorselKayitlari = {};
    var ayar = KALITELER[kaliteAdi] || KALITELER.ekran;
    SAYFA_EN = ayar.en;
    SAYFA_BOY = Math.round(ayar.en * (NOKTA_BOY / NOKTA_EN));
    JPEG_KALITE = ayar.kalite;

    return KT.depo.kitap(kitapId).then(function (k) {
      if (!k) throw new Error('Kitap bulunamadı.');
      kitap = k;
      return KT.depo.icerik(kitapId);
    }).then(function (ic) {
      icerik = ic;
      if (!icerik.sayfalar || !icerik.sayfalar.length) {
        throw new Error('Bu kitabın metni yok.');
      }
      return KT.depo.kitapGorselleri(kitapId);
    }).then(function (liste) {
      /* görselleri bir kez çöz */
      return Promise.all((liste || []).map(function (g) {
        var kaynak = null;
        var kullanilanEskiz = (icerik.gorseller || []).some(function (sayfa) {
          return (sayfa || []).some(function (y) { return y.id === g.id && y.eskiz; });
        });
        kaynak = (kullanilanEskiz && g.eskiz) ? g.eskiz : g.ham;
        if (!kaynak) return null;
        return KT.gorsel.yukle(kaynak).then(function (im) { gorselKayitlari[g.id] = im; })
          .catch(function () {});
      }));
    }).then(function () {
      /* yazı tipleri hazır olsun — tuvale çizerken yedek fonta düşmesin */
      return document.fonts ? document.fonts.ready : null;
    }).then(function () {
      var tuval = document.createElement('canvas');
      tuval.width = SAYFA_EN;
      tuval.height = SAYFA_BOY;
      var ctx = tuval.getContext('2d', { alpha: false });

      var sayfalar = icerik.sayfalar;
      var jpegler = [];
      var sira = Promise.resolve();

      sayfalar.forEach(function (metin, i) {
        sira = sira.then(function () {
          var yerlesim = (icerik.gorseller && icerik.gorseller[i]) || [];
          sayfayiCiz(ctx, {
            no: i + 1,
            metin: metin || '',
            bicim: sayfaBicimi(icerik.bicimler, i),
            renkler: (icerik.renkler && icerik.renkler[i]) || null,
            gorseller: yerlesim.map(function (y) {
              return { x: y.x, y: y.y, en: y.en, opaklik: y.opaklik, onde: y.onde, im: gorselKayitlari[y.id] };
            })
          });
          jpegler.push(tuvalJpeg(tuval, JPEG_KALITE));
          if (ilerleme) ilerleme(i + 1, sayfalar.length);
          /* uzun kitaplarda arayüz kilitlenmesin */
          return (i % 8 === 7) ? new Promise(function (c) { setTimeout(c, 0); }) : null;
        });
      });

      return sira.then(function () {
        tuval.width = tuval.height = 0;
        return pdfKur(jpegler, kitap);
      });
    });
  }

  /** Sayfanın biçimi: kendi yazılmamışsa öncekilerinki sürer. */
  function sayfaBicimi(bicimler, i) {
    for (var j = i; j >= 0; j--) {
      if (bicimler && bicimler[j]) return bicimler[j];
    }
    return null;
  }

  /** Blob'u dosya olarak indirtir. */
  function indir(blob, ad) {
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = ad;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 4000);
  }

  KT.pdfYaz = { disaAktar: disaAktar, indir: indir, KALITELER: KALITELER };

})(window.KT);
