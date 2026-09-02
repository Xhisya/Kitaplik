/* ============================================================
   Kitaplık · raf ekranı + kitap sahnesi
   ============================================================ */
window.KT = window.KT || {};

(function (KT) {
  'use strict';

  var $ = KT.$, el = KT.el;

  var durum = {
    kitaplar: [],
    suzgec: 'hepsi',
    arama: '',
    kapaklar: {}      /* id -> objectURL */
  };

  var ROMEN = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII'];

  /* ---------- kapak görselleri ----------
     Bir kitabın üç yüzü olabiliyor: ön kapak, arka kapak, sırt.
     Öncelik sırası her yüz için aynı:
       1. kullanıcının kendi yüklediği görsel (IndexedDB'deki blob)
       2. bulunan gerçek baskının görsel adresi (kitap kaydındaki URL)
       3. hiçbiri → mevcut cilt tasarımı çizilir
     Blob'lar için nesne adresi üretiliyor; kitap rafından düşerken
     kapakUnut ile geri veriliyor. */
  function kapakUrl(id) {
    if (Object.prototype.hasOwnProperty.call(durum.kapaklar, id)) {
      return Promise.resolve(durum.kapaklar[id]);
    }
    return Promise.all([KT.depo.dosya(id), KT.depo.kitap(id)]).then(function (c) {
      var d = c[0] || {}, k = c[1] || {};
      var yuzler = {
        on: d.kapak ? URL.createObjectURL(d.kapak) : (k.onKapakUrl || null),
        arka: d.arkaKapak ? URL.createObjectURL(d.arkaKapak) : (k.arkaKapakUrl || null),
        sirt: d.sirt ? URL.createObjectURL(d.sirt) : (k.sirtUrl || null),
        yerel: { on: !!d.kapak, arka: !!d.arkaKapak, sirt: !!d.sirt }
      };
      durum.kapaklar[id] = yuzler;
      return yuzler;
    }).catch(function () {
      durum.kapaklar[id] = { on: null, arka: null, sirt: null, yerel: {} };
      return durum.kapaklar[id];
    });
  }

  /** Kitabın ön kapak adresi (eski çağrılar için kısayol). */
  function onKapak(id) {
    var y = durum.kapaklar[id];
    return y ? y.on : null;
  }

  function kapakUnut(id) {
    var y = durum.kapaklar[id];
    if (y && y.yerel) {
      /* Yalnız bizim ürettiğimiz nesne adresleri geri verilir; uzak
         URL'ler revoke edilmez. */
      if (y.yerel.on && y.on) URL.revokeObjectURL(y.on);
      if (y.yerel.arka && y.arka) URL.revokeObjectURL(y.arka);
      if (y.yerel.sirt && y.sirt) URL.revokeObjectURL(y.sirt);
    }
    delete durum.kapaklar[id];
  }

  /* ---------- veri ---------- */
  function yenile() {
    /* Raf, oturumdaki hesabın kitaplarını ve henüz hiçbir hesaba
       aktarılmamış cihaz kitaplarını gösterir. Başka bir hesabın
       kitapları burada görünmez. */
    var sahip = (KT.hesap && KT.hesap.kullaniciId) ? KT.hesap.kullaniciId() : null;
    return KT.depo.gorunenKitaplar(sahip).then(function (liste) {
      durum.kitaplar = liste;
      return Promise.all(liste.map(function (k) { return kapakUrl(k.id); }));
    }).then(function () {
      ciz();
      sayaclariCiz();
    });
  }

  function suzulmus() {
    var q = durum.arama.trim().toLocaleLowerCase('tr-TR');
    return sirala(durum.kitaplar.filter(function (k) {
      if (durum.suzgec !== 'hepsi' && k.tur !== durum.suzgec) return false;
      if (!q) return true;
      return (k.ad || '').toLocaleLowerCase('tr-TR').indexOf(q) >= 0 ||
             (k.yazar || '').toLocaleLowerCase('tr-TR').indexOf(q) >= 0;
    }));
  }

  /* ---------- sayaçlar ---------- */
  function sayaclariCiz() {
    var kap = $('#sayaclar');
    if (!kap) return;
    var toplamSayfa = durum.kitaplar.reduce(function (t, k) { return t + (k.sayfaSayisi || 0); }, 0);
    var yazilan = durum.kitaplar.filter(function (k) { return k.tur === 'yazma'; }).length;
    var veri = [
      ['Kitap', durum.kitaplar.length],
      ['Sayfa', toplamSayfa],
      ['Kendi Yazdığın', yazilan]
    ];
    kap.innerHTML = '';
    veri.forEach(function (v) {
      kap.appendChild(el('div', null,
        el('span', { sinif: 'sayac__deger', metin: KT.sayi(v[1]) }),
        el('span', { sinif: 'sayac__ad', metin: v[0] })
      ));
    });
  }

  /* ============================================================
     Sıralama
     ------------------------------------------------------------
     Dört kip var; seçim Ayarlar'da (localStorage) saklanır:
       elle   → kullanıcının sürükleyip dizdiği sıra (kitap.sira)
       ad     → alfabetik, tr-TR (İ/ı, Ç, Ş doğru sıralanır)
       renk   → renk skalası: ton → doygunluk → açıklık
       boyut  → kalından inceye (sayfa sayısı)
     ============================================================ */

  /** Kitabın rafta görünen cilt rengi (renk yazılmamışsa modelin seçtiği). */
  function etkinRenk(kitap) {
    return KT.kitap3d.renkSec(kitap);
  }

  /** #rrggbb → {t: ton 0-360, d: doygunluk 0-1, a: açıklık 0-1} */
  function tonDoyAcik(hex) {
    var h = String(hex || '').replace('#', '');
    if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
    if (!/^[0-9a-f]{6}$/i.test(h)) return { t: 0, d: 0, a: 0 };
    var r = parseInt(h.slice(0, 2), 16) / 255;
    var g = parseInt(h.slice(2, 4), 16) / 255;
    var b = parseInt(h.slice(4, 6), 16) / 255;
    var enB = Math.max(r, g, b), enK = Math.min(r, g, b), fark = enB - enK;
    var t = 0;
    if (fark) {
      if (enB === r) t = ((g - b) / fark + (g < b ? 6 : 0));
      else if (enB === g) t = (b - r) / fark + 2;
      else t = (r - g) / fark + 4;
      t *= 60;
    }
    var a = (enB + enK) / 2;
    var d = fark === 0 ? 0 : fark / (1 - Math.abs(2 * a - 1));
    return { t: t, d: d, a: a };
  }

  /* Renk skalasında gri/soluk ciltler baştaki tonlarla karışmasın diye
     doygunluğu düşük olanlar sona alınır — göz önce renkleri arıyor. */
  function renkAnahtari(kitap) {
    var c = tonDoyAcik(etkinRenk(kitap));
    var grimsi = c.d < 0.12 ? 1 : 0;
    return [grimsi, grimsi ? c.a : Math.round(c.t / 12), -c.d, c.a];
  }

  function diziKarsilastir(a, b) {
    for (var i = 0; i < a.length; i++) {
      if (a[i] !== b[i]) return a[i] < b[i] ? -1 : 1;
    }
    return 0;
  }

  function siraKipi() {
    var v = KT.ayar.deger().sira;
    return ['elle', 'ad', 'renk', 'boyut'].indexOf(v) >= 0 ? v : 'elle';
  }

  function sirala(liste) {
    var kip = siraKipi();
    var kopya = liste.slice();

    if (kip === 'ad') {
      kopya.sort(function (a, b) {
        return String(a.ad || '').localeCompare(String(b.ad || ''), 'tr-TR', { sensitivity: 'base' });
      });
    } else if (kip === 'renk') {
      kopya.sort(function (a, b) { return diziKarsilastir(renkAnahtari(a), renkAnahtari(b)); });
    } else if (kip === 'boyut') {
      kopya.sort(function (a, b) { return (b.sayfaSayisi || 0) - (a.sayfaSayisi || 0); });
    } else {
      /* Elle: sıra numarası olanlar önce, olmayanlar (yeni kitaplar) eskiden
         olduğu gibi oluşturma tarihine göre sona eklenir. */
      kopya.sort(function (a, b) {
        var sa = Number.isFinite(a.sira) ? a.sira : null;
        var sb = Number.isFinite(b.sira) ? b.sira : null;
        if (sa === null && sb === null) return (b.olusturma || 0) - (a.olusturma || 0);
        if (sa === null) return 1;
        if (sb === null) return -1;
        return sa - sb;
      });
    }
    return kopya;
  }

  /** Sıralama kipini değiştirir; elle kipine dönünce kullanıcının dizilişi geri gelir. */
  function siraSec(kip) {
    KT.ayar.ayarla('sira', kip);
    KT.$$('#sira [data-sira]').forEach(function (d) {
      d.setAttribute('aria-pressed', String(d.dataset.sira === kip));
    });
    ciz(true);
  }

  /* ============================================================
     Elle sıralama — kitabı basılı tutup sürükleme
     ------------------------------------------------------------
     Basılı tutma eşiği (320 ms) var: tek tık hâlâ kitabı açıyor, kaydırma
     hareketi de sürüklemeyi başlatmıyor. Sürükleme sırasında yalnız
     sürüklenen düğüm DOM'da yer değiştirir (ucuz); bırakınca sıra kaydedilip
     raflar yeniden bölünür.
     ============================================================ */

  var suruk = {
    dugme: null, kitap: null, saat: 0, basX: 0, basY: 0,
    etkin: false, tasindi: false, sonBirakma: 0
  };

  function surukKur(dugme, kitap) {
    dugme.addEventListener('pointerdown', function (e) {
      if (e.button) return;
      suruk.dugme = dugme; suruk.kitap = kitap;
      suruk.basX = e.clientX; suruk.basY = e.clientY;
      suruk.etkin = false; suruk.tasindi = false;
      clearTimeout(suruk.saat);
      suruk.saat = setTimeout(function () { surukBaslat(e.pointerId); }, 320);
    });
  }

  function surukBaslat(isaretciId) {
    if (!suruk.dugme) return;
    suruk.etkin = true;
    suruk.dugme.classList.add('raf-kitap--suruluyor');
    var kap = $('#raflar');
    if (kap) kap.classList.add('suruluyor');
    try { suruk.dugme.setPointerCapture(isaretciId); } catch (h) {}
    if (navigator.vibrate) { try { navigator.vibrate(12); } catch (h) {} }
  }

  function surukBitir() {
    clearTimeout(suruk.saat);
    var kap = $('#raflar');
    if (kap) kap.classList.remove('suruluyor');
    if (suruk.dugme) suruk.dugme.classList.remove('raf-kitap--suruluyor');

    var tasindi = suruk.etkin && suruk.tasindi;
    suruk.etkin = false;
    suruk.dugme = null;
    suruk.kitap = null;
    if (tasindi) {
      suruk.sonBirakma = performance.now();
      siraKaydet();
    }
  }

  /**
   * Sürükleme sırasında düğümü imlecin bulunduğu yere taşır.
   *
   * Hedef, isabet testiyle bulunan öğeden DEĞİL, imlecin altındaki rafın
   * kitapları arasından yatay olarak en yakın olanı seçilerek belirlenir.
   * Sebebi ölçülebilir: 3B kitabın görsel gövdesi kendi yerleşim kutusunun
   * dışına taşıyor (sırt dönük dursun diye negatif kenar boşluğu var), bu
   * yüzden elementFromPoint kitabın tam ortasında bile komşusunu döndürebiliyor.
   */
  function surukTasi(x, y) {
    var alt = document.elementFromPoint(x, y);
    if (!alt || !alt.closest) return;

    var satir = alt.closest('.raf__kitaplar');
    if (!satir) {
      var kitap = alt.closest('.raf-kitap');
      satir = kitap ? kitap.parentNode : null;
    }
    if (!satir) return;

    var komsular = KT.$$('.raf-kitap', satir).filter(function (d) { return d !== suruk.dugme; });
    if (!komsular.length) {
      if (suruk.dugme.parentNode !== satir) {
        satir.insertBefore(suruk.dugme, satir.querySelector('.raf-ekle') || null);
      }
      return;
    }

    var enYakin = null, enKisa = Infinity, once = true;
    komsular.forEach(function (d) {
      var kutu = d.getBoundingClientRect();
      var orta = kutu.left + kutu.width / 2;
      var uzaklik = Math.abs(x - orta);
      if (uzaklik < enKisa) { enKisa = uzaklik; enYakin = d; once = x < orta; }
    });

    if (!enYakin) return;
    var yeniKomsu = once ? enYakin : enYakin.nextSibling;
    if (yeniKomsu === suruk.dugme) return;                 /* zaten orada */
    satir.insertBefore(suruk.dugme, yeniKomsu);
  }

  /** DOM'daki görünen sırayı kitaplara yazar. */
  function siraKaydet() {
    var dugmeler = KT.$$('#raflar .raf-kitap');
    var yeniSira = dugmeler.map(function (d) { return d.dataset.id; });
    var degisen = [];

    yeniSira.forEach(function (id, i) {
      var k = durum.kitaplar.find(function (x) { return x.id === id; });
      if (k && k.sira !== i) { k.sira = i; degisen.push({ id: id, sira: i }); }
    });
    if (!degisen.length) return;

    /* Elle dizen kullanıcı otomatik sıralamada kalmasın. */
    if (siraKipi() !== 'elle') {
      KT.ayar.ayarla('sira', 'elle');
      KT.$$('#sira [data-sira]').forEach(function (d) {
        d.setAttribute('aria-pressed', String(d.dataset.sira === 'elle'));
      });
    }

    KT.depo.siraYaz(degisen)
      .then(function () {
        /* Sıra tek bir küçük istekle gidiyor; kitap dosyaları yeniden
           yüklenmiyor. Sunucu kapalıysa sessizce geçilir. */
        if (KT.senk && KT.senk.siraGonder) return KT.senk.siraGonder(degisen);
      })
      .catch(function (h) { console.warn('[raf] sıra kaydedilemedi:', h); })
      .then(function () { ciz(true); });
  }

  function surukBaglantilari() {
    document.addEventListener('pointermove', function (e) {
      if (!suruk.dugme) return;
      var uzaklik = Math.abs(e.clientX - suruk.basX) + Math.abs(e.clientY - suruk.basY);

      if (!suruk.etkin) {
        /* Basılı tutma dolmadan parmak kaydıysa bu bir sürükleme değil. */
        if (uzaklik > 8) { clearTimeout(suruk.saat); suruk.dugme = null; }
        return;
      }
      e.preventDefault();
      if (uzaklik > 6) suruk.tasindi = true;
      surukTasi(e.clientX, e.clientY);
    }, { passive: false });

    ['pointerup', 'pointercancel'].forEach(function (o) {
      document.addEventListener(o, function () { if (suruk.dugme) surukBitir(); });
    });
  }

  /* ============================================================
     Vitrin görünümü
     ------------------------------------------------------------
     Kitaplar sırtları değil ÖN KAPAKLARI dönük, tek tek, ızgarada
     dizilir. Her kitap 360° çevrilebilir; bırakıldıktan 5 saniye
     sonra kendiliğinden ön yüzüne döner (js/book3d.js → geriDonus).
     Arka planın rengi Ayarlar'dan seçilir.
     ============================================================ */
  var VITRIN_GERI_DONUS = 5000;      /* ms — kullanıcı isteği */
  var vitrinDenetimler = [];

  function vitrinKipi() {
    return KT.ayar.deger().rafKipi === 'vitrin';
  }

  function vitrinTemizle() {
    vitrinDenetimler.forEach(function (d) { if (d && d.birak) d.birak(); });
    vitrinDenetimler = [];
  }

  function vitrinCiz(kap, liste) {
    vitrinTemizle();
    var zemin = KT.ayar.deger().vitrinZemin;
    kap.classList.add('vitrin');
    if (zemin) kap.style.setProperty('--vitrin-zemin', zemin);
    else kap.style.removeProperty('--vitrin-zemin');

    var izgara = el('div', { sinif: 'vitrin__izgara' });

    liste.forEach(function (kitap, i) {
      var yuzler = durum.kapaklar[kitap.id] || {};
      var hucre = el('div', {
        sinif: 'vitrin__hucre',
        stil: 'animation-delay:' + Math.min(560, i * 40) + 'ms'
      });

      var fig = KT.kitap3d.yap(kitap, {
        boy: 250,
        kapakUrl: yuzler.on,
        arkaKapakUrl: yuzler.arka,
        sirtUrl: yuzler.sirt,
        yaprakli: false
      });
      hucre.appendChild(fig);

      /* Ön yüz tam karşıda dursun: hafif bir eğim derinliği gösterir
         ama kapak okunur kalır. */
      var denetim = KT.kitap3d.dondur(fig, hucre, {
        /* Tam karşıdan: kitap ön yüzünü dosdoğru gösterir. */
        baslangicY: 0, baslangicX: 0,
        geriDonus: VITRIN_GERI_DONUS,
        tiklayinca: function () { KT.git('detay', kitap.id); }
      });
      vitrinDenetimler.push(denetim);

      hucre.appendChild(el('div', { sinif: 'vitrin__kunye' },
        el('span', { sinif: 'vitrin__yazar', metin: kitap.yazar || 'Bilinmeyen Yazar' }),
        el('span', { sinif: 'vitrin__ad', metin: kitap.ad || 'Adsız Kitap' })
      ));
      if (kitap.okunanSayfa > 1) hucre.appendChild(el('span', { sinif: 'raf-kitap__im' }));

      izgara.appendChild(hucre);
    });

    izgara.appendChild(el('button', {
      sinif: 'vitrin__ekle',
      html: KT.simge('arti') + '<span>Yeni kitap</span>',
      onclick: function () { KT.ekle.baslat(); }
    }));

    kap.appendChild(izgara);
  }

  /* ---------- raf çizimi ---------- */
  function kitapOgesi(kitap, sira) {
    var karma = KT.karma(kitap.id);
    var boy = 196 + (karma % 5) * 11;                 /* 196–240px arası doğal fark */
    var dugme = el('button', {
      sinif: 'raf-kitap',
      'data-id': kitap.id,
      'data-egim': String(1 + (karma % 3)),
      'aria-label': kitap.ad + ' — kitabı aç',
      /* diziliş gecikmesi 700 ms'de biter: 60 kitaplık bir rafta tek tek
         belirmeyi beklemek gerekmesin */
      stil: 'animation-delay:' + Math.min(700, sira * 45) + 'ms'
    });
    /* Üç yüz de veriliyor: ön kapak, arka kapak, sırt. Yoksa null gider
       ve mevcut cilt tasarımı çizilir. */
    var yuzler = durum.kapaklar[kitap.id] || {};
    var fig = KT.kitap3d.yap(kitap, {
      boy: boy,
      kapakUrl: yuzler.on,
      arkaKapakUrl: yuzler.arka,
      sirtUrl: yuzler.sirt,
      durgun: true,
      yaprakli: false,
      sade: true            /* rafta görünmeyen yüzler çizilmez */
    });
    dugme.appendChild(fig);
    dugme.appendChild(el('span', { sinif: 'raf-kitap__ad', metin: kitap.ad }));
    if (kitap.okunanSayfa > 1) dugme.appendChild(el('span', { sinif: 'raf-kitap__im' }));
    dugme.addEventListener('click', function () {
      /* Sürükleyip bıraktıktan sonraki tık kitabı açmasın. */
      if (performance.now() - suruk.sonBirakma < 300) return;
      KT.git('detay', kitap.id);
    });
    surukKur(dugme, kitap);
    return dugme;
  }

  /**
   * Rafları çizer.
   * @param {boolean} sessiz true ise diziliş animasyonu koşmaz — arama/süzgeç
   *   her tuş vuruşunda yeniden çizildiği için 40 kitabın hep birlikte yeniden
   *   canlanması hem göze hem işlemciye yük oluyordu.
   */
  function ciz(sessiz) {
    var kap = $('#raflar');
    if (!kap) return;
    var liste = suzulmus();
    kap.classList.toggle('sessiz', !!sessiz);
    vitrinTemizle();
    kap.innerHTML = '';
    kap.classList.remove('vitrin');

    if (!liste.length) {
      kap.appendChild(bosDurum());
      return;
    }

    if (vitrinKipi()) { vitrinCiz(kap, liste); return; }

    /* rafları ölçüye göre böl — kitap sırtı dönük durduğu için
       yatayda kapladığı yer cilt kalınlığı kadardır */
    var genislik = kap.clientWidth || 1100;
    var bosluk = 6;
    var dolgu = 2 * Math.min(40, Math.max(16, genislik * 0.024));   /* .raf__kitaplar yan dolgusu */
    var ekleYuvasi = genislik < 760 ? 66 : 100;                     /* son raftaki "yeni" yuvası */
    var kullanilabilir = Math.max(120, genislik - dolgu - ekleYuvasi);
    var satirlar = [], simdiki = [], toplam = 0;

    liste.forEach(function (k) {
      /* Kullanıcının kalınlık ayarı yerleşime de yansımalı, yoksa kitaplar
         görsel olarak incelirken yerleşimde eski yerlerini kaplıyor. */
      var yer = Math.min(100, KT.kalinlik(k.sayfaSayisi, KT.kitap3d.kalinlikCarpani(k))) + bosluk;
      if (toplam + yer > kullanilabilir && simdiki.length) {
        satirlar.push(simdiki); simdiki = []; toplam = 0;
      }
      simdiki.push(k); toplam += yer;
    });
    if (simdiki.length) satirlar.push(simdiki);

    var sayac = 0;
    satirlar.forEach(function (satir, i) {
      var raf = el('div', { sinif: 'raf', stil: 'animation-delay:' + (i * 90) + 'ms' });
      var kitaplar = el('div', { sinif: 'raf__kitaplar' });
      satir.forEach(function (k) { kitaplar.appendChild(kitapOgesi(k, sayac++)); });

      if (i === satirlar.length - 1) {
        kitaplar.appendChild(el('button', {
          sinif: 'raf-ekle',
          html: KT.simge('arti') + '<span>Yeni</span>',
          onclick: function () { KT.ekle.baslat(); }
        }));
      }
      raf.appendChild(kitaplar);
      raf.appendChild(el('div', { sinif: 'raf__tahta' }));
      raf.appendChild(el('span', { sinif: 'raf__etiket', metin: (ROMEN[i] || (i + 1)) + '. Raf' }));
      kap.appendChild(raf);
    });
  }

  function bosDurum() {
    var arama = durum.arama.trim();
    var kok = el('div', { sinif: 'bos' });

    if (arama || durum.suzgec !== 'hepsi') {
      kok.appendChild(el('h2', { metin: 'Burada bir şey yok' }));
      kok.appendChild(el('p', {
        metin: arama
          ? '“' + arama + '” aramasına uyan kitap bulunamadı.'
          : 'Bu bölümde henüz kitap yok.'
      }));
      kok.appendChild(el('div', { sinif: 'bos__dugmeler' },
        el('button', {
          sinif: 'dugme', metin: 'Süzgeci temizle',
          onclick: function () {
            durum.arama = ''; durum.suzgec = 'hepsi';
            var g = $('#araKutusu'); if (g) g.value = '';
            KT.$$('#suzgec [data-suzgec]').forEach(function (d) {
              d.setAttribute('aria-pressed', String(d.dataset.suzgec === 'hepsi'));
            });
            ciz();
          }
        })
      ));
      return kok;
    }

    var sahne = el('div', { sinif: 'bos__sahne' });
    var ornek = KT.kitap3d.yap(
      { ad: 'İlk Kitabın', yazar: 'Sen', sayfaSayisi: 180, renk: '#2E3254' },
      { boy: 210, durgun: false }
    );
    sahne.appendChild(ornek);
    kok.appendChild(sahne);
    kok.appendChild(el('h2', { metin: 'Rafların henüz boş' }));
    kok.appendChild(el('p', {
      metin: 'Bir PDF bırak; sistem sayfa sayısını ölçüp o kalınlıkta bir cilt doksun. Ya da boş bir kitap açıp ilk cümleni yaz.'
    }));
    kok.appendChild(el('div', { sinif: 'bos__dugmeler' },
      el('button', {
        sinif: 'dugme dugme--birincil', html: KT.simge('yukle') + ' Kitap Ekle',
        onclick: function () { KT.ekle.pdfSihirbazi(); }
      }),
      el('button', {
        sinif: 'dugme', html: KT.simge('kalem') + ' Kitap Yaz',
        onclick: function () { KT.ekle.yazmaSihirbazi(); }
      })
    ));
    setTimeout(function () {
      KT.kitap3d.dondur(ornek, ornek, { baslangicY: -28, baslangicX: -8 });
    }, 30);
    return kok;
  }

  /* ============================================================
     Kitap sahnesi (detay)
     ============================================================ */
  var detayDurum = { id: null, kok: null };

  function detayGoster(id) {
    var kitap = durum.kitaplar.filter(function (k) { return k.id === id; })[0];
    if (!kitap) {
      return KT.depo.kitap(id).then(function (k) {
        if (!k) { KT.bildir('Kitap bulunamadı.', 'hata'); KT.git('raf'); return; }
        durum.kitaplar.push(k);
        return detayGoster(id);
      });
    }
    detayDurum.id = id;

    return kapakUrl(id).then(function (yuzler) {
      var sahne = $('#detaySahne');
      var yuva = $('#detayKitap');
      yuva.innerHTML = '';
      sahne.classList.remove('suruklendi');

      var oran = kitap.oran || 0.707;
      var fig = KT.kitap3d.yap(kitap, {
        boy: Math.round(Math.min(356, 300 / oran)),   /* yatay kitaplar sahneyi taşırmasın */
        kapakUrl: yuzler.on,
        arkaKapakUrl: yuzler.arka,
        sirtUrl: yuzler.sirt,
        olcuRozeti: true
      });
      yuva.appendChild(fig);
      detayDurum.kok = fig;

      KT.kitap3d.dondur(fig, sahne, {
        baslangicY: -28, baslangicX: -8,
        tiklayinca: function () { KT.kitap3d.ac(fig); }
      });

      detayBilgiCiz(kitap);
    });
  }

  function detayBilgiCiz(kitap) {
    var kap = $('#detayBilgi');
    kap.innerHTML = '';

    kap.appendChild(el('span', {
      sinif: 'uststart',
      metin: kitap.tur === 'yazma' ? 'Elyazması · Kendi Kitabın'
           : (kitap.icerik === 'metin' ? 'Aktarılan · Yeniden Dizildi' : 'Aktarılan · Sayfa Görüntüsü')
    }));
    kap.appendChild(el('h1', { sinif: 'detay__ad', metin: kitap.ad }));
    kap.appendChild(el('p', { sinif: 'detay__yazar', metin: kitap.yazar || 'Bilinmeyen Yazar' }));

    var kunye = el('div', { sinif: 'detay__kunye' });
    var satirlar = [
      ['Sayfa', KT.sayi(kitap.sayfaSayisi || 0)],
      ['Cilt kalınlığı', KT.kalinlik(kitap.sayfaSayisi) + ' px']
    ];
    if (kitap.harf) satirlar.push(['Yazılan harf', KT.sayi(kitap.harf)]);
    satirlar.push(['Rafa girişi', KT.tarih(kitap.olusturma)]);
    satirlar.forEach(function (v) {
      kunye.appendChild(el('div', null,
        el('span', { sinif: 'sayac__deger', stil: 'font-size:22px', metin: v[1] }),
        el('span', { sinif: 'sayac__ad', metin: v[0] })
      ));
    });
    kap.appendChild(kunye);

    /* okuma ilerlemesi */
    var okunan = Math.max(1, kitap.okunanSayfa || 1);
    var oran = Math.min(100, Math.round(okunan / Math.max(1, kitap.sayfaSayisi || 1) * 100));
    if (okunan > 1) {
      var ilerleme = el('div', { sinif: 'detay__ilerleme' });
      ilerleme.appendChild(el('div', { sinif: 'detay__ilerleme__ust' },
        el('span', { metin: 'Kaldığın yer: ' + KT.sayi(okunan) + '. sayfa' }),
        el('span', { metin: '%' + oran })
      ));
      var cubuk = el('div', { sinif: 'ilerle' });
      var dolu = el('div', { sinif: 'ilerle__dolu' });
      cubuk.appendChild(dolu);
      ilerleme.appendChild(cubuk);
      kap.appendChild(ilerleme);
      requestAnimationFrame(function () { dolu.style.width = oran + '%'; });
    }

    /* ana düğmeler */
    var dugmeler = el('div', { sinif: 'detay__dugmeler' });
    dugmeler.appendChild(el('button', {
      sinif: 'dugme dugme--birincil',
      html: KT.simge('oku') + (okunan > 1 ? ' Okumaya devam et' : ' Oku'),
      onclick: function () { KT.git('okuma', kitap.id); }
    }));
    if (kitap.tur === 'yazma') {
      dugmeler.appendChild(el('button', {
        sinif: 'dugme', html: KT.simge('kalem') + ' Yazmaya devam et',
        onclick: function () { KT.git('yazma', kitap.id); }
      }));
    }
    dugmeler.appendChild(el('button', {
      sinif: 'dugme dugme--hayalet', html: KT.simge('geri') + ' Rafa dön',
      onclick: function () { KT.git('raf'); }
    }));
    kap.appendChild(dugmeler);

    /* ikincil işlemler */
    var ikincil = el('div', { sinif: 'detay__ikincil' });
    /* Üç ayrı kapak düğmesi yerine tek giriş: alt seçenekler kendi
       penceresinde kategorize ediliyor (bkz. kapakMenusu). */
    ikincil.appendChild(el('button', {
      sinif: 'dugme dugme--kucuk', html: KT.simge('resim') + ' Kapak resmi',
      onclick: function () { kapakMenusu(kitap); }
    }));
    ikincil.appendChild(el('button', {
      sinif: 'dugme dugme--kucuk', metin: 'Boyut',
      onclick: function () { olcuDuzenle(kitap); }
    }));
    ikincil.appendChild(el('button', {
      sinif: 'dugme dugme--kucuk', html: KT.simge('kalem') + ' Adı / yazarı',
      onclick: function () { kunyeDuzenle(kitap); }
    }));
    ikincil.appendChild(el('button', {
      sinif: 'dugme dugme--kucuk', metin: 'Cilt rengi',
      onclick: function () { renkDegistir(kitap); }
    }));
    ikincil.appendChild(el('button', {
      sinif: 'dugme dugme--kucuk', html: KT.simge('yukle') + ' PDF olarak indir',
      onclick: function (e) { pdfeAktar(kitap, e.currentTarget); }
    }));
    ikincil.appendChild(el('button', {
      sinif: 'dugme dugme--kucuk dugme--tehlike', html: KT.simge('cop') + ' Sil',
      onclick: function () { kitabiSil(kitap); }
    }));
    kap.appendChild(ikincil);
  }

  /* ---------- PDF olarak indirme ---------- */
  function pdfeAktar(kitap, dugme) {
    /* Taranmış PDF'lerde özgün dosya duruyor; onu doğrudan verelim. */
    if (kitap.tur === 'pdf' && kitap.icerik !== 'metin') {
      KT.depo.dosya(kitap.id).then(function (dd) {
        if (dd && dd.pdf) {
          KT.pdfYaz.indir(dd.pdf, dosyaAdi(kitap));
          KT.bildir('Özgün PDF indirildi.');
        } else {
          KT.bildir('Bu kitabın PDF dosyası bulunamadı.', 'hata');
        }
      });
      return;
    }

    kaliteSor(kitap).then(function (kalite) {
      if (!kalite) return;
      var eskiHtml = dugme.innerHTML;
      dugme.setAttribute('disabled', 'disabled');
      dugme.textContent = 'Hazırlanıyor…';

      KT.pdfYaz.disaAktar(kitap.id, function (yapilan, toplam) {
        dugme.textContent = 'Sayfa ' + yapilan + ' / ' + toplam;
      }, kalite).then(function (blob) {
        KT.pdfYaz.indir(blob, dosyaAdi(kitap));
        KT.bildir('PDF indirildi · ' + Math.round(blob.size / 1024) + ' KB');
      }).catch(function (h) {
        console.error(h);
        KT.bildir(h.message || 'PDF oluşturulamadı.', 'hata');
      }).then(function () {
        dugme.removeAttribute('disabled');
        dugme.innerHTML = eskiHtml;
      });
    });
  }

  /** PDF kalitesi: sayfa sayısına göre kabaca dosya boyutu da gösterilir. */
  function kaliteSor(kitap) {
    return new Promise(function (coz) {
      var secim = null;
      var sayfa = kitap.sayfaSayisi || 1;
      var govde = el('div', { sinif: 'secim', stil: 'flex-direction:column;gap:10px' });

      [['ekran', 120], ['baski', 245]].forEach(function (v) {
        var k = KT.pdfYaz.KALITELER[v[0]];
        var tahmin = Math.round(sayfa * v[1] / 1024);
        govde.appendChild(el('button', {
          type: 'button', sinif: 'secim__ogesi', stil: 'text-align:left;padding:14px 16px',
          onclick: function () { secim = v[0]; KT.kipKapat(); }
        },
          el('div', { stil: 'font-size:15px', metin: k.ad + ' · yaklaşık ' + (tahmin < 1 ? '1' : tahmin) + ' MB' }),
          el('div', { sinif: 'ayar-satiri__alt', metin: k.not })
        ));
      });

      KT.kipAc({
        ustlik: 'PDF olarak indir',
        baslik: 'Hangi kalitede?',
        altlik: KT.sayfaSozu(sayfa) + ' · sayfalar yazı tipi, renk ve görselleriyle birlikte aktarılır.',
        dar: true, govde: govde,
        kapaninca: function () { coz(secim); }
      });
    });
  }

  function dosyaAdi(kitap) {
    var ad = (kitap.ad || 'Kitap').replace(/[\\/:*?"<>|]+/g, '-').trim();
    return ad + '.pdf';
  }

  /* ---------- detay işlemleri ---------- */
  /* ============================================================
     Kapak resmi menüsü
     ------------------------------------------------------------
     Tek düğmeden açılan iki katmanlı menü; kullanıcı karmaşık bir
     panelin ortasında kalmıyor:

       Kapak resmi
         ├─ Ön kapak      → yükle / mevcudu sil
         ├─ Arka kapak    → yükle / mevcudu sil
         ├─ Kitap sırtı   → yükle / mevcudu sil
         └─ Yüklenen tüm kapakları kaldır

     "Sil" seçeneği yalnız o yüz için gerçekten yüklenmiş bir görsel
     varsa etkin olur.
     ============================================================ */
  var KAPAK_YUZLERI = [
    { alan: 'kapak',     ad: 'Ön kapak',    enBuyuk: 900 },
    { alan: 'arkaKapak', ad: 'Arka kapak',  enBuyuk: 900 },
    { alan: 'sirt',      ad: 'Kitap sırtı', enBuyuk: 600 }
  ];

  function kapakMenusu(kitap) {
    KT.depo.dosya(kitap.id).then(function (dosyalar) {
      var d = dosyalar || {};
      var govde = el('div');

      KAPAK_YUZLERI.forEach(function (y) {
        var varMi = !!d[y.alan];
        govde.appendChild(el('div', { sinif: 'ayar-satiri' },
          el('div', null,
            el('div', { sinif: 'ayar-satiri__ad', metin: y.ad }),
            el('div', { sinif: 'ayar-satiri__alt',
              metin: varMi ? 'Yüklü bir görsel var.' : 'Henüz görsel yüklenmedi.' })
          ),
          el('button', {
            sinif: 'dugme dugme--kucuk',
            metin: y.ad + ' yükle',
            onclick: function () { KT.kipKapat(); setTimeout(function () { yuzMenusu(kitap, y, varMi); }, 220); }
          })
        ));
      });

      var hepsiVar = KAPAK_YUZLERI.some(function (y) { return !!d[y.alan]; });
      var kaldirD = el('button', {
        sinif: 'dugme dugme--kucuk dugme--tehlike',
        metin: 'Yüklenen tüm kapakları kaldır',
        onclick: function () {
          KT.onay('Bütün kapak görselleri kaldırılsın mı?',
            'Ön kapak, arka kapak ve kitap sırtı için yüklediğin görseller silinir. ' +
            'Kitabın kendisine, sayfalarına ve okuma ilerlemene dokunulmaz.',
            'Hepsini kaldır', true).then(function (evet) {
              if (!evet) return;
              var bos = {};
              KAPAK_YUZLERI.forEach(function (y) { bos[y.alan] = null; });
              KT.depo.dosyaYaz(kitap.id, bos).then(function () {
                kapakUnut(kitap.id);
                KT.kipKapat();
                KT.bildir('Kapak görselleri kaldırıldı.');
                return yenile();
              }).then(function () { detayGoster(kitap.id); });
            });
        }
      });
      if (!hepsiVar) kaldirD.setAttribute('disabled', 'disabled');

      govde.appendChild(el('div', { sinif: 'ayar-satiri' },
        el('div', null,
          el('div', { sinif: 'ayar-satiri__ad', metin: 'Tümünü kaldır' }),
          el('div', { sinif: 'ayar-satiri__alt',
            metin: hepsiVar ? 'Üç yüz için yüklenmiş bütün görseller silinir.'
                            : 'Kaldırılacak yüklenmiş görsel yok.' })
        ),
        kaldirD
      ));

      KT.kipAc({
        ustlik: 'Kapak resmi', baslik: kitap.ad || 'Kitap',
        dar: true,
        altlik: 'Hangi yüzü değiştireceğini seç. Yüklediğin görseli uygulamadan önce kırpabilirsin.',
        govde: govde
      });
    });
  }

  /** İkinci katman: bir yüz için yükle / sil. */
  function yuzMenusu(kitap, yuz, varMi) {
    var govde = el('div');

    govde.appendChild(el('div', { sinif: 'ayar-satiri' },
      el('div', null,
        el('div', { sinif: 'ayar-satiri__ad', metin: 'Kapak resmini yükle' }),
        el('div', { sinif: 'ayar-satiri__alt',
          metin: 'Bilgisayarından bir görsel seç; uygulamadan önce kırpma ekranı açılır.' })
      ),
      el('button', {
        sinif: 'dugme dugme--kucuk dugme--birincil', metin: 'Görsel seç',
        onclick: function () { KT.kipKapat(); setTimeout(function () { yuzYukle(kitap, yuz); }, 220); }
      })
    ));

    var silD = el('button', {
      sinif: 'dugme dugme--kucuk dugme--tehlike', metin: 'Mevcut kapağı sil',
      onclick: function () {
        var bos = {};
        bos[yuz.alan] = null;
        KT.depo.dosyaYaz(kitap.id, bos).then(function () {
          kapakUnut(kitap.id);
          KT.kipKapat();
          KT.bildir(yuz.ad + ' kaldırıldı.');
          return yenile();
        }).then(function () { detayGoster(kitap.id); });
      }
    });
    if (!varMi) silD.setAttribute('disabled', 'disabled');

    govde.appendChild(el('div', { sinif: 'ayar-satiri' },
      el('div', null,
        el('div', { sinif: 'ayar-satiri__ad', metin: 'Mevcut kapağı sil' }),
        el('div', { sinif: 'ayar-satiri__alt',
          metin: varMi ? 'Yüklediğin görsel kaldırılır, mevcut cilt tasarımı geri gelir.'
                       : 'Bu yüz için yüklenmiş bir görsel yok.' })
      ),
      silD
    ));

    govde.appendChild(el('div', { sinif: 'detay__dugmeler', stil: 'margin-top:18px' },
      el('button', {
        sinif: 'dugme dugme--hayalet', metin: '← Kapak menüsüne dön',
        onclick: function () { KT.kipKapat(); setTimeout(function () { kapakMenusu(kitap); }, 220); }
      })
    ));

    KT.kipAc({
      ustlik: 'Kapak resmi', baslik: yuz.ad, dar: true, govde: govde
    });
  }

  /** Dosya seç → kırp → uygula. */
  function yuzYukle(kitap, yuz) {
    KT.dosyaSec('image/*').then(function (dosya) {
      if (!dosya) return;
      return KT.gorsel.kirp(dosya, { baslik: yuz.ad + ' — kırp' }).then(function (kirpilmis) {
        if (!kirpilmis) return;          /* vazgeçildi */
        var analiz = null;
        return KT.resimKucult(kirpilmis, yuz.enBuyuk, 0.9)
          .then(function (b) {
          /* Cilt rengi yalnız ÖN kapaktan çıkarılır. */
          var soz = yuz.alan === 'kapak'
            ? KT.gorselAnalizi(b).then(function (a) { analiz = a; })
            : Promise.resolve();
          return soz.then(function () {
            var alanlar = {};
            alanlar[yuz.alan] = b;
            return KT.depo.dosyaYaz(kitap.id, alanlar);
          });
        }).then(function () {
          kapakUnut(kitap.id);
          /* Kitabın en/boy oranına DOKUNULMAZ: oran değişince kapak eni,
             onunla birlikte cilt kalınlığı da değişiyordu (kitap inceliyordu).
             Kırpılan görsel, yüzü kırpmayan object-fit ile aynen gösteriliyor
             (css/book3d.css → .kk--on img.kapak-resmi). */
          var yama = {};
          if (analiz) { yama.kapakTipi = 'resim'; yama.renk = analiz.renk; }
          if (Object.keys(yama).length) return KT.depo.yamala(kitap.id, yama);
        }).then(function () {
          KT.bildir(yuz.ad + ' güncellendi.');
          return yenile();
        }).then(function () { detayGoster(kitap.id); });
      });
    }).catch(function (h) {
      console.error(h);
      KT.bildir(h.message || 'Görsel yüklenemedi.', 'hata');
    });
  }

  function kapakDegistir(kitap) {
    KT.dosyaSec('image/*').then(function (d) {
      if (!d) return;
      var analiz = null;
      return KT.resimKucult(d, 900, 0.88).then(function (b) {
        return KT.gorselAnalizi(b).then(function (a) {
          analiz = a;
          return KT.depo.dosyaYaz(kitap.id, { kapak: b });
        });
      }).then(function () {
        kapakUnut(kitap.id);
        /* cilt rengi yeni kapağın baskın rengine döner */
        return KT.depo.yamala(kitap.id, { kapakTipi: 'resim', renk: analiz.renk });
      }).then(function () {
        KT.bildir('Kapak değişti.');
        return yenile();
      }).then(function () { detayGoster(kitap.id); });
    }).catch(function (h) { KT.bildir(h.message || 'Kapak yüklenemedi.', 'hata'); });
  }

  /**
   * Arka kapak ya da sırt görselini kullanıcının kendi dosyasından alır.
   * Hem PDF'ten gelen hem elle yazılan kitaplar için çalışır. Görsel
   * IndexedDB'de saklanır ve bulunan baskının adresini geçersiz kılar —
   * kullanıcının kendi seçimi her zaman önce gelir.
   */
  function yuzDegistir(kitap, alan) {
    var adlar = { arkaKapak: 'Arka kapak', sirt: 'Kitap sırtı' };
    /* Sırt dar ve uzun bir şerit; ön kapak kadar geniş çözünürlük gerekmez. */
    var enBuyuk = alan === 'sirt' ? 600 : 900;

    KT.dosyaSec('image/*').then(function (d) {
      if (!d) return;
      return KT.resimKucult(d, enBuyuk, 0.88).then(function (b) {
        var alanlar = {};
        alanlar[alan] = b;
        return KT.depo.dosyaYaz(kitap.id, alanlar);
      }).then(function () {
        kapakUnut(kitap.id);
        KT.bildir((adlar[alan] || 'Görsel') + ' eklendi.');
        return yenile();
      }).then(function () { detayGoster(kitap.id); });
    }).catch(function (h) {
      KT.bildir(h.message || 'Görsel yüklenemedi.', 'hata');
    });
  }

  /**
   * Kitabın rafta görünen kalınlığı ve boyu.
   * SAYFA SAYISINA DOKUNMAZ: 1200 sayfalık bir kitap ince görünebilir,
   * içindeki sayfa sayısı aynı kalır. Sınırlar rafın düzeni bozulmasın
   * diye kitap3d'de tanımlı (KT.kitap3d.SINIR).
   */
  function olcuDuzenle(kitap) {
    var S = KT.kitap3d.SINIR;
    var kalinlik = KT.kitap3d.kalinlikCarpani(kitap);
    var boy = KT.kitap3d.boyCarpani(kitap);

    var onizYuva = el('div', { sinif: 'olcu-oniz' });
    var kalinlikDeger = el('span', { sinif: 'olcu-satir__deger' });
    var boyDeger = el('span', { sinif: 'olcu-satir__deger' });

    var kalinlikG = el('input', {
      type: 'range', sinif: 'okuma__kaydirac',
      min: String(S.kalinlikEnAz), max: String(S.kalinlikEnCok), step: '0.05',
      value: String(kalinlik)
    });
    var boyG = el('input', {
      type: 'range', sinif: 'okuma__kaydirac',
      min: String(S.boyEnAz), max: String(S.boyEnCok), step: '0.05',
      value: String(boy)
    });

    function onizle() {
      kalinlik = parseFloat(kalinlikG.value);
      boy = parseFloat(boyG.value);
      kalinlikDeger.textContent = '×' + kalinlik.toFixed(2);
      boyDeger.textContent = '×' + boy.toFixed(2);

      var yuzler = durum.kapaklar[kitap.id] || {};
      var gecici = Object.assign({}, kitap, { kalinlikCarpani: kalinlik, boyCarpani: boy });
      onizYuva.innerHTML = '';
      onizYuva.appendChild(KT.kitap3d.yap(gecici, {
        boy: 190, kapakUrl: yuzler.on, arkaKapakUrl: yuzler.arka, sirtUrl: yuzler.sirt,
        durgun: true, yaprakli: false, golge: false
      }));
    }
    kalinlikG.addEventListener('input', onizle);
    boyG.addEventListener('input', onizle);

    var govde = el('div', null,
      onizYuva,
      el('div', { sinif: 'olcu-satir' },
        el('span', { sinif: 'olcu-satir__ad', metin: 'Kalınlık' }), kalinlikG, kalinlikDeger),
      el('div', { sinif: 'olcu-satir' },
        el('span', { sinif: 'olcu-satir__ad', metin: 'Boy' }), boyG, boyDeger),
      el('p', { sinif: 'ayar-satiri__alt', stil: 'margin:14px 0 0', metin:
        'Bu ayar yalnız görünümü değiştirir; kitabın sayfa sayısı (' +
        KT.sayfaSozu(kitap.sayfaSayisi) + ') aynı kalır.' }),
      el('div', { sinif: 'detay__dugmeler', stil: 'margin-top:18px' },
        el('button', {
          sinif: 'dugme dugme--hayalet', metin: 'Sıfırla',
          onclick: function () {
            kalinlikG.value = '1'; boyG.value = '1'; onizle();
          }
        }),
        el('button', {
          sinif: 'dugme dugme--birincil', metin: 'Kaydet',
          onclick: function () {
            KT.depo.yamala(kitap.id, {
              kalinlikCarpani: parseFloat(kalinlikG.value),
              boyCarpani: parseFloat(boyG.value)
            }).then(function () {
              KT.kipKapat();
              KT.bildir('Kitabın boyutu güncellendi.');
              return yenile();
            }).then(function () { detayGoster(kitap.id); });
          }
        })
      )
    );

    KT.kipAc({
      ustlik: 'Görünüm', baslik: 'Kitabın boyutu', dar: true,
      altlik: 'Rafta nasıl duracağını ayarla. Sayfa sayısı değişmez.',
      govde: govde
    });
    onizle();
  }

  function kunyeDuzenle(kitap) {
    var adG = el('input', { sinif: 'girdi', value: kitap.ad || '', maxlength: '90' });
    var yzG = el('input', { sinif: 'girdi', value: kitap.yazar || '', maxlength: '60' });
    var govde = el('div', null,
      el('label', { sinif: 'alan' }, el('span', { sinif: 'alan__etiket', metin: 'Kitap adı' }), adG),
      el('label', { sinif: 'alan' }, el('span', { sinif: 'alan__etiket', metin: 'Yazar' }), yzG),
      el('div', { sinif: 'detay__dugmeler' },
        el('button', { sinif: 'dugme dugme--hayalet', metin: 'Vazgeç', onclick: function () { KT.kipKapat(); } }),
        el('button', {
          sinif: 'dugme dugme--birincil', metin: 'Kaydet',
          onclick: function () {
            var ad = adG.value.trim() || 'Adsız Kitap';
            KT.depo.yamala(kitap.id, { ad: ad, yazar: yzG.value.trim() }).then(function () {
              KT.kipKapat();
              KT.bildir('Künye güncellendi.');
              return yenile();
            }).then(function () { detayGoster(kitap.id); });
          }
        })
      )
    );
    KT.kipAc({ baslik: 'Künyeyi düzenle', dar: true, govde: govde });
    setTimeout(function () { adG.focus(); adG.select(); }, 80);
  }

  function renkDegistir(kitap) {
    var secili = KT.kitap3d.renkSec(kitap);
    var satir = el('div', { sinif: 'renkler', stil: 'margin:6px 0 22px' });
    KT.kitap3d.RENKLER.forEach(function (r) {
      satir.appendChild(el('button', {
        stil: 'background:' + r.kod, title: r.ad, 'aria-label': r.ad,
        'aria-pressed': String(r.kod === secili),
        onclick: function () {
          KT.depo.yamala(kitap.id, { renk: r.kod }).then(function () {
            KT.kipKapat();
            return yenile();
          }).then(function () { detayGoster(kitap.id); });
        }
      }));
    });
    KT.kipAc({
      baslik: 'Cilt rengi', dar: true,
      altlik: 'Kapak görseli yoksa bu renk kapağa ve sırta işlenir.',
      govde: satir
    });
  }

  function kitabiSil(kitap) {
    KT.onay(
      'Bu kitap silinsin mi?',
      '“' + kitap.ad + '” raftan kaldırılacak. Dosyası ve yazdıkların da silinir; bu işlem geri alınamaz.',
      'Evet, sil', true
    ).then(function (evet) {
      if (!evet) return;
      KT.pdf.unut(kitap.id);
      kapakUnut(kitap.id);
      return KT.depo.sil(kitap.id).then(function () {
        KT.bildir('Kitap silindi.');
        KT.git('raf');
        return yenile();
      });
    });
  }

  /* ---------- süzgeç / arama bağlantıları ---------- */
  function baglantilar() {
    var ara = $('#araKutusu');
    if (ara) {
      var z = null;
      ara.addEventListener('input', function () {
        clearTimeout(z);
        z = setTimeout(function () { durum.arama = ara.value; ciz(true); }, 200);
      });
    }
    KT.$$('#suzgec [data-suzgec]').forEach(function (d) {
      d.addEventListener('click', function () {
        durum.suzgec = d.dataset.suzgec;
        KT.$$('#suzgec [data-suzgec]').forEach(function (b) {
          b.setAttribute('aria-pressed', String(b === d));
        });
        ciz(true);
      });
    });

    KT.$$('#sira [data-sira]').forEach(function (d) {
      d.addEventListener('click', function () { siraSec(d.dataset.sira); });
      d.setAttribute('aria-pressed', String(d.dataset.sira === siraKipi()));
    });
    surukBaglantilari();
    var zamanlayici = null;
    window.addEventListener('resize', function () {
      clearTimeout(zamanlayici);
      zamanlayici = setTimeout(function () {
        if (document.documentElement.dataset.ekran === 'raf') ciz(true);
      }, 220);
    });
  }

  KT.raf = {
    yenile: yenile,
    ciz: ciz,
    baglantilar: baglantilar,
    kitaplar: function () { return durum.kitaplar; },
    kitapBul: function (id) { return durum.kitaplar.filter(function (k) { return k.id === id; })[0] || null; },
    kapakUrl: kapakUrl,
    kapakUnut: kapakUnut,
    detayGoster: detayGoster
  };

})(window.KT);
