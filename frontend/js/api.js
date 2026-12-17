// REST API istemcisi. Tüm sayfalar sunucuyla yalnızca bu dosya üzerinden konuşur.
// JWT, localStorage'da saklanır ve her istekte "Authorization: Bearer <token>" olarak gönderilir.
const TOKEN_KEY = 'kbgs_token';

export const session = {
  get token() {
    try { return localStorage.getItem(TOKEN_KEY); } catch (e) { return null; }
  },
  set(token) {
    try { localStorage.setItem(TOKEN_KEY, token); } catch (e) { /* özel pencere vb. */ }
  },
  clear() {
    try { localStorage.removeItem(TOKEN_KEY); } catch (e) { /* yoksay */ }
  },
};

/** Sunucunun döndüğü hatayı (Türkçe mesajıyla) taşıyan hata sınıfı. */
export class ApiError extends Error {
  constructor(message, status, details) {
    super(message);
    this.status = status;
    this.details = details;
  }
}

function buildUrl(path, query) {
  const url = new URL(`/api${path}`, window.location.origin);
  for (const [key, value] of Object.entries(query || {})) {
    if (value !== undefined && value !== null && value !== '') url.searchParams.set(key, value);
  }
  return url;
}

/**
 * Tek istek fonksiyonu.
 *   api('/papers', { query: { page: 2 } })
 *   api('/papers', { method: 'POST', form: formData })   -> dosya yükleme (multipart)
 *   api('/auth/login', { method: 'POST', body: {...} })  -> JSON
 */
export async function api(path, { method = 'GET', body, form, query } = {}) {
  const headers = {};
  if (session.token) headers.Authorization = `Bearer ${session.token}`;
  let payload;
  if (form) {
    payload = form; // tarayıcı multipart sınırını (boundary) kendisi ayarlar
  } else if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
    payload = JSON.stringify(body);
  }

  let response;
  try {
    response = await fetch(buildUrl(path, query), { method, headers, body: payload });
  } catch (err) {
    throw new ApiError('Sunucuya ulaşılamıyor. Bağlantınızı kontrol edin.', 0);
  }

  // Oturum süresi dolduysa (giriş isteği hariç) kullanıcıyı giriş sayfasına gönder.
  if (response.status === 401 && !path.startsWith('/auth/login') && !path.startsWith('/auth/register')) {
    session.clear();
    window.location.href = '/pages/login.html?expired=1';
    throw new ApiError('Oturum süreniz doldu.', 401);
  }

  if (response.status === 204) return null;
  let data = null;
  try { data = await response.json(); } catch (e) { /* gövde yok */ }
  if (!response.ok) {
    const err = (data && data.error) || {};
    throw new ApiError(err.message || 'Beklenmeyen bir hata oluştu.', response.status, err.details);
  }
  // Cache-Aside izleme: sunucu "X-Cache: HIT|MISS|BYPASS" başlığı gönderir.
  if (data && typeof data === 'object') {
    const cacheHeader = response.headers.get('X-Cache');
    if (cacheHeader) Object.defineProperty(data, '_cache', { value: cacheHeader, enumerable: false });
  }
  return data;
}

/** PDF'i yetkili istekle indirir (token gerektiği için düz <a href> kullanılamaz). */
export async function downloadPdf(paperId, filename) {
  const response = await fetch(`/api/papers/${paperId}/file`, {
    headers: { Authorization: `Bearer ${session.token}` },
  });
  if (!response.ok) {
    let message = 'Dosya indirilemedi.';
    try { message = (await response.json()).error.message; } catch (e) { /* varsayılan */ }
    throw new ApiError(message, response.status);
  }
  const blob = await response.blob();
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename || 'bildiri.pdf';
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}
