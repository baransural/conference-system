// Ana panel: role göre istatistik kartları. Veri /api/dashboard/stats'ten gelir ve sunucuda
// Redis ile önbelleğe alınır (X-Cache başlığı burada gösterilir).
import { api } from '../api.js';
import { h, icon, mount, pill, formatDateTime, empty } from '../ui.js';
import { STATUSES } from '../constants.js';

const stat = (num, label, cls = '') => h('div', { class: `stat ${cls}` }, h('div', { class: 'num', text: String(num) }), h('div', { class: 'lbl', text: label }));

function statusBars(byStatus, total) {
  return h('div', {}, STATUSES.map((status) => {
    const count = byStatus[status] || 0;
    const pct = total ? Math.round((count / total) * 100) : 0;
    return h('div', { class: 'status-row' }, pill(status), h('div', { class: 'bar' }, h('span', { style: `width:${pct}%` })), h('b', { text: String(count) }));
  }));
}

function recentPapers(papers) {
  if (!papers.length) return empty('Henüz bildiri yok.');
  return h('div', { class: 'table-wrap' }, h('table', {},
    h('thead', {}, h('tr', {}, ['Başlık', 'Durum', 'Tarih'].map((t) => h('th', { text: t })))),
    h('tbody', {}, papers.map((p) => h('tr', {},
      h('td', {}, h('a', { class: 'title-link', href: `#/papers/${p.id}`, text: p.title })),
      h('td', {}, pill(p.status)),
      h('td', { text: formatDateTime(p.submittedAt || p.createdAt) }))))));
}

async function cacheCard() {
  const { cache } = await api('/cache/stats');
  const state = !cache.enabled ? 'Kapalı (.env)' : cache.connected ? 'Bağlı' : 'Bağlantı yok (MySQL ile çalışıyor)';
  return h('div', { class: 'card' },
    h('div', { class: 'card-title' }, h('h2', { text: 'Redis Önbellek Durumu' }), pill(state, cache.connected ? 'Kabul' : 'Ret')),
    h('div', { class: 'stats', style: 'margin-bottom:0' },
      stat(cache.hits, 'Önbellekten gelen (HIT)', 'ok'),
      stat(cache.misses, 'MySQL\'den gelen (MISS)', 'warn'),
      stat(cache.bypass, 'Redis\'siz (BYPASS)'),
      stat(`%${Math.round(cache.hitRate * 100)}`, 'İsabet oranı'),
      stat(cache.cachedKeys ?? '-', 'Önbellekteki anahtar')),
    h('p', { class: 'muted small', style: 'margin-top:.9rem', text: `Cache-Aside: veri önce Redis'te aranır, yoksa MySQL'den alınıp ${cache.ttlSeconds} sn boyunca Redis'te tutulur. Ekleme/güncelleme/silmede ilgili anahtarlar temizlenir.` }));
}

