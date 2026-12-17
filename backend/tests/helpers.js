// Testlerde ortak kullanılan yardımcılar.
// Testler GERÇEK uygulamayı (Express + MySQL test veritabanı + Redis) çalıştırır; hiçbir şey taklit (mock) edilmez.
process.env.NODE_ENV = 'test';
const request = require('supertest');
const bcrypt = require('bcrypt');
const fs = require('fs');
const app = require('../app');
const config = require('../config/env');
const { pool, query } = require('../config/db');
const userModel = require('../models/userModel');
const cache = require('../services/cacheService');

const PASSWORD = 'Test1234';

/** Tüm tabloları boşaltır (test veritabanında!). */
async function resetDb() {
  const conn = await pool.getConnection();
  try {
    await conn.query('SET FOREIGN_KEY_CHECKS = 0');
    for (const table of ['reviews', 'review_assignments', 'paper_authors', 'papers', 'conferences', 'reviewers', 'authors', 'users']) {
      await conn.query(`TRUNCATE TABLE ${table}`);
    }
    await conn.query('SET FOREIGN_KEY_CHECKS = 1');
  } finally {
    conn.release();
  }
}

/** Doğrudan veritabanına kullanıcı ekler ve { user, token } döner. */
async function createUser(role, name = `${role} kullanıcı`) {
  const email = `${role}-${Math.random().toString(36).slice(2, 8)}@test.local`;
  const passwordHash = await bcrypt.hash(PASSWORD, config.bcryptRounds);
  const id = await userModel.create({ fullName: name, email, passwordHash, role, institution: 'Test Üniv.' });
  const res = await request(app).post('/api/auth/login').send({ email, password: PASSWORD });
  return { user: res.body.user, token: res.body.token, email, id };
}

async function createConference(overrides = {}) {
  const c = { name: 'Test Konferansı 2099', startDate: '2099-06-01', endDate: '2099-06-03', deadline: '2099-03-01', ...overrides };
  const r = await query(
    'INSERT INTO conferences (name, description, location, start_date, end_date, submission_deadline) VALUES (?, ?, ?, ?, ?, ?)',
    [c.name, 'Açıklama', 'İstanbul', c.startDate, c.endDate, c.deadline]
  );
  return r.insertId;
}

const auth = (token) => ({ Authorization: `Bearer ${token}` });

/** Geçerli en küçük PDF (ilk baytlar "%PDF-"). */
const tinyPdf = () => Buffer.from('%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF');

const ABSTRACT = 'Bu çalışmada Türkçe metinlerin sınıflandırılması için derin öğrenme tabanlı bir yöntem önerilmektedir.';

/** Yazar adına bildiri oluşturur (multipart). withFile=false ise taslak kaydedilir. */
function postPaper(token, conferenceId, { title = 'Derin Öğrenme ile Sınıflandırma', withFile = true, submit = true, extra = {} } = {}) {
  let req = request(app).post('/api/papers').set(auth(token))
    .field('title', title).field('abstract', ABSTRACT).field('keywords', 'nlp, derin öğrenme')
    .field('conferenceId', String(conferenceId));
  if (submit) req = req.field('submit', 'true');
  for (const [k, v] of Object.entries(extra)) req = req.field(k, v);
  if (withFile) req = req.attach('file', tinyPdf(), { filename: 'bildiri.pdf', contentType: 'application/pdf' });
  return req;
}

/** Redis hazır olana kadar bekler (en fazla ~3 sn). */
async function waitForRedis() {
  cache.connect();
  for (let i = 0; i < 30 && !cache.isReady(); i++) await new Promise((r) => setTimeout(r, 100));
  return cache.isReady();
}

async function closeAll() {
  await cache.disconnect();
  await pool.end();
  fs.rmSync(config.upload.dir, { recursive: true, force: true });
}

module.exports = { app, request, resetDb, createUser, createConference, auth, postPaper, tinyPdf, waitForRedis, closeAll, cache, query, PASSWORD };
