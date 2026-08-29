'use strict';
/**
 * PostgreSQL bağlantı havuzu.
 * Sorgular her zaman parametreli çalışır ($1, $2 …) — dizge birleştirmeyle
 * SQL kurulmaz, böylece SQL enjeksiyonuna yer kalmaz.
 */
const { Pool } = require('pg');
const config = require('../config');

const pool = new Pool({
  connectionString: config.db.url,
  max: 10,
  idleTimeoutMillis: 30000,
  /* Barındırılan Postgres (Neon, Supabase, Render…) TLS ister. */
  ssl: /\bsslmode=require\b/.test(config.db.url) ? { rejectUnauthorized: false } : undefined
});

pool.on('error', (h) => {
  console.error('[db] havuz hatası:', h.message);
});

/** Tek sorgu. */
function sorgu(metin, degerler) {
  return pool.query(metin, degerler);
}

/** İşlem (transaction) — geri alma dahil. */
async function islem(isf) {
  const baglanti = await pool.connect();
  try {
    await baglanti.query('BEGIN');
    const sonuc = await isf(baglanti);
    await baglanti.query('COMMIT');
    return sonuc;
  } catch (h) {
    try { await baglanti.query('ROLLBACK'); } catch (x) { /* yoksay */ }
    throw h;
  } finally {
    baglanti.release();
  }
}

module.exports = { pool, sorgu, islem };