export async function render({ root, user }) {
  const statsRes = await api('/dashboard/stats');
  const stats = statsRes.stats;
  const nodes = [];

  if (user.role === 'admin') {
    const by = stats.papers.byStatus;
    const recent = await api('/papers', { query: { limit: 5 } });
    nodes.push(
      h('div', { class: 'page-head' }, h('div', {}, h('h1', { text: 'Ana Panel' }), h('p', { text: 'Sistemin genel durumu' }))),
      h('div', { class: 'stats' },
        stat(stats.users.total, `Kullanıcı (${stats.users.authors} yazar, ${stats.users.reviewers} hakem)`),
        stat(stats.papers.total, 'Toplam bildiri'),
        stat(by['Gönderildi'] || 0, 'Hakem bekleyen', 'warn'),
        stat(stats.reviews.total, 'Yapılan değerlendirme', 'ok'),
        stat(stats.reviews.pendingAssignments, 'Bekleyen hakem ataması', 'warn'),
        stat(`${stats.conferences.active}/${stats.conferences.total}`, 'Aktif konferans')),
      h('div', { class: 'grid-2' },
        h('div', { class: 'card' }, h('div', { class: 'card-title' }, h('h2', { text: 'Bildiri Durumları' })), statusBars(by, stats.papers.total)),
        h('div', { class: 'card' }, h('div', { class: 'card-title' }, h('h2', { text: 'Son Bildiriler' }), h('a', { class: 'btn btn-secondary btn-sm', href: '#/papers', text: 'Tümü' })), recentPapers(recent.data))),
      await cacheCard());
  } else if (user.role === 'author') {
    const by = stats.papers.byStatus;
    const inReview = (by['Gönderildi'] || 0) + (by['Hakem Bekliyor'] || 0) + (by['Değerlendiriliyor'] || 0);
    const recent = await api('/papers', { query: { limit: 5 } });
    nodes.push(
      h('div', { class: 'page-head' },
        h('div', {}, h('h1', { text: `Hoş geldiniz, ${user.fullName.split(' ')[0]}` }), h('p', { text: 'Bildirilerinizin durumu' })),
        h('a', { class: 'btn btn-primary', href: '#/papers/new' }, icon('plus'), 'Yeni Bildiri')),
      h('div', { class: 'stats' },
        stat(stats.papers.total, 'Toplam bildiri'),
        stat(by['Taslak'] || 0, 'Taslak'),
        stat(inReview, 'Değerlendirmede', 'warn'),
        stat(by['Düzeltme İstendi'] || 0, 'Düzeltme istenen', 'warn'),
        stat(by['Kabul Edildi'] || 0, 'Kabul edilen', 'ok'),
        stat(by['Reddedildi'] || 0, 'Reddedilen', 'bad')),
      h('div', { class: 'grid-2' },
        h('div', { class: 'card' }, h('div', { class: 'card-title' }, h('h2', { text: 'Durum Dağılımı' })), statusBars(by, stats.papers.total)),
        h('div', { class: 'card' }, h('div', { class: 'card-title' }, h('h2', { text: 'Son Bildirilerim' }), h('a', { class: 'btn btn-secondary btn-sm', href: '#/papers', text: 'Tümü' })), recentPapers(recent.data))));
  } else {
    const a = stats.assignments;
    const pending = await api('/assignments', { query: { status: 'Bekliyor', limit: 5 } });
    nodes.push(
      h('div', { class: 'page-head' }, h('div', {}, h('h1', { text: `Hoş geldiniz, ${user.fullName.split(' ')[0]}` }), h('p', { text: 'Değerlendirme göreviniz' }))),
      h('div', { class: 'stats' },
        stat(a.total, 'Atanan bildiri'),
        stat(a.pending, 'Bekleyen değerlendirme', 'warn'),
        stat(a.completed, 'Tamamlanan', 'ok')),
      h('div', { class: 'card' },
        h('div', { class: 'card-title' }, h('h2', { text: 'Değerlendirmenizi Bekleyenler' }), h('a', { class: 'btn btn-secondary btn-sm', href: '#/assignments', text: 'Tümü' })),
        pending.data.length
          ? h('div', { class: 'table-wrap' }, h('table', {},
              h('thead', {}, h('tr', {}, ['Bildiri', 'Atanma', ''].map((t) => h('th', { text: t })))),
              h('tbody', {}, pending.data.map((r) => h('tr', {},
                h('td', {}, h('a', { class: 'title-link', href: `#/papers/${r.paperId}`, text: r.paperTitle })),
                h('td', { text: formatDateTime(r.assignedAt) }),
                h('td', {}, h('a', { class: 'btn btn-primary btn-sm', href: `#/reviews/new/${r.id}`, text: 'Değerlendir' })))))))
          : empty('Bekleyen değerlendirmeniz yok.')));
  }

  const cacheState = statsRes._cache;
  if (cacheState) nodes.push(h('p', { class: 'muted small', style: 'margin-top:1rem', text: `Bu istatistikler: ${cacheState === 'HIT' ? 'Redis önbelleğinden geldi (HIT)' : cacheState === 'MISS' ? "MySQL'den hesaplandı ve Redis'e yazıldı (MISS)" : "Redis olmadan MySQL'den geldi (BYPASS)"}.` }));
  mount(root, nodes);
}
