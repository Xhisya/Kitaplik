'use strict';
/* Çalıştırma: node arac/paylasim-servisi.js  (Postgres GEREKMEZ) */
/* paylasim servisini GERÇEK koduyla, bellekteki sahte bir pg havuzuna karşı
   çalıştırır. kitaplar/kullanicilar/hatalar gerçek modüllerdir; yalnız
   db/pool sahte. Amaç: engelleme, kendine gönderme, kopya/ortak içerik ve
   ortak yansıtma mantığını asıl kod üstünde sınamak. */
const path = require('path');
const KOK = require('path').resolve(__dirname, '..', 'server', 'src');

/* ---------- bellekteki tablolar ---------- */
const DB = { users: [], books: [], book_contents: [], book_shares: [], user_blocks: [], files: [] };
let uuidSayac = 0;
const uuid = () => 'uuid-' + (++uuidSayac);
function norm(s) { return s.replace(/\s+/g, ' ').trim(); }

async function sahteSorgu(metin, degerler) {
  const d = degerler || [];
  const t = norm(metin);

  /* kullanicilar.publicIdIleBul */
  if (/^SELECT id, name, public_id FROM users WHERE public_id = \$1/.test(t)) {
    const u = DB.users.find(x => x.public_id === d[0]);
    return { rows: u ? [{ id: u.id, name: u.name, public_id: u.public_id }] : [], rowCount: u ? 1 : 0 };
  }
  /* kitaplar.idBul */
  if (/^SELECT id FROM books WHERE user_id = \$1 AND client_id = \$2/.test(t)) {
    const b = DB.books.find(x => x.user_id === d[0] && x.client_id === d[1]);
    return { rows: b ? [{ id: b.id }] : [], rowCount: b ? 1 : 0 };
  }
  /* engelliMi */
  if (/^SELECT 1 FROM user_blocks WHERE blocker_id = \$1 AND blocked_id = \$2/.test(t)) {
    const v = DB.user_blocks.some(x => x.blocker_id === d[0] && x.blocked_id === d[1]);
    return { rows: v ? [{ '?column?': 1 }] : [], rowCount: v ? 1 : 0 };
  }
  /* talepGonder: zaten bekleyen mi */
  if (/^SELECT 1 FROM book_shares WHERE sender_id = \$1 AND recipient_id = \$2 AND status = 'bekliyor' AND book_title = \$3/.test(t)) {
    const v = DB.book_shares.some(x => x.sender_id === d[0] && x.recipient_id === d[1] && x.status === 'bekliyor' && x.book_title === d[2]);
    return { rows: v ? [{}] : [], rowCount: v ? 1 : 0 };
  }
  /* talepGonder: INSERT */
  if (/^INSERT INTO book_shares \(sender_id, recipient_id, mode, note, book_title, book_author, snapshot, sender_book_id\)/.test(t)) {
    const row = {
      id: uuid(), sender_id: d[0], recipient_id: d[1], mode: d[2], note: d[3],
      book_title: d[4], book_author: d[5],
      snapshot: typeof d[6] === 'string' ? JSON.parse(d[6]) : d[6],
      sender_book_id: d[7], recipient_book_id: null,
      status: 'bekliyor', created_at: new Date(), responded_at: null
    };
    DB.book_shares.push(row);
    return { rows: [row], rowCount: 1 };
  }
  /* gelenler */
  if (/^SELECT bs.id, bs.mode, bs.note, bs.status, bs.book_title, bs.book_author, bs.created_at, gu.public_id AS sender_public FROM book_shares bs JOIN users gu/.test(t)) {
    const rows = DB.book_shares.filter(x => x.recipient_id === d[0] && x.status === 'bekliyor')
      .map(x => ({ id: x.id, mode: x.mode, note: x.note, status: x.status, book_title: x.book_title,
        book_author: x.book_author, created_at: x.created_at,
        sender_public: (DB.users.find(u => u.id === x.sender_id) || {}).public_id }));
    return { rows, rowCount: rows.length };
  }
  /* onayla: SELECT ... FOR UPDATE */
  if (/^SELECT \* FROM book_shares WHERE id = \$1 AND recipient_id = \$2 AND status = 'bekliyor' FOR UPDATE/.test(t)) {
    const x = DB.book_shares.find(s => s.id === d[0] && s.recipient_id === d[1] && s.status === 'bekliyor');
    return { rows: x ? [x] : [], rowCount: x ? 1 : 0 };
  }
  if (/^UPDATE book_shares SET status = 'onaylandi', responded_at = now\(\) WHERE id = \$1/.test(t)) {
    const x = DB.book_shares.find(s => s.id === d[0]);
    if (x) { x.status = 'onaylandi'; x.responded_at = new Date(); }
    return { rows: [], rowCount: x ? 1 : 0 };
  }
  /* onayla(ortak) / ortakYansit: kaynak kitap + içerik */
  if (/^SELECT b.title, b.author, b.kind, b.content_kind, b.page_count, b.ratio, b.density, b.letters, b.color, c.pages, c.formats, c.colors, c.images, c.stickers, c.boxes FROM books b LEFT JOIN book_contents c/.test(t)) {
    const b = DB.books.find(x => x.id === d[0] && !x.deleted_at);
    if (!b) return { rows: [], rowCount: 0 };
    const c = DB.book_contents.find(x => x.book_id === b.id) || {};
    return { rows: [{ title: b.title, author: b.author, kind: b.kind, content_kind: b.content_kind,
      page_count: b.page_count, ratio: b.ratio, density: b.density, letters: b.letters, color: b.color,
      pages: c.pages || [], formats: c.formats || [], colors: c.colors || [], images: c.images || [], stickers: c.stickers || [], boxes: c.boxes || [] }], rowCount: 1 };
  }
  /* baglan */
  if (/^UPDATE book_shares SET recipient_book_id = \$3 WHERE id = \$1 AND recipient_id = \$2 AND mode = 'ortak' AND status = 'onaylandi'/.test(t)) {
    const x = DB.book_shares.find(s => s.id === d[0] && s.recipient_id === d[1] && s.mode === 'ortak' && s.status === 'onaylandi');
    if (x) x.recipient_book_id = d[2];
    return { rows: x ? [{ id: x.id }] : [], rowCount: x ? 1 : 0 };
  }
  /* reddet */
  if (/^UPDATE book_shares SET status = 'reddedildi', responded_at = now\(\) WHERE id = \$1 AND recipient_id = \$2 AND status = 'bekliyor'/.test(t)) {
    const x = DB.book_shares.find(s => s.id === d[0] && s.recipient_id === d[1] && s.status === 'bekliyor');
    if (x) { x.status = 'reddedildi'; x.responded_at = new Date(); }
    return { rows: x ? [{ id: x.id }] : [], rowCount: x ? 1 : 0 };
  }
  /* ortakYansit: paylar */
  if (/^SELECT id, sender_book_id, recipient_book_id FROM book_shares WHERE status = 'onaylandi' AND mode = 'ortak' AND \(sender_book_id = \$1 OR recipient_book_id = \$1\)/.test(t)) {
    const rows = DB.book_shares.filter(s => s.status === 'onaylandi' && s.mode === 'ortak' &&
      (s.sender_book_id === d[0] || s.recipient_book_id === d[0]))
      .map(s => ({ id: s.id, sender_book_id: s.sender_book_id, recipient_book_id: s.recipient_book_id }));
    return { rows, rowCount: rows.length };
  }
  /* ortakYansit: hedef books UPDATE */
  if (/^UPDATE books SET title = \$2, author = \$3, kind = \$4, content_kind = \$5, page_count = \$6/.test(t)) {
    const b = DB.books.find(x => x.id === d[0] && !x.deleted_at);
    if (b) { b.title = d[1]; b.author = d[2]; b.kind = d[3]; b.content_kind = d[4]; b.page_count = d[5];
      b.ratio = d[6]; b.density = d[7]; b.letters = d[8]; b.color = d[9]; }
    return { rows: [], rowCount: b ? 1 : 0 };
  }
  /* ortakYansit: hedef içerik upsert */
  if (/^INSERT INTO book_contents \(book_id, pages, formats, colors, images, stickers, boxes, updated_at\)/.test(t)) {
    let c = DB.book_contents.find(x => x.book_id === d[0]);
    const p = (v) => typeof v === 'string' ? JSON.parse(v) : v;
    if (!c) { c = { book_id: d[0] }; DB.book_contents.push(c); }
    c.pages = p(d[1]); c.formats = p(d[2]); c.colors = p(d[3]); c.images = p(d[4]); c.stickers = p(d[5]); c.boxes = p(d[6]);
    return { rows: [], rowCount: 1 };
  }
  /* engelle: INSERT block */
  if (/^INSERT INTO user_blocks \(blocker_id, blocked_id\) VALUES \(\$1, \$2\) ON CONFLICT DO NOTHING/.test(t)) {
    if (!DB.user_blocks.some(x => x.blocker_id === d[0] && x.blocked_id === d[1])) {
      DB.user_blocks.push({ blocker_id: d[0], blocked_id: d[1], created_at: new Date() });
    }
    return { rows: [], rowCount: 1 };
  }
  /* engelle: bekleyenleri reddet */
  if (/^UPDATE book_shares SET status = 'reddedildi', responded_at = now\(\) WHERE recipient_id = \$1 AND sender_id = \$2 AND status = 'bekliyor'/.test(t)) {
    let n = 0;
    DB.book_shares.forEach(s => { if (s.recipient_id === d[0] && s.sender_id === d[1] && s.status === 'bekliyor') { s.status = 'reddedildi'; n++; } });
    return { rows: [], rowCount: n };
  }
  /* engelKaldir */
  if (/^DELETE FROM user_blocks WHERE blocker_id = \$1 AND blocked_id = \$2/.test(t)) {
    const i = DB.user_blocks.findIndex(x => x.blocker_id === d[0] && x.blocked_id === d[1]);
    if (i >= 0) DB.user_blocks.splice(i, 1);
    return { rows: [], rowCount: i >= 0 ? 1 : 0 };
  }
  /* engellenenler */
  if (/^SELECT u.public_id, u.name, ub.created_at FROM user_blocks ub JOIN users u/.test(t)) {
    const rows = DB.user_blocks.filter(x => x.blocker_id === d[0])
      .map(x => { const u = DB.users.find(y => y.id === x.blocked_id) || {}; return { public_id: u.public_id, name: u.name, created_at: x.created_at }; });
    return { rows, rowCount: rows.length };
  }
  /* paylasim.dosyaListesi / dosyaKunye */
  if (/^SELECT f.id, f.kind, f.mime, f.bytes, f.client_ref FROM book_shares bs JOIN files f/.test(t)) {
    const sh = DB.book_shares.find(x => x.id === d[0] && x.recipient_id === d[1] && x.status === 'onaylandi');
    const rows = sh ? DB.files.filter(f => f.book_id === sh.sender_book_id).map(f => ({ id: f.id, kind: f.kind, mime: f.mime, bytes: f.bytes, client_ref: f.client_ref })) : [];
    return { rows, rowCount: rows.length };
  }
  if (/^SELECT f.id, f.kind, f.mime, f.bytes, f.storage_key, f.client_ref FROM book_shares bs JOIN files f/.test(t)) {
    const sh = DB.book_shares.find(x => x.id === d[0] && x.recipient_id === d[1] && x.status === 'onaylandi');
    const f = sh ? DB.files.find(y => y.id === d[2] && y.book_id === sh.sender_book_id) : null;
    return { rows: f ? [f] : [], rowCount: f ? 1 : 0 };
  }
  throw new Error('Beklenmeyen sorgu: ' + t.slice(0, 90));
}

