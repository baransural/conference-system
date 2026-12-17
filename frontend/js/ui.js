// Ortak arayüz yardımcıları.
//
// XSS GÜVENLİĞİ: Sayfalar sunucudan gelen hiçbir veriyi innerHTML ile basmaz.
// h() yardımcısı metinleri her zaman textContent/createTextNode ile ekler;
// yani veri içinde "<script>" olsa bile ekranda düz yazı olarak görünür, çalışmaz.
// Ayrıca sunucu CSP başlığıyla yalnızca kendi script'lerine izin verir.
const SVG_NS = 'http://www.w3.org/2000/svg';

/** Güvenli DOM oluşturucu: h('div', { class: 'card' }, 'metin', h('span', ...)) */
export function h(tag, attrs, ...children) {
  const el = document.createElement(tag);
  let value;
  for (const [key, val] of Object.entries(attrs || {})) {
    if (val === undefined || val === null || val === false) continue;
    if (key === 'class') el.className = val;
    else if (key === 'text') el.textContent = val;
    else if (key === 'value') value = val; // seçenekler eklendikten sonra atanır
    else if (key.startsWith('on') && typeof val === 'function') el.addEventListener(key.slice(2).toLowerCase(), val);
    else if (val === true) el.setAttribute(key, '');
    else el.setAttribute(key, String(val));
  }
  const append = (child) => {
    if (child === undefined || child === null || child === false) return;
    if (Array.isArray(child)) child.forEach(append);
    else el.appendChild(child instanceof Node ? child : document.createTextNode(String(child)));
  };
  children.forEach(append);
  if (value !== undefined) el.value = value;
  return el;
}

const ICONS = {
  dashboard: 'M3 13h8V3H3v10zm0 8h8v-6H3v6zm10 0h8V11h-8v10zm0-18v6h8V3h-8z',
  file: 'M14 2H6c-1.1 0-2 .9-2 2v16c0 1.1.9 2 2 2h12c1.1 0 2-.9 2-2V8l-6-6zm-1 7V3.5L18.5 9H13z',
  plus: 'M19 13h-6v6h-2v-6H5v-2h6V5h2v6h6v2z',
  users: 'M16 11c1.66 0 2.99-1.34 2.99-3S17.66 5 16 5s-3 1.34-3 3 1.34 3 3 3zm-8 0c1.66 0 2.99-1.34 2.99-3S9.66 5 8 5 5 6.34 5 8s1.34 3 3 3zm0 2c-2.33 0-7 1.17-7 3.5V19h14v-2.5c0-2.33-4.67-3.5-7-3.5zm8 0c-.29 0-.62.02-.97.05 1.16.84 1.97 1.97 1.97 3.45V19h6v-2.5c0-2.33-4.67-3.5-7-3.5z',
  calendar: 'M19 4h-1V2h-2v2H8V2H6v2H5c-1.11 0-1.99.9-1.99 2L3 20c0 1.1.89 2 2 2h14c1.1 0 2-.9 2-2V6c0-1.1-.9-2-2-2zm0 16H5V10h14v10z',
  star: 'M12 17.27L18.18 21l-1.64-7.03L22 9.24l-7.19-.61L12 2 9.19 8.63 2 9.24l5.46 4.73L5.82 21z',
  assign: 'M15 12c2.21 0 4-1.79 4-4s-1.79-4-4-4-4 1.79-4 4 1.79 4 4 4zm-9-2V7H4v3H1v2h3v3h2v-3h3v-2H6zm9 4c-2.67 0-8 1.34-8 4v2h16v-2c0-2.66-5.33-4-8-4z',
  user: 'M12 12c2.21 0 4-1.79 4-4s-1.79-4-4-4-4 1.79-4 4 1.79 4 4 4zm0 2c-2.67 0-8 1.34-8 4v2h16v-2c0-2.66-5.33-4-8-4z',
  bell: 'M12 22c1.1 0 2-.9 2-2h-4c0 1.1.89 2 2 2zm6-6v-5c0-3.07-1.64-5.64-4.5-6.32V4c0-.83-.67-1.5-1.5-1.5s-1.5.67-1.5 1.5v.68C7.63 5.36 6 7.92 6 11v5l-2 2v1h16v-1l-2-2z',
  menu: 'M3 18h18v-2H3v2zm0-5h18v-2H3v2zm0-7v2h18V6H3z',
  logout: 'M17 7l-1.41 1.41L18.17 11H8v2h10.17l-2.58 2.58L17 17l5-5zM4 5h8V3H4c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h8v-2H4V5z',
  bolt: 'M7 2v11h3v9l7-12h-4l4-8z',
};

export function icon(name) {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('fill', 'currentColor');
  svg.setAttribute('aria-hidden', 'true');
  const path = document.createElementNS(SVG_NS, 'path');
  path.setAttribute('d', ICONS[name] || ICONS.file);
  svg.appendChild(path);
  return svg;
}

/** Durum rozeti: "Hakem Bekliyor" -> sınıf "pill Hakem-Bekliyor" */
export function pill(text, extraClass) {
  const cls = String(text).replace(/\s+/g, '-');
  return h('span', { class: `pill ${cls} ${extraClass || ''}`.trim(), text });
}

const ROLE_LABELS = { admin: 'Yönetici', author: 'Yazar', reviewer: 'Hakem' };
export const roleLabel = (role) => ROLE_LABELS[role] || role;
export const rolePill = (role) => pill(roleLabel(role), `role-${role}`);

