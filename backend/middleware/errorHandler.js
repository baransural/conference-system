// Merkezi hata yönetimi. Tüm hatalar buradan geçer ve kullanıcıya TEK biçimde döner:
//   { "error": { "message": "...", "details": {...} } }
//
// Güvenlik: beklenmeyen hataların (SQL hatası, stack trace vb.) ayrıntısı
// kullanıcıya gösterilmez, sadece sunucu loguna yazılır.
const ApiError = require('../utils/ApiError');

function notFound(req, res, next) {
  next(new ApiError(404, 'İstenen kaynak bulunamadı.'));
}

// eslint-disable-next-line no-unused-vars
function errorHandler(err, req, res, next) {
  let status = 500;
  let message = 'Sunucuda beklenmeyen bir hata oluştu.';
  let details;

  if (err instanceof ApiError) {
    ({ status, message, details } = err);
  } else if (err.type === 'entity.parse.failed') {
    status = 400;
    message = 'Gönderilen JSON biçimi hatalı.';
  } else if (err.type === 'entity.too.large') {
    status = 413;
    message = 'Gönderilen veri çok büyük.';
  } else if (err.code === 'ER_DUP_ENTRY') {
    // UNIQUE kısıtı ihlali (örn. aynı e-posta ile ikinci kayıt)
    status = 409;
    message = 'Bu kayıt zaten mevcut.';
    if (/uq_users_email/.test(err.message)) message = 'Bu e-posta adresi zaten kayıtlı.';
    if (/uq_assignment/.test(err.message)) message = 'Bu hakem bu bildiriye zaten atanmış.';
    if (/uq_review_assignment/.test(err.message)) message = 'Bu atama için zaten bir değerlendirme yapılmış.';
  } else if (err.code === 'ER_ROW_IS_REFERENCED_2') {
    // Başka tabloların bağlı olduğu kayıt silinmeye çalışıldı (FOREIGN KEY RESTRICT)
    status = 409;
    message = 'Bu kayda bağlı başka kayıtlar olduğu için işlem yapılamadı.';
  } else if (err.code === 'ER_NO_REFERENCED_ROW_2') {
    status = 400;
    message = 'Bağlı olunan kayıt (konferans, yazar vb.) bulunamadı.';
  }

  if (status >= 500 && process.env.NODE_ENV !== 'test') {
    console.error('[HATA]', err); // ayrıntı sadece sunucu logunda
  }

  res.status(status).json({ error: { message, ...(details ? { details } : {}) } });
}

module.exports = { notFound, errorHandler };
