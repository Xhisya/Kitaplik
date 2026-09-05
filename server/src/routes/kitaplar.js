'use strict';
/**
 * Kitap uçları. Hepsi giriş ister; sahiplik her sorguda sunucuda doğrulanır.
 *
 *   GET    /api/books                 kullanıcının kitapları
 *   GET    /api/books/:id             tek kitap künyesi
 *   GET    /api/books/:id/icerik      sayfa metinleri ve yerleşim
 *   PUT    /api/books/:id             kitabı yaz/güncelle  (gövde: {kitap, icerik})
 *   POST   /api/books                 yeni kitap (PUT ile aynı gövde)
 *   DELETE /api/books/:id             yumuşak silme
 *   GET    /api/senk/durum            silinenler + sunucu saati
 *
 * :id istemcideki (IndexedDB) kitap kimliğidir. Sunucu bunu her zaman
 * oturumun kullanıcı kimliğiyle birlikte arar; başka kullanıcının aynı
 * kimlikli kitabı görünmez.
 */
const express = require('express');
const kitaplar = require('../services/kitaplar');
const dosyalar = require('../services/dosyalar');
const paylasim = require('../services/paylasim');
const { gerekliGiris } = require('../middleware/kimlik');
const { uygulamaHatasi } = require('../middleware/hatalar');

const yonlendirici = express.Router();
yonlendirici.use(gerekliGiris);

function kimlikAl(istek) {
  const id = String(istek.params.id || '');
  if (!/^[A-Za-z0-9_.:-]{1,80}$/.test(id)) {
    throw uygulamaHatasi(400, 'gecersiz_istek', 'Kitap kimliği geçersiz');
  }
  return id;
}

yonlendirici.get('/books', async (istek, yanit, sonraki) => {
  try {
    const sonrasi = parseInt(istek.query.degisenler, 10);
    const liste = await kitaplar.listele(istek.kullanici.id, Number.isFinite(sonrasi) ? sonrasi : null);
    yanit.json({ kitaplar: liste, sunucuZamani: Date.now() });
  } catch (h) { sonraki(h); }
});

/* Dikkat: "/books/sira" mutlaka "/books/:id" ÖNCESİNDE tanımlanmalı,
   yoksa :id parametresi "sira" dizesini yutar. */
yonlendirici.put('/books/sira', async (istek, yanit, sonraki) => {
  try {
    const adet = await kitaplar.siraYaz(istek.kullanici.id, (istek.body || {}).sira);
    yanit.json({ tamam: true, guncellenen: adet });
  } catch (h) { sonraki(h); }
});

yonlendirici.get('/books/:id', async (istek, yanit, sonraki) => {
  try {
    const kitap = await kitaplar.getir(istek.kullanici.id, kimlikAl(istek));
    if (!kitap) throw uygulamaHatasi(404, 'bulunamadi', 'Kitap yok');
    yanit.json({ kitap });
  } catch (h) { sonraki(h); }
});

yonlendirici.get('/books/:id/icerik', async (istek, yanit, sonraki) => {
  try {
    const icerik = await kitaplar.icerikGetir(istek.kullanici.id, kimlikAl(istek));
    if (!icerik) throw uygulamaHatasi(404, 'bulunamadi', 'İçerik yok');
    yanit.json({ icerik });
  } catch (h) { sonraki(h); }
});

yonlendirici.get('/books/:id/dosyalar', async (istek, yanit, sonraki) => {
  try {
    yanit.json({ dosyalar: await dosyalar.kitabinDosyalari(istek.kullanici.id, kimlikAl(istek)) });
  } catch (h) { sonraki(h); }
});

async function yaz(istek, yanit, sonraki) {
  try {
    const govde = istek.body || {};
    const kitap = govde.kitap || govde;
    if (istek.params.id) kitap.id = kimlikAl(istek);
    const sonuc = await kitaplar.yaz(istek.kullanici.id, kitap, govde.icerik);
    /* Bu kitap bir ORTAK paylaşımın tarafıysa, içeriği bağlı öteki kitaba
       yansıtılır (öteki hesap sonraki çekişte indirir). Paylaşım yoksa
       sorgu boş döner, kullanıcı fark etmez. Yansıtma hatası kaydı bozmasın. */
    if (sonuc && sonuc.sunucuId && govde.icerik) {
      paylasim.ortakYansit(sonuc.sunucuId).catch(function (h) {
        console.warn('[paylasim] ortak yansıtma:', h && h.message);
      });
    }
    yanit.json({ kitap: sonuc });
  } catch (h) { sonraki(h); }
}

yonlendirici.post('/books', yaz);
yonlendirici.put('/books/:id', yaz);

yonlendirici.put('/books/:id/ilerleme', async (istek, yanit, sonraki) => {
  try {
    const kitap = await kitaplar.ilerlemeYaz(
      istek.kullanici.id, kimlikAl(istek), (istek.body || {}).okunanSayfa
    );
    if (!kitap) throw uygulamaHatasi(404, 'bulunamadi', 'Kitap yok');
    yanit.json({ kitap });
  } catch (h) { sonraki(h); }
});

yonlendirici.delete('/books/:id', async (istek, yanit, sonraki) => {
  try {
    const oldu = await kitaplar.sil(istek.kullanici.id, kimlikAl(istek));
    if (!oldu) throw uygulamaHatasi(404, 'bulunamadi', 'Kitap yok');
    yanit.json({ tamam: true });
  } catch (h) { sonraki(h); }
});

yonlendirici.get('/senk/durum', async (istek, yanit, sonraki) => {
  try {
    const sonrasi = parseInt(istek.query.sonrasi, 10);
    yanit.json({
      silinenler: await kitaplar.silinenler(istek.kullanici.id, Number.isFinite(sonrasi) ? sonrasi : null),
      sunucuZamani: Date.now()
    });
  } catch (h) { sonraki(h); }
});

module.exports = yonlendirici;
