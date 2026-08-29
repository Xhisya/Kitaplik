'use strict';
/**
 * Göç (migration) çalıştırıcı.
 *   node src/db/migrate.js
 * migrations/ klasöründeki .sql dosyalarını ada göre sırayla uygular ve
 * uygulananları schema_migrations tablosunda tutar; ikinci çalıştırmada
 * aynı dosyayı tekrar uygulamaz.
 */
const fs = require('fs');
const path = require('path');
const { pool } = require('./pool');

async function calistir() {
  const dizin = path.join(__dirname, 'migrations');
  await pool.query(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      ad text PRIMARY KEY,
      uygulandi timestamptz NOT NULL DEFAULT now()
    )`);

  const uygulanan = new Set(
    (await pool.query('SELECT ad FROM schema_migrations')).rows.map((r) => r.ad)
  );

  const dosyalar = fs.readdirSync(dizin).filter((d) => d.endsWith('.sql')).sort();
  let sayac = 0;

  for (const dosya of dosyalar) {
    if (uygulanan.has(dosya)) continue;
    const sql = fs.readFileSync(path.join(dizin, dosya), 'utf8');
    const baglanti = await pool.connect();
    try {
      await baglanti.query('BEGIN');
      await baglanti.query(sql);
      await baglanti.query('INSERT INTO schema_migrations (ad) VALUES ($1)', [dosya]);
      await baglanti.query('COMMIT');
      console.log('[göç] uygulandı:', dosya);
      sayac++;
    } catch (h) {
      await baglanti.query('ROLLBACK');
      console.error('[göç] BAŞARISIZ:', dosya, '\n', h.message);
      process.exitCode = 1;
      baglanti.release();
      await pool.end();
      return;
    }
    baglanti.release();
  }

  console.log(sayac ? `[göç] ${sayac} dosya uygulandı.` : '[göç] Her şey güncel.');
  await pool.end();
}

calistir().catch((h) => {
  console.error('[göç] beklenmeyen hata:', h);
  process.exit(1);
});