/* require.cache'e sahte pool enjekte et; kitaplar/kullanicilar gerçek. */
const poolYol = path.join(KOK, 'db', 'pool.js');
require.cache[poolYol] = {
  id: poolYol, filename: poolYol, loaded: true,
  exports: { sorgu: sahteSorgu, islem: (isf) => isf({ query: sahteSorgu }), pool: {} }
};

const paylasim = require(path.join(KOK, 'services', 'paylasim.js'));

/* ---------- test yardımcıları ---------- */
let gecen = 0, kalan = 0;
function dogru(k, ad, ek) { if (k) { gecen++; console.log('OK  ' + ad); } else { kalan++; console.log('X   ' + ad + (ek ? '  → ' + ek : '')); } }
async function reddedilmeli(soz, kod, ad) {
  try { await soz; dogru(false, ad, 'hata beklenmişti'); }
  catch (h) { dogru(h && h.kod === kod, ad, 'kod=' + (h && h.kod)); }
}

function kullaniciEkle(publicId, ad) { const u = { id: uuid(), public_id: publicId, name: ad }; DB.users.push(u); return u; }
function dosyaEkle(bookId, tur, ref) {
  const f = { id: uuid(), book_id: bookId, user_id: null, kind: tur, client_ref: ref || null, mime: tur === 'pdf' ? 'application/pdf' : 'image/png', bytes: 100, storage_key: 'k/' + uuid() };
  DB.files.push(f); return f;
}
function kitapEkle(userId, clientId, baslik) {
  const b = { id: uuid(), user_id: userId, client_id: clientId, title: baslik, author: 'Yazar',
    kind: 'yazma', content_kind: 'metin', page_count: 3, ratio: 0.707, density: 0, letters: 0, color: null, deleted_at: null };
  DB.books.push(b);
  DB.book_contents.push({ book_id: b.id, pages: ['sayfa 1', 'sayfa 2'], formats: [], colors: [], images: [], stickers: [], boxes: [] });
  return b;
}

