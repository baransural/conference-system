// Express uygulamasının kurulumu. Sunucuyu BAŞLATMAZ (bu server.js'in işi);
// böylece testlerde Supertest bu "app" nesnesini doğrudan kullanabilir.
const path = require('path');
const express = require('express');
const helmet = require('helmet');
const cors = require('cors');
const config = require('./config/env');
const routes = require('./routes');
const { notFound, errorHandler } = require('./middleware/errorHandler');

const app = express();

app.disable('x-powered-by'); // sunucu teknolojisini ifşa etme

// Güvenli HTTP başlıkları (helmet) + Content-Security-Policy:
// Sadece kendi sunucumuzdan script yüklenebilir -> enjekte edilmiş dış script çalışmaz (XSS savunması).
app.use(
  helmet({
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'"],
        styleSrc: ["'self'", "'unsafe-inline'"], // arayüzdeki satır içi stiller için
        imgSrc: ["'self'", 'data:'],
        objectSrc: ["'none'"],
        frameAncestors: ["'none'"],
      },
    },
  })
);

// CORS: yalnızca .env'de izin verilen kaynak API'ye tarayıcıdan erişebilir.
app.use(cors({ origin: config.corsOrigin }));

// JSON gövde sınırı: çok büyük isteklerle sunucunun şişirilmesini engeller.
app.use(express.json({ limit: '100kb' }));

// REST API
app.use('/api', routes);
app.use('/api', notFound); // tanımsız /api/... adresleri için JSON 404

// Frontend (statik dosyalar): http://localhost:3000 adresinde arayüz açılır.
app.use(express.static(path.join(__dirname, '..', 'frontend')));

app.use(errorHandler);

module.exports = app;
