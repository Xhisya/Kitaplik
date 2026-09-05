/* ============================================================
   Kitaplık · yönlendirme ve açılış
   ============================================================ */
window.KT = window.KT || {};

(function (KT) {
  'use strict';

  var $ = KT.$;
  var EKRANLAR = ['raf', 'detay', 'okuma', 'yazma'];
  var simdiki = 'raf';
  var sonKitap = null;
  var yonlendiriyor = false;

  /* ---------- adres çubuğu ---------- */
  function adres(ekran, id) {
    if (ekran === 'raf') return '#raf';
    if (ekran === 'detay') return '#kitap/' + id;
    if (ekran === 'okuma') return '#oku/' + id;
    if (ekran === 'yazma') return '#yaz/' + id;
    return '#raf';
  }

  function adresiCoz() {
    var h = (location.hash || '').replace(/^#/, '');
    if (!h || h === 'raf') return { ekran: 'raf', id: null };
    var p = h.split('/');
    var esle = { kitap: 'detay', oku: 'okuma', yaz: 'yazma' };
    if (esle[p[0]] && p[1]) return { ekran: esle[p[0]], id: p[1] };
    return { ekran: 'raf', id: null };
  }

  /* ---------- ekran değiştirme ---------- */
  function git(ekran, id, adresYazma) {
    if (EKRANLAR.indexOf(ekran) < 0) ekran = 'raf';
    if ((ekran === 'detay' || ekran === 'okuma' || ekran === 'yazma') && !id) {
      id = sonKitap;
      if (!id) ekran = 'raf';
    }

    /* çıkış kancaları */
    if (simdiki === 'okuma' && ekran !== 'okuma') KT.okuma.kapat();
    if (simdiki === 'yazma' && ekran !== 'yazma') KT.yazma.kapat();
    if ((simdiki === 'okuma' || simdiki === 'yazma') && ekran !== simdiki) odakKapat();

    simdiki = ekran;
    if (id) sonKitap = id;

    document.documentElement.dataset.ekran = ekran;
    KT.$$('.ekran').forEach(function (e) {
      e.classList.toggle('aktif', e.dataset.ad === ekran);
    });

    if (!adresYazma) {
      yonlendiriyor = true;
      var yeni = adres(ekran, id);
      if (location.hash !== yeni) location.hash = yeni;
      setTimeout(function () { yonlendiriyor = false; }, 30);
    }

    /* giriş kancaları */
    if (ekran === 'detay') KT.raf.detayGoster(id);
    else if (ekran === 'okuma') { KT.okuma.ac(id).then(function () { KT.okuma.olcuAyarla(); }); }
    else if (ekran === 'yazma') KT.yazma.ac(id);
    else if (ekran === 'raf') KT.raf.ciz();

    var kaydirilan = $('.ekran.aktif');
    if (kaydirilan) kaydirilan.scrollTop = 0;
  }

  /** Hesap düğmesi: giriş varsa profil resmi, oturum bittiyse uyarı işareti. */
  function hesapDugmesiniTazele(d) {
    var dugme = $('#btnHesap');
    if (!dugme) return;
    var k = d && d.kullanici;

    dugme.classList.toggle('ikon-dugme--uyari', !!(d && d.oturumBitti));
    var eski = dugme.querySelector('.ikon-dugme__avatar');
    if (eski) eski.remove();
    var simge = dugme.querySelector('svg');

    if (!k) {
      if (simge) simge.style.display = '';
      dugme.title = 'Hesap';
      return;
    }

    dugme.title = (k.ad || k.eposta || 'Hesap') + (d.oturumBitti ? ' · oturum bitti' : '');
    var kap = KT.el('span', { sinif: 'ikon-dugme__avatar' });
    if (k.resim) {
      var resim = KT.el('img', { src: k.resim, alt: '' });
      resim.referrerPolicy = 'no-referrer';
      resim.onerror = function () { resim.remove(); kap.textContent = basHarfi(k); };
      kap.appendChild(resim);
    } else {
      kap.textContent = basHarfi(k);
    }
    if (simge) simge.style.display = 'none';
    dugme.appendChild(kap);
  }

  function basHarfi(k) {
    return KT.buyukTR(String(k.ad || k.eposta || '?').trim().charAt(0));
  }

  /** Paylaşım rozetini (bekleyen gelen talep sayısı) tazeler. */
  function paylasRozetiTazele(pd) {
    var rozet = $('#paylasRozet');
    if (!rozet) return;
    var n = (pd && pd.gelenSayi) || 0;
    rozet.textContent = n > 9 ? '9+' : String(n);
    rozet.hidden = n <= 0;
  }

  /** Giriş varsa paylaşım yoklamasını başlatır, yoksa durdurup rozeti siler. */
  function paylasimiSenkronla(d) {
    if (!KT.paylasim) return;
    if (d && d.kullanici && !d.oturumBitti) KT.paylasim.yoklamaBaslat();
    else { KT.paylasim.yoklamaDurdur(); paylasRozetiTazele({ gelenSayi: 0 }); }
  }

  /* ============================================================
     Erken erişim duyurusu
     ------------------------------------------------------------
     Siteye ilk girişte sağ üstte belirir. Kapatıldığında bir daha
     gösterilmez (tercih localStorage'da). Üst çubuğun altına oturur,
     düğmeleri kapatmaz; dar ekranda tam genişliğe yayılır.
     ============================================================ */
  var DUYURU_ANAHTARI = 'kitaplik.duyuru';
  var DUYURU_SURUM = 'erken-erisim-1';   /* metin değişirse artır: kutu yeniden görünür */

  function duyuruGoster() {
    var kapatilan = null;
    try { kapatilan = localStorage.getItem(DUYURU_ANAHTARI); } catch (h) {}
    if (kapatilan === DUYURU_SURUM) return;

    var kutu = KT.el('div', { sinif: 'duyuru', role: 'status' },
      KT.el('p', { sinif: 'duyuru__metin', metin:
        'Bu site şu anda erken erişim durumundadır ve güncel olarak ' +
        'geliştirilmektedir. Bir hata veya tavsiye için ' +
        'kitaplikiletisim@hotmail.com adresinden bize ulaşabilirsiniz.' }),
      KT.el('button', {
        sinif: 'duyuru__kapat', type: 'button',
        'aria-label': 'Duyuruyu kapat', title: 'Kapat',
        html: KT.simge('kapat'),
        onclick: function () {
          kutu.classList.add('duyuru--kapaniyor');
          try { localStorage.setItem(DUYURU_ANAHTARI, DUYURU_SURUM); } catch (h) {}
          /* Geçiş bitmezse (hareket kapalıysa) yine de kaldırılsın. */
          setTimeout(function () { kutu.remove(); }, 320);
        }
      })
    );
    document.body.appendChild(kutu);
  }

  /* ============================================================
     Odak modu — okuma/yazma ekranında dikkat dağıtıcıları gizler
     ============================================================ */
  function odakHedef(ad) { return ad === 'yazma' ? $('.yazma') : $('.okuma'); }

  function odakDegistir(ad) {
    var k = odakHedef(ad);
    if (!k) return;
    var acildi = k.classList.toggle('odak-modu');
    document.documentElement.classList.toggle('odak-acik', acildi);
    if (acildi) KT.bildir('Odak modu açık. Araçlar üstte gizlendi; imleci yukarı götürünce ya da Esc ile çıkarsın.', 'bilgi');
  }

  function odakKapat() {
    KT.$$('.odak-modu').forEach(function (k) { k.classList.remove('odak-modu'); });
    document.documentElement.classList.remove('odak-acik');
  }

  function odakKur() {
    KT.$$('.odak-dugme').forEach(function (dm) {
      dm.addEventListener('click', function () { odakDegistir(dm.dataset.odak); });
    });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && document.documentElement.classList.contains('odak-acik')
          && !document.documentElement.classList.contains('kip-acik')) {
        odakKapat();
      }
    });
  }

  /* ---------- yazım denetimi (kırmızı alt çizgi) ----------
     Tarayıcının kendi sözlüğünü kullanır (lang=tr); çevrimdışı çalışır,
     ek veri indirmez. Tercih localStorage'da; varsayılan açık. */
  var YAZIM_ANAHTAR = 'kitaplik.yazim';
  function yazimAcikMi() {
    try { return localStorage.getItem(YAZIM_ANAHTAR) !== 'kapali'; } catch (h) { return true; }
  }
  function yazimUygula(acik) {
    var y = $('#yazac'); if (y) y.spellcheck = acik;
    var dm = $('#yzYazim'); if (dm) dm.setAttribute('aria-pressed', String(acik));
  }
  function yazimKur() {
    var acik = yazimAcikMi();
    yazimUygula(acik);
    var dm = $('#yzYazim');
    if (!dm) return;
    dm.addEventListener('click', function () {
      acik = !acik;
      try { localStorage.setItem(YAZIM_ANAHTAR, acik ? 'acik' : 'kapali'); } catch (h) {}
      yazimUygula(acik);
      KT.bildir(acik ? 'Yazım denetimi açık.' : 'Yazım denetimi kapalı.');
      var y = $('#yazac'); if (y) { y.blur(); setTimeout(function () { y.focus(); }, 0); }
    });
  }

  /* ---------- açılış ---------- */
  function baslat() {
    KT.raf.baglantilar();
    KT.okuma.baglantilar();
    KT.yazma.baglantilar();

    $('#btnYeni').addEventListener('click', function () { KT.ekle.baslat(); });
    $('#btnAyarlar').addEventListener('click', function () { KT.ayar.pencere(); });
    $('#btnHesap').addEventListener('click', function () { KT.hesap.pencere(); });
    $('#btnPaylas').addEventListener('click', function () { KT.paylasim.pencere(); });
    /* Üst çubuktaki hesap düğmesi giriş durumunu gösterir. */
    KT.hesap.degisince(hesapDugmesiniTazele);
    hesapDugmesiniTazele(KT.hesap.durum());
    /* Paylaşım rozeti: hesap girişiyle yoklama başlar, talep sayısı rozete düşer. */
    KT.paylasim.degisince(paylasRozetiTazele);
    KT.hesap.degisince(paylasimiSenkronla);
    document.addEventListener('visibilitychange', function () {
      if (!document.hidden && KT.hesap.durum().kullanici) KT.paylasim.tazele();
    });
    KT.ayar.isikDugmeleriniTazele();
    odakKur();
    yazimKur();
    duyuruGoster();
    /* Hesap bağlıysa açılışta tarayıcının açık Google hesaplarıyla sessizce
       eşleşir; bağlı değilse hiçbir şey yüklemez. */
    KT.hesap.otomatikGiris();

    KT.$$('[data-git]').forEach(function (dm) {
      dm.addEventListener('click', function (e) {
        e.preventDefault();
        git(dm.dataset.git, sonKitap);
      });
    });

    window.addEventListener('hashchange', function () {
      if (yonlendiriyor) return;
      var y = adresiCoz();
      git(y.ekran, y.id, true);
    });

    /* kısayollar */
    document.addEventListener('keydown', function (e) {
      if (e.target && /^(INPUT|TEXTAREA)$/.test(e.target.tagName)) return;
      if (e.key === 'n' && !e.ctrlKey && !e.metaKey && document.documentElement.dataset.ekran === 'raf') {
        KT.ekle.baslat();
      } else if (e.key === '/' && document.documentElement.dataset.ekran === 'raf') {
        e.preventDefault();
        $('#araKutusu').focus();
      }
    });

    KT.raf.yenile().then(function () {
      var y = adresiCoz();
      git(y.ekran, y.id, true);
    }).catch(function (h) {
      console.error(h);
      KT.bildir('Kitaplık açılamadı: ' + (h.message || 'bilinmeyen hata'), 'hata');
    });

    /* pdf.js bilinçli olarak açılışta yüklenmez; kitap ekleme kipi açılınca
       arka planda getirilir (js/ekle.js → baslat). */
  }

  KT.git = git;

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', baslat);
  } else {
    baslat();
  }

})(window.KT);
