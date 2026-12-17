// Hakem değerlendirme sayfası: 5 kriter (1-10), yorum, yazara öneriler ve genel karar.
//   Yeni:  #/reviews/new/:assignmentId   -> POST /api/reviews
//   Düzenle: #/reviews/:id/edit          -> PUT  /api/reviews/:id
// Sunucu, hakemin yalnızca KENDİNE atanmış bildiriyi değerlendirebildiğini ayrıca doğrular.
import { api, downloadPdf } from '../api.js';
import { h, mount, field, toast, withBusy, pill } from '../ui.js';
import { CRITERIA, DECISIONS } from '../constants.js';

export async function render({ root, params, navigate }) {
  let review = null;
  let assignmentId = Number(params.assignmentId);
  let paperId;

  if (params.id) {
    ({ review } = await api(`/reviews/${params.id}`));
    paperId = review.paperId;
    assignmentId = review.assignmentId;
  } else {
    const { data } = await api('/assignments', { query: { limit: 50 } });
    const assignment = data.find((a) => a.id === assignmentId);
    if (!assignment) throw new Error('Bu atama size ait değil veya bulunamadı.');
    if (assignment.reviewId) return navigate(`/reviews/${assignment.reviewId}/edit`);
    paperId = assignment.paperId;
  }
  const { paper } = await api(`/papers/${paperId}`);

  const sliders = {};
  const scoreFields = CRITERIA.map(([key, label]) => {
    const input = h('input', { type: 'range', min: 1, max: 10, step: 1, value: review ? review[key] : 5, id: `r-${key}`, 'aria-label': label });
    const out = h('output', { text: input.value });
    input.addEventListener('input', () => { out.textContent = input.value; });
    sliders[key] = input;
    return h('div', { class: 'field' }, h('label', { for: `r-${key}`, text: `${label} (1-10)` }), h('div', { class: 'score-input' }, input, out));
  });

  const comment = h('textarea', { maxlength: 5000, required: true }, review ? review.comment : '');
  const suggestions = h('textarea', { maxlength: 5000 }, review && review.suggestions ? review.suggestions : '');
  const decision = h('select', {}, h('option', { value: '', text: 'Karar seçin...' }), DECISIONS.map(([v, l]) => h('option', { value: v, text: l })));
  if (review) decision.value = review.decision;
  const alertBox = h('div', { class: 'form-alert error hidden', role: 'alert' });
  const showError = (m) => { alertBox.textContent = m; alertBox.classList.remove('hidden'); alertBox.scrollIntoView({ block: 'center' }); };

  const saveBtn = h('button', { class: 'btn btn-primary', type: 'button', text: review ? 'Değerlendirmeyi Güncelle' : 'Değerlendirmeyi Kaydet', onclick: async () => {
    alertBox.classList.add('hidden');
    if (comment.value.trim().length < 10) return showError('Hakem yorumu en az 10 karakter olmalıdır.');
    if (!decision.value) return showError('Lütfen genel kararı seçin.');
    const body = { comment: comment.value.trim(), suggestions: suggestions.value.trim(), decision: decision.value };
    for (const [key] of CRITERIA) body[key] = Number(sliders[key].value);
    if (!review) body.assignmentId = assignmentId;
    await withBusy(saveBtn, async () => {
      try {
        await api(review ? `/reviews/${review.id}` : '/reviews', { method: review ? 'PUT' : 'POST', body });
        toast('Değerlendirme kaydedildi.', 'success');
        navigate('/reviews');
      } catch (err) { showError(err.message); }
    });
  } });

  mount(root,
    h('div', { class: 'page-head' }, h('div', {}, h('a', { href: `#/papers/${paperId}`, class: 'small', text: '‹ Bildiri detayına dön' }),
      h('h1', { text: review ? 'Değerlendirmeyi Düzenle' : 'Bildiriyi Değerlendir' }))),
    h('div', { class: 'detail-grid' },
      h('div', { class: 'card' }, alertBox,
        h('form', { onsubmit: (e) => e.preventDefault(), novalidate: true },
          h('h2', { text: 'Puanlama' }), h('div', { class: 'score-grid' }, scoreFields),
          h('div', { style: 'margin-top:1rem' }),
          field('Hakem yorumu', comment, { id: 'r-comment', hint: 'En az 10 karakter. Bildirinin güçlü ve zayıf yönlerini yazın.' }),
          field('Yazara öneriler (isteğe bağlı)', suggestions, { id: 'r-suggestions' }),
          field('Genel karar', decision, { id: 'r-decision' }),
          h('div', { class: 'btn-row' }, saveBtn, h('a', { class: 'btn btn-secondary', href: '#/reviews', text: 'Vazgeç' })))),
      h('div', { class: 'card' }, h('h2', { text: paper.title }), pill(paper.status),
        h('p', { class: 'muted small', style: 'margin-top:.6rem', text: paper.conferenceName }),
        h('p', { style: 'white-space:pre-wrap;max-height:260px;overflow:auto', text: paper.abstract }),
        h('div', {}, paper.keywords.split(',').map((k) => k.trim()).filter(Boolean).map((k) => h('span', { class: 'chip', text: k }))),
        paper.hasFile ? h('button', { class: 'btn btn-secondary btn-sm', type: 'button', text: 'PDF İndir', onclick: () => downloadPdf(paper.id, paper.originalFilename).catch((e) => toast(e.message, 'error')) }) : null)));
}
