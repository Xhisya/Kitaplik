'use strict';
/**
 * Yerel disk sürücüsü (geliştirme ortamı için).
 *
 * Anahtar biçimi:  <kullaniciId>/<kitapId|genel>/<rastgele>.<uzanti>
 * Anahtarın hiçbir parçası kullanıcı girdisinden gelmez; hepsi sunucuda
 * üretilen uuid/rastgele değerlerdir. Yine de her okuma/yazmada anahtar
 * doğrulanır ve çözülen mutlak yol kök dizinin ALTINDA mı diye bakılır —
 * yol gezinme (path traversal) için ikinci bir bariyer.
 */
const fs = require('fs/promises');
const fsSync = require('fs');
const path = require('path');
const crypto = require('crypto');
const config = require('../../config');

const KOK = config.depo.yerelDizin;
/* uuid / rastgele parçalar + tek nokta içeren dosya adı */
const ANAHTAR_KALIBI = /^[A-Za-z0-9][A-Za-z0-9_-]*(\/[A-Za-z0-9][A-Za-z0-9_-]*)*\/[A-Za-z0-9_-]+\.[A-Za-z0-9]{1,8}$/;

function anahtarDogrula(anahtar) {
  if (typeof anahtar !== 'string' || !ANAHTAR_KALIBI.test(anahtar)) {
    throw new Error('Depo anahtarı geçersiz: ' + anahtar);
  }
  if (anahtar.includes('..')) throw new Error('Depo anahtarı geçersiz');
  return anahtar;
}

function yolCoz(anahtar) {
  anahtarDogrula(anahtar);
  const tam = path.resolve(KOK, anahtar);
  const kok = path.resolve(KOK) + path.sep;
  if (!tam.startsWith(kok)) throw new Error('Depo anahtarı kök dizinin dışına çıkıyor');
  return tam;
}

async function hazirla() {
  await fs.mkdir(KOK, { recursive: true });
}

/** Sunucuda üretilen benzersiz anahtar. */
function anahtarUret(kullaniciId, kitapId, uzanti) {
  const temiz = String(uzanti || 'bin').toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 8) || 'bin';
  return [
    kullaniciId,
    kitapId || 'genel',
    crypto.randomBytes(16).toString('hex') + '.' + temiz
  ].join('/');
}

async function yaz(anahtar, veri) {
  const tam = yolCoz(anahtar);
  await fs.mkdir(path.dirname(tam), { recursive: true });
  await fs.writeFile(tam, veri);
  const bilgi = await fs.stat(tam);
  return { anahtar, bayt: bilgi.size };
}

async function oku(anahtar) {
  return fs.readFile(yolCoz(anahtar));
}

/** Büyük dosyalar için akış; PDF'ler belleğe alınmadan gönderilir. */
function akis(anahtar) {
  return fsSync.createReadStream(yolCoz(anahtar));
}

async function varMi(anahtar) {
  try {
    await fs.access(yolCoz(anahtar));
    return true;
  } catch (h) {
    return false;
  }
}

async function sil(anahtar) {
  try {
    await fs.unlink(yolCoz(anahtar));
  } catch (h) {
    if (h.code !== 'ENOENT') throw h;
  }
}

module.exports = { ad: 'local', hazirla, anahtarUret, yaz, oku, akis, varMi, sil };
