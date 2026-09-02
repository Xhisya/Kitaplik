/* ============================================================
   Kitaplık · tema, okuma ışığı ve ayarlar penceresi
   Tercihler localStorage'da tutulur; tema <html data-tema>,
   okuma ışığı <html data-isik> üzerinden uygulanır.
   ============================================================ */
window.KT = window.KT || {};

(function (KT) {
  'use strict';

  var el = KT.el;
  var ANAHTAR = 'kitaplik.ayar';

  var TEMALAR = [
    { kod: 'gece',  ad: 'Gece Laciverti', zemin: '#282B4A', on: '#EEEBDA', vurgu: '#C6A15B' },
    { kod: 'sarap', ad: 'Şarap',          zemin: '#3E1F27', on: '#F0E4D8', vurgu: '#D2A24B' },
    { kod: 'orman', ad: 'Orman',          zemin: '#1D362C', on: '#E7EEE4', vurgu: '#C0A052' },
    { kod: 'mor',   ad: 'Mürekkep Moru',  zemin: '#2D1E45', on: '#ECE5F4', vurgu: '#D6A94E' },
    { kod: 'komur', ad: 'Kömür',          zemin: '#262626', on: '#EDE9E1', vurgu: '#C98A4B' },
    { kod: 'kagit', ad: 'Kâğıt',          zemin: '#EEEBDA', on: '#282B4A', vurgu: '#8A6420' }
  ];

  var ISIKLAR = [
    { kod: 'yok',   ad: 'Işık kapalı',  ipucu: 'Okuma ışığı: kapalı' },
    { kod: 'sicak', ad: 'Sıcak ışık',   ipucu: 'Okuma ışığı: sıcak (akşam)' },
    { kod: 'gece',  ad: 'Gece kipi',    ipucu: 'Okuma ışığı: gece (koyu kâğıt)' }
  ];

  var ayar = {
    tema: 'gece',
    vurgu: '',        /* boş = temanın kendi vurgusu */
    isik: 'yok',
    hareket: true,    /* animasyonlar açık */
    bicimAcik: true,  /* yazma ekranındaki biçim paneli açık mı */
    sira: 'elle',     /* raf sıralaması: elle | ad | renk | boyut */
    rafKipi: 'raf',   /* raf (ahşap raflar) | vitrin (ön yüz dönük ızgara) */
    vitrinZemin: '',  /* boş = temanın zemini; yoksa serbest renk */
    yazac: {}         /* yazma ekranı: kitap başına kip/renk gibi tercihler */
  };

  /* ---------- kalıcılık ---------- */
  function oku() {
    try {
      var ham = localStorage.getItem(ANAHTAR);
      if (ham) {
        var v = JSON.parse(ham);
        Object.keys(ayar).forEach(function (a) {
          if (v[a] !== undefined) ayar[a] = v[a];
        });
      }
    } catch (h) {}
    return ayar;
  }

  function yaz() {
    try { localStorage.setItem(ANAHTAR, JSON.stringify(ayar)); } catch (h) {}
  }

  /* ---------- uygulama ---------- */
  function onalti(hex) {
    var h = String(hex || '').replace('#', '');
    if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
    if (!/^[0-9a-f]{6}$/i.test(h)) return null;
    return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
  }

  function uygula() {
    var k = document.documentElement;
    k.dataset.tema = ayar.tema;
    k.dataset.isik = ayar.isik;
    if (ayar.hareket) k.removeAttribute('data-motion');
    else k.setAttribute('data-motion', 'off');

    /* özel vurgu rengi */
    var r = ayar.vurgu ? onalti(ayar.vurgu) : null;
    if (r) {
      k.style.setProperty('--pirinc', ayar.vurgu);
      k.style.setProperty('--pirinc-rgb', r.join(', '));
      /* açık ton: beyaza doğru %35 */
      var a = r.map(function (v) { return Math.round(v + (255 - v) * 0.35); });
      k.style.setProperty('--pirinc-acik',
        '#' + a.map(function (v) { return ('0' + v.toString(16)).slice(-2); }).join(''));
    } else {
      k.style.removeProperty('--pirinc');
      k.style.removeProperty('--pirinc-rgb');
      k.style.removeProperty('--pirinc-acik');
    }
  }

  function ayarla(alan, deger) {
    ayar[alan] = deger;
    uygula();
    yaz();
  }

  /* ---------- okuma ışığı düğmesi ---------- */
  function isigiCevir() {
    var sira = ISIKLAR.map(function (i) { return i.kod; });
    var yeni = sira[(sira.indexOf(ayar.isik) + 1) % sira.length];
    ayarla('isik', yeni);
    isikDugmeleriniTazele();
    KT.bildir(ISIKLAR.filter(function (i) { return i.kod === yeni; })[0].ipucu);
  }

  function isikDugmeleriniTazele() {
    var bilgi = ISIKLAR.filter(function (i) { return i.kod === ayar.isik; })[0];
    KT.$$('[data-isik-dugme]').forEach(function (d) {
      d.setAttribute('aria-label', bilgi.ipucu);
      d.setAttribute('title', bilgi.ipucu);
      d.classList.toggle('etkin', ayar.isik !== 'yok');
      var kullan = KT.$('use', d);
      if (kullan) kullan.setAttribute('href', ayar.isik === 'gece' ? '#i-ay' : '#i-lamba');
    });
  }

  /* ---------- ayarlar penceresi ---------- */
  /** Vitrin zemini için temanın kendi zemin rengi. */
  function zeminVarsayilani() {
    var t = TEMALAR.filter(function (x) { return x.kod === ayar.tema; })[0];
    return (t && t.zemin) || '#282B4A';
  }

  function pencere() {
    var govde = el('div');

    /* --- tema --- */
    govde.appendChild(el('span', { sinif: 'alan__etiket', metin: 'Arayüz rengi' }));
    var liste = el('div', { sinif: 'tema-listesi', stil: 'margin-bottom:26px' });
    TEMALAR.forEach(function (t) {
      var d = el('button', {
        sinif: 'tema-ogesi', type: 'button',
        'aria-pressed': String(ayar.tema === t.kod),
        title: t.ad,
        onclick: function () {
          ayarla('tema', t.kod);
          KT.$$('.tema-ogesi', liste).forEach(function (b) {
            b.setAttribute('aria-pressed', String(b === d));
          });
        }
      },
        el('span', {
          sinif: 'tema-ogesi__ornek',
          stil: 'background:' + t.zemin + ';color:' + t.on
        },
          el('i'), el('i'), el('i'), el('i')
        ),
        el('span', { sinif: 'tema-ogesi__nokta', stil: 'background:' + t.vurgu }),
        el('span', { sinif: 'tema-ogesi__ad', metin: t.ad })
      );
      liste.appendChild(d);
    });
    govde.appendChild(liste);

    /* --- vurgu rengi --- */
    var renkGirdi = el('input', {
      type: 'color', value: ayar.vurgu || TEMALAR.filter(function (t) { return t.kod === ayar.tema; })[0].vurgu,
      'aria-label': 'Vurgu rengi'
    });
    renkGirdi.addEventListener('input', function () { ayarla('vurgu', renkGirdi.value); });
    var vurguSatiri = el('div', { sinif: 'ayar-satiri' },
      el('div', null,
        el('div', { sinif: 'ayar-satiri__ad', metin: 'Vurgu rengi' }),
        el('div', { sinif: 'ayar-satiri__alt', metin: 'Başlık altı yazılar, seçili durumlar ve ince çizgiler.' })
      ),
      el('div', { sinif: 'vurgu-secim' },
        renkGirdi,
        el('button', {
          sinif: 'dugme dugme--kucuk dugme--hayalet', metin: 'Temanınki',
          onclick: function () {
            ayarla('vurgu', '');
            renkGirdi.value = TEMALAR.filter(function (t) { return t.kod === ayar.tema; })[0].vurgu;
          }
        })
      )
    );
    govde.appendChild(vurguSatiri);

    /* --- raf görünümü --- */
    var kipSecim = el('div', { sinif: 'secim', stil: 'max-width:330px' });
    [{ kod: 'raf', ad: 'Ahşap raf' }, { kod: 'vitrin', ad: 'Vitrin' }].forEach(function (k) {
      kipSecim.appendChild(el('button', {
        type: 'button', sinif: 'secim__ogesi', metin: k.ad,
        'aria-pressed': String(ayar.rafKipi === k.kod),
        onclick: function () {
          ayarla('rafKipi', k.kod);
          KT.$$('.secim__ogesi', kipSecim).forEach(function (b) {
            b.setAttribute('aria-pressed', String(b.textContent === k.ad));
          });
          zeminSatiri.style.display = ayar.rafKipi === 'vitrin' ? '' : 'none';
          if (KT.raf && KT.raf.yenile) KT.raf.yenile();
        }
      }));
    });
    govde.appendChild(el('div', { sinif: 'ayar-satiri' },
      el('div', null,
        el('div', { sinif: 'ayar-satiri__ad', metin: 'Raf görünümü' }),
        el('div', { sinif: 'ayar-satiri__alt', metin:
          'Ahşap rafta kitaplar sırtları dönük dizilir. Vitrinde ön kapaklar öne bakar; ' +
          'kitabı çevirebilir, bıraktığında kendi kendine ön yüzüne döner.' })
      ),
      kipSecim
    ));

    /* --- vitrin zemini (yalnız vitrin kipinde) --- */
    var zeminGirdi = el('input', {
      type: 'color', value: ayar.vitrinZemin || zeminVarsayilani(),
      'aria-label': 'Vitrin arka plan rengi'
    });
    zeminGirdi.addEventListener('input', function () {
      ayarla('vitrinZemin', zeminGirdi.value);
      if (KT.raf && KT.raf.yenile) KT.raf.yenile();
    });
    var zeminSatiri = el('div', { sinif: 'ayar-satiri' },
      el('div', null,
        el('div', { sinif: 'ayar-satiri__ad', metin: 'Vitrin arka planı' }),
        el('div', { sinif: 'ayar-satiri__alt', metin: 'Kitapların arkasındaki duvarın rengi.' })
      ),
      el('div', { sinif: 'vurgu-secim' },
        zeminGirdi,
        el('button', {
          sinif: 'dugme dugme--kucuk dugme--hayalet', metin: 'Temanınki',
          onclick: function () {
            ayarla('vitrinZemin', '');
            zeminGirdi.value = zeminVarsayilani();
            if (KT.raf && KT.raf.yenile) KT.raf.yenile();
          }
        })
      )
    );
    zeminSatiri.style.display = ayar.rafKipi === 'vitrin' ? '' : 'none';
    govde.appendChild(zeminSatiri);

    /* --- okuma ışığı --- */
    var isikSecim = el('div', { sinif: 'secim', stil: 'max-width:330px' });
    ISIKLAR.forEach(function (i) {
      isikSecim.appendChild(el('button', {
        type: 'button', sinif: 'secim__ogesi', metin: i.ad,
        'aria-pressed': String(ayar.isik === i.kod),
        onclick: function () {
          ayarla('isik', i.kod);
          isikDugmeleriniTazele();
          KT.$$('.secim__ogesi', isikSecim).forEach(function (b) {
            b.setAttribute('aria-pressed', String(b.textContent === i.ad));
          });
        }
      }));
    });
    govde.appendChild(el('div', { sinif: 'ayar-satiri' },
      el('div', null,
        el('div', { sinif: 'ayar-satiri__ad', metin: 'Okuma ışığı' }),
        el('div', { sinif: 'ayar-satiri__alt', metin: 'Sayfa kâğıdının rengini ve ortam ışığını değiştirir.' })
      ),
      isikSecim
    ));

    /* --- hareket --- */
    var anahtar = el('button', {
      sinif: 'anahtar', type: 'button',
      'aria-pressed': String(ayar.hareket),
      'aria-label': 'Animasyonlar',
      onclick: function () {
        ayarla('hareket', !ayar.hareket);
        anahtar.setAttribute('aria-pressed', String(ayar.hareket));
      }
    });
    govde.appendChild(el('div', { sinif: 'ayar-satiri' },
      el('div', null,
        el('div', { sinif: 'ayar-satiri__ad', metin: 'Animasyonlar' }),
        el('div', { sinif: 'ayar-satiri__alt', metin: 'Kapatınca geçişler ve süzülmeler durur; eski makinelerde akıcılık artar.' })
      ),
      anahtar
    ));

    /* --- iletişim --- */
    govde.appendChild(el('div', { sinif: 'ayar-satiri' },
      el('div', null,
        el('div', { sinif: 'ayar-satiri__ad', metin: 'İletişim' }),
        el('div', { sinif: 'ayar-satiri__alt', metin:
          'Bu site şu anda erken erişim durumundadır ve güncel olarak geliştirilmektedir. ' +
          'Bir hata veya tavsiye için kitaplikiletisim@hotmail.com adresinden bize ulaşabilirsiniz.' })
      ),
      el('a', {
        sinif: 'dugme dugme--kucuk dugme--hayalet',
        href: 'mailto:kitaplikiletisim@hotmail.com',
        metin: 'E-posta gönder'
      })
    ));

    /* --- depo --- */
    var depoSatiri = el('div', { sinif: 'ayar-satiri' },
      el('div', null,
        el('div', { sinif: 'ayar-satiri__ad', metin: 'Kitaplık alanı' }),
        el('div', { sinif: 'ayar-satiri__alt', id: 'depoBilgi', metin: 'hesaplanıyor…' })
      ),
      el('button', {
        sinif: 'dugme dugme--kucuk dugme--hayalet', metin: 'Varsayılana dön',
        onclick: function () {
          ayar.tema = 'gece'; ayar.vurgu = ''; ayar.isik = 'yok'; ayar.hareket = true;
          ayar.rafKipi = 'raf'; ayar.vitrinZemin = '';
          uygula(); yaz();
          KT.kipKapat();
          setTimeout(pencere, 260);
          isikDugmeleriniTazele();
        }
      })
    );
    govde.appendChild(depoSatiri);

    KT.kipAc({
      ustlik: 'Ayarlar',
      baslik: 'Görünüm',
      altlik: 'Seçtiklerin bu tarayıcıda saklanır.',
      dar: false,
      govde: govde
    });

    KT.depo.kullanim().then(function (k) {
      var e = KT.$('#depoBilgi');
      if (!e) return;
      var mb = (k.usage || 0) / 1048576;
      var toplam = (k.quota || 0) / 1048576;
      e.textContent = mb < 0.1
        ? 'Henüz yer kaplamıyor.'
        : mb.toFixed(1) + ' MB kullanılıyor' + (toplam ? ' · ' + Math.round(toplam) + ' MB ayrılmış' : '');
    }).catch(function () {});
  }

  KT.ayar = {
    oku: oku,
    uygula: uygula,
    ayarla: ayarla,
    pencere: pencere,
    isigiCevir: isigiCevir,
    isikDugmeleriniTazele: isikDugmeleriniTazele,
    deger: function () { return ayar; }
  };

  /* tema, ilk boyamadan önce uygulansın */
  oku();
  uygula();

})(window.KT);
