'use strict';
/**
 * Kitap paylaşımı ve engelleme.
 *
 * GÜVENLİK KURALLARI (bütün fonksiyonlarda geçerli):
 *  * Kullanıcı kimliği HER ZAMAN oturumdan gelir (istek.kullanici.id);
 *    istemciden gelen bir kimliğe göre yetki verilmez.
 *  * Hedef kullanıcı yalnız 8 haneli Kitaplık ID (public_id) ile bulunur;
 *    e-posta ya da iç uuid istemciye hiç sızmaz.
 *  * Bir kitap yalnız SAHİBİ tarafından paylaşılabilir: sender_book_id her
 *    zaman gönderenin kendi kitabından (user_id = gönderen) çözülür.
 *  * Engellenen kullanıcı, engelleyene bir daha talep gönderemez; denetim
 *    talep oluşturmadan önce yapılır.
 *
 * İki paylaşım kipi:
 *  'kopya' → talep anındaki anlık görüntü (snapshot) gönderilir. Karşı
 *            tarafın kitapta yaptığı değişiklik göndereni etkilemez.
 *  'ortak' → onaylanınca iki kitap birbirine bağlanır. Kitap her
 *            kaydedildiğinde içeriği bağlı öteki kitaba yansır; böylece
 *            değişiklik iki hesapta da saklanır (ortakYansit).
 */
const { sorgu, islem } = require('../db/pool');
const { uygulamaHatasi } = require('../middleware/hatalar');
const kitaplar = require('./kitaplar');
const kullanicilar = require('./kullanicilar');

const KIPLER = new Set(['kopya', 'ortak']);
const PUBLIC_ID = /^[0-9]{8}$/;

/* ---------- doğrulama yardımcıları ---------- */

function metin(v, en, vars = '') {
  if (v === undefined || v === null) return vars;
  return String(v).slice(0, en);
}

function dizi(d) {
  return Array.isArray(d) ? d : [];
}

/** Paylaşım anlık görüntüsündeki içeriği süzer (boyut sınırlı). */
function icerikSuz(ic) {
  ic = ic || {};
  return {
    sayfalar: dizi(ic.sayfalar).slice(0, 5000).map(function (s) {
      return typeof s === 'string' ? s.slice(0, 200000) : '';
    }),
    bicimler: dizi(ic.bicimler).slice(0, 5000),
    renkler: dizi(ic.renkler).slice(0, 20000),
    gorseller: dizi(ic.gorseller).slice(0, 2000),
    stickerlar: dizi(ic.stickerlar).slice(0, 3000),
    kutular: dizi(ic.kutular).slice(0, 3000)
  };
}

/* ---------- engelleme denetimi ---------- */

/** blocker, blocked'ı engellemiş mi? (istemci verilirse aynı işlemde) */
async function engelliMi(blockerId, blockedId, istemci) {
  const calistir = istemci ? istemci.query.bind(istemci) : sorgu;
  const { rowCount } = await calistir(
    'SELECT 1 FROM user_blocks WHERE blocker_id = $1 AND blocked_id = $2',
    [blockerId, blockedId]
  );
  return rowCount > 0;
}

/* ---------- talep oluşturma ---------- */

/**
 * Kitap gönderme talebi oluşturur.
 * @param {string} gonderenId  oturumdan
 * @param {string} hedefPublicId  8 haneli Kitaplık ID
 * @param {object} kitapGovde  gönderilen kitabın künyesi (istemciden, süzülür)
 * @param {object} icerik      { sayfalar, bicimler, renkler, gorseller }
 * @param {string} not         gönderenin bıraktığı not (isteğe bağlı)
 * @param {boolean} ortakMi    ortak kullanım mı
 */
