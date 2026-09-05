'use strict';
/**
 * Kitap işlemleri.
 *
 * KURAL: Hiçbir sorgu, sahibi istemciden gelen bir kimliğe göre seçmez.
 * Her sorguda "user_id = $1" koşulu vardır ve bu değer yalnız oturumdan
 * (istek.kullanici.id) gelir. Böylece IDOR (başkasının kitabını kimliğini
 * tahmin ederek okuma) mümkün olmaz: başkasının kitap kimliğiyle istek
 * atılsa bile WHERE koşulu satırı bulamaz ve 404 döner.
 */
const { sorgu, islem } = require('../db/pool');
const { uygulamaHatasi } = require('../middleware/hatalar');

/* ---------- doğrulama ---------- */

const TURLER = new Set(['pdf', 'yazma']);
const ICERIKLER = new Set(['metin', 'gorsel']);

function metin(deger, enFazla, varsayilan = '') {
  if (deger === undefined || deger === null) return varsayilan;
  return String(deger).slice(0, enFazla);
}

function tamsayi(deger, en, enFazla, varsayilan) {
  const s = parseInt(deger, 10);
  if (!Number.isFinite(s)) return varsayilan;
  return Math.min(enFazla, Math.max(en, s));
}

/* Renk ve kapak tipi doğrudan CSS'e giden değerler; yalnız tanıdığımız
   biçimler kabul edilir (istemciden gelen keyfi dize saklanmaz). */
const HEX = /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/;
const KAPAK_TIPLERI = new Set(['ilk', 'resim', 'tipo']);   /* ekle.js'teki değerler */

function renkSuz(deger) {
  const s = typeof deger === 'string' ? deger.trim() : '';
  return HEX.test(s) ? s : null;
}

/* Kapak adresleri istemciden geliyor ve tarayıcıda <img src> olarak
   kullanılıyor; yalnız https adresleri kabul edilir (javascript:, data:
   ya da karışık içerik girmesin). */
function httpsAdres(deger) {
  const s = typeof deger === 'string' ? deger.trim() : '';
  if (!s || s.length > 600) return null;
  try {
    const u = new URL(s);
    return u.protocol === 'https:' ? u.href : null;
  } catch (h) {
    return null;
  }
}

/* Estetik ölçü çarpanı; sınırlar kitap3d.js'tekiyle aynı. */
function olcek(deger, enAz, enCok) {
  const s = Number(deger);
  if (!isFinite(s) || s <= 0) return null;
  return Math.min(enCok, Math.max(enAz, s));
}

/** İstemciden gelen kitap gövdesini süzer; tanınmayan alanlar atılır. */
function govdeyiSuz(g) {
  if (!g || typeof g !== 'object') throw uygulamaHatasi(400, 'gecersiz_istek', 'Kitap verisi yok');
  const istemciId = metin(g.id || g.istemciId, 80, '');
  if (!/^[A-Za-z0-9_.:-]{1,80}$/.test(istemciId)) {
    throw uygulamaHatasi(400, 'gecersiz_istek', 'Kitap kimliği geçersiz');
  }
  return {
    istemciId,
    ad: metin(g.ad, 300, 'Adsız'),
    yazar: metin(g.yazar, 200, ''),
    tur: TURLER.has(g.tur) ? g.tur : 'yazma',
    icerik: ICERIKLER.has(g.icerik) ? g.icerik : 'metin',
    sayfaSayisi: tamsayi(g.sayfaSayisi, 1, 20000, 1),
    oran: Number.isFinite(+g.oran) ? Math.min(3, Math.max(0.2, +g.oran)) : 0.707,
    yogunluk: tamsayi(g.yogunluk, 0, 1000000, 0),
    harf: tamsayi(g.harf, 0, 100000000, 0),
    renk: renkSuz(g.renk),
    kapakTipi: KAPAK_TIPLERI.has(g.kapakTipi) ? g.kapakTipi : null,
    okunanSayfa: tamsayi(g.okunanSayfa, 1, 20000, 1),
    isbn: metin(g.isbn, 20, null),
    yayinevi: metin(g.yayinevi, 200, null),
    yayinYili: Number.isFinite(parseInt(g.yayinYili, 10)) ? tamsayi(g.yayinYili, 1400, 2200, 0) : null,
    baskiNotu: metin(g.baskiNotu, 60, null),
    ciltNotu: metin(g.ciltNotu, 60, null),
    onKapakUrl: httpsAdres(g.onKapakUrl),
    arkaKapakUrl: httpsAdres(g.arkaKapakUrl),
    sirtUrl: httpsAdres(g.sirtUrl),
    baskiKaynak: ['googlebooks', 'openlibrary'].includes(g.baskiKaynak) ? g.baskiKaynak : null,
    baskiSkor: Number.isFinite(parseInt(g.baskiSkor, 10)) ? tamsayi(g.baskiSkor, 0, 100, 0) : null,
    kalinlikCarpani: olcek(g.kalinlikCarpani, 0.4, 2),
    boyCarpani: olcek(g.boyCarpani, 0.75, 1.3),
    sira: Number.isFinite(parseInt(g.sira, 10)) ? tamsayi(g.sira, 0, 100000, 0) : null,
    guncelleme: Number.isFinite(+g.guncelleme) ? +g.guncelleme : Date.now()
  };
}

