// Giriş noktası: veritabanı bağlantısını kontrol eder ve HTTP sunucusunu başlatır.
// Çalıştırmak için: npm start
const config = require('./config/env');
const { pool } = require('./config/db');
const app = require('./app');
const cache = require('./services/cacheService');

async function start() {
  try {
    // Açılışta veritabanına ulaşılabildiğinden emin ol; yoksa anlaşılır bir mesajla çık.
    await pool.query('SELECT 1');
    console.log('[MySQL] Bağlantı başarılı.');
  } catch (err) {
    console.error('[MySQL] Bağlanılamadı. .env ayarlarını ve MySQL servisini kontrol edin.');
    console.error(`        Neden: ${err.code || err.message}`);
    process.exit(1);
  }

  // Redis'e bağlan. Bağlanamazsa uygulama MySQL ile çalışmaya devam eder (Cache-Aside'ın güvencesi).
  cache.connect();

  app.listen(config.port, () => {
    console.log(`[Sunucu] http://localhost:${config.port} adresinde çalışıyor.`);
  });
}

start();