async function talepGonder(gonderenId, hedefPublicId, kitapGovde, icerik, not, ortakMi) {
  const kimlik = String(hedefPublicId || '').trim();
  if (!PUBLIC_ID.test(kimlik)) {
    throw uygulamaHatasi(400, 'gecersiz_id', 'Kitaplık ID 8 haneli bir sayı olmalı.');
  }

  const hedef = await kullanicilar.publicIdIleBul(kimlik);
  if (!hedef) {
    throw uygulamaHatasi(404, 'kullanici_bulunamadi', 'Bu Kitaplık ID ile bir kullanıcı yok.');
  }
  if (hedef.id === gonderenId) {
    throw uygulamaHatasi(400, 'kendine', 'Kitabı kendine gönderemezsin.');
  }

  /* Hedef göndereni engellemişse talep hiç oluşmaz. */
  if (await engelliMi(hedef.id, gonderenId)) {
    throw uygulamaHatasi(403, 'engellendin', 'Bu kullanıcı senden kitap kabul etmiyor.');
  }

  /* Kitabın SAHİBİ gönderen olmalı: kendi kitabından çözülür. */
  const temizKitap = kitaplar.govdeyiSuz(kitapGovde);
  const senderBookId = await kitaplar.idBul(gonderenId, temizKitap.istemciId);
  if (ortakMi && !senderBookId) {
    throw uygulamaHatasi(409, 'kitap_esitlenmedi',
      'Ortak kullanım için kitabın önce hesabına eşitlenmesi gerekiyor. Az sonra tekrar dene.');
  }

  const kip = ortakMi && KIPLER.has('ortak') ? 'ortak' : 'kopya';
  const anlik = {
    kitap: temizKitap,
    icerik: icerikSuz(icerik)
  };

  return islem(async (istemci) => {
    /* Aynı kitap için hâlâ bekleyen bir talep varsa yenisini açma. */
    const zaten = await istemci.query(
      `SELECT 1 FROM book_shares
        WHERE sender_id = $1 AND recipient_id = $2 AND status = 'bekliyor'
          AND book_title = $3`,
      [gonderenId, hedef.id, temizKitap.ad]
    );
    if (zaten.rowCount > 0) {
      throw uygulamaHatasi(409, 'zaten_bekliyor', 'Bu kitap için bekleyen bir talebin zaten var.');
    }

    const { rows } = await istemci.query(
      `INSERT INTO book_shares
         (sender_id, recipient_id, mode, note, book_title, book_author, snapshot, sender_book_id)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
       RETURNING *`,
      [
        gonderenId, hedef.id, kip, metin(not, 500, ''),
        temizKitap.ad, temizKitap.yazar, JSON.stringify(anlik), senderBookId
      ]
    );
    return bicimle(rows[0], { hedefPublicId: hedef.kitaplikId });
  });
}

/* ---------- talep listeleri ---------- */

/** Bana gelen bekleyen talepler (bildirim ve talepler menüsü için). */
async function gelenler(kullaniciId) {
  const { rows } = await sorgu(
    `SELECT bs.id, bs.mode, bs.note, bs.status, bs.book_title, bs.book_author,
            bs.created_at, gu.public_id AS sender_public
       FROM book_shares bs
       JOIN users gu ON gu.id = bs.sender_id
      WHERE bs.recipient_id = $1 AND bs.status = 'bekliyor'
      ORDER BY bs.created_at DESC
      LIMIT 100`,
    [kullaniciId]
  );
  return rows.map(function (r) {
    return {
      id: r.id, kip: r.mode, not: r.note, durum: r.status,
      kitapAdi: r.book_title, kitapYazari: r.book_author,
      gonderenId: r.sender_public,
      zaman: r.created_at ? new Date(r.created_at).getTime() : null
    };
  });
}

/** Benim gönderdiğim talepler ve durumları. */
async function gidenler(kullaniciId) {
  const { rows } = await sorgu(
    `SELECT bs.id, bs.mode, bs.status, bs.book_title, bs.created_at, bs.responded_at,
            au.public_id AS recipient_public
       FROM book_shares bs
       JOIN users au ON au.id = bs.recipient_id
      WHERE bs.sender_id = $1
      ORDER BY bs.created_at DESC
      LIMIT 100`,
    [kullaniciId]
  );
  return rows.map(function (r) {
    return {
      id: r.id, kip: r.mode, durum: r.status, kitapAdi: r.book_title,
      hedefId: r.recipient_public,
      zaman: r.created_at ? new Date(r.created_at).getTime() : null,
      yanitZamani: r.responded_at ? new Date(r.responded_at).getTime() : null
    };
  });
}

