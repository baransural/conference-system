// Hakem Atama sayfası (sadece admin): bildiri seç -> mevcut atamaları gör -> hakem ata / atamayı kaldır.
// Sunucu kuralları: aynı hakem aynı bildiriye 2 kez atanamaz, hakem kendi bildirisine atanamaz,
// değerlendirmesi yapılmış atama kaldırılamaz.
import { api } from '../api.js';
import { h, mount, pill, formatDateTime, empty, toast, confirmDialog, field, withBusy } from '../ui.js';
import { ASSIGNABLE } from '../constants.js';

export async function render({ root, params, user, navigate }) {
  const [{ data: papers }, { data: reviewers }] = await Promise.all([
    api('/papers', { query: { limit: 50 } }),
    api('/users', { query: { role: 'reviewer', limit: 50 } }),
  ]);
  const candidates = papers.filter((p) => ASSIGNABLE.includes(p.status));
  const selectedId = params.paperId ? Number(params.paperId) : null;
  if (selectedId && !candidates.some((p) => p.id === selectedId)) {
    const { paper } = await api(`/papers/${selectedId}`);
    candidates.unshift(paper);
  }

  const paperSelect = h('select', { 'aria-label': 'Bildiri seçin', onchange: () => navigate(paperSelect.value ? `/assign/${paperSelect.value}` : '/assign') },
    h('option', { value: '', text: 'Bildiri seçin...' }),
    candidates.map((p) => h('option', { value: p.id, text: `${p.title} — ${p.status}` })));
  paperSelect.value = selectedId || '';

  const body = [];
  if (!candidates.length) {
    body.push(h('div', { class: 'card' }, empty('Hakem atanabilecek bildiri yok. Yazarların bildiri göndermesini bekleyin.')));
  } else if (selectedId) {
    const paper = candidates.find((p) => p.id === selectedId);
    const { data: assigned } = await api('/assignments', { query: { paperId: selectedId, limit: 50 } });
    const assignedIds = new Set(assigned.map((a) => a.reviewerId));
    const available = reviewers.filter((r) => !assignedIds.has(r.reviewerId));

    const reviewerSelect = h('select', { 'aria-label': 'Hakem' },
      h('option', { value: '', text: 'Hakem seçin...' }),
      available.map((r) => h('option', { value: r.reviewerId, text: `${r.fullName}${r.institution ? ` (${r.institution})` : ''}` })));
    const assignBtn = h('button', { class: 'btn btn-primary', type: 'button', text: 'Hakemi Ata', onclick: async () => {
      if (!reviewerSelect.value) return toast('Lütfen bir hakem seçin.', 'error');
      await withBusy(assignBtn, async () => {
        try {
          await api('/assignments', { method: 'POST', body: { paperId: selectedId, reviewerId: Number(reviewerSelect.value) } });
          toast('Hakem atandı.', 'success');
          render({ root, params, user, navigate });
        } catch (err) { toast(err.message, 'error'); }
      });
    } });

    body.push(
      h('div', { class: 'card' },
        h('div', { class: 'card-title' }, h('h2', { text: paper.title }), pill(paper.status)),
        h('p', { class: 'muted', text: `${paper.authorNames || ''} · ${paper.conferenceName}` }),
        h('a', { class: 'btn btn-secondary btn-sm', href: `#/papers/${paper.id}`, text: 'Bildiri detayı' })),
      h('div', { class: 'grid-2' },
        h('div', { class: 'card' }, h('h2', { text: 'Atanmış Hakemler' }),
          assigned.length
            ? h('div', { class: 'table-wrap' }, h('table', { style: 'min-width:0' },
                h('thead', {}, h('tr', {}, ['Hakem', 'Durum', ''].map((t) => h('th', { text: t })))),
                h('tbody', {}, assigned.map((a) => h('tr', {},
                  h('td', {}, a.reviewerName, h('div', { class: 'muted small', text: formatDateTime(a.assignedAt) })),
                  h('td', {}, pill(a.status)),
                  h('td', {}, a.reviewId ? h('span', { class: 'muted small', text: 'Değerlendirdi' })
                    : h('button', { class: 'btn btn-danger btn-sm', type: 'button', text: 'Kaldır', onclick: async () => {
                        const ok = await confirmDialog(`${a.reviewerName} bu bildiriden çıkarılacak.`, { title: 'Atamayı kaldır', confirmText: 'Kaldır', danger: true,
                          onConfirm: () => api(`/assignments/${a.id}`, { method: 'DELETE' }) });
                        if (ok) { toast('Atama kaldırıldı.', 'success'); render({ root, params, user, navigate }); }
                      } })))))))
            : empty('Bu bildiriye henüz hakem atanmadı.')),
        h('div', { class: 'card' }, h('h2', { text: 'Yeni Hakem Ata' }),
          available.length
            ? [field('Hakem', reviewerSelect, { id: 'a-reviewer', hint: 'Bir bildiriye birden fazla hakem atanabilir.' }), assignBtn]
            : h('p', { class: 'muted', text: 'Atanabilecek başka hakem kalmadı. Kullanıcı Yönetimi sayfasından yeni hakem ekleyebilirsiniz.' }))));
  } else {
    body.push(h('div', { class: 'card' }, empty('Hakem atamak için yukarıdan bir bildiri seçin.')));
  }

  mount(root,
    h('div', { class: 'page-head' }, h('div', {}, h('h1', { text: 'Hakem Atama' }), h('p', { text: 'Bildirileri değerlendirecek hakemleri belirleyin.' }))),
    h('div', { class: 'card' }, field('Bildiri', paperSelect, { id: 'a-paper' })),
    body);
}
