// Sunucu tarafı veri doğrulama ve temizleme yardımcıları.
// İstemciden (tarayıcıdan) gelen HİÇBİR veriye güvenilmez; her alan burada kontrol edilir.
const ApiError = require('./ApiError');

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

/**
 * XSS önlemi (1. katman): HTML etiketlerini ve kontrol karakterlerini temizler.
 * 2. katman: frontend, veriyi ekrana basarken innerHTML yerine textContent kullanır.
 */
function cleanText(value) {
  if (typeof value !== 'string') return '';
  return value
    .replace(/<[^>]*>/g, '')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '')
    .trim();
}

/** Zorunlu / opsiyonel metin alanı doğrular ve temizlenmiş halini döner. */
function text(value, label, { min = 1, max = 255, required = true } = {}) {
  const cleaned = cleanText(value);
  if (!cleaned) {
    if (required) throw new ApiError(400, `${label} zorunludur.`, { field: label });
    return null;
  }
  if (cleaned.length < min) {
    throw new ApiError(400, `${label} en az ${min} karakter olmalıdır.`, { field: label });
  }
  if (cleaned.length > max) {
    throw new ApiError(400, `${label} en fazla ${max} karakter olabilir.`, { field: label });
  }
  return cleaned;
}

function email(value) {
  const cleaned = cleanText(value).toLowerCase();
  if (!EMAIL_RE.test(cleaned) || cleaned.length > 190) {
    throw new ApiError(400, 'Geçerli bir e-posta adresi giriniz.', { field: 'email' });
  }
  return cleaned;
}

/** En az 8 karakter, en az bir harf ve bir rakam. bcrypt 72 bayt sınırı nedeniyle üst sınır 72. */
function password(value) {
  if (typeof value !== 'string' || value.length < 8 || value.length > 72) {
    throw new ApiError(400, 'Şifre 8-72 karakter arasında olmalıdır.', { field: 'password' });
  }
  if (!/[A-Za-z]/.test(value) || !/\d/.test(value)) {
    throw new ApiError(400, 'Şifre en az bir harf ve bir rakam içermelidir.', { field: 'password' });
  }
  return value;
}

/** URL'den veya gövdeden gelen id değerini pozitif tam sayıya çevirir. */
function id(value, label = 'id') {
  const n = Number(value);
  if (!Number.isInteger(n) || n <= 0) {
    throw new ApiError(400, `Geçersiz ${label}.`, { field: label });
  }
  return n;
}

/** Listelerde sayfalama parametrelerini güvenli sınırlar içinde tutar. */
function pagination(query, { defaultLimit = 10, maxLimit = 50 } = {}) {
  const page = Math.max(parseInt(query.page, 10) || 1, 1);
  const limit = Math.min(Math.max(parseInt(query.limit, 10) || defaultLimit, 1), maxLimit);
  return { page, limit, offset: (page - 1) * limit };
}

/** Değerin izin verilen listede olup olmadığını kontrol eder (rol, durum vb.). */
function oneOf(value, allowed, label) {
  if (!allowed.includes(value)) {
    throw new ApiError(400, `${label} şu değerlerden biri olmalıdır: ${allowed.join(', ')}.`, {
      field: label,
    });
  }
  return value;
}


/** "YYYY-MM-DD" biçiminde ve gerçekten var olan bir tarih mi? (örn. 2027-02-30 geçersiz) */
function date(value, label, { required = true } = {}) {
  if (value === undefined || value === null || value === '') {
    if (required) throw new ApiError(400, `${label} zorunludur.`, { field: label });
    return null;
  }
  const str = String(value);
  const d = new Date(`${str}T00:00:00Z`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(str) || Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== str) {
    throw new ApiError(400, `${label} YYYY-AA-GG biçiminde geçerli bir tarih olmalıdır.`, { field: label });
  }
  return str;
}

/** Form alanlarından gelen "true"/"false" metnini boolean'a çevirir. */
function bool(value) {
  return value === true || value === 'true' || value === '1' || value === 'on';
}

/** 1-10 arası tam sayı puan (değerlendirme kriterleri). */
function score(value, label) {
  const n = Number(value);
  if (value === '' || value === null || value === undefined || !Number.isInteger(n) || n < 1 || n > 10) {
    throw new ApiError(400, `${label} 1 ile 10 arasında bir tam sayı olmalıdır.`, { field: label });
  }
  return n;
}

module.exports = { cleanText, text, email, password, id, pagination, oneOf, date, bool, score };
