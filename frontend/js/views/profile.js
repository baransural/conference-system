// Profil sayfası: bilgileri güncelle ve şifre değiştir (PUT /api/users/:id).
import { api } from '../api.js';
import { h, mount, field, toast, withBusy, rolePill, formatDate } from '../ui.js';

export async function render({ root, user }) {
  const name = h('input', { type: 'text', value: user.fullName });
  const inst = h('input', { type: 'text', value: user.institution || '' });
  const alertInfo = h('div', { class: 'form-alert error hidden', role: 'alert' });
  const saveInfo = h('button', { class: 'btn btn-primary', type: 'button', text: 'Bilgileri Kaydet', onclick: async () => {
    alertInfo.classList.add('hidden');
    if (name.value.trim().length < 2) { alertInfo.textContent = 'Ad soyad en az 2 karakter olmalıdır.'; return alertInfo.classList.remove('hidden'); }
    await withBusy(saveInfo, async () => {
      try {
        await api(`/users/${user.id}`, { method: 'PUT', body: { fullName: name.value, institution: inst.value } });
        toast('Profil güncellendi.', 'success');
        setTimeout(() => location.reload(), 600); // üst çubuktaki ad da güncellensin
      } catch (err) { alertInfo.textContent = err.message; alertInfo.classList.remove('hidden'); }
    });
  } });

  const current = h('input', { type: 'password', autocomplete: 'current-password' });
  const next = h('input', { type: 'password', autocomplete: 'new-password' });
  const next2 = h('input', { type: 'password', autocomplete: 'new-password' });
  const alertPass = h('div', { class: 'form-alert error hidden', role: 'alert' });
  const savePass = h('button', { class: 'btn btn-primary', type: 'button', text: 'Şifreyi Değiştir', onclick: async () => {
    alertPass.classList.add('hidden');
    const fail = (m) => { alertPass.textContent = m; alertPass.classList.remove('hidden'); };
    if (!current.value) return fail('Mevcut şifrenizi giriniz.');
    if (next.value.length < 8 || !/[A-Za-z]/.test(next.value) || !/\d/.test(next.value)) return fail('Yeni şifre en az 8 karakter olmalı ve harf ile rakam içermelidir.');
    if (next.value !== next2.value) return fail('Yeni şifreler eşleşmiyor.');
    await withBusy(savePass, async () => {
      try {
        await api(`/users/${user.id}`, { method: 'PUT', body: { currentPassword: current.value, newPassword: next.value } });
        toast('Şifreniz değiştirildi.', 'success');
        current.value = next.value = next2.value = '';
      } catch (err) { fail(err.message); }
    });
  } });

  mount(root,
    h('div', { class: 'page-head' }, h('div', {}, h('h1', { text: 'Profilim' }), h('p', { text: 'Hesap bilgilerinizi yönetin.' }))),
    h('div', { class: 'grid-2' },
      h('div', { class: 'card' }, h('h2', { text: 'Hesap Bilgileri' }), alertInfo,
        h('dl', { class: 'kv', style: 'margin-bottom:1rem' },
          h('dt', { text: 'E-posta' }), h('dd', { text: user.email }),
          h('dt', { text: 'Rol' }), h('dd', {}, rolePill(user.role)),
          h('dt', { text: 'Üyelik' }), h('dd', { text: formatDate(user.createdAt) })),
        field('Ad soyad', name, { id: 'p-name' }), field('Kurum', inst, { id: 'p-inst' }), saveInfo),
      h('div', { class: 'card' }, h('h2', { text: 'Şifre Değiştir' }), alertPass,
        field('Mevcut şifre', current, { id: 'p-cur' }), field('Yeni şifre', next, { id: 'p-new', hint: 'En az 8 karakter, harf ve rakam içermeli.' }),
        field('Yeni şifre (tekrar)', next2, { id: 'p-new2' }), savePass)));
}
