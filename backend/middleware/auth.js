// JWT doğrulama ve rol bazlı yetkilendirme middleware'leri.
//
//   authenticate : "Sen kimsin?"  -> token'ı doğrular, req.user'ı doldurur (401 döner)
//   authorize    : "Buna yetkin var mı?" -> rolü kontrol eder (403 döner)
//
// Kullanım (route dosyalarında):
//   router.get('/users', authenticate, authorize('admin'), controller.list);
const jwt = require('jsonwebtoken');
const config = require('../config/env');
const userModel = require('../models/userModel');
const ApiError = require('../utils/ApiError');

async function authenticate(req, res, next) {
  try {
    // 1) Header'dan token'ı al: "Authorization: Bearer <token>"
    const [scheme, token] = (req.headers.authorization || '').split(' ');
    if (scheme !== 'Bearer' || !token) {
      throw new ApiError(401, 'Kimlik doğrulama gerekli. Lütfen giriş yapın.');
    }

    // 2) İmza ve süre kontrolü. Sahte/değiştirilmiş/süresi dolmuş token burada düşer.
    let payload;
    try {
      payload = jwt.verify(token, config.jwt.secret, { algorithms: ['HS256'] });
    } catch (err) {
      const msg =
        err.name === 'TokenExpiredError'
          ? 'Oturum süreniz doldu. Lütfen tekrar giriş yapın.'
          : 'Geçersiz kimlik bilgisi.';
      throw new ApiError(401, msg);
    }

    // 3) Kullanıcıyı veritabanından yükle. Rol token'dan DEĞİL veritabanından okunur;
    //    böylece admin bir rolü değiştirdiğinde veya kullanıcıyı sildiğinde etki anında olur.
    const user = await userModel.findById(Number(payload.sub));
    if (!user) throw new ApiError(401, 'Bu hesap artık mevcut değil.');

    req.user = user; // sonraki middleware ve controller'lar buradan okur
    next();
  } catch (err) {
    next(err);
  }
}

/** İzin verilen rollerden biri değilse 403 döner. authenticate'ten SONRA kullanılmalıdır. */
function authorize(...allowedRoles) {
  return (req, res, next) => {
    if (!req.user) return next(new ApiError(401, 'Kimlik doğrulama gerekli.'));
    if (!allowedRoles.includes(req.user.role)) {
      return next(new ApiError(403, 'Bu işlem için yetkiniz yok.'));
    }
    next();
  };
}

module.exports = { authenticate, authorize };