/* ---------- okuma ---------- */

async function listele(kullaniciId, degisenlerSonrasi) {
  const kosul = degisenlerSonrasi ? 'AND updated_at > to_timestamp($2 / 1000.0)' : '';
  const degerler = degisenlerSonrasi ? [kullaniciId, degisenlerSonrasi] : [kullaniciId];
  const { rows } = await sorgu(
    `SELECT * FROM books
      WHERE user_id = $1 AND deleted_at IS NULL ${kosul}
      ORDER BY updated_at DESC`,
    degerler
  );
  return rows.map(bicimle);
}

/** İstemci kimliğiyle tek kitap. Sahiplik her zaman oturumdan gelir. */
async function getir(kullaniciId, istemciId) {
  const { rows } = await sorgu(
    'SELECT * FROM books WHERE user_id = $1 AND client_id = $2 AND deleted_at IS NULL',
    [kullaniciId, istemciId]
  );
  return rows[0] ? bicimle(rows[0]) : null;
}

/** Kitabın veritabanı (uuid) kimliğini verir; yoksa null. */
async function idBul(kullaniciId, istemciId) {
  const { rows } = await sorgu(
    'SELECT id FROM books WHERE user_id = $1 AND client_id = $2',
    [kullaniciId, istemciId]
  );
  return rows[0] ? rows[0].id : null;
}

async function icerikGetir(kullaniciId, istemciId) {
  const { rows } = await sorgu(
    `SELECT c.pages, c.formats, c.colors, c.images, c.stickers, c.boxes
       FROM book_contents c
       JOIN books b ON b.id = c.book_id
      WHERE b.user_id = $1 AND b.client_id = $2 AND b.deleted_at IS NULL`,
    [kullaniciId, istemciId]
  );
  if (!rows[0]) return null;
  return {
    sayfalar: rows[0].pages || [],
    bicimler: rows[0].formats || [],
    renkler: rows[0].colors || [],
    gorseller: rows[0].images || [],
    stickerlar: rows[0].stickers || [],
    kutular: rows[0].boxes || []
  };
}

/* ---------- yazma ---------- */

/**
 * Kitabı ekler ya da günceller (upsert). İçerik verildiyse aynı işlemde yazılır.
 * revision her yazmada artar; ileride çakışma çözümü bunun üzerine kurulacak.
 */
