/* ============================================================
   Kitaplık · sayfaya konan kutular: sticker ve metin kutusu
   ------------------------------------------------------------
   İkisi de sayfaya yüzde koordinatlarıyla yerleşir — sayfa görselleriyle
   (js/sayfagorsel.js) aynı model, aynı sürükleme mantığı. Böylece yeni bir
   yerleştirme düzeneği icat edilmiyor.

   STICKER   Okurken de yazarken de yapıştırılabilir. İki boy var:
               'satir' → ince yatay dikdörtgen, en çok 50 karakter
               'kare'  → daha büyük kare, en çok 100 karakter
             Yazı ne taşar ne de fazla küçük kalır: metin uzunluğuna göre
             punto ölçülerek seçilir (bkz. puntoBul).
   KUTU      Yalnız yazma ekranında. "Serbest yerleşim" kipinde metin
             sayfaya doğrudan yazılmaz; kutu olarak oluşur ve kullanıcı
             istediği yere sabitler. Görsellerde olduğu gibi ÇİFT TIKLAMA
             ile yeniden düzenlenir.

   Kayıtlar kitabın metin kaydında saklanır:
     metinler[id].stickerlar[sayfa] ve metinler[id].kutular[sayfa]
   ============================================================ */
window.KT = window.KT || {};

