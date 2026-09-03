/* ============================================================
   Kitaplık · 3B kitap figürü kurucusu ve döndürme denetimi
   ============================================================ */
window.KT = window.KT || {};

(function (KT) {
  'use strict';

  /* Kapak/cilt renkleri — palete uyumlu koyu tonlar */
  var RENKLER = [
    { ad: 'Gece Laciverti', kod: '#2E3254' },
    { ad: 'Mürekkep',       kod: '#1F2340' },
    { ad: 'Menekşe',        kod: '#453B6B' },
    { ad: 'Kiremit',        kod: '#7A3B34' },
    { ad: 'Zeytin',         kod: '#45543F' },
    { ad: 'Erik',           kod: '#5A3450' },
    { ad: 'Petrol',         kod: '#284A55' },
    { ad: 'Tütün',          kod: '#6B4A2A' },
    { ad: 'Pirinç',         kod: '#8A6A32' },
    { ad: 'Bordo',          kod: '#5E2733' }
  ];

  function ayikla(hex) {
    var h = String(hex || '#2E3254').replace('#', '');
    if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
    return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
  }
  /* Rengi kendi tonunu koruyarak koyultur (paletteki laciverte doğru karıştırmaz —
     yoksa açık renkli bir PDF kapağı sırtta mavimsi griye kaçardı). */
  function koyulastir(hex, oran) {
    var y = ayikla(hex).map(function (v) { return Math.max(0, Math.round(v * (1 - oran))); });
    return '#' + y.map(function (v) { return ('0' + v.toString(16)).slice(-2); }).join('');
  }

  /* Renk artık hesap eşitlemesiyle sunucudan da gelebiliyor; CSS'e yazılmadan
     önce biçimi doğrulanır. Tanınmayan değer sessizce paletten seçilene döner. */
  var HEX_KALIBI = /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/;

  /** Kitaba göre değişmeyen bir renk seçer (renk kaydedilmemişse). */
  function renkSec(kitap) {
    if (kitap && typeof kitap.renk === 'string' && HEX_KALIBI.test(kitap.renk.trim())) {
      return kitap.renk.trim();
    }
    var i = KT.karma((kitap && (kitap.id || kitap.ad)) || 'k') % RENKLER.length;
    return RENKLER[i].kod;
  }

  /* ---------- ölçü çarpanları ----------
     Kullanıcı rafta kitabın kalınlığını ve boyunu estetik olarak
     ayarlayabiliyor. Bu SAYFA SAYISINI DEĞİŞTİRMEZ: 1200 sayfalık bir
     kitap ince görünebilir, içindeki sayfa sayısı aynı kalır. Sınırlar
     rafın düzeni bozulmasın diye dar tutuldu. */
  var KALINLIK_EN_AZ = 0.4, KALINLIK_EN_COK = 2;
  var BOY_EN_AZ = 0.75, BOY_EN_COK = 1.3;

  function carpan(deger, enAz, enCok) {
    var s = Number(deger);
    if (!isFinite(s) || s <= 0) return 1;
    return Math.min(enCok, Math.max(enAz, s));
  }

  function kalinlikCarpani(kitap) { return carpan(kitap && kitap.kalinlikCarpani, KALINLIK_EN_AZ, KALINLIK_EN_COK); }
  function boyCarpani(kitap) { return carpan(kitap && kitap.boyCarpani, BOY_EN_AZ, BOY_EN_COK); }

  /* ---------- kapak yüzeyi ---------- */
  function kapakIcerigi(kitap, kapakUrl) {
    if (kapakUrl) {
      return KT.el('img', { sinif: 'kapak-resmi', src: kapakUrl, alt: '', draggable: 'false' });
    }
    var kok = KT.el('div', { sinif: 'kapak-tipo' });
    kok.appendChild(KT.el('span', {
      sinif: 'kapak-tipo__ust',
      metin: kitap.tur === 'yazma' ? 'Elyazması' : 'Kitaplık'
    }));
    var orta = KT.el('div', { stil: 'display:grid;align-content:center;gap:2%;min-height:0' });
    orta.appendChild(KT.el('span', { sinif: 'kapak-tipo__ad', metin: kitap.ad || 'Adsız Kitap' }));
    orta.appendChild(KT.el('span', { sinif: 'kapak-tipo__cizgi' }));
    kok.appendChild(orta);
    kok.appendChild(KT.el('span', {
      sinif: 'kapak-tipo__yazar',
      metin: KT.kisalt(kitap.yazar || 'Bilinmeyen Yazar', 26)
    }));
    return kok;
  }

  /**
   * Bir yüze görsel yerleştirir. Görsel yüklenemezse (adres ölmüş, ağ yok)
   * öğe sessizce kaldırılır ve altındaki mevcut tasarım görünür — yani
   * hiçbir koşulda boş bir yüz kalmaz.
   */
  function yuzeGorsel(yuz, url, sinif) {
    if (!url) return;
    var resim = KT.el('img', { sinif: sinif || 'kapak-resmi', src: url, alt: '', draggable: 'false' });
    resim.referrerPolicy = 'no-referrer';
    resim.onerror = function () { resim.remove(); };
    yuz.appendChild(resim);
    yuz.classList.add('kk--resimli');
  }

  /**
   * Kitabın 3B kutusunun piksel ölçüleri.
   * yap() bunu kullanır; raf yerleşimi de aynı sayılara ihtiyaç duyduğu için
   * (yatık kitabın kapladığı yer, satırı bölme hesabı) dışarı açıldı — iki
   * yerde ayrı hesaplanırsa kitaplar rafta kayar.
   */
  function olcu(kitap, ayar) {
    ayar = ayar || {};
    kitap = kitap || {};
    /* Kullanıcının boy ayarı, çağıranın verdiği boya çarpan olarak biner. */
    var boy = Math.round((ayar.boy || 260) * boyCarpani(kitap));
    /* Genişlik kitabın kendi en/boy oranından gelir: PDF eklenince ilk sayfanın
       oranı kaydedilir, böylece kapak görseli kırpılmadan yüzüne oturur. */
    var oran = Math.max(0.42, Math.min(1.4, ayar.oran || kitap.oran || 0.67));
    var en = ayar.en || Math.round(boy * oran);
    var derin = ayar.derinlik ||
      KT.kalinlik(kitap.sayfaSayisi, (ayar.kalinlikOlcek || 1) * kalinlikCarpani(kitap));
    /* çok kalın ciltler kapak genişliğini geçmesin — inandırıcı kalsın */
    derin = Math.max(6, Math.min(derin, Math.round(en * 0.62)));
    return { boy: boy, en: en, derin: derin, oran: oran };
  }

  /**
   * 3B kitap öğesi üretir.
   * @param {Object} kitap {id, ad, yazar, sayfaSayisi, renk, tur}
   * @param {Object} ayar  {boy, en, kalinlikOlcek, kapakUrl, durgun, yaprakli, golge}
   */
  function yap(kitap, ayar) {
    ayar = ayar || {};
    var o = olcu(kitap, ayar);
    var boy = o.boy, en = o.en, derin = o.derin;
    var renk = renkSec(kitap);
    var acik = KT.aciklik(renk) > 0.55;          /* açık kapakta sırt yazısı koyu olmalı */

    var kok = KT.el('div', {
      sinif: 'kitap3d' + (ayar.durgun ? ' kitap3d--durgun' : '') + (ayar.sade ? ' kitap3d--sade' : ''),
      degisken: {
        '--bw': en + 'px',
        '--bh': boy + 'px',
        '--bd': derin + 'px',
        '--renk': renk,
        '--renk-koyu': koyulastir(renk, acik ? 0.22 : 0.45),
        '--sirt-metin': acik ? 'rgba(26, 28, 46, .88)' : 'rgba(238, 235, 218, .92)',
        '--sirt-bant': acik ? 'rgba(120, 92, 38, .55)' : 'rgba(198, 161, 91, .65)',
        '--sirt-golge': acik ? 'rgba(255, 255, 255, .45)' : 'rgba(0, 0, 0, .5)'
      }
    });

    var yuzer = KT.el('div', { sinif: 'kitap3d__yuzer' });
    var govde = KT.el('div', { sinif: 'kitap3d__govde' });

    /* "sade" kip yalnız kapak içini atlar. Daha önce arka kapak ve alt kenar da
       atlanıyordu; ama raf perspektifinde ortadan uzak kitaplar yandan görülüyor
       ve eksik yüzlerin yerinde kitabın içine bakan boşluklar açılıyordu. */
    var sade = !!ayar.sade;

    /* --- arka kapak ---
       Gerçek baskının arka kapağı bulunduysa (ya da kullanıcı kendi
       görselini eklediyse) o kullanılır. Bulunamadıysa BAŞKA BİR BASKININ
       arka kapağı ASLA konmaz; mevcut nötr cilt yüzeyi olduğu gibi kalır. */
    var arka = KT.el('div', { sinif: 'kk kk--arka' });
    yuzeGorsel(arka, ayar.arkaKapakUrl, 'kapak-resmi kapak-resmi--arka');
    govde.appendChild(arka);

    /* --- sırt ---
       Gerçek sırt görseli varsa yüze serilir; yoksa mevcut sistemdeki
       yazılı sırt tasarımı çalışır. */
    var sirt = KT.el('div', { sinif: 'kk kk--sirt' });
    if (ayar.sirtUrl) {
      yuzeGorsel(sirt, ayar.sirtUrl, 'kapak-resmi kapak-resmi--sirt');
    } else if (derin >= 18) {
      sirt.appendChild(KT.el('span', { sinif: 'sirt__yazi', metin: KT.kisalt(kitap.ad || 'Adsız', 34) }));
    }
    govde.appendChild(sirt);

    /* sayfa kenarları */
    govde.appendChild(KT.el('div', { sinif: 'kk kk--kesit' }));
    govde.appendChild(KT.el('div', { sinif: 'kk kk--ust' }));
    govde.appendChild(KT.el('div', { sinif: 'kk kk--alt' }));

    /* açılınca görünen yapraklar */
    if (ayar.yaprakli !== false) {
      for (var y = 0; y < 3; y++) govde.appendChild(KT.el('div', { sinif: 'k-yaprak' }));
    }

    /* ön kapak (menteşeli) */
    var mentese = KT.el('div', { sinif: 'k-mentese' });
    var on = KT.el('div', { sinif: 'kk kk--on' });
    on.appendChild(kapakIcerigi(kitap, ayar.kapakUrl));
    mentese.appendChild(on);
    if (!sade) mentese.appendChild(KT.el('div', { sinif: 'kk kk--onic' }));
    govde.appendChild(mentese);

    yuzer.appendChild(govde);
    kok.appendChild(yuzer);

    if (ayar.golge !== false) kok.appendChild(KT.el('div', { sinif: 'kitap-golge' }));
    if (ayar.olcuRozeti) {
      kok.appendChild(KT.el('span', {
        sinif: 'kitap3d__olcu',
        metin: KT.sayfaSozu(kitap.sayfaSayisi) + ' · ' + derin + ' px'
      }));
    }
    return kok;
  }

  /** Kapağı açar / kapatır. */
  function ac(kok, durum) {
    if (!kok) return;
    kok.classList.toggle('acik', durum !== false ? (durum === undefined ? !kok.classList.contains('acik') : true) : false);
  }

  /**
   * Fare / dokunmatik ile 360° döndürme.
   * @param {HTMLElement} kok  .kitap3d öğesi
   * @param {HTMLElement} alan sürüklemenin dinleneceği alan (varsayılan kok)
   * @param {Object} ayar {baslangicY, baslangicX, tiklayinca}
   */
  function dondur(kok, alan, ayar) {
    ayar = ayar || {};
    alan = alan || kok;
    var donY = ayar.baslangicY === undefined ? -26 : ayar.baslangicY;
    var donX = ayar.baslangicX === undefined ? -6 : ayar.baslangicX;
    var basX = 0, basY = 0, oncekiX = 0, hiz = 0, sonZaman = 0;
    var suruk = false, hareketEtti = false, cerceve = 0;

    uygula();

    function uygula() {
      kok.style.setProperty('--donY', donY.toFixed(2) + 'deg');
      kok.style.setProperty('--donX', donX.toFixed(2) + 'deg');
    }

    function bas(e) {
      if (e.button !== undefined && e.button !== 0) return;
      suruk = true; hareketEtti = false;
      clearTimeout(geriSaat); cancelAnimationFrame(geriCerceve);
      basX = e.clientX; basY = e.clientY; oncekiX = e.clientX;
      hiz = 0; sonZaman = performance.now();
      cancelAnimationFrame(cerceve);
      kok.classList.add('suruklu');
      alan.setPointerCapture && alan.setPointerCapture(e.pointerId);
    }

    function kimilda(e) {
      if (!suruk) return;
      var dx = e.clientX - basX, dy = e.clientY - basY;
      if (!hareketEtti && Math.abs(dx) + Math.abs(dy) > 4) {
        hareketEtti = true;
        alan.classList.add('suruklendi');
      }
      donY += (e.clientX - oncekiX) * 0.55;
      donX = Math.max(-52, Math.min(52, donX - dy * 0.012));
      var simdi = performance.now();
      var gecen = Math.max(8, simdi - sonZaman);
      hiz = (e.clientX - oncekiX) / gecen * 8;
      oncekiX = e.clientX; sonZaman = simdi;
      uygula();
    }

    function birak() {
      if (!suruk) return;
      suruk = false;
      kok.classList.remove('suruklu');
      if (!hareketEtti) { if (ayar.tiklayinca) ayar.tiklayinca(); return; }
      /* atalet */
      (function sur() {
        if (Math.abs(hiz) < 0.05) { geriDonusuKur(); return; }
        donY += hiz;
        hiz *= 0.94;
        uygula();
        cerceve = requestAnimationFrame(sur);
      })();
    }

    /* ---------- kendiliğinden ön yüze dönme ----------
       Kitap çevrildikten bir süre sonra yumuşakça başlangıç açısına
       döner; bırakıldığı açıda kalmaz. ayar.geriDonus
       milisaniye cinsinden verilmezse bu davranış hiç çalışmaz — mevcut
       ekranlar (kitap sahnesi, sihirbaz önizlemesi) etkilenmez. */
    var geriSaat = 0, geriCerceve = 0;

    function geriDonusuKur() {
      if (!ayar.geriDonus) return;
      clearTimeout(geriSaat);
      geriSaat = setTimeout(geriDon, ayar.geriDonus);
    }

    function geriDon() {
      var hedefY = ayar.baslangicY === undefined ? -26 : ayar.baslangicY;
      var hedefX = ayar.baslangicX === undefined ? -6 : ayar.baslangicX;
      /* En kısa yoldan dön: 350° dönmüş bir kitap geriye 10° gitmeli. */
      var fark = ((hedefY - donY + 180) % 360 + 360) % 360 - 180;
      hedefY = donY + fark;

      cancelAnimationFrame(geriCerceve);
      (function adim() {
        if (suruk) return;                      /* kullanıcı yeniden tuttu */
        donY += (hedefY - donY) * 0.14;
        donX += (hedefX - donX) * 0.14;
        uygula();
        if (Math.abs(hedefY - donY) > 0.4 || Math.abs(hedefX - donX) > 0.4) {
          geriCerceve = requestAnimationFrame(adim);
        } else {
          donY = hedefY; donX = hedefX; uygula();
        }
      })();
    }

    alan.addEventListener('pointerdown', bas);
    alan.addEventListener('pointermove', kimilda);
    alan.addEventListener('pointerup', birak);
    alan.addEventListener('pointercancel', birak);
    alan.addEventListener('pointerleave', birak);
    alan.addEventListener('dragstart', function (e) { e.preventDefault(); });

    return {
      ayarla: function (y, x) { donY = y; if (x !== undefined) donX = x; uygula(); },
      birak: function () { clearTimeout(geriSaat); cancelAnimationFrame(geriCerceve); cancelAnimationFrame(cerceve); },
      donusuAl: function () { return { y: donY, x: donX }; }
    };
  }

  KT.kitap3d = {
    yap: yap,
    olcu: olcu,
    ac: ac,
    dondur: dondur,
    RENKLER: RENKLER,
    renkSec: renkSec,
    koyulastir: koyulastir,
    /* Estetik ölçü sınırları — arayüz kaydıraçları bunları kullanır */
    SINIR: { kalinlikEnAz: KALINLIK_EN_AZ, kalinlikEnCok: KALINLIK_EN_COK,
             boyEnAz: BOY_EN_AZ, boyEnCok: BOY_EN_COK },
    kalinlikCarpani: kalinlikCarpani,
    boyCarpani: boyCarpani
  };

})(window.KT);
