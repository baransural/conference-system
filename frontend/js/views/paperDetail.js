// Bildiri detay sayfası: bilgiler, yazarlar, PDF indirme, değerlendirmeler ve role göre işlemler.
//   Yazar   : düzenle (izin verilen durumlarda), sonuçları/değerlendirmeleri görür (hakem adı gizli)
//   Hakem   : kendi değerlendirmesini yazar/düzenler
//   Admin   : hakem atar, kabul/ret/düzeltme kararı verir, tüm değerlendirmeleri hakem adıyla görür
import { api, downloadPdf } from '../api.js';
import { h, mount, pill, formatDateTime, empty, toast, confirmDialog } from '../ui.js';
import { EDITABLE, ASSIGNABLE, REVIEW_OPEN, CRITERIA } from '../constants.js';

function reviewCard(r, showReviewer) {
  return h('div', { class: 'review-item' },
    h('div', { class: 'btn-row', style: 'justify-content:space-between' },
      h('strong', { text: showReviewer ? (r.reviewerName || 'Hakem') : 'Hakem değerlendirmesi' }),
      pill(r.decision)),
    h('div', { class: 'review-scores' }, CRITERIA.map(([key, label]) =>
      h('span', { class: 'score-chip' }, `${label}: `, h('b', { text: `${r[key]}/10` })))),
    h('p', {}, h('strong', { text: 'Yorum: ' }), r.comment),
    r.suggestions ? h('p', {}, h('strong', { text: 'Yazara öneriler: ' }), r.suggestions) : null,
    h('span', { class: 'muted small', text: formatDateTime(r.createdAt) }));
}

