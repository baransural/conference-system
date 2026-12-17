// Test veritabanını (varsayılan: conference_system_test) oluşturur ve şemayı yükler.
// "npm test" öncesinde otomatik çalışır (package.json -> pretest).
// Gerçek veritabanınıza DOKUNMAZ: şemadaki veritabanı adı test adıyla değiştirilir.
process.env.NODE_ENV = 'test';
const fs = require('fs');
const path = require('path');
const mysql = require('mysql2/promise');
const config = require('../config/env');

(async () => {
  const schema = fs
    .readFileSync(path.join(__dirname, '..', '..', 'database', 'schema.sql'), 'utf8')
    .replace(/\bconference_system\b/g, config.db.database);

  const conn = await mysql.createConnection({
    host: config.db.host,
    port: config.db.port,
    user: config.db.user,
    password: config.db.password,
    multipleStatements: true,
    charset: 'utf8mb4',
  });
  await conn.query(schema);
  await conn.end();
  console.log(`[Test DB] "${config.db.database}" hazır.`);
})().catch((err) => {
  console.error(`[Test DB] Kurulamadı: ${err.message}`);
  console.error('          MySQL çalışıyor mu? .env içindeki DB_USER/DB_PASSWORD doğru mu?');
  process.exit(1);
});
