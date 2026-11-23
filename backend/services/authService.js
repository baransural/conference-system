// Kimlik doğrulama iş mantığı: kayıt, giriş, JWT üretimi.
//
// JWT AKIŞI (sözlü anlatım için):
//   1. Kullanıcı e-posta + şifre ile /api/auth/login'e gelir.
//   2. Şifre, bcrypt ile veritabanındaki hash'e karşı doğrulanır.
//   3. Doğruysa sunucu, JWT_SECRET ile İMZALANMIŞ bir token üretir (içinde kullanıcı id'si var).
//   4. Tarayıcı bu token'ı saklar ve her istekte "Authorization: Bearer <token>" gönderir.
//   5. middleware/auth.js token'ın imzasını ve süresini doğrular -> kullanıcı kimliği belli olur.
//   Token imzalı olduğu için içeriği değiştirilirse doğrulama başarısız olur.
const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');
const config = require('../config/env');
const userModel = require('../models/userModel');
const ApiError = require('../utils/ApiError');
const v = require('../utils/validators');

// Kullanıcı bulunamadığında da bir bcrypt karşılaştırması yaparız; böylece
// "böyle bir e-posta var mı?" bilgisi yanıt süresinden sızdırılamaz (timing attack).
const DUMMY_HASH = bcrypt.hashSync('zamanlama-saldirisi-korumasi', config.bcryptRounds);

function signToken(user) {
  return jwt.sign({ role: user.role }, config.jwt.secret, {
    subject: String(user.id), // standart "sub" alanı: token kime ait
    expiresIn: config.jwt.expiresIn,
    algorithm: 'HS256',
  });
}

/**
 * Herkese açık kayıt: rol HER ZAMAN 'author' olur.
 * Kullanıcının kendi kendine admin/hakem olması engellenir; rolü sadece admin değiştirebilir.
 */
async function register(body) {
  const fullName = v.text(body.fullName, 'Ad soyad', { min: 2, max: 120 });
  const email = v.email(body.email);
  const password = v.password(body.password);
  const institution = v.text(body.institution, 'Kurum', { max: 190, required: false });

  const passwordHash = await bcrypt.hash(password, config.bcryptRounds);
  // E-posta tekrarı, UNIQUE kısıtından gelen ER_DUP_ENTRY hatasıyla yakalanır (errorHandler -> 409).
  const id = await userModel.create({ fullName, email, passwordHash, role: 'author', institution });

  const user = await userModel.findById(id);
  return { user, token: signToken(user) };
}

async function login(body) {
  const email = v.email(body.email);
  if (typeof body.password !== 'string' || !body.password) {
    throw new ApiError(400, 'Şifre zorunludur.', { field: 'password' });
  }

  const found = await userModel.findByEmailWithHash(email);
  const match = await bcrypt.compare(body.password, found ? found.passwordHash : DUMMY_HASH);

  // Hangisinin yanlış olduğunu belli etmeyen tek bir mesaj kullanıyoruz.
  if (!found || !match) throw new ApiError(401, 'E-posta veya şifre hatalı.');

  const user = await userModel.findById(found.id);
  return { user, token: signToken(user) };
}

module.exports = { register, login, signToken };
