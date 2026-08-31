/* ============================================================
   Kitaplık · kitap ekleme ve kitap yazma sihirbazları
   ============================================================ */
window.KT = window.KT || {};

(function (KT) {
  'use strict';

  var el = KT.el;

  /* ---------- ortak: canlı 3B önizleme ---------- */
  function onizlemeKur(ipucu) {
    var yuva = el('div', { sinif: 'onizleme__yuva' });
    var kok = el('div', { sinif: 'onizleme' }, yuva,
      el('span', { sinif: 'onizleme__ipucu', metin: ipucu || 'Canlı önizleme' }));
    var denetim = null;

    /* Her tuş vuruşunda 3B kitabı baştan kurmak (yaklaşık on öğe + sürükleme
       bağlantısı) yazarken gözle görülür bir gecikme yapıyordu; çizim bir
       sonraki duraklamaya bırakılıyor. */
    var bekleyen = null;
    function ciz(kitap, kapakUrl) {
      clearTimeout(bekleyen);
      bekleyen = setTimeout(function () { hemenCiz(kitap, kapakUrl); }, 90);
    }

    function hemenCiz(kitap, kapakUrl) {
      yuva.innerHTML = '';
      /* geniş oranlı (yatay) bir PDF önizleme sütununu taşırmasın */
      var oran = kitap.oran || 0.707;
      var fig = KT.kitap3d.yap(kitap, {
        boy: Math.round(Math.min(268, 248 / oran)),
        kapakUrl: kapakUrl || null,
        olcuRozeti: false
      });
      yuva.appendChild(fig);
      denetim = KT.kitap3d.dondur(fig, fig, {
        baslangicY: -28, baslangicX: -8,
        tiklayinca: function () { KT.kitap3d.ac(fig); }
      });
    }
    return { kok: kok, ciz: ciz, denetim: function () { return denetim; } };
  }

  /* ---------- ortak: renk seçici ----------
     kapakRengiAl() bir renk döndürürse listenin başına "Kapaktan" tuşu eklenir. */
  function renkSecici(durumAl, degisince) {
    var satir = el('div', { sinif: 'renkler' });

    function ciz() {
      satir.innerHTML = '';
      var secili = durumAl().renk;
      var kapak = durumAl().kapakRengi;
      var liste = KT.kitap3d.RENKLER.slice();
      if (kapak) liste.unshift({ ad: 'Kapaktan alınan renk', kod: kapak, kapaktan: true });

      liste.forEach(function (r) {
        var d = el('button', {
          type: 'button',
          sinif: r.kapaktan ? 'renkler__kapaktan' : '',
          stil: 'background:' + r.kod, title: r.ad, 'aria-label': r.ad,
          'aria-pressed': String(r.kod === secili),
          onclick: function () {
            KT.$$('button', satir).forEach(function (b) { b.setAttribute('aria-pressed', String(b === d)); });
            degisince(r.kod, !!r.kapaktan);
          }
        });
        satir.appendChild(d);
      });
    }
    ciz();
    satir.tazele = ciz;
    return satir;
  }

  /* ---------- ortak: bırakma alanı ---------- */
  function birakmaAlani(ayar) {
    var kok = el('div', {
      sinif: 'birak', tabindex: '0', role: 'button',
      html: KT.simge(ayar.simge || 'yukle', 'birak__im') +
            '<span class="birak__ana">' + KT.kacir(ayar.ana) + '</span>' +
            '<span class="birak__alt">' + KT.kacir(ayar.alt) + '</span>'
    });
    function sec() {
      KT.dosyaSec(ayar.kabul).then(function (d) { if (d) ayar.alinca(d); });
    }
    kok.addEventListener('click', sec);
    kok.addEventListener('keydown', function (e) {
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); sec(); }
    });
    ['dragenter', 'dragover'].forEach(function (o) {
      kok.addEventListener(o, function (e) { e.preventDefault(); kok.classList.add('uzerinde'); });
    });
    ['dragleave', 'dragend'].forEach(function (o) {
      kok.addEventListener(o, function () { kok.classList.remove('uzerinde'); });
    });
    kok.addEventListener('drop', function (e) {
      e.preventDefault();
      kok.classList.remove('uzerinde');
      var d = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
      if (d) ayar.alinca(d);
    });
    kok.yaz = function (ana, alt, dolu) {
      KT.$('.birak__ana', kok).textContent = ana;
      KT.$('.birak__alt', kok).textContent = alt;
      kok.classList.toggle('dolu', !!dolu);
    };
    return kok;
  }

  /* ============================================================
     1) Yol seçimi
     ============================================================ */
  function baslat() {
    /* pdf.js açılışta yüklenmiyor; kip açılırken arka planda getir */
    KT.pdf.hazir().catch(function () {});

    var govde = el('div', { sinif: 'yollar' });

    govde.appendChild(el('button', {
      sinif: 'yol', onclick: function () { KT.kipKapat(); setTimeout(pdfSihirbazi, 240); }
    },
      el('div', { sinif: 'yol__im' }, yolFiguru('pdf')),
      el('div', { sinif: 'yol__ad', metin: 'Kitap Ekle' }),
      el('div', { sinif: 'yol__aciklama', metin: 'Bir PDF bırak. Sayfa sayısı ölçülür, o kalınlıkta 3B bir cilt dokunur; kapağını sen seçersin.' })
    ));

    govde.appendChild(el('button', {
      sinif: 'yol', onclick: function () { KT.kipKapat(); setTimeout(yazmaSihirbazi, 240); }
    },
      el('div', { sinif: 'yol__im' }, yolFiguru('yaz')),
      el('div', { sinif: 'yol__ad', metin: 'Kitap Yaz' }),
      el('div', { sinif: 'yol__aciklama', metin: 'Boş bir cilt açılır. Sayfaları tek tek kendin doldurur, kapağını takar, rafa koyarsın.' })
    ));

    KT.kipAc({
      ustlik: 'Rafa yeni bir cilt',
      baslik: 'Nasıl başlayalım?',
      altlik: 'İki yol da aynı yere çıkar: rafında dönen, açılan, sayfa sayfa okunan bir kitap.',
      dar: false,
      govde: govde
    });
  }

  function yolFiguru(tip) {
    var kitap = tip === 'pdf'
      ? { ad: 'PDF', yazar: '', sayfaSayisi: 260, renk: '#2E3254', tur: 'pdf' }
      : { ad: 'Boş', yazar: '', sayfaSayisi: 40, renk: '#7A3B34', tur: 'yazma' };
    var fig = KT.kitap3d.yap(kitap, { boy: 96, en: 64, kapakUrl: null, golge: false, yaprakli: false });
    fig.style.setProperty('--donY', '-32deg');
    fig.style.setProperty('--donX', '-10deg');
    return fig;
  }

  /* ============================================================
     2) PDF sihirbazı
     ============================================================ */
  function pdfSihirbazi() {
    KT.pdf.hazir().catch(function () {});
    var veri = {
      dosya: null, belge: null, kunye: null,
      ad: '', yazar: '', renk: KT.kitap3d.RENKLER[0].kod,
      kapakTipi: 'ilk',            /* ilk | resim | tipo */
      kapakBlob: null, kapakUrl: null,
      kapakRengi: null,            /* kapaktan çıkarılan baskın renk */
      renkElle: false,             /* kullanıcı paletten seçtiyse kapak rengi ezmez */
      sayfalar: null,              /* PDF'ten çıkarılan metin, sayfa sayfa */
      olcum: null,                 /* harf sayısı / yoğunluk */
      icerik: 'metin',             /* metin | gorsel (taranmış ya da karmaşık PDF) */
      inceleme: null,              /* KT.inceleme.incele sonucu: yol, sebep, özet */
      baski: null,                 /* KT.kunye.baskiBulmayaCalis sonucu */
      isbn: '', yayinevi: '', yayinYili: null, baskiNotu: '', ciltNotu: '',
      onKapakUrl: null, arkaKapakUrl: null, sirtUrl: null,
      baskiKaynak: null, baskiSkor: null,
      kapakUrl2: null              /* bulunan baskının kapak adresi (önizleme) */
    };
    var renkSatiri = null;

    /* dönüştürme ilerlemesi */
    var donusum = el('div', {
      sinif: 'donusum', stil: 'display:none',
      html:
        '<div class="donusum__ust">' +
          '<span class="donusum__ad">Hazırlanıyor…</span>' +
          '<span class="donusum__sayi"></span>' +
        '</div>' +
        '<div class="ilerle"><div class="ilerle__dolu"></div></div>' +
        '<div class="donusum__not">PDF\'teki harfler okunup boş bir cilde baştan yazılıyor.</div>'
    });

    /* baskı arama durumu — dönüştürme kutusuyla aynı görsel dil */
    var baskiKutusu = el('div', {
      sinif: 'donusum donusum--baski', stil: 'display:none',
      html:
        '<div class="donusum__ust">' +
          '<span class="donusum__ad">Kitap bilgileri aranıyor…</span>' +
        '</div>' +
        '<div class="donusum__not">PDF\'teki ISBN ve künye okunuyor.</div>'
    });

    var oniz = onizlemeKur('Sürükleyerek döndür · tıklayarak aç');
    var form = el('div');
    var kaydetD = el('button', {
      sinif: 'dugme dugme--birincil', disabled: 'disabled',
      html: KT.simge('kitap') + ' Rafa yerleştir',
      onclick: function () { kaydet(); }
    });

    function onizYenile() {
      oniz.ciz({
        id: 'oniz', ad: veri.ad || 'Kitabın Adı', yazar: veri.yazar,
        sayfaSayisi: veri.kunye ? veri.kunye.sayfaSayisi : 120,
        /* model, PDF'in ilk sayfasının en/boy oranıyla kurulur */
        oran: veri.kunye ? veri.kunye.oran : 0.707,
        renk: veri.renk, tur: 'pdf'
      }, veri.kapakUrl2 || veri.kapakUrl);
    }

    /* --- adım 1: dosya --- */
    var alan = birakmaAlani({
      simge: 'yukle', kabul: 'application/pdf,.pdf',
      ana: 'PDF dosyanı buraya bırak',
      alt: 'ya da tıklayıp bilgisayarından seç',
      alinca: function (d) { pdfAl(d); }
    });

    var ayrinti = el('div', { stil: 'display:none;margin-top:24px' });

    function pdfAl(d) {
      if (!d) return;
      var pdfMi = /\.pdf$/i.test(d.name) || d.type === 'application/pdf';
      if (!pdfMi) { KT.bildir('Yalnızca PDF dosyası ekleyebilirsin.', 'hata'); return; }
      alan.yaz('PDF açılıyor…', d.name, true);
      kaydetD.setAttribute('disabled', 'disabled');

      KT.pdf.ac(d).then(function (belge) {
        veri.dosya = d; veri.belge = belge;
        return KT.pdf.kunye(belge);
      }).then(function (k) {
        veri.kunye = k;
        veri.ad = k.baslik || d.name.replace(/\.pdf$/i, '').replace(/[_-]+/g, ' ').trim();
        veri.yazar = k.yazar || '';
        alan.yaz(d.name, KT.sayfaSozu(k.sayfaSayisi) + ' · ' + Math.round(d.size / 1024) + ' KB · cilt ' + KT.kalinlik(k.sayfaSayisi) + ' px', true);
        formuKur();
        ayrinti.style.display = '';
        onizYenile();
        /* varsayılan kapak: PDF'in ilk sayfası (kapak PDF'teki hâliyle kalır) */
        return kapakIlkSayfa();
      }).then(function () {
        /* Metne çevirme ve baskı arama birbirinden bağımsız; paralel
           koşuyorlar ki kullanıcı ikisini arka arkaya beklemesin.
           Baskı araması hata verse bile metne çevirme sürüyor. */
        return Promise.all([
          metneCevir(),
          baskiyiAra().catch(function () { return null; })
        ]);
      }).catch(function (h) {
        console.error(h);
        alan.yaz('PDF açılamadı', h.message || 'Dosya bozuk olabilir; başka bir PDF dene.', false);
        KT.bildir(h.message || 'PDF okunamadı.', 'hata');
      });
    }

    /* ------------------------------------------------------------
       Asıl mekanizma — iki aşama

       1. İNCELEME  PDF'in yapısı örneklem üzerinde ölçülür: metin katmanı
                    var mı, sayfalarda tablo/çizim/büyük görsel var mı.
       2. YAZIM     Düz metin kitabıysa BÜTÜN harfler okunup boş bir cilde
                    baştan yazılır; sayfa sınırları korunduğu için sayfa
                    sayısı değişmez. Karışık kitapsa bu adım atlanır ve
                    sayfalar PDF'teki hâliyle kullanılır.

       Uzun kitaplarda iki aşama da sürebilir, bu yüzden her ikisinin de
       kendi ilerleme çubuğu var.
       ------------------------------------------------------------ */
    function metneCevir() {
      var toplam = veri.kunye.sayfaSayisi;
      donusum.style.display = '';
      asamaYaz('PDF inceleniyor…', 0, 1, 'Sayfaların yapısı ölçülüyor: metin, tablo, görsel.');

      return KT.inceleme.incele(veri.belge, function (yapilan, adet) {
        asamaYaz('PDF inceleniyor…', yapilan, adet,
          'Sayfaların yapısı ölçülüyor: metin, tablo, görsel.');
      }).then(function (sonuc) {
        veri.inceleme = sonuc;
        if (sonuc.yol === 'gorsel') {
          veri.icerik = 'gorsel';
          veri.sayfalar = null;
          var s = KT.inceleme.SEBEPLER[sonuc.sebep] || KT.inceleme.SEBEPLER.taranmis;
          donusumBitir(s.baslik, s.not + ' ' + ozetCumlesi(sonuc.ozet), true);
          return null;
        }
        return harfleriYaz(toplam);
      }).catch(function (h) {
        console.error(h);
        veri.icerik = 'gorsel';
        veri.sayfalar = null;
        donusumBitir('Metin çıkarılamadı', 'Sayfalar PDF görüntüsüyle okunacak.', true);
      }).then(function () {
        kaydetD.removeAttribute('disabled');
      });
    }

    /** İkinci aşama: bütün sayfalardan harfleri toplayıp yeni kitaba yazar. */
    function harfleriYaz(toplam) {
      asamaYaz('Harfler boş kitaba yazılıyor…', 0, toplam,
        'PDF\u0027teki her harf okunup yeni bir cilde baştan diziliyor.');

      var sonCizim = 0;
      var adim = Math.max(1, Math.floor(toplam / 120));   /* ~%1'lik adımlarla çiz */

      return KT.pdf.metneDok(veri.belge, function (yapilan) {
        if (yapilan === toplam || yapilan - sonCizim >= adim) {
          sonCizim = yapilan;
          asamaYaz('Harfler boş kitaba yazılıyor…', yapilan, toplam,
            'PDF\u0027teki her harf okunup yeni bir cilde baştan diziliyor.');
        }
      }).then(function (sayfalar) {
        veri.sayfalar = sayfalar;
        veri.olcum = KT.metin.olcum(sayfalar);

        /* İnceleme örneklemle çalışıyor; tam çıkarma sonucunda metin
           beklenenden azsa karar burada düzeltilir. */
        var doluOran = veri.olcum.doluSayfa / Math.max(1, toplam);
        if (doluOran < 0.55 || veri.olcum.harf < 400) {
          veri.icerik = 'gorsel';
          veri.sayfalar = null;
          donusumBitir('Sayfaların çoğunda metin yok',
            'Sayfalar PDF\u0027teki hâliyle okunacak.', true);
          return;
        }

        veri.icerik = 'metin';
        donusumBitir(
          'Kitap yeniden yazıldı',
          KT.sayi(veri.olcum.harf) + ' harf · sayfa başına ~' + KT.sayi(veri.olcum.sayfaBasina) +
          ' · ' + KT.sayfaSozu(toplam) + ' (değişmedi)'
        );
      });
    }

    /** İnceleme sonucunu tek cümleyle özetler. */
    function ozetCumlesi(o) {
      if (!o) return '';
      var parcalar = [];
      if (o.tabloluSayfa) parcalar.push(o.tabloluSayfa + ' örnek sayfada tablo/çizgi');
      if (o.resimliSayfa) parcalar.push(o.resimliSayfa + ' örnek sayfada büyük görsel');
      if (!parcalar.length) return '';
      return '(' + o.ornek + ' sayfa incelendi: ' + parcalar.join(', ') + '.)';
    }

    function asamaYaz(ad, yapilan, toplam, not) {
      KT.$('.donusum__ad', donusum).textContent = ad;
      KT.$('.donusum__sayi', donusum).textContent =
        toplam > 1 ? KT.sayi(yapilan) + ' / ' + KT.sayi(toplam) : '';
      KT.$('.ilerle__dolu', donusum).style.width =
        (yapilan / Math.max(1, toplam) * 100) + '%';
      if (not) KT.$('.donusum__not', donusum).textContent = not;
      donusum.classList.remove('bitti', 'uyari');
    }

    function donusumBitir(ad, not, uyari) {
      KT.$('.donusum__ad', donusum).textContent = ad;
      KT.$('.donusum__sayi', donusum).textContent = '';
      KT.$('.donusum__not', donusum).textContent = not;
      KT.$('.ilerle__dolu', donusum).style.width = '100%';
      donusum.classList.add('bitti');
      donusum.classList.toggle('uyari', !!uyari);
    }


    /* ------------------------------------------------------------
       Gerçek baskıyı bulma
       ------------------------------------------------------------
       PDF'in hangi kitaba ve hangi baskıya ait olduğu aranır. Bulunursa
       3B kitap o baskının gerçek kapağıyla kurulur. Bulunamazsa HİÇBİR
       ŞEY değişmez: PDF'in ilk sayfası kapak olarak kullanılmaya devam
       eder. Arama yüklemeyi bekletmez; kendi satırında ilerler ve
       başarısız olursa sessizce geçilir.
       ------------------------------------------------------------ */
    function baskiyiAra() {
      if (!veri.belge || !window.KT.kunye) return Promise.resolve();
      /* Mekanizma kapalı (js/kunye.js → ETKIN): durum kutusu hiç açılmaz,
         kapak eskisi gibi PDF'in ilk sayfasından üretilir. */
      if (!KT.kunye.ETKIN) return Promise.resolve();
      baskiYaz('Kitap bilgileri aranıyor…', 'ISBN ve künye okunuyor.', 'ariyor');

      return KT.kunye.baskiBulmayaCalis(veri.belge, veri.kunye, function (durumMetni) {
        baskiYaz(durumMetni, 'Kitap servislerinde eşleşme aranıyor.', 'ariyor');
      }).then(function (sonuc) {
        veri.baski = sonuc;

        /* PDF'ten okunan künye alanları her hâlükârda kaydedilir:
           baskı bulunamasa da ISBN/yayınevi/yıl bilgisi kitapta dursun. */
        var b = sonuc && sonuc.bilgi;
        if (b) {
          veri.isbn = (b.isbnler && b.isbnler[0]) || '';
          veri.yayinevi = b.yayinevi || '';
          veri.yayinYili = b.yil || null;
          veri.baskiNotu = b.baski || '';
          veri.ciltNotu = b.cilt || '';
          if (!veri.ad && b.ad) { veri.ad = b.ad; onizYenile(); }
        }

        if (!sonuc || !sonuc.bulundu) {
          baskiYaz('Kitap baskısı bulunamadı',
            'Kapak PDF\u0027in ilk sayfasından oluşturuluyor.', 'yok');
          return null;
        }

        var k = sonuc.baski;
        veri.onKapakUrl = k.onKapak || null;
        veri.arkaKapakUrl = k.arkaKapak || null;   /* çoğu serviste yok → null kalır */
        veri.sirtUrl = null;                        /* gerçek sırt görseli sunan servis yok */
        veri.baskiKaynak = k.kaynak;
        veri.baskiSkor = sonuc.skor;
        if (k.isbnler && k.isbnler[0] && !veri.isbn) veri.isbn = k.isbnler[0];
        if (!veri.yayinevi && k.yayinevleri && k.yayinevleri[0]) veri.yayinevi = k.yayinevleri[0];
        if (!veri.yayinYili && k.yil) veri.yayinYili = k.yil;

        var kimlik = [k.yayinevleri && k.yayinevleri[0], k.yil].filter(Boolean).join(' · ');
        baskiYaz('Kitap baskısı bulundu',
          (kimlik ? kimlik + ' — ' : '') + 'eşleşme: ' + sonuc.gerekce +
          ' (%' + sonuc.skor + ')', 'bulundu');

        /* Bulunan kapak, PDF'in ilk sayfasının yerine geçer; PDF kapağı
           yedek olarak duruyor (görsel yüklenemezse ona dönülür). */
        return baskiKapaginiAl(k.onKapak);
      }).catch(function (h) {
        console.warn('[künye] arama başarısız:', h && h.message);
        baskiYaz('Kitap baskısı bulunamadı',
          'Kapak PDF\u0027in ilk sayfasından oluşturuluyor.', 'yok');
        return null;
      });
    }

    /**
     * Bulunan baskının kapağını önizlemede kullanır.
     * Görsel PROJEYE KOPYALANMAZ: yalnız adresi saklanır ve doğrudan
     * servisin sunucusundan gösterilir (kullanım şartlarına uygun yol).
     */
    function baskiKapaginiAl(url) {
      if (!url) return Promise.resolve();
      return new Promise(function (coz) {
        var deneme = new Image();
        deneme.referrerPolicy = 'no-referrer';
        deneme.onload = function () {
          veri.kapakTipi = 'baski';
          veri.kapakUrl2 = url;
          onizYenile();
          coz();
        };
        deneme.onerror = function () {
          /* Adres açılmadı: mevcut PDF kapağı olduğu gibi kalsın. */
          veri.onKapakUrl = null;
          coz();
        };
        deneme.src = url;
      });
    }

    function baskiYaz(ad, not, sinif) {
      baskiKutusu.style.display = '';
      KT.$('.donusum__ad', baskiKutusu).textContent = ad;
      KT.$('.donusum__not', baskiKutusu).textContent = not;
      baskiKutusu.classList.remove('ariyor', 'bulundu', 'yok');
      if (sinif) baskiKutusu.classList.add(sinif);
    }

    function kapakIlkSayfa() {
      if (!veri.belge) return Promise.resolve();
      return KT.pdf.kapakUret(veri.belge, 700).then(function (s) {
        kapakAta('ilk', s.blob, s.renk);
      }).catch(function () { kapakAta('tipo', null, null); });
    }

    function kapakAta(tip, blob, renk) {
      if (veri.kapakUrl) URL.revokeObjectURL(veri.kapakUrl);
      veri.kapakTipi = tip;
      veri.kapakBlob = blob;
      veri.kapakUrl = blob ? URL.createObjectURL(blob) : null;
      veri.kapakRengi = renk || null;
      /* cilt (sırt, arka kapak, kenarlar) kapağın baskın rengini alır —
         kullanıcı paletten kendi rengini seçtiyse ona dokunulmaz */
      if (renk && !veri.renkElle) veri.renk = renk;
      KT.$$('[data-kapak]', form).forEach(function (b) {
        b.setAttribute('aria-pressed', String(b.dataset.kapak === tip));
      });
      if (renkSatiri) renkSatiri.tazele();
      onizYenile();
    }

    /* --- adım 2: künye formu --- */
    function formuKur() {
      form.innerHTML = '';

      var adG = el('input', { sinif: 'girdi', value: veri.ad, maxlength: '90', placeholder: 'Örn. Sessiz Ev' });
      adG.addEventListener('input', function () { veri.ad = adG.value; onizYenile(); });
      form.appendChild(el('label', { sinif: 'alan' },
        el('span', { sinif: 'alan__etiket', metin: 'Kitap adı' }), adG));

      var yzG = el('input', { sinif: 'girdi', value: veri.yazar, maxlength: '60', placeholder: 'Yazarın adı' });
      yzG.addEventListener('input', function () { veri.yazar = yzG.value; onizYenile(); });
      form.appendChild(el('label', { sinif: 'alan' },
        el('span', { sinif: 'alan__etiket', metin: 'Yazar' }), yzG));

      /* kapak seçenekleri */
      var secim = el('div', { sinif: 'secim' });
      [
        ['ilk', 'PDF\'in ilk sayfası'],
        ['resim', 'Görsel yükle'],
        ['tipo', 'Kitaplık tasarlasın']
      ].forEach(function (s) {
        secim.appendChild(el('button', {
          type: 'button', sinif: 'secim__ogesi', 'data-kapak': s[0],
          'aria-pressed': String(veri.kapakTipi === s[0]),
          metin: s[1],
          onclick: function () {
            if (s[0] === 'ilk') kapakIlkSayfa();
            else if (s[0] === 'tipo') kapakAta('tipo', null, null);
            else {
              KT.dosyaSec('image/*').then(function (d) {
                if (!d) return;
                return KT.resimKucult(d, 900, 0.88).then(function (b) {
                  return KT.gorselAnalizi(b).then(function (a) { kapakAta('resim', b, a.renk); });
                });
              }).catch(function () { KT.bildir('Görsel okunamadı.', 'hata'); });
            }
          }
        }));
      });
      form.appendChild(el('div', { sinif: 'alan' },
        el('span', { sinif: 'alan__etiket', metin: 'Kapak' }), secim));

      renkSatiri = renkSecici(
        function () { return { renk: veri.renk, kapakRengi: veri.kapakRengi }; },
        function (r, kapaktan) {
          veri.renk = r;
          veri.renkElle = !kapaktan;
          onizYenile();
        }
      );
      form.appendChild(el('div', { sinif: 'alan' },
        el('span', { sinif: 'alan__etiket', metin: 'Cilt rengi (sırt ve kenarlar)' }),
        renkSatiri));
    }

    /* --- kaydet --- */
    function kaydet() {
      if (!veri.dosya || !veri.kunye) return;
      kaydetD.setAttribute('disabled', 'disabled');
      kaydetD.innerHTML = 'Rafa yerleştiriliyor…';

      var metinMi = veri.icerik === 'metin';
      var kitap = {
        id: KT.kimlik(),
        ad: (veri.ad || '').trim() || 'Adsız Kitap',
        yazar: (veri.yazar || '').trim(),
        tur: 'pdf',
        icerik: veri.icerik,
        sayfaSayisi: veri.kunye.sayfaSayisi,
        oran: veri.kunye.oran,
        /* kaynak sayfanın punto/sığdırma hesabı için: büyük boy bir kitapta
           sayfa başına daha çok harf düşer, punto ona göre küçülür */
        yogunluk: metinMi ? veri.olcum.yogunluk : 0,
        harf: metinMi ? veri.olcum.harf : 0,
        renk: veri.renk,
        kapakTipi: veri.kapakTipi,
        okunanSayfa: 1,
        olusturma: Date.now(),

        /* PDF'ten okunan künye — baskı bulunamasa da saklanır */
        isbn: veri.isbn || null,
        yayinevi: veri.yayinevi || null,
        yayinYili: veri.yayinYili || null,
        baskiNotu: veri.baskiNotu || null,
        ciltNotu: veri.ciltNotu || null,

        /* Bulunan baskının görsel adresleri. Görseller projeye
           kopyalanmaz; servisin sunucusundan gösterilir. */
        onKapakUrl: veri.onKapakUrl || null,
        arkaKapakUrl: veri.arkaKapakUrl || null,
        sirtUrl: veri.sirtUrl || null,
        baskiKaynak: veri.baskiKaynak || null,
        baskiSkor: veri.baskiSkor || null
      };

      KT.depo.kaydet(kitap)
        .then(function () {
          /* Metne çevrildiyse PDF dosyası saklanmaz — kitap artık kendi
             metninden okunuyor; taranmış PDF'lerde ise dosya gerekli. */
          var dosyalar = { kapak: veri.kapakBlob || null };
          if (!metinMi) dosyalar.pdf = veri.dosya;
          return KT.depo.dosyaYaz(kitap.id, dosyalar);
        })
        .then(function () {
          if (metinMi) return KT.depo.metinYaz(kitap.id, veri.sayfalar);
        })
        .then(function () {
          KT.kipKapat();
          KT.bildir('“' + kitap.ad + '” rafa yerleşti.');
          return KT.raf.yenile();
        })
        .then(function () { KT.git('detay', kitap.id); })
        .catch(function (h) {
          console.error(h);
          KT.bildir(h.message || 'Kitap kaydedilemedi.', 'hata');
          kaydetD.removeAttribute('disabled');
          kaydetD.innerHTML = KT.simge('kitap') + ' Rafa yerleştir';
        });
    }

    /* --- kip --- */
    ayrinti.appendChild(form);

    var sol = el('div', null, alan, donusum, baskiKutusu, ayrinti,
      el('div', { sinif: 'detay__dugmeler', stil: 'margin-top:26px' },
        el('button', { sinif: 'dugme dugme--hayalet', metin: 'Vazgeç', onclick: function () { KT.kipKapat(); } }),
        kaydetD));

    var govde = el('div', { sinif: 'kip__govde' }, sol, oniz.kok);

    KT.kipAc({
      ustlik: 'Kitap Ekle',
      baslik: 'PDF\'ten cilde',
      altlik: 'Sayfa sayısı kitabın kalınlığını belirler; kapağı ve rengi sen seçersin.',
      govde: govde,
      kapaninca: function () {
        if (veri.kapakUrl) URL.revokeObjectURL(veri.kapakUrl);
        if (veri.belge) { try { veri.belge.destroy(); } catch (e) {} }
      }
    });
    onizYenile();
  }

  /* ============================================================
     3) Yazma sihirbazı
     ============================================================ */
  function yazmaSihirbazi() {
    var veri = {
      ad: '', yazar: '', renk: KT.kitap3d.RENKLER[3].kod,
      sayfa: 24, kapakBlob: null, kapakUrl: null,
      kapakRengi: null, renkElle: false
    };
    var renkSatiri = null;

    var oniz = onizlemeKur('Sürükleyerek döndür · tıklayarak aç');

    function onizYenile() {
      oniz.ciz({
        id: 'oniz2', ad: veri.ad || 'Kitabının Adı', yazar: veri.yazar,
        sayfaSayisi: veri.sayfa, oran: 0.707, renk: veri.renk, tur: 'yazma'
      }, veri.kapakUrl);
    }

    var form = el('div');

    var adG = el('input', { sinif: 'girdi', maxlength: '90', placeholder: 'Örn. Ay Işığında Notlar' });
    adG.addEventListener('input', function () { veri.ad = adG.value; onizYenile(); });
    form.appendChild(el('label', { sinif: 'alan' },
      el('span', { sinif: 'alan__etiket', metin: 'Kitabının adı' }), adG));

    var yzG = el('input', { sinif: 'girdi', maxlength: '60', placeholder: 'Senin adın' });
    yzG.addEventListener('input', function () { veri.yazar = yzG.value; onizYenile(); });
    form.appendChild(el('label', { sinif: 'alan' },
      el('span', { sinif: 'alan__etiket', metin: 'Yazar' }), yzG));

    /* başlangıç sayfa sayısı */
    var kaydirac = el('input', { type: 'range', min: '4', max: '400', value: String(veri.sayfa), sinif: 'okuma__kaydirac', stil: 'width:100%;flex:1' });
    var etiket = el('span', { stil: 'min-width:96px;text-align:right;color:var(--metin-soluk);font-variant-numeric:tabular-nums', metin: KT.sayfaSozu(veri.sayfa) });
    kaydirac.addEventListener('input', function () {
      veri.sayfa = parseInt(kaydirac.value, 10);
      etiket.textContent = KT.sayfaSozu(veri.sayfa);
      onizYenile();
    });
    form.appendChild(el('div', { sinif: 'alan' },
      el('span', { sinif: 'alan__etiket', metin: 'Kaç boş sayfayla başlasın?' }),
      el('div', { stil: 'display:flex;gap:16px;align-items:center' }, kaydirac, etiket)));

    /* kapak */
    var kapakD = el('button', {
      type: 'button', sinif: 'dugme dugme--kucuk',
      html: KT.simge('resim') + ' Kapak görseli seç',
      onclick: function () {
        KT.dosyaSec('image/*').then(function (d) {
          if (!d) return;
          return KT.resimKucult(d, 900, 0.88).then(function (b) {
            return KT.gorselAnalizi(b).then(function (a) {
              if (veri.kapakUrl) URL.revokeObjectURL(veri.kapakUrl);
              veri.kapakBlob = b;
              veri.kapakUrl = URL.createObjectURL(b);
              veri.kapakRengi = a.renk;
              if (!veri.renkElle) veri.renk = a.renk;
              kapakD.innerHTML = KT.simge('onay') + ' Kapak seçildi';
              if (renkSatiri) renkSatiri.tazele();
              onizYenile();
            });
          });
        });
      }
    });
    var kapakSil = el('button', {
      type: 'button', sinif: 'dugme dugme--kucuk dugme--hayalet', metin: 'Kaldır',
      onclick: function () {
        if (veri.kapakUrl) URL.revokeObjectURL(veri.kapakUrl);
        veri.kapakBlob = null; veri.kapakUrl = null; veri.kapakRengi = null;
        kapakD.innerHTML = KT.simge('resim') + ' Kapak görseli seç';
        if (renkSatiri) renkSatiri.tazele();
        onizYenile();
      }
    });
    form.appendChild(el('div', { sinif: 'alan' },
      el('span', { sinif: 'alan__etiket', metin: 'Kapak (sonra da ekleyebilirsin)' }),
      el('div', { stil: 'display:flex;gap:10px;flex-wrap:wrap' }, kapakD, kapakSil)));

    renkSatiri = renkSecici(
      function () { return { renk: veri.renk, kapakRengi: veri.kapakRengi }; },
      function (r, kapaktan) { veri.renk = r; veri.renkElle = !kapaktan; onizYenile(); }
    );
    form.appendChild(el('div', { sinif: 'alan' },
      el('span', { sinif: 'alan__etiket', metin: 'Cilt rengi (sırt ve kenarlar)' }),
      renkSatiri));

    var basla = el('button', {
      sinif: 'dugme dugme--birincil', html: KT.simge('kalem') + ' Yazmaya başla',
      onclick: function () {
        basla.setAttribute('disabled', 'disabled');
        var kitap = {
          id: KT.kimlik(),
          ad: (veri.ad || '').trim() || 'Adsız Kitap',
          yazar: (veri.yazar || '').trim(),
          tur: 'yazma',
          sayfaSayisi: veri.sayfa,
          oran: 0.707,
          renk: veri.renk,
          kapakTipi: veri.kapakBlob ? 'resim' : 'tipo',
          okunanSayfa: 1,
          olusturma: Date.now()
        };
        var sayfalar = [];
        for (var i = 0; i < veri.sayfa; i++) sayfalar.push('');

        KT.depo.kaydet(kitap)
          .then(function () { return KT.depo.metinYaz(kitap.id, sayfalar); })
          .then(function () { return KT.depo.dosyaYaz(kitap.id, { kapak: veri.kapakBlob || null }); })
          .then(function () {
            KT.kipKapat();
            return KT.raf.yenile();
          })
          .then(function () { KT.git('yazma', kitap.id); })
          .catch(function (h) {
            console.error(h);
            KT.bildir(h.message || 'Kitap oluşturulamadı.', 'hata');
            basla.removeAttribute('disabled');
          });
      }
    });

    var sol = el('div', null, form,
      el('div', { sinif: 'detay__dugmeler', stil: 'margin-top:8px' },
        el('button', { sinif: 'dugme dugme--hayalet', metin: 'Vazgeç', onclick: function () { KT.kipKapat(); } }),
        basla));

    KT.kipAc({
      ustlik: 'Kitap Yaz',
      baslik: 'Boş bir cilt aç',
      altlik: 'Sayfaları tek tek sen dolduracaksın. Kalınlık, yazdıkça rafta büyür.',
      govde: el('div', { sinif: 'kip__govde' }, sol, oniz.kok),
      kapaninca: function () { if (veri.kapakUrl) URL.revokeObjectURL(veri.kapakUrl); }
    });
    onizYenile();
    setTimeout(function () { adG.focus(); }, 90);
  }

  KT.ekle = {
    baslat: baslat,
    pdfSihirbazi: pdfSihirbazi,
    yazmaSihirbazi: yazmaSihirbazi
  };

})(window.KT);
