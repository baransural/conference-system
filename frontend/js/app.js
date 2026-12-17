// Uygulama kabuğu: oturum kontrolü, rol bazlı sidebar, üst çubuk (profil + bildirim) ve hash tabanlı yönlendirme.
//
// Rota örnekleri:  #/dashboard   #/papers?status=Gönderildi   #/papers/12   #/papers/12/edit
import { api, session } from './api.js';
import { h, icon, mount, spinner, toast, rolePill, roleLabel } from './ui.js';
import * as dashboard from './views/dashboard.js';
import * as papers from './views/papers.js';
import * as paperDetail from './views/paperDetail.js';
import * as paperForm from './views/paperForm.js';
import * as assign from './views/assign.js';
import * as assignments from './views/assignments.js';
import * as reviews from './views/reviews.js';
import * as reviewForm from './views/reviewForm.js';
import * as users from './views/users.js';
import * as conferences from './views/conferences.js';
import * as profile from './views/profile.js';

const ALL = ['admin', 'author', 'reviewer'];

// Sıra önemli: "/papers/new", "/papers/:id" kalıbından önce gelmeli.
const ROUTES = [
  { path: '/dashboard', roles: ALL, view: dashboard, title: 'Ana Panel' },
  { path: '/papers', roles: ALL, view: papers, title: 'Bildiriler' },
  { path: '/papers/new', roles: ['author'], view: paperForm, title: 'Yeni Bildiri Gönder' },
  { path: '/papers/:id/edit', roles: ['author'], view: paperForm, title: 'Bildiri Düzenle' },
  { path: '/papers/:id', roles: ALL, view: paperDetail, title: 'Bildiri Detayı' },
  { path: '/assign', roles: ['admin'], view: assign, title: 'Hakem Atama' },
  { path: '/assign/:paperId', roles: ['admin'], view: assign, title: 'Hakem Atama' },
  { path: '/assignments', roles: ['reviewer'], view: assignments, title: 'Atanan Bildiriler' },
  { path: '/reviews', roles: ['admin', 'reviewer'], view: reviews, title: 'Değerlendirmeler' },
  { path: '/reviews/new/:assignmentId', roles: ['reviewer'], view: reviewForm, title: 'Bildiri Değerlendir' },
  { path: '/reviews/:id/edit', roles: ['reviewer'], view: reviewForm, title: 'Değerlendirmeyi Düzenle' },
  { path: '/users', roles: ['admin'], view: users, title: 'Kullanıcı Yönetimi' },
  { path: '/conferences', roles: ['admin'], view: conferences, title: 'Konferans Yönetimi' },
  { path: '/profile', roles: ALL, view: profile, title: 'Profilim' },
].map((r) => {
  const keys = [];
  const pattern = r.path.replace(/:([a-zA-Z]+)/g, (_, key) => { keys.push(key); return '([^/]+)'; });
  return { ...r, keys, regex: new RegExp(`^${pattern}$`) };
});

// Rol başına menü
const NAV = {
  admin: [
    ['/dashboard', 'Ana Panel', 'dashboard'], ['/papers', 'Bildiriler', 'file'], ['/assign', 'Hakem Atama', 'assign'],
    ['/reviews', 'Değerlendirmeler', 'star'], ['/conferences', 'Konferanslar', 'calendar'],
    ['/users', 'Kullanıcılar', 'users'], ['/profile', 'Profilim', 'user'],
  ],
  author: [
    ['/dashboard', 'Ana Panel', 'dashboard'], ['/papers', 'Bildirilerim', 'file'],
    ['/papers/new', 'Yeni Bildiri', 'plus'], ['/profile', 'Profilim', 'user'],
  ],
  reviewer: [
    ['/dashboard', 'Ana Panel', 'dashboard'], ['/assignments', 'Atanan Bildiriler', 'file'],
    ['/reviews', 'Değerlendirmelerim', 'star'], ['/profile', 'Profilim', 'user'],
  ],
};

let user = null;
let content;
let titleEl;
let sidebar;
let backdrop;
let bellWrap;
let renderToken = 0; // yavaş gelen eski sayfa yanıtının yeni sayfanın üstüne yazmasını önler

