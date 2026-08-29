/* ============================================================
   Kitaplık · sayfaya konan görsellerin ortak katmanı
   Hem yazma hem okuma ekranı bu katmanı kullanır; yerleşim
   sayfa yüzdesiyle tutulduğu için her ölçekte aynı yere düşer.

   Yerleşim kaydı: { id, x, y, en, opaklik, eskiz, onde }
     x, y : sol üst köşe, sayfa genişliğinin/yüksekliğinin yüzdesi
     en   : sayfa genişliğinin yüzdesi (boy orandan gelir)
   ============================================================ */
window.KT = window.KT || {};

(function (KT) {
  'use strict';

  var el = KT.el;
  var onbellek = {};      /* kitapId -> { gorselId: {ham, eskiz} } */

  /** Kitabın bütün görsellerini adreslere çevirip önbelleğe alır. */
  function yukle(kitapId) {
    if (onbellek[kitapId]) return Promise.resolve(onbellek[kitapId]);
    return KT.depo.kitapGorselleri(kitapId).then(function (liste) {
      var harita = {};
      liste.forEach(function (g) {
        harita[g.id] = {
          ham: g.ham ? URL.createObjectURL(g.ham) : null,
          eskiz: g.eskiz ? URL.createObjectURL(g.eskiz) : null,
          oran: g.oran || 1
        };
      });
      onbellek[kitapId] = harita;
      return harita;
    });
  }

  function birak(kitapId) {
    var harita = onbellek[kitapId];
    if (!harita) return;
    Object.keys(harita).forEach(function (id) {
      ['ham', 'eskiz'].forEach(function (a) {
        if (harita[id][a]) { try { URL.revokeObjectURL(harita[id][a]); } catch (h) {} }
      });
    });
    delete onbellek[kitapId];
  }

  /** Önbelleği tek bir görsel için tazeler (eskiz açılıp kapandığında). */
  function tazele(kitapId, kayit) {
    var harita = onbellek[kitapId];
    if (!harita) return;
    var eski = harita[kayit.id];
    if (eski) {
      ['ham', 'eskiz'].forEach(function (a) {
        if (eski[a]) { try { URL.revokeObjectURL(eski[a]); } catch (h) {} }
      });
    }
    harita[kayit.id] = {
      ham: kayit.ham ? URL.createObjectURL(kayit.ham) : null,
      eskiz: kayit.eskiz ? URL.createObjectURL(kayit.eskiz) : null,
      oran: kayit.oran || 1
    };
  }

  function adres(harita, yerlesim) {
    var g = harita && harita[yerlesim.id];
    if (!g) return null;
    return (yerlesim.eskiz && g.eskiz) ? g.eskiz : g.ham;
  }

  /**
   * Görsel katmanını kurar.
   * @param {Array} liste yerleşim kayıtları
   * @param {Object} harita yukle() çıktısı
   * @param {boolean} duzenlenebilir yazma ekranında true
   */
  function katman(liste, harita, duzenlenebilir) {
    var kok = el('div', { sinif: 'sayfa__gorseller' + (duzenlenebilir ? ' duzenlenir' : '') });
    (liste || []).forEach(function (y) {
      var url = adres(harita, y);
      if (!url) return;
      var kutu = el('div', {
        sinif: 'kgorsel' + (y.onde ? ' kgorsel--onde' : ''),
        'data-id': y.id,
        stil: 'left:' + y.x + '%;top:' + y.y + '%;width:' + y.en + '%;opacity:' + (y.opaklik === undefined ? 1 : y.opaklik)
      });
      kutu.appendChild(el('img', { src: url, alt: '', draggable: 'false' }));
      if (duzenlenebilir) {
        kutu.appendChild(el('span', { sinif: 'kgorsel__tut', 'aria-hidden': 'true' }));
      }
      kok.appendChild(kutu);
    });
    return kok;
  }

  KT.sayfaGorsel = {
    yukle: yukle,
    birak: birak,
    tazele: tazele,
    katman: katman,
    adres: adres,
    onbellek: function (kitapId) { return onbellek[kitapId] || null; }
  };

})(window.KT);
