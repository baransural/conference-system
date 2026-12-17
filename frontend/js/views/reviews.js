// Değerlendirme listesi. Hakem: kendi tamamladıkları. Admin: sistemdeki tüm değerlendirmeler (hakem adıyla).
import { api } from '../api.js';
import { h, mount, pill, formatDateTime, pager, empty, spinner, toast } from '../ui.js';
import { REVIEW_OPEN } from '../constants.js';

export async function render({ root, user }) {
  const state = { page: 1 };
  const box = h('div', {});
  const isAdmin = user.role === 'admin';

  async function load() {
    try {
      mount(box, spinner());
      const res = await api('/reviews', { query: { ...state, limit: 10 } });
      if (!res.data.length) return mount(box, empty('Henüz değerlendirme yok.'));
      const headers = ['Bildiri', ...(isAdmin ? ['Hakem'] : []), 'Puanlar (Öz/Kat/Yön/Yaz/Gen)', 'Karar', 'Tarih', ''];
      mount(box,
        h('div', { class: 'table-wrap' }, h('table', {},
          h('thead', {}, h('tr', {}, headers.map((t) => h('th', { text: t })))),
          h('tbody', {}, res.data.map((r) => h('tr', {},
            h('td', {}, h('a', { class: 'title-link', href: `#/papers/${r.paperId}`, text: r.paperTitle })),
            isAdmin ? h('td', { text: r.reviewerName }) : null,
            h('td', { text: [r.originality, r.contribution, r.methodology, r.writing, r.overall].join(' / ') }),
            h('td', {}, pill(r.decision)),
            h('td', { text: formatDateTime(r.createdAt) }),
            h('td', {}, !isAdmin && REVIEW_OPEN.includes(r.paperStatus)
              ? h('a', { class: 'btn btn-secondary btn-sm', href: `#/reviews/${r.id}/edit`, text: 'Düzenle' })
              : h('a', { class: 'btn btn-secondary btn-sm', href: `#/papers/${r.paperId}`, text: 'Bildiri' }))))))),
        pager(res.pagination, (page) => { state.page = page; load(); }));
    } catch (err) { toast(err.message, 'error'); }
  }

  mount(root,
    h('div', { class: 'page-head' }, h('div', {}, h('h1', { text: isAdmin ? 'Tüm Değerlendirmeler' : 'Değerlendirmelerim' }),
      h('p', { text: isAdmin ? 'Hakemlerin verdiği puan ve kararlar.' : 'Tamamladığınız değerlendirmeler.' }))),
    h('div', { class: 'card' }, box));
  await load();
}
