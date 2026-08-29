/* ============================================================
   Kitaplık · ortak arayüz yardımcıları
   ============================================================ */
window.KT = window.KT || {};

(function (KT) {
  'use strict';

  /* ---------- seçiciler ---------- */
  KT.$  = function (s, k) { return (k || document).querySelector(s); };
  KT.$$ = function (s, k) { return Array.prototype.slice.call((k || document).querySelectorAll(s)); };

  /* ---------- öğe kurucu ---------- */
  KT.el = function (etiket, ozellik) {
    var d = document.createElement(etiket);
    var o = ozellik || {};
    Object.keys(o).forEach(function (a) {
      var v = o[a];
      if (v === null || v === undefined || v === false) return;
      if (a === 'sinif') d.className = v;
      else if (a === 'metin') d.textContent = v;
      else if (a === 'html') d.innerHTML = v;
      else if (a === 'stil') d.setAttribute('style', v);
      else if (a === 'degisken') Object.keys(v).forEach(function (k) { d.style.setProperty(k, v[k]); });
      else if (a.slice(0, 2) === 'on') d.addEventListener(a.slice(2).toLowerCase(), v);
      else d.setAttribute(a, v);
    });
    for (var i = 2; i < arguments.length; i++) {
      var c = arguments[i];
      if (c === null || c === undefined || c === false) continue;
      if (Array.isArray(c)) c.forEach(function (x) { if (x) d.appendChild(x); });
      else d.appendChild(typeof c === 'string' ? document.createTextNode(c) : c);
    }
    return d;
  };

  KT.simge = function (ad, sinif) {
    return '<svg class="' + (sinif || '') + '" aria-hidden="true"><use href="#i-' + ad + '"/></svg>';
  };

  /* ---------- metin ---------- */
  KT.kacir = function (s) {
    return String(s === undefined || s === null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  };
  KT.kisalt = function (s, n) {
    s = String(s || '');
    return s.length > n ? s.slice(0, n - 1).trimEnd() + '…' : s;
  };
  KT.sayi = function (n) { return Number(n || 0).toLocaleString('tr-TR'); };
  KT.tarih = function (ts) {
    if (!ts) return '—';
    return new Date(ts).toLocaleDateString('tr-TR', { day: 'numeric', month: 'long', year: 'numeric' });
  };
  KT.buyukTR = function (s) { return String(s || '').toLocaleUpperCase('tr-TR'); };

  /* Türkçe sayı-ek uyumu için basit çoğul: "3 sayfa" zaten tekil kalır. */
  KT.sayfaSozu = function (n) { return KT.sayi(n) + ' sayfa'; };

  /* ---------- kimlik / karma ---------- */
  KT.kimlik = function () {
    return 'k' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  };
  KT.karma = function (s) {
    var h = 2166136261;
    s = String(s || '');
    for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = (h * 16777619) >>> 0; }
    return h >>> 0;
  };

  /* ---------- bildirim ---------- */
  KT.bildir = function (mesaj, tip) {
    var kap = KT.$('#bildirim');
    if (!kap) return;
    var d = KT.el('div', {
      sinif: 'bildiri' + (tip === 'hata' ? ' bildiri--hata' : ''),
      html: KT.simge(tip === 'hata' ? 'uyari' : 'onay') + '<span>' + KT.kacir(mesaj) + '</span>'
    });
    kap.appendChild(d);
    setTimeout(function () { d.remove(); }, 3600);
  };

  /* ---------- kip (modal) ---------- */
  var perde = null, acikKip = null, temizlikSaati = 0;

  function perdeyiKur() {
    perde = KT.$('#perde');
    perde.addEventListener('mousedown', function (e) {
      if (e.target === perde) KT.kipKapat();
    });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && perde.classList.contains('acik')) KT.kipKapat();
    });
  }

  /**
   * Kip açar.
   * @param {Object} ayar {baslik, ustlik, altlik, dar, govde:HTMLElement, kapaninca:fn}
   */
  KT.kipAc = function (ayar) {
    if (!perde) perdeyiKur();
    ayar = ayar || {};
    var kip = KT.el('div', { sinif: 'kip' + (ayar.dar ? ' kip--dar' : '') });

    kip.appendChild(KT.el('button', {
      sinif: 'ikon-dugme kip__kapat', 'aria-label': 'Kapat',
      html: KT.simge('kapat'), onclick: function () { KT.kipKapat(); }
    }));

    if (ayar.baslik) {
      var ust = KT.el('div', { sinif: 'kip__ust' });
      if (ayar.ustlik) ust.appendChild(KT.el('span', { sinif: 'uststart', metin: ayar.ustlik }));
      ust.appendChild(KT.el('h2', { sinif: 'kip__baslik', metin: ayar.baslik }));
      if (ayar.altlik) ust.appendChild(KT.el('p', { sinif: 'kip__alt', metin: ayar.altlik }));
      kip.appendChild(ust);
    }
    if (ayar.govde) kip.appendChild(ayar.govde);

    /* Kapanış temizliği beklemedeyse iptal: kip kapanıp hemen yenisi
       açıldığında (giriş → aktarım sorusu) içerik silinmesin. */
    if (temizlikSaati) { clearTimeout(temizlikSaati); temizlikSaati = 0; }
    perde.innerHTML = '';
    perde.appendChild(kip);
    perde.setAttribute('aria-hidden', 'false');
    document.documentElement.classList.add('kip-acik');
    requestAnimationFrame(function () { perde.classList.add('acik'); });
    acikKip = { kapaninca: ayar.kapaninca || null, kok: kip };
    return acikKip;
  };

  KT.kipKapat = function () {
    if (!perde || !perde.classList.contains('acik')) return;
    perde.classList.remove('acik');
    perde.setAttribute('aria-hidden', 'true');
    document.documentElement.classList.remove('kip-acik');
    var k = acikKip;
    acikKip = null;
    temizlikSaati = setTimeout(function () {
      if (!perde.classList.contains('acik')) perde.innerHTML = '';
    }, 420);
    if (k && k.kapaninca) k.kapaninca();
  };

  /* ---------- onay penceresi ---------- */
  KT.onay = function (baslik, mesaj, olumluEtiket, tehlikeli) {
    return new Promise(function (coz) {
      var karar = false;
      var govde = KT.el('div', { sinif: 'detay__dugmeler', stil: 'margin-top:24px' });
      var iptal = KT.el('button', {
        sinif: 'dugme dugme--hayalet', metin: 'Vazgeç',
        onclick: function () { KT.kipKapat(); }
      });
      var tamam = KT.el('button', {
        sinif: 'dugme ' + (tehlikeli ? 'dugme--tehlike' : 'dugme--birincil'),
        metin: olumluEtiket || 'Tamam',
        onclick: function () { karar = true; KT.kipKapat(); }
      });
      govde.appendChild(iptal);
      govde.appendChild(tamam);
      KT.kipAc({
        baslik: baslik, altlik: mesaj, dar: true, govde: govde,
        kapaninca: function () { coz(karar); }
      });
      setTimeout(function () { tamam.focus(); }, 60);
    });
  };

  /* ---------- dosya seçimi ---------- */
  KT.dosyaSec = function (kabul) {
    return new Promise(function (coz) {
      var g = KT.el('input', { type: 'file', accept: kabul || '', stil: 'display:none' });
      document.body.appendChild(g);
      g.addEventListener('change', function () {
        var d = g.files && g.files[0] ? g.files[0] : null;
        g.remove();
        coz(d);
      });
      g.click();
    });
  };

  /* ---------- görsel yardımcıları ---------- */
  KT.blobUrl = function (blob) { return blob ? URL.createObjectURL(blob) : null; };

  /** Bir görseli en fazla `enBuyuk` piksele indirip JPEG blob döndürür. */
  KT.resimKucult = function (kaynak, enBuyuk, kalite) {
    return new Promise(function (coz, red) {
      var url = typeof kaynak === 'string' ? kaynak : URL.createObjectURL(kaynak);
      var im = new Image();
      im.onload = function () {
        var o = Math.min(1, enBuyuk / Math.max(im.width, im.height));
        var g = document.createElement('canvas');
        g.width = Math.round(im.width * o);
        g.height = Math.round(im.height * o);
        var c = g.getContext('2d');
        c.drawImage(im, 0, 0, g.width, g.height);
        if (typeof kaynak !== 'string') URL.revokeObjectURL(url);
        g.toBlob(function (b) { b ? coz(b) : red(new Error('Görsel dönüştürülemedi')); },
                 'image/jpeg', kalite || 0.86);
      };
      im.onerror = function () {
        if (typeof kaynak !== 'string') URL.revokeObjectURL(url);
        red(new Error('Görsel okunamadı'));
      };
      im.src = url;
    });
  };

  /* ---------- görsel çözümleme ---------- */

  /**
   * Bir görselin baskın rengini bulur.
   * Piksel ortalaması almak yerine kaba nicemleme (4×4×4 = 64 kova) yapılır:
   * beyaz zeminli bir kapak sayfasında ortalama her zaman kirli griye kaçar,
   * en dolu kova ise kapağın gerçekten "hangi renk" olduğunu verir.
   * @param {HTMLCanvasElement|HTMLImageElement} kaynak
   * @returns {string} #rrggbb
   */
  KT.baskinRenkTuvalden = function (kaynak) {
    var enBoy = kaynak.naturalWidth || kaynak.width;
    var boyBoy = kaynak.naturalHeight || kaynak.height;
    if (!enBoy || !boyBoy) return '#2E3254';

    var n = 32;
    var g = document.createElement('canvas');
    g.width = n;
    g.height = Math.max(1, Math.round(n * boyBoy / enBoy));
    var c = g.getContext('2d', { willReadFrequently: true });
    try {
      c.drawImage(kaynak, 0, 0, g.width, g.height);
      var v = c.getImageData(0, 0, g.width, g.height).data;
    } catch (h) { return '#2E3254'; }

    var kovalar = {};
    var i, r, y, m, anahtar, en = null, enAdet = 0;
    for (i = 0; i < v.length; i += 4) {
      if (v[i + 3] < 128) continue;
      r = v[i] >> 6; y = v[i + 1] >> 6; m = v[i + 2] >> 6;      /* 4'er kademe */
      anahtar = (r << 4) | (y << 2) | m;
      var k = kovalar[anahtar] || (kovalar[anahtar] = { n: 0, r: 0, g: 0, b: 0 });
      k.n++; k.r += v[i]; k.g += v[i + 1]; k.b += v[i + 2];
    }
    Object.keys(kovalar).forEach(function (a) {
      if (kovalar[a].n > enAdet) { enAdet = kovalar[a].n; en = kovalar[a]; }
    });
    if (!en) return '#2E3254';

    var onalti = function (x) { return ('0' + Math.round(x / en.n).toString(16)).slice(-2); };
    return '#' + onalti(en.r) + onalti(en.g) + onalti(en.b);
  };

  /** Blob / dosya için baskın rengi ve en-boy oranını döndürür. */
  KT.gorselAnalizi = function (kaynak) {
    return new Promise(function (coz) {
      var url = typeof kaynak === 'string' ? kaynak : URL.createObjectURL(kaynak);
      var im = new Image();
      im.onload = function () {
        var sonuc = { renk: KT.baskinRenkTuvalden(im), oran: im.naturalWidth / im.naturalHeight };
        if (typeof kaynak !== 'string') URL.revokeObjectURL(url);
        coz(sonuc);
      };
      im.onerror = function () {
        if (typeof kaynak !== 'string') URL.revokeObjectURL(url);
        coz({ renk: '#2E3254', oran: 0.707 });
      };
      im.src = url;
    });
  };

  /** 0 (kapkara) – 1 (bembeyaz) arası algısal açıklık. */
  KT.aciklik = function (hex) {
    var h = String(hex || '').replace('#', '');
    if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
    if (h.length !== 6) return 0;
    var r = parseInt(h.slice(0, 2), 16) / 255;
    var g = parseInt(h.slice(2, 4), 16) / 255;
    var b = parseInt(h.slice(4, 6), 16) / 255;
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };

  /* ---------- ölçüler ---------- */
  /** Sayfa sayısını piksel kalınlığına çevirir (görsel olarak inandırıcı aralık). */
  KT.kalinlik = function (sayfa, olcek) {
    var s = Math.max(1, Number(sayfa) || 1);
    var px = 10 + Math.pow(s, 0.68);
    return Math.round(Math.min(170, px) * (olcek || 1));
  };

  KT.bekle = function (ms) { return new Promise(function (c) { setTimeout(c, ms); }); };

})(window.KT);