/* ---------- onay / ret ---------- */

/**
 * Talebi onaylar ve karşı tarafa yazılacak içeriği döndürür.
 * 'kopya' → anlık görüntü (donmuş). 'ortak' → gönderenin GÜNCEL kitabı
 * (varsa), yoksa anlık görüntü. Bağlama ikinci adımda (baglan) yapılır.
 */
async function onayla(kullaniciId, talepId) {
  return islem(async (istemci) => {
    const { rows } = await istemci.query(
      `SELECT * FROM book_shares
        WHERE id = $1 AND recipient_id = $2 AND status = 'bekliyor'
        FOR UPDATE`,
      [talepId, kullaniciId]
    );
    const t = rows[0];
    if (!t) throw uygulamaHatasi(404, 'bulunamadi', 'Talep bulunamadı ya da yanıtlanmış.');

    await istemci.query(
      `UPDATE book_shares SET status = 'onaylandi', responded_at = now() WHERE id = $1`,
      [t.id]
    );

    var anlik = t.snapshot || {};
    /* Ortak kipte gönderenin GÜNCEL içeriği alınır: talepten bu yana
       değişmiş olabilir. */
    if (t.mode === 'ortak' && t.sender_book_id) {
      const g = await istemci.query(
        `SELECT b.title, b.author, b.kind, b.content_kind, b.page_count, b.ratio,
                b.density, b.letters, b.color,
                c.pages, c.formats, c.colors, c.images, c.stickers, c.boxes
           FROM books b LEFT JOIN book_contents c ON c.book_id = b.id
          WHERE b.id = $1 AND b.deleted_at IS NULL`,
        [t.sender_book_id]
      );
      if (g.rows[0]) {
        const s = g.rows[0];
        anlik = {
          kitap: Object.assign({}, (t.snapshot && t.snapshot.kitap) || {}, {
            ad: s.title, yazar: s.author, tur: s.kind, icerik: s.content_kind,
            sayfaSayisi: s.page_count, oran: s.ratio, yogunluk: s.density,
            harf: s.letters, renk: s.color
          }),
          icerik: {
            sayfalar: s.pages || [], bicimler: s.formats || [],
            renkler: s.colors || [], gorseller: s.images || [],
            stickerlar: s.stickers || [], kutular: s.boxes || []
          }
        };
      }
    }

    return {
      id: t.id,
      kip: t.mode,
      kitap: anlik.kitap || {},
      icerik: anlik.icerik || { sayfalar: [], bicimler: [], renkler: [], gorseller: [], stickerlar: [], kutular: [] }
    };
  });
}

/**
 * Ortak paylaşımda alıcının yerel kitabını sunucudaki kayda bağlar.
 * Alıcı önce içeriği yeni bir yerel kitaba yazıp eşitler, sonra o kitabın
 * yerel kimliğini buraya yollar; sunucu uuid'e çözüp recipient_book_id
 * olarak işaretler. Yalnız alıcının kendi ortak talebi bağlanabilir.
 */
async function baglan(kullaniciId, talepId, yerelId) {
  const recipientBookId = await kitaplar.idBul(kullaniciId, String(yerelId || ''));
  if (!recipientBookId) {
    throw uygulamaHatasi(409, 'kitap_esitlenmedi', 'Kitap henüz eşitlenmedi; az sonra tekrar dene.');
  }
  const { rows } = await sorgu(
    `UPDATE book_shares
        SET recipient_book_id = $3
      WHERE id = $1 AND recipient_id = $2 AND mode = 'ortak' AND status = 'onaylandi'
    RETURNING id`,
    [talepId, kullaniciId, recipientBookId]
  );
  if (!rows[0]) throw uygulamaHatasi(404, 'bulunamadi', 'Ortak talep bulunamadı.');
  /* İlk bağlanmada karşı yönden bir yansıtma yaparak iki tarafı da güncelle. */
  await ortakYansit(recipientBookId).catch(function () {});
  return { tamam: true };
}