function parseHash() {
  const raw = location.hash.replace(/^#/, '') || '/dashboard';
  const [pathname, search = ''] = raw.split('?');
  return { pathname, query: Object.fromEntries(new URLSearchParams(search)) };
}

export function navigate(path) {
  location.hash = `#${path}`;
}

async function render() {
  const { pathname, query } = parseHash();
  let route = null;
  let params = {};
  for (const r of ROUTES) {
    const m = pathname.match(r.regex);
    if (m) {
      route = r;
      r.keys.forEach((key, i) => { params[key] = decodeURIComponent(m[i + 1]); });
      break;
    }
  }
  if (!route) return navigate('/dashboard');
  if (!route.roles.includes(user.role)) {
    toast('Bu sayfaya erişim yetkiniz yok.', 'error');
    return navigate('/dashboard');
  }

  titleEl.textContent = route.title;
  document.title = `${route.title} - Konferans Bildiri Sistemi`;
  highlightNav(pathname);
  closeSidebar();

  const token = ++renderToken;
  mount(content, spinner());
  const view = h('div', {});
  try {
    await route.view.render({ root: view, params, query, user, navigate, refreshBell });
  } catch (err) {
    mount(view, h('div', { class: 'card' }, h('h2', { text: 'Sayfa yüklenemedi' }), h('p', { class: 'muted', text: err.message })));
  }
  if (token === renderToken) {
    mount(content, view);
    window.scrollTo(0, 0);
  }
}

function highlightNav(pathname) {
  const active = (NAV[user.role] || [])
    .map(([path]) => path)
    .filter((p) => pathname === p || pathname.startsWith(`${p}/`))
    .sort((a, b) => b.length - a.length)[0];
  // "/papers/new" ve "/papers" menüde ayrı; en uzun eşleşen vurgulanır.
  document.querySelectorAll('.nav a').forEach((a) => a.classList.toggle('active', a.dataset.path === active));
}

function openSidebar() { sidebar.classList.add('open'); backdrop.classList.add('show'); }
function closeSidebar() { sidebar.classList.remove('open'); backdrop.classList.remove('show'); }

function logout() {
  session.clear();
  location.replace('/pages/login.html');
}

// ---- Bildirim zili: dashboard istatistiklerinden "yapılması gerekenler" türetilir (gerçek veri) ----
function notificationsFrom(stats) {
  const items = [];
  const by = (stats.papers && stats.papers.byStatus) || {};
  if (stats.role === 'admin') {
    if (by['Gönderildi']) items.push([`${by['Gönderildi']} bildiri hakem atanmayı bekliyor`, '/assign']);
    if (by['Değerlendiriliyor']) items.push([`${by['Değerlendiriliyor']} bildiri karar bekliyor`, '/papers?status=Değerlendiriliyor']);
  } else if (stats.role === 'author') {
    if (by['Düzeltme İstendi']) items.push([`${by['Düzeltme İstendi']} bildiriniz için düzeltme istendi`, '/papers?status=Düzeltme İstendi']);
    const done = (by['Kabul Edildi'] || 0) + (by['Reddedildi'] || 0);
    if (done) items.push([`${done} bildirinizin sonucu açıklandı`, '/papers']);
  } else if (stats.assignments && stats.assignments.pending) {
    items.push([`${stats.assignments.pending} bildiri değerlendirmenizi bekliyor`, '/assignments']);
  }
  return items;
}

async function refreshBell() {
  try {
    const { stats } = await api('/dashboard/stats');
    const items = notificationsFrom(stats);
    const count = bellWrap.querySelector('.badge-dot');
    count.textContent = String(items.length);
    count.classList.toggle('hidden', items.length === 0);
    const menu = bellWrap.querySelector('.dropdown');
    mount(menu,
      h('div', { class: 'dd-head', text: 'Bildirimler' }),
      items.length
        ? items.map(([text, path]) => h('a', { href: `#${path}`, text, onclick: () => menu.classList.add('hidden') }))
        : h('div', { class: 'dd-empty', text: 'Yeni bildiriminiz yok.' }));
  } catch (err) { /* zil kritik değil; sessizce geç */ }
}

function buildShell() {
  const initials = user.fullName.split(/\s+/).map((p) => p[0]).slice(0, 2).join('').toUpperCase();

  sidebar = h('aside', { class: 'sidebar', 'aria-label': 'Ana menü' },
    h('div', { class: 'brand' }, h('span', { class: 'brand-mark', text: 'K' }),
      h('span', {}, 'Konferans Sistemi', h('small', { text: 'Bildiri Gönderim ve Hakemlik' }))),
    h('nav', { class: 'nav' },
      h('div', { class: 'nav-label', text: roleLabel(user.role) + ' Menüsü' }),
      NAV[user.role].map(([path, label, ic]) =>
        h('a', { href: `#${path}`, 'data-path': path }, icon(ic), h('span', { text: label })))),
    h('div', { class: 'sidebar-foot', text: 'BMB315 · Baran Sural' }));

  backdrop = h('div', { class: 'backdrop', onclick: closeSidebar });
  titleEl = h('div', { class: 'title' });

  // Bildirim menüsü
  const bellMenu = h('div', { class: 'dropdown hidden' });
  const bellBtn = h('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Bildirimler', onclick: (e) => { e.stopPropagation(); profileMenu.classList.add('hidden'); bellMenu.classList.toggle('hidden'); } },
    icon('bell'), h('span', { class: 'badge-dot hidden', text: '0' }));
  bellWrap = h('div', { class: 'bell-wrap' }, bellBtn, bellMenu);

  // Profil menüsü
  const profileMenu = h('div', { class: 'dropdown hidden' },
    h('div', { class: 'dd-head' }, user.email),
    h('a', { href: '#/profile', text: 'Profilim', onclick: () => profileMenu.classList.add('hidden') }),
    h('button', { class: 'dd-item', type: 'button', text: 'Çıkış Yap', onclick: logout }));
  const profileBtn = h('button', { class: 'profile-btn', type: 'button', 'aria-label': 'Profil menüsü', onclick: (e) => { e.stopPropagation(); bellMenu.classList.add('hidden'); profileMenu.classList.toggle('hidden'); } },
    h('span', { class: 'avatar', text: initials }),
    h('span', { class: 'profile-meta' }, h('strong', { text: user.fullName }), h('span', { text: roleLabel(user.role) })));
  document.addEventListener('click', () => { bellMenu.classList.add('hidden'); profileMenu.classList.add('hidden'); });

  content = h('div', { class: 'content' });
  const main = h('div', { class: 'main' },
    h('header', { class: 'topbar' },
      h('button', { class: 'icon-btn menu-btn', type: 'button', 'aria-label': 'Menüyü aç', onclick: openSidebar }, icon('menu')),
      titleEl, bellWrap, h('div', { class: 'profile-wrap' }, profileBtn, profileMenu)),
    h('main', {}, content));

  mount(document.getElementById('app'), h('div', { class: 'app' }, sidebar, backdrop, main));
}

async function start() {
  if (!session.token) return location.replace('/pages/login.html');
  try {
    ({ user } = await api('/auth/me'));
  } catch (err) {
    session.clear();
    return location.replace('/pages/login.html');
  }
  buildShell();
  window.addEventListener('hashchange', render);
  refreshBell();
  render();
}

start();
