// Ortam değişkenlerini tek bir yerden okuyup doğrulayan modül.
// dotenv, proje kökündeki .env dosyasını okur (gizli bilgiler Git'te tutulmaz).
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '..', '.env') });

const isTest = process.env.NODE_ENV === 'test';

const config = {
  port: parseInt(process.env.PORT, 10) || 3000,
  nodeEnv: process.env.NODE_ENV || 'development',
  corsOrigin: process.env.CORS_ORIGIN || 'http://localhost:3000',

  db: {
    host: process.env.DB_HOST || 'localhost',
    port: parseInt(process.env.DB_PORT, 10) || 3306,
    user: process.env.DB_USER || 'root',
    password: process.env.DB_PASSWORD || '',
    database: process.env.DB_NAME || 'conference_system',
  },

  jwt: {
    secret: process.env.JWT_SECRET,
    expiresIn: process.env.JWT_EXPIRES_IN || '8h',
  },

  bcryptRounds: parseInt(process.env.BCRYPT_ROUNDS, 10) || 10,

  redis: {
    enabled: process.env.REDIS_ENABLED !== 'false',
    url: process.env.REDIS_URL || 'redis://localhost:6379',
    ttl: parseInt(process.env.CACHE_TTL_SECONDS, 10) || 60,
  },

  upload: {
    maxFileSizeBytes: (parseInt(process.env.MAX_FILE_SIZE_MB, 10) || 10) * 1024 * 1024,
    dir: path.join(__dirname, '..', 'uploads'),
  },
};

// JWT anahtarı olmadan sunucu başlatılmamalı: güvenlik açığı oluşur.
if (!config.jwt.secret && !isTest) {
  throw new Error('JWT_SECRET tanımlı değil. .env dosyanızı kontrol edin.');
}
if (isTest && !config.jwt.secret) {
  config.jwt.secret = 'test-secret-key-sadece-testler-icin-kullanilir';
}

module.exports = config;
