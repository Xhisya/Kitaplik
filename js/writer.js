/* ============================================================
   Kitaplık · yazma ekranı
   Aktif sayfa sağda yazılır, solda bir önceki sayfa görünür.
   ============================================================ */
window.KT = window.KT || {};

(function (KT) {
  'use strict';

  var $ = KT.$, el = KT.el;

  var d = {
    kitap: null,
    sayfalar: [],
    bicimler: [],       /* sayfa başına {font, punto, renk, hiza} */
    renkler: [],        /* sayfa başına [{b, s, renk}] — imleçle boyanan aralıklar */
    sonSecim: null,
    sonMetin: '',
    gorseller: [],      /* sayfa başına [{id, x, y, en, opaklik, eskiz, onde}] */
    stickerlar: [],     /* sayfa başına sticker kayıtları */
    kutular: [],        /* sayfa başına metin kutuları */
    gorselHarita: {},   /* gorselId -> {ham, eskiz, oran} adresleri */
    secili: null,       /* seçili görselin id'si */
    aktif: 0,
    kayitZaman: null,
    kirli: false,
    yakinlik: 1, kx: 0, ky: 0
  };

  var bicimCubugu = null;

  /* ---------- biçim ----------
     Biçim kitap boyunca akar: bir sayfada değiştirilince, kendi biçimi
     yazılmamış sonraki sayfalar da onu sürdürür. Basılı kitap mantığı budur;
     her sayfada yeniden ayarlamak gerekmez. */
  function bicimAl(i) {
    if (i === undefined) i = d.aktif;
    for (var j = i; j >= 0; j--) {
      if (d.bicimler[j]) return KT.bicim.duzelt(d.bicimler[j]);
    }
    return KT.bicim.duzelt(null);
  }

  function bicimYaz(bicim) {
    d.bicimler[d.aktif] = bicim;
    bicimUygula();
    if (bicimCubugu) bicimCubugu.tazele(bicim, secimBicimi());
    kirlet();
  }

  /* ---------- sayfa (kâğıt) rengi ----------
     Kitap kaydında saklanır; hem yazma hem okuma ekranında geçerlidir.
     Sayfanın kendi rengi verilmezse mevcut kâğıt dokusu korunur. */
  function sayfaRengiSec(kod) {
    if (!d.kitap) return;
    if (!/^#[0-9a-fA-F]{6}$/.test(String(kod || ''))) return;
    d.kitap.sayfaRengi = kod;
    sayfaRenginiUygula();
    KT.depo.yamala(d.kitap.id, { sayfaRengi: kod }).catch(function () {});
  }

  function sayfaRenginiUygula() {
    var ekran = $('.yazma');
    if (!ekran) return;
    var renk = d.kitap && d.kitap.sayfaRengi;
    if (renk) {
      ekran.style.setProperty('--kagit-renk', renk);
      /* Koyu kâğıtta yazı otomatik açılır, yoksa okunmaz. */
      ekran.style.setProperty('--kagit-metin', KT.aciklik(renk) > 0.5 ? '#2A2D4B' : '#EFEDE3');
      ekran.classList.add('kagit-ozel');
    } else {
      ekran.style.removeProperty('--kagit-renk');
      ekran.style.removeProperty('--kagit-metin');
      ekran.classList.remove('kagit-ozel');
    }
  }

  /* ---------- kullanıcının yazı tipi ----------
     Font dosyası kitapla birlikte IndexedDB'ye yazılır; kitap yeniden
     açıldığında ac() içinde AYNI SIRAYLA geri yüklenir — biçim kayıtları
     font dizinine baktığı için sıra kararlı olmalı. Dışarı hiçbir şey gitmez. */
  function ozelFontKaydet(dosya) {
    if (!d.kitap) return;
    KT.depo.dosya(d.kitap.id).then(function (mevcut) {
      var liste = (mevcut && mevcut.fontlar) || [];
      liste.push({ ad: dosya.name, veri: dosya });
      return KT.depo.dosyaYaz(d.kitap.id, {
        fontlar: liste.slice(0, KT.bicim.OZEL_EN_COK)
      });
    }).catch(function (h) {
      console.warn('[yazma] font saklanamadı:', h && h.message);
    });
  }

  /** Silinen fontu kitabın saklanan listesinden de düşürür. */
  function ozelFontSil(sira) {
    if (!d.kitap || sira < 0) return;
    KT.depo.dosya(d.kitap.id).then(function (mevcut) {
      var liste = (mevcut && mevcut.fontlar) || [];
      if (sira >= liste.length) return null;
      liste.splice(sira, 1);
      return KT.depo.dosyaYaz(d.kitap.id, { fontlar: liste });
    }).catch(function (h) {
      console.warn('[yazma] font silinemedi:', h && h.message);
    });
  }

  /* ---------- seçime yazı tipi ----------
     Renkte olduğu gibi: imleçle işaretlenen parça karakter aralığı olarak
     saklanır ve yalnız o parça o fontla çizilir. Seçim yoksa sayfanın
     genel yazı tipi değişir. */
  function fontSecildi(dizin) {
    var secim = d.sonSecim;
    var yazac = $('#yazac');
    if (secim && yazac && secim.s > secim.b && secim.s <= yazac.value.length) {
      d.renkler[d.aktif] = KT.bicim.aralikEkle(renkListesi(), secim.b, secim.s, { font: dizin });
      boyaCiz();
      kirlet();
      var kelime = yazac.value.slice(secim.b, secim.s).trim();
      KT.bildir('“' + KT.kisalt(kelime, 24) + '” için yazı tipi değişti.');
      return true;
    }
    return false;
  }

  /* ---------- seçime kalın / italik / boy ----------
     Renk ve yazı tipiyle aynı yol: işaretlenen parça karakter aralığı
     olarak saklanıyor, sayfanın düz metni hiç değişmiyor. Seçim yoksa
     false döner ve çağıran sayfanın geneline uygular. */
  function seciliAralik() {
    var secim = d.sonSecim;
    var yazac = $('#yazac');
    if (!secim || !yazac) return null;
    if (secim.s <= secim.b || secim.s > yazac.value.length) return null;
    return secim;
  }

  /** Seçimin şu anki biçimi — çubuk düğmeleri bunu yansıtır. */
  function secimBicimi() {
    var secim = seciliAralik();
    if (!secim) return null;
    var kapsayan = renkListesi().filter(function (r) {
      return r.b <= secim.b && r.s >= secim.s;
    })[0];
    return kapsayan || { b: secim.b, s: secim.s };
  }

  function stilSecildi(alan, acik) {
    var secim = seciliAralik();
    if (!secim) return false;
    var yama = {};
    yama[alan] = acik;
    d.renkler[d.aktif] = KT.bicim.aralikEkle(renkListesi(), secim.b, secim.s, yama);
    boyaCiz();
    kirlet();
    if (bicimCubugu) bicimCubugu.tazele(bicimAl(), secimBicimi());
    var kelime = $('#yazac').value.slice(secim.b, secim.s).trim();
    KT.bildir('“' + KT.kisalt(kelime, 24) + '” ' +
      (alan === 'kalin' ? 'kalınlaştırıldı' : 'italik yapıldı') +
      (acik ? '.' : ' — geri alındı.'));
    return true;
  }

  /**
   * Seçili parçayı büyütür/küçültür.
   * Ölçek sayfanın puntosunun ÜSTÜNE biner (em): sayfa puntosu değişince
   * seçim de onunla birlikte ölçeklenir, oran korunur.
   *
   * Uyarı: boyama katmanı yazacın ARKASINDA aynı kutuda duruyor; parçaya
   * verilen boy harflerin genişliğini değiştirdiği için o satırda imleç
   * biraz kayar. Aynı ödünç seçime yazı tipi verirken de veriliyor
   * (ölçüldü: kalın için 25 harfte ~3 px). Yazacı contenteditable'a
   * çevirmeden bundan kaçınmanın yolu yok.
   */
  function boySecildi(carpan) {
    var secim = seciliAralik();
    if (!secim) return false;
    var kapsayan = renkListesi().filter(function (r) {
      return r.b <= secim.b && r.s >= secim.s;
    })[0];
    var simdiki = (kapsayan && kapsayan.olcek) || 1;
    var olcek = Math.max(0.5, Math.min(3, Math.round(simdiki * carpan * 100) / 100));
    d.renkler[d.aktif] = KT.bicim.aralikEkle(renkListesi(), secim.b, secim.s, { olcek: olcek });
    boyaCiz();
    kirlet();
    if (bicimCubugu) bicimCubugu.tazele(bicimAl(), secimBicimi());
    KT.bildir('Seçili yazı %' + Math.round(olcek * 100) + ' boyunda.');
    return true;
  }

  function bicimUygula() {
    KT.bicim.uygula($('#yazac'), bicimAl());
    boyaCiz();          /* renkli aralık varsa yazaç saydamlığı korunur */
    var solMetin = KT.$('.sayfa__metin', $('#yazmaSol'));
    if (solMetin) KT.bicim.uygula(solMetin, bicimAl(d.aktif - 1));
    dolulukOlc();
  }

  /* ---------- seçime renk verme ----------
     Metin düz kalır; renkli parçalar karakter aralığı olarak saklanır ve
     yazacın ARKASINDAKİ boyama katmanında gösterilir. Yazacın yazısı yalnız
     renkli aralık varken saydamlaşır, imleç ve seçim yine yazaca aittir. */
  function renkListesi(i) {
    if (i === undefined) i = d.aktif;
    return d.renkler[i] || [];
  }

  function boyaCiz() {
    var sag = KT.$('.sayfa--yazilir');
    var yazac = $('#yazac');
    if (!sag || !yazac) return;
    var katman = KT.$('.sayfa__boya', sag);
    var liste = renkListesi();

    var b = bicimAl();
    if (!liste.length) {
      if (katman) katman.remove();
      sag.classList.remove('boyali');
      yazac.style.color = b.renk;        /* kendi yazısı yine görünür */
      yazac.style.caretColor = b.renk;
      return;
    }
    if (!katman) {
      katman = el('div', { sinif: 'sayfa__boya', 'aria-hidden': 'true' });
      sag.insertBefore(katman, yazac);
    }
    /* yazacın ölçüleriyle bire bir aynı kutu; renk değişkene konur ki
       okuma ışığı temaları deviebilsin */
    KT.bicim.uygula(katman, b, true);
    KT.bicim.parcalariDok(katman, yazac.value, liste);
    sag.classList.add('boyali');
    /* Görünen metin artık katman: yazacın kendi yazısı saydamlaşır.
       CSS ile yapılamıyor — biçim rengi satır içi yazıldığı için o kazanıyor. */
    yazac.style.color = 'transparent';
    yazac.style.caretColor = b.renk;
  }

  /** Yazacın son seçimi (renk düğmesine basılınca odak kaybolabilir). */
  function secimiOku() {
    var yazac = $('#yazac');
    if (!yazac) return null;
    var b = yazac.selectionStart, s = yazac.selectionEnd;
    if (b === null || s === null || s <= b) return null;
    return { b: b, s: s };
  }

  function renkSecildi(kod) {
    var secim = d.sonSecim;
    if (secim && secim.s > secim.b && secim.s <= $('#yazac').value.length) {
      /* yalnız imleçle işaretlenen kısmı boya */
      d.renkler[d.aktif] = KT.bicim.aralikEkle(renkListesi(), secim.b, secim.s, kod);
      boyaCiz();
      kirlet();
      var kelime = $('#yazac').value.slice(secim.b, secim.s).trim();
      KT.bildir('“' + KT.kisalt(kelime, 24) + '” boyandı.');
      return;
    }
    var b = bicimAl();
    b.renk = kod;
    bicimYaz(b);
  }

  /** Metin değişince renkli aralıkları kaydırır. */
  function farkBul(eski, yeni) {
    var bas = 0;
    var enAz = Math.min(eski.length, yeni.length);
    while (bas < enAz && eski.charCodeAt(bas) === yeni.charCodeAt(bas)) bas++;
    var sonE = eski.length, sonY = yeni.length;
    while (sonE > bas && sonY > bas && eski.charCodeAt(sonE - 1) === yeni.charCodeAt(sonY - 1)) { sonE--; sonY--; }
    return { bas: bas, silinen: sonE - bas, eklenen: sonY - bas };
  }

  function renkleriKaydir(yeniMetin) {
    var liste = renkListesi();
    if (!liste.length) { d.sonMetin = yeniMetin; return; }
    var f = farkBul(d.sonMetin || '', yeniMetin);
    if (f.silinen || f.eklenen) {
      d.renkler[d.aktif] = KT.bicim.araliklariKaydir(liste, f.bas, f.silinen, f.eklenen);
    }
    d.sonMetin = yeniMetin;
  }

  function hepsineUygula() {
    var b = bicimAl();
    for (var i = 0; i < d.sayfalar.length; i++) d.bicimler[i] = { font: b.font, punto: b.punto, renk: b.renk, hiza: b.hiza };
    bicimUygula();
    kirlet();
    KT.bildir('Biçim bütün sayfalara uygulandı.');
  }

  /* ---------- biçim panelinin kapağı ----------
     Tutamak hem tıklanır hem sürüklenir: yukarı çekilince kapanır, aşağı
     çekilince açılır. Durum ayarlarla birlikte saklanır. */
  function bicimKapagiAyarla(acik, kaydet) {
    var kok = KT.$('.yazma');
    if (!kok) return;
    kok.classList.toggle('yazma--bicimKapali', !acik);
    var t = $('#bicimTutamak');
    if (t) t.setAttribute('aria-expanded', String(acik));
    if (kaydet !== false) KT.ayar.ayarla('bicimAcik', acik);
    setTimeout(olcuAyarla, 450);      /* geçiş bitince sayfa yeniden ölçülür */
  }

  /* ---------- biçim çubuğu kaydırma tuşları ----------
     Çubuk dolunca (16 yazı tipi, renkler, sayfa renkleri, sticker, kutu…)
     dar ekranda yatay kayıyor. İki ucuna birer ok konur: basılı tutunca
     akıcı kayar, tek tıkta bir adım gider. Kaydıracak yer yoksa oklar
     kendiliğinden gizlenir. */
  function cubukKaydirmaKur() {
    var cubuk = KT.$('.bicim-cubugu', $('#yazmaBicim'));
    var kap = $('#yazmaBicim');
    if (!cubuk || !kap || KT.$('.bicim-ok', kap)) return;

    function ok(yon) {
      var d = el('button', {
        type: 'button',
        sinif: 'bicim-ok bicim-ok--' + (yon < 0 ? 'sol' : 'sag'),
        'aria-label': yon < 0 ? 'Paneli sola kaydır' : 'Paneli sağa kaydır',
        title: yon < 0 ? 'Sola kaydır' : 'Sağa kaydır',
        html: KT.simge(yon < 0 ? 'sol' : 'sag')
      });
      var saat = 0;
      function adim(miktar) { cubuk.scrollLeft += yon * miktar; oklariTazele(); }
      d.addEventListener('click', function () { adim(160); });
      d.addEventListener('pointerdown', function () {
        clearInterval(saat);
        saat = setInterval(function () { adim(26); }, 24);
      });
      ['pointerup', 'pointerleave', 'pointercancel'].forEach(function (o) {
        d.addEventListener(o, function () { clearInterval(saat); });
      });
      return d;
    }

    var solOk = ok(-1), sagOk = ok(1);
    kap.appendChild(solOk);
    kap.appendChild(sagOk);

    function oklariTazele() {
      var tasma = cubuk.scrollWidth - cubuk.clientWidth;
      var gerek = tasma > 4;
      kap.classList.toggle('kaydirilir', gerek);
      solOk.disabled = !gerek || cubuk.scrollLeft <= 2;
      sagOk.disabled = !gerek || cubuk.scrollLeft >= tasma - 2;
    }

    cubuk.addEventListener('scroll', oklariTazele, { passive: true });
    window.addEventListener('resize', oklariTazele);
    /* Çubuğun eni yazı tipi eklenip silindikçe de değişiyor; ölçüyü
       gözlemek pencere olayını beklemekten kesin. */
    if (window.ResizeObserver) new ResizeObserver(oklariTazele).observe(cubuk);
    setTimeout(oklariTazele, 60);
  }

  function bicimKapagiKur() {
    var tut = $('#bicimTutamak');
    if (!tut) return;
    var basY = 0, tasindi = false, surukluyor = false;

    tut.addEventListener('pointerdown', function (e) {
      surukluyor = true; tasindi = false; basY = e.clientY;
      try { tut.setPointerCapture(e.pointerId); } catch (h) {}
    });
    tut.addEventListener('pointermove', function (e) {
      if (!surukluyor) return;
      var dy = e.clientY - basY;
      if (Math.abs(dy) < 14) return;
      tasindi = true;
      surukluyor = false;
      bicimKapagiAyarla(dy > 0);      /* aşağı = aç, yukarı = kapat */
    });
    ['pointerup', 'pointercancel'].forEach(function (o) {
      tut.addEventListener(o, function () { surukluyor = false; });
    });
    tut.addEventListener('click', function () {
      if (tasindi) { tasindi = false; return; }
      bicimKapagiAyarla(KT.$('.yazma').classList.contains('yazma--bicimKapali'));
    });

    var ay = KT.ayar.deger();
    bicimKapagiAyarla(ay.bicimAcik !== false, false);
  }

  /* ---------- yakınlaştırma ---------- */
  /* Okuma ekranındakiyle aynı mantık: yalnız transform, yerleşim sabit —
     sayfa ölçüsü ve satır düzeni değişmediği için yazarken kayma olmaz. */
  function yakinlikUygula() {
    var yk = $('#yaziKitap');
    if (!yk) return;
    yk.style.setProperty('--yak', d.yakinlik.toFixed(3));
    yk.style.setProperty('--kx', Math.round(d.kx) + 'px');
    yk.style.setProperty('--ky', Math.round(d.ky) + 'px');
    var g = $('#yazmaYakinlik');
    if (g) g.textContent = '%' + Math.round(d.yakinlik * 100);
  }

  function yakinlikAyarla(deger) {
    d.yakinlik = Math.max(0.6, Math.min(3, deger));
    if (Math.abs(d.yakinlik - 1) < 0.02) { d.yakinlik = 1; d.kx = 0; d.ky = 0; }
    yakinlikUygula();
  }

  /* ---------- yerleşim ---------- */
  function olcuAyarla() {
    var sahne = $('#yazmaSahne'), kitap = $('#yaziKitap');
    if (!sahne || !kitap) return;
    var oran = 0.707;
    var tek = window.innerWidth < 900;
    var st = getComputedStyle(sahne);
    var yatay = parseFloat(st.paddingLeft) + parseFloat(st.paddingRight);
    var dikey = parseFloat(st.paddingTop) + parseFloat(st.paddingBottom);
    var enAlan = sahne.clientWidth - yatay - (tek ? 6 : 110);
    var boyAlan = sahne.clientHeight - dikey - 8;
    kitap.classList.toggle('tek', tek);
    var bolum = tek ? 1 : 2;
    var sw = Math.min(enAlan / bolum, boyAlan * oran);
    var sh = sw / oran;
    if (sh > boyAlan) { sh = boyAlan; sw = sh * oran; }
    kitap.style.setProperty('--sw', Math.floor(sw) + 'px');
    kitap.style.setProperty('--sh', Math.floor(sh) + 'px');
    dolulukOlc();
  }

  /* ---------- çizim ---------- */
  function ciz() {
    var yazac = $('#yazac');
    yazac.value = d.sayfalar[d.aktif] || '';
    $('#yazmaSagNo').textContent = KT.sayi(d.aktif + 1);

    /* sol sayfa: bir öncekinin yankısı */
    var sol = $('#yazmaSol');
    var ic = KT.$('.sayfa__ic', sol);
    var no = KT.$('.sayfa__no', sol);
    ic.innerHTML = '';
    if (d.aktif > 0) {
      var onceki = d.sayfalar[d.aktif - 1] || '';
      ic.appendChild(el('div', {
        sinif: 'sayfa__metin' + (onceki.trim() ? '' : ' sayfa__metin--bos'),
        metin: onceki.trim() ? onceki : 'Önceki sayfa boş'
      }));
      no.textContent = KT.sayi(d.aktif);
    } else {
      ic.appendChild(el('div', {
        sinif: 'sayfa__metin sayfa__metin--bos',
        metin: d.kitap ? (d.kitap.ad || 'Adsız Kitap') : ''
      }));
      no.textContent = '';
    }

    sayfaSeridiCiz();
    sayacCiz();
    bicimUygula();
    if (bicimCubugu) bicimCubugu.tazele(bicimAl(), null);
    gorselleriCiz();
    kutulariCiz();
    d.sonMetin = yazac.value;
    d.sonSecim = null;
    boyaCiz();
    dolulukOlc();
  }

  /* ============================================================
     Sayfaya konan görseller
     ============================================================ */
  function gorselListesi(i) {
    if (i === undefined) i = d.aktif;
    if (!d.gorseller[i]) d.gorseller[i] = [];
    return d.gorseller[i];
  }

  function gorselleriCiz() {
    var sag = KT.$('.sayfa--yazilir');
    if (!sag) return;
    var eski = KT.$('.sayfa__gorseller', sag);
    if (eski) eski.remove();
    var katman = KT.sayfaGorsel.katman(gorselListesi(), d.gorselHarita, true);
    sag.insertBefore(katman, sag.firstChild);
    if (d.secili) {
      var k = KT.$('.kgorsel[data-id="' + d.secili + '"]', katman);
      if (k) {
        k.classList.add('secili');
        /* Yazaç bütün sayfayı kaplıyor ve görsel katmanının üstünde duruyor;
           seçili görsel sürüklenebilsin diye katman geçici olarak öne alınır.
           Bunu yapmadan tıklama hep yazaca gidiyordu. */
        katman.classList.add('secimVar');
      } else {
        d.secili = null;
      }
    }
    panelTazele();

    /* sol sayfadaki yankıya da görselleri koy (önceki sayfa) */
    var sol = $('#yazmaSol');
    var eskiSol = KT.$('.sayfa__gorseller', sol);
    if (eskiSol) eskiSol.remove();
    if (d.aktif > 0) {
      sol.insertBefore(KT.sayfaGorsel.katman(d.gorseller[d.aktif - 1] || [], d.gorselHarita, false), sol.firstChild);
    }
  }

  function gorselEkle() {
    KT.dosyaSec('image/*').then(function (dosya) {
      if (!dosya) return;
      KT.bildir('Görsel hazırlanıyor…');
      return KT.gorsel.hazirla(dosya).then(function (h) {
        var kayit = { id: KT.kimlik(), kitapId: d.kitap.id, ham: h.blob, eskiz: null, oran: h.oran };
        return KT.depo.gorselYaz(kayit).then(function () {
          KT.sayfaGorsel.tazele(d.kitap.id, kayit);
          d.gorselHarita = KT.sayfaGorsel.onbellek(d.kitap.id) || d.gorselHarita;
          /* sayfanın ortasına, genişliğin yarısı kadar yerleştir */
          var en = 46;
          var boy = (en / h.oran) * 0.707;          /* sayfa oranına çevir */
          gorselListesi().push({
            id: kayit.id, x: (100 - en) / 2, y: Math.max(6, (100 - boy) / 2),
            en: en, opaklik: 1, eskiz: false, onde: false
          });
          d.secili = kayit.id;
          gorselleriCiz();
          kirlet();
          KT.bildir('Görsel sayfaya eklendi — sürükleyerek yerleştir.');
        });
      });
    }).catch(function (h) {
      console.error(h);
      KT.bildir('Görsel eklenemedi.', 'hata');
    });
  }

  function seciliYerlesim() {
    if (!d.secili) return null;
    return gorselListesi().filter(function (y) { return y.id === d.secili; })[0] || null;
  }

  function gorselSec(id) {
    d.secili = id;
    /* Görsel, sticker ve metin kutusu aynı seçim düzeneğini paylaşır. */
    KT.$$('.kgorsel, .ksticker, .kmetin').forEach(function (k) {
      k.classList.toggle('secili', k.dataset.id === id);
    });
    /* Yazaç (z:2) bütün sayfayı kaplar; seçili öğenin sürüklenebilmesi için
       katman geçici olarak onun üstüne alınır, seçim bırakılınca geri iner. */
    KT.$$('.sayfa__gorseller, .sayfa__kutular').forEach(function (kat) {
      kat.classList.toggle('secimVar', !!id && !!KT.$('.secili', kat));
    });
    panelTazele();
  }

  /* ---------- seçili görselin ayar paneli ---------- */
  var panel = null;
  function panelKur() {
    if (panel) return panel;
    panel = el('div', { sinif: 'gorsel-panel', hidden: 'hidden' });

    function kaydirac(ad, min, max, adim, oku, yaz) {
      var g = el('input', { type: 'range', min: String(min), max: String(max), step: String(adim), sinif: 'okuma__kaydirac' });
      var deger = el('span', { sinif: 'gorsel-panel__deger' });
      g.addEventListener('input', function () {
        var y = seciliYerlesim();
        if (!y) return;
        yaz(y, parseFloat(g.value));
        gorselleriCiz();
        kirlet();
      });
      var satir = el('div', { sinif: 'gorsel-panel__satir' },
        el('span', { sinif: 'gorsel-panel__ad', metin: ad }), g, deger);
      satir.tazele = function (y) { g.value = oku(y); deger.textContent = '%' + Math.round(parseFloat(g.value)); };
      return satir;
    }

    var boyut = kaydirac('Boyut', 10, 100, 1,
      function (y) { return y.en; },
      function (y, v) { y.en = v; });
    var solma = kaydirac('Solukluk', 5, 100, 1,
      function (y) { return Math.round((y.opaklik === undefined ? 1 : y.opaklik) * 100); },
      function (y, v) { y.opaklik = v / 100; });

    var eskizD = el('button', {
      type: 'button', sinif: 'dugme dugme--kucuk', metin: 'Siyah eskiz',
      onclick: function () { eskizeCevir(); }
    });
    var ondeD = el('button', {
      type: 'button', sinif: 'dugme dugme--kucuk', metin: 'Metnin önünde',
      onclick: function () {
        var y = seciliYerlesim(); if (!y) return;
        y.onde = !y.onde; gorselleriCiz(); kirlet();
      }
    });
    var silD = el('button', {
      type: 'button', sinif: 'dugme dugme--kucuk dugme--tehlike', html: KT.simge('cop') + ' Kaldır',
      onclick: function () { gorselKaldir(); }
    });

    panel.appendChild(el('div', { sinif: 'gorsel-panel__ust' },
      el('span', { sinif: 'gorsel-panel__baslik', metin: 'Görsel' }),
      el('button', { sinif: 'ikon-dugme ikon-dugme--mini', 'aria-label': 'Seçimi bırak',
        html: KT.simge('kapat'), onclick: function () { gorselSec(null); } })
    ));
    panel.appendChild(boyut);
    panel.appendChild(solma);
    panel.appendChild(el('div', { sinif: 'gorsel-panel__dugmeler' }, eskizD, ondeD, silD));
    panel.tazele = function (y) {
      boyut.tazele(y); solma.tazele(y);
      eskizD.classList.toggle('dugme--pirinc', !!y.eskiz);
      eskizD.textContent = y.eskiz ? 'Eskiz açık' : 'Siyah eskiz';
      ondeD.classList.toggle('dugme--pirinc', !!y.onde);
      ondeD.textContent = y.onde ? 'Metnin önünde' : 'Metnin arkasında';
    };
    $('#yazmaSahne').appendChild(panel);
    return panel;
  }

  function panelTazele() {
    var p = panelKur();
    var y = seciliYerlesim();
    if (!y) { p.hidden = true; return; }
    p.hidden = false;
    p.tazele(y);
  }

  function eskizeCevir() {
    var y = seciliYerlesim();
    if (!y) return;
    if (y.eskiz) { y.eskiz = false; gorselleriCiz(); kirlet(); return; }

    KT.depo.gorsel(y.id).then(function (kayit) {
      if (!kayit) return;
      if (kayit.eskiz) { y.eskiz = true; gorselleriCiz(); kirlet(); return; }
      KT.bildir('Eskize çevriliyor…');
      return KT.gorsel.eskize(kayit.ham, { siddet: 0.55 }).then(function (blob) {
        kayit.eskiz = blob;
        return KT.depo.gorselYaz(kayit).then(function () {
          KT.sayfaGorsel.tazele(d.kitap.id, kayit);
          d.gorselHarita = KT.sayfaGorsel.onbellek(d.kitap.id) || d.gorselHarita;
          y.eskiz = true;
          gorselleriCiz();
          kirlet();
        });
      });
    }).catch(function (h) {
      console.error(h);
      KT.bildir('Eskiz çıkarılamadı.', 'hata');
    });
  }

  function gorselKaldir() {
    var id = d.secili;
    if (!id) return;
    var liste = gorselListesi();
    var yer = liste.findIndex(function (y) { return y.id === id; });
    if (yer >= 0) liste.splice(yer, 1);
    d.secili = null;
    /* başka sayfada kullanılmıyorsa dosyayı da sil */
    var baskaSayfada = d.gorseller.some(function (s) {
      return (s || []).some(function (y) { return y.id === id; });
    });
    if (!baskaSayfada) KT.depo.gorselSil(id).catch(function () {});
    gorselleriCiz();
    kirlet();
  }

  /* ============================================================
     Sayfaya konan kutular: sticker ve metin kutusu
     ------------------------------------------------------------
     İkisi de görsellerle aynı modeli kullanıyor: sayfada yüzde
     koordinat, aynı sürükleme, aynı "çift tıkla düzenle" kuralı.
     Kayıtlar sayfa başına iki dizide tutuluyor:
       d.stickerlar[sayfa]  ve  d.kutular[sayfa]
     ============================================================ */

  function stickerListesi(i) {
    if (i === undefined) i = d.aktif;
    if (!d.stickerlar[i]) d.stickerlar[i] = [];
    return d.stickerlar[i];
  }

  function kutuListesi(i) {
    if (i === undefined) i = d.aktif;
    if (!d.kutular[i]) d.kutular[i] = [];
    return d.kutular[i];
  }

  /** Sayfadaki bütün yerleştirilebilir kayıtlar (çizim sırasıyla). */
  function yerlesikler(i) {
    return kutuListesi(i).concat(stickerListesi(i));
  }

  /** Seçili kayıt görselde de olabilir, sticker/kutuda da. */
  function seciliKayit() {
    if (!d.secili) return null;
    var hepsi = gorselListesi().concat(yerlesikler());
    for (var i = 0; i < hepsi.length; i++) {
      if (hepsi[i].id === d.secili) return hepsi[i];
    }
    return null;
  }

  function kutulariCiz() {
    var sag = KT.$('.sayfa--yazilir');
    if (!sag) return;
    var eski = KT.$('.sayfa__kutular', sag);
    if (eski) eski.remove();

    var katman = KT.sticker.katman(yerlesikler(), true, bicimAl());
    sag.appendChild(katman);

    if (d.secili) {
      var k = KT.$('[data-id="' + d.secili + '"]', katman);
      if (k) {
        k.classList.add('secili');
        /* Yazaç bütün sayfayı kaplıyor; seçili kutu sürüklenebilsin diye
           katman geçici olarak öne alınır (görsellerdeki ile aynı çözüm). */
        katman.classList.add('secimVar');
      }
    }

    /* sol sayfadaki yankı */
    var sol = $('#yazmaSol');
    var eskiSol = KT.$('.sayfa__kutular', sol);
    if (eskiSol) eskiSol.remove();
    if (d.aktif > 0) {
      sol.appendChild(KT.sticker.katman(yerlesikler(d.aktif - 1), false, bicimAl(d.aktif - 1)));
    }
  }

  /* ---------- sticker ---------- */

  function stickerEkle() {
    KT.sticker.pencere(null).then(function (s) {
      if (!s) return;
      stickerListesi().push(s);
      d.secili = s.id;
      kutulariCiz();
      kirlet();
      KT.bildir('Sticker yapıştırıldı — sürükleyerek yerleştir.');
    });
  }

  function stickerDuzenle(kayit) {
    KT.sticker.pencere(kayit).then(function (s) {
      if (!s) return;
      var liste = stickerListesi();
      var i = liste.indexOf(kayit);
      if (i < 0) return;
      if (s.sil) liste.splice(i, 1);
      else liste[i] = s;
      d.secili = s.sil ? null : s.id;
      kutulariCiz();
      kirlet();
      KT.bildir(s.sil ? 'Sticker kaldırıldı.' : 'Sticker güncellendi.');
    });
  }

  /* ---------- metin kutusu ---------- */

  /**
   * Metin kutusu penceresi. Serbest yerleşim kipinde metin sayfaya
   * doğrudan yazılmaz; burada yazılıp sayfaya kutu olarak konur.
   */
  /**
   * Metin kutusu penceresi.
   * Her kutunun KENDİ yazı tipi, rengi ve puntosu vardır; sayfanın genel
   * biçimini ve öbür kutuları etkilemez. Genişlik sayfada tutamaktan
   * çekilerek de ayarlanabiliyor — burada sayısal olarak da veriliyor;
   * kutu daraldıkça metin alt satıra iner, genişledikçe yukarı çıkar.
   */
  function metinKutusuPenceresi(mevcut) {
    return new Promise(function (coz) {
      var karar = null;
      /* Kutunun biçimi yoksa sayfanınkinden başlar; sonra bağımsızlaşır. */
      var bicim = KT.bicim.duzelt((mevcut && mevcut.bicim) || bicimAl());
      var secilenHiza = (mevcut && mevcut.hiza) || 'left';
      var genislik = (mevcut && mevcut.en) || 56;

      var girdi = el('textarea', {
        sinif: 'girdi', rows: '5',
        placeholder: 'Bu kutuya yazılacak metin…'
      });
      girdi.value = (mevcut && mevcut.metin) || '';

      var oniz = el('div', { sinif: 'kutu-oniz' });
      function onizle() {
        oniz.innerHTML = '';
        var kutu = el('div', { sinif: 'kutu-oniz__kagit' });
        var yazi = el('div', { sinif: 'kmetin__yazi', metin: girdi.value || 'Örnek metin' });
        KT.bicim.uygula(yazi, bicim);
        yazi.style.textAlign = secilenHiza;
        kutu.style.width = genislik + '%';
        kutu.appendChild(yazi);
        oniz.appendChild(kutu);
      }
      girdi.addEventListener('input', onizle);

      /* --- yazı tipi (kutuya özel) --- */
      var fontSec = el('select', { sinif: 'girdi', 'aria-label': 'Kutunun yazı tipi' });
      KT.bicim.FONTLAR.forEach(function (f, i) {
        fontSec.appendChild(el('option', {
          value: String(i), metin: f.ad + (f.ozel ? ' ★' : ''), stil: 'font-family:' + f.yigin
        }));
      });
      fontSec.value = String(bicim.font);
      fontSec.addEventListener('change', function () {
        bicim.font = parseInt(fontSec.value, 10);
        onizle();
      });

      /* --- renk (kutuya özel) --- */
      var renkSatiri = el('div', { sinif: 'bicim-renkler' });
      KT.bicim.RENKLER.forEach(function (r) {
        renkSatiri.appendChild(el('button', {
          type: 'button', title: r.ad, 'aria-label': r.ad,
          stil: 'background:' + r.kod,
          'aria-pressed': String(r.kod.toLowerCase() === String(bicim.renk).toLowerCase()),
          onclick: function () {
            bicim.renk = r.kod;
            KT.$$('button', renkSatiri).forEach(function (x) {
              x.setAttribute('aria-pressed', String(x.title === r.ad));
            });
            onizle();
          }
        }));
      });
      var ozelRenk = el('input', { type: 'color', sinif: 'bicim-ozelrenk',
        'aria-label': 'Özel renk', value: bicim.renk });
      ozelRenk.addEventListener('input', function () { bicim.renk = ozelRenk.value; onizle(); });
      renkSatiri.appendChild(ozelRenk);

      /* --- punto --- */
      var puntoYazi = el('span', { sinif: 'olcu-satir__deger' });
      var puntoG = el('input', {
        type: 'range', sinif: 'okuma__kaydirac',
        min: '0.55', max: '2.2', step: '0.05', value: String(bicim.punto)
      });
      puntoG.addEventListener('input', function () {
        bicim.punto = parseFloat(puntoG.value);
        puntoYazi.textContent = '%' + Math.round(bicim.punto * 100);
        onizle();
      });

      /* --- genişlik (kırpma) --- */
      var enYazi = el('span', { sinif: 'olcu-satir__deger' });
      var enG = el('input', {
        type: 'range', sinif: 'okuma__kaydirac',
        min: String(KT.sticker.EN_KUCUK), max: '100', step: '1', value: String(genislik)
      });
      enG.addEventListener('input', function () {
        genislik = parseInt(enG.value, 10);
        enYazi.textContent = '%' + genislik;
        onizle();
      });

      /* --- hizalama --- */
      var hizaSecim = el('div', { sinif: 'secim', stil: 'max-width:320px' });
      [{ k: 'left', a: 'Sola' }, { k: 'center', a: 'Ortala' }, { k: 'right', a: 'Sağa' }]
        .forEach(function (h) {
          hizaSecim.appendChild(el('button', {
            type: 'button', sinif: 'secim__ogesi', metin: h.a,
            'aria-pressed': String(secilenHiza === h.k),
            onclick: function () {
              secilenHiza = h.k;
              KT.$$('.secim__ogesi', hizaSecim).forEach(function (x) {
                x.setAttribute('aria-pressed', String(x.textContent === h.a));
              });
              onizle();
            }
          }));
        });

      var govde = el('div', null,
        oniz,
        el('label', { sinif: 'alan' },
          el('span', { sinif: 'alan__etiket', metin: 'Metin' }), girdi),
        el('div', { sinif: 'ayar-satiri' },
          el('div', null, el('div', { sinif: 'ayar-satiri__ad', metin: 'Yazı tipi' })), fontSec),
        el('div', { sinif: 'ayar-satiri' },
          el('div', null, el('div', { sinif: 'ayar-satiri__ad', metin: 'Renk' })), renkSatiri),
        el('div', { sinif: 'olcu-satir' },
          el('span', { sinif: 'olcu-satir__ad', metin: 'Punto' }), puntoG, puntoYazi),
        el('div', { sinif: 'olcu-satir' },
          el('span', { sinif: 'olcu-satir__ad', metin: 'Genişlik' }), enG, enYazi),
        el('div', { sinif: 'ayar-satiri' },
          el('div', null, el('div', { sinif: 'ayar-satiri__ad', metin: 'Hizalama' })), hizaSecim),
        el('div', { sinif: 'detay__dugmeler', stil: 'margin-top:18px' },
          mevcut ? el('button', {
            sinif: 'dugme dugme--hayalet dugme--tehlike', metin: 'Sil',
            onclick: function () { karar = { sil: true }; KT.kipKapat(); }
          }) : null,
          el('button', { sinif: 'dugme dugme--hayalet', metin: 'Vazgeç',
            onclick: function () { KT.kipKapat(); } }),
          el('button', {
            sinif: 'dugme dugme--birincil', metin: mevcut ? 'Güncelle' : 'Sayfaya koy',
            onclick: function () {
              var metin = girdi.value;
              if (!metin.trim()) { KT.bildir('Kutuya bir şeyler yaz.', 'hata'); return; }
              var temel = mevcut || KT.sticker.yeniKutu(metin);
              karar = Object.assign({}, temel, {
                metin: metin, hiza: secilenHiza, en: genislik,
                bicim: { font: bicim.font, punto: bicim.punto, renk: bicim.renk, hiza: secilenHiza }
              });
              KT.kipKapat();
            }
          })
        )
      );

      KT.kipAc({
        ustlik: 'Metin kutusu',
        baslik: mevcut ? 'Kutuyu düzenle' : 'Sayfaya metin kutusu koy',
        dar: true,
        altlik: 'Kutunun yazı tipi ve rengi yalnız kendisine aittir. Genişliğini ' +
                'buradan ya da sayfada köşesinden çekerek ayarlarsın; metin ona göre ' +
                'satırlara yayılır. Sonradan çift tıklayarak yeniden düzenlersin.',
        govde: govde,
        kapaninca: function () { coz(karar); }
      });

      puntoYazi.textContent = '%' + Math.round(bicim.punto * 100);
      enYazi.textContent = '%' + genislik;
      onizle();
      setTimeout(function () { girdi.focus(); }, 80);
    });
  }

  function metinKutusuEkle() {
    metinKutusuPenceresi(null).then(function (k) {
      if (!k) return;
      kutuListesi().push(k);
      d.secili = k.id;
      kutulariCiz();
      kirlet();
      KT.bildir('Metin kutusu eklendi — sürükleyerek yerleştir.');
    });
  }

  function metinKutusuDuzenle(kayit) {
    metinKutusuPenceresi(kayit).then(function (k) {
      if (!k) return;
      var liste = kutuListesi();
      var i = liste.indexOf(kayit);
      if (i < 0) return;
      if (k.sil) liste.splice(i, 1);
      else liste[i] = k;
      d.secili = k.sil ? null : k.id;
      kutulariCiz();
      kirlet();
      KT.bildir(k.sil ? 'Kutu kaldırıldı.' : 'Kutu güncellendi.');
    });
  }

  /** Çift tıklanan kaydı türüne göre düzenlemeye açar. */
  function kaydiDuzenle(id) {
    var s = stickerListesi().filter(function (x) { return x.id === id; })[0];
    if (s) { stickerDuzenle(s); return true; }
    var k = kutuListesi().filter(function (x) { return x.id === id; })[0];
    if (k) { metinKutusuDuzenle(k); return true; }
    return false;
  }

  /* ---------- yazım kipi ----------
     Her kitap artık SATIR SATIR başlar; açılışta kip sorulmuyor ve
     çubukta kip değiştirme düğmesi yok. Metin kutusu her kitapta
     "Ekle" menüsünden konulabiliyor.

     'serbest' değeri yalnız daha önce o kipi seçmiş kitaplarda kalıyor;
     onların davranışı bozulmasın diye kip okuması duruyor. */
  function yazimKipi() {
    return (d.kitap && d.kitap.yazimKipi === 'serbest') ? 'serbest' : 'satir';
  }

  function yazimKipiUygula() {
    var kok = KT.$('.yazma');
    if (kok) kok.classList.toggle('yazma--serbest', yazimKipi() === 'serbest');
  }

  /* ---------- sürükleme ve boyutlandırma ----------
     Görsel varsayılan olarak SABİTTİR: tıklamalar içinden geçer, altına yazı
     yazılabilir. Yeniden düzenlemek için üstüne çift tıklanır. */
  function surukleKur() {
    var sahne = $('#yazmaSahne');
    var durum = null;

    /* Sabit görseller tıklamayı almadığı için hedef, koordinattan bulunur. */
    /* Sabit öğeler tıklamayı almadığı için hedef koordinattan bulunur;
       görseller, stickerlar ve metin kutuları aynı yolu paylaşır. */
    function noktadakiGorsel(x, y) {
      var kutular = KT.$$('.sayfa--yazilir .kgorsel, .sayfa--yazilir .ksticker, .sayfa--yazilir .kmetin');
      for (var i = kutular.length - 1; i >= 0; i--) {
        var r = kutular[i].getBoundingClientRect();
        if (x >= r.left && x <= r.right && y >= r.top && y <= r.bottom) return kutular[i];
      }
      return null;
    }

    sahne.addEventListener('dblclick', function (e) {
      var kutu = noktadakiGorsel(e.clientX, e.clientY);
      if (!kutu) return;
      e.preventDefault();
      /* Sticker ve metin kutusu kendi düzenleme penceresini açar;
         görsel ise yerinde düzenlenebilir hâle gelir. */
      if (kaydiDuzenle(kutu.dataset.id)) return;
      gorselSec(kutu.dataset.id);
      KT.bildir('Görsel düzenlenebilir — boşluğa tıklayınca sabitlenir.');
    });

    /* Esc ile sabitle */
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && d.secili &&
          document.documentElement.dataset.ekran === 'yazma') {
        gorselSec(null);
      }
    });

    sahne.addEventListener('pointerdown', function (e) {
      var tut = e.target.closest ? e.target.closest('.kgorsel__tut') : null;
      var kutu = e.target.closest ? e.target.closest('.kgorsel, .ksticker, .kmetin') : null;
      if (!kutu) return;
      var sayfa = kutu.closest('.sayfa');
      if (!sayfa || !sayfa.classList.contains('sayfa--yazilir')) return;

      e.preventDefault();
      gorselSec(kutu.dataset.id);
      var y = seciliKayit();
      if (!y) return;
      var kutuOlcu = sayfa.getBoundingClientRect();
      durum = {
        kip: tut ? 'boyut' : 'tasi',
        basX: e.clientX, basY: e.clientY,
        ilkX: y.x, ilkY: y.y, ilkEn: y.en,
        sayfaEn: kutuOlcu.width, sayfaBoy: kutuOlcu.height,
        oge: kutu
      };
      try { sahne.setPointerCapture(e.pointerId); } catch (h) {}
    });

    sahne.addEventListener('pointermove', function (e) {
      if (!durum) return;
      var y = seciliKayit();
      if (!y) return;
      var dx = (e.clientX - durum.basX) / durum.sayfaEn * 100;
      var dy = (e.clientY - durum.basY) / durum.sayfaBoy * 100;
      if (durum.kip === 'tasi') {
        y.x = Math.max(-10, Math.min(100 - 6, durum.ilkX + dx));
        y.y = Math.max(-10, Math.min(100 - 6, durum.ilkY + dy));
        durum.oge.style.left = y.x + '%';
        durum.oge.style.top = y.y + '%';
      } else {
        /* Sticker ve metin kutuları görsellerden daha küçük olabilir;
           taban KT.sticker.EN_KUCUK (%8). */
        var enAz = (durum.oge.classList.contains('kgorsel')) ? 10 : KT.sticker.EN_KUCUK;
        y.en = Math.max(enAz, Math.min(100, durum.ilkEn + dx));
        durum.oge.style.width = y.en + '%';
      }
    });

    ['pointerup', 'pointercancel'].forEach(function (o) {
      sahne.addEventListener(o, function () {
        if (!durum) return;
        durum = null;
        panelTazele();
        kirlet();
      });
    });

    /* boşluğa tıklayınca seçimi bırak */
    sahne.addEventListener('pointerdown', function (e) {
      if (e.target.closest && (e.target.closest('.kgorsel, .ksticker, .kmetin') || e.target.closest('.gorsel-panel'))) return;
      if (d.secili) gorselSec(null);
    });
  }

  function sayfaSeridiCiz() {
    var kap = $('#yazmaSayfalar');
    kap.innerHTML = '';
    d.sayfalar.forEach(function (metin, i) {
      var b = el('button', {
        metin: String(i + 1),
        sinif: (i === d.aktif ? 'aktif' : '') + (metin.trim() ? ' dolu' : ''),
        title: (i + 1) + '. sayfa',
        onclick: function () { sayfayaGit(i); }
      });
      kap.appendChild(b);
    });
    var etkin = KT.$('.aktif', kap);
    if (etkin) etkin.scrollIntoView({ block: 'nearest', inline: 'center' });
  }

  function sayacCiz() {
    var kelime = d.sayfalar.join(' ').trim();
    var adet = kelime ? kelime.split(/\s+/).length : 0;
    $('#yazmaSayac').textContent =
      KT.sayi(d.sayfalar.length) + ' sayfa · ' + KT.sayi(adet) + ' kelime';
  }

  /* ---------- doluluk ---------- */
  /* textarea.scrollHeight taşana kadar clientHeight'a eşit kalır; gerçek metin
     yüksekliğini ölçmek için aynı biçimde bir gölge öğe kullanılır. */
  var aynaEl = null;
  function ayna(yazac) {
    if (!aynaEl) {
      aynaEl = el('div', { sinif: 'yazma__ayna', 'aria-hidden': 'true' });
      document.body.appendChild(aynaEl);
    }
    var s = getComputedStyle(yazac);
    ['fontFamily', 'fontSize', 'fontWeight', 'lineHeight', 'letterSpacing',
     'textAlign', 'paddingTop', 'paddingRight', 'paddingBottom', 'paddingLeft'].forEach(function (a) {
      aynaEl.style[a] = s[a];
    });
    aynaEl.style.width = yazac.clientWidth + 'px';
    return aynaEl;
  }

  function dolulukOlc() {
    var yazac = $('#yazac');
    var cubuk = $('#doluluk');
    if (!yazac || !cubuk) return;
    var kap = yazac.clientHeight || 1;
    var a = ayna(yazac);
    a.textContent = yazac.value + '​';
    var ic = a.scrollHeight;
    var oran = Math.min(140, Math.round(ic / kap * 100));
    KT.$('i', cubuk).style.height = Math.min(100, oran) + '%';
    var tasti = ic > kap + 2;
    cubuk.classList.toggle('tasti', tasti);
    tasmaUyarisi(tasti);
  }

  var uyariEl = null;
  function tasmaUyarisi(goster) {
    if (goster && !uyariEl) {
      uyariEl = el('button', {
        sinif: 'dugme dugme--kucuk dugme--pirinc',
        stil: 'position:absolute;bottom:14px;left:50%;transform:translateX(-50%);z-index:30',
        html: KT.simge('sayfaekle') + ' Taşanı yeni sayfaya aktar',
        onclick: function () { tasaniAktar(); }
      });
      $('#yazmaSahne').appendChild(uyariEl);
    } else if (!goster && uyariEl) {
      uyariEl.remove();
      uyariEl = null;
    }
  }

  /** Sayfaya sığmayan kısmı bulur ve sonraki sayfanın başına taşır. */
  function tasaniAktar() {
    var yazac = $('#yazac');
    var tam = yazac.value;
    if (!tam) return;

    var alt = 0, ust = tam.length, sinir = 0;
    while (alt <= ust) {
      var orta = (alt + ust) >> 1;
      yazac.value = tam.slice(0, orta);
      if (yazac.scrollHeight <= yazac.clientHeight + 1) { sinir = orta; alt = orta + 1; }
      else ust = orta - 1;
    }
    /* kelimeyi ortadan bölme */
    var kesme = tam.lastIndexOf(' ', sinir);
    var satir = tam.lastIndexOf('\n', sinir);
    kesme = Math.max(kesme, satir);
    if (kesme <= 0) kesme = sinir;

    var kalan = tam.slice(0, kesme).replace(/\s+$/, '');
    var tasan = tam.slice(kesme).replace(/^\s+/, '');
    yazac.value = kalan;
    d.sayfalar[d.aktif] = kalan;

    if (d.aktif + 1 >= d.sayfalar.length) d.sayfalar.push('');
    d.sayfalar[d.aktif + 1] = (tasan + (d.sayfalar[d.aktif + 1] ? '\n\n' + d.sayfalar[d.aktif + 1] : ''));

    kirlet();
    sayfayaGit(d.aktif + 1);
    KT.bildir('Taşan kısım sonraki sayfaya geçti.');
  }

  /* ---------- gezinme ---------- */
  function sayfayaGit(i) {
    if (i < 0 || i >= d.sayfalar.length) return;
    d.sayfalar[d.aktif] = $('#yazac').value;
    d.aktif = i;
    ciz();
    var yazac = $('#yazac');
    yazac.focus();
    yazac.setSelectionRange(yazac.value.length, yazac.value.length);
  }

  function yeniSayfa() {
    d.sayfalar[d.aktif] = $('#yazac').value;
    d.sayfalar.splice(d.aktif + 1, 0, '');
    /* biçim ve görsel dizileri sayfayla birlikte kayar; yeni sayfaya biçim
       yazılmaz — önceki sayfanınkini sürdürür (bkz. bicimAl) */
    d.bicimler.splice(d.aktif + 1, 0, null);
    d.gorseller.splice(d.aktif + 1, 0, []);
    d.secili = null;
    kirlet();
    sayfayaGit(d.aktif + 1);
    KT.bildir('Yeni sayfa eklendi.');
  }

  /* ---------- kayıt ---------- */
  function durumYaz(metin, sinif) {
    var e = $('#yazmaDurum');
    e.textContent = metin;
    e.className = 'yazma__durum' + (sinif ? ' ' + sinif : '');
  }

  function kirlet() {
    d.kirli = true;
    durumYaz('Yazılıyor…', 'bekliyor');
    clearTimeout(d.kayitZaman);
    d.kayitZaman = setTimeout(kaydet, 800);
  }

  function kaydet() {
    if (!d.kitap) return Promise.resolve();
    d.sayfalar[d.aktif] = $('#yazac').value;
    var ad = ($('#yazmaAd').value || '').trim() || 'Adsız Kitap';
    return KT.depo.metinYaz(d.kitap.id, d.sayfalar, {
      bicimler: d.bicimler, gorseller: d.gorseller, renkler: d.renkler,
      stickerlar: d.stickerlar, kutular: d.kutular
    })
      .then(function () {
        return KT.depo.yamala(d.kitap.id, {
          ad: ad,
          sayfaSayisi: d.sayfalar.length
        });
      })
      .then(function (k) {
        d.kitap = k;
        d.kirli = false;
        durumYaz('Kaydedildi', 'kaydedildi');
        sayacCiz();
      })
      .catch(function (h) {
        console.error(h);
        durumYaz('Kaydedilemedi', '');
        KT.bildir('Kaydetmede sorun oldu.', 'hata');
      });
  }

  /* ---------- kapak ---------- */
  function kapakSec() {
    KT.dosyaSec('image/*').then(function (dosya) {
      if (!dosya) return;
      var analiz = null;
      return KT.resimKucult(dosya, 900, 0.88)
        .then(function (b) {
          return KT.gorselAnalizi(b).then(function (a) {
            analiz = a;
            return KT.depo.dosyaYaz(d.kitap.id, { kapak: b });
          });
        })
        .then(function () {
          KT.raf.kapakUnut(d.kitap.id);
          return KT.depo.yamala(d.kitap.id, { kapakTipi: 'resim', renk: analiz.renk });
        })
        .then(function (k) {
          d.kitap = k;
          var yk = $('#yaziKitap');
          yk.style.setProperty('--renk', KT.kitap3d.renkSec(k));
          yk.style.setProperty('--renk-koyu', KT.kitap3d.koyulastir(KT.kitap3d.renkSec(k), 0.45));
          KT.bildir('Kapak eklendi.');
        });
    }).catch(function () { KT.bildir('Kapak yüklenemedi.', 'hata'); });
  }

  /* ---------- aç / kapat ---------- */
  function ac(id) {
    var soz = KT.depo.kitap(id);
    return soz.then(function (k) {
      if (!k) throw new Error('Kitap bulunamadı.');
      d.kitap = k;
      $('#yazmaAd').value = k.ad || '';
      var yk = $('#yaziKitap');
      yk.style.setProperty('--renk', KT.kitap3d.renkSec(k));
      yk.style.setProperty('--renk-koyu', KT.kitap3d.koyulastir(KT.kitap3d.renkSec(k), 0.45));
      sayfaRenginiUygula();
      /* Kitapla saklanan özel yazı tipleri geri yüklenir. */
      KT.depo.dosya(id).then(function (dd) {
        if (dd && dd.fontlar) return KT.bicim.fontlariKur(dd.fontlar);
      }).catch(function () {});
      return Promise.all([KT.depo.icerik(id), KT.sayfaGorsel.yukle(id)]);
    }).then(function (ikili) {
      var ic = ikili[0];
      d.sayfalar = (ic.sayfalar && ic.sayfalar.length) ? ic.sayfalar : [''];
      d.bicimler = ic.bicimler || [];
      d.gorseller = ic.gorseller || [];
      d.renkler = ic.renkler || [];
      d.stickerlar = ic.stickerlar || [];
      d.kutular = ic.kutular || [];
      d.gorselHarita = ikili[1] || {};
      d.secili = null;
      d.aktif = Math.min(d.sayfalar.length - 1, Math.max(0, (d.kitap.okunanSayfa || 1) - 1));
      yakinlikUygula();
      olcuAyarla();
      ciz();
      yazimKipiUygula();
      durumYaz('Hazır', '');
      setTimeout(function () { $('#yazac').focus(); }, 260);
    }).catch(function (h) {
      console.error(h);
      KT.bildir(h.message || 'Kitap açılamadı.', 'hata');
      KT.git('raf');
    });
  }

  function kapat() {
    clearTimeout(d.kayitZaman);
    tasmaUyarisi(false);
    d.secili = null;
    if (panel) panel.hidden = true;
    var id = d.kitap && d.kitap.id;
    return kaydet().then(function () {
      /* okuma ekranı görselleri kendisi yükler; buradaki adresleri bırak */
      if (id) KT.sayfaGorsel.birak(id);
      return KT.raf.yenile();
    });
  }

  /* ---------- bağlantılar ---------- */
  function baglantilar() {
    var yazac = $('#yazac');

    /* biçim çubuğu */
    bicimCubugu = KT.bicim.cubuk({
      al: function () { return bicimAl(); },
      degisti: function (b) {
        /* Yalnız yazı tipi değiştiyse ve imleçle bir parça seçiliyse,
           değişiklik sayfanın tamamına değil o parçaya uygulanır. */
        var onceki = bicimAl();
        if (b.font !== onceki.font && fontSecildi(b.font)) return;
        bicimYaz(b);
      },
      renkSecildi: renkSecildi,
      hepsine: hepsineUygula,
      resim: gorselEkle,
      sticker: stickerEkle,
      metinKutusu: metinKutusuEkle,
      /* sayfa (kâğıt) rengi — kitap genelinde */
      sayfaRengiAl: function () { return (d.kitap && d.kitap.sayfaRengi) || ''; },
      sayfaRengiSecildi: sayfaRengiSec,
      /* kullanıcının yüklediği font kitapla birlikte saklanır */
      fontYuklendi: ozelFontKaydet,
      fontSilindi: ozelFontSil,
      /* seçime kalın/italik/boy — seçim yoksa false döner, çubuk sayfaya uygular */
      stilSecildi: stilSecildi,
      boySecildi: boySecildi
    });
    $('#yazmaBicim').appendChild(bicimCubugu);
    cubukKaydirmaKur();
    surukleKur();
    bicimKapagiKur();

    yazac.addEventListener('input', function () {
      d.sayfalar[d.aktif] = yazac.value;
      renkleriKaydir(yazac.value);
      boyaCiz();
      dolulukOlc();
      kirlet();
    });

    /* Renk düğmesine basılınca yazaç odağı kaybedebildiği için seçim ayrıca
       izlenir; boyama son bilinen seçime uygulanır. Boş (imleç) seçim
       kaydedilmez, yoksa düğmeye giderken seçim silinmiş sayılıyordu. */
    var secimSaati = 0;
    document.addEventListener('selectionchange', function () {
      if (document.activeElement !== yazac) return;
      var s = secimiOku();
      if (s) d.sonSecim = s;
      else if (document.activeElement === yazac) d.sonSecim = null;
      /* Çubuktaki K/İ düğmeleri ve punto, seçimin biçimini göstermeli.
         Her imleç kıpırdamasında çubuğu yeniden çizmemek için kısa gecikme. */
      clearTimeout(secimSaati);
      secimSaati = setTimeout(function () {
        if (bicimCubugu) bicimCubugu.tazele(bicimAl(), secimBicimi());
      }, 80);
    });
    yazac.addEventListener('scroll', function () { yazac.scrollTop = 0; });

    yazac.addEventListener('keydown', function (e) {
      if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') { e.preventDefault(); yeniSayfa(); }
      else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') { e.preventDefault(); kaydet(); KT.bildir('Kaydedildi.'); }
      else if (e.key === 'PageDown') { e.preventDefault(); sayfayaGit(d.aktif + 1); }
      else if (e.key === 'PageUp') { e.preventDefault(); sayfayaGit(d.aktif - 1); }
    });

    $('#yzYakinArti').addEventListener('click', function () { yakinlikAyarla(d.yakinlik * 1.12); });
    $('#yzYakinEksi').addEventListener('click', function () { yakinlikAyarla(d.yakinlik / 1.12); });
    KT.$$('[data-isik-dugme]', $('.yazma__bar')).forEach(function (b) {
      b.addEventListener('click', function () { KT.ayar.isigiCevir(); });
    });
    $('#yazmaSahne').addEventListener('wheel', function (e) {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      yakinlikAyarla(d.yakinlik * (e.deltaY < 0 ? 1.1 : 1 / 1.1));
    }, { passive: false });

    $('#yazmaAd').addEventListener('input', kirlet);
    $('#yzGeri').addEventListener('click', function () { sayfayaGit(d.aktif - 1); });
    $('#yzIleri').addEventListener('click', function () { sayfayaGit(d.aktif + 1); });
    $('#yzYeniSayfa').addEventListener('click', yeniSayfa);
    $('#yzKapak').addEventListener('click', kapakSec);
    $('#yazmaSol').addEventListener('click', function () { sayfayaGit(d.aktif - 1); });

    $('#yazmaCik').addEventListener('click', function () {
      kapat().then(function () { KT.git('detay', d.kitap && d.kitap.id); });
    });

    var z = null;
    window.addEventListener('resize', function () {
      if (document.documentElement.dataset.ekran !== 'yazma') return;
      clearTimeout(z);
      z = setTimeout(olcuAyarla, 220);
    });

    window.addEventListener('beforeunload', function () {
      if (d.kirli && d.kitap) {
        d.sayfalar[d.aktif] = $('#yazac').value;
        KT.depo.metinYaz(d.kitap.id, d.sayfalar);
      }
    });
  }

  KT.yazma = { ac: ac, kapat: kapat, baglantilar: baglantilar, olcuAyarla: olcuAyarla };

})(window.KT);
