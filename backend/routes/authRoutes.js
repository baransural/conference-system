const express = require('express');
const rateLimit = require('express-rate-limit');
const authController = require('../controllers/authController');
const { authenticate } = require('../middleware/auth');

const router = express.Router();

// Kaba kuvvet (brute-force) şifre denemelerine karşı koruma.
//   login    : 15 dakikada IP başına 20 BAŞARISIZ deneme. Başarılı girişler sayılmaz;
//              böylece normal kullanıcı (ya da sunumda rol değiştiren siz) engellenmez.
//   register : 15 dakikada IP başına 30 kayıt.
// Testlerde devre dışıdır, aksi halde testler birbirini engeller.
const limiterOptions = {
  windowMs: 15 * 60 * 1000,
  standardHeaders: true,
  legacyHeaders: false,
  skip: () => process.env.NODE_ENV === 'test',
  message: { error: { message: 'Çok fazla deneme yaptınız. Lütfen daha sonra tekrar deneyin.' } },
};
const loginLimiter = rateLimit({ ...limiterOptions, max: 20, skipSuccessfulRequests: true });
const registerLimiter = rateLimit({ ...limiterOptions, max: 30 });

router.post('/register', registerLimiter, authController.register);
router.post('/login', loginLimiter, authController.login);
router.get('/me', authenticate, authController.me);

module.exports = router;
