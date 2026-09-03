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
  /* Yazı tipleri. İlk altısı baştan beri var; sonraki onu sonradan eklendi.
     Hepsi sistem/yerel yığın: dışarıdan font dosyası indirilmiyor, bu yüzden
     çevrimdışı çalışıyor. Kullanıcının kendi yüklediği fontlar listenin
     sonuna eklenir ve seçicide "Benim yazı tiplerim" grubunda görünür. */
  var FONTLAR = [
    { ad: 'Kitap',     yigin: "'Fraunces', Georgia, serif" },
    { ad: 'Klasik',    yigin: "Georgia, 'Times New Roman', serif" },
    { ad: 'Modern',    yigin: "'Jost', 'Segoe UI', sans-serif" },
    { ad: 'Sade',      yigin: "'Segoe UI', system-ui, sans-serif" },
    { ad: 'Daktilo',   yigin: "'Courier New', ui-monospace, monospace" },
    { ad: 'El yazısı', yigin: "'Ink Free', 'Segoe Script', 'Bradley Hand', cursive" },
    { ad: 'Divan',     yigin: "'Palatino Linotype', Palatino, 'Book Antiqua', serif" },
    { ad: 'Gazete',    yigin: "'Times New Roman', Times, serif" },
    { ad: 'Ferman',    yigin: "'Garamond', 'EB Garamond', Baskerville, serif" },
    { ad: 'Şiir',      yigin: "'Cambria', 'Constantia', Georgia, serif" },
    { ad: 'Deneme',    yigin: "'Candara', 'Optima', 'Segoe UI', sans-serif" },
    { ad: 'Rapor',     yigin: "'Calibri', 'Helvetica Neue', Arial, sans-serif" },
    { ad: 'Afiş',      yigin: "'Impact', 'Haettenschweiler', 'Arial Black', sans-serif" },
    { ad: 'Tabela',    yigin: "'Trebuchet MS', 'Lucida Grande', Verdana, sans-serif" },
    { ad: 'Mektup',    yigin: "'Lucida Handwriting', 'Segoe Script', 'Comic Sans MS', cursive" },
    { ad: 'Kod',       yigin: "'Consolas', 'SF Mono', 'DejaVu Sans Mono', monospace" }
  ];

  /* Sayfa (kâğıt) renkleri — kitap genelinde geçerli. */
  var KAGITLAR = [
    { ad: 'Fildişi',    kod: '#F6F3E7' },
    { ad: 'Kar',        kod: '#FFFFFF' },
    { ad: 'Krem',       kod: '#F3E9D2' },
    { ad: 'Eski kâğıt', kod: '#E8DCC0' },
    { ad: 'Gri',        kod: '#DCDCDC' },
    { ad: 'Nane',       kod: '#E4F0E6' },
    { ad: 'Gökyüzü',    kod: '#E3ECF5' },
    { ad: 'Gül',        kod: '#F6E6E6' },
    { ad: 'Kömür',      kod: '#2B2B2B' },
    { ad: 'Gece',       kod: '#1E2138' }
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

  var VARSAYILAN = { font: 0, punto: 1, renk: '#2A2D4B', hiza: 'justify',
                     kalin: false, italik: false };

  /* ---------- kullanıcının kendi fontları ----------
     Seçilen font dosyaları FontFace ile belgeye tanıtılır ve listenin
     sonuna, "Benim yazı tiplerim" grubuna eklenir. Dosyalar kitapla
     birlikte IndexedDB'de saklanır; kitap açılınca fontlariKur ile aynı
     SIRAYLA geri yüklenir — biçim kayıtları font dizinine baktığı için
     sıranın kararlı olması şart. Dış sunucuya hiçbir şey gitmez. */
  var OZEL_ONEK = 'KitaplikOzelFont';
  var OZEL_EN_COK = 15;              /* aynı anda saklanabilecek font sayısı */
  var ozelSayac = 0;

  /** Yerleşik (silinemez) font sayısı. */
  function yerlesikSayisi() {
    var n = 0;
    FONTLAR.forEach(function (f) { if (!f.ozel) n++; });
    return n;
  }

  function ozelFontlar() {
    return FONTLAR.filter(function (f) { return f.ozel; });
  }

  /**
   * Font dosyasını belgeye tanıtır ve listeye ekler.
   * @param {Blob} veri  ttf/otf/woff/woff2
   * @param {string} ad
   * @returns {Promise<number>} yeni fontun dizini
   */
  function fontEkle(veri, ad) {
    if (ozelFontlar().length >= OZEL_EN_COK) {
      return Promise.reject(new Error(
        'En çok ' + OZEL_EN_COK + ' yazı tipi eklenebilir. Önce birini sil.'));
    }
    var aile = OZEL_ONEK + (++ozelSayac);
    var tampon = (veri instanceof Blob) ? veri.arrayBuffer() : Promise.resolve(veri);

    return tampon.then(function (t) {
      return new FontFace(aile, t).load();
    }).then(function (yuz) {
      document.fonts.add(yuz);
      var temizAd = String(ad || 'Yazı tipi').replace(/\.[a-z0-9]+$/i, '').slice(0, 24);
      FONTLAR.push({ ad: temizAd, yigin: "'" + aile + "', Georgia, serif", ozel: true, yuz: yuz });
      return FONTLAR.length - 1;
    });
  }

  /**
   * Kitapla saklanan özel fontları sıfırdan yükler.
   * Önce eskiler temizlenir: başka bir kitabın fontları listede kalırsa
   * dizinler kayar ve yazılar yanlış fontla görünür.
   */
  function fontlariKur(liste) {
    ozelFontlariBosalt();
    if (!liste || !liste.length) return Promise.resolve();
    return liste.slice(0, OZEL_EN_COK).reduce(function (zincir, f) {
      return zincir.then(function () {
        return fontEkle(f.veri, f.ad).catch(function (h) {
          /* Bozuk dosya listeyi kaydırmasın diye yerine boş bir yuva konur. */
          console.warn('[font] yüklenemedi:', f.ad, h && h.message);
          FONTLAR.push({ ad: (f.ad || 'Yazı tipi') + ' (okunamadı)',
                         yigin: 'Georgia, serif', ozel: true, bozuk: true });
        });
      });
    }, Promise.resolve());
  }

  function ozelFontlariBosalt() {
    ozelFontlar().forEach(function (f) {
      if (f.yuz) { try { document.fonts.delete(f.yuz); } catch (h) {} }
    });
    for (var i = FONTLAR.length - 1; i >= 0; i--) {
      if (FONTLAR[i].ozel) FONTLAR.splice(i, 1);
    }
  }

  /**
   * Özel fontu listeden düşürür.
   * @param {number} dizin FONTLAR içindeki dizin
   * @returns {number} silinen fontun özel fontlar içindeki sırası (-1: silinmedi)
   */
  function fontSil(dizin) {
    var f = FONTLAR[dizin];
    if (!f || !f.ozel) return -1;
    var sira = ozelFontlar().indexOf(f);
    if (f.yuz) { try { document.fonts.delete(f.yuz); } catch (h) {} }
    FONTLAR.splice(dizin, 1);
    return sira;
  }


  function duzelt(b) {
    var y = {};
    y.font = (b && typeof b.font === 'number' && FONTLAR[b.font]) ? b.font : VARSAYILAN.font;
    y.punto = (b && b.punto >= 0.55 && b.punto <= 2.2) ? b.punto : VARSAYILAN.punto;
    y.renk = (b && /^#[0-9a-f]{6}$/i.test(b.renk)) ? b.renk : VARSAYILAN.renk;
    y.hiza = (b && /^(left|justify|center)$/.test(b.hiza)) ? b.hiza : VARSAYILAN.hiza;
    y.kalin = !!(b && b.kalin);
    y.italik = !!(b && b.italik);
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
  /* Aralıklar hem renk hem yazı tipi taşıyabiliyor; ikisinden biri
     tanımlıysa aralık geçerlidir (yalnız font verilmiş olabilir). */
  function aralikGecerli(r) {
    if (!r || r.s <= r.b) return false;
    var renkVar = /^#[0-9a-f]{6}$/i.test(r.renk || '');
    var fontVar = typeof r.font === 'number';
    /* Kalın/italik yalnız TRUE iken kayda değer: false, "biçim yok" demek.
       Yoksa her seçim, hiçbir şey taşımayan bir aralık bırakırdı. */
    var stilVar = r.kalin === true || r.italik === true;
    var boyVar = typeof r.olcek === 'number' && r.olcek !== 1;
    return renkVar || fontVar || stilVar || boyVar;
  }

  function ayniMi(a, b) {
    return String(a.renk || '').toLowerCase() === String(b.renk || '').toLowerCase() &&
           a.font === b.font &&
           !!a.kalin === !!b.kalin && !!a.italik === !!b.italik &&
           (a.olcek || 1) === (b.olcek || 1);
  }

  function araliklariDuzenle(liste) {
    var a = (liste || []).filter(aralikGecerli).sort(function (x, y) { return x.b - y.b; });
    var sonuc = [];
    a.forEach(function (r) {
      var son = sonuc[sonuc.length - 1];
      if (son && r.b <= son.s) {
        if (ayniMi(son, r)) { son.s = Math.max(son.s, r.s); return; }
        r = { b: Math.max(r.b, son.s), s: r.s, renk: r.renk, font: r.font,
              kalin: r.kalin, italik: r.italik, olcek: r.olcek };
        if (r.s <= r.b) return;
      }
      sonuc.push({ b: r.b, s: r.s, renk: r.renk, font: r.font,
                   kalin: r.kalin, italik: r.italik, olcek: r.olcek });
    });
    return sonuc;
  }

  /** Yeni bir renkli aralık ekler; kesişenleri bu yeni aralığa göre kırpar. */
  /**
   * Aralığa biçim verir.
   * @param {number} b,s karakter aralığı
   * @param {string|Object} bicim  renk kodu ya da {renk, font}
   *   Yalnız renk verilirse fontuna dokunulmaz; yalnız font verilirse
   *   rengine dokunulmaz — böylece aynı kelimeye önce renk sonra font
   *   verilebiliyor.
   */
  function aralikEkle(liste, b, s, bicim) {
    if (s <= b) return (liste || []).slice();
    var nesne = bicim && typeof bicim === 'object';
    var yeniRenk = (typeof bicim === 'string') ? bicim : (bicim && bicim.renk);
    var yeniFont = nesne ? bicim.font : undefined;
    var yeniKalin = nesne ? bicim.kalin : undefined;
    var yeniItalik = nesne ? bicim.italik : undefined;
    var yeniOlcek = nesne ? bicim.olcek : undefined;

    var yeni = [];
    var kesisenler = [];
    (liste || []).forEach(function (r) {
      if (r.s <= b || r.b >= s) { yeni.push(r); return; }   /* kesişmiyor */
      kesisenler.push(r);
      if (r.b < b) yeni.push({ b: r.b, s: b, renk: r.renk, font: r.font,
                               kalin: r.kalin, italik: r.italik, olcek: r.olcek });
      if (r.s > s) yeni.push({ b: s, s: r.s, renk: r.renk, font: r.font,
                               kalin: r.kalin, italik: r.italik, olcek: r.olcek });
    });

    /* Kesişen aralıkların değerleri, verilmeyen alan için korunur. */
    var eski = kesisenler[0] || {};
    yeni.push({
      b: b, s: s,
      renk: yeniRenk === undefined ? eski.renk : yeniRenk,
      font: yeniFont === undefined ? eski.font : yeniFont,
      kalin: yeniKalin === undefined ? eski.kalin : yeniKalin,
      italik: yeniItalik === undefined ? eski.italik : yeniItalik,
      olcek: yeniOlcek === undefined ? eski.olcek : yeniOlcek
    });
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
      if (s > b) yeni.push({ b: b, s: s, renk: r.renk, font: r.font });
    });
    return araliklariDuzenle(yeni);
  }

  /** Metni renk parçalarına böler: [{yazi, renk|null}] */
  function parcala(metin, liste) {
    var m = metin || '';
    var a = araliklariDuzenle(liste);
    if (!a.length) return [{ yazi: m, renk: null, font: undefined }];
    var parcalar = [], yer = 0;
    a.forEach(function (r) {
      var b = Math.max(0, Math.min(m.length, r.b));
      var s = Math.max(0, Math.min(m.length, r.s));
      if (s <= b) return;
      if (b > yer) parcalar.push({ yazi: m.slice(yer, b), renk: null, font: undefined });
      parcalar.push({ yazi: m.slice(b, s), renk: r.renk, font: r.font,
                      kalin: r.kalin, italik: r.italik, olcek: r.olcek });
      yer = s;
    });
    if (yer < m.length) parcalar.push({ yazi: m.slice(yer), renk: null, font: undefined });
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
      var font = (typeof p.font === 'number' && FONTLAR[p.font]) ? FONTLAR[p.font] : null;
      var kalin = p.kalin === true, italik = p.italik === true;
      var olcek = (typeof p.olcek === 'number' && p.olcek > 0 && p.olcek !== 1) ? p.olcek : 0;
      if (!renk && !font && !kalin && !italik && !olcek) {
        kutu.appendChild(document.createTextNode(p.yazi));
        return;
      }
      var stil = '';
      if (renk) stil += 'color:' + renk + ';';
      /* Seçime verilen yazı tipi: yalnız o parçayı etkiler. */
      if (font) stil += 'font-family:' + font.yigin + ';';
      if (kalin) stil += 'font-weight:700;';
      if (italik) stil += 'font-style:italic;';
      if (olcek) stil += 'font-size:' + olcek + 'em;';
      kutu.appendChild(el('span', { sinif: 'boya', stil: stil, metin: p.yazi }));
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
    /* Sayfa geneli kalın/italik hem yazaca hem boyama katmanına aynı
       yazılır: iki kutunun harf genişlikleri ayrışırsa imleç kayar. */
    oge.style.fontWeight = b.kalin ? '700' : '';
    oge.style.fontStyle = b.italik ? 'italic' : '';
    oge.style.setProperty('--bicim-punto', b.punto);
    if (renksiz) {
      oge.style.removeProperty('color');
      oge.style.setProperty('--yazi-renk', b.renk);
    } else {
      oge.style.color = b.renk;
    }
  }

  /* ---------- açılır küçük menü ----------
     Renk paletleri ve "ekle" düğmeleri çubuğu ölçüsüz uzatıyordu; artık
     birer düğmenin altında açılıyorlar. <details> kullanılıyor: açılıp
     kapanma tarayıcının işi, JS yalnız dışarı tıklayınca kapatıyor. */
  var acilirlar = [];

  function acilir(baslik, icerik, ek) {
    var govde = el('div', { sinif: 'bicim-acilir__govde' }, icerik);
    var ozet = el('summary', { sinif: 'bicim-acilir__dugme' },
      ek || null,
      el('span', { metin: baslik }),
      el('svg', null)
    );
    /* <summary> içine SVG'yi el() ile kurmak yerine ok işareti CSS'ten gelir */
    KT.$$('svg', ozet).forEach(function (x) { x.remove(); });
    ozet.appendChild(el('i', { sinif: 'bicim-acilir__ok', 'aria-hidden': 'true' }));

    var kok = el('details', { sinif: 'bicim-acilir' }, ozet, govde);
    /* Panel kapanma canlandırması overflow:hidden istiyor; menü ise
       taşmak zorunda. İkisi yalnız menü açıkken uzlaşır. */
    kok.addEventListener('toggle', function () {
      var kap = KT.$('#yazmaBicim');
      if (!kap) return;
      kap.classList.toggle('menuAcik', !!KT.$('.bicim-acilir[open]', kap));
    });
    acilirlar.push(kok);
    return kok;
  }

  /* Dışarı tıklanınca açık menüler kapanır. Tek kez bağlanır. */
  if (!window.__bicimAcilirKapat) {
    window.__bicimAcilirKapat = true;
    document.addEventListener('pointerdown', function (e) {
      acilirlar.forEach(function (d) {
        if (d.open && !d.contains(e.target)) d.open = false;
      });
    }, true);
  }

  /**
   * Biçim çubuğunu kurar.
   *
   * Düzen kümelere ayrıldı: [yazı tipi] · [boy + kalın/italik] · [hiza] ·
   * [renkler] · [ekle]. Renk paletleri ve ekleme düğmeleri açılır menülere
   * girdi; çubuk tek satırda ve kısa kalıyor.
   *
   * @param {Object} ayar {al, degisti, hepsine, resim, ...}
   */
  function cubuk(ayar) {
    var kok = el('div', { sinif: 'bicim-cubugu' });

    function kume() {
      var k = el('div', { sinif: 'bicim-kume' });
      for (var i = 0; i < arguments.length; i++) if (arguments[i]) k.appendChild(arguments[i]);
      kok.appendChild(k);
      return k;
    }
    function ayrac() { kok.appendChild(el('span', { sinif: 'bicim-ayrac', 'aria-hidden': 'true' })); }

    /* ============ 1. yazı tipi ============
       Yerleşik fontlar ve kullanıcının kendi yükledikleri ayrı gruplarda
       listeleniyor; kendi fontları silinebilir. */
    var fontSec = el('select', { sinif: 'bicim-sec', 'aria-label': 'Yazı tipi' });

    function fontListesiCiz() {
      var secili = fontSec.value;
      fontSec.innerHTML = '';
      var yerlesikGrup = el('optgroup', { label: 'Yazı tipleri' });
      var ozelGrup = el('optgroup', { label: 'Benim yazı tiplerim' });

      FONTLAR.forEach(function (f, i) {
        var secenek = el('option', {
          value: String(i), metin: f.ad, stil: 'font-family:' + f.yigin
        });
        (f.ozel ? ozelGrup : yerlesikGrup).appendChild(secenek);
      });
      fontSec.appendChild(yerlesikGrup);
      if (ozelGrup.children.length) fontSec.appendChild(ozelGrup);
      if (secili && fontSec.querySelector('option[value="' + secili + '"]')) fontSec.value = secili;
      if (silD) silD.style.display = (FONTLAR[parseInt(fontSec.value, 10)] || {}).ozel ? '' : 'none';
    }

    fontSec.addEventListener('change', function () {
      var b = ayar.al(); b.font = parseInt(fontSec.value, 10); ayar.degisti(b);
      if (silD) silD.style.display = (FONTLAR[b.font] || {}).ozel ? '' : 'none';
    });

    /* Kendi font dosyanı yükle: FontFace ile tanıtılır, kitapla saklanır. */
    var fontYukleD = el('button', {
      type: 'button', sinif: 'ikon-dugme ikon-dugme--mini',
      'aria-label': 'Kendi yazı tipini yükle', title: 'Kendi yazı tipini yükle (en çok 15)',
      html: KT.simge('yukle'),
      onclick: function () {
        KT.dosyaSec('.ttf,.otf,.woff,.woff2,font/*').then(function (dosya) {
          if (!dosya) return;
          if (dosya.size > 8 * 1024 * 1024) {
            KT.bildir('Yazı tipi dosyası çok büyük (en fazla 8 MB).', 'hata');
            return;
          }
          return fontEkle(dosya, dosya.name).then(function (i) {
            fontListesiCiz();
            fontSec.value = String(i);
            var b = ayar.al(); b.font = i; ayar.degisti(b);
            if (ayar.fontYuklendi) ayar.fontYuklendi(dosya, i);
            KT.bildir('"' + FONTLAR[i].ad + '" eklendi (' + ozelFontlar().length +
                      '/' + OZEL_EN_COK + ').');
          });
        }).catch(function (h) {
          console.error(h);
          KT.bildir(h.message || 'Yazı tipi okunamadı. TTF, OTF, WOFF ya da WOFF2 dene.', 'hata');
        });
      }
    });

    /* Yalnız kendi fontların silinebilir. */
    var silD = el('button', {
      type: 'button', sinif: 'ikon-dugme ikon-dugme--mini',
      'aria-label': 'Seçili yazı tipini sil', title: 'Bu yazı tipini sil',
      html: KT.simge('cop'),
      stil: 'display:none',
      onclick: function () {
        var dizin = parseInt(fontSec.value, 10);
        var f = FONTLAR[dizin];
        if (!f || !f.ozel) return;
        KT.onay('"' + f.ad + '" silinsin mi?',
          'Bu yazı tipi kitaptan kaldırılır; onu kullanan yazılar varsayılan ' +
          'yazı tipine döner.', 'Sil', true).then(function (evet) {
            if (!evet) return;
            var sira = fontSil(dizin);
            fontListesiCiz();
            var b = ayar.al();
            if (b.font >= FONTLAR.length) { b.font = 0; ayar.degisti(b); }
            fontSec.value = String(ayar.al().font);
            if (ayar.fontSilindi && sira >= 0) ayar.fontSilindi(sira);
            KT.bildir('Yazı tipi silindi.');
          });
      }
    });

    fontListesiCiz();
    kume(fontSec, fontYukleD, silD);
    ayrac();

    /* ============ 2. boy, kalın, italik ============
       Üçü de seçim varsa yalnız seçili parçaya, yoksa sayfaya işler
       (writer.js → ayar.degisti / ayar.stilSecildi). */
    var puntoYazi = el('span', { sinif: 'bicim-punto', metin: '%100' });
    function puntoDegis(carpan) {
      if (ayar.boySecildi && ayar.boySecildi(carpan)) return;
      var b = ayar.al();
      b.punto = Math.max(0.55, Math.min(2.2, Math.round(b.punto * carpan * 100) / 100));
      ayar.degisti(b);
    }

    var kalinD = el('button', {
      type: 'button', sinif: 'bicim-stil', metin: 'K',
      title: 'Kalın — seçili yazıya, seçim yoksa sayfaya',
      'aria-label': 'Kalın', 'aria-pressed': 'false',
      onclick: function () { stilDegis('kalin'); }
    });
    var italikD = el('button', {
      type: 'button', sinif: 'bicim-stil bicim-stil--italik', metin: 'İ',
      title: 'İtalik — seçili yazıya, seçim yoksa sayfaya',
      'aria-label': 'İtalik', 'aria-pressed': 'false',
      onclick: function () { stilDegis('italik'); }
    });

    function stilDegis(alan) {
      var dugme = alan === 'kalin' ? kalinD : italikD;
      var acik = dugme.getAttribute('aria-pressed') !== 'true';
      if (ayar.stilSecildi && ayar.stilSecildi(alan, acik)) {
        dugme.setAttribute('aria-pressed', String(acik));
        return;
      }
      var b = ayar.al();
      b[alan] = acik;
      ayar.degisti(b);
    }

    kume(
      el('div', { sinif: 'bicim-adim' },
        el('button', { type: 'button', sinif: 'ikon-dugme ikon-dugme--mini', 'aria-label': 'Küçült',
          title: 'Yazıyı küçült', html: KT.simge('eksi'), onclick: function () { puntoDegis(1 / 1.1); } }),
        puntoYazi,
        el('button', { type: 'button', sinif: 'ikon-dugme ikon-dugme--mini', 'aria-label': 'Büyült',
          title: 'Yazıyı büyült', html: KT.simge('arti'), onclick: function () { puntoDegis(1.1); } })
      ),
      kalinD, italikD
    );
    ayrac();

    /* ============ 3. hizalama ============ */
    var hizaSatiri = el('div', { sinif: 'bicim-hiza' });
    HIZALAR.forEach(function (h) {
      hizaSatiri.appendChild(el('button', {
        type: 'button', 'data-hiza': h.kod, title: h.ad, 'aria-label': h.ad,
        sinif: 'ikon-dugme ikon-dugme--mini',
        html: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><path d="' + h.im + '"/></svg>',
        onclick: function () { var b = ayar.al(); b.hiza = h.kod; ayar.degisti(b); }
      }));
    });
    kume(hizaSatiri);
    ayrac();

    /* ============ 4. renkler (açılır) ============ */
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

    var renkOrnek = el('i', { sinif: 'bicim-ornek', 'aria-hidden': 'true' });
    var renkMenu = acilir('Mürekkep', renkSatiri, renkOrnek);

    /* sayfa (kâğıt) rengi — kitap genelinde geçerli; yalnız yazma ekranı verir */
    var kagitOrnek = null, kagitMenu = null;
    if (ayar.sayfaRengiAl) {
      var kagitSatiri = el('div', { sinif: 'bicim-renkler' });
      KAGITLAR.forEach(function (k) {
        kagitSatiri.appendChild(el('button', {
          type: 'button', 'data-kagit': k.kod, title: k.ad, 'aria-label': k.ad,
          stil: 'background:' + k.kod,
          onclick: function () { ayar.sayfaRengiSecildi(k.kod); }
        }));
      });
      var ozelKagit = el('input', {
        type: 'color', sinif: 'bicim-ozelrenk', 'aria-label': 'Özel sayfa rengi',
        value: ayar.sayfaRengiAl() || '#F6F3E7'
      });
      ozelKagit.addEventListener('input', function () { ayar.sayfaRengiSecildi(ozelKagit.value); });
      kagitSatiri.appendChild(ozelKagit);
      kagitOrnek = el('i', { sinif: 'bicim-ornek', 'aria-hidden': 'true' });
      kagitOrnek.style.background = ayar.sayfaRengiAl() || '#F6F3E7';
      kagitMenu = acilir('Kâğıt', kagitSatiri, kagitOrnek);
    }
    kume(renkMenu, kagitMenu);
    ayrac();

    /* ============ 5. ekleme ve tümüne uygulama ============ */
    var ekleListesi = el('div', { sinif: 'bicim-liste' },
      el('button', {
        type: 'button', sinif: 'bicim-liste__oge', html: KT.simge('resim') + '<span>Resim</span>',
        onclick: function () { kapat(); ayar.resim(); }
      })
    );
    if (ayar.sticker) {
      ekleListesi.appendChild(el('button', {
        type: 'button', sinif: 'bicim-liste__oge', metin: 'Sticker',
        title: 'Sayfaya not stickerı yapıştır',
        onclick: function () { kapat(); ayar.sticker(); }
      }));
    }
    if (ayar.metinKutusu) {
      ekleListesi.appendChild(el('button', {
        type: 'button', sinif: 'bicim-liste__oge', metin: 'Metin kutusu',
        title: 'Sayfanın istediğin yerine metin kutusu koy',
        onclick: function () { kapat(); ayar.metinKutusu(); }
      }));
    }
    var ekleMenu = acilir('Ekle', ekleListesi);
    function kapat() { ekleMenu.open = false; }

    kume(
      ekleMenu,
      el('button', {
        type: 'button', sinif: 'dugme dugme--kucuk dugme--hayalet', metin: 'Tüm sayfalara',
        title: 'Bu biçimi kitabın bütün sayfalarına uygula',
        onclick: function () { ayar.hepsine(); }
      })
    );

    /* dışarıdan durum yansıtma */
    kok.tazele = function (bicim, secimBicimi) {
      var b = duzelt(bicim);
      /* Seçim varsa düğmeler SEÇİMİN durumunu gösterir: kullanıcı seçtiği
         parçanın kalın mı olduğunu görmek ister, sayfanınkini değil. */
      var s = secimBicimi || null;
      fontSec.value = String(typeof (s && s.font) === 'number' ? s.font : b.font);
      puntoYazi.textContent = '%' + Math.round(((s && s.olcek) || 1) * b.punto * 100);
      ozelRenk.value = (s && s.renk) || b.renk;
      renkOrnek.style.background = (s && s.renk) || b.renk;
      if (kagitOrnek && ayar.sayfaRengiAl) {
        kagitOrnek.style.background = ayar.sayfaRengiAl() || '#F6F3E7';
      }
      kalinD.setAttribute('aria-pressed', String(s ? !!s.kalin : !!b.kalin));
      italikD.setAttribute('aria-pressed', String(s ? !!s.italik : !!b.italik));
      KT.$$('[data-renk]', renkSatiri).forEach(function (d) {
        var etkin = (s && s.renk) || b.renk;
        d.setAttribute('aria-pressed', String(d.dataset.renk.toLowerCase() === String(etkin).toLowerCase()));
      });
      KT.$$('[data-hiza]', hizaSatiri).forEach(function (d) {
        d.setAttribute('aria-pressed', String(d.dataset.hiza === b.hiza));
      });
    };
    return kok;
  }
  KT.bicim = {
    FONTLAR: FONTLAR,
    KAGITLAR: KAGITLAR,
    RENKLER: RENKLER,
    OZEL_EN_COK: OZEL_EN_COK,
    fontEkle: fontEkle,
    fontlariKur: fontlariKur,
    fontSil: fontSil,
    ozelFontlar: ozelFontlar,
    araliklariDuzenle: araliklariDuzenle,
    aralikEkle: aralikEkle,
    araliklariKaydir: araliklariKaydir,
    parcala: parcala,
    parcalariDok: parcalariDok,
    aralikGecerli: aralikGecerli,
    VARSAYILAN: VARSAYILAN,
    duzelt: duzelt,
    uygula: uygula,
    cubuk: cubuk
  };

})(window.KT);
