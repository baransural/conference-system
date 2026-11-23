const express = require('express');
const rateLimit = require('express-rate-limit');
const authController = require('../controllers/authController');
const { authenticate } = require('../middleware/auth');

const router = express.Router();

// Kaba kuvvet (brute-force) şifre denemelerine karşı: 15 dakikada IP başına 30 deneme.
// Testlerde devre dışıdır, aksi halde testler birbirini engeller.
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 30,
  standardHeaders: true,
  legacyHeaders: false,
  skip: () => process.env.NODE_ENV === 'test',
  message: { error: { message: 'Çok fazla deneme yaptınız. Lütfen daha sonra tekrar deneyin.' } },
});

router.post('/register', authLimiter, authController.register);
router.post('/login', authLimiter, authController.login);
router.get('/me', authenticate, authController.me);

module.exports = router;
