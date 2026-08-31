'use strict';
/**
 * Kitap künyesi arama servisi.
 *
 * Neden sunucuda?
 *   * Google Books'un anonim kotası paylaşımlıdır ve pratikte tükenmiş
 *     durumda; gerçek kullanım için API anahtarı gerekiyor. Anahtar
 *     .env'de durur ve TARAYICIYA HİÇ İNMEZ.
 *   * Sonuçlar veritabanında önbelleklenir; aynı kitap tekrar yüklendiğinde
 *     dış servislere yeniden istek atılmaz.
 *
 * Anahtar tanımlı değilse Google Books adımı sessizce atlanır; Open Library
 * anahtarsız çalıştığı için arama yine sonuç verebilir. Tarayıcı da Open
 * Library'yi doğrudan çağırabildiği için sunucu kapalıyken özellik yine
 * çalışır — bu uç yalnız aramayı zenginleştirir.
 */
const crypto = require('crypto');
const { sorgu } = require('../db/pool');
const config = require('../config');

const ONBELLEK_GUN = 30;
const ZAMAN_ASIMI = 8000;

/* ---------- dış servisler ---------- */

async function dısGetir(adres) {
  const yanit = await fetch(adres, { signal: AbortSignal.timeout(ZAMAN_ASIMI) });
  if (!yanit.ok) throw new Error('HTTP ' + yanit.status);
  return yanit.json();
}

function isbnSadelestir(ham) {
  return String(ham || '').replace(/[^0-9Xx]/g, '').toUpperCase();
}

function yilCikar(s) {
  const e = /\b(1[4-9]\d{2}|20\d{2})\b/.exec(String(s || ''));
  return e ? Number(e[1]) : null;
}

/** Google Books — anahtar varsa. */
async function googleBooks({ isbn, ad, yazar, yayinevi }) {
  if (!config.kunye.googleAnahtar) return [];

  const parcalar = [];
  if (isbn) parcalar.push('isbn:' + isbn);
  else {
    if (ad) parcalar.push('intitle:' + JSON.stringify(ad));
    if (yazar) parcalar.push('inauthor:' + JSON.stringify(yazar));
    if (yayinevi) parcalar.push('inpublisher:' + JSON.stringify(yayinevi));
  }
  if (!parcalar.length) return [];

  const adres = 'https://www.googleapis.com/books/v1/volumes?maxResults=5&q=' +
    encodeURIComponent(parcalar.join(' ')) +
    '&key=' + encodeURIComponent(config.kunye.googleAnahtar);

  const veri = await dısGetir(adres);
  return (veri.items || []).map((o) => {
    const b = o.volumeInfo || {};
    const kimlikler = (b.industryIdentifiers || []).map((k) => isbnSadelestir(k.identifier));
    const resimler = b.imageLinks || {};
    return {
      kaynak: 'googlebooks',
      ad: b.title || '',
      altAd: b.subtitle || '',
      yazarlar: b.authors || [],
      yayinevleri: b.publisher ? [b.publisher] : [],
      yil: yilCikar(b.publishedDate),
      isbnler: kimlikler,
      sayfaSayisi: b.pageCount || null,
      /* Google kapak adresleri http gelebiliyor; https'e çekiyoruz ki
         sayfa karışık içerik uyarısı vermesin. */
      onKapak: (resimler.extraLarge || resimler.large || resimler.medium || resimler.thumbnail || '')
        .replace(/^http:/, 'https:') || null,
      arkaKapak: null,        /* Google Books arka kapak sunmuyor */
      olcu: b.dimensions || null,
      adres: b.infoLink || null
    };
  });
}

