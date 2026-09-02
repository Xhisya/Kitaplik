/* ============================================================
   Kitaplık · okuma ekranı (sayfa çevirme animasyonu)
   Yayılım (spread) i:  sol = 2i   ·  sağ = 2i+1
   ============================================================ */
window.KT = window.KT || {};

(function (KT) {
  'use strict';

  var $ = KT.$, el = KT.el;

  var d = {
    kitap: null,
    belge: null,
    metin: null,
    toplam: 0,
    yayilim: 0,
    oran: 0.707,
    tek: false,
    ceviriyor: false,
    metinMi: false,
    yakinlik: 1,
    kx: 0, ky: 0,
    sonKaydirma: 0,
    puntoOnbellek: {},   /* sayfaNo -> küçültülmüş punto (0 = gerek yok) */
    cevirmeSira: 0,
    resimler: {},        /* sayfaNo -> blob URL */
    bekleyen: {},        /* sayfaNo -> Promise */
    kayitZaman: null
  };

  /* ---------- sayfa içeriği ---------- */
  function sayfaVar(no) { return no >= 1 && no <= d.toplam; }

  function sayfaGorseli(no) {
    if (d.resimler[no]) return Promise.resolve(d.resimler[no]);
    if (d.bekleyen[no]) return d.bekleyen[no];
    if (!d.belge) return Promise.resolve(null);
    var hedef = Math.min(1700, Math.round(genislikPx() * (window.devicePixelRatio || 1)));
    var s = KT.pdf.sayfaResmi(d.belge, no, hedef).then(function (url) {
      if (url) d.resimler[no] = url;
      delete d.bekleyen[no];
      return url;
    }).catch(function () { delete d.bekleyen[no]; return null; });
    d.bekleyen[no] = s;
    return s;
  }

  function genislikPx() {
    var k = $('#acikKitap');
    var v = k ? parseFloat(getComputedStyle(k).getPropertyValue('--sw')) : 0;
    return v || 420;
  }

  /**
   * Sayfa metnini kutuya döker.
   * Aktarılan kitaplarda paragraflar ayrı <p> olarak dizilir ve boş satır
   * yerine girintiyle ayrılır — basılı kitap düzeni budur ve boş satır
   * kullanmak sayfa başına düşen harf sayısını ciddi biçimde düşürüyordu.
   * Yazılan kitaplarda kullanıcının yazdığı biçim aynen korunur.
   */
  function metinKutusu(yazi, no) {
    var ham = yazi || '';
    var temiz = ham.trim();
    if (!temiz) {
      return el('div', { sinif: 'sayfa__metin sayfa__metin--bos', metin: 'Bu sayfa boş' });
    }
    if (d.kitap && d.kitap.tur === 'yazma') {
      var kutuY = el('div', { sinif: 'sayfa__metin sayfa__metin--serbest' });
      /* Renk aralıkları HAM metnin karakter konumlarına göre tutulur; bu yüzden
         yazılan kitaplarda metin kırpılmadan basılır. */
      var araliklar = (no && d.renkler && d.renkler[no - 1]) || null;
      KT.bicim.parcalariDok(kutuY, ham, araliklar);
      return kutuY;
    }
    var kutu = el('div', { sinif: 'sayfa__metin sayfa__metin--dizgi' });
    temiz.split(/\n{2,}/).forEach(function (p) {
      var t = p.replace(/\s*\n\s*/g, ' ').trim();
      if (t) kutu.appendChild(el('p', { sinif: 'sayfa__p', metin: t }));
    });
    return kutu;
  }

  /**
   * Sayfaya sığmayan metin olursa yalnız o sayfanın puntosunu kısar.
   * Kitap puntosu yoğunluk ölçüsünden hesaplanır; nadiren bir sayfa
   * (tablo, uzun dipnot) tahmini aşar — hiçbir harf kırpılmasın diye
   * son çare olarak burada sıkıştırılır.
   */
  function tasmayiGider(kutu, no) {
    /* daha önce ölçülen sayfa yeniden ölçülmez — çevirme sırasında
       yerleşim zorlamak takılmaya yol açıyordu */
    if (d.puntoOnbellek[no] !== undefined) {
      if (d.puntoOnbellek[no]) kutu.style.fontSize = d.puntoOnbellek[no] + 'px';
      return;
    }
    if (kutu.scrollHeight <= kutu.clientHeight + 1) { d.puntoOnbellek[no] = 0; return; }
    var punto = parseFloat(getComputedStyle(kutu).fontSize) || 14;
    for (var i = 0; i < 16 && kutu.scrollHeight > kutu.clientHeight + 1 && punto > 5; i++) {
      punto *= 0.955;
      kutu.style.fontSize = punto.toFixed(2) + 'px';
    }
    /* Okunabilirlik tabanına rağmen sığmayan aykırı sayfa (dev tablo, dizin):
       harf kırpmak yerine o sayfa kendi içinde kaydırılabilir olur. */
    if (kutu.scrollHeight > kutu.clientHeight + 1) kutu.classList.add('sayfa__metin--kaydirmali');
    d.puntoOnbellek[no] = punto.toFixed(2);
  }

  /**
   * Kitabın temel puntosu.
   * Formülle tahmin etmek yerine en yoğun sayfa gizli bir ölçüm kutusunda
   * gerçekten dizilir ve sığdığı en büyük punto ikili aramayla bulunur.
   * Böylece bütün sayfalar aynı puntoda ve kırpılmadan durur; kaynak kitabın
   * sayfa boyutu (sayfa başına düşen harf) hesaba doğrudan girmiş olur.
   */
  var olcumKutusu = null;

  /**
   * Ölçüm için örnek sayfa: en yoğun sayfa DEĞİL, %88'lik dilimdeki sayfa.
   * Tek bir dizin/tablo sayfası bütün kitabın puntosunu küçültüyordu; artık
   * tipik sayfa dolu dolu diziliyor, ondan yoğun birkaç sayfa kendi içinde
   * bir tık küçülüyor (basılı kitapta dizin de küçük puntoyla dizilir).
   */
  function olcumSayfasi() {
    if (!d.metin || !d.metin.length) return '';
    var sirali = d.metin
      .map(function (s) { return { m: s, a: KT.metin.agirlik(s) }; })
      .sort(function (x, y) { return x.a - y.a; });
    var dizin = Math.min(sirali.length - 1, Math.floor(sirali.length * 0.88));
    /* tamamen boş kitapta geriye düşme */
    while (dizin > 0 && !sirali[dizin].a) dizin--;
    return sirali[dizin].m || '';
  }

  function temelPunto(sw, sh) {
    var yazi = d.yogunSayfa;
    if (!yazi) return null;

    if (!olcumKutusu) {
      olcumKutusu = el('div', { sinif: 'okuma__olcum', 'aria-hidden': 'true' });
      document.body.appendChild(olcumKutusu);
    }
    olcumKutusu.style.width = sw + 'px';
    olcumKutusu.style.height = sh + 'px';
    olcumKutusu.innerHTML = '';
    var kutu = metinKutusu(yazi);
    kutu.style.height = sh + 'px';
    olcumKutusu.appendChild(kutu);

    /* ikili arama: sığan en büyük punto */
    var alt = 4, ust = 22, sonuc = 4;
    for (var i = 0; i < 9; i++) {
      var orta = (alt + ust) / 2;
      kutu.style.fontSize = orta.toFixed(2) + 'px';
      if (kutu.scrollHeight <= kutu.clientHeight + 1) { sonuc = orta; alt = orta; }
      else ust = orta;
    }
    olcumKutusu.innerHTML = '';
    return Math.max(4.5, Math.min(20, sonuc));
  }

  function puntoUygula() {
    var ak = $('#acikKitap');
    if (!ak) return null;
    if (!d.metinMi || (d.kitap && d.kitap.tur === 'yazma')) {
      ak.style.removeProperty('--metin-punto');
      return null;
    }
    var st = getComputedStyle(ak);
    var sw = parseFloat(st.getPropertyValue('--sw')) || 400;
    var sh = parseFloat(st.getPropertyValue('--sh')) || 560;
    var p = temelPunto(sw, sh);
    if (p) ak.style.setProperty('--metin-punto', p.toFixed(2) + 'px');
    return p;
  }

  /** Önbellekteki blob adreslerini bırakır. */
  function onbellegiBosalt() {
    Object.keys(d.resimler).forEach(function (n) {
      try { URL.revokeObjectURL(d.resimler[n]); } catch (h) {}
    });
    d.resimler = {};
    d.bekleyen = {};
  }

  /** Sayfanın biçimi: kendi yazılmamışsa önceki sayfalarınki sürer
      (yazma ekranındaki bicimAl ile aynı kural). */
  function sayfaBicimi(no) {
    for (var j = no - 1; j >= 0; j--) {
      if (d.bicimler && d.bicimler[j]) return d.bicimler[j];
    }
    return null;
  }

  /** Bir sayfanın görünen içeriğini başka bir .sayfa öğesine anında kopyalar.
      innerHTML yerine cloneNode: HTML yeniden ayrıştırılmaz, çevirme başlarken
      görülen küçük duraksama buradan geliyordu. */
  function sayfaKopyala(kaynak, hedef) {
    var kIc = KT.$('.sayfa__ic', kaynak), hIc = KT.$('.sayfa__ic', hedef);
    hIc.replaceChildren();
    for (var i = 0; i < kIc.children.length; i++) {
      hIc.appendChild(kIc.children[i].cloneNode(true));
    }
    var kNo = KT.$('.sayfa__no', kaynak), hNo = KT.$('.sayfa__no', hedef);
    if (kNo && hNo) hNo.textContent = kNo.textContent;
    hedef.classList.toggle('sayfa--kapakici', kaynak.classList.contains('sayfa--kapakici'));
    hedef.classList.remove('sayfa--yukleniyor');
    hedef.dataset.no = kaynak.dataset.no || '';
  }

  /**
   * Bir .sayfa öğesine belirli sayfayı yazar.
   * @returns {Promise}
   */
  function sayfaCiz(sayfaEl, no, zorla) {
    /* aynı sayfa zaten duruyorsa DOM'a dokunma — çevirme sonrası gereksiz
       yeniden çizim, resmin bir kare boyunca kaybolmasına yol açıyordu */
    if (!zorla && sayfaEl.dataset.no === String(no)) return Promise.resolve();
    sayfaEl.dataset.no = String(no);

    var ic = KT.$('.sayfa__ic', sayfaEl);
    var noEl = KT.$('.sayfa__no', sayfaEl);
    sayfaEl.classList.remove('sayfa--yukleniyor');

    /* kitabın dışına düşen yüz: kapak içi (iç kapak kâğıdı) gibi görünsün */
    if (!sayfaVar(no)) {
      sayfaEl.classList.add('sayfa--kapakici');
      ic.innerHTML = '';
      ic.appendChild(el('div', { sinif: 'kapakici__im' },
        el('span', { sinif: 'kapakici__ad', metin: (d.kitap && d.kitap.ad) || '' }),
        el('span', { sinif: 'kapakici__cizgi' }),
        el('span', {
          sinif: 'kapakici__alt',
          metin: (d.kitap && d.kitap.yazar) ? d.kitap.yazar : (no <= 0 ? 'Kitaplık' : 'Son')
        })
      ));
      if (noEl) noEl.textContent = '';
      return Promise.resolve();
    }
    sayfaEl.classList.remove('sayfa--kapakici');
    if (noEl) noEl.textContent = KT.sayi(no);

    if (d.metinMi) {
      var yazi = (d.metin && d.metin[no - 1]) || '';
      ic.innerHTML = '';
      var kutu = metinKutusu(yazi, no);
      /* yazılan kitapta sayfanın kendi yazı tipi / puntosu / rengi / hizası */
      if (d.kitap.tur === 'yazma') KT.bicim.uygula(kutu, sayfaBicimi(no));
      ic.appendChild(kutu);
      if (yazi.trim()) tasmayiGider(kutu, no);
      /* sayfaya konmuş görseller */
      var yerlesim = (d.sayfaGorselleri && d.sayfaGorselleri[no - 1]) || [];
      if (yerlesim.length) ic.appendChild(KT.sayfaGorsel.katman(yerlesim, d.gorselHarita, false));
      /* sayfaya konmuş stickerlar ve metin kutuları (yalnız gösterim) */
      var yerlesikKutular = ((d.kutular && d.kutular[no - 1]) || [])
        .concat((d.stickerlar && d.stickerlar[no - 1]) || []);
      if (yerlesikKutular.length) {
        ic.appendChild(KT.sticker.katman(yerlesikKutular, false, sayfaBicimi(no)));
      }
      return Promise.resolve();
    }

    /* PDF */
    if (d.resimler[no]) {
      ic.innerHTML = '';
      ic.appendChild(el('img', { src: d.resimler[no], alt: no + '. sayfa', draggable: 'false' }));
      return Promise.resolve();
    }
    ic.innerHTML = '';
    sayfaEl.classList.add('sayfa--yukleniyor');
    return sayfaGorseli(no).then(function (url) {
      /* bu arada başka bir sayfaya geçildiyse yazma */
      if (sayfaEl.dataset.no !== String(no)) return;
      sayfaEl.classList.remove('sayfa--yukleniyor');
      if (!url) return;
      ic.innerHTML = '';
      var im = el('img', { src: url, alt: no + '. sayfa', draggable: 'false' });
      im.className = 'sayfa-beliriyor';
      ic.appendChild(im);
      im.addEventListener('load', function () { im.classList.remove('sayfa-beliriyor'); }, { once: true });
      if (im.complete) im.classList.remove('sayfa-beliriyor');
    });
  }

  /** Komşu sayfaları boşta kalan zamanda hazırlar. */
  var bosZaman = window.requestIdleCallback || function (f) { return setTimeout(f, 120); };
  function onbellek() {
    if (!d.belge) return;
    var i = d.yayilim;
    var sira = [2 * i + 2, 2 * i + 3, 2 * i - 1, 2 * i - 2, 2 * i + 4, 2 * i + 5];
    bosZaman(function () {
      sira.forEach(function (n) {
        if (sayfaVar(n) && !d.resimler[n] && !d.bekleyen[n]) sayfaGorseli(n);
      });
    });
  }

  /* ---------- yerleşim ---------- */
  function olcuAyarla() {
    var sahne = $('#okumaSahne');
    var kitap = $('#acikKitap');
    if (!sahne || !kitap) return;

    d.tek = d.tekIstek || window.innerWidth < 860;
    /* clientWidth dolguyu da kapsar; iç alanı dolgu düşülerek hesapla */
    var st = getComputedStyle(sahne);
    var yatay = parseFloat(st.paddingLeft) + parseFloat(st.paddingRight);
    var dikey = parseFloat(st.paddingTop) + parseFloat(st.paddingBottom);
    /* geniş ekranda kenar okları için pay bırak, dar ekranda oklar sayfanın üstünde durur */
    var enAlan = sahne.clientWidth - yatay - (d.tek ? 6 : 110);
    var boyAlan = sahne.clientHeight - dikey - 10;
    kitap.classList.toggle('tek', d.tek);

    var bolum = d.tek ? 1 : 2;
    var sw = Math.min(enAlan / bolum, boyAlan * d.oran);
    var sh = sw / d.oran;
    if (sh > boyAlan) { sh = boyAlan; sw = sh * d.oran; }

    kitap.style.setProperty('--sw', Math.floor(sw) + 'px');
    var eskiSw = kitap.style.getPropertyValue('--sw');
    kitap.style.setProperty('--sh', Math.floor(sh) + 'px');
    if (eskiSw !== Math.floor(sw) + 'px') d.puntoOnbellek = {};   /* ölçü değişti */
    puntoUygula();
  }

  /* ---------- yayılımı göster ---------- */
  function yayilimCiz(animasyonsuz) {
    var sol = $('.ak__sol'), sag = $('.ak__sag');
    var i = d.yayilim;
    sayfaCiz(sol, 2 * i);
    sayfaCiz(sag, 2 * i + 1);
    kumandaGuncelle();
    onbellek();
    if (!animasyonsuz) ilerlemeKaydet();
  }

  function kumandaGuncelle() {
    var sonYayilim = Math.floor(d.toplam / 2);
    $('#okumaSayac').textContent = KT.sayi(Math.min(d.toplam, 2 * d.yayilim + 1)) + ' / ' + KT.sayi(d.toplam);
    var kaydirac = $('#okumaKaydirac');
    kaydirac.max = String(sonYayilim);
    kaydirac.value = String(d.yayilim);
    $('#okGeri').disabled = d.yayilim <= 0;
    $('#okIleri').disabled = d.yayilim >= sonYayilim;
  }

  function ilerlemeKaydet() {
    if (!d.kitap) return;
    clearTimeout(d.kayitZaman);
    var no = Math.min(d.toplam, Math.max(1, 2 * d.yayilim + 1));
    d.kayitZaman = setTimeout(function () {
      KT.depo.yamala(d.kitap.id, { okunanSayfa: no }).catch(function () {});
      if (d.kitap) d.kitap.okunanSayfa = no;
    }, 700);
  }

  /* ---------- çevirme ---------- */

  /**
   * Süren çevirmeyi kapatır.
   * Sıralama önemli: önce alttaki iki sayfa son hâline getirilir, yaprak
   * ANCAK ondan sonraki karede gizlenir. Ters sırada yapılınca bir kare
   * boyunca eski içerik görünüp sıçrama oluyordu.
   */
  function cevirmeyiBitir() {
    if (!d.ceviriyor) return;
    d.ceviriyor = false;
    clearTimeout(d.cevirmeZaman);
    /* Alttaki sayfalar ile yaprağın gizlenmesi AYNI görevde yapılır: ikisi de
       tek karede boyanır, arada eski içerik görünmez. (Bir kare ertelemek
       requestAnimationFrame'e bağımlılık yaratıyor ve sekme gizliyken
       yaprak ekranda asılı kalabiliyordu.) */
    sayfaCiz($('.ak__sol'), 2 * d.yayilim);
    sayfaCiz($('.ak__sag'), 2 * d.yayilim + 1);
    $('#yaprak').classList.remove('etkin', 'ileri', 'geri');
    $('#dusenGolge').classList.remove('ileri', 'geri');
  }

  function cevir(yon) {
    balonuGizle();                 /* sayfa değişiyor, önceki seçimin balonu kalmasın */
    /* animasyon sürerken yeni tıklama gelirse bekletme: mevcut çevirmeyi kapat */
    if (d.ceviriyor) cevirmeyiBitir();

    var son = Math.floor(d.toplam / 2);
    var i = d.yayilim;
    if (yon > 0 && i >= son) return;
    if (yon < 0 && i <= 0) return;

    d.ceviriyor = true;
    var yaprak = $('#yaprak');
    var dusen = $('#dusenGolge');
    var on = KT.$('.yaprak__on', yaprak);
    var arka = KT.$('.yaprak__arka', yaprak);
    var sol = $('.ak__sol'), sag = $('.ak__sag');

    /* Görünen yüz ekrandaki sayfadan kopyalanır (ucuz klonlama) → animasyon
       hiçbir şeyi beklemeden başlar. */
    if (yon > 0) sayfaKopyala(sag, on);
    else sayfaKopyala(sol, arka);

    var sinif = yon > 0 ? 'ileri' : 'geri';
    yaprak.classList.add('etkin');
    void yaprak.offsetWidth;              /* animasyonu baştan başlat */
    yaprak.classList.add(sinif);
    dusen.classList.add(sinif);

    d.yayilim = i + (yon > 0 ? 1 : -1);
    kumandaGuncelle();
    ilerlemeKaydet();

    /* Sayfa dizmek (metin kutusu kurmak + taşma ölçmek) yerleşim zorlar ve
       çevirmenin ilk karesini bir kareden uzun tutuyordu. Yaprağın öbür yüzü
       dönüşün yarısına kadar, alttaki sayfa da yaprağın altında kaldığı için
       bu iş bir sonraki kareye ertelenebilir. */
    var benimSira = ++d.cevirmeSira;
    setTimeout(function () {
      if (d.cevirmeSira !== benimSira) return;      /* arada yeni çevirme başladı */
      if (yon > 0) {
        sayfaCiz(arka, 2 * i + 2);
        sayfaCiz(sag, 2 * i + 3);        /* altta beliren yeni sağ sayfa */
      } else {
        sayfaCiz(on, 2 * i - 1);
        sayfaCiz(sol, 2 * i - 2);        /* altta beliren yeni sol sayfa */
      }
    }, 0);

    /* Bitişi animationend belirler (zamanlayıcı kare kaçırıp sıçramaya yol
       açıyordu). Ama animasyon hiç çalışmıyorsa — ayarlardan hareket kapalı,
       sekme gizli, azaltılmış hareket — olay gelmez; o yüzden hem "animasyon
       yok" durumu ayrıca ele alınır hem de bir güvenlik zamanlayıcısı kurulur. */
    var bicim = getComputedStyle(yaprak);
    var sure = (parseFloat(bicim.animationDuration) || 0) * 1000;
    var kapandi = false;

    function tamamla() {
      if (kapandi) return;
      kapandi = true;
      clearTimeout(d.cevirmeZaman);
      yaprak.removeEventListener('animationend', kanca);
      cevirmeyiBitir();
      onbellek();
    }
    function kanca(e) { if (e.target === yaprak) tamamla(); }

    if (!sure || bicim.animationName === 'none') {
      tamamla();          /* hareket kapalıysa yaprak hiç boyanmadan kapanır */
    } else {
      yaprak.addEventListener('animationend', kanca);
      d.cevirmeZaman = setTimeout(tamamla, sure + 140);
    }
  }

  function yayilimaGit(hedef) {
    var son = Math.floor(d.toplam / 2);
    hedef = Math.max(0, Math.min(son, hedef));
    if (d.ceviriyor) cevirmeyiBitir();
    if (hedef === d.yayilim) return;
    if (Math.abs(hedef - d.yayilim) === 1) { cevir(hedef > d.yayilim ? 1 : -1); return; }
    d.yayilim = hedef;
    yayilimCiz();
  }

  /* ---------- giriş: kapalı kitap açılıp yayılıma dönüşür ---------- */
  function girisSahnesi(kitap) {
    var sahne = $('#okumaSahne');
    KT.$$('.okuma__giris', sahne).forEach(function (e) { e.remove(); });
    if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    if (document.documentElement.dataset.motion === 'off') return;

    return KT.raf.kapakUrl(kitap.id).then(function (url) {
      if (document.documentElement.dataset.ekran !== 'okuma') return;
      var kat = KT.el('div', { sinif: 'okuma__giris' });
      var fig = KT.kitap3d.yap(kitap, {
        boy: Math.min(330, sahne.clientHeight - 60),
        kapakUrl: url, durgun: true, golge: false
      });
      fig.style.setProperty('--donY', '-22deg');
      fig.style.setProperty('--donX', '-7deg');
      kat.appendChild(fig);
      sahne.appendChild(kat);

      setTimeout(function () { KT.kitap3d.ac(fig, true); }, 190);
      setTimeout(function () { kat.classList.add('cikiyor'); }, 780);
      setTimeout(function () { kat.remove(); }, 1500);
    }).catch(function () {});
  }

  /* ---------- aç / kapat ---------- */
  function ac(id) {
    var kitap = KT.raf.kitapBul(id);
    var soz = kitap ? Promise.resolve(kitap) : KT.depo.kitap(id);

    return soz.then(function (k) {
      if (!k) throw new Error('Kitap bulunamadı.');
      d.kitap = k;
      d.puntoOnbellek = {};
      onbellegiBosalt();
      /* önceki kitaptan kalan sayfa numaraları temizlenmezse sayfaCiz
         "aynı sayfa duruyor" sanıp eski içeriği bırakır */
      ['.ak__sol', '.ak__sag', '.yaprak__on', '.yaprak__arka'].forEach(function (s) {
        var e = $(s); if (e) e.dataset.no = '';
      });
      d.toplam = k.sayfaSayisi || 1;
      d.oran = k.oran || 0.707;
      d.belge = null;
      d.metin = null;
      d.metinMi = false;
      d.yayilim = Math.max(0, Math.floor((Math.max(1, k.okunanSayfa || 1) - 1) / 2));

      $('#okumaAd').textContent = k.ad + (k.yazar ? ' · ' + k.yazar : '');
      /* Kitabın kendi sayfa rengi varsa okuma ekranına da uygulanır. */
      var okumaKok = KT.$('.okuma');
      if (okumaKok) {
        if (k.sayfaRengi) {
          okumaKok.style.setProperty('--kagit-renk', k.sayfaRengi);
          okumaKok.style.setProperty('--kagit-metin',
            KT.aciklik(k.sayfaRengi) > 0.5 ? '#2A2D4B' : '#EFEDE3');
          okumaKok.classList.add('kagit-ozel');
        } else {
          okumaKok.classList.remove('kagit-ozel');
        }
      }
      var ak = $('#acikKitap');
      ak.style.setProperty('--renk', KT.kitap3d.renkSec(k));
      ak.style.setProperty('--renk-koyu', KT.kitap3d.koyulastir(KT.kitap3d.renkSec(k), 0.45));

      /* Metne çevrilmiş PDF'ler ve yazılan kitaplar aynı yoldan okunur:
         pdf.js hiç yüklenmez, tuval çizimi yoktur. */
      d.metinMi = (k.tur === 'yazma' || k.icerik === 'metin');
      d.bicimler = [];
      d.renkler = [];
      d.sayfaGorselleri = [];
      d.stickerlar = [];
      d.kutular = [];
      d.gorselHarita = {};
      /* Sticker'lar her kitap türünde okunabilir: taranmış PDF'lerde de
         sayfaya not yapıştırılabilsin diye metin kaydı ayrıca alınıyor. */
      var stickerSozu = KT.depo.icerik(k.id).then(function (ic) {
        d.stickerlar = ic.stickerlar || [];
        d.kutular = ic.kutular || [];
      }).catch(function () {});
      if (d.metinMi) {
        return KT.depo.icerik(k.id).then(function (ic) {
          d.metin = ic.sayfalar || [];
          d.bicimler = ic.bicimler || [];
          d.sayfaGorselleri = ic.gorseller || [];
          d.renkler = ic.renkler || [];
          d.stickerlar = ic.stickerlar || [];
          d.kutular = ic.kutular || [];
          d.toplam = Math.max(1, d.metin.length);
          d.yogunSayfa = olcumSayfasi();     /* punto ölçümü buna göre yapılır */
          /* yazılan kitaplarda sayfaya konmuş görseller de gösterilir */
          if (k.tur === 'yazma') {
            return KT.sayfaGorsel.yukle(k.id).then(function (h) { d.gorselHarita = h; });
          }
        });
      }
      /* PDF yolunda da sticker kaydı bekleniyor. */
      return Promise.all([stickerSozu, KT.pdf.belge(k.id).then(function (belge) {
        d.belge = belge;
        d.toplam = belge.numPages;
        return belge.getPage(1).then(function (sf) {
          var g = sf.getViewport({ scale: 1 });
          d.oran = g.width / g.height;
        });
      })]);
    }).then(function () {
      d.yakinlik = 1; d.kx = 0; d.ky = 0; d.sonKaydirma = 0;
      olcuAyarla();
      yakinlikUygula();
      yayilimCiz(true);
      /* giriş animasyonunu yeniden çalıştır */
      var ak = $('#acikKitap');
      ak.style.animation = 'none';
      void ak.offsetWidth;
      ak.style.animation = '';
      return girisSahnesi(d.kitap);
    }).catch(function (h) {
      console.error(h);
      KT.bildir(h.message || 'Kitap açılamadı.', 'hata');
      KT.git('raf');
    });
  }

  function kapat() {
    clearTimeout(d.kayitZaman);
    if (d.kitap && d.kitap.tur === 'yazma') KT.sayfaGorsel.birak(d.kitap.id);
    if (d.kitap) {
      var no = Math.min(d.toplam, Math.max(1, 2 * d.yayilim + 1));
      KT.depo.yamala(d.kitap.id, { okunanSayfa: no }).then(function () { return KT.raf.yenile(); }).catch(function () {});
    }
    onbellegiBosalt();
  }

  /* ------------------------------------------------------------
     Yakınlaştırma
     Sayfa sayısı kaynak PDF ile birebir aynı kaldığı için yoğun
     dizilmiş (büyük boy) kitaplarda punto küçük çıkar. Sayfa düzenini
     bozmadan okumayı rahatlatmak için kitap bütün olarak büyütülür.
     ------------------------------------------------------------ */
  function yakinlikUygula() {
    var ak = $('#acikKitap');
    if (!ak) return;
    ak.style.setProperty('--yak', d.yakinlik.toFixed(3));
    ak.style.setProperty('--kx', Math.round(d.kx) + 'px');
    ak.style.setProperty('--ky', Math.round(d.ky) + 'px');
    var g = $('#okumaYakinlik');
    if (g) g.textContent = '%' + Math.round(d.yakinlik * 100);
    $('#okumaSahne').classList.toggle('yakin', d.yakinlik > 1.02);
  }

  function yakinlikAyarla(deger, merkezX, merkezY) {
    var eski = d.yakinlik;
    d.yakinlik = Math.max(1, Math.min(4, deger));
    if (d.yakinlik <= 1.001) { d.kx = 0; d.ky = 0; }
    else if (merkezX !== undefined) {
      /* imlecin altındaki nokta yerinde kalsın */
      var o = d.yakinlik / eski;
      d.kx = merkezX - (merkezX - d.kx) * o;
      d.ky = merkezY - (merkezY - d.ky) * o;
    }
    sinirla();
    yakinlikUygula();
  }

  /** Kitap tamamen ekran dışına kaçmasın. */
  function sinirla() {
    var ak = $('#acikKitap'), sahne = $('#okumaSahne');
    if (!ak || !sahne) return;
    var pay = 0.5;
    var enFazlaX = Math.max(0, (ak.offsetWidth * d.yakinlik - sahne.clientWidth) / 2 + sahne.clientWidth * pay);
    var enFazlaY = Math.max(0, (ak.offsetHeight * d.yakinlik - sahne.clientHeight) / 2 + sahne.clientHeight * pay);
    d.kx = Math.max(-enFazlaX, Math.min(enFazlaX, d.kx));
    d.ky = Math.max(-enFazlaY, Math.min(enFazlaY, d.ky));
  }

  /**
   * Yakınken sahneyi sürükleyerek gezinme.
   *
   * Metnin ÜSTÜNDE sürükleme kaydırma başlatmaz: pointerdown'da
   * setPointerCapture çağırmak tarayıcının metin seçme düzeneğini
   * devre dışı bırakıyordu, bu yüzden yakınlaştırılmış sayfada tek
   * kelime bile seçilemiyordu. Artık kural şu:
   *
   *   fare/kalem + metnin üstü      → seçim (kaydırma yok)
   *   fare/kalem + sayfa dışı alan  → kaydırma
   *   orta tuş                      → her yerde kaydırma
   *   dokunmatik                    → her yerde kaydırma
   *     (dokunmatikte seçim zaten uzun basmayla başlar)
   */
  function kaydirmaKur() {
    var sahne = $('#okumaSahne');
    var basX = 0, basY = 0, ilkKx = 0, ilkKy = 0, suruk = false, tasindi = false;

    function metinUstunde(e) {
      return !!(e.target && e.target.closest && e.target.closest('.sayfa__metin'));
    }

    sahne.addEventListener('pointerdown', function (e) {
      /* kumanda düğmelerinin üstündeyken kaydırma başlatma */
      if (e.target.closest && e.target.closest('.okuma__ok')) return;
      if (d.yakinlik <= 1.02) return;
      if (e.button && e.button !== 1) return;                 /* sol ya da orta tuş */

      var ortaTus = e.button === 1;
      var dokunma = e.pointerType === 'touch';
      if (!ortaTus && !dokunma && metinUstunde(e)) return;     /* kelime seçilecek */

      suruk = true; tasindi = false;
      basX = e.clientX; basY = e.clientY; ilkKx = d.kx; ilkKy = d.ky;
      try { sahne.setPointerCapture(e.pointerId); } catch (h) {}
    });
    sahne.addEventListener('pointermove', function (e) {
      if (!suruk) return;
      var dx = e.clientX - basX, dy = e.clientY - basY;
      if (!tasindi && Math.abs(dx) + Math.abs(dy) > 5) tasindi = true;
      if (!tasindi) return;
      d.kx = ilkKx + dx; d.ky = ilkKy + dy;
      sinirla();
      yakinlikUygula();
    });
    ['pointerup', 'pointercancel'].forEach(function (o) {
      sahne.addEventListener(o, function () {
        /* Sürükledikten hemen sonraki tık sayfa çevirmesin. Bayrak yerine zaman
           damgası: click olayı hiç gelmezse bayrak asılı kalıp bir sonraki
           gerçek tıklamayı yutuyordu. */
        if (tasindi) d.sonKaydirma = performance.now();
        suruk = false;
      });
    });

    sahne.addEventListener('wheel', function (e) {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      var kutu = sahne.getBoundingClientRect();
      yakinlikAyarla(d.yakinlik * (e.deltaY < 0 ? 1.14 : 1 / 1.14),
                     e.clientX - kutu.left - kutu.width / 2,
                     e.clientY - kutu.top - kutu.height / 2);
    }, { passive: false });
  }

  /* ============================================================
     Kelime seçimi ve "Öğren"
     ------------------------------------------------------------
     Sayfa metninde bir kelime seçilince seçimin üstünde küçük bir
     düğme belirir; basınca kelime sözlükte aranır (js/ogren.js).
     Seçim varken sayfaya tıklamak sayfayı ÇEVİRMEZ — yoksa kelimeyi
     seçmeye çalışan kullanıcı istemeden sayfa atlıyor.
     ============================================================ */

  var balon = null;

  function secimMetni() {
    var s = window.getSelection && window.getSelection();
    if (!s || s.isCollapsed || !s.rangeCount) return null;

    var metin = s.toString().replace(/\s+/g, ' ').trim();
    if (!metin) return null;
    /* Bir cümlenin tamamı değil, bir kelime (ya da kısa bir öbek) aranır. */
    if (metin.length > 60 || metin.split(' ').length > 4) return null;

    var kap = s.getRangeAt(0).commonAncestorContainer;
    var oge = kap.nodeType === 1 ? kap : kap.parentNode;
    if (!oge || !oge.closest || !oge.closest('.sayfa__metin')) return null;

    return { metin: metin, kutu: s.getRangeAt(0).getBoundingClientRect() };
  }

  function balonuGizle() {
    if (balon) { balon.remove(); balon = null; }
  }

  function balonuGoster(secim) {
    balonuGizle();
    balon = KT.el('button', {
      sinif: 'ogren-balon',
      type: 'button',
      title: '"' + secim.metin + '" ne demek?'
    },
      KT.el('span', { html: KT.simge('ara') }),
      KT.el('span', { metin: 'Öğren' }),
      KT.el('span', { sinif: 'ogren-balon__kelime', metin: secim.metin })
    );

    /* Konum: seçimin biraz üstü; ekran kenarına taşmasın. */
    var x = Math.min(window.innerWidth - 90, Math.max(90, secim.kutu.left + secim.kutu.width / 2));
    var y = Math.max(46, secim.kutu.top - 10);
    balon.style.left = x + 'px';
    balon.style.top = y + 'px';

    balon.addEventListener('mousedown', function (e) { e.preventDefault(); });  /* seçim kaybolmasın */
    balon.addEventListener('click', function (e) {
      e.stopPropagation();
      var kelime = secim.metin;
      balonuGizle();
      KT.ogren.goster(kelime);
    });
    document.body.appendChild(balon);
  }

  function secimKur() {
    var z = null;
    document.addEventListener('selectionchange', function () {
      if (document.documentElement.dataset.ekran !== 'okuma') { balonuGizle(); return; }
      clearTimeout(z);
      /* Sürükleyerek seçerken her karede balon çizmeyelim. */
      z = setTimeout(function () {
        var secim = secimMetni();
        if (secim) balonuGoster(secim);
        else balonuGizle();
      }, 140);
    });

    /* Sayfa değişince, kaydırınca ya da ekran değişince balon kalmasın. */
    ['scroll', 'resize'].forEach(function (o) {
      window.addEventListener(o, balonuGizle, { passive: true });
    });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') balonuGizle();
    });
  }

  /**
   * Seçim yalnız SÜRÜKLEYEREK yapılır.
   *
   * Tarayıcının varsayılanında çift tık kelimeyi, üç tık paragrafı seçer.
   * Sayfa çevirmek için art arda tıklayan okuyucu bu yüzden istemeden koca
   * bir metin bloğunu seçili buluyordu. Çoklu tıkta mousedown iptal edilerek
   * bu davranış kapatılıyor; geriye tek yol kalıyor: kelimelerin üstünde
   * beliren metin imleciyle sürükleyip seçmek.
   */
  var secimVardiZaman = 0;

  function tikSeciminiKapat() {
    var sahne = $('#okumaSahne');
    if (!sahne) return;

    sahne.addEventListener('mousedown', function (e) {
      /* e.detail: 1 tek tık, 2 çift tık, 3 üç tık… */
      if (e.detail >= 2) {
        e.preventDefault();                  /* kelime/paragraf seçimi olmasın */
        var s = window.getSelection && window.getSelection();
        if (s && !s.isCollapsed) s.removeAllRanges();
      }
    });

    /* Seçim varken yapılan ilk tık yalnız seçimi kaldırsın, sayfayı çevirmesin. */
    sahne.addEventListener('pointerdown', function () {
      if (secimVar()) secimVardiZaman = performance.now();
    }, true);
  }

  /** Seçim varken sayfa çevirme tıklaması yutulur. */
  function secimVar() {
    var s = window.getSelection && window.getSelection();
    return !!(s && !s.isCollapsed && s.toString().trim());
  }

  /* ---------- okurken sticker yapıştırma ----------
     Okuma ekranı yalnız sticker ekler/düzenler; metin kutuları yazma
     ekranının işi. Kayıt, kitabın metin kaydındaki stickerlar dizisine
     yazılır — yazma ekranı da aynı diziyi kullanıyor. */
  function okunanSayfaNo() {
    /* Yayılımda sağ sayfa "okunan" sayfadır; tek sayfa kipinde zaten o. */
    return Math.min(d.toplam, 2 * d.yayilim + 1);
  }

  function stickerListesi(no) {
    if (!d.stickerlar[no - 1]) d.stickerlar[no - 1] = [];
    return d.stickerlar[no - 1];
  }

  function stickerlariKaydet() {
    if (!d.kitap) return Promise.resolve();
    /* Sayfa metnine dokunmadan yalnız sticker dizisini güncelliyoruz. */
    return KT.depo.icerik(d.kitap.id).then(function (ic) {
      return KT.depo.metinYaz(d.kitap.id, ic.sayfalar || d.metin || [], {
        bicimler: ic.bicimler, gorseller: ic.gorseller, renkler: ic.renkler,
        kutular: ic.kutular, stickerlar: d.stickerlar
      });
    });
  }

  function stickerEkle() {
    if (!d.kitap) return;
    KT.sticker.pencere(null).then(function (s) {
      if (!s) return;
      var no = okunanSayfaNo();
      stickerListesi(no).push(s);
      yayilimCiz(true);
      return stickerlariKaydet().then(function () {
        KT.bildir(KT.sayi(no) + '. sayfaya sticker yapıştırıldı.');
      });
    }).catch(function (h) {
      console.error(h);
      KT.bildir('Sticker eklenemedi.', 'hata');
    });
  }

  /** Okurken bir stickera çift tıklayınca düzenlenir. */
  function stickerDuzenleKur() {
    var kitap = $('#acikKitap');
    if (!kitap) return;
    kitap.addEventListener('dblclick', function (e) {
      var oge = e.target.closest ? e.target.closest('.ksticker') : null;
      if (!oge) return;
      e.preventDefault();
      var id = oge.dataset.id;
      var no = null, kayit = null;
      d.stickerlar.forEach(function (liste, i) {
        (liste || []).forEach(function (s) { if (s.id === id) { kayit = s; no = i; } });
      });
      if (!kayit) return;

      KT.sticker.pencere(kayit).then(function (s) {
        if (!s) return;
        var liste = d.stickerlar[no];
        var yer = liste.indexOf(kayit);
        if (yer < 0) return;
        if (s.sil) liste.splice(yer, 1);
        else liste[yer] = s;
        yayilimCiz(true);
        return stickerlariKaydet().then(function () {
          KT.bildir(s.sil ? 'Sticker kaldırıldı.' : 'Sticker güncellendi.');
        });
      });
    });
  }

  /* ---------- bağlantılar ---------- */
  function baglantilar() {
    $('#okIleri').addEventListener('click', function () { cevir(1); });
    $('#okGeri').addEventListener('click', function () { cevir(-1); });
    $('#btnYakinArti').addEventListener('click', function () { yakinlikAyarla(d.yakinlik * 1.12, 0, 0); });
    $('#btnYakinEksi').addEventListener('click', function () { yakinlikAyarla(d.yakinlik / 1.12, 0, 0); });
    $('#btnYakinSifirla').addEventListener('click', function () { yakinlikAyarla(1); });
    KT.$$('[data-isik-dugme]', $('.okuma__bar')).forEach(function (b) {
      b.addEventListener('click', function () { KT.ayar.isigiCevir(); });
    });
    kaydirmaKur();
    secimKur();
    stickerDuzenleKur();
    var stD = $('#btnSticker');
    if (stD) stD.addEventListener('click', stickerEkle);
    tikSeciminiKapat();

    $('#okumaKaydirac').addEventListener('input', function (e) {
      yayilimaGit(parseInt(e.target.value, 10));
    });

    $('#btnTekSayfa').addEventListener('click', function () {
      d.tekIstek = !d.tekIstek;
      olcuAyarla();
      yayilimCiz(true);
    });

    $('#btnTamEkran').addEventListener('click', function () {
      if (document.fullscreenElement) document.exitFullscreen();
      else document.documentElement.requestFullscreen().catch(function () {});
    });

    /* sayfaya tıklayarak çevirme */
    $('#acikKitap').addEventListener('click', function (e) {
      if (document.documentElement.dataset.ekran !== 'okuma') return;
      if (performance.now() - (d.sonKaydirma || 0) < 260) return;   /* kaydırma sonrası tık sayılmaz */
      if (secimVar()) return;                                       /* kelime seçiliyorsa sayfa çevrilmez */
      /* Seçimi kaldırmak için yapılan tık da sayfayı çevirmesin. */
      if (performance.now() - secimVardiZaman < 400) return;
      var kutu = this.getBoundingClientRect();
      cevir(e.clientX - kutu.left > kutu.width / 2 ? 1 : -1);
    });

    document.addEventListener('keydown', function (e) {
      if (document.documentElement.dataset.ekran !== 'okuma') return;
      if (e.key === 'ArrowRight' || e.key === 'PageDown' || e.key === ' ') { e.preventDefault(); cevir(1); }
      else if (e.key === 'ArrowLeft' || e.key === 'PageUp') { e.preventDefault(); cevir(-1); }
      else if (e.key === 'Home') yayilimaGit(0);
      else if (e.key === 'End') yayilimaGit(Math.floor(d.toplam / 2));
      else if (e.key === '+' || e.key === '=') yakinlikAyarla(d.yakinlik * 1.12, 0, 0);
      else if (e.key === '-') yakinlikAyarla(d.yakinlik / 1.12, 0, 0);
      else if (e.key === '0') yakinlikAyarla(1);
      else if (e.key === 'Escape') KT.git('detay', d.kitap && d.kitap.id);
    });

    var z = null;
    window.addEventListener('resize', function () {
      if (document.documentElement.dataset.ekran !== 'okuma') return;
      clearTimeout(z);
      z = setTimeout(function () {
        olcuAyarla();
        onbellegiBosalt();
        $('.ak__sol').dataset.no = $('.ak__sag').dataset.no = '';
        yayilimCiz(true);
      }, 260);
    });
  }

  KT.okuma = { ac: ac, kapat: kapat, baglantilar: baglantilar, olcuAyarla: olcuAyarla };

})(window.KT);