(function (KT) {
  'use strict';

  var el = KT.el;

  /* ---------- ölçüler ---------- */
  /* Varsayılan genişlikler sayfa genişliğinin yüzdesi. Kullanıcı
     tutamaktan çekerek daha da küçültebilir (EN_KUCUK). */
  var BOYLAR = {
    satir: { en: 34, oran: 0.28, sinir: 50, ad: 'Satır sticker' },
    kare:  { en: 26, oran: 1.00, sinir: 100, ad: 'Kare sticker' }
  };

  /* Sürüklenerek inilebilecek en küçük genişlik (sayfa yüzdesi). */
  var EN_KUCUK = 8;

  var RENKLER = [
    { ad: 'Limon',   kod: '#F4D96B', yazi: '#3A3115' },
    { ad: 'Nane',    kod: '#A8DCC0', yazi: '#1F3A2C' },
    { ad: 'Gül',     kod: '#F3B9BE', yazi: '#40222A' },
    { ad: 'Gökyüzü', kod: '#A9C9EC', yazi: '#1E2E45' },
    { ad: 'Şeftali', kod: '#F5C79A', yazi: '#432D18' },
    { ad: 'Leylak',  kod: '#C8B6E2', yazi: '#2E2440' },
    { ad: 'Kireç',   kod: '#D6E3A8', yazi: '#333A1C' },
    { ad: 'Kâğıt',   kod: '#EFEADA', yazi: '#2A2D4B' }
  ];

  function boy(tip) { return BOYLAR[tip] || BOYLAR.satir; }
  function sinir(tip) { return boy(tip).sinir; }

  /**
   * Metni kutuya sığdıran punto çarpanını bulur.
   * Kısa metin büyük, uzun metin küçük yazılır; ama tabanın altına
   * inmez ki okunaksız kalmasın. Ölçü, karakter sayısının kutunun
   * alanına oranından geliyor — ölçüm için düzen zorlamaya gerek yok.
   */
  function puntoBul(tip, metin) {
    var n = (metin || '').length;
    var b = boy(tip);
    if (!n) return 1;
    /* Kutunun "tam dolu" saydığımız karakter sayısı */
    var dolu = b.sinir;
    var pay = Math.min(1, n / dolu);
    /* 1.0 (çok kısa) → 0.62 (tam dolu) arası yumuşak iniş */
    return Math.round((1 - pay * 0.38) * 100) / 100;
  }

  function renkBul(kod) {
    for (var i = 0; i < RENKLER.length; i++) {
      if (RENKLER[i].kod === kod) return RENKLER[i];
    }
    return RENKLER[0];
  }

  /* ---------- kayıt ---------- */

  /** Yeni sticker kaydı: sayfanın ortasına yakın bir yere düşer. */
  function yeniSticker(tip, metin, renk) {
    var b = boy(tip);
    return {
      id: KT.kimlik(),
      tur: 'sticker',
      tip: BOYLAR[tip] ? tip : 'satir',
      metin: String(metin || '').slice(0, b.sinir),
      renk: renkBul(renk).kod,
      x: Math.round((100 - b.en) / 2),
      y: 34,
      en: b.en,
      aci: 0
    };
  }

  /** Yeni metin kutusu (serbest yerleşim kipi). */
  function yeniKutu(metin, bicim) {
    return {
      id: KT.kimlik(),
      tur: 'kutu',
      metin: String(metin || ''),
      x: 12, y: 20, en: 56,
      bicim: bicim || null,      /* null → sayfanın biçimi geçerli */
      hiza: 'left'
    };
  }

  /* ---------- çizim ---------- */

  /**
   * Sticker ve metin kutularının katmanını kurar.
   * @param {Array} liste  sayfadaki kayıtlar
   * @param {boolean} duzenlenebilir  yazma ekranında true
   * @param {Object} bicim  sayfanın biçimi (kutular bunu kullanır)
   */
  function katman(liste, duzenlenebilir, bicim) {
    var kok = el('div', { sinif: 'sayfa__kutular' + (duzenlenebilir ? ' duzenlenir' : '') });

    (liste || []).forEach(function (k) {
      if (k.tur === 'kutu') kok.appendChild(kutuOgesi(k, duzenlenebilir, bicim));
      else kok.appendChild(stickerOgesi(k, duzenlenebilir));
    });
    return kok;
  }

  function stickerOgesi(s, duzenlenebilir) {
    var b = boy(s.tip);
    var renk = renkBul(s.renk);
    var kutu = el('div', {
      sinif: 'ksticker ksticker--' + s.tip,
      'data-id': s.id,
      stil: 'left:' + s.x + '%;top:' + s.y + '%;width:' + (s.en || b.en) + '%;' +
            '--st-renk:' + renk.kod + ';--st-yazi:' + renk.yazi + ';' +
            '--st-oran:' + b.oran + ';--st-punto:' + puntoBul(s.tip, s.metin)
    });
    kutu.appendChild(el('span', { sinif: 'ksticker__yazi', metin: s.metin || '' }));
    if (duzenlenebilir) kutu.appendChild(el('span', { sinif: 'kgorsel__tut', 'aria-hidden': 'true' }));
    return kutu;
  }

  function kutuOgesi(k, duzenlenebilir, bicim) {
    var kutu = el('div', {
      sinif: 'kmetin',
      'data-id': k.id,
      stil: 'left:' + k.x + '%;top:' + k.y + '%;width:' + k.en + '%;text-align:' + (k.hiza || 'left')
    });
    var yazi = el('div', { sinif: 'kmetin__yazi', metin: k.metin || '' });
    KT.bicim.uygula(yazi, KT.bicim.duzelt(k.bicim || bicim));
    yazi.style.textAlign = k.hiza || 'left';
    kutu.appendChild(yazi);
    if (duzenlenebilir) kutu.appendChild(el('span', { sinif: 'kgorsel__tut', 'aria-hidden': 'true' }));
    return kutu;
  }

  /* ---------- ekleme penceresi ---------- */

  /**
   * Sticker ekleme/düzenleme penceresi. Hem okuma hem yazma ekranı kullanır.
   * @param {Object} [mevcut] düzenlenecek kayıt; yoksa yeni oluşturulur
   * @returns {Promise<Object|null>} kaydedilen sticker ya da null (vazgeçildi)
   */
  function pencere(mevcut) {
    return new Promise(function (coz) {
      var secilenTip = (mevcut && mevcut.tip) || 'satir';
      var secilenRenk = (mevcut && mevcut.renk) || RENKLER[0].kod;
      var karar = null;

      var onizYuva = el('div', { sinif: 'sticker-oniz' });
      var sayac = el('span', { sinif: 'sticker-sayac' });
      var girdi = el('textarea', {
        sinif: 'girdi sticker-girdi', rows: '3',
        placeholder: 'Sticker\u0027a yazılacak not…',
        maxlength: String(sinir(secilenTip))
      });
      girdi.value = (mevcut && mevcut.metin) || '';

      function onizle() {
        var b = boy(secilenTip);
        girdi.maxLength = b.sinir;
        if (girdi.value.length > b.sinir) girdi.value = girdi.value.slice(0, b.sinir);
        sayac.textContent = girdi.value.length + ' / ' + b.sinir;

        onizYuva.innerHTML = '';
        var gecici = { id: 'oniz', tur: 'sticker', tip: secilenTip,
                       metin: girdi.value, renk: secilenRenk, x: 0, y: 0, en: 100 };
        var oge = stickerOgesi(gecici, false);
        oge.style.left = '';
        oge.style.top = '';
        oge.style.position = 'relative';
        oge.style.width = secilenTip === 'kare' ? '190px' : '300px';
        onizYuva.appendChild(oge);
      }
      girdi.addEventListener('input', onizle);

      /* boy seçimi */
      var boySecim = el('div', { sinif: 'secim', stil: 'max-width:320px' });
      ['satir', 'kare'].forEach(function (t) {
        boySecim.appendChild(el('button', {
          type: 'button', sinif: 'secim__ogesi', metin: boy(t).ad,
          'aria-pressed': String(secilenTip === t),
          onclick: function () {
            secilenTip = t;
            KT.$$('.secim__ogesi', boySecim).forEach(function (x) {
              x.setAttribute('aria-pressed', String(x.textContent === boy(t).ad));
            });
            onizle();
          }
        }));
      });

      /* renk seçimi */
      var renkSatiri = el('div', { sinif: 'bicim-renkler' });
      RENKLER.forEach(function (r) {
        renkSatiri.appendChild(el('button', {
          type: 'button', title: r.ad, 'aria-label': r.ad,
          stil: 'background:' + r.kod,
          'aria-pressed': String(r.kod === secilenRenk),
          onclick: function () {
            secilenRenk = r.kod;
            KT.$$('button', renkSatiri).forEach(function (x) {
              x.setAttribute('aria-pressed', String(x.title === r.ad));
            });
            onizle();
          }
        }));
      });

      var govde = el('div', null,
        onizYuva,
        el('div', { sinif: 'ayar-satiri' },
          el('div', null, el('div', { sinif: 'ayar-satiri__ad', metin: 'Boy' })), boySecim),
        el('div', { sinif: 'ayar-satiri' },
          el('div', null, el('div', { sinif: 'ayar-satiri__ad', metin: 'Renk' })), renkSatiri),
        el('label', { sinif: 'alan' },
          el('span', { sinif: 'alan__etiket' },
            el('span', { metin: 'Not' }), sayac),
          girdi),
        el('div', { sinif: 'detay__dugmeler', stil: 'margin-top:18px' },
          mevcut ? el('button', {
            sinif: 'dugme dugme--hayalet dugme--tehlike', metin: 'Sil',
            onclick: function () { karar = { sil: true }; KT.kipKapat(); }
          }) : null,
          el('button', { sinif: 'dugme dugme--hayalet', metin: 'Vazgeç',
            onclick: function () { KT.kipKapat(); } }),
          el('button', {
            sinif: 'dugme dugme--birincil', metin: mevcut ? 'Güncelle' : 'Sayfaya yapıştır',
            onclick: function () {
              var metin = girdi.value.trim();
              if (!metin) { KT.bildir('Sticker\u0027a bir not yaz.', 'hata'); return; }
              karar = mevcut
                ? Object.assign({}, mevcut, { tip: secilenTip, metin: metin, renk: secilenRenk })
                : yeniSticker(secilenTip, metin, secilenRenk);
              KT.kipKapat();
            }
          })
        )
      );

      KT.kipAc({
        ustlik: 'Sticker', baslik: mevcut ? 'Sticker\u0027ı düzenle' : 'Sayfaya sticker yapıştır',
        dar: true,
        altlik: 'Notunu yaz, boyunu ve rengini seç. Yapıştırdıktan sonra sürükleyerek yerleştirebilir, ' +
                'çift tıklayarak yeniden düzenleyebilirsin.',
        govde: govde,
        kapaninca: function () { coz(karar); }
      });
      onizle();
    });
  }

  KT.sticker = {
    BOYLAR: BOYLAR,
    RENKLER: RENKLER,
    sinir: sinir,
    EN_KUCUK: EN_KUCUK,
    puntoBul: puntoBul,
    yeniSticker: yeniSticker,
    yeniKutu: yeniKutu,
    katman: katman,
    pencere: pencere
  };

})(window.KT);
