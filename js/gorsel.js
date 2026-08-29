/* ============================================================
   Kitaplık · görsel işleme
   Kitaba eklenen resimleri ölçekler ve "siyah eskiz" haline getirir.
   ============================================================ */
window.KT = window.KT || {};

(function (KT) {
  'use strict';

  /** Blob → HTMLImageElement */
  function yukle(kaynak) {
    return new Promise(function (coz, red) {
      var url = typeof kaynak === 'string' ? kaynak : URL.createObjectURL(kaynak);
      var im = new Image();
      im.onload = function () {
        if (typeof kaynak !== 'string') URL.revokeObjectURL(url);
        coz(im);
      };
      im.onerror = function () {
        if (typeof kaynak !== 'string') URL.revokeObjectURL(url);
        red(new Error('Görsel okunamadı'));
      };
      im.src = url;
    });
  }

  function tuval(en, boy) {
    var t = document.createElement('canvas');
    t.width = en; t.height = boy;
    return t;
  }

  /**
   * Siyah eskiz: fotoğrafı kalem çizimine çevirir ve arka planını siler.
   *
   * Yöntem "renk soldurma" (color dodge) tekniğidir:
   *   gri = görüntünün gri tonu
   *   bulanik = blur(255 - gri)
   *   çizgi = gri * 255 / (255 - bulanik)
   * Bu işlem düz alanları bembeyaz bırakır, yalnız kenarlarda koyu iz kalır.
   * Sonra açıklık saydamlığa çevrilir: beyaz → tamamen saydam, koyu → siyah.
   * Böylece arka plan silinmiş, siyah çizgili bir eskiz kalır.
   *
   * @param {Blob} kaynak
   * @param {Object} ayar {siddet: 0..1 çizgi koyuluğu, yaricap: blur px}
   * @returns {Promise<Blob>} PNG (saydamlıklı)
   */
  function eskize(kaynak, ayar) {
    ayar = ayar || {};
    var siddet = ayar.siddet === undefined ? 0.55 : ayar.siddet;

    return yukle(kaynak).then(function (im) {
      var olcek = Math.min(1, 1400 / Math.max(im.naturalWidth, im.naturalHeight));
      var en = Math.max(1, Math.round(im.naturalWidth * olcek));
      var boy = Math.max(1, Math.round(im.naturalHeight * olcek));

      /* 1) gri ton */
      var a = tuval(en, boy);
      var ac = a.getContext('2d', { willReadFrequently: true });
      ac.drawImage(im, 0, 0, en, boy);
      var ad = ac.getImageData(0, 0, en, boy);
      var p = ad.data, i;
      for (i = 0; i < p.length; i += 4) {
        var g = (p[i] * 0.299 + p[i + 1] * 0.587 + p[i + 2] * 0.114) | 0;
        p[i] = p[i + 1] = p[i + 2] = g;
      }
      ac.putImageData(ad, 0, 0);

      /* 2) tersinin bulanığı — ctx.filter ana iş parçacığını meşgul etmeden çizer */
      var yaricap = ayar.yaricap || Math.max(2, Math.round(Math.min(en, boy) / 90));
      var b = tuval(en, boy);
      var bc = b.getContext('2d', { willReadFrequently: true });
      bc.filter = 'invert(1) blur(' + yaricap + 'px)';
      bc.drawImage(a, 0, 0);
      bc.filter = 'none';
      var bd = bc.getImageData(0, 0, en, boy).data;

      /* 3) renk soldurma + açıklığı saydamlığa çevir */
      var c = tuval(en, boy);
      var cc = c.getContext('2d');
      var cd = cc.createImageData(en, boy);
      var q = cd.data;
      var kontrast = 1 + siddet * 2.6;          /* çizgileri koyulaştırır */
      var esik = 26 + (1 - siddet) * 44;        /* bunun altındaki iz gürültüdür */

      for (i = 0; i < p.length; i += 4) {
        var taban = p[i];
        var ust = 255 - bd[i];
        var cizgi = ust <= 0 ? 255 : Math.min(255, (taban * 255) / ust);
        var koyuluk = 255 - cizgi;              /* 0 = beyaz zemin, 255 = tam siyah */
        koyuluk = koyuluk <= esik ? 0 : (koyuluk - esik) * kontrast;
        q[i] = q[i + 1] = q[i + 2] = 0;         /* siyah çizgi */
        q[i + 3] = koyuluk > 255 ? 255 : koyuluk | 0;
      }
      cc.putImageData(cd, 0, 0);

      a.width = a.height = b.width = b.height = 0;   /* belleği hemen bırak */

      return new Promise(function (coz) {
        c.toBlob(function (blob) {
          c.width = c.height = 0;
          coz(blob);
        }, 'image/png');
      });
    });
  }

  /** Görseli kitaba koymadan önce makul bir boyuta indirir (JPEG). */
  function hazirla(dosya) {
    return yukle(dosya).then(function (im) {
      var olcek = Math.min(1, 1400 / Math.max(im.naturalWidth, im.naturalHeight));
      var en = Math.max(1, Math.round(im.naturalWidth * olcek));
      var boy = Math.max(1, Math.round(im.naturalHeight * olcek));
      var t = tuval(en, boy);
      var c = t.getContext('2d');
      /* saydamlığı olan dosyalar PNG kalsın, ötekiler JPEG */
      var saydamOlabilir = /png|webp|gif|svg/i.test(dosya.type || '');
      if (!saydamOlabilir) { c.fillStyle = '#FFFFFF'; c.fillRect(0, 0, en, boy); }
      c.drawImage(im, 0, 0, en, boy);
      return new Promise(function (coz) {
        t.toBlob(function (b) {
          t.width = t.height = 0;
          coz({ blob: b, oran: en / boy });
        }, saydamOlabilir ? 'image/png' : 'image/jpeg', 0.9);
      });
    });
  }

  KT.gorsel = { yukle: yukle, eskize: eskize, hazirla: hazirla };

})(window.KT);
