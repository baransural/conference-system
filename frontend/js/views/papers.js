// Bildiri listesi: arama, filtreleme ve sayfalama SUNUCUDA yapılır (GET /api/papers?...).
// Her rol yalnızca görmeye yetkili olduğu bildirileri görür (yazar: kendi, hakem: atanan, admin: hepsi).
import { api } from '../api.js';
import { h, icon, mount, pill, formatDateTime, pager, spinner, empty, debounce, toast, confirmDialog } from '../ui.js';
import { STATUSES, EDITABLE, ASSIGNABLE } from '../constants.js';

export async function render({ root, query, user }) {
  const { data: conferences } = await api('/conferences');
  const filters = {
    search: query.search || '', author: query.author || '', conferenceId: query.conferenceId || '',
    status: query.status || '', dateFrom: query.dateFrom || '', dateTo: query.dateTo || '', page: 1,
  };
  const resultBox = h('div', {});

  const input = (name, type, placeholder) => h('input', { type, name, placeholder, value: filters[name], 'aria-label': placeholder });
  const searchEl = input('search', 'search', 'Başlıkta ara...');
  const authorEl = input('author', 'search', 'Yazar adı...');
  const confEl = h('select', { name: 'conferenceId', 'aria-label': 'Konferans' },
    h('option', { value: '', text: 'Tüm konferanslar' }), conferences.map((c) => h('option', { value: c.id, text: c.name })));
  confEl.value = filters.conferenceId;
  const statusEl = h('select', { name: 'status', 'aria-label': 'Durum' },
    h('option', { value: '', text: 'Tüm durumlar' }), STATUSES.map((s) => h('option', { value: s, text: s })));
  statusEl.value = filters.status;
  const fromEl = input('dateFrom', 'date', 'Başlangıç');
  const toEl = input('dateTo', 'date', 'Bitiş');

  async function load() {
    mount(resultBox, spinner());
    const res = await api('/papers', { query: { ...filters, limit: 10 } });
    if (!res.data.length) return mount(resultBox, empty('Kriterlere uyan bildiri bulunamadı.'));
    mount(resultBox,
      h('div', { class: 'table-wrap' }, h('table', {},
        h('thead', {}, h('tr', {}, ['Başlık', 'Yazarlar', 'Konferans', 'Durum', 'Tarih', 'İşlemler'].map((t) => h('th', { text: t })))),
        h('tbody', {}, res.data.map((p) => row(p))))),
      pager(res.pagination, (page) => { filters.page = page; load().catch((e) => toast(e.message, 'error')); }));
  }

  function row(p) {
    const isOwner = user.role === 'author' && p.ownerAuthorId === user.authorId;
    const actions = [h('a', { class: 'btn btn-secondary btn-sm', href: `#/papers/${p.id}`, text: 'Detay' })];
    if (isOwner && EDITABLE.includes(p.status)) actions.push(h('a', { class: 'btn btn-secondary btn-sm', href: `#/papers/${p.id}/edit`, text: 'Düzenle' }));
    if (user.role === 'admin' && ASSIGNABLE.includes(p.status)) actions.push(h('a', { class: 'btn btn-primary btn-sm', href: `#/assign/${p.id}`, text: 'Hakem Ata' }));
    if ((isOwner && p.status === 'Taslak') || user.role === 'admin') {
      actions.push(h('button', { class: 'btn btn-danger btn-sm', type: 'button', text: 'Sil', onclick: async () => {
        const ok = await confirmDialog(`"${p.title}" bildirisi kalıcı olarak silinecek.`, { title: 'Bildiriyi sil', confirmText: 'Sil', danger: true,
          onConfirm: () => api(`/papers/${p.id}`, { method: 'DELETE' }) });
        if (ok) { toast('Bildiri silindi.', 'success'); load(); }
      } }));
    }
    return h('tr', {},
      h('td', {}, h('a', { class: 'title-link', href: `#/papers/${p.id}`, text: p.title })),
      h('td', { text: p.authorNames || '-' }),
      h('td', { text: p.conferenceName }),
      h('td', {}, pill(p.status)),
      h('td', { text: formatDateTime(p.submittedAt || p.createdAt) }),
      h('td', {}, h('div', { class: 'actions' }, actions)));
  }

  const apply = () => {
    Object.assign(filters, { search: searchEl.value.trim(), author: authorEl.value.trim(), conferenceId: confEl.value,
      status: statusEl.value, dateFrom: fromEl.value, dateTo: toEl.value, page: 1 });
    load().catch((e) => toast(e.message, 'error'));
  };
  const applyDebounced = debounce(apply);
  searchEl.addEventListener('input', applyDebounced);
  authorEl.addEventListener('input', applyDebounced);
  [confEl, statusEl, fromEl, toEl].forEach((el) => el.addEventListener('change', apply));

  const clear = h('button', { class: 'btn btn-secondary', type: 'button', text: 'Temizle', onclick: () => {
    [searchEl, authorEl, confEl, statusEl, fromEl, toEl].forEach((el) => { el.value = ''; });
    apply();
  } });

  const title = { admin: 'Tüm Bildiriler', author: 'Bildirilerim', reviewer: 'Atanan Bildiriler' }[user.role];
  mount(root,
    h('div', { class: 'page-head' },
      h('div', {}, h('h1', { text: title }), h('p', { text: 'Başlık, yazar, konferans, durum ve tarihe göre filtreleyebilirsiniz.' })),
      user.role === 'author' ? h('a', { class: 'btn btn-primary', href: '#/papers/new' }, icon('plus'), 'Yeni Bildiri') : null),
    h('div', { class: 'card' },
      h('div', { class: 'toolbar' }, searchEl, authorEl, confEl, statusEl, fromEl, toEl, clear),
      resultBox));
  await load();
}