async function reddet(kullaniciId, talepId) {
  const { rows } = await sorgu(
    `UPDATE book_shares SET status = 'reddedildi', responded_at = now()
      WHERE id = $1 AND recipient_id = $2 AND status = 'bekliyor'
    RETURNING id`,
    [talepId, kullaniciId]
  );
  if (!rows[0]) throw uygulamaHatasi(404, 'bulunamadi', 'Talep bulunamadı ya da yanıtlanmış.');
  return { tamam: true };
}

/* ---------- ortak kullanım yansıtması ---------- */

/**
 * Bir kitap kaydedildiğinde çağrılır. Bu kitap 'ortak' bir paylaşımın
 * taraflarından biriyse, içeriği ve gösterim künyesini bağlı ÖTEKİ kitaba
 * kopyalar ve updated_at'i tazeler; böylece öteki hesap sonraki çekişte
 * değişikliği indirir.
 *
 * Yalnız içerik ve künye yansır; okuma ilerlemesi (read_page) ve elle sıra
 * (sort_index) her kullanıcının kendine özeldir, yansıtılmaz.
 *
 * Doğrudan UPDATE yapıldığı için yaz() yeniden tetiklenmez — döngü yok.
 */
async function ortakYansit(kaynakBookId) {
  if (!kaynakBookId) return 0;
  return islem(async (istemci) => {
    const paylar = await istemci.query(
      `SELECT id, sender_book_id, recipient_book_id FROM book_shares
        WHERE status = 'onaylandi' AND mode = 'ortak'
          AND (sender_book_id = $1 OR recipient_book_id = $1)`,
      [kaynakBookId]
    );
    if (!paylar.rows.length) return 0;

    const kaynak = await istemci.query(
      `SELECT b.title, b.author, b.kind, b.content_kind, b.page_count, b.ratio,
              b.density, b.letters, b.color,
              c.pages, c.formats, c.colors, c.images, c.stickers, c.boxes
         FROM books b LEFT JOIN book_contents c ON c.book_id = b.id
        WHERE b.id = $1 AND b.deleted_at IS NULL`,
      [kaynakBookId]
    );
    if (!kaynak.rows[0]) return 0;
    const k = kaynak.rows[0];

    let sayac = 0;
    for (const p of paylar.rows) {
      const hedef = p.sender_book_id === kaynakBookId ? p.recipient_book_id : p.sender_book_id;
      if (!hedef || hedef === kaynakBookId) continue;

      await istemci.query(
        `UPDATE books SET title = $2, author = $3, kind = $4, content_kind = $5,
                page_count = $6, ratio = $7, density = $8, letters = $9, color = $10,
                revision = revision + 1, updated_at = now()
          WHERE id = $1 AND deleted_at IS NULL`,
        [hedef, k.title, k.author, k.kind, k.content_kind, k.page_count,
         k.ratio, k.density, k.letters, k.color]
      );
      await istemci.query(
        `INSERT INTO book_contents (book_id, pages, formats, colors, images, stickers, boxes, updated_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7, now())
         ON CONFLICT (book_id) DO UPDATE SET
            pages = EXCLUDED.pages, formats = EXCLUDED.formats,
            colors = EXCLUDED.colors, images = EXCLUDED.images,
            stickers = EXCLUDED.stickers, boxes = EXCLUDED.boxes, updated_at = now()`,
        [hedef,
         JSON.stringify(k.pages || []), JSON.stringify(k.formats || []),
         JSON.stringify(k.colors || []), JSON.stringify(k.images || []),
         JSON.stringify(k.stickers || []), JSON.stringify(k.boxes || [])]
      );
      sayac++;
    }
    return sayac;
  });
}

/* ---------- paylaşım dosyaları (ikili veriler) ----------
   Alıcı, ONAYLADIĞI bir paylaşımın kitabının dosyalarını (PDF, kapaklar,
   sayfa görselleri, yazı tipleri) indirebilir. Erişim yalnız bu üç koşul
   birlikte sağlanınca açılır: paylaşım alıcıya ait, durum onaylandı ve
   dosya paylaşımın gönderen kitabına bağlı. Böylece bir kullanıcı
   başkasının dosyasına paylaşım olmadan ulaşamaz. */
