// Giriş sayfası: formu doğrular, /api/auth/login'e gönderir, token'ı saklar.
import { api, session } from './api.js';

const form = document.getElementById('login-form');
const alertBox = document.getElementById('alert');
const submit = document.getElementById('submit');

function showError(message) {
  alertBox.textContent = message;
  alertBox.classList.remove('hidden');
}

if (new URLSearchParams(location.search).get('expired')) {
  showError('Oturum süreniz doldu. Lütfen tekrar giriş yapın.');
}
if (session.token) location.replace('/'); // zaten girişliyse uygulamaya

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  alertBox.classList.add('hidden');
  const email = form.email.value.trim();
  const password = form.password.value;
  if (!email || !password) return showError('E-posta ve şifre zorunludur.');

  submit.disabled = true;
  submit.textContent = 'Giriş yapılıyor...';
  try {
    const { token } = await api('/auth/login', { method: 'POST', body: { email, password } });
    session.set(token);
    location.replace('/');
  } catch (err) {
    showError(err.message);
    submit.disabled = false;
    submit.textContent = 'Giriş Yap';
  }
});
