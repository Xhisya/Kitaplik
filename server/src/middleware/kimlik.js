'use strict';
/**
 * Oturum çözme ve yetki denetimi.
 *
 *  oturumCoz  → çerezdeki jetonu çözer, varsa istek.kullanici doldurur
 *  gerekliGiris → giriş yoksa 401 (istemci bunu görünce oturumu kapatır)
 *
 * Kitap/dosya sahipliği ASLA istemciden gelen kullanıcı kimliğine göre
 * belirlenmez; her sorgu istek.kullanici.id ile kısıtlanır.
 */
const oturum = require('../auth/session');
const config = require('../config');
const { uygulamaHatasi } = require('./hatalar');

async function oturumCoz(istek, yanit, sonraki) {
  try {
    const jeton = istek.cookies ? istek.cookies[config.oturum.cerezAdi] : null;
    const o = jeton ? await oturum.coz(jeton) : null;
    if (o) {
      istek.kullanici = o.kullanici;
      istek.oturum = { id: o.oturumId, csrf: o.csrf };
    }
    sonraki();
  } catch (h) {
    sonraki(h);
  }
}

function gerekliGiris(istek, yanit, sonraki) {
  if (!istek.kullanici) {
    return sonraki(uygulamaHatasi(401, 'yetkisiz', 'Giriş gerekli'));
  }
  sonraki();
}

module.exports = { oturumCoz, gerekliGiris };