export function formatDateTime(value) {
  if (!value) return '-';
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? '-' : d.toLocaleString('tr-TR', { dateStyle: 'medium', timeStyle: 'short' });
}

/** "2027-02-28" -> "28 Şub 2027" (saat dilimi kaymasın diye yerel gece yarısı olarak çözülür). */
export function formatDate(value) {
  if (!value) return '-';
  const d = new Date(String(value).length === 10 ? `${value}T00:00:00` : value);
  return Number.isNaN(d.getTime()) ? '-' : d.toLocaleDateString('tr-TR', { dateStyle: 'medium' });
}

export function debounce(fn, ms = 350) {
  let timer;
  return (...args) => {
    clearTimeout(timer);
    timer = setTimeout(() => fn(...args), ms);
  };
}

export const spinner = () => h('div', { class: 'spinner', role: 'status', 'aria-label': 'Yükleniyor' });
export const empty = (message) => h('div', { class: 'empty', text: message });

/** Sağ altta kısa süreli bildirim. type: 'success' | 'error' | 'info' */
export function toast(message, type = 'info') {
  let box = document.querySelector('.toasts');
  if (!box) {
    box = h('div', { class: 'toasts', 'aria-live': 'polite' });
    document.body.appendChild(box);
  }
  const el = h('div', { class: `toast ${type}`, text: message });
  box.appendChild(el);
  setTimeout(() => el.remove(), type === 'error' ? 6000 : 3500);
}

/**
 * Modal pencere. Promise döner; kapatılınca ya da "Kaydet" ile sonuçlanır.
 *   const values = await modal({ title, body: element, confirmText, onConfirm: async () => sonuç })
 * onConfirm hata fırlatırsa modal açık kalır ve mesaj gösterilir.
 */
export function modal({ title, body, confirmText = 'Kaydet', cancelText = 'Vazgeç', danger = false, onConfirm }) {
  return new Promise((resolve) => {
    const errorBox = h('div', { class: 'form-alert error hidden' });
    const close = (result) => {
      overlay.remove();
      document.removeEventListener('keydown', onKey);
      resolve(result);
    };
    const onKey = (e) => { if (e.key === 'Escape') close(null); };
    const confirmBtn = h('button', {
      class: `btn ${danger ? 'btn-danger' : 'btn-primary'}`,
      type: 'button',
      text: confirmText,
      onclick: async () => {
        errorBox.classList.add('hidden');
        confirmBtn.disabled = true;
        try {
          const result = onConfirm ? await onConfirm() : true;
          close(result === undefined ? true : result);
        } catch (err) {
          errorBox.textContent = err.message;
          errorBox.classList.remove('hidden');
          confirmBtn.disabled = false;
        }
      },
    });
    const overlay = h('div', { class: 'modal-overlay', onclick: (e) => { if (e.target === overlay) close(null); } },
      h('div', { class: 'modal', role: 'dialog', 'aria-modal': 'true', 'aria-label': title },
        h('div', { class: 'modal-head' }, h('h2', { text: title }),
          h('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Kapat', text: '×', onclick: () => close(null) })),
        h('div', { class: 'modal-body' }, errorBox, body),
        h('div', { class: 'modal-foot' },
          h('button', { class: 'btn btn-secondary', type: 'button', text: cancelText, onclick: () => close(null) }),
          confirmBtn)));
    document.addEventListener('keydown', onKey);
    document.body.appendChild(overlay);
    const first = overlay.querySelector('input, select, textarea');
    if (first) first.focus();
  });
}

/** Evet/Hayır onayı. true | null döner. */
export function confirmDialog(message, { title = 'Onay', confirmText = 'Evet', danger = false, onConfirm } = {}) {
  return modal({ title, body: h('p', { text: message }), confirmText, danger, onConfirm });
}

/** Sayfalama çubuğu. pagination: { page, totalPages, total } */
export function pager(pagination, onPage) {
  const { page, totalPages, total } = pagination;
  return h('div', { class: 'pager' },
    h('span', { text: `Toplam ${total} kayıt` }),
    totalPages > 1
      ? h('div', { class: 'btn-row' },
          h('button', { class: 'btn btn-secondary btn-sm', type: 'button', text: '‹ Önceki', disabled: page <= 1, onclick: () => onPage(page - 1) }),
          h('span', { text: `Sayfa ${page} / ${totalPages}` }),
          h('button', { class: 'btn btn-secondary btn-sm', type: 'button', text: 'Sonraki ›', disabled: page >= totalPages, onclick: () => onPage(page + 1) }))
      : null);
}

/** Etiketli form alanı. control: input/select/textarea elemanı */
export function field(label, control, { hint, full = false, id } = {}) {
  if (id) control.id = id;
  return h('div', { class: `field${full ? ' full' : ''}` },
    h('label', { for: control.id || null, text: label }),
    control,
    hint ? h('span', { class: 'hint', text: hint }) : null);
}

/** Bir kapsayıcının içeriğini yeni elemanlarla değiştirir. */
export function mount(container, ...nodes) {
  container.replaceChildren(...nodes.flat().filter(Boolean));
}

/** Butonu işlem süresince kilitler. */
export async function withBusy(button, fn) {
  button.disabled = true;
  try { return await fn(); } finally { button.disabled = false; }
}
