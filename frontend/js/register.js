// Kayıt sayfası. İstemci doğrulaması kullanıcıya hızlı geri bildirim içindir;
// asıl doğrulama sunucuda yapılır (istemciye güvenilmez).
import { api, session } from './api.js';

const form = document.getElementById('register-form');
const alertBox = document.getElementById('alert');
const submit = document.getElementById('submit');

function showError(message) {
  alertBox.textContent = message;
  alertBox.classList.remove('hidden');
}

if (session.token) location.replace('/');

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  alertBox.classList.add('hidden');
  const fullName = form.fullName.value.trim();
  const email = form.email.value.trim();
  const institution = form.institution.value.trim();
  const password = form.password.value;

  if (fullName.length < 2) return showError('Ad soyad en az 2 karakter olmalıdır.');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) return showError('Geçerli bir e-posta adresi giriniz.');
  if (password.length < 8 || !/[A-Za-z]/.test(password) || !/\d/.test(password)) {
    return showError('Şifre en az 8 karakter olmalı ve en az bir harf ile bir rakam içermelidir.');
  }
  if (password !== form.password2.value) return showError('Şifreler eşleşmiyor.');

  submit.disabled = true;
  submit.textContent = 'Kayıt yapılıyor...';
  try {
    const { token } = await api('/auth/register', {
      method: 'POST',
      body: { fullName, email, password, institution },
    });
    session.set(token); // kayıttan sonra otomatik giriş
    location.replace('/');
  } catch (err) {
    showError(err.message);
    submit.disabled = false;
    submit.textContent = 'Kayıt Ol';
  }
});
