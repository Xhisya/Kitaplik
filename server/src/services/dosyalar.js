'use strict';
/**
 * Dosya (PDF, kapak, görsel, eskiz) işlemleri.
 *
 * Güvenlik kuralları:
 *  * Depo anahtarı SUNUCUDA üretilir; istemcinin verdiği dosya adı hiçbir
 *    zaman yola girmez → yol gezinme yok.
 *  * Her okuma sorgusu user_id ile kısıtlıdır → bir kullanıcı başkasının
 *    PDF'ine erişemez (kimliği bilse bile 404 alır).
 *  * Yalnız izin verilen MIME türleri kabul edilir; tür, istemcinin beyanına
 *    değil dosyanın ilk baytlarındaki imzaya bakılarak da doğrulanır.
 */
const crypto = require('crypto');
const { sorgu } = require('../db/pool');
const depo = require('./storage');
const kitaplar = require('./kitaplar');
const config = require('../config');
const { uygulamaHatasi } = require('../middleware/hatalar');

const TURLER = new Set(['pdf', 'kapak', 'arkakapak', 'sirt', 'gorsel', 'eskiz', 'font']);

const MIME_UZANTI = {
  'application/pdf': 'pdf',
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  /* Yazı tipleri: paylaşımda kitabın kendi fontları da taşınır */
  'font/woff2': 'woff2',
  'font/woff': 'woff',
  'font/ttf': 'ttf',
  'font/otf': 'otf'
};
const FONT_MIMELER = new Set(['font/woff2', 'font/woff', 'font/ttf', 'font/otf']);

/** Dosyanın gerçek türünü ilk baytlardaki imzadan anlar. */
function imzadanMime(tampon) {
  if (tampon.length < 12) return null;
  if (tampon.slice(0, 5).toString('latin1') === '%PDF-') return 'application/pdf';
  if (tampon[0] === 0xff && tampon[1] === 0xd8 && tampon[2] === 0xff) return 'image/jpeg';
  if (tampon.slice(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'image/png';
  if (tampon.slice(0, 4).toString('latin1') === 'RIFF' &&
      tampon.slice(8, 12).toString('latin1') === 'WEBP') return 'image/webp';
  /* Yazı tipi imzaları */
  var b4 = tampon.slice(0, 4).toString('latin1');
  if (b4 === 'wOF2') return 'font/woff2';
  if (b4 === 'wOFF') return 'font/woff';
  if (b4 === 'OTTO') return 'font/otf';
  if (b4 === 'true' || b4 === 'ttcf' ||
      (tampon[0] === 0x00 && tampon[1] === 0x01 && tampon[2] === 0x00 && tampon[3] === 0x00)) return 'font/ttf';
  return null;
}

/**
 * Dosyayı depoya yazar ve künyesini kaydeder.
 * Aynı (kitap, tür, istemci referansı) için ikinci kez yazılırsa eskisi silinir.
 */
async function yukle(kullaniciId, { istemciKitapId, tur, istemciRef, tampon }) {
  if (!TURLER.has(tur)) throw uygulamaHatasi(400, 'gecersiz_istek', 'Dosya türü tanınmadı');
  if (!Buffer.isBuffer(tampon) || tampon.length === 0) {
    throw uygulamaHatasi(400, 'gecersiz_istek', 'Dosya boş');
  }
  if (tampon.length > config.depo.enFazlaBayt) {
    throw uygulamaHatasi(413, 'dosya_buyuk', 'Dosya sınırı aşıldı');
  }

  const mime = imzadanMime(tampon);
  if (!mime || !MIME_UZANTI[mime]) {
    throw uygulamaHatasi(400, 'gecersiz_istek', 'Yalnız PDF, JPEG, PNG ve WEBP kabul ediliyor');
  }
  if (tur === 'pdf' && mime !== 'application/pdf') {
    throw uygulamaHatasi(400, 'gecersiz_istek', 'Bu alan için PDF bekleniyor');
  }
  if (tur === 'font' && !FONT_MIMELER.has(mime)) {
    throw uygulamaHatasi(400, 'gecersiz_istek', 'Bu alan için yazı tipi bekleniyor');
  }
  if (tur !== 'font' && FONT_MIMELER.has(mime)) {
    throw uygulamaHatasi(400, 'gecersiz_istek', 'Yazı tipi yalnız font alanına yüklenir');
  }

  /* Kitap kimliği verildiyse gerçekten BU kullanıcının kitabı olmalı. */
  let kitapId = null;
  if (istemciKitapId) {
    kitapId = await kitaplar.idBul(kullaniciId, istemciKitapId);
    if (!kitapId) throw uygulamaHatasi(404, 'bulunamadi', 'Kitap bulunamadı');
  }

  const ref = istemciRef ? String(istemciRef).slice(0, 80) : null;
  const eski = await sorgu(
    `SELECT id, storage_key FROM files
      WHERE user_id = $1 AND book_id IS NOT DISTINCT FROM $2
        AND kind = $3 AND coalesce(client_ref,'') = coalesce($4,'')`,
    [kullaniciId, kitapId, tur, ref]
  );

  const anahtar = depo.anahtarUret(kullaniciId, kitapId, MIME_UZANTI[mime]);
  await depo.yaz(anahtar, tampon);

  const ozet = crypto.createHash('sha256').update(tampon).digest('hex');
  const { rows } = await sorgu(
    `INSERT INTO files (user_id, book_id, kind, client_ref, mime, bytes, sha256, storage_key)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
     ON CONFLICT (book_id, kind, coalesce(client_ref, ''))
     DO UPDATE SET mime = EXCLUDED.mime, bytes = EXCLUDED.bytes,
                   sha256 = EXCLUDED.sha256, storage_key = EXCLUDED.storage_key,
                   created_at = now()
     RETURNING id, kind, mime, bytes, client_ref`,
    [kullaniciId, kitapId, tur, ref, mime, tampon.length, ozet, anahtar]
  );

  /* Yeni dosya yazıldıktan SONRA eskisini temizle: yükleme yarıda kalırsa
     kullanıcının eski dosyası duruyor olsun. */
  if (eski.rows[0] && eski.rows[0].storage_key !== anahtar) {
    depo.sil(eski.rows[0].storage_key).catch((h) => console.warn('[depo] eski dosya silinemedi', h.message));
  }

  return bicimle(rows[0]);
}

/** Künye + depo anahtarı. Sahiplik denetimi sorgunun içinde. */
async function kunye(kullaniciId, dosyaId) {
  const { rows } = await sorgu(
    'SELECT * FROM files WHERE id = $1 AND user_id = $2',
    [dosyaId, kullaniciId]
  );
  return rows[0] || null;
}

/** Kitaba bağlı dosyaların listesi (içerik değil, künye). */
async function kitabinDosyalari(kullaniciId, istemciKitapId) {
  const { rows } = await sorgu(
    `SELECT f.id, f.kind, f.mime, f.bytes, f.client_ref
       FROM files f JOIN books b ON b.id = f.book_id
      WHERE f.user_id = $1 AND b.client_id = $2`,
    [kullaniciId, istemciKitapId]
  );
  return rows.map(bicimle);
}

function bicimle(s) {
  return { id: s.id, tur: s.kind, mime: s.mime, bayt: Number(s.bytes), ref: s.client_ref || null };
}

module.exports = { yukle, kunye, kitabinDosyalari, imzadanMime, TURLER };