export async function render({ root, params, user }) {
  const { paper } = await api(`/papers/${params.id}`);
  const isOwner = user.role === 'author' && paper.ownerAuthorId === user.authorId;
  const actions = [];
  const side = [];

  if (paper.hasFile) {
    actions.push(h('button', { class: 'btn btn-secondary', type: 'button', text: 'PDF İndir', onclick: async (e) => {
      e.target.disabled = true;
      try { await downloadPdf(paper.id, paper.originalFilename); } catch (err) { toast(err.message, 'error'); }
      e.target.disabled = false;
    } }));
  }
  if (isOwner && EDITABLE.includes(paper.status)) {
    actions.push(h('a', { class: 'btn btn-primary', href: `#/papers/${paper.id}/edit`, text: paper.status === 'Düzeltme İstendi' ? 'Düzelt ve Yeniden Gönder' : 'Düzenle' }));
  }

  // --- Admin: hakem atama bağlantısı, mevcut atamalar ve karar butonları ---
  if (user.role === 'admin') {
    if (ASSIGNABLE.includes(paper.status)) actions.push(h('a', { class: 'btn btn-primary', href: `#/assign/${paper.id}`, text: 'Hakem Ata' }));
    const { data: assigned } = await api('/assignments', { query: { paperId: paper.id, limit: 50 } });
    side.push(h('div', { class: 'card' }, h('h2', { text: 'Atanan Hakemler' }),
      assigned.length
        ? assigned.map((a) => h('div', { class: 'btn-row', style: 'justify-content:space-between;margin:.4rem 0' }, h('span', { text: a.reviewerName }), pill(a.status)))
        : h('p', { class: 'muted', text: 'Henüz hakem atanmadı.' })));

    if (paper.status !== 'Taslak') {
      const decide = (status, label, cls) => h('button', { class: `btn ${cls}`, type: 'button', text: label, onclick: async () => {
        const ok = await confirmDialog(`Bildirinin durumu "${status}" olarak değiştirilecek.`, { title: 'Karar', confirmText: label, danger: status === 'Reddedildi',
          onConfirm: () => api(`/papers/${paper.id}/status`, { method: 'PUT', body: { status } }) });
        if (ok) { toast(`Durum güncellendi: ${status}`, 'success'); render({ root, params, user }); }
      } });
      side.push(h('div', { class: 'card' }, h('h2', { text: 'Karar' }),
        h('p', { class: 'muted small', text: 'Hakem değerlendirmelerine göre bildirinin sonucunu belirleyin.' }),
        h('div', { class: 'btn-row' }, decide('Kabul Edildi', 'Kabul Et', 'btn-success'), decide('Düzeltme İstendi', 'Düzeltme İste', 'btn-secondary'), decide('Reddedildi', 'Reddet', 'btn-danger'))));
    }
  }

  // --- Hakem: kendi ataması üzerinden değerlendirme yaz/düzenle ---
  if (user.role === 'reviewer') {
    const { data: mine } = await api('/assignments', { query: { paperId: paper.id } });
    const assignment = mine[0];
    if (assignment && REVIEW_OPEN.includes(paper.status)) {
      actions.push(assignment.reviewId
        ? h('a', { class: 'btn btn-primary', href: `#/reviews/${assignment.reviewId}/edit`, text: 'Değerlendirmemi Düzenle' })
        : h('a', { class: 'btn btn-primary', href: `#/reviews/new/${assignment.id}`, text: 'Değerlendir' }));
    }
  }

  const avg = paper.reviews.length ? (paper.reviews.reduce((s, r) => s + r.overall, 0) / paper.reviews.length).toFixed(1) : null;
  let reviewsBlock;
  if (paper.reviews.length) reviewsBlock = paper.reviews.map((r) => reviewCard(r, user.role === 'admin'));
  else if (user.role === 'author') reviewsBlock = empty('Değerlendirmeler, karar verildikten sonra burada görünür.');
  else reviewsBlock = empty('Henüz değerlendirme yok.');

  mount(root,
    h('div', { class: 'page-head' },
      h('div', {}, h('a', { href: '#/papers', class: 'small', text: '‹ Bildirilere dön' }), h('h1', { text: paper.title }), pill(paper.status)),
      h('div', { class: 'btn-row' }, actions)),
    h('div', { class: 'detail-grid' },
      h('div', {},
        h('div', { class: 'card' }, h('h2', { text: 'Özet' }), h('p', { text: paper.abstract, style: 'white-space:pre-wrap' }),
          h('div', {}, paper.keywords.split(',').map((k) => k.trim()).filter(Boolean).map((k) => h('span', { class: 'chip', text: k })))),
        h('div', { class: 'card' },
          h('div', { class: 'card-title' }, h('h2', { text: 'Hakem Değerlendirmeleri' }), avg ? h('span', { class: 'muted small', text: `Ortalama genel puan: ${avg}/10` }) : null),
          reviewsBlock)),
      h('div', {},
        h('div', { class: 'card' }, h('h2', { text: 'Bilgiler' }),
          h('dl', { class: 'kv' },
            h('dt', { text: 'Konferans' }), h('dd', { text: paper.conferenceName }),
            h('dt', { text: 'Gönderim' }), h('dd', { text: paper.submittedAt ? formatDateTime(paper.submittedAt) : 'Henüz gönderilmedi' }),
            h('dt', { text: 'Son güncelleme' }), h('dd', { text: formatDateTime(paper.updatedAt) }),
            h('dt', { text: 'Dosya' }), h('dd', { text: paper.hasFile ? paper.originalFilename : 'Yüklenmedi' }))),
        h('div', { class: 'card' }, h('h2', { text: 'Yazarlar' }),
          paper.authors.map((a) => h('div', { style: 'margin:.45rem 0' },
            h('strong', { text: `${a.authorOrder}. ${a.fullName}` }), a.isCorresponding ? h('span', { class: 'chip', style: 'margin-left:.4rem', text: 'Sorumlu yazar' }) : null,
            h('div', { class: 'muted small', text: [a.email, a.affiliation].filter(Boolean).join(' · ') })))),
        side)));
}