/** Open Library — anahtarsız. */
async function openLibrary({ isbn, ad, yazar }) {
  if (isbn) {
    const veri = await dısGetir(
      'https://openlibrary.org/api/books?bibkeys=ISBN:' + encodeURIComponent(isbn) +
      '&format=json&jscmd=data'
    );
    const k = veri['ISBN:' + isbn];
    if (!k) return [];
    return [{
      kaynak: 'openlibrary',
      ad: k.title || '',
      yazarlar: (k.authors || []).map((a) => a.name),
      yayinevleri: (k.publishers || []).map((p) => p.name || p),
      yil: yilCikar(k.publish_date),
      isbnler: [isbnSadelestir(isbn)],
      sayfaSayisi: k.number_of_pages || null,
      onKapak: (k.cover && (k.cover.large || k.cover.medium)) || null,
      arkaKapak: null,
      olcu: null,
      adres: k.url || null
    }];
  }

  const q = [ad, yazar].filter(Boolean).join(' ').trim();
  if (!q) return [];
  const veri = await dısGetir(
    'https://openlibrary.org/search.json?limit=5&q=' + encodeURIComponent(q) +
    '&fields=title,author_name,first_publish_year,publisher,isbn,cover_i,number_of_pages_median'
  );
  return (veri.docs || []).map((d) => ({
    kaynak: 'openlibrary',
    ad: d.title || '',
    yazarlar: d.author_name || [],
    yayinevleri: d.publisher || [],
    yil: d.first_publish_year || null,
    isbnler: (d.isbn || []).slice(0, 12).map(isbnSadelestir),
    sayfaSayisi: d.number_of_pages_median || null,
    onKapak: d.cover_i ? 'https://covers.openlibrary.org/b/id/' + d.cover_i + '-L.jpg' : null,
    arkaKapak: null,
    olcu: null,
    adres: null
  }));
}

/* ---------- önbellek ---------- */

function anahtarUret(istek) {
  const ham = JSON.stringify({
    isbn: istek.isbn || '', ad: (istek.ad || '').toLowerCase(),
    yazar: (istek.yazar || '').toLowerCase(), yil: istek.yil || ''
  });
  return crypto.createHash('sha256').update(ham).digest('hex');
}

async function onbellektenAl(anahtar) {
  const { rows } = await sorgu(
    `SELECT adaylar FROM book_metadata_cache
      WHERE cache_key = $1 AND fetched_at > now() - ($2 || ' days')::interval`,
    [anahtar, String(ONBELLEK_GUN)]
  );
  return rows[0] ? rows[0].adaylar : null;
}

async function onbellegeYaz(anahtar, istek, adaylar) {
  await sorgu(
    `INSERT INTO book_metadata_cache (cache_key, sorgu, adaylar, fetched_at)
     VALUES ($1, $2, $3, now())
     ON CONFLICT (cache_key) DO UPDATE
       SET adaylar = EXCLUDED.adaylar, fetched_at = now()`,
    [anahtar, JSON.stringify(istek), JSON.stringify(adaylar)]
  );
}

/**
 * Baskı adaylarını toplar. Eşleştirme ve güven kararı istemcide
 * (js/kunye.js) verilir; burada yalnız aday listesi üretilir.
 */
async function ara(istek) {
  const anahtar = anahtarUret(istek);

  try {
    const onbellek = await onbellektenAl(anahtar);
    if (onbellek) return { adaylar: onbellek, onbellekten: true };
  } catch (h) {
    console.warn('[künye] önbellek okunamadı:', h.message);
  }

  const kumeler = await Promise.all([
    googleBooks(istek).catch((h) => { console.warn('[künye] Google Books:', h.message); return []; }),
    openLibrary(istek).catch((h) => { console.warn('[künye] Open Library:', h.message); return []; })
  ]);
  const adaylar = [].concat(kumeler[0], kumeler[1]).filter(Boolean).slice(0, 12);

  try {
    await onbellegeYaz(anahtar, istek, adaylar);
  } catch (h) {
    console.warn('[künye] önbelleğe yazılamadı:', h.message);
  }
  return { adaylar, onbellekten: false };
}

module.exports = { ara, googleBooks, openLibrary };
