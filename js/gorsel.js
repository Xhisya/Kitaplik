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


  /* ============================================================
     Kırpma ekranı
     ------------------------------------------------------------
     Seçilen görsel doğrudan kapağa uygulanmaz; önce burada kırpılır.
     Kırpma çerçevesi serbesttir: köşelerinden çok küçük ve çok ince
     boyutlara kadar çekilebilir, ortasından sürüklenerek gezdirilir.
     Kaynak görselin çözünürlüğü korunur — kırpma tuvale kaynak
     pikselleriyle uygulanır, ekrandaki ölçek yalnız gösterim içindir.
     ============================================================ */
  var EN_KUCUK_CERCEVE = 24;      /* px, ekranda; daha küçüğü tutulamaz */

  function dosyadanResim(dosya) {
    return new Promise(function (coz, red) {
      var url = URL.createObjectURL(dosya);
      var img = new Image();
      img.onload = function () { coz({ img: img, url: url, en: img.naturalWidth, boy: img.naturalHeight }); };
      img.onerror = function () { URL.revokeObjectURL(url); red(new Error('Görsel açılamadı')); };
      img.src = url;
    });
  }

  /** Yüzde çerçeveyi kaynak piksellerine çevirip kırpar. */
  function kirpUygula(resim, c) {
    var sx = Math.round(resim.en * c.x / 100);
    var sy = Math.round(resim.boy * c.y / 100);
    var sw = Math.max(1, Math.round(resim.en * c.en / 100));
    var sh = Math.max(1, Math.round(resim.boy * c.boy / 100));

    var tuval = document.createElement('canvas');
    tuval.width = sw;
    tuval.height = sh;
    tuval.getContext('2d').drawImage(resim.img, sx, sy, sw, sh, 0, 0, sw, sh);

    /* toBlob geri çağrısı boyanmayan sekmede saniyelerce gecikiyor;
       eşzamanlı yol (toDataURL + base64 çözme) ölçülerek seçildi. */
    var veri = tuval.toDataURL('image/jpeg', 0.9);
    var ham = atob(veri.split(',')[1]);
    var bayt = new Uint8Array(ham.length);
    for (var i = 0; i < ham.length; i++) bayt[i] = ham.charCodeAt(i);
    return new Blob([bayt], { type: 'image/jpeg' });
  }

  /**
   * Kırpma penceresini açar.
   * @param {File|Blob} dosya
   * @param {Object} [ayar] {baslik}
   * @returns {Promise<Blob|null>} kırpılmış görsel; vazgeçilirse null
   */
  function kirp(dosya, ayar) {
    ayar = ayar || {};
    return dosyadanResim(dosya).then(function (resim) {
      return new Promise(function (coz) {
        var sonuc = null;
        var c = { x: 6, y: 6, en: 88, boy: 88 };

        var img = KT.el('img', { sinif: 'kirp-resim', src: resim.url, alt: '', draggable: 'false' });
        var cerceve = KT.el('div', { sinif: 'kirp-cerceve' });
        ['sol-ust', 'sag-ust', 'sol-alt', 'sag-alt'].forEach(function (k) {
          cerceve.appendChild(KT.el('span', { sinif: 'kirp-tut kirp-tut--' + k, 'data-kose': k }));
        });
        var alan = KT.el('div', { sinif: 'kirp-alan' }, img, cerceve);
        var sarmal = KT.el('div', { sinif: 'kirp-sarmal' }, alan);
        var olcuYazi = KT.el('span', { sinif: 'kirp-olcu' });

        function ciz() {
          cerceve.style.left = c.x + '%';
          cerceve.style.top = c.y + '%';
          cerceve.style.width = c.en + '%';
          cerceve.style.height = c.boy + '%';
          olcuYazi.textContent =
            Math.round(resim.en * c.en / 100) + ' × ' + Math.round(resim.boy * c.boy / 100) + ' px';
        }

        var suruk = null;
        alan.addEventListener('pointerdown', function (e) {
          var kose = (e.target && e.target.dataset) ? e.target.dataset.kose : null;
          if (!kose && e.target !== cerceve) return;
          suruk = {
            kose: kose, basX: e.clientX, basY: e.clientY,
            ilk: { x: c.x, y: c.y, en: c.en, boy: c.boy },
            kutu: alan.getBoundingClientRect()
          };
          try { alan.setPointerCapture(e.pointerId); } catch (h) {}
          e.preventDefault();
        });

        alan.addEventListener('pointermove', function (e) {
          if (!suruk) return;
          var dx = (e.clientX - suruk.basX) / suruk.kutu.width * 100;
          var dy = (e.clientY - suruk.basY) / suruk.kutu.height * 100;
          var enAz = EN_KUCUK_CERCEVE / suruk.kutu.width * 100;
          var enAzBoy = EN_KUCUK_CERCEVE / suruk.kutu.height * 100;
          var i = suruk.ilk;

          if (!suruk.kose) {
            c.x = Math.max(0, Math.min(100 - i.en, i.x + dx));
            c.y = Math.max(0, Math.min(100 - i.boy, i.y + dy));
          } else {
            if (suruk.kose.indexOf('sol') === 0) {
              var yeniX = Math.max(0, Math.min(i.x + i.en - enAz, i.x + dx));
              c.en = i.en + (i.x - yeniX);
              c.x = yeniX;
            } else {
              c.en = Math.max(enAz, Math.min(100 - i.x, i.en + dx));
            }
            if (suruk.kose.indexOf('ust') > 0) {
              var yeniY = Math.max(0, Math.min(i.y + i.boy - enAzBoy, i.y + dy));
              c.boy = i.boy + (i.y - yeniY);
              c.y = yeniY;
            } else {
              c.boy = Math.max(enAzBoy, Math.min(100 - i.y, i.boy + dy));
            }
          }
          ciz();
        });

        ['pointerup', 'pointercancel'].forEach(function (o) {
          alan.addEventListener(o, function () { suruk = null; });
        });

        var govde = KT.el('div', null,
          sarmal,
          KT.el('div', { sinif: 'kirp-alt' },
            olcuYazi,
            KT.el('div', { sinif: 'hesap-dugmeler' },
              KT.el('button', { sinif: 'dugme dugme--kucuk dugme--hayalet', metin: 'Tümü',
                onclick: function () { c = { x: 0, y: 0, en: 100, boy: 100 }; ciz(); } }),
              KT.el('button', { sinif: 'dugme dugme--kucuk dugme--hayalet', metin: 'Sıfırla',
                onclick: function () { c = { x: 6, y: 6, en: 88, boy: 88 }; ciz(); } })
            )
          ),
          KT.el('div', { sinif: 'detay__dugmeler', stil: 'margin-top:16px' },
            KT.el('button', { sinif: 'dugme dugme--hayalet', metin: 'Vazgeç',
              onclick: function () { KT.kipKapat(); } }),
            KT.el('button', {
              sinif: 'dugme dugme--birincil', metin: 'Kırp ve kullan',
              onclick: function () {
                try { sonuc = kirpUygula(resim, c); } catch (h) { console.error(h); }
                KT.kipKapat();
              }
            })
          )
        );

        KT.kipAc({
          ustlik: 'Kapak', baslik: ayar.baslik || 'Görseli kırp',
          altlik: 'Çerçeveyi köşelerinden çekerek daralt, ortasından tutup gezdir. ' +
                  'İstediğin kadar küçültebilirsin.',
          govde: govde,
          kapaninca: function () { URL.revokeObjectURL(resim.url); coz(sonuc); }
        });
        ciz();
      });
    });
  }

  KT.gorsel = {
    kirp: kirp, yukle: yukle, eskize: eskize, hazirla: hazirla };

})(window.KT);
