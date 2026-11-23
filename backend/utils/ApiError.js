// Uygulamanın bilinçli olarak fırlattığı hatalar (400, 401, 403, 404, 409 ...).
// errorHandler middleware'i bu sınıfı tanır ve kullanıcıya güvenle gösterilebilecek
// bir mesaj döner. Diğer (beklenmeyen) hatalar ise 500 olarak gizlenir.
class ApiError extends Error {
  constructor(status, message, details) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.details = details; // örn. hangi alanın hatalı olduğu
  }
}

module.exports = ApiError;
