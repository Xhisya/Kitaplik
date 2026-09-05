/* ============================================================
   Kitaplık · kitap paylaşımı
   ------------------------------------------------------------
   Kullanıcılar 8 haneli "Kitaplık ID"leriyle birbirlerine kitap
   gönderebilir. İki kip:
     kopya → gönderildiği andaki hâliyle bir kopya gider; karşı tarafın
             değişiklikleri göndereni etkilemez.
     ortak → kitap iki hesapta ortak kullanılır; her kaydetmede değişiklik
             öteki hesaba da yansır (yansıtma sunucuda yapılır).

   Yetki ve sahiplik SUNUCUDA belirlenir; buradaki her çağrı oturum
   çerezini taşır. Bu dosya yalnız arayüz ve yerel içe aktarma yapar.
   ============================================================ */
window.KT = window.KT || {};

(function (KT) {
  'use strict';

  var el = KT.el, $ = KT.$;

  var durum = {
    gelenSayi: 0,        /* bekleyen gelen talep sayısı (rozet) */
    sonGoruldu: 0,       /* kullanıcının son gördüğü talep sayısı (toast için) */
    yoklamaSaati: 0
  };
  var dinleyiciler = [];

  function benimId() {
    var d = KT.hesap && KT.hesap.durum ? KT.hesap.durum() : null;
    return (d && d.kullanici && d.kullanici.id) || null;
  }
  function kitaplikId() {
    var d = KT.hesap && KT.hesap.durum ? KT.hesap.durum() : null;
    return (d && d.kullanici && d.kullanici.kitaplikId) || null;
  }

  function degisince(f) { dinleyiciler.push(f); }
  function duyur() { dinleyiciler.forEach(function (f) { try { f(durum); } catch (h) {} }); }

  /* ---------- sunucu çağrıları ---------- */

  function gelenleriGetir() {
    return KT.api.al('/api/paylasim/gelen').then(function (v) { return (v && v.talepler) || []; });
  }
  function gidenleriGetir() {
    return KT.api.al('/api/paylasim/giden').then(function (v) { return (v && v.talepler) || []; });
  }
  function engellenenleriGetir() {
    return KT.api.al('/api/paylasim/engellenenler').then(function (v) { return (v && v.engellenenler) || []; });
  }

  /* ---------- bildirim yoklaması ---------- */

  /** Gelen bekleyen talep sayısını sunucudan tazeler; rozeti günceller. */
  function tazele() {
    if (!benimId()) { durum.gelenSayi = 0; duyur(); return Promise.resolve(0); }
    return KT.api.al('/api/paylasim/gelen').then(function (v) {
      var sayi = (v && v.sayi) || 0;
      /* Yeni bir talep düştüyse bir kez haber ver. */
      if (sayi > durum.gelenSayi && durum.gelenSayi >= 0 && durum.sonGoruldu !== -1) {
        KT.bildir(sayi === 1 ? 'Sana bir kitap gönderme talebi geldi.' :
                  sayi + ' bekleyen kitap talebin var.', 'bilgi');
      }
      durum.gelenSayi = sayi;
      duyur();
      return sayi;
    }).catch(function () { return durum.gelenSayi; });
  }

  function yoklamaBaslat() {
    yoklamaDurdur();
    if (!benimId()) return;
    tazele();
    durum.yoklamaSaati = setInterval(function () {
      if (!document.hidden) tazele();
    }, 45000);
  }
  function yoklamaDurdur() {
    if (durum.yoklamaSaati) { clearInterval(durum.yoklamaSaati); durum.yoklamaSaati = 0; }
  }

  /* ---------- talep gönderme ---------- */

  /**
   * Seçili kitabı hedef Kitaplık ID'ye gönderir. Ortak kipte kitabın önce
   * eşitlenmesi gerektiği için, gönderim öncesi sessizce yukarı yollanır.
   */
  function talepGonder(yerelId, hedefId, not, ortakMi) {
    return KT.depo.kitap(yerelId).then(function (kitap) {
      if (!kitap) throw new Error('Kitap bulunamadı.');
      /* Kitabı DOSYALARIYLA sunucuya yolla: alıcı ikili verileri (görsel,
         PDF, kapak, font) paylaşım kapısından ancak sunucudaki kopyadan
         indirebiliyor. Bu yüzden kopya paylaşımında da önce eşitlenir. */
      var oncesi = KT.senk.gonder(yerelId).catch(function () { return null; });
      return oncesi.then(function () {
        return KT.depo.icerik(yerelId).then(function (icerik) {
          var govde = {
            hedefId: hedefId,
            not: not || '',
            ortak: !!ortakMi,
            kitap: {
              id: kitap.id, ad: kitap.ad, yazar: kitap.yazar, tur: kitap.tur,
              icerik: kitap.icerik, sayfaSayisi: kitap.sayfaSayisi, oran: kitap.oran,
              yogunluk: kitap.yogunluk, harf: kitap.harf, renk: kitap.renk,
              kapakTipi: kitap.kapakTipi, okunanSayfa: kitap.okunanSayfa
            },
            icerik: {
              sayfalar: (icerik && icerik.sayfalar) || [],
              bicimler: (icerik && icerik.bicimler) || [],
              renkler: (icerik && icerik.renkler) || [],
              gorseller: (icerik && icerik.gorseller) || [],
              stickerlar: (icerik && icerik.stickerlar) || [],
              kutular: (icerik && icerik.kutular) || []
            }
          };
          return KT.api.gonder('/api/paylasim/talep', govde);
        });
      });
    });
  }

  /* ---------- onay: gelen kitabı yerele al ---------- */

  /**
   * Talebi onaylar ve gelen kitabı yeni bir yerel kitap olarak kaydeder.
   * Gönderenin kitap kimliği KULLANILMAZ; alıcının kendi yeni kimliği
   * üretilir. Ortak kipte kitap eşitlenip sunucuya bağlanır.
   */
  function onayla(talepId) {
    return KT.api.gonder('/api/paylasim/' + encodeURIComponent(talepId) + '/onayla')
      .then(function (v) {
        var gelen = (v && v.kitap) || {};
        var k = gelen.kitap || {};
        var icerik = gelen.icerik || {};
        var yeniId = KT.kimlik();

        var kitap = {
          id: yeniId,
          ad: k.ad || 'Adsız Kitap',
          yazar: k.yazar || '',
          tur: k.tur === 'pdf' ? 'pdf' : 'yazma',
          icerik: k.icerik === 'gorsel' ? 'gorsel' : 'metin',
          sayfaSayisi: k.sayfaSayisi || 1,
          oran: k.oran || 0.707,
          yogunluk: k.yogunluk || 0,
          harf: k.harf || 0,
          renk: k.renk || null,
          kapakTipi: k.kapakTipi || null,
          okunanSayfa: 1,
          olusturma: Date.now(),
          /* sahip: senkronda sunucu belirler; yerelde de kendi hesabımıza yazalım */
          sahip: benimId() || undefined
        };

        return KT.depo.kaydet(kitap).then(function () {
          return KT.depo.metinYaz(yeniId, icerik.sayfalar || [], {
            bicimler: icerik.bicimler || [],
            renkler: icerik.renkler || [],
            gorseller: icerik.gorseller || [],
            stickerlar: icerik.stickerlar || [],
            kutular: icerik.kutular || []
          });
        }).then(function () {
          if (!benimId()) return null;
          /* 1) kitabı yolla  2) ikili dosyaları paylaşım kapısından indir
             3) yeniden yolla (dosyalar artık alıcının kendi kopyası olur) */
          return KT.senk.gonder(yeniId)
            .then(function () { return KT.senk.paylasimDosyalariIndir(talepId, yeniId).catch(function () {}); })
            .then(function () { return KT.senk.gonder(yeniId).catch(function () {}); })
            .then(function () {
              if (gelen.kip !== 'ortak') return null;
              return KT.api.gonder('/api/paylasim/' + encodeURIComponent(talepId) + '/baglan',
                { yerelId: yeniId }).catch(function (h) {
                  console.warn('[paylasim] ortak bağlama:', h && (h.mesaj || h.message));
                });
            });
        }).then(function () {
          return { kip: gelen.kip, ad: kitap.ad, id: yeniId };
        });
      });
  }

  function reddet(talepId) {
    return KT.api.gonder('/api/paylasim/' + encodeURIComponent(talepId) + '/reddet');
  }
  function engelle(hedefId) {
    return KT.api.gonder('/api/paylasim/engelle', { hedefId: hedefId });
  }
  function engelKaldir(hedefId) {
    return KT.api.gonder('/api/paylasim/engel-kaldir', { hedefId: hedefId });
  }

  /* ============================================================
     Paylaşım penceresi
     ============================================================ */

  function pencere(sekme) {
    if (!benimId()) {
      KT.bildir('Kitap paylaşmak için önce Google hesabınla giriş yap.', 'bilgi');
      KT.hesap.pencere();
      return;
    }
    var govde = el('div', { sinif: 'paylas' });

    /* --- kendi kimliğin --- */
    var kimlik = kitaplikId();
    if (kimlik) {
      var kimlikKutu = el('div', { sinif: 'paylas-kimlik' },
        el('div', null,
          el('div', { sinif: 'paylas-kimlik__etiket', metin: 'Senin Kitaplık ID’in' }),
          el('div', { sinif: 'paylas-kimlik__no', metin: kimlik })
        ),
        el('button', {
          sinif: 'dugme dugme--kucuk dugme--hayalet', metin: 'Kopyala',
          onclick: function () {
            try {
              navigator.clipboard.writeText(kimlik);
              KT.bildir('Kitaplık ID kopyalandı.');
            } catch (h) { KT.bildir('Kopyalanamadı: ' + kimlik, 'bilgi'); }
          }
        })
      );
      govde.appendChild(kimlikKutu);
    }

    /* --- sekmeler --- */
    var sekmeler = el('div', { sinif: 'paylas-sekme' });
    var govdeler = el('div');
    var aktif = sekme || 'gonder';

    [{ k: 'gonder', a: 'Kitap gönder' }, { k: 'talepler', a: 'Gönderme talepleri' }]
      .forEach(function (s) {
        sekmeler.appendChild(el('button', {
          type: 'button', sinif: 'paylas-sekme__ogesi', metin: s.a,
          'data-sekme': s.k, 'aria-pressed': String(aktif === s.k),
          onclick: function () {
            aktif = s.k;
            KT.$$('[data-sekme]', sekmeler).forEach(function (b) {
              b.setAttribute('aria-pressed', String(b.dataset.sekme === s.k));
            });
            ciz();
          }
        }));
      });

    function ciz() {
      govdeler.innerHTML = '';
      govdeler.appendChild(aktif === 'gonder' ? gonderBolumu() : taleplerBolumu());
    }

    govde.appendChild(sekmeler);
    govde.appendChild(govdeler);
    ciz();

    KT.kipAc({
      ustlik: 'Kitaplık',
      baslik: 'Kitabını paylaş',
      altlik: 'Kitaplarını Kitaplık ID’si olan başka bir kullanıcıya gönder. ' +
              'Ortak kullanımda kitap iki hesapta birlikte düzenlenir.',
      govde: govde
    });
  }

  /* --- "Kitap gönder" bölümü --- */
  function gonderBolumu() {
    var kok = el('div', { sinif: 'paylas-gonder' });

    var hedefGirdi = el('input', {
      sinif: 'girdi', type: 'text', inputmode: 'numeric', maxlength: '8',
      placeholder: 'örn. 24815097', 'aria-label': 'Alıcının Kitaplık ID’si'
    });
    hedefGirdi.addEventListener('input', function () {
      hedefGirdi.value = hedefGirdi.value.replace(/[^0-9]/g, '').slice(0, 8);
    });

    var kitapSec = el('select', { sinif: 'girdi', 'aria-label': 'Gönderilecek kitap' });
    kitapSec.appendChild(el('option', { value: '', metin: 'Yükleniyor…' }));

    KT.depo.tumKitaplar().then(function (liste) {
      var benim = liste.filter(function (k) { return !k.sahip || k.sahip === benimId(); });
      kitapSec.innerHTML = '';
      if (!benim.length) {
        kitapSec.appendChild(el('option', { value: '', metin: 'Gönderilecek kitabın yok' }));
        return;
      }
      kitapSec.appendChild(el('option', { value: '', metin: 'Kitap seç…' }));
      benim.forEach(function (k) {
        kitapSec.appendChild(el('option', { value: k.id,
          metin: KT.kisalt(k.ad || 'Adsız', 40) + (k.yazar ? ' — ' + KT.kisalt(k.yazar, 24) : '') }));
      });
    }).catch(function () {
      kitapSec.innerHTML = '';
      kitapSec.appendChild(el('option', { value: '', metin: 'Kitaplar okunamadı' }));
    });

    var ortak = el('input', { type: 'checkbox', id: 'paylasOrtak' });
    var ortakSatiri = el('label', { sinif: 'paylas-ortak' },
      ortak,
      el('span', null,
        el('strong', { metin: 'Ortak kullanım' }),
        el('small', { metin: 'Açıkken kitap iki hesapta ortak düzenlenir; her değişiklik ' +
          'iki tarafa da kaydedilir. Kapalıyken kopyası gönderilir, değişiklikler ayrışır.' })
      )
    );

    var notGirdi = el('textarea', {
      sinif: 'girdi', rows: '2', maxlength: '500',
      placeholder: 'İstersen bir not bırak (isteğe bağlı)…', 'aria-label': 'Not'
    });

    var gonderD = el('button', {
      sinif: 'dugme dugme--birincil', html: KT.simge('paylas') + ' Gönder',
      onclick: function () {
        var hedef = hedefGirdi.value.trim();
        var yerelId = kitapSec.value;
        if (!/^[0-9]{8}$/.test(hedef)) { KT.bildir('8 haneli bir Kitaplık ID gir.', 'hata'); hedefGirdi.focus(); return; }
        if (!yerelId) { KT.bildir('Gönderilecek bir kitap seç.', 'hata'); return; }

        gonderD.setAttribute('disabled', 'disabled');
        var eski = gonderD.innerHTML;
        gonderD.textContent = 'Gönderiliyor…';
        talepGonder(yerelId, hedef, notGirdi.value.trim(), ortak.checked)
          .then(function () {
            KT.bildir('Gönderme talebi iletildi. Onaylanınca kitap karşı tarafa geçer.');
            hedefGirdi.value = ''; notGirdi.value = ''; kitapSec.value = ''; ortak.checked = false;
          })
          .catch(function (h) {
            KT.bildir(h.mesaj || h.message || 'Gönderilemedi.', 'hata');
          })
          .then(function () {
            gonderD.removeAttribute('disabled'); gonderD.innerHTML = eski;
          });
      }
    });

    kok.appendChild(alan('Alıcının Kitaplık ID’si', hedefGirdi));
    kok.appendChild(alan('Kitap', kitapSec));
    kok.appendChild(ortakSatiri);
    kok.appendChild(alan('Not', notGirdi));
    kok.appendChild(el('div', { sinif: 'detay__dugmeler', stil: 'margin-top:16px' }, gonderD));
    return kok;
  }

  function alan(etiket, girdi) {
    return el('label', { sinif: 'alan' },
      el('span', { sinif: 'alan__etiket', metin: etiket }), girdi);
  }

  /* --- "Gönderme talepleri" bölümü --- */
  function taleplerBolumu() {
    var kok = el('div', { sinif: 'paylas-talepler' });

    var altSekme = el('div', { sinif: 'secim', stil: 'max-width:320px;margin-bottom:14px' });
    var altAktif = 'gelen';
    var icerik = el('div');

    [{ k: 'gelen', a: 'Gelen' }, { k: 'giden', a: 'Gönderdiklerim' }].forEach(function (s) {
      altSekme.appendChild(el('button', {
        type: 'button', sinif: 'secim__ogesi', metin: s.a, 'aria-pressed': String(altAktif === s.k),
        onclick: function () {
          altAktif = s.k;
          KT.$$('.secim__ogesi', altSekme).forEach(function (b) {
            b.setAttribute('aria-pressed', String(b.textContent === s.a));
          });
          yenidenCiz();
        }
      }));
    });

    function yenidenCiz() {
      icerik.innerHTML = '';
      icerik.appendChild(el('div', { sinif: 'ayar-satiri__alt', metin: 'Yükleniyor…' }));
      var soz = altAktif === 'gelen' ? gelenleriGetir() : gidenleriGetir();
      soz.then(function (liste) {
        icerik.innerHTML = '';
        if (!liste.length) {
          icerik.appendChild(el('p', { sinif: 'paylas-bos',
            metin: altAktif === 'gelen' ? 'Bekleyen talebin yok.' : 'Henüz kitap göndermedin.' }));
          return;
        }
        liste.forEach(function (t) {
          icerik.appendChild(altAktif === 'gelen' ? gelenSatiri(t, yenidenCiz) : gidenSatiri(t));
        });
      }).catch(function () {
        icerik.innerHTML = '';
        icerik.appendChild(el('p', { sinif: 'paylas-bos', metin: 'Talepler alınamadı. Sunucu kapalı olabilir.' }));
      });
    }

    kok.appendChild(altSekme);
    kok.appendChild(icerik);
    yenidenCiz();
    return kok;
  }

  function gelenSatiri(t, yenile) {
    var kip = t.kip === 'ortak' ? 'Ortak kullanım' : 'Kopya';
    var govde = el('div', { sinif: 'paylas-oge' },
      el('div', { sinif: 'paylas-oge__bas' },
        el('div', null,
          el('div', { sinif: 'paylas-oge__ad', metin: t.kitapAdi || 'Adsız Kitap' }),
          el('div', { sinif: 'paylas-oge__alt' },
            el('span', { metin: 'ID ' + (t.gonderenId || '—') }),
            el('span', { sinif: 'paylas-etiket paylas-etiket--' + t.kip, metin: kip })
          )
        ),
        uclerMenusu(t.gonderenId, yenile)
      )
    );
    if (t.not) govde.appendChild(el('div', { sinif: 'paylas-oge__not', metin: '“' + t.not + '”' }));

    var onayD = el('button', {
      sinif: 'dugme dugme--kucuk dugme--birincil', metin: 'Onayla',
      onclick: function () {
        onayD.setAttribute('disabled', 'disabled');
        onayla(t.id).then(function (s) {
          KT.bildir('“' + s.ad + '” kitaplığına eklendi' + (s.kip === 'ortak' ? ' (ortak).' : '.'));
          tazele();
          if (KT.raf && KT.raf.yenile) KT.raf.yenile();
          yenile();
        }).catch(function (h) {
          onayD.removeAttribute('disabled');
          KT.bildir(h.mesaj || h.message || 'Onaylanamadı.', 'hata');
        });
      }
    });
    var redD = el('button', {
      sinif: 'dugme dugme--kucuk dugme--hayalet', metin: 'Reddet',
      onclick: function () {
        reddet(t.id).then(function () { tazele(); yenile(); })
          .catch(function (h) { KT.bildir(h.mesaj || h.message || 'İşlem başarısız.', 'hata'); });
      }
    });
    govde.appendChild(el('div', { sinif: 'paylas-oge__dugmeler' }, onayD, redD));
    return govde;
  }

  /** Üç nokta menüsü: göndereni engelle. */
  function uclerMenusu(gonderenId, yenile) {
    var kok = el('div', { sinif: 'paylas-menu' });
    var dugme = el('button', {
      type: 'button', sinif: 'ikon-dugme ikon-dugme--mini', 'aria-label': 'Diğer',
      title: 'Diğer', html: KT.simge('nokta')
    });
    var acilir = el('div', { sinif: 'paylas-menu__acilir', hidden: 'hidden' },
      el('button', {
        type: 'button', sinif: 'paylas-menu__ogesi', metin: 'Kullanıcıyı engelle',
        onclick: function () {
          acilir.hidden = true;
          KT.onay('Bu kullanıcı engellensin mi?',
            'ID ' + gonderenId + ' bir daha sana kitap gönderemez. Bekleyen talepleri de düşer. ' +
            'Engeli sonra Hesap penceresinden kaldırabilirsin.', 'Engelle', true).then(function (evet) {
              if (!evet) return;
              engelle(gonderenId).then(function () {
                KT.bildir('Kullanıcı engellendi.');
                tazele(); yenile();
              }).catch(function (h) { KT.bildir(h.mesaj || h.message || 'Engellenemedi.', 'hata'); });
            });
        }
      })
    );
    dugme.addEventListener('click', function (e) {
      e.stopPropagation();
      acilir.hidden = !acilir.hidden;
    });
    document.addEventListener('click', function () { acilir.hidden = true; });
    kok.appendChild(dugme);
    kok.appendChild(acilir);
    return kok;
  }

  function gidenSatiri(t) {
    var durumlar = { bekliyor: 'Bekliyor', onaylandi: 'Onaylandı', reddedildi: 'Reddedildi' };
    return el('div', { sinif: 'paylas-oge' },
      el('div', { sinif: 'paylas-oge__bas' },
        el('div', null,
          el('div', { sinif: 'paylas-oge__ad', metin: t.kitapAdi || 'Adsız Kitap' }),
          el('div', { sinif: 'paylas-oge__alt' },
            el('span', { metin: 'ID ' + (t.hedefId || '—') }),
            el('span', { sinif: 'paylas-etiket paylas-etiket--' + t.kip,
              metin: t.kip === 'ortak' ? 'Ortak' : 'Kopya' })
          )
        ),
        el('span', { sinif: 'paylas-durum paylas-durum--' + t.durum, metin: durumlar[t.durum] || t.durum })
      )
    );
  }

  /* ============================================================
     Engellenenler (Hesap penceresinden çağrılır)
     ============================================================ */
  function engellenenlerBolumu() {
    var kok = el('div', { sinif: 'ayar-satiri ayar-satiri--dikey' });
    var bas = el('div', null,
      el('div', { sinif: 'ayar-satiri__ad', metin: 'Engellenen kullanıcılar' }),
      el('div', { sinif: 'ayar-satiri__alt', metin: 'Engellediğin kişiler sana kitap gönderemez.' })
    );
    var liste = el('div', { sinif: 'engel-liste' });
    kok.appendChild(bas);
    kok.appendChild(liste);

    function ciz() {
      liste.innerHTML = '';
      liste.appendChild(el('div', { sinif: 'ayar-satiri__alt', metin: 'Yükleniyor…' }));
      engellenenleriGetir().then(function (l) {
        liste.innerHTML = '';
        if (!l.length) {
          liste.appendChild(el('div', { sinif: 'ayar-satiri__alt', metin: 'Kimseyi engellemedin.' }));
          return;
        }
        l.forEach(function (e2) {
          liste.appendChild(el('div', { sinif: 'engel-oge' },
            el('span', { sinif: 'engel-oge__ad', metin: 'ID ' + e2.kitaplikId +
              (e2.ad ? ' · ' + KT.kisalt(e2.ad, 20) : '') }),
            el('button', {
              sinif: 'dugme dugme--kucuk dugme--hayalet', metin: 'Engeli kaldır',
              onclick: function () {
                engelKaldir(e2.kitaplikId).then(function () { KT.bildir('Engel kaldırıldı.'); ciz(); })
                  .catch(function (h) { KT.bildir(h.mesaj || h.message || 'İşlem başarısız.', 'hata'); });
              }
            })
          ));
        });
      }).catch(function () {
        liste.innerHTML = '';
        liste.appendChild(el('div', { sinif: 'ayar-satiri__alt', metin: 'Liste alınamadı.' }));
      });
    }
    ciz();
    return kok;
  }

  KT.paylasim = {
    pencere: pencere,
    tazele: tazele,
    durum: function () { return durum; },
    degisince: degisince,
    yoklamaBaslat: yoklamaBaslat,
    yoklamaDurdur: yoklamaDurdur,
    engellenenlerBolumu: engellenenlerBolumu
  };

})(window.KT);
