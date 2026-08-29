/* ============================================================
   Kitaplık · PDF katmanı (pdf.js sarmalayıcısı)
   ============================================================ */
window.KT = window.KT || {};

(function (KT) {
  'use strict';

  var hazirSoz = null;
  var belgeler = {};   /* kitapId -> PDFDocumentProxy */

  /**
   * pdf.js yalnızca gerçekten gerektiğinde (kitap eklerken ya da taranmış bir
   * PDF okunurken) indirilir. Açılışta yüklenmesi 650 KB'lık gereksiz bir
   * ayrıştırma demekti; kitaplar metne çevrildiği için okuma yolunda hiç gerekmez.
   */
  /* Klasik betikte dinamik import, betiğin kendi adresine göre çözülür
     (js/…), belgeye göre değil — yollar bu yüzden baseURI'den kurulur. */
  function yol(parca) { return new URL(parca, document.baseURI).href; }

  function hazir() {
    if (hazirSoz) return hazirSoz;
    hazirSoz = import(yol('vendor/pdfjs/pdf.mjs')).then(function (lib) {
      lib.GlobalWorkerOptions.workerSrc = yol('vendor/pdfjs/pdf.worker.mjs');
      window.pdfjsLib = lib;
      return lib;
    }).catch(function (h) {
      console.error('pdf.js yüklenemedi:', h);
      hazirSoz = null;
      throw new Error('PDF motoru yüklenemedi. Siteyi "Kitaplik-Baslat.bat" ile açtığından emin ol.');
    });
    return hazirSoz;
  }

  /** Blob / ArrayBuffer / Uint8Array → PDFDocumentProxy */
  function ac(kaynak) {
    return hazir().then(function (lib) {
      var veri;
      if (kaynak instanceof Blob) veri = kaynak.arrayBuffer();
      else veri = Promise.resolve(kaynak);
      return veri.then(function (tampon) {
        return lib.getDocument({
          data: new Uint8Array(tampon instanceof ArrayBuffer ? tampon : tampon.buffer || tampon),
          cMapUrl: yol('vendor/pdfjs/cmaps/'),
          cMapPacked: true,
          standardFontDataUrl: yol('vendor/pdfjs/standard_fonts/'),
          disableAutoFetch: false,
          isEvalSupported: false
        }).promise;
      });
    });
  }

  /** Belgeden künye çıkarır. */
  function kunye(belge) {
    return belge.getMetadata().catch(function () { return { info: {} }; }).then(function (m) {
      var bilgi = (m && m.info) || {};
      return belge.getPage(1).then(function (sf) {
        var g = sf.getViewport({ scale: 1 });
        return {
          sayfaSayisi: belge.numPages,
          baslik: (bilgi.Title || '').trim(),
          yazar: (bilgi.Author || '').trim(),
          en: g.width,
          boy: g.height,
          oran: g.width / g.height
        };
      });
    });
  }

  /**
   * Bir sayfayı tuvale çizip data URL döndürür.
   * @param {Object} belge PDFDocumentProxy
   * @param {number} no 1 tabanlı sayfa numarası
   * @param {number} hedefEn istenen piksel genişliği
   */
  function sayfaResmi(belge, no, hedefEn) {
    if (no < 1 || no > belge.numPages) return Promise.resolve(null);
    return belge.getPage(no).then(function (sf) {
      var taban = sf.getViewport({ scale: 1 });
      var olcek = Math.max(0.2, Math.min(4, (hedefEn || 900) / taban.width));
      var gorunum = sf.getViewport({ scale: olcek });
      var tuval = document.createElement('canvas');
      tuval.width = Math.floor(gorunum.width);
      tuval.height = Math.floor(gorunum.height);
      var ctx = tuval.getContext('2d', { alpha: false });
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, tuval.width, tuval.height);
      return sf.render({ canvasContext: ctx, viewport: gorunum }).promise.then(function () {
        /* data URL yerine blob URL: base64 şişmesi yok, çözme ana iş parçacığını
           meşgul etmiyor. Çağıran, işi bitince revokeObjectURL ile bırakmalı. */
        return new Promise(function (coz) {
          tuval.toBlob(function (b) {
            sf.cleanup();
            tuval.width = tuval.height = 0;          /* tuval belleğini hemen bırak */
            coz(b ? URL.createObjectURL(b) : null);
          }, 'image/jpeg', 0.85);
        });
      });
    });
  }

  /** İlk sayfayı kapak görseline (Blob) çevirir. */
  function kapakUret(belge, en) {
    return belge.getPage(1).then(function (sf) {
      var taban = sf.getViewport({ scale: 1 });
      var olcek = Math.max(0.3, (en || 700) / taban.width);
      var gorunum = sf.getViewport({ scale: olcek });
      var tuval = document.createElement('canvas');
      tuval.width = Math.floor(gorunum.width);
      tuval.height = Math.floor(gorunum.height);
      var ctx = tuval.getContext('2d', { alpha: false });
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, tuval.width, tuval.height);
      return sf.render({ canvasContext: ctx, viewport: gorunum }).promise.then(function () {
        /* baskın renk doğrudan tuvalden okunur — kapağı bir daha çözmeye gerek yok */
        var renk = KT.baskinRenkTuvalden(tuval);
        return new Promise(function (coz) {
          tuval.toBlob(function (b) {
            coz({ blob: b, renk: renk, oran: taban.width / taban.height });
          }, 'image/jpeg', 0.88);
        });
      });
    });
  }

  /** Kitap kimliğine göre belgeyi açar ve önbellekte tutar. */
  function belge(kitapId) {
    if (belgeler[kitapId]) return Promise.resolve(belgeler[kitapId]);
    return KT.depo.dosya(kitapId).then(function (d) {
      if (!d || !d.pdf) throw new Error('Bu kitabın PDF dosyası bulunamadı.');
      return ac(d.pdf).then(function (b) { belgeler[kitapId] = b; return b; });
    });
  }

  function unut(kitapId) {
    var b = belgeler[kitapId];
    if (b) { try { b.destroy(); } catch (e) {} delete belgeler[kitapId]; }
  }

  /** Belgedeki bütün harfleri okuyup sayfa sayfa metne çevirir. */
  function metneDok(belge, ilerleme) {
    return KT.metin.kitabaDok(belge, ilerleme);
  }

  KT.pdf = {
    hazir: hazir,
    ac: ac,
    metneDok: metneDok,
    kunye: kunye,
    sayfaResmi: sayfaResmi,
    kapakUret: kapakUret,
    belge: belge,
    unut: unut
  };

})(window.KT);
