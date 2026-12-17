// Hakem: kendisine atanan bildiriler (GET /api/assignments yalnızca hakemin kendi atamalarını döner).
import { api } from '../api.js';
import { h, mount, pill, formatDateTime, pager, empty, spinner, toast } from '../ui.js';
import { REVIEW_OPEN } from '../constants.js';

export async function render({ root }) {
  const state = { page: 1, status: '' };
  const box = h('div', {});
  const statusEl = h('select', { 'aria-label': 'Durum', onchange: () => { state.status = statusEl.value; state.page = 1; load(); } },
    h('option', { value: '', text: 'Tümü' }), h('option', { value: 'Bekliyor', text: 'Bekleyenler' }), h('option', { value: 'Tamamlandı', text: 'Tamamlananlar' }));

  async function load() {
    try {
      mount(box, spinner());
      const res = await api('/assignments', { query: { ...state, limit: 10 } });
      if (!res.data.length) return mount(box, empty('Size atanmış bildiri bulunmuyor.'));
      mount(box,
        h('div', { class: 'table-wrap' }, h('table', {},
          h('thead', {}, h('tr', {}, ['Bildiri', 'Bildiri durumu', 'Atanma', 'Değerlendirme', 'İşlemler'].map((t) => h('th', { text: t })))),
          h('tbody', {}, res.data.map((a) => h('tr', {},
            h('td', {}, h('a', { class: 'title-link', href: `#/papers/${a.paperId}`, text: a.paperTitle })),
            h('td', {}, pill(a.paperStatus)),
            h('td', { text: formatDateTime(a.assignedAt) }),
            h('td', {}, pill(a.status)),
            h('td', {}, h('div', { class: 'actions' },
              h('a', { class: 'btn btn-secondary btn-sm', href: `#/papers/${a.paperId}`, text: 'İncele' }),
              REVIEW_OPEN.includes(a.paperStatus)
                ? (a.reviewId
                  ? h('a', { class: 'btn btn-primary btn-sm', href: `#/reviews/${a.reviewId}/edit`, text: 'Düzenle' })
                  : h('a', { class: 'btn btn-primary btn-sm', href: `#/reviews/new/${a.id}`, text: 'Değerlendir' }))
                : null))))))),
        pager(res.pagination, (page) => { state.page = page; load(); }));
    } catch (err) { toast(err.message, 'error'); }
  }

  mount(root,
    h('div', { class: 'page-head' }, h('div', {}, h('h1', { text: 'Atanan Bildiriler' }), h('p', { text: 'Yalnızca size atanan bildirileri değerlendirebilirsiniz.' }))),
    h('div', { class: 'card' }, h('div', { class: 'toolbar', style: 'grid-template-columns:240px' }, statusEl), box));
  await load();
}
