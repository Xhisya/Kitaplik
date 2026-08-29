'use strict';
/**
 * Dosya uçları (PDF, kapak, sayfa görselleri).
 *
 *   POST /api/books/:id/dosyalar   çok parçalı yükleme (alan adı: "dosya")
 *   GET  /api/files/:id            dosyayı indir / göster
 *
 * PDF'ler veritabanına değil depoya yazılır. İndirme ucu, dosyanın künyesini
 * user_id ile birlikte arar: başka kullanıcının dosya kimliğini bilse bile
 * 404 döner. Yol, depo anahtarından türetilir; kullanıcı girdisi yola girmez.
 */
const express = require('express');
const multer = require('multer');
const config = require('../config');
const dosyalar = require('../services/dosyalar');
const depo = require('../services/storage');
const { gerekliGiris } = require('../middleware/kimlik');
const { uygulamaHatasi } = require('../middleware/hatalar');

const yonlendirici = express.Router();
yonlendirici.use(gerekliGiris);

/* Bellekte tutuluyor: dosya, tür imzası doğrulanmadan diske yazılmasın.
   Sınır .env'deki STORAGE_MAX_MB. */
const yukleyici = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: config.depo.enFazlaBayt, files: 1, fields: 6 }
});

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

yonlendirici.post('/books/:id/dosyalar', yukleyici.single('dosya'), async (istek, yanit, sonraki) => {
  try {
    if (!istek.file) throw uygulamaHatasi(400, 'gecersiz_istek', 'Dosya gelmedi');
    const kunye = await dosyalar.yukle(istek.kullanici.id, {
      istemciKitapId: String(istek.params.id || ''),
      tur: String((istek.body && istek.body.tur) || 'pdf'),
      istemciRef: (istek.body && istek.body.ref) || null,
      tampon: istek.file.buffer
    });
    yanit.json({ dosya: kunye });
  } catch (h) { sonraki(h); }
});

yonlendirici.get('/files/:id', async (istek, yanit, sonraki) => {
  try {
    const id = String(istek.params.id || '');
    if (!UUID.test(id)) throw uygulamaHatasi(400, 'gecersiz_istek', 'Dosya kimliği geçersiz');

    const kunye = await dosyalar.kunye(istek.kullanici.id, id);
    if (!kunye) throw uygulamaHatasi(404, 'bulunamadi', 'Dosya yok');
    if (!(await depo.varMi(kunye.storage_key))) {
      throw uygulamaHatasi(404, 'bulunamadi', 'Dosya depoda bulunamadı');
    }

    yanit.setHeader('Content-Type', kunye.mime);
    yanit.setHeader('Content-Length', String(kunye.bytes));
    /* PDF/görsel tarayıcıda gösterilecek; adı içerikten değil türden geliyor. */
    yanit.setHeader('Content-Disposition', 'inline; filename="' + kunye.kind + '"');
    yanit.setHeader('Cache-Control', 'private, max-age=0, no-store');

    const akis = depo.akis(kunye.storage_key);
    akis.on('error', sonraki);
    akis.pipe(yanit);
  } catch (h) { sonraki(h); }
});

module.exports = yonlendirici;
