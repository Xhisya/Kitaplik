/* ============================================================
   Kitaplık · "Öğren" — seçilen kelimeyi arayıp anlamını getirir
   ------------------------------------------------------------
   Kaynaklar, sırayla denenir:
     1. TDK Güncel Türkçe Sözlük (sozluk.gov.tr) — asıl kaynak
     2. Vikipedi özeti (tr.wikipedia.org) — özel adlar, terimler
   İkisi de tarayıcıdan doğrudan çağrılabiliyor (CORS açık), bu yüzden
   Kitaplık'ın kendi sunucusu kapalıyken de çalışır. Yalnız internet ister.

   Türkçe çekim eki sorunu: metinde kelime "kitabın", "gördüğü" gibi
   çekimli geçiyor; sözlükte ise kök var. Bu yüzden kelimenin sonundan
   kademeli olarak harf düşürülüp aday kökler üretiliyor. Ayrıca:
     * ünsüz yumuşaması geri alınıyor (kitab→kitap, ağac→ağaç)
     * ikizleşme çözülüyor (hakk→hak)
     * fiil kökleri mastarla aranıyor (gör→görmek/görmak)
   ============================================================ */
window.KT = window.KT || {};

(function (KT) {
  'use strict';

  var el = KT.el;
  var ONBELLEK_ANAHTARI = 'kitaplik.sozluk';
  var ONBELLEK_SINIRI = 300;
  var ZAMAN_ASIMI = 9000;

  var TDK = 'https://sozluk.gov.tr/gts?ara=';
  var VIKI = 'https://tr.wikipedia.org/api/rest_v1/page/summary/';
  var TDK_SAYFA = 'https://sozluk.gov.tr/?ara=';

  /* Ünsüz yumuşamasının tersi: sözlükte sert ünsüzle duruyor. */
  var SERTLESTIR = { 'b': 'p', 'c': 'ç', 'd': 't', 'ğ': 'k' };

  var onbellek = null;

  /* ---------- önbellek ---------- */

  function onbellegiOku() {
    if (onbellek) return onbellek;
    try { onbellek = JSON.parse(localStorage.getItem(ONBELLEK_ANAHTARI) || '{}'); }
    catch (h) { onbellek = {}; }
    return onbellek;
  }

  function onbellegeYaz(anahtar, veri) {
    var o = onbellegiOku();
    o[anahtar] = veri;
    var anahtarlar = Object.keys(o);
    /* Sınırı aşınca en eskiler atılır; sözlük önbelleği kitaplığı şişirmesin. */
    if (anahtarlar.length > ONBELLEK_SINIRI) {
      anahtarlar
        .sort(function (a, b) { return (o[a].zaman || 0) - (o[b].zaman || 0); })
        .slice(0, anahtarlar.length - ONBELLEK_SINIRI)
        .forEach(function (a) { delete o[a]; });
    }
    try { localStorage.setItem(ONBELLEK_ANAHTARI, JSON.stringify(o)); } catch (h) {}
  }

  /* ---------- kök adayları ---------- */

  function sadelestir(kelime) {
    return String(kelime || '')
      .toLocaleLowerCase('tr-TR')
      .replace(/[^a-zçğıöşü\u00e2\u00fb\u00ee]/g, '')   /* â û î de kalsın */
      .trim();
  }

  /**
   * Kelimeden aday kökler üretir; uzundan kısaya sıralı.
   * @returns {string[]}
   */
  function adaylar(kelime) {
    var k = sadelestir(kelime);
    var liste = [];
    function ekle(s) { if (s.length >= 2 && liste.indexOf(s) < 0) liste.push(s); }

    var enAz = Math.max(2, k.length - 7);        /* en fazla 7 harflik ek düşürülür */
    for (var n = k.length; n >= enAz; n--) {
      var p = k.slice(0, n);
      ekle(p);
      var son = p.charAt(p.length - 1);
      if (SERTLESTIR[son]) ekle(p.slice(0, -1) + SERTLESTIR[son]);
      if (p.length > 2 && son === p.charAt(p.length - 2)) ekle(p.slice(0, -1));
    }
    return liste;
  }

  /** Fiil kökleri sözlükte mastar hâlinde: gör → görmek, koş → koşmak. */
  function mastarlar(kok) {
    var unluler = kok.replace(/[^aeıioöuü\u00e2\u00ee\u00fb]/g, '');
    var son = unluler.charAt(unluler.length - 1) || 'a';
    var kalin = 'aıou\u00e2\u00fb'.indexOf(son) >= 0;      /* ünlü uyumu */
    return kalin ? [kok + 'mak', kok + 'mek'] : [kok + 'mek', kok + 'mak'];
  }

  /* ---------- ağ ---------- */

  function getir(adres) {
    var kesici = new AbortController();
    var saat = setTimeout(function () { kesici.abort(); }, ZAMAN_ASIMI);
    return fetch(adres, { signal: kesici.signal, cache: 'no-store' })
      .then(function (y) { clearTimeout(saat); return y; },
            function (h) { clearTimeout(saat); throw h; });
  }

  function tdkAra(kelime) {
    return getir(TDK + encodeURIComponent(kelime)).then(function (y) {
      if (!y.ok) return null;
      return y.json().then(function (v) {
        return (Array.isArray(v) && v[0] && v[0].anlamlarListe) ? v[0] : null;
      }, function () { return null; });
    });
  }

  function tdkBicimle(kayit, aranan, kelime) {
    var anlamlar = (kayit.anlamlarListe || []).map(function (a) {
      var ornek = (a.orneklerListe || [])[0];
      return {
        anlam: a.anlam,
        ozellikler: (a.ozelliklerListe || []).map(function (o) { return o.tam_adi; }),
        ornek: ornek ? ornek.ornek : null,
        yazar: ornek && ornek.yazar && ornek.yazar[0] ? ornek.yazar[0].tam_adi : null
      };
    });
    return {
      kelime: kelime,
      kok: kayit.madde || aranan,
      kaynak: 'TDK Güncel Türkçe Sözlük',
      adres: TDK_SAYFA + encodeURIComponent(kayit.madde || aranan),
      koken: kayit.lisan || null,
      birlesikler: kayit.birlesikler || null,
      anlamlar: anlamlar,
      zaman: Date.now()
    };
  }

  function vikiAra(kelime) {
    var buyuk = kelime.charAt(0).toLocaleUpperCase('tr-TR') + kelime.slice(1);
    return getir(VIKI + encodeURIComponent(buyuk)).then(function (y) {
      if (!y.ok) return null;
      return y.json().then(function (v) {
        if (!v || !v.extract || v.type === 'disambiguation') return null;
        return {
          kelime: kelime,
          kok: v.title,
          kaynak: 'Vikipedi',
          adres: (v.content_urls && v.content_urls.desktop && v.content_urls.desktop.page) || null,
          koken: null,
          birlesikler: null,
          anlamlar: [{ anlam: kisalt(v.extract), ozellikler: [], ornek: null, yazar: null }],
          zaman: Date.now()
        };
      }, function () { return null; });
    });
  }

  /** Vikipedi özeti uzun olabiliyor; ilk iki cümlede kesiyoruz. */
  function kisalt(metin) {
    var t = String(metin || '').trim();
    /* Geriye bakış (lookbehind) kullanılmıyor: bazı tarayıcılarda desteklenmiyor
       ve tek bir sözdizim hatası bütün dosyayı düşürür. */
    var nokta = 0, bulunan = 0, i;
    for (i = 0; i < t.length && bulunan < 2; i++) {
      if ('.!?'.indexOf(t.charAt(i)) >= 0 && (i + 1 >= t.length || /\s/.test(t.charAt(i + 1)))) {
        bulunan++;
        nokta = i + 1;
      }
    }
    var kisa = (nokta ? t.slice(0, nokta) : t).trim();
    return kisa.length > 320 ? kisa.slice(0, 317).trimEnd() + '…' : kisa;
  }

  /* ---------- arama akışı ---------- */

  /**
   * Kelimeyi arar. Önce önbellek, sonra TDK (kök adaylarıyla), sonra Vikipedi.
   * @param {string} kelime
   * @returns {Promise<Object>} sonuç; bulunamazsa {bulunamadi:true}
   */
  function ara(kelime) {
    var temiz = sadelestir(kelime);
    if (temiz.length < 2) {
      return Promise.reject(yeniHata('kisa', 'Önce bir kelime seç.'));
    }

    var o = onbellegiOku();
    if (o[temiz]) return Promise.resolve(o[temiz]);

    if (navigator.onLine === false) {
      return Promise.reject(yeniHata('cevrimdisi',
        'Kelime anlamı için internet gerekiyor. Bağlandığında yeniden dene.'));
    }

    var kokler = adaylar(temiz);

    return sirayla(kokler, function (k) {
      return tdkAra(k).then(function (kayit) {
        return kayit ? tdkBicimle(kayit, k, temiz) : null;
      });
    }).then(function (sonuc) {
      if (sonuc) return sonuc;
      /* İsim olarak bulunamadıysa fiil olabilir: kök + mastar eki.
         Fiil kökü kısadır ("gör", "anlat"), bu yüzden adayların TAMAMI
         denenir — ilk beşiyle sınırlamak "gördüğü" gibi uzun çekimlerde
         kökü listenin dışında bırakıyordu. Ünlü uyumu güvenilir olduğu
         için önce yalnız uyumlu mastar sorulur; istek sayısı böylece
         aday sayısı kadar kalır. */
      var fiiller = kokler.map(function (k) { return mastarlar(k)[0]; });
      return sirayla(fiiller, function (m) {
        return tdkAra(m).then(function (kayit) {
          return kayit ? tdkBicimle(kayit, m, temiz) : null;
        });
      });
    }).then(function (sonuc) {
      if (sonuc) return sonuc;
      return vikiAra(temiz);
    }).then(function (sonuc) {
      if (!sonuc) {
        return {
          kelime: temiz, bulunamadi: true,
          adres: TDK_SAYFA + encodeURIComponent(temiz),
          zaman: Date.now()
        };
      }
      onbellegeYaz(temiz, sonuc);
      return sonuc;
    }).catch(function (h) {
      if (h && h.kod) throw h;
      throw yeniHata('agkapali',
        'Sözlüğe ulaşılamadı. İnternet bağlantını denetleyip yeniden dene.');
    });
  }

  /** Adayları sırayla dener, ilk sonuçta durur (gereksiz istek atmasın). */
  function sirayla(liste, isf) {
    var i = 0;
    function adim() {
      if (i >= liste.length) return Promise.resolve(null);
      return isf(liste[i++]).then(function (sonuc) {
        return sonuc || adim();
      }, function () { return adim(); });
    }
    return adim();
  }

  function yeniHata(kod, mesaj) {
    var h = new Error(mesaj);
    h.kod = kod;
    return h;
  }

  /* ---------- pencere ---------- */

  /** Kelimeyi arar ve sonucu bir kip penceresinde gösterir. */
  function goster(kelime) {
    var govde = el('div');
    var bekle = el('div', { sinif: 'sozluk__bekle', metin: '"' + kelime + '" aranıyor…' });
    govde.appendChild(bekle);

    KT.kipAc({
      ustlik: 'Öğren',
      baslik: kelime,
      dar: true,
      govde: govde
    });

    return ara(kelime).then(function (s) {
      bekle.remove();
      govde.appendChild(s.bulunamadi ? bulunamadiKutusu(s) : sonucKutusu(s));
    }).catch(function (h) {
      bekle.remove();
      govde.appendChild(el('div', { sinif: 'hesap-uyari' },
        el('span', { metin: h.message || 'Kelime aranamadı.' })
      ));
    });
  }

  function sonucKutusu(s) {
    var kok = el('div');

    if (s.kok && sadelestir(s.kok) !== s.kelime) {
      kok.appendChild(el('div', { sinif: 'sozluk__kok' },
        'sözlükteki karşılığı: ', el('em', { metin: s.kok })
      ));
    }

    s.anlamlar.forEach(function (a, i) {
      var yazi = el('div');
      a.ozellikler.forEach(function (o) {
        yazi.appendChild(el('span', { sinif: 'sozluk__ozellik', metin: o }));
      });
      yazi.appendChild(document.createTextNode(a.anlam));

      if (a.ornek) {
        var ornek = el('div', { sinif: 'sozluk__ornek', metin: '“' + a.ornek + '”' });
        if (a.yazar) ornek.appendChild(el('span', { metin: '— ' + a.yazar }));
        yazi.appendChild(ornek);
      }
      kok.appendChild(el('div', { sinif: 'sozluk__anlam' },
        el('span', { sinif: 'sozluk__no', metin: String(i + 1) }),
        yazi
      ));
    });

    if (s.koken) {
      kok.appendChild(el('div', { sinif: 'sozluk__ek' },
        el('b', { metin: 'Kökeni: ' }), s.koken
      ));
    }
    if (s.birlesikler) {
      kok.appendChild(el('div', { sinif: 'sozluk__ek' },
        el('b', { metin: 'Birleşik kullanımlar: ' }), KT.kisalt(s.birlesikler, 220)
      ));
    }

    var kaynak = el('div', { sinif: 'sozluk__kaynak' },
      el('span', { metin: 'Kaynak: ' + s.kaynak })
    );
    if (s.adres) {
      kaynak.appendChild(el('a', {
        href: s.adres, target: '_blank', rel: 'noopener noreferrer',
        metin: 'Tam maddeyi aç →'
      }));
    }
    kok.appendChild(kaynak);
    return kok;
  }

  function bulunamadiKutusu(s) {
    var kok = el('div');
    kok.appendChild(el('div', { sinif: 'hesap-uyari' },
      el('span', { metin: '"' + s.kelime + '" sözlükte ve Vikipedi\'de bulunamadı. ' +
        'Özel bir ad ya da çok yeni bir sözcük olabilir.' })
    ));
    kok.appendChild(el('div', { sinif: 'sozluk__kaynak' },
      el('span', { metin: 'Elle aramak istersen:' }),
      el('a', {
        href: s.adres, target: '_blank', rel: 'noopener noreferrer',
        metin: 'TDK\u0027da ara →'
      })
    ));
    return kok;
  }

  KT.ogren = {
    ara: ara,
    goster: goster,
    adaylar: adaylar,
    onbellegiTemizle: function () {
      onbellek = {};
      try { localStorage.removeItem(ONBELLEK_ANAHTARI); } catch (h) {}
    }
  };

})(window.KT);
