// Bildiri gönderme (#/papers/new) ve düzenleme (#/papers/:id/edit) formu.
// Dosya yükleme multipart/form-data ile yapılır; PDF türü ve boyutu önce tarayıcıda,
// asıl olarak sunucuda (middleware/upload.js) doğrulanır.
import { api } from '../api.js';
import { h, mount, field, toast, withBusy } from '../ui.js';
import { EDITABLE } from '../constants.js';

const MAX_MB = 10;

export async function render({ root, params, user, navigate }) {
  const editId = params.id;
  const [{ data: conferences }, existing] = await Promise.all([
    api('/conferences'),
    editId ? api(`/papers/${editId}`).then((r) => r.paper) : Promise.resolve(null),
  ]);
  if (existing && !EDITABLE.includes(existing.status)) throw new Error(`"${existing.status}" durumundaki bildiri düzenlenemez.`);
  if (existing && existing.ownerAuthorId !== user.authorId) throw new Error('Yalnızca bildiriyi gönderen yazar düzenleyebilir.');

  const title = h('input', { type: 'text', maxlength: 255, required: true, value: existing ? existing.title : '' });
  const conf = h('select', { required: true, disabled: Boolean(existing && existing.status !== 'Taslak') },
    h('option', { value: '', text: 'Konferans seçin...' }),
    conferences.map((c) => h('option', { value: c.id, text: `${c.name} (son gönderim: ${c.submissionDeadline})` })));
  if (existing) conf.value = existing.conferenceId;
  const keywords = h('input', { type: 'text', maxlength: 255, placeholder: 'örn. yapay zekâ, derin öğrenme', value: existing ? existing.keywords : '' });
  const abstract = h('textarea', { maxlength: 5000, required: true }, existing ? existing.abstract : '');
  const counter = h('span', { class: 'hint' });
  const updateCounter = () => { counter.textContent = `${abstract.value.length} karakter (en az 50)`; };
  abstract.addEventListener('input', updateCounter);
  const coEmails = existing ? existing.authors.filter((a) => a.authorId !== user.authorId).map((a) => a.email).join(', ') : '';
  const coAuthors = h('input', { type: 'text', placeholder: 'ornek1@mail.com, ornek2@mail.com', value: coEmails });
  const file = h('input', { type: 'file', accept: 'application/pdf,.pdf' });
  const alertBox = h('div', { class: 'form-alert error hidden', role: 'alert' });

  const showError = (message) => { alertBox.textContent = message; alertBox.classList.remove('hidden'); alertBox.scrollIntoView({ block: 'center' }); };

  async function save(submit, button) {
    alertBox.classList.add('hidden');
    // İstemci tarafı ön kontrol (kullanıcıya hızlı geri bildirim)
    if (title.value.trim().length < 5) return showError('Başlık en az 5 karakter olmalıdır.');
    if (!conf.value) return showError('Lütfen bir konferans seçin.');
    if (keywords.value.trim().length < 2) return showError('Anahtar kelimeleri giriniz.');
    if (abstract.value.trim().length < 50) return showError('Özet en az 50 karakter olmalıdır.');
    const chosen = file.files[0];
    if (chosen) {
      if (!/\.pdf$/i.test(chosen.name) || chosen.type !== 'application/pdf') return showError('Yalnızca PDF dosyası yükleyebilirsiniz.');
      if (chosen.size > MAX_MB * 1024 * 1024) return showError(`Dosya boyutu en fazla ${MAX_MB} MB olabilir.`);
    }
    if (submit && !chosen && !(existing && existing.hasFile)) return showError('Bildiriyi göndermek için PDF dosyası yüklemelisiniz.');

    const form = new FormData();
    form.append('title', title.value.trim());
    form.append('abstract', abstract.value.trim());
    form.append('keywords', keywords.value.trim());
    form.append('conferenceId', conf.value);
    form.append('coAuthors', coAuthors.value.trim());
    if (submit) form.append('submit', 'true');
    if (chosen) form.append('file', chosen);

    await withBusy(button, async () => {
      try {
        const res = await api(editId ? `/papers/${editId}` : '/papers', { method: editId ? 'PUT' : 'POST', form });
        toast(submit ? 'Bildiri gönderildi.' : 'Bildiri kaydedildi.', 'success');
        navigate(`/papers/${res.paper.id}`);
      } catch (err) {
        showError(err.message);
      }
    });
  }

  const draftBtn = h('button', { class: 'btn btn-secondary', type: 'button', text: editId ? 'Kaydet' : 'Taslak Olarak Kaydet', onclick: () => save(false, draftBtn) });
  const sendBtn = h('button', { class: 'btn btn-primary', type: 'button', text: editId ? 'Kaydet ve Gönder' : 'Bildiriyi Gönder', onclick: () => save(true, sendBtn) });

  updateCounter();
  mount(root,
    h('div', { class: 'page-head' }, h('div', {}, h('a', { href: editId ? `#/papers/${editId}` : '#/papers', class: 'small', text: '‹ Geri' }),
      h('h1', { text: editId ? 'Bildiriyi Düzenle' : 'Yeni Bildiri Gönder' }),
      h('p', { text: existing && existing.status === 'Düzeltme İstendi' ? 'Hakem önerilerine göre düzeltip yeniden gönderin.' : 'Bilgileri doldurun, PDF dosyanızı ekleyin.' }))),
    h('div', { class: 'card' }, alertBox,
      h('form', { onsubmit: (e) => e.preventDefault(), novalidate: true },
        h('div', { class: 'form-grid' },
          field('Bildiri başlığı', title, { full: true, id: 'f-title' }),
          field('Konferans', conf, { id: 'f-conf', hint: existing && existing.status !== 'Taslak' ? 'Gönderilmiş bildirinin konferansı değiştirilemez.' : undefined }),
          field('Anahtar kelimeler', keywords, { id: 'f-keywords', hint: 'Virgülle ayırın.' }),
          field('Özet', abstract, { full: true, id: 'f-abstract' }),
          h('div', { class: 'field full', style: 'margin-top:-.8rem' }, counter),
          field('Ortak yazarlar (isteğe bağlı)', coAuthors, { full: true, id: 'f-co', hint: 'Sistemde kayıtlı yazarların e-posta adreslerini virgülle ayırarak yazın. Siz otomatik olarak 1. ve sorumlu yazarsınız.' }),
          field('Bildiri dosyası (PDF)', file, { full: true, id: 'f-file', hint: existing && existing.hasFile ? `Mevcut dosya: ${existing.originalFilename}. Yeni dosya seçerseniz eskisinin yerine geçer. En fazla ${MAX_MB} MB.` : `Yalnızca PDF, en fazla ${MAX_MB} MB.` })),
        h('div', { class: 'btn-row' }, draftBtn, sendBtn,
          h('a', { class: 'btn btn-secondary', href: editId ? `#/papers/${editId}` : '#/papers', text: 'Vazgeç' })))));
}