async function dosyaListesi(kullaniciId, shareId) {
  const { rows } = await sorgu(
    `SELECT f.id, f.kind, f.mime, f.bytes, f.client_ref
       FROM book_shares bs
       JOIN files f ON f.book_id = bs.sender_book_id
      WHERE bs.id = $1 AND bs.recipient_id = $2 AND bs.status = 'onaylandi'`,
    [shareId, kullaniciId]
  );
  return rows.map(function (r) {
    return { id: r.id, tur: r.kind, mime: r.mime, bayt: Number(r.bytes), ref: r.client_ref || null };
  });
}

/** Tek dosyanın künyesi (storage_key dahil), paylaşım kapısıyla korunur. */
async function dosyaKunye(kullaniciId, shareId, fileId) {
  const { rows } = await sorgu(
    `SELECT f.id, f.kind, f.mime, f.bytes, f.storage_key, f.client_ref
       FROM book_shares bs
       JOIN files f ON f.book_id = bs.sender_book_id
      WHERE bs.id = $1 AND bs.recipient_id = $2 AND bs.status = 'onaylandi' AND f.id = $3`,
    [shareId, kullaniciId, fileId]
  );
  return rows[0] || null;
}

/* ---------- engelleme ---------- */

async function engelle(kullaniciId, hedefPublicId) {
  const hedef = await kullanicilar.publicIdIleBul(hedefPublicId);
  if (!hedef) throw uygulamaHatasi(404, 'kullanici_bulunamadi', 'Bu Kitaplık ID ile bir kullanıcı yok.');
  if (hedef.id === kullaniciId) throw uygulamaHatasi(400, 'kendine', 'Kendini engelleyemezsin.');

  return islem(async (istemci) => {
    await istemci.query(
      `INSERT INTO user_blocks (blocker_id, blocked_id) VALUES ($1, $2)
       ON CONFLICT DO NOTHING`,
      [kullaniciId, hedef.id]
    );
    /* Engellenenin bana gönderdiği bekleyen talepler de düşer. */
    await istemci.query(
      `UPDATE book_shares SET status = 'reddedildi', responded_at = now()
        WHERE recipient_id = $1 AND sender_id = $2 AND status = 'bekliyor'`,
      [kullaniciId, hedef.id]
    );
    return { tamam: true, kitaplikId: hedef.kitaplikId };
  });
}

async function engelKaldir(kullaniciId, hedefPublicId) {
  const hedef = await kullanicilar.publicIdIleBul(hedefPublicId);
  if (!hedef) throw uygulamaHatasi(404, 'kullanici_bulunamadi', 'Kullanıcı yok.');
  await sorgu(
    'DELETE FROM user_blocks WHERE blocker_id = $1 AND blocked_id = $2',
    [kullaniciId, hedef.id]
  );
  return { tamam: true };
}

async function engellenenler(kullaniciId) {
  const { rows } = await sorgu(
    `SELECT u.public_id, u.name, ub.created_at
       FROM user_blocks ub JOIN users u ON u.id = ub.blocked_id
      WHERE ub.blocker_id = $1
      ORDER BY ub.created_at DESC`,
    [kullaniciId]
  );
  return rows.map(function (r) {
    return { kitaplikId: r.public_id, ad: r.name, zaman: r.created_at ? new Date(r.created_at).getTime() : null };
  });
}

/* ---------- biçimleme ---------- */

function bicimle(r, ek) {
  ek = ek || {};
  return {
    id: r.id,
    kip: r.mode,
    durum: r.status,
    not: r.note,
    kitapAdi: r.book_title,
    kitapYazari: r.book_author,
    hedefId: ek.hedefPublicId || null,
    zaman: r.created_at ? new Date(r.created_at).getTime() : Date.now()
  };
}

module.exports = {
  talepGonder, gelenler, gidenler, onayla, baglan, reddet,
  ortakYansit, engelle, engelKaldir, engellenenler, engelliMi,
  dosyaListesi, dosyaKunye
};