async function yaz(kullaniciId, govde, icerik) {
  const k = govdeyiSuz(govde);

  return islem(async (istemci) => {
    const { rows } = await istemci.query(
      `INSERT INTO books
         (user_id, client_id, title, author, kind, content_kind, page_count,
          ratio, density, letters, color, cover_kind, read_page, sort_index,
          isbn, publisher, published_year, edition_note, volume_note,
          front_cover_url, back_cover_url, spine_url, edition_source, edition_score,
          thickness_scale, height_scale)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,
               $15,$16,$17,$18,$19,$20,$21,$22,$23,$24,$25,$26)
       ON CONFLICT (user_id, client_id) DO UPDATE SET
          title = EXCLUDED.title,
          author = EXCLUDED.author,
          kind = EXCLUDED.kind,
          content_kind = EXCLUDED.content_kind,
          page_count = EXCLUDED.page_count,
          ratio = EXCLUDED.ratio,
          density = EXCLUDED.density,
          letters = EXCLUDED.letters,
          color = EXCLUDED.color,
          cover_kind = EXCLUDED.cover_kind,
          read_page = EXCLUDED.read_page,
          /* Sıra yalnız istemci gerçekten bir değer yolladıysa değişsin;
             başka cihazın dizilişi boş alanla ezilmesin. */
          sort_index = COALESCE(EXCLUDED.sort_index, books.sort_index),
          isbn = COALESCE(EXCLUDED.isbn, books.isbn),
          publisher = COALESCE(EXCLUDED.publisher, books.publisher),
          published_year = COALESCE(EXCLUDED.published_year, books.published_year),
          edition_note = COALESCE(EXCLUDED.edition_note, books.edition_note),
          volume_note = COALESCE(EXCLUDED.volume_note, books.volume_note),
          front_cover_url = COALESCE(EXCLUDED.front_cover_url, books.front_cover_url),
          back_cover_url = COALESCE(EXCLUDED.back_cover_url, books.back_cover_url),
          spine_url = COALESCE(EXCLUDED.spine_url, books.spine_url),
          edition_source = COALESCE(EXCLUDED.edition_source, books.edition_source),
          edition_score = COALESCE(EXCLUDED.edition_score, books.edition_score),
          thickness_scale = COALESCE(EXCLUDED.thickness_scale, books.thickness_scale),
          height_scale = COALESCE(EXCLUDED.height_scale, books.height_scale),
          revision = books.revision + 1,
          deleted_at = NULL
       RETURNING *`,
      [
        kullaniciId, k.istemciId, k.ad, k.yazar, k.tur, k.icerik, k.sayfaSayisi,
        k.oran, k.yogunluk, k.harf, k.renk, k.kapakTipi, k.okunanSayfa, k.sira,
        k.isbn, k.yayinevi, k.yayinYili, k.baskiNotu, k.ciltNotu,
        k.onKapakUrl, k.arkaKapakUrl, k.sirtUrl, k.baskiKaynak, k.baskiSkor,
        k.kalinlikCarpani, k.boyCarpani
      ]
    );
    const kitap = rows[0];

    if (icerik && typeof icerik === 'object') {
      await istemci.query(
        `INSERT INTO book_contents (book_id, pages, formats, colors, images, stickers, boxes, updated_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7, now())
         ON CONFLICT (book_id) DO UPDATE SET
            pages = EXCLUDED.pages, formats = EXCLUDED.formats,
            colors = EXCLUDED.colors, images = EXCLUDED.images,
            stickers = EXCLUDED.stickers, boxes = EXCLUDED.boxes,
            updated_at = now()`,
        [
          kitap.id,
          JSON.stringify(dizi(icerik.sayfalar)),
          JSON.stringify(dizi(icerik.bicimler)),
          JSON.stringify(dizi(icerik.renkler)),
          JSON.stringify(dizi(icerik.gorseller)),
          JSON.stringify(dizi(icerik.stickerlar)),
          JSON.stringify(dizi(icerik.kutular))
        ]
      );
    }
    return bicimle(kitap);
  });
}

/**
 * Elle sıralamayı toplu yazar. Tek istekte gelir; kitap içeriğine ve
 * dosyalarına dokunmaz. Sahiplik yine oturumdan: başka kullanıcının
 * kitabının sırası değişmez, satır bulunamaz ve sessizce atlanır.
 */
