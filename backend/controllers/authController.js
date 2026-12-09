// Auth endpoint'lerinin HTTP katmanı: isteği alır, servisi çağırır, yanıtı döner.
// İş mantığı services/authService.js içindedir.
const authService = require('../services/authService');
const cache = require('../services/cacheService');

// POST /api/auth/register -> 201
async function register(req, res, next) {
  try {
    const result = await authService.register(req.body || {});
    await cache.invalidate('dashboard:'); // admin panelindeki kullanıcı sayısı değişti
    res.status(201).json(result);
  } catch (err) {
    next(err);
  }
}

// POST /api/auth/login -> 200
async function login(req, res, next) {
  try {
    const result = await authService.login(req.body || {});
    res.status(200).json(result);
  } catch (err) {
    next(err);
  }
}

// GET /api/auth/me -> 200 (authenticate middleware'i req.user'ı zaten doldurdu)
function me(req, res) {
  res.status(200).json({ user: req.user });
}

module.exports = { register, login, me };
