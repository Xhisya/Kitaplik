/* ============================================================
   Kitaplık · yazma ekranı biçim çubuğu
   Sayfa bazında yazı tipi, punto, renk ve hizalama.
   Biçim sayfaya yazılır (kitap boyunca sürüklenir), böylece
   okuma ekranı da aynı görünümü kurabilir.
   ============================================================ */
window.KT = window.KT || {};

(function (KT) {
  'use strict';

  var el = KT.el;

  /* Yerel yazı tipleri + Windows'ta hazır bulunanlar */
  var FONTLAR = [
    { ad: 'Kitap',     yigin: "'Fraunces', Georgia, serif" },
    { ad: 'Klasik',    yigin: "Georgia, 'Times New Roman', serif" },
    { ad: 'Modern',    yigin: "'Jost', 'Segoe UI', sans-serif" },
    { ad: 'Sade',      yigin: "'Segoe UI', system-ui, sans-serif" },
    { ad: 'Daktilo',   yigin: "'Courier New', ui-monospace, monospace" },
    { ad: 'El yazısı', yigin: "'Ink Free', 'Segoe Script', 'Bradley Hand', cursive" }
  ];

  var RENKLER = [
    { ad: 'Mürekkep',  kod: '#2A2D4B' },
    { ad: 'Kömür',     kod: '#1F1F1F' },
    { ad: 'Sepya',     kod: '#5B4632' },
    { ad: 'Şarap',     kod: '#7A2E3A' },
    { ad: 'Orman',     kod: '#2F5142' },
    { ad: 'Deniz',     kod: '#274B6D' }
  ];

  var HIZALAR = [
    { ad: 'Sola', kod: 'left',    im: 'M4 6h16M4 11h11M4 16h16M4 21h9' },
    { ad: 'İki yana', kod: 'justify', im: 'M4 6h16M4 11h16M4 16h16M4 21h16' },
    { ad: 'Ortaya', kod: 'center',  im: 'M4 6h16M7 11h10M4 16h16M8 21h8' }
  ];

  var VARSAYILAN = { font: 0, punto: 1, renk: '#2A2D4B', hiza: 'justify' };

  function duzelt(b) {
    var y = {};
    y.font = (b && typeof b.font === 'number' && FONTLAR[b.font]) ? b.font : VARSAYILAN.font;
    y.punto = (b && b.punto >= 0.55 && b.punto <= 2.2) ? b.punto : VARSAYILAN.punto;
    y.renk = (b && /^#[0-9a-f]{6}$/i.test(b.renk)) ? b.renk : VARSAYILAN.renk;
    y.hiza = (b && /^(left|justify|center)$/.test(b.hiza)) ? b.hiza : VARSAYILAN.hiza;
    return y;
  }

  /* ============================================================
     Seçime renk verme
     Sayfa metni düz metin olarak durur; renkli parçalar ayrı bir dizide
     karakter aralığı olarak tutulur: [{b: başlangıç, s: son, renk}].
     Böylece metin biçimi hiç değişmiyor — taşma aktarımı, kelime sayımı,
     arama gibi her şey düz metin üzerinde çalışmayı sürdürüyor.
     ============================================================ */

  /** Aralıkları sıralar, çakışanları kırpar, komşu aynı renkleri birleştirir. */
  function araliklariDuzenle(liste) {
    var a = (liste || [])
      .filter(function (r) { return r && r.s > r.b && /^#[0-9a-f]{6}$/i.test(r.renk); })
      .sort(function (x, y) { return x.b - y.b; });
    var sonuc = [];
    a.forEach(function (r) {
      var son = sonuc[sonuc.length - 1];
      if (son && r.b <= son.s) {
        if (son.renk.toLowerCase() === r.renk.toLowerCase()) { son.s = Math.max(son.s, r.s); return; }
        r = { b: Math.max(r.b, son.s), s: r.s, renk: r.renk };
        if (r.s <= r.b) return;
      }
      sonuc.push({ b: r.b, s: r.s, renk: r.renk });
    });
    return sonuc;
  }

  /** Yeni bir renkli aralık ekler; kesişenleri bu yeni aralığa göre kırpar. */
  function aralikEkle(liste, b, s, renk) {
    if (s <= b) return (liste || []).slice();
    var yeni = [];
    (liste || []).forEach(function (r) {
      if (r.s <= b || r.b >= s) { yeni.push(r); return; }   /* kesişmiyor */
      if (r.b < b) yeni.push({ b: r.b, s: b, renk: r.renk });
      if (r.s > s) yeni.push({ b: s, s: r.s, renk: r.renk });
    });
    yeni.push({ b: b, s: s, renk: renk });
    return araliklariDuzenle(yeni);
  }

  /** Metin düzenlenince aralıkları kaydırır. */
  function araliklariKaydir(liste, bas, silinen, eklenen) {
    var fark = eklenen - silinen;
    var bitis = bas + silinen;
    var yeni = [];
    (liste || []).forEach(function (r) {
      var b = r.b, s = r.s;
      b = b <= bas ? b : (b >= bitis ? b + fark : bas);
      s = s <= bas ? s : (s >= bitis ? s + fark : bas);
      if (s > b) yeni.push({ b: b, s: s, renk: r.renk });
    });
    return araliklariDuzenle(yeni);
  }

  /** Metni renk parçalarına böler: [{yazi, renk|null}] */
  function parcala(metin, liste) {
    var m = metin || '';
    var a = araliklariDuzenle(liste);
    if (!a.length) return [{ yazi: m, renk: null }];
    var parcalar = [], yer = 0;
    a.forEach(function (r) {
      var b = Math.max(0, Math.min(m.length, r.b));
      var s = Math.max(0, Math.min(m.length, r.s));
      if (s <= b) return;
      if (b > yer) parcalar.push({ yazi: m.slice(yer, b), renk: null });
      parcalar.push({ yazi: m.slice(b, s), renk: r.renk });
      yer = s;
    });
    if (yer < m.length) parcalar.push({ yazi: m.slice(yer), renk: null });
    return parcalar;
  }

  /* Renk değerleri artık sunucudan da gelebiliyor (hesap eşitlemesi).
     Kendi ürettiğimiz biçim dışındaki hiçbir dize satır içi stile
     yazılmaz — CSS enjeksiyonuna kapı bırakmamak için. */
  var RENK_KALIBI = /^#[0-9a-fA-F]{3,8}$|^rgba?\([\d\s.,%]+\)$/;
  function guvenliRenk(r) {
    return (typeof r === 'string' && RENK_KALIBI.test(r.trim())) ? r.trim() : null;
  }

  /** Renk parçalarını bir öğeye döker (okuma ve yazma ekranı ortak kullanır). */
  function parcalariDok(kutu, metin, liste) {
    kutu.replaceChildren();
    parcala(metin, liste).forEach(function (p) {
      var renk = guvenliRenk(p.renk);
      if (renk) {
        kutu.appendChild(el('span', { sinif: 'boya', stil: 'color:' + renk, metin: p.yazi }));
      } else {
        kutu.appendChild(document.createTextNode(p.yazi));
      }
    });
  }

  /**
   * Biçimi bir öğeye uygular (yazma alanı ya da okuma sayfası).
   * @param {boolean} renksiz true ise renk satır içi yazılmaz, değişkene konur —
   *   böylece okuma ışığı (gece/sıcak) temaları rengi devirebilir.
   */
  function uygula(oge, bicim, renksiz) {
    if (!oge) return;
    var b = duzelt(bicim);
    oge.style.fontFamily = FONTLAR[b.font].yigin;
    oge.style.textAlign = b.hiza;
    oge.style.setProperty('--bicim-punto', b.punto);
    if (renksiz) {
      oge.style.removeProperty('color');
      oge.style.setProperty('--yazi-renk', b.renk);
    } else {
      oge.style.color = b.renk;
    }
  }

  /**
   * Biçim çubuğunu kurar.
   * @param {Object} ayar {al: ()=>bicim, degisti: (bicim)=>void, hepsine: ()=>void, resim: ()=>void}
   */
  function cubuk(ayar) {
    var kok = el('div', { sinif: 'bicim-cubugu' });

    /* --- yazı tipi --- */
    var fontSec = el('select', { sinif: 'bicim-sec', 'aria-label': 'Yazı tipi' });
    FONTLAR.forEach(function (f, i) {
      fontSec.appendChild(el('option', { value: String(i), metin: f.ad, stil: 'font-family:' + f.yigin }));
    });
    fontSec.addEventListener('change', function () {
      var b = ayar.al(); b.font = parseInt(fontSec.value, 10); ayar.degisti(b);
    });
    kok.appendChild(el('label', { sinif: 'bicim-oge' },
      el('span', { sinif: 'bicim-oge__ad', metin: 'Yazı' }), fontSec));

    /* --- punto --- */
    var puntoYazi = el('span', { sinif: 'bicim-punto', metin: '%100' });
    function puntoDegis(carpan) {
      var b = ayar.al();
      b.punto = Math.max(0.55, Math.min(2.2, Math.round(b.punto * carpan * 100) / 100));
      ayar.degisti(b);
    }
    kok.appendChild(el('div', { sinif: 'bicim-oge' },
      el('span', { sinif: 'bicim-oge__ad', metin: 'Punto' }),
      el('div', { sinif: 'bicim-adim' },
        el('button', { type: 'button', sinif: 'ikon-dugme ikon-dugme--mini', 'aria-label': 'Küçült',
          html: KT.simge('eksi'), onclick: function () { puntoDegis(1 / 1.1); } }),
        puntoYazi,
        el('button', { type: 'button', sinif: 'ikon-dugme ikon-dugme--mini', 'aria-label': 'Büyült',
          html: KT.simge('arti'), onclick: function () { puntoDegis(1.1); } })
      )));

    /* --- renk --- */
    var renkSatiri = el('div', { sinif: 'bicim-renkler' });
    RENKLER.forEach(function (r) {
      renkSatiri.appendChild(el('button', {
        type: 'button', 'data-renk': r.kod, title: r.ad, 'aria-label': r.ad,
        stil: 'background:' + r.kod,
        onclick: function () { ayar.renkSecildi(r.kod); }
      }));
    });
    var ozelRenk = el('input', { type: 'color', sinif: 'bicim-ozelrenk', 'aria-label': 'Özel renk' });
    ozelRenk.addEventListener('input', function () { ayar.renkSecildi(ozelRenk.value); });
    renkSatiri.appendChild(ozelRenk);
    kok.appendChild(el('div', { sinif: 'bicim-oge' },
      el('span', { sinif: 'bicim-oge__ad', metin: 'Renk' }), renkSatiri));

    /* --- hizalama --- */
    var hizaSatiri = el('div', { sinif: 'bicim-hiza' });
    HIZALAR.forEach(function (h) {
      hizaSatiri.appendChild(el('button', {
        type: 'button', 'data-hiza': h.kod, title: h.ad, 'aria-label': h.ad,
        sinif: 'ikon-dugme ikon-dugme--mini',
        html: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><path d="' + h.im + '"/></svg>',
        onclick: function () { var b = ayar.al(); b.hiza = h.kod; ayar.degisti(b); }
      }));
    });
    kok.appendChild(el('div', { sinif: 'bicim-oge' },
      el('span', { sinif: 'bicim-oge__ad', metin: 'Hiza' }), hizaSatiri));

    /* --- resim ve tümüne uygula --- */
    kok.appendChild(el('div', { sinif: 'bicim-oge bicim-oge--sag' },
      el('button', {
        type: 'button', sinif: 'dugme dugme--kucuk', html: KT.simge('resim') + ' Resim ekle',
        onclick: function () { ayar.resim(); }
      }),
      el('button', {
        type: 'button', sinif: 'dugme dugme--kucuk dugme--hayalet', metin: 'Tüm sayfalara',
        title: 'Bu biçimi kitabın bütün sayfalarına uygula',
        onclick: function () { ayar.hepsine(); }
      })
    ));

    /* dışarıdan durum yansıtma */
    kok.tazele = function (bicim) {
      var b = duzelt(bicim);
      fontSec.value = String(b.font);
      puntoYazi.textContent = '%' + Math.round(b.punto * 100);
      ozelRenk.value = b.renk;
      KT.$$('[data-renk]', renkSatiri).forEach(function (d) {
        d.setAttribute('aria-pressed', String(d.dataset.renk.toLowerCase() === b.renk.toLowerCase()));
      });
      KT.$$('[data-hiza]', hizaSatiri).forEach(function (d) {
        d.setAttribute('aria-pressed', String(d.dataset.hiza === b.hiza));
      });
    };
    return kok;
  }

  KT.bicim = {
    FONTLAR: FONTLAR,
    araliklariDuzenle: araliklariDuzenle,
    aralikEkle: aralikEkle,
    araliklariKaydir: araliklariKaydir,
    parcala: parcala,
    parcalariDok: parcalariDok,
    VARSAYILAN: VARSAYILAN,
    duzelt: duzelt,
    uygula: uygula,
    cubuk: cubuk
  };

})(window.KT);
