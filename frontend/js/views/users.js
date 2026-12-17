// Kullanıcı yönetimi (sadece admin): listele/ara/filtrele, kullanıcı ekle, rol değiştir, sil.
// Herkese açık kayıt hep "Yazar" oluşturur; hakem ve yönetici rolünü yalnızca admin burada atar.
import { api } from '../api.js';
import { h, mount, rolePill, formatDate, pager, empty, spinner, debounce, toast, modal, confirmDialog, field } from '../ui.js';

const ROLE_OPTIONS = [['author', 'Yazar'], ['reviewer', 'Hakem'], ['admin', 'Yönetici']];

export async function render({ root, user }) {
  const state = { page: 1, search: '', role: '' };
  const box = h('div', {});

  async function load() {
    try {
      mount(box, spinner());
      const res = await api('/users', { query: { ...state, limit: 10 } });
      if (!res.data.length) return mount(box, empty('Kullanıcı bulunamadı.'));
      mount(box,
        h('div', { class: 'table-wrap' }, h('table', {},
          h('thead', {}, h('tr', {}, ['Ad soyad', 'E-posta', 'Kurum', 'Rol', 'Kayıt', 'İşlemler'].map((t) => h('th', { text: t })))),
          h('tbody', {}, res.data.map((u) => h('tr', {},
            h('td', {}, h('strong', { text: u.fullName })),
            h('td', { text: u.email }),
            h('td', { text: u.institution || '-' }),
            h('td', {}, rolePill(u.role)),
            h('td', { text: formatDate(u.createdAt) }),
            h('td', {}, h('div', { class: 'actions' },
              h('button', { class: 'btn btn-secondary btn-sm', type: 'button', text: 'Rolü Değiştir', disabled: u.id === user.id, onclick: () => changeRole(u) }),
              h('button', { class: 'btn btn-danger btn-sm', type: 'button', text: 'Sil', disabled: u.id === user.id, onclick: () => removeUser(u) })))))))),
        pager(res.pagination, (page) => { state.page = page; load(); }));
    } catch (err) { toast(err.message, 'error'); }
  }

  async function changeRole(u) {
    const select = h('select', {}, ROLE_OPTIONS.map(([v, l]) => h('option', { value: v, text: l })));
    select.value = u.role;
    const ok = await modal({ title: 'Rolü değiştir', confirmText: 'Kaydet',
      body: h('div', {}, h('p', { text: `${u.fullName} için yeni rolü seçin.` }), field('Rol', select, { id: 'u-role' })),
      onConfirm: () => api(`/users/${u.id}`, { method: 'PUT', body: { role: select.value } }) });
    if (ok) { toast('Rol güncellendi.', 'success'); load(); }
  }

  async function removeUser(u) {
    const ok = await confirmDialog(`${u.fullName} (${u.email}) kalıcı olarak silinecek. Bildirisi olan yazarlar silinemez.`,
      { title: 'Kullanıcıyı sil', confirmText: 'Sil', danger: true, onConfirm: () => api(`/users/${u.id}`, { method: 'DELETE' }) });
    if (ok) { toast('Kullanıcı silindi.', 'success'); load(); }
  }

  async function addUser() {
    const name = h('input', { type: 'text', required: true });
    const mail = h('input', { type: 'email', required: true });
    const inst = h('input', { type: 'text' });
    const pass = h('input', { type: 'password', autocomplete: 'new-password' });
    const role = h('select', {}, ROLE_OPTIONS.map(([v, l]) => h('option', { value: v, text: l })));
    const ok = await modal({ title: 'Kullanıcı ekle', confirmText: 'Ekle',
      body: h('div', {}, field('Ad soyad', name, { id: 'n-name' }), field('E-posta', mail, { id: 'n-mail' }), field('Kurum (isteğe bağlı)', inst, { id: 'n-inst' }),
        field('Geçici şifre', pass, { id: 'n-pass', hint: 'En az 8 karakter, harf ve rakam içermeli.' }), field('Rol', role, { id: 'n-role' })),
      onConfirm: async () => {
        // Önce hesap oluşturulur (her zaman yazar), sonra seçilen rol atanır.
        const { user: created } = await api('/auth/register', { method: 'POST', body: { fullName: name.value, email: mail.value, password: pass.value, institution: inst.value } });
        if (role.value !== 'author') await api(`/users/${created.id}`, { method: 'PUT', body: { role: role.value } });
      } });
    if (ok) { toast('Kullanıcı eklendi.', 'success'); load(); }
  }

  const searchEl = h('input', { type: 'search', placeholder: 'Ad veya e-posta ara...', 'aria-label': 'Ara' });
  searchEl.addEventListener('input', debounce(() => { state.search = searchEl.value.trim(); state.page = 1; load(); }));
  const roleEl = h('select', { 'aria-label': 'Rol', onchange: () => { state.role = roleEl.value; state.page = 1; load(); } },
    h('option', { value: '', text: 'Tüm roller' }), ROLE_OPTIONS.map(([v, l]) => h('option', { value: v, text: l })));

  mount(root,
    h('div', { class: 'page-head' }, h('div', {}, h('h1', { text: 'Kullanıcı Yönetimi' }), h('p', { text: 'Kullanıcıları görüntüleyin, rollerini yönetin.' })),
      h('button', { class: 'btn btn-primary', type: 'button', text: '+ Kullanıcı Ekle', onclick: addUser })),
    h('div', { class: 'card' }, h('div', { class: 'toolbar', style: 'grid-template-columns:2fr 1fr' }, searchEl, roleEl), box));
  await load();
}
