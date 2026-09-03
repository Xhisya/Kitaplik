/* ============================================================
   Kitaplık · kitap grupları
   ------------------------------------------------------------
   Grup, adlandırılmış bir kitap kümesidir: rafta tek bir kare
   olarak görünür, açılınca içindeki kitaplar dizilir.

   Üyelik GRUBUN üstünde durur (`grup.kitaplar = [kitapId]`),
   kitabın üstünde değil. Sebebi somut: js/senk.js sunucudan gelen
   kitabı alan alan sıfırdan kuruyor; kitaba yazılan bir `grup`
   alanı ilk eşitlemede sessizce silinirdi.

   Bir kitap aynı anda yalnız bir gruba girer.
   ============================================================ */
window.KT = window.KT || {};

(function (KT) {
  'use strict';

  var $ = KT.$, el = KT.el;

  /* Grup karesinin zemini için doygun tonlar — raf ızgarasının diliyle aynı. */
  var RENKLER = [
    { ad: 'Mor',      kod: '#6B2E8F' },
    { ad: 'Turuncu',  kod: '#C8501A' },
    { ad: 'Kızıl',    kod: '#9B1B22' },
    { ad: 'Lacivert', kod: '#2B2F9E' },
    { ad: 'Zümrüt',   kod: '#0C6E63' },
    { ad: 'Bordo',    kod: '#7A1338' },
    { ad: 'Petrol',   kod: '#12557A' },
    { ad: 'Zeytin',   kod: '#4F6B1E' }
  ];

  var EN_UZUN_AD = 42;

  function yeniKimlik() {
    return 'g' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  }

  /** Kitabın hangi grupta olduğunu döndürür (yoksa null). */
  function grubunu(gruplar, kitapId) {
    for (var i = 0; i < (gruplar || []).length; i++) {
      if ((gruplar[i].kitaplar || []).indexOf(kitapId) >= 0) return gruplar[i];
    }
    return null;
  }

  /** Herhangi bir gruba girmemiş kitaplar. */
  function serbestler(kitaplar, gruplar) {
    var uye = {};
    (gruplar || []).forEach(function (g) {
      (g.kitaplar || []).forEach(function (id) { uye[id] = true; });
    });
    return (kitaplar || []).filter(function (k) { return !uye[k.id]; });
  }

  /**
   * Grup kur / düzenle penceresi.
   * @param {Object|null} mevcut düzenlenecek grup; yoksa yeni kurulur
   * @param {Array} kitaplar kitaplığın tamamı
   * @param {Array} gruplar  var olan gruplar (başka grubun kitabı işaretlenmesin)
   * @returns {Promise<Object|null>} kaydedilen grup, silindiyse {sil:true}, vazgeçilirse null
   */
  function pencere(mevcut, kitaplar, gruplar) {
    return new Promise(function (coz) {
      var karar = null;
      var secilen = {};
      (mevcut && mevcut.kitaplar || []).forEach(function (id) { secilen[id] = true; });
      var renk = (mevcut && mevcut.renk) || RENKLER[Math.floor(Math.random() * RENKLER.length)].kod;

      var adGirdi = el('input', {
        sinif: 'girdi', type: 'text', maxlength: String(EN_UZUN_AD),
        placeholder: 'Örneğin: Rus klasikleri'
      });
      adGirdi.value = (mevcut && mevcut.ad) || '';

      /* --- renk --- */
      var renkSatiri = el('div', { sinif: 'bicim-renkler' });
      function renkleriTazele() {
        KT.$$('button', renkSatiri).forEach(function (d) {
          d.setAttribute('aria-pressed', String((d.dataset.renk || '').toLowerCase() === renk.toLowerCase()));
        });
      }
      RENKLER.forEach(function (r) {
        renkSatiri.appendChild(el('button', {
          type: 'button', 'data-renk': r.kod, title: r.ad, 'aria-label': r.ad,
          stil: 'background:' + r.kod,
          onclick: function () { renk = r.kod; renkleriTazele(); }
        }));
      });
      var ozelRenk = el('input', {
        type: 'color', sinif: 'bicim-ozelrenk', 'aria-label': 'Özel grup rengi', value: renk
      });
      ozelRenk.addEventListener('input', function () { renk = ozelRenk.value; renkleriTazele(); });
      renkSatiri.appendChild(ozelRenk);

      /* --- kitap listesi ---
         Başka bir grubun kitabı da seçilebilir; onaylanınca eski grubundan
         çıkar (bir kitap tek gruba girer). Bu yüzden nereden geldiği yazılır. */
      var sayac = el('span', { sinif: 'grup-sec__sayi' });
      var liste = el('div', { sinif: 'grup-sec' });

      function sayaciTazele() {
        var n = Object.keys(secilen).filter(function (k) { return secilen[k]; }).length;
        sayac.textContent = n ? n + ' kitap seçildi' : 'Henüz kitap seçilmedi';
      }

      (kitaplar || []).forEach(function (k) {
        var baskaGrup = grubunu(gruplar, k.id);
        if (mevcut && baskaGrup && baskaGrup.id === mevcut.id) baskaGrup = null;

        var kutu = el('input', { type: 'checkbox' });
        kutu.checked = !!secilen[k.id];
        kutu.addEventListener('change', function () {
          secilen[k.id] = kutu.checked;
          sayaciTazele();
        });

        liste.appendChild(el('label', { sinif: 'grup-sec__satir' },
          kutu,
          el('span', { sinif: 'grup-sec__im', stil: 'background:' + KT.kitap3d.renkSec(k) }),
          el('span', { sinif: 'grup-sec__ad' },
            el('strong', { metin: k.ad || 'Adsız Kitap' }),
            el('small', { metin: k.yazar || 'Bilinmeyen Yazar' })
          ),
          baskaGrup ? el('span', { sinif: 'grup-sec__uyari', metin: baskaGrup.ad }) : null
        ));
      });

      if (!(kitaplar || []).length) {
        liste.appendChild(el('p', { sinif: 'grup-sec__bos',
          metin: 'Kitaplığında henüz kitap yok. Önce bir kitap ekle, sonra gruplayabilirsin.' }));
      }
      sayaciTazele();

      var govde = el('div', null,
        el('label', { sinif: 'alan' },
          el('span', { sinif: 'alan__etiket', metin: 'Grup adı' }), adGirdi),
        el('div', { sinif: 'ayar-satiri' },
          el('div', null,
            el('div', { sinif: 'ayar-satiri__ad', metin: 'Kare rengi' }),
            el('div', { sinif: 'ayar-satiri__alt', metin: 'Grubun rafta göründüğü karenin zemini.' })
          ),
          renkSatiri),
        el('div', { sinif: 'grup-sec__baslik' },
          el('span', { metin: 'Kitaplar' }), sayac),
        liste,
        el('div', { sinif: 'detay__dugmeler', stil: 'margin-top:18px' },
          mevcut ? el('button', {
            sinif: 'dugme dugme--hayalet dugme--tehlike', metin: 'Grubu dağıt',
            title: 'Grup silinir; kitaplar kitaplıkta kalır',
            onclick: function () {
              KT.onay('“' + (mevcut.ad || 'Grup') + '” dağıtılsın mı?',
                'Yalnız grup silinir. İçindeki kitapların hiçbiri silinmez, ' +
                'tek tek kitaplıkta görünmeye devam eder.', 'Dağıt', true)
                .then(function (evet) {
                  if (!evet) return;
                  karar = { sil: true, id: mevcut.id };
                  KT.kipKapat();
                });
            }
          }) : null,
          el('button', { sinif: 'dugme dugme--hayalet', metin: 'Vazgeç',
            onclick: function () { KT.kipKapat(); } }),
          el('button', {
            sinif: 'dugme dugme--birincil', metin: mevcut ? 'Kaydet' : 'Grubu oluştur',
            onclick: function () {
              var ad = adGirdi.value.trim();
              if (!ad) { KT.bildir('Gruba bir ad ver.', 'hata'); adGirdi.focus(); return; }
              var uyeler = (kitaplar || [])
                .filter(function (k) { return secilen[k.id]; })
                .map(function (k) { return k.id; });
              if (!uyeler.length) { KT.bildir('En az bir kitap seç.', 'hata'); return; }
              karar = {
                id: (mevcut && mevcut.id) || yeniKimlik(),
                ad: KT.kisalt(ad, EN_UZUN_AD),
                renk: renk,
                kitaplar: uyeler,
                sira: (mevcut && mevcut.sira) || 0,
                olusturma: (mevcut && mevcut.olusturma) || Date.now()
              };
              KT.kipKapat();
            }
          })
        )
      );

      KT.kipAc({
        ustlik: 'Kitaplık',
        baslik: mevcut ? 'Grubu düzenle' : 'Yeni grup',
        govde: govde,
        kapaninca: function () { coz(karar); }
      });

      renkleriTazele();
      setTimeout(function () { adGirdi.focus(); }, 80);
    });
  }

  /**
   * Pencereyi açar ve kararı depoya yazar.
   * @returns {Promise<boolean>} bir şey değiştiyse true
   */
  function duzenle(grupId) {
    return Promise.all([KT.depo.tumKitaplar(), KT.depo.gruplar()])
      .then(function (ikisi) {
        var kitaplar = ikisi[0], gruplar = ikisi[1];
        var mevcut = grupId ? gruplar.filter(function (g) { return g.id === grupId; })[0] : null;
        return pencere(mevcut || null, kitaplar, gruplar).then(function (karar) {
          if (!karar) return false;

          if (karar.sil) {
            return KT.depo.grupSil(karar.id).then(function () {
              KT.bildir('Grup dağıtıldı; kitaplar kitaplıkta duruyor.');
              return true;
            });
          }

          /* Bir kitap tek gruba girer: seçilenler eski gruplarından düşürülür. */
          var temizlik = gruplar
            .filter(function (g) { return g.id !== karar.id; })
            .map(function (g) {
              var kalan = (g.kitaplar || []).filter(function (id) {
                return karar.kitaplar.indexOf(id) < 0;
              });
              if (kalan.length === (g.kitaplar || []).length) return null;
              if (!kalan.length) return KT.depo.grupSil(g.id);
              g.kitaplar = kalan;
              return KT.depo.grupYaz(g);
            })
            .filter(Boolean);

          return Promise.all(temizlik)
            .then(function () { return KT.depo.grupYaz(karar); })
            .then(function () {
              KT.bildir('“' + karar.ad + '” kaydedildi (' + karar.kitaplar.length + ' kitap).');
              return true;
            });
        });
      });
  }

  KT.grup = {
    RENKLER: RENKLER,
    grubunu: grubunu,
    serbestler: serbestler,
    duzenle: duzenle,
    pencere: pencere
  };

})(window.KT);
