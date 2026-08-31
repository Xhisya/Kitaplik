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

  /* ---------- açılış ---------- */
  function baslat() {
    KT.raf.baglantilar();
    KT.okuma.baglantilar();
    KT.yazma.baglantilar();

    $('#btnYeni').addEventListener('click', function () { KT.ekle.baslat(); });
    $('#btnAyarlar').addEventListener('click', function () { KT.ayar.pencere(); });
    $('#btnHesap').addEventListener('click', function () { KT.hesap.pencere(); });
    /* Üst çubuktaki hesap düğmesi giriş durumunu gösterir. */
    KT.hesap.degisince(hesapDugmesiniTazele);
    hesapDugmesiniTazele(KT.hesap.durum());
    KT.ayar.isikDugmeleriniTazele();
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