(async function () {
  const ali = kullaniciEkle('10000001', 'Ali');
  const veli = kullaniciEkle('10000002', 'Veli');
  kitapEkle(ali.id, 'kitap-a', 'Kum Saati');

  const kitapGovde = { id: 'kitap-a', ad: 'Kum Saati', yazar: 'Yazar', tur: 'yazma', icerik: 'metin', sayfaSayisi: 3 };
  const icerik = { sayfalar: ['sayfa 1', 'sayfa 2'], bicimler: [], renkler: [], gorseller: [] };

  console.log('--- talep gönderme ---');
  await reddedilmeli(paylasim.talepGonder(ali.id, '99999999', kitapGovde, icerik, '', false),
    'kullanici_bulunamadi', 'Olmayan Kitaplık ID reddedilir');
  await reddedilmeli(paylasim.talepGonder(ali.id, '10000001', kitapGovde, icerik, '', false),
    'kendine', 'Kendine göndermek reddedilir');
  await reddedilmeli(paylasim.talepGonder(ali.id, 'abc', kitapGovde, icerik, '', false),
    'gecersiz_id', 'Geçersiz ID biçimi reddedilir');

  const t1 = await paylasim.talepGonder(ali.id, '10000002', kitapGovde, icerik, 'Beğenirsin', false);
  dogru(t1 && t1.durum === 'bekliyor' && t1.kip === 'kopya', 'Kopya talebi oluşturuldu');
  dogru(t1.hedefId === '10000002', 'Talep hedef Kitaplık ID taşır');

  await reddedilmeli(paylasim.talepGonder(ali.id, '10000002', kitapGovde, icerik, '', false),
    'zaten_bekliyor', 'Aynı kitap için ikinci bekleyen talep engellenir');

  console.log('--- gelen listesi + not + gönderen ID ---');
  const gelen = await paylasim.gelenler(veli.id);
  dogru(gelen.length === 1, 'Veli\'ye bir talep düştü');
  dogru(gelen[0].gonderenId === '10000001', 'Gönderenin Kitaplık ID\'si görünüyor');
  dogru(gelen[0].not === 'Beğenirsin', 'Gönderenin notu görünüyor');

  console.log('--- engelleme ---');
  await paylasim.engelle(veli.id, '10000001');
  const gelen2 = await paylasim.gelenler(veli.id);
  dogru(gelen2.length === 0, 'Engellemek bekleyen talebi düşürür');
  await reddedilmeli(paylasim.talepGonder(ali.id, '10000002', kitapGovde, icerik, '', false),
    'engellendin', 'Engellenen kullanıcı talep gönderemez');
  const eng = await paylasim.engellenenler(veli.id);
  dogru(eng.length === 1 && eng[0].kitaplikId === '10000001', 'Engellenenler listesi Ali\'yi içeriyor');
  await paylasim.engelKaldir(veli.id, '10000001');
  dogru((await paylasim.engellenenler(veli.id)).length === 0, 'Engel kaldırıldı');

  console.log('--- kopya onayı (donmuş) ---');
  const t2 = await paylasim.talepGonder(ali.id, '10000002', kitapGovde, icerik, '', false);
  const onay = await paylasim.onayla(veli.id, t2.id);
  dogru(onay.kip === 'kopya', 'Kopya onayı kip döndürür');
  dogru(onay.icerik.sayfalar.length === 2, 'Onayla içeriği verir');
  await reddedilmeli(paylasim.onayla(veli.id, t2.id), 'bulunamadi', 'Onaylanmış talep tekrar onaylanamaz');

  console.log('--- ret ---');
  const t3 = await paylasim.talepGonder(ali.id, '10000002', { id: 'kitap-a', ad: 'Kum Saati 2' }, icerik, '', false);
  await paylasim.reddet(veli.id, t3.id);
  await reddedilmeli(paylasim.reddet(veli.id, t3.id), 'bulunamadi', 'Reddedilmiş talep tekrar reddedilemez');

  console.log('--- ortak kullanım + yansıtma ---');
  const t4 = await paylasim.talepGonder(ali.id, '10000002', { id: 'kitap-a', ad: 'Ortak Kitap' }, icerik, '', true);
  dogru(t4.kip === 'ortak', 'Ortak talebi oluşturuldu');
  const onay4 = await paylasim.onayla(veli.id, t4.id);
  dogru(onay4.kip === 'ortak', 'Ortak onayı kip döndürür');
  /* Alıcı yerel kitabı eşitledi diyelim: */
  const veliKitap = kitapEkle(veli.id, 'kitap-v', 'Ortak Kitap');
  await paylasim.baglan(veli.id, t4.id, 'kitap-v');
  const pay = DB.book_shares.find(s => s.id === t4.id);
  dogru(pay.recipient_book_id === veliKitap.id, 'Ortak kitap alıcı tarafına bağlandı');

  /* Ali kitabını düzenledi → Veli\'nin kitabına yansımalı */
  const aliKitap = DB.books.find(b => b.user_id === ali.id && b.client_id === 'kitap-a');
  aliKitap.title = 'Ortak Kitap (güncel)';
  DB.book_contents.find(c => c.book_id === aliKitap.id).pages = ['yeni sayfa', 's2', 's3'];
  await paylasim.ortakYansit(aliKitap.id);
  const veliIcerik = DB.book_contents.find(c => c.book_id === veliKitap.id);
  const veliB = DB.books.find(b => b.id === veliKitap.id);
  dogru(veliB.title === 'Ortak Kitap (güncel)', 'Ortak: Ali\'nin başlık değişimi Veli\'ye yansıdı');
  dogru(veliIcerik.pages[0] === 'yeni sayfa', 'Ortak: içerik değişimi Veli\'ye yansıdı');

  /* Ters yön: Veli düzenlerse Ali\'ye yansımalı */
  veliB.title = 'Veli düzenledi';
  veliIcerik.pages = ['veli s1'];
  await paylasim.ortakYansit(veliKitap.id);
  dogru(aliKitap.title === 'Veli düzenledi', 'Ortak: Veli\'nin değişimi Ali\'ye yansıdı (çift yön)');

  console.log('--- paylaşım dosyaları (ikili) erişimi ---');
  /* Ali'nin ortak kitabına iki dosya: bir görsel, bir PDF */
  dosyaEkle(aliKitap.id, 'gorsel', 'img1');
  const pdfDosya = dosyaEkle(aliKitap.id, 'pdf', null);
  const liste = await paylasim.dosyaListesi(veli.id, t4.id);
  dogru(liste.length === 2, 'Onaylı ortak paylaşımda alıcı dosya listesini görüyor', String(liste.length));
  dogru(liste.some(x => x.tur === 'gorsel') && liste.some(x => x.tur === 'pdf'), 'Görsel ve PDF künyeleri listede');
  const kunye = await paylasim.dosyaKunye(veli.id, t4.id, pdfDosya.id);
  dogru(kunye && kunye.storage_key, 'Alıcı tek dosyanın künyesini (storage_key) alabiliyor');
  /* Başkası (koç) bu paylaşımın dosyasına erişemez */
  const koc0 = kullaniciEkle('10000009', 'Yabancı');
  dogru((await paylasim.dosyaListesi(koc0.id, t4.id)).length === 0, 'Paylaşımın alıcısı olmayan dosya listesini göremez');
  dogru(!(await paylasim.dosyaKunye(koc0.id, t4.id, pdfDosya.id)), 'Yabancı tek dosyaya da erişemez');

  /* Kopya paylaşımda yansıma OLMAMALI */
  console.log('--- kopya yansımaz ---');
  const koc = kullaniciEkle('10000003', 'Koç');
  kitapEkle(ali.id, 'kitap-b', 'Yalnız');
  const tk = await paylasim.talepGonder(ali.id, '10000003', { id: 'kitap-b', ad: 'Yalnız' }, icerik, '', false);
  await paylasim.onayla(koc.id, tk.id);
  const kocKitap = kitapEkle(koc.id, 'kitap-k', 'Yalnız');
  const aliB2 = DB.books.find(b => b.client_id === 'kitap-b');
  aliB2.title = 'Değişti';
  await paylasim.ortakYansit(aliB2.id);
  dogru(kocKitap.title === 'Yalnız', 'Kopya paylaşımda değişiklik yansımaz');

  console.log('\n' + (kalan ? (kalan + ' BAŞARISIZ / ' + (gecen + kalan)) : ('Hepsi geçti · ' + gecen + ' denetim')));
  process.exitCode = kalan ? 1 : 0;
})().catch(h => { console.error('ÇÖKME:', h); process.exitCode = 1; });