async function siraYaz(kullaniciId, ciftler) {
  if (!Array.isArray(ciftler) || !ciftler.length) return 0;
  if (ciftler.length > 2000) {
    throw uygulamaHatasi(400, 'gecersiz_istek', 'Tek seferde en çok 2000 kitap sıralanabilir');
  }

  const temiz = [];
  for (const c of ciftler) {
    const id = metin(c && c.id, 80, '');
    if (!/^[A-Za-z0-9_.:-]{1,80}$/.test(id)) continue;
    temiz.push({ id, sira: tamsayi(c.sira, 0, 100000, 0) });
  }
  if (!temiz.length) return 0;

  return islem(async (istemci) => {
    let sayac = 0;
    for (const c of temiz) {
      const { rowCount } = await istemci.query(
        `UPDATE books SET sort_index = $3
          WHERE user_id = $1 AND client_id = $2 AND deleted_at IS NULL`,
        [kullaniciId, c.id, c.sira]
      );
      sayac += rowCount;
    }
    return sayac;
  });
}

/** Yalnız okunan sayfa gibi küçük alanları günceller (tam yazmaya gerek yok). */
async function ilerlemeYaz(kullaniciId, istemciId, okunanSayfa) {
  const { rows } = await sorgu(
    `UPDATE books SET read_page = $3, revision = revision + 1
      WHERE user_id = $1 AND client_id = $2 AND deleted_at IS NULL
    RETURNING *`,
    [kullaniciId, istemciId, tamsayi(okunanSayfa, 1, 20000, 1)]
  );
  return rows[0] ? bicimle(rows[0]) : null;
}

/**
 * Kitabı siler. Yumuşak silme: satır kalır, deleted_at dolar. Böylece başka
 * cihaz senkronda silmeyi öğrenip yerelden de düşürür; kazara silmede geri
 * alma da mümkün olur.
 */
async function sil(kullaniciId, istemciId) {
  const { rows } = await sorgu(
    `UPDATE books SET deleted_at = now(), revision = revision + 1
      WHERE user_id = $1 AND client_id = $2 AND deleted_at IS NULL
    RETURNING id`,
    [kullaniciId, istemciId]
  );
  return rows.length > 0;
}

/** Senkron sırasında silinenleri öğrenmek için. */
async function silinenler(kullaniciId, sonrasi) {
  const { rows } = await sorgu(
    `SELECT client_id FROM books
      WHERE user_id = $1 AND deleted_at IS NOT NULL
        AND ($2::bigint IS NULL OR deleted_at > to_timestamp($2 / 1000.0))`,
    [kullaniciId, sonrasi || null]
  );
  return rows.map((r) => r.client_id);
}

function dizi(d) {
  return Array.isArray(d) ? d : [];
}

function bicimle(s) {
  return {
    id: s.client_id,
    sunucuId: s.id,
    ad: s.title,
    yazar: s.author,
    tur: s.kind,
    icerik: s.content_kind,
    sayfaSayisi: s.page_count,
    oran: s.ratio,
    yogunluk: s.density,
    harf: s.letters,
    renk: s.color,
    kapakTipi: s.cover_kind,
    okunanSayfa: s.read_page,
    sira: s.sort_index === null || s.sort_index === undefined ? null : s.sort_index,
    isbn: s.isbn, yayinevi: s.publisher, yayinYili: s.published_year,
    baskiNotu: s.edition_note, ciltNotu: s.volume_note,
    onKapakUrl: s.front_cover_url, arkaKapakUrl: s.back_cover_url, sirtUrl: s.spine_url,
    baskiKaynak: s.edition_source, baskiSkor: s.edition_score,
    kalinlikCarpani: s.thickness_scale, boyCarpani: s.height_scale,
    surum: s.revision,
    olusturma: s.created_at ? new Date(s.created_at).getTime() : null,
    guncelleme: s.updated_at ? new Date(s.updated_at).getTime() : null
  };
}

module.exports = {
  listele, getir, idBul, icerikGetir, yaz, ilerlemeYaz, siraYaz, sil, silinenler,
  bicimle, govdeyiSuz
};
