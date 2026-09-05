'use strict';
/**
 * Kitap paylaşımı ve engelleme uçları. Hepsi giriş ister; kullanıcı kimliği
 * yalnız oturumdan gelir.
 *
 *   POST   /api/paylasim/talep         kitap gönderme talebi oluştur
 *   GET    /api/paylasim/gelen         bana gelen bekleyen talepler
 *   GET    /api/paylasim/giden         benim gönderdiğim talepler
 *   POST   /api/paylasim/:id/onayla    talebi onayla (içeriği döndürür)
 *   POST   /api/paylasim/:id/baglan    ortak kitabın yerel kimliğini bağla
 *   POST   /api/paylasim/:id/reddet    talebi reddet
 *   GET    /api/paylasim/engellenenler engellediğim kullanıcılar
 *   POST   /api/paylasim/engelle       bir kullanıcıyı engelle
 *   POST   /api/paylasim/engel-kaldir  engeli kaldır
 */
const express = require('express');
const paylasim = require('../services/paylasim');
const depo = require('../services/storage');
const { gerekliGiris } = require('../middleware/kimlik');
const { sinirla } = require('../middleware/hizSiniri');
const { uygulamaHatasi } = require('../middleware/hatalar');

const yonlendirici = express.Router();
yonlendirici.use(gerekliGiris);

/* Talep fırtınasına ve engellenen kullanıcıya karşı: dakikada en çok 20 talep. */
const talepSiniri = sinirla({ ad: 'paylasim', pencereMs: 60 * 1000, enFazla: 20 });

function talepIdAl(istek) {
  const id = String(istek.params.id || '');
  if (!/^[0-9a-fA-F-]{36}$/.test(id)) {
    throw uygulamaHatasi(400, 'gecersiz_istek', 'Talep kimliği geçersiz');
  }
  return id;
}

yonlendirici.post('/paylasim/talep', talepSiniri, async (istek, yanit, sonraki) => {
  try {
    const g = istek.body || {};
    const talep = await paylasim.talepGonder(
      istek.kullanici.id, g.hedefId, g.kitap, g.icerik, g.not, g.ortak === true
    );
    yanit.json({ talep });
  } catch (h) { sonraki(h); }
});

yonlendirici.get('/paylasim/gelen', async (istek, yanit, sonraki) => {
  try {
    const liste = await paylasim.gelenler(istek.kullanici.id);
    yanit.json({ talepler: liste, sayi: liste.length });
  } catch (h) { sonraki(h); }
});

yonlendirici.get('/paylasim/giden', async (istek, yanit, sonraki) => {
  try {
    yanit.json({ talepler: await paylasim.gidenler(istek.kullanici.id) });
  } catch (h) { sonraki(h); }
});

yonlendirici.post('/paylasim/:id/onayla', async (istek, yanit, sonraki) => {
  try {
    yanit.json({ kitap: await paylasim.onayla(istek.kullanici.id, talepIdAl(istek)) });
  } catch (h) { sonraki(h); }
});

yonlendirici.post('/paylasim/:id/baglan', async (istek, yanit, sonraki) => {
  try {
    const yerelId = String((istek.body || {}).yerelId || '');
    yanit.json(await paylasim.baglan(istek.kullanici.id, talepIdAl(istek), yerelId));
  } catch (h) { sonraki(h); }
});

yonlendirici.post('/paylasim/:id/reddet', async (istek, yanit, sonraki) => {
  try {
    yanit.json(await paylasim.reddet(istek.kullanici.id, talepIdAl(istek)));
  } catch (h) { sonraki(h); }
});

/* Onaylanan paylaşımın kitabına ait ikili dosyaların künye listesi. */
yonlendirici.get('/paylasim/:id/dosyalar', async (istek, yanit, sonraki) => {
  try {
    yanit.json({ dosyalar: await paylasim.dosyaListesi(istek.kullanici.id, talepIdAl(istek)) });
  } catch (h) { sonraki(h); }
});

/* Paylaşım kapısıyla korunan tek dosya indirme (PDF, kapak, görsel, font). */
yonlendirici.get('/paylasim/:id/dosya/:dosyaId', async (istek, yanit, sonraki) => {
  try {
    const dosyaId = String(istek.params.dosyaId || '');
    if (!/^[0-9a-fA-F-]{36}$/.test(dosyaId)) {
      throw uygulamaHatasi(400, 'gecersiz_istek', 'Dosya kimliği geçersiz');
    }
    const kunye = await paylasim.dosyaKunye(istek.kullanici.id, talepIdAl(istek), dosyaId);
    if (!kunye) throw uygulamaHatasi(404, 'bulunamadi', 'Dosya yok ya da erişimin yok');
    if (!(await depo.varMi(kunye.storage_key))) {
      throw uygulamaHatasi(404, 'bulunamadi', 'Dosya depoda bulunamadı');
    }
    yanit.setHeader('Content-Type', kunye.mime);
    yanit.setHeader('Content-Length', String(kunye.bytes));
    yanit.setHeader('Content-Disposition', 'inline; filename="' + kunye.kind + '"');
    yanit.setHeader('Cache-Control', 'private, max-age=0, no-store');
    const akis = depo.akis(kunye.storage_key);
    akis.on('error', sonraki);
    akis.pipe(yanit);
  } catch (h) { sonraki(h); }
});

yonlendirici.get('/paylasim/engellenenler', async (istek, yanit, sonraki) => {
  try {
    yanit.json({ engellenenler: await paylasim.engellenenler(istek.kullanici.id) });
  } catch (h) { sonraki(h); }
});

yonlendirici.post('/paylasim/engelle', talepSiniri, async (istek, yanit, sonraki) => {
  try {
    yanit.json(await paylasim.engelle(istek.kullanici.id, (istek.body || {}).hedefId));
  } catch (h) { sonraki(h); }
});

yonlendirici.post('/paylasim/engel-kaldir', async (istek, yanit, sonraki) => {
  try {
    yanit.json(await paylasim.engelKaldir(istek.kullanici.id, (istek.body || {}).hedefId));
  } catch (h) { sonraki(h); }
});

module.exports = yonlendirici;
