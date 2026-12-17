// Konferans yönetimi (sadece admin). Değişiklikte sunucu ilgili Redis anahtarlarını temizler.
import { api } from '../api.js';
import { h, mount, pill, formatDate, empty, toast, modal, confirmDialog, field } from '../ui.js';

export async function render({ root }) {
  const box = h('div', {});

  async function load() {
    const { data } = await api('/conferences');
    if (!data.length) return mount(box, empty('Henüz konferans yok.'));
    mount(box, h('div', { class: 'table-wrap' }, h('table', {},
      h('thead', {}, h('tr', {}, ['Konferans', 'Konum', 'Tarih', 'Son gönderim', 'Durum', 'İşlemler'].map((t) => h('th', { text: t })))),
      h('tbody', {}, data.map((c) => h('tr', {},
        h('td', {}, h('strong', { text: c.name })),
        h('td', { text: c.location || '-' }),
        h('td', { text: `${formatDate(c.startDate)} - ${formatDate(c.endDate)}` }),
        h('td', { text: formatDate(c.submissionDeadline) }),
        h('td', {}, pill(c.isActive ? 'Aktif' : 'Pasif', c.isActive ? 'Kabul' : 'Taslak')),
        h('td', {}, h('div', { class: 'actions' },
          h('button', { class: 'btn btn-secondary btn-sm', type: 'button', text: 'Düzenle', onclick: () => edit(c) }),
          h('button', { class: 'btn btn-danger btn-sm', type: 'button', text: 'Sil', onclick: () => remove(c) })))))))));
  }

  async function edit(c) {
    const f = {
      name: h('input', { type: 'text', value: c ? c.name : '' }),
      description: h('textarea', {}, c && c.description ? c.description : ''),
      location: h('input', { type: 'text', value: c && c.location ? c.location : '' }),
      startDate: h('input', { type: 'date', value: c ? c.startDate : '' }),
      endDate: h('input', { type: 'date', value: c ? c.endDate : '' }),
      submissionDeadline: h('input', { type: 'date', value: c ? c.submissionDeadline : '' }),
      isActive: h('input', { type: 'checkbox' }),
    };
    f.isActive.checked = c ? Boolean(c.isActive) : true;
    const ok = await modal({ title: c ? 'Konferansı düzenle' : 'Yeni konferans', confirmText: 'Kaydet',
      body: h('div', {},
        field('Konferans adı', f.name, { id: 'c-name' }), field('Açıklama', f.description, { id: 'c-desc' }), field('Konum', f.location, { id: 'c-loc' }),
        field('Başlangıç tarihi', f.startDate, { id: 'c-start' }), field('Bitiş tarihi', f.endDate, { id: 'c-end' }),
        field('Son gönderim tarihi', f.submissionDeadline, { id: 'c-deadline' }),
        h('label', { class: 'btn-row' }, f.isActive, 'Aktif (yazarlar bildiri gönderebilir)')),
      onConfirm: () => api(c ? `/conferences/${c.id}` : '/conferences', { method: c ? 'PUT' : 'POST', body: {
        name: f.name.value, description: f.description.value, location: f.location.value, startDate: f.startDate.value,
        endDate: f.endDate.value, submissionDeadline: f.submissionDeadline.value, isActive: f.isActive.checked } }) });
    if (ok) { toast('Konferans kaydedildi.', 'success'); load(); }
  }

  async function remove(c) {
    const ok = await confirmDialog(`"${c.name}" silinecek. Bildirisi olan konferans silinemez; bunun yerine pasif yapın.`,
      { title: 'Konferansı sil', confirmText: 'Sil', danger: true, onConfirm: () => api(`/conferences/${c.id}`, { method: 'DELETE' }) });
    if (ok) { toast('Konferans silindi.', 'success'); load(); }
  }

  mount(root,
    h('div', { class: 'page-head' }, h('div', {}, h('h1', { text: 'Konferans Yönetimi' }), h('p', { text: 'Bildiri kabul eden konferansları yönetin.' })),
      h('button', { class: 'btn btn-primary', type: 'button', text: '+ Yeni Konferans', onclick: () => edit(null) })),
    h('div', { class: 'card' }, box));
  await load();
}
