const KEY = 'psnl-content-v3';
const MAX_VIDEO = 15;
export const HERO_H = 78;
export const IDB_HERO = 'idb:hero';
export const IDB_LOGO = 'idb:logo';
let data;
let page = 'home';
let stayFrozen = false;
let blobUrl = '';
let logoBlobUrl = '';
let marqueeResizeBound = false;
let marqueeFillFrame = 0;
const fileUrls = new Map();
const heroUrls = new Map();

const $ = id => document.getElementById(id);
const isAdmin = () => sessionStorage.getItem('admin') === '1';
const isEditing = () => isAdmin() && sessionStorage.getItem('preview') !== '1';
export function forceAdminLogout() {
  if (!isAdmin()) return false;
  sessionStorage.removeItem('admin');
  sessionStorage.removeItem('adminKey');
  sessionStorage.removeItem('adminVersion');
  sessionStorage.removeItem('preview');
  return true;
}
function sessionStale(live) {
  if (!isAdmin() || !live) return false;
  const liveVer = Number(live.authVersion || 0);
  const myVer = Number(sessionStorage.getItem('adminVersion') || 0);
  if (liveVer !== myVer) return true;
  const livePass = String(live.password || '').trim();
  const myPass = String(sessionStorage.getItem('adminKey') || '').trim();
  return !!(livePass && myPass && livePass !== myPass);
}
export const isTile = i => i.type === 'box' || i.type === 'button' || i.type === 'shape';
export const isSolid = i => i && (
  i.type === 'box' || i.type === 'button' || i.type === 'file' ||
  i.type === 'shape' || i.type === 'marquee' || i.type === 'text' ||
  (i.type === 'section' && page === 'home')
);
export const isCanvas = i => isSolid(i) || i?.type === 'text' || i?.type === 'background';

const GAP = 1.2;

export function overlap(a, b) {
  if (!isSolid(a) || !isSolid(b) || a.id === b.id) return false;
  if (a.group && a.group === b.group) return false;
  return a.x < b.x + (b.w || 0) + GAP && b.x < a.x + (a.w || 0) + GAP &&
    a.y < b.y + (b.h || 0) + GAP && b.y < a.y + (a.h || 0) + GAP;
}

export function packOf(item, items) {
  if (!item) return [];
  if (!item.group) return [item];
  return items.filter(i => i.group === item.group);
}

export function shiftItems(items, dx, dy) {
  items.forEach(i => {
    i.x = (Number(i.x) || 0) + dx;
    i.y = Math.max(0, (Number(i.y) || 0) + dy);
  });
}

export function pushHits(movers, items, movingIds) {
  if (!movers.some(isSolid)) return [];
  const moved = new Map();
  const maxPasses = Math.max(1, (items.length * (items.length - 1)) / 2);
  for (let pass = 0; pass < maxPasses; pass++) {
    let hit = null;
    for (let a = 0; a < items.length && !hit; a++) {
      if (!isSolid(items[a])) continue;
      for (let b = a + 1; b < items.length; b++) {
        if (!isSolid(items[b]) || !overlap(items[a], items[b])) continue;
        const aMoving = movingIds.has(items[a].id);
        const bMoving = movingIds.has(items[b].id);
        if (aMoving && bMoving) continue;
        hit = bMoving ? items[a] : items[b];
        break;
      }
    }
    if (!hit) break;

    const pack = packOf(hit, items);
    const packIds = new Set(pack.map(item => item.id));
    const left = Math.min(...pack.map(item => Number(item.x) || 0));
    const top = Math.min(...pack.map(item => Number(item.y) || 0));
    const right = Math.max(...pack.map(item => (Number(item.x) || 0) + (Number(item.w) || 16)));
    const bottom = Math.max(...pack.map(item => (Number(item.y) || 0) + (Number(item.h) || 12)));
    const target = {
      id: `arrangement-${hit.id}`,
      type: 'box',
      x: left,
      y: top,
      w: right - left,
      h: bottom - top
    };
    findSpot(target, items.filter(item => !packIds.has(item.id)));
    const dx = target.x - left;
    const dy = target.y - top;
    if (!dx && !dy) break;
    shiftItems(pack, dx, dy);
    pack.forEach(item => moved.set(item.id, item));
  }
  return [...moved.values()];
}

export function findSpot(item, items) {
  if (!isSolid(item)) return;
  const heroBlocks = page === 'home'
    ? getHeroes().filter(hero => hero.on !== false).map((hero, index) => ({
      id: `arrangement-hero-${hero.id || index}`,
      type: 'box',
      x: 0,
      y: Math.max(0, Number(hero.y) || 0),
      w: 100,
      h: Math.max(2, Number(hero.h) || HERO_H)
    }))
    : [];
  const others = [...items, ...heroBlocks].filter(other => isSolid(other) && other.id !== item.id);
  const fits = (x, y) => {
    const next = { ...item, x, y };
    return !others.some(o => overlap(next, o));
  };
  item.w = Math.max(2, Math.min(100, Number(item.w) || 16));
  item.h = Math.max(2, Number(item.h) || 12);
  item.x = Math.max(0, Math.min(100 - item.w, Number(item.x) || 0));
  item.y = Math.max(0, Number(item.y) || 0);
  if (fits(item.x, item.y)) return;
  const maxX = Math.max(0, 100 - item.w);
  const startY = Math.max(0, item.y);
  const lowestObstacle = others.reduce((max, other) =>
    Math.max(max, (Number(other.y) || 0) + (Number(other.h) || 0)), 0);
  const scanEnd = Math.max(startY + 240, lowestObstacle + item.h + GAP);
  for (let y = startY; y <= scanEnd; y += 2) {
    const x0 = y === startY ? item.x : 0;
    for (let x = x0; x <= maxX; x += 2) {
      if (fits(x, y)) {
        item.x = x;
        item.y = y;
        return;
      }
    }
  }
  for (let y = 0; y < startY; y += 2) {
    for (let x = 0; x <= maxX; x += 2) {
      if (fits(x, y)) {
        item.x = x;
        item.y = y;
        return;
      }
    }
  }
  item.x = 0;
  item.y = Math.max(startY, lowestObstacle + GAP);
}

export function pack(item, items) {
  findSpot(item, items);
}

function migrateTile(i) {
  if (!i || i.type === 'section') return;
  if (i.linkOn == null && isTile(i)) i.linkOn = false;
  if (i.x != null && i.w != null) {
    i.x = Number(i.x); i.y = Number(i.y); i.w = Number(i.w); i.h = Number(i.h);
    return;
  }
  if (isTile(i) && i.c != null) {
    i.x = (i.c / COLS) * 100;
    i.y = Math.max(0, (i.r || 0) * 8);
    i.w = Math.max(8, ((i.cw || 3) / COLS) * 100);
    i.h = Math.max(6, (i.ch || 3) * 8);
    return;
  }
  if (isTile(i)) {
    i.x = i.x ?? 8;
    i.y = i.y ?? 8;
    i.w = i.w ?? 22;
    i.h = i.h ?? 24;
  }
}

export function getData() { return data; }
export function slug() {
  const p = location.pathname.replace(/\/+$/, '') || '/';
  if (p === '/' || p === '/index.html') return 'home';
  return decodeURIComponent(p.slice(1));
}
export async function go(href, e) {
  if (e) e.preventDefault();
  if (!href) return;
  const url = new URL(href, location.origin);
  if (url.origin !== location.origin) { location.href = href; return; }
  const next = slugFromPath(url.pathname);
  if (page === 'home' && next !== 'home') pauseHero(true);
  history.pushState(null, '', url.pathname === '/' ? '/' : url.pathname);
  await render();
}
function slugFromPath(pathname) {
  const p = pathname.replace(/\/+$/, '') || '/';
  return p === '/' || p === '/index.html' ? 'home' : decodeURIComponent(p.slice(1));
}

export async function load() {
  try {
    localStorage.removeItem('psnl-content');
    localStorage.removeItem('psnl-content-v2');
  } catch {}
  let published = null;
  try {
    const r = await fetch('/api/content', { cache: 'no-store' });
    if (r.ok) published = await r.json();
  } catch {}
  if (sessionStale(published)) forceAdminLogout();
  if (!published?.pages) {
    try {
      published = await fetch('data/content.json', { cache: 'no-store' }).then(r => r.json());
    } catch {
      published = null;
    }
  }
  let local = null;
  try {
    const raw = localStorage.getItem(KEY);
    local = raw && raw.length < 1500000 ? JSON.parse(raw) : null;
  } catch {
    local = null;
  }
  const hasLive = Number(published?.publishedAt) > 0;
  const localDraft = isAdmin() && local?.pages && (!hasLive || (Number(local.updatedAt) || 0) > Number(published.publishedAt));
  data = localDraft ? local : (published?.pages ? published : local);
  if (!data?.pages) {
    data = await fetch('data/content.json', { cache: 'no-store' }).then(r => r.json());
  }
  if (published?.heroes?.length && data?.heroes) {
    published.heroes.forEach(pub => {
      if (!pub?.id || !/^https?:\/\//.test(pub.src || '')) return;
      const h = data.heroes.find(x => x.id === pub.id);
      if (!h) return;
      if (!h.src || h.src.startsWith('idb:')) {
        h.src = pub.src;
        if (pub.type) h.type = pub.type;
      }
    });
  }
  if (published?.media && !localDraft) await hydrateMedia(published.media);
  if (data) delete data.media;
  migrateHeroes(data);
  if (!data.store) data.store = { items: [], pages: [], photos: [] };
  if (!data.store.items) data.store.items = [];
  if (!data.store.pages) data.store.pages = [];
  if (!data.store.photos) data.store.photos = [];
  if (!data.brand) data.brand = { mode: 'name', logo: '', links: 'left' };
  if (data.brand.mode !== 'logo') data.brand.mode = 'name';
  if (!['left', 'center', 'right'].includes(data.brand.links)) data.brand.links = 'left';
  if (data.theme !== 'light') data.theme = 'dark';
  Object.values(data.pages).forEach(p => {
    (p.items || []).forEach(migrateTile);
  });
  if (!(data.layout >= 2)) {
    Object.values(data.pages).forEach(p => {
      (p.items || []).forEach(i => {
        if (i.y != null) i.y += 72;
      });
    });
    data.layout = 2;
  }
}

export function getHeroes() {
  migrateHeroes(data);
  return data.heroes;
}

function migrateHeroes(d) {
  if (!d) return;
  if (!Array.isArray(d.heroes) || !d.heroes.length) {
    const h = d.hero || { type: 'image', src: '', layers: [], on: true };
    d.heroes = [{ ...h, id: h.id || 'h1', on: h.on !== false }];
  }
  d.heroes.forEach((h, i) => {
    if (!h.id) h.id = 'h' + (i + 1);
    if (h.on == null) h.on = true;
    if (!h.layers) h.layers = [];
    if (h.h == null) h.h = HERO_H;
    if (h.y == null) h.y = i * (h.h || HERO_H);
    migrateHero(h);
  });
  d.hero = d.heroes[0];
}

function migrateHero(h) {
  if (Array.isArray(h.layers)) return;
  h.layers = [
    { id: 'title', kind: 'title', text: h.title || data.site || '', x: 10, y: 36, w: 80, h: 18, color: '#ffffff' }
  ];
  if (h.sub) h.layers.push({ id: 'sub', kind: 'text', text: h.sub, x: 15, y: 54, w: 70, h: 8, color: '#e8e8e8' });
  if (h.cta) h.layers.push({ id: 'cta', kind: 'cta', text: h.cta, href: h.ctaHref || '/work', x: 38, y: 58, w: 24, h: 9, color: '#ffffff' });
}

export function saveLocal() {
  if (!data) return;
  data.updatedAt = Date.now();
  const copy = { ...data };
  delete copy.media;
  try {
    localStorage.setItem(KEY, JSON.stringify(copy));
  } catch {}
}

function blobToData(file) {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(r.result);
    r.onerror = reject;
    r.readAsDataURL(file);
  });
}

function dataUrlToFile(rec, key) {
  const dataUrl = rec.data || rec;
  const [head, body] = String(dataUrl).split(',');
  const mime = rec.type || (head.match(/:(.*?);/) || [])[1] || 'application/octet-stream';
  const bin = atob(body || '');
  const arr = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
  return new File([arr], rec.name || key, { type: mime });
}

async function hydrateMedia(media) {
  if (!media) return;
  for (const [key, rec] of Object.entries(media)) {
    if (!rec || !(rec.data || typeof rec === 'string' && rec.startsWith('data:'))) continue;
    const file = dataUrlToFile(typeof rec === 'string' ? { data: rec } : rec, key);
    if (key === 'logo') await putLogoFile(file);
    else await putMedia(key, file);
  }
}

function mediaExt(file, kind) {
  const t = (file?.type || '').toLowerCase();
  const n = String(file?.name || '').toLowerCase();
  if (t.includes('webm') || n.endsWith('.webm')) return 'webm';
  if (t.includes('quicktime') || n.endsWith('.mov')) return 'mov';
  if (t.includes('ogg') && t.startsWith('video')) return 'ogv';
  if (t.includes('png') || n.endsWith('.png')) return 'png';
  if (t.includes('webp') || n.endsWith('.webp')) return 'webp';
  if (t.includes('gif') || n.endsWith('.gif')) return 'gif';
  if (t.includes('jpeg') || t.includes('jpg') || n.endsWith('.jpg') || n.endsWith('.jpeg')) return 'jpg';
  if (t.includes('pdf') || n.endsWith('.pdf') || kind === 'pdf') return 'pdf';
  if (kind === 'video' || t.startsWith('video/')) return 'mp4';
  if (t.startsWith('image/')) return 'jpg';
  return 'bin';
}

function authPassword() {
  return String(sessionStorage.getItem('adminKey') || data?.password || '').trim();
}

function authHeaders(extra) {
  const pass = authPassword();
  return {
    'Content-Type': 'application/json',
    Authorization: pass ? 'Bearer ' + pass : '',
    'x-psnl-password': pass,
    ...extra
  };
}

async function uploadLiveFile(pathname, file, password) {
  const tokenRes = await fetch('/api/upload', {
    method: 'POST',
    headers: authHeaders(),
    body: JSON.stringify({
      password: password || authPassword(),
      pathname,
      contentType: file.type || 'application/octet-stream'
    })
  });
  const tokenOut = await tokenRes.json().catch(() => ({}));
  if (!tokenRes.ok || !tokenOut.uploadUrl) {
    throw new Error(tokenOut.error || 'Could not start media upload');
  }
  const put = await fetch(tokenOut.uploadUrl, {
    method: 'PUT',
    body: file,
    headers: {
      'Content-Type': file.type || 'application/octet-stream',
      'x-content-type': file.type || 'application/octet-stream'
    }
  });
  if (!put.ok) throw new Error('Media upload failed');
  const info = await put.json().catch(() => ({}));
  return info.url || tokenOut.publicUrl;
}

async function collectMedia() {
  return {};
}

async function publishHostedFiles(payload) {
  const password = authPassword();
  for (const h of payload.heroes || []) {
    if (h.src && /^https?:\/\//.test(h.src)) continue;
    let file = null;
    if (typeof h.src === 'string' && h.src.startsWith('data:')) {
      try { file = dataUrlToFile(h.src, h.id + '.jpg'); } catch { file = null; }
    }
    if (!file) {
      const key = heroMediaKey(h);
      file = key
        ? await getMedia(key).catch(() => null) || (key === 'hero' ? await getHeroFile().catch(() => null) : null)
        : null;
    }
    if (!file) {
      if (typeof h.src === 'string' && h.src.startsWith('data:')) h.src = '';
      continue;
    }
    try {
      const pathname = `psnl/hero/${h.id}.${mediaExt(file, h.type)}`;
      const url = await uploadLiveFile(pathname, file, password);
      if (!url) continue;
      h.src = url;
      const live = (data.heroes || []).find(x => x.id === h.id);
      if (live) live.src = url;
    } catch {
      if (typeof h.src === 'string' && h.src.startsWith('data:')) h.src = '';
    }
  }
  for (const page of Object.values(payload.pages || {})) {
    for (const item of page.items || []) {
      if (item.type === 'file' && item.fileId && !(item.fileUrl && /^https?:\/\//.test(item.fileUrl))) {
        const file = await getMedia(item.fileId).catch(() => null);
        if (file) {
          try {
            const pathname = `psnl/file/${item.id}.${mediaExt(file)}`;
            const url = await uploadLiveFile(pathname, file, password);
            if (url) {
              item.fileUrl = url;
              const live = findItemById(item.id);
              if (live) live.fileUrl = url;
            }
          } catch {}
        }
      }
      if ((item.type === 'box' || item.type === 'shape' || item.type === 'background') && typeof item.photo === 'string' && item.photo.startsWith('data:')) {
        try {
          const file = dataUrlToFile(item.photo, item.id + '.jpg');
          const url = await uploadLiveFile(`psnl/photo/${item.id}.jpg`, file, password);
          if (url) {
            item.photo = url;
            const live = findItemById(item.id);
            if (live) live.photo = url;
          } else item.photo = '';
        } catch {
          item.photo = '';
        }
      }
      if (item.type === 'marquee') {
        for (const entry of item.entries || []) {
          if (entry.type !== 'image' || !String(entry.value || '').startsWith('data:')) continue;
          try {
            const file = dataUrlToFile(entry.value, item.id + '-logo.jpg');
            const url = await uploadLiveFile(`psnl/marquee/${item.id}-${(item.entries || []).indexOf(entry)}.jpg`, file, password);
            if (url) entry.value = url;
          } catch {
            entry.value = '';
          }
        }
      }
    }
  }
  if (payload.brand?.logo && String(payload.brand.logo).startsWith('data:')) {
    try {
      const file = dataUrlToFile(payload.brand.logo, 'logo.png');
      const url = await uploadLiveFile('psnl/photo/logo.png', file, password);
      if (url) {
        payload.brand.logo = url;
        if (data.brand) data.brand.logo = url;
      } else payload.brand.logo = '';
    } catch {
      payload.brand.logo = '';
    }
  }
}

export async function publishLive() {
  saveLocal();
  const payload = JSON.parse(JSON.stringify(data));
  delete payload.media;
  payload.password = authPassword() || payload.password;
  if (payload.store?.photos) {
    payload.store.photos = payload.store.photos.map(p => ({ id: p.id, name: p.name, mediaId: p.mediaId }));
  }
  await publishHostedFiles(payload);
  Object.values(payload.pages || {}).forEach(p => {
    (p.items || []).forEach(i => {
      if (typeof i.photo === 'string' && i.photo.startsWith('data:')) i.photo = '';
      if (i.type === 'marquee') {
        (i.entries || []).forEach(entry => {
          if (typeof entry.value === 'string' && entry.value.startsWith('data:')) entry.value = '';
        });
      }
    });
  });
  (payload.heroes || []).forEach(h => {
    if (typeof h.src === 'string' && h.src.startsWith('data:')) h.src = '';
  });
  let body = JSON.stringify({ password: authPassword(), data: payload });
  if (body.length > 3500000) {
    Object.values(payload.pages || {}).forEach(p => {
      (p.items || []).forEach(i => { if (typeof i.photo === 'string' && i.photo.length > 20000) i.photo = ''; });
    });
    body = JSON.stringify({ password: authPassword(), data: payload });
  }
  const r = await fetch('/api/content', {
    method: 'POST',
    headers: authHeaders(),
    body
  });
  const out = await r.json().catch(() => ({}));
  if (!r.ok || !out.ok) {
    const err = new Error(out.error || (r.status === 413 ? 'Too large to publish' : 'Publish failed'));
    err.status = r.status;
    throw err;
  }
  data.publishedAt = out.publishedAt || Date.now();
  saveLocal();
  return out;
}

export function uid() {
  return 'i' + Math.random().toString(36).slice(2, 8);
}

function pageData() {
  if (!data.pages[page]) data.pages[page] = { items: [] };
  return data.pages[page];
}

async function resolveLogo(brand) {
  if (brand?.mode !== 'logo' || !brand.logo) return '';
  if (brand.logo !== IDB_LOGO) return brand.logo;
  const file = await getLogoFile();
  if (!file) return '';
  if (logoBlobUrl) URL.revokeObjectURL(logoBlobUrl);
  logoBlobUrl = URL.createObjectURL(file);
  return logoBlobUrl;
}

async function nav() {
  document.title = data.site;
  const brand = data.brand || { mode: 'name', logo: '', links: 'left' };
  const align = ['left', 'center', 'right'].includes(brand.links) ? brand.links : 'left';
  const bar = $('site-nav');
  if (bar) bar.dataset.links = align;
  const el = document.querySelector('.brand');
  const logoSrc = await resolveLogo(brand);
  if (brand.mode === 'logo' && logoSrc) {
    el.classList.add('has-logo');
    el.innerHTML = `<img alt="${esc(data.site)}" src="${esc(logoSrc)}">`;
  } else {
    el.classList.remove('has-logo');
    el.textContent = data.site;
  }
  const stored = new Set((data.store?.pages || []).map(p => p.slug));
  $('nav-links').innerHTML = (data.nav || []).map((n, i) => {
    const slug = String(n.href || '').replace(/^\/+/, '').replace(/\/+$/, '');
    if (slug && stored.has(slug)) return '';
    const href = n.href && String(n.href).trim() ? n.href : '/';
    const label = (n.label && String(n.label).trim()) || 'Link';
    return `<a href="${esc(href)}" data-link data-nav="${i}">${esc(label)}</a>`;
  }).join('');
  applyTheme();
  const menuBtn = $('nav-menu');
  if (menuBtn && !menuBtn.dataset.bound) {
    menuBtn.dataset.bound = '1';
    menuBtn.onclick = e => {
      e.preventDefault();
      e.stopPropagation();
      const bar = $('site-nav');
      const open = !bar.classList.contains('menu-open');
      bar.classList.toggle('menu-open', open);
      menuBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
    };
  }
  const themeBtn = $('theme-toggle');
  if (themeBtn) {
    themeBtn.onclick = e => {
      e.preventDefault();
      e.stopPropagation();
      const next = currentTheme() === 'light' ? 'dark' : 'light';
      sessionStorage.setItem('theme', next);
      if (isAdmin()) {
        data.theme = next;
        saveLocal();
      }
      applyTheme();
    };
  }
  document.body.classList.toggle('is-owner', isAdmin());
  document.body.classList.toggle('is-admin', isEditing());
  $('admin-bar').hidden = !isAdmin();
  if (isAdmin()) {
    $('admin-bar').classList.toggle('min', sessionStorage.getItem('adminBarMin') === '1');
    const btn = $('bar-toggle');
    if (btn) btn.textContent = $('admin-bar').classList.contains('min') ? 'Open' : 'Minimize';
    const peek = $('preview-toggle');
    if (peek) peek.textContent = isEditing() ? 'View site' : 'Edit site';
    const off = $('hero-off');
    if (off) off.hidden = !(isEditing() && page === 'home' && getHeroes().some(h => h.on !== false));
    const addHero = document.querySelector('[data-act="hero-add"]');
    if (addHero) addHero.hidden = false;
  }
}

export function currentTheme() {
  const stored = sessionStorage.getItem('theme');
  if (stored === 'light' || stored === 'dark') return stored;
  return data?.theme === 'light' ? 'light' : 'dark';
}

export function applyTheme() {
  const light = currentTheme() === 'light';
  const root = document.documentElement;
  root.classList.toggle('theme-light', light);
  root.classList.toggle('theme-dark', !light);
  document.body.classList.toggle('theme-light', light);
  document.body.classList.toggle('theme-dark', !light);
  root.style.colorScheme = light ? 'light' : 'dark';
  const themeBtn = $('theme-toggle');
  if (themeBtn) themeBtn.textContent = light ? 'Dark' : 'Light';
}

export function contentBottom() {
  const items = pageData().items || [];
  const itemBot = items.reduce((m, i) => Math.max(m, (Number(i.y) || 0) + (Number(i.h) || 0)), 0);
  const heroBot = getHeroes().filter(h => h.on !== false).reduce((m, h) => Math.max(m, (Number(h.y) || 0) + (Number(h.h) || HERO_H)), 0);
  return Math.max(itemBot, heroBot);
}

function pauseHero(resetStay) {
  document.querySelectorAll('#heroes video').forEach(v => v.pause());
  if (resetStay) stayFrozen = false;
}

export function resetHeroPlay() { stayFrozen = false; }

function heroMediaKey(h) {
  if (!h?.src) return '';
  if (h.src === IDB_HERO || h.src === 'idb:hero') return 'hero';
  if (h.src.startsWith('idb:hero:')) return 'hero:' + h.src.slice('idb:hero:'.length);
  return '';
}

async function resolveSrc(h) {
  if (!h.src) return '';
  const key = heroMediaKey(h);
  if (!key) return h.src;
  const file = await getMedia(key).catch(() => null) || (key === 'hero' ? await getHeroFile().catch(() => null) : null);
  if (!file) return '';
  const prev = heroUrls.get(h.id);
  if (prev) URL.revokeObjectURL(prev);
  const url = URL.createObjectURL(file);
  heroUrls.set(h.id, url);
  return url;
}

function idb() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open('psnl', 1);
    req.onupgradeneeded = () => req.result.createObjectStore('media');
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}
export async function putHeroFile(file) {
  const db = await idb();
  await new Promise((resolve, reject) => {
    const tx = db.transaction('media', 'readwrite');
    tx.objectStore('media').put(file, 'hero');
    tx.oncomplete = resolve;
    tx.onerror = () => reject(tx.error);
  });
}
export async function getHeroFile() {
  const db = await idb();
  return new Promise((resolve, reject) => {
    const q = db.transaction('media').objectStore('media').get('hero');
    q.onsuccess = () => resolve(q.result || null);
    q.onerror = () => reject(q.error);
  });
}
export async function delHeroFile() {
  const db = await idb();
  await new Promise((resolve, reject) => {
    const tx = db.transaction('media', 'readwrite');
    tx.objectStore('media').delete('hero');
    tx.oncomplete = resolve;
    tx.onerror = () => reject(tx.error);
  });
}
export async function putLogoFile(file) {
  const db = await idb();
  await new Promise((resolve, reject) => {
    const tx = db.transaction('media', 'readwrite');
    tx.objectStore('media').put(file, 'logo');
    tx.oncomplete = resolve;
    tx.onerror = () => reject(tx.error);
  });
}
export async function getLogoFile() {
  const db = await idb();
  return new Promise((resolve, reject) => {
    const q = db.transaction('media').objectStore('media').get('logo');
    q.onsuccess = () => resolve(q.result || null);
    q.onerror = () => reject(q.error);
  });
}
export async function delLogoFile() {
  const db = await idb();
  await new Promise((resolve, reject) => {
    const tx = db.transaction('media', 'readwrite');
    tx.objectStore('media').delete('logo');
    tx.oncomplete = resolve;
    tx.onerror = () => reject(tx.error);
  });
}
export async function putMedia(key, file) {
  const db = await idb();
  await new Promise((resolve, reject) => {
    const tx = db.transaction('media', 'readwrite');
    tx.objectStore('media').put(file, key);
    tx.oncomplete = resolve;
    tx.onerror = () => reject(tx.error);
  });
}
export async function getMedia(key) {
  const db = await idb();
  return new Promise((resolve, reject) => {
    const q = db.transaction('media').objectStore('media').get(key);
    q.onsuccess = () => resolve(q.result || null);
    q.onerror = () => reject(q.error);
  });
}
export async function delMedia(key) {
  const db = await idb();
  await new Promise((resolve, reject) => {
    const tx = db.transaction('media', 'readwrite');
    tx.objectStore('media').delete(key);
    tx.oncomplete = resolve;
    tx.onerror = () => reject(tx.error);
  });
}

async function hero() {
  const wrap = $('heroes');
  if (!wrap) return;
  const home = page === 'home';
  const all = getHeroes().filter(h => h.on !== false);
  const show = home && all.length;
  document.body.classList.toggle('hero-on', !!show);
  wrap.hidden = !show;
  if (!show) {
    wrap.querySelectorAll('video').forEach(v => { v.pause(); v.removeAttribute('src'); v.load?.(); });
    wrap.innerHTML = '';
    return;
  }
  const seen = new Set();
  const nodes = [];
  for (const h of all) {
    seen.add(h.id);
    const src = await resolveSrc(h);
    const playSrc = src || '';
    let el = wrap.querySelector(`.hero[data-hero="${h.id}"]`);
    const keepVideo = el
      && el.dataset.playSrc === playSrc
      && el.dataset.type === (h.type || 'image')
      && (h.type !== 'video' || el.querySelector('video'));
    const tools = isEditing() ? `
      <button type="button" class="hero-move" data-hero-move="${esc(h.id)}">Move banner</button>
      <div class="hero-tools">
        <button type="button" data-hero-import="${esc(h.id)}">Import photo or video</button>
        <button type="button" data-hero-add-text="${esc(h.id)}">Add text</button>
        ${h.src ? `<button type="button" class="ghost" data-hero-media-off="${esc(h.id)}">Remove media</button>` : ''}
        <button type="button" class="ghost" data-hero-del="${esc(h.id)}">Remove banner</button>
      </div>` : '';
    const layers = `<div class="hero-layers">${(h.layers || []).map(l => layerMarkup(l, h.id)).join('')}</div>`;
    el = el || document.createElement('section');
    el.className = 'hero';
    el.classList.toggle('hero-empty', !src && !(h.layers || []).length);
    el.dataset.hero = h.id;
    el.dataset.src = h.src || '';
    el.dataset.type = h.type || 'image';
    el.dataset.playSrc = playSrc;
    el.style.top = `${Number(h.y) || 0}vh`;
    el.style.height = `${Number(h.h) || HERO_H}vh`;
    if (!keepVideo) {
      const media = src
        ? (h.type === 'video'
          ? `<video class="hero-media" muted autoplay playsinline webkit-playsinline preload="auto" src="${esc(src)}"></video>`
          : `<img class="hero-media" alt="" src="${esc(src)}">`)
        : '';
      el.innerHTML = `${tools}${media}${layers}`;
      if (h.type === 'video' && src) playOrFreeze(el.querySelector('video'));
    } else {
      el.querySelectorAll('.hero-move, .hero-tools').forEach(n => n.remove());
      if (tools) el.insertAdjacentHTML('afterbegin', tools);
      const layerEl = el.querySelector('.hero-layers');
      if (layerEl) layerEl.outerHTML = layers;
      else el.insertAdjacentHTML('beforeend', layers);
    }
    nodes.push(el);
  }
  [...wrap.querySelectorAll('.hero')].forEach(el => {
    if (!seen.has(el.dataset.hero)) {
      el.querySelectorAll('video').forEach(v => v.pause());
      el.remove();
    }
  });
  nodes.forEach((el, i) => {
    if (wrap.children[i] !== el) wrap.insertBefore(el, wrap.children[i] || null);
  });
}

function layerMarkup(l, heroId) {
  const fontSize = Number(l.fontSize);
  const textStyle = Number.isFinite(fontSize) && fontSize > 0
    ? ` style="font-size:${Math.max(10, Math.min(100, fontSize))}cqh"`
    : '';
  const style = `left:${l.x}%;top:${l.y}%;width:${l.w}%;height:${l.h}%;color:${esc(l.color || '#fff')}`;
  const href = l.kind === 'cta' && !isEditing() ? ` href="${esc(l.href || '/')}" data-link` : '';
  const tag = l.kind === 'cta' && !isEditing() ? 'a' : 'div';
  const edit = isEditing() ? ' contenteditable="true"' : '';
  const ui = isEditing() ? `<i class="handle"></i><button type="button" class="kill" data-kill-layer="${l.id}">×</button>` : '';
  return `<${tag} class="hero-layer ${l.kind || 'text'}${heroTextClass(l)}" data-layer="${l.id}" data-hero="${esc(heroId || '')}" style="${style}"${href}>
    <span${edit}${textStyle}>${esc(l.text)}</span>${ui}
  </${tag}>`;
}

function freezeVideo(video) {
  const end = Math.min(video.duration || MAX_VIDEO, MAX_VIDEO);
  if (Number.isFinite(end) && end > 0.05) video.currentTime = end - 0.05;
  video.pause();
  stayFrozen = true;
}

function playOrFreeze(video) {
  if (!video || video.dataset.heroBound === '1') return;
  video.dataset.heroBound = '1';
  video.muted = true;
  video.defaultMuted = true;
  video.autoplay = true;
  video.playsInline = true;
  video.setAttribute('muted', '');
  video.setAttribute('autoplay', '');
  video.setAttribute('playsinline', '');
  video.setAttribute('webkit-playsinline', '');
  video.addEventListener('timeupdate', () => {
    if (video.currentTime >= MAX_VIDEO) freezeVideo(video);
  });
  video.addEventListener('ended', () => freezeVideo(video));
  if (stayFrozen) {
    if (video.readyState >= 1) freezeVideo(video);
    else video.addEventListener('loadedmetadata', () => freezeVideo(video), { once: true });
    return;
  }
  const start = () => {
    if (stayFrozen) {
      freezeVideo(video);
      return;
    }
    if (!video.paused && video.currentTime > 0.05) return;
    video.muted = true;
    video.play().catch(() => {
      const host = video.closest('.hero');
      if (!host || host.querySelector('.hero-play')) return;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'hero-play';
      btn.textContent = 'Play';
      btn.onclick = e => {
        e.preventDefault();
        e.stopPropagation();
        video.muted = true;
        video.play().catch(() => {});
        btn.remove();
      };
      host.appendChild(btn);
    });
  };
  if (video.readyState >= 2) start();
  else video.addEventListener('canplay', start, { once: true });
}

async function items() {
  const app = $('app');
  const list = pageData().items;
  list.forEach(place);
  if (page === 'home') list.filter(i => i.type === 'section').forEach(section => findSpot(section, list));
  const background = list.find(i => i.type === 'background');
  const flow = list.filter(i => i.type === 'section' && page !== 'home').map(itemMarkup).join('');
  const canvas = list.filter(i => isCanvas(i) && i.type !== 'background').map(itemMarkup).join('');
  const bottom = Math.max(100, contentBottom() + 10, 100);
  app.className = 'page' + (page === 'home' ? ' home' : '');
  app.style.minHeight = page === 'home' ? `${bottom}vh` : '';
  const site = $('site');
  if (site) site.style.minHeight = page === 'home' ? `max(calc(100vh - var(--nav-h)), ${bottom}vh)` : '';
  app.innerHTML = `
    ${background ? itemMarkup(background) : ''}
    <div class="flow">${flow}</div>
    <div class="stage" id="stage" style="min-height:${bottom}vh">${canvas}</div>`;
  fillMarquees(app);
  await hydrateFiles(list);
}

function fillMarquees(root) {
  if (!root) return;
  if (!marqueeResizeBound) {
    window.addEventListener('resize', scheduleMarqueeFill);
    window.addEventListener('marquee:resize', scheduleMarqueeFill);
    marqueeResizeBound = true;
  }
  const viewportWidth = document.documentElement.clientWidth || window.innerWidth;
  root.querySelectorAll('.marquee-item.edge-to-edge').forEach(item => {
    const parent = item.offsetParent;
    if (!parent || !viewportWidth) return;
    const rect = parent.getBoundingClientRect();
    item.style.setProperty('--marquee-left', `${-rect.left - parent.clientLeft}px`);
    item.style.setProperty('--marquee-width', `${viewportWidth}px`);
  });
  const items = [...root.querySelectorAll('.marquee-item')];
  items.forEach(item => {
    const track = item.querySelector('.marquee-track');
    const first = track?.children[0];
    const second = track?.children[1];
    if (!first || !second) return;
    const vertical = track.dataset.direction === 'up-to-down' || track.dataset.direction === 'down-to-up';
    const originals = [...first.children].filter(unit => unit.dataset.marqueeFillClone !== 'true');
    first.querySelectorAll('[data-marquee-fill-clone]').forEach(unit => unit.remove());
    fitMarqueeText(item, first);
    const frame = vertical ? item.clientHeight : item.clientWidth;
    const extent = () => vertical ? first.scrollHeight : first.scrollWidth;
    let current = extent();
    let passes = 0;
    while (current < frame && originals.length && passes < 100) {
      originals.forEach(unit => {
        const clone = unit.cloneNode(true);
        clone.dataset.marqueeFillClone = 'true';
        first.appendChild(clone);
      });
      const next = extent();
      if (next <= current) break;
      current = next;
      passes += 1;
    }
    second.innerHTML = first.innerHTML;
    first.querySelectorAll('img').forEach(image => {
      if (image.complete || image.dataset.marqueeFillBound) return;
      image.dataset.marqueeFillBound = 'true';
      image.addEventListener('load', () => fillMarquees(root), { once: true });
    });
  });
}

function scheduleMarqueeFill() {
  if (marqueeFillFrame) return;
  marqueeFillFrame = requestAnimationFrame(() => {
    marqueeFillFrame = 0;
    fillMarquees($('app'));
  });
}

function fitMarqueeText(item, group) {
  const maxWidth = Math.max(1, item.clientWidth * 0.8);
  const maxHeight = Math.max(1, item.clientHeight * 0.8);
  const baseFontSize = parseFloat(getComputedStyle(group).fontSize);
  if (!Number.isFinite(baseFontSize) || baseFontSize <= 0) return;

  group.querySelectorAll('.marquee-unit').forEach(unit => {
    if (unit.querySelector('img')) return;
    unit.style.removeProperty('font-size');
    const rect = unit.getBoundingClientRect();
    const scale = Math.min(1, maxWidth / Math.max(1, rect.width), maxHeight / Math.max(1, rect.height));
    if (scale < 1) unit.style.fontSize = `${baseFontSize * scale}px`;
  });
}

function place(i) {
  if ((i.type === 'box' || i.type === 'shape') && i.photo && i.photoFitVersion !== 1) {
    if (Number(i.zoom) === 1.2) i.zoom = 1;
    i.photoFitVersion = 1;
  }
  if (i.type === 'section') {
    if (page !== 'home') return;
    const heroBottom = getHeroes().filter(hero => hero.on !== false).reduce((max, hero) =>
      Math.max(max, (Number(hero.y) || 0) + (Number(hero.h) || HERO_H)), 0);
    if (i.x == null) i.x = 4;
    if (i.y == null) i.y = heroBottom + 2;
    if (i.w == null) i.w = 84;
    if (i.h == null) i.h = 20;
    return;
  }
  if (i.type === 'background') {
    if (!i.color) i.color = '#ffffff';
    if (i.photo == null) i.photo = '';
    ['topInset', 'rightInset', 'bottomInset', 'leftInset'].forEach(key => {
      if (i[key] == null) i[key] = 0;
    });
    return;
  }
  if (i.type === 'text') {
    if (i.x == null) i.x = 10;
    if (i.y == null) i.y = 10;
    if (i.w == null) i.w = 32;
    if (i.h == null) i.h = 12;
    if (!i.color) i.color = '#ffffff';
    return;
  }
  if (i.type === 'file') {
    if (i.x == null) i.x = 8;
    if (i.y == null) i.y = 12;
    if (i.w == null) i.w = 28;
    if (i.h == null) i.h = 24;
    return;
  }
  if (i.type === 'shape') {
    if (i.x == null) i.x = 10;
    if (i.y == null) i.y = 12;
    if (i.w == null) i.w = 18;
    if (i.h == null) i.h = 18;
    if (!i.shape) i.shape = 'rect';
    if (!i.color) i.color = '#e3292e';
    return;
  }
  if (i.type === 'marquee') {
    if (i.x == null) i.x = 8;
    if (i.y == null) i.y = 12;
    if (i.w == null) i.w = 56;
    if (i.h == null) i.h = 12;
    if (!Array.isArray(i.entries)) i.entries = [{ type: 'text', value: 'Your brand' }];
    if (i.fullWidth == null) i.fullWidth = true;
    if (i.fadeEdges == null) i.fadeEdges = true;
    if (i.hoverEffect == null) i.hoverEffect = false;
    if (i.fullWidth) {
      i.x = 0;
      i.w = 100;
    }
    return;
  }
  migrateTile(i);
}

function itemStyle(i) {
  return `left:${i.x}%;top:${i.y}vh;width:${i.w}%;height:${i.h}vh;order:${Math.round(Number(i.y) || 0)}`;
}

function isThemeDefaultColor(item, defaults) {
  if (item.colorMode === 'theme') return true;
  if (item.colorMode === 'custom') return false;
  const color = String(item.color || '').trim().toLowerCase();
  return !color || defaults.includes(color);
}

function themeTextClass(item, defaults = ['#fff', '#ffffff', '#000', '#000000', '#e8e8e8']) {
  return isThemeDefaultColor(item, defaults) ? ' theme-follow-text' : '';
}

function heroTextClass(layer) {
  const color = String(layer.color || '#fff').trim().toLowerCase();
  return ['#fff', '#ffffff', '#000', '#000000', 'white', 'black', '#e8e8e8'].includes(color)
    ? ' theme-follow-text'
    : '';
}

function themeSurfaceClass(item, defaults = ['#fff', '#ffffff', '#000', '#000000']) {
  return isThemeDefaultColor(item, defaults) ? ' theme-follow-surface' : '';
}

function chrome(i) {
  if (!isEditing()) return '';
  return `<i class="handle"></i><button type="button" class="kill" data-kill="${i.id}">×</button>`;
}

export function photoStyle(i) {
  const z = Math.max(1, Number(i.zoom) || 1);
  const panRange = (z - 1) * 50;
  const rawX = i.px == null ? 50 : Number(i.px);
  const rawY = i.py == null ? 50 : Number(i.py);
  const x = Math.max(50 - panRange, Math.min(50 + panRange, Number.isFinite(rawX) ? rawX : 50));
  const y = Math.max(50 - panRange, Math.min(50 + panRange, Number.isFinite(rawY) ? rawY : 50));
  return `width:${z * 100}%;height:${z * 100}%;max-width:none;left:${x}%;top:${y}%;transform:translate(-50%,-50%)`;
}

function itemMarkup(i) {
  const grouped = i.group ? ' grouped' : '';
  if (i.type === 'section') {
    if (page === 'home') {
      return `<section class="tile section-item${grouped}" data-id="${i.id}" style="${itemStyle(i)}">
        <h2 ${edit('title', i.id)}>${esc(i.title)}</h2>
        <p ${edit('body', i.id)}>${esc(i.body)}</p>
        ${chrome(i)}
      </section>`;
    }
    return `<section data-id="${i.id}">
      <h2 ${edit('title', i.id)}>${esc(i.title)}</h2>
      <p ${edit('body', i.id)}>${esc(i.body)}</p>
      ${isEditing() ? `<button type="button" class="kill" data-kill="${i.id}">×</button>` : ''}
    </section>`;
  }
  if (i.type === 'background') {
    const top = Math.max(0, Math.min(100, Number(i.topInset) || 0));
    const right = Math.max(0, Math.min(50, Number(i.rightInset) || 0));
    const bottom = Math.max(0, Math.min(100, Number(i.bottomInset) || 0));
    const left = Math.max(0, Math.min(50, Number(i.leftInset) || 0));
    const photo = i.photo && i.photo.length < 900000
      ? `<img class="page-background-image" alt="" src="${esc(i.photo)}">`
      : '';
    return `<div class="page-background${grouped}${themeSurfaceClass(i)}" data-id="${i.id}"
      style="top:${top}vh;right:${right}%;bottom:${bottom}vh;left:${left}%;background-color:${esc(i.color || '#ffffff')}">
      ${photo}
    </div>`;
  }
  if (i.type === 'text') {
    const style = `${itemStyle(i)};color:${esc(i.color || '#fff')}`;
    const fontSize = Number(i.fontSize);
    const textStyle = Number.isFinite(fontSize) && fontSize > 0
      ? ` style="font-size:${Math.max(10, Math.min(100, fontSize))}cqh"`
      : '';
    return `<div class="free-text${grouped}${themeTextClass(i)}" data-id="${i.id}" style="${style}">
      <span ${edit('body', i.id)}${textStyle}>${esc(i.body)}</span>${chrome(i)}
    </div>`;
  }
  if (i.type === 'marquee') {
    const entries = Array.isArray(i.entries) ? i.entries : [];
    const content = entries.filter(entry => entry.type !== 'image' || entry.value).map(entry => entry.type === 'image'
      ? `<span class="marquee-unit"><img alt="" src="${esc(entry.value || '')}"></span>`
      : `<span class="marquee-unit">${esc(entry.value || '')}</span>`).join('');
    const direction = ['left-to-right', 'right-to-left', 'up-to-down', 'down-to-up'].includes(i.direction)
      ? i.direction
      : 'left-to-right';
    const effect = ['drop', 'glow', 'echo'].includes(i.effect) ? i.effect : '';
    const vertical = direction === 'up-to-down' || direction === 'down-to-up';
    const itemClasses = `${grouped}${themeTextClass(i)}${effect ? ` effect-${effect}` : ''}${i.fullWidth ? ' edge-to-edge' : ''}${i.hoverEffect ? ' hover-items' : ''}`;
    const fadeClass = i.fadeEdges === false ? '' : vertical ? ' fade-vertical' : ' fade-horizontal';
    const fontSize = Math.max(10, Math.min(100, Number(i.fontSize) || 42));
    const fontWeight = Math.max(300, Math.min(900, Number(i.fontWeight) || 600));
    const duration = Math.max(4, Math.min(120, Number(i.duration) || 24));
    const contentStyle = `color:${esc(i.color || '#ffffff')};--marquee-font-size:${fontSize}cqh;font-weight:${fontWeight}`;
    return `<div class="tile marquee-item${itemClasses}" data-id="${i.id}" style="${itemStyle(i)};--marquee-duration:${duration}s;${contentStyle}">
      <div class="marquee-window${fadeClass}">
        <div class="marquee-track" data-direction="${direction}">
          <div class="marquee-group">${content}</div>
          <div class="marquee-group" aria-hidden="true">${content}</div>
        </div>
      </div>
      ${chrome(i)}
    </div>`;
  }
  if (i.type === 'button') {
    const href = !isEditing() && i.linkOn && i.href ? ` href="${esc(i.href)}" data-link` : '';
    const tag = href ? 'a' : 'div';
    const fontSize = Number(i.fontSize);
    const textStyle = Number.isFinite(fontSize) && fontSize > 0
      ? ` style="font-size:${Math.max(10, Math.min(100, fontSize))}cqh"`
      : '';
    const label = isEditing() ? `<span ${edit('text', i.id)}${textStyle}>${esc(i.text || 'Button')}</span>` : `<span${textStyle}>${esc(i.text || 'Button')}</span>`;
    return `<${tag} class="tile btn-item${grouped}${themeSurfaceClass(i)}" data-id="${i.id}" style="${itemStyle(i)};background:${esc(i.color || '#e3292e')}"${href}>
      ${label}${chrome(i)}
    </${tag}>`;
  }
  if (i.type === 'file') return fileMarkup(i, grouped);
  if (i.type === 'shape') {
    const img = i.photo && i.photo.length < 900000
      ? `<img alt="" src="${esc(i.photo)}" style="${photoStyle(i)}">`
      : '';
    return `<div class="tile shape-item shape-${esc(i.shape || 'rect')}${grouped}${themeSurfaceClass(i)}" data-id="${i.id}" style="${itemStyle(i)};background:${esc(i.color || '#e3292e')}">
      ${img}${chrome(i)}
    </div>`;
  }
  const href = !isEditing() && i.linkOn && i.href ? ` href="${esc(i.href)}" data-link` : '';
  const tag = href ? 'a' : 'div';
  const img = i.photo && i.photo.length < 900000
    ? `<img alt="" src="${esc(i.photo)}" style="${photoStyle(i)}">`
    : '';
  const bg = i.color ? `;background:${esc(i.color)}` : '';
  return `<${tag} class="tile box${grouped}${themeSurfaceClass(i, ['#fff', '#ffffff', '#000', '#000000', '#141414'])}" data-id="${i.id}" style="${itemStyle(i)}${bg}"${href}>
    ${img}${chrome(i)}
  </${tag}>`;
}

function fileKind(i) {
  const t = String(i.fileType || '').toLowerCase();
  const n = String(i.fileName || '').toLowerCase();
  if (t.startsWith('image/') || /\.(png|jpe?g|gif|webp|svg|bmp)$/.test(n)) return 'image';
  if (t.startsWith('video/') || /\.(mp4|webm|mov|m4v)$/.test(n)) return 'video';
  if (t.startsWith('audio/') || /\.(mp3|wav|ogg|m4a)$/.test(n)) return 'audio';
  if (t.includes('pdf') || n.endsWith('.pdf')) return 'pdf';
  return 'file';
}

function fileExt(i) {
  const name = String(i.fileName || '');
  const ext = (name.includes('.') ? name.split('.').pop() : '') || i.ext || '';
  return (ext || 'FILE').toUpperCase().slice(0, 6);
}

function fileSize(n) {
  const x = Number(n) || 0;
  if (!x) return '';
  if (x < 1024) return x + ' B';
  if (x < 1048576) return (x / 1024).toFixed(1) + ' KB';
  return (x / 1048576).toFixed(1) + ' MB';
}

function fileMarkup(i, grouped) {
  const has = !!(i.fileId || i.fileUrl);
  const kind = fileExt(i);
  const name = i.title || i.fileName || (isEditing() ? 'Drop in a file' : 'File');
  const meta = has ? `${kind}${i.fileSize ? ' · ' + fileSize(i.fileSize) : ''}` : 'Viewers can open and download it';
  const actions = has ? `
    <div class="file-actions">
      <button type="button" data-file-view="${esc(i.id)}">View</button>
      <button type="button" data-file-dl="${esc(i.id)}">Download</button>
    </div>` : (isEditing() ? `<div class="file-actions"><span>Import from Store or the panel</span></div>` : '');
  return `<div class="tile file-card${grouped}${has ? ' has-file' : ''}" data-id="${i.id}" data-file-kind="${fileKind(i)}" style="${itemStyle(i)}">
    <div class="file-preview" data-file-preview></div>
    <div class="file-body">
      <span class="file-kind">${esc(has ? kind : 'FILE')}</span>
      <strong>${esc(name)}</strong>
      <em>${esc(meta)}</em>
      ${actions}
    </div>
    ${chrome(i)}
  </div>`;
}

function findItemById(id) {
  for (const p of Object.values(data.pages || {})) {
    const hit = (p.items || []).find(i => i.id === id);
    if (hit) return hit;
  }
  return null;
}

function fileGuessType(item, blob) {
  const t = String(item?.fileType || blob?.type || '').trim();
  if (t && t !== 'application/octet-stream') return t;
  const n = String(item?.fileName || '').toLowerCase();
  if (n.endsWith('.pdf') || fileKind(item) === 'pdf') return 'application/pdf';
  if (n.endsWith('.png')) return 'image/png';
  if (n.endsWith('.jpg') || n.endsWith('.jpeg')) return 'image/jpeg';
  if (n.endsWith('.webp')) return 'image/webp';
  if (n.endsWith('.mp4')) return 'video/mp4';
  return t || 'application/octet-stream';
}

async function loadFileBlob(item) {
  if (!item) return null;
  if (item.fileId) {
    const local = await getMedia(item.fileId).catch(() => null);
    if (local) return local;
  }
  const src = item.fileUrl && /^https?:\/\//.test(item.fileUrl) ? item.fileUrl : '';
  if (!src) return null;
  const paths = [src];
  if (/public\.blob\.vercel-storage\.com\/psnl\/file\//.test(src)) {
    paths.unshift(`/api/file?src=${encodeURIComponent(src)}&name=${encodeURIComponent(item.fileName || 'file.pdf')}`);
  }
  for (const url of paths) {
    try {
      const r = await fetch(url, { cache: 'no-store' });
      if (!r.ok) continue;
      const raw = await r.blob();
      return new File([raw], item.fileName || 'file', { type: fileGuessType(item, raw) });
    } catch {}
  }
  return null;
}

async function renderPdfPages(container, file) {
  const pdfjs = await import('https://cdnjs.cloudflare.com/ajax/libs/pdf.js/4.10.38/pdf.min.mjs');
  pdfjs.GlobalWorkerOptions.workerSrc = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/4.10.38/pdf.worker.min.mjs';
  const data = new Uint8Array(await file.arrayBuffer());
  const pdf = await pdfjs.getDocument({ data }).promise;
  const wrap = document.createElement('div');
  wrap.className = 'pdf-pages';
  const max = Math.min(pdf.numPages, 40);
  for (let n = 1; n <= max; n++) {
    const page = await pdf.getPage(n);
    const viewport = page.getViewport({ scale: 1.35 });
    const canvas = document.createElement('canvas');
    canvas.width = viewport.width;
    canvas.height = viewport.height;
    await page.render({ canvasContext: canvas.getContext('2d'), viewport }).promise;
    wrap.appendChild(canvas);
  }
  container.innerHTML = '';
  container.appendChild(wrap);
}

async function fileBlobUrl(item) {
  if (!item) return '';
  if (fileUrls.has(item.id)) return fileUrls.get(item.id);
  const file = await loadFileBlob(item);
  if (!file) return '';
  const url = URL.createObjectURL(file);
  fileUrls.set(item.id, url);
  return url;
}

async function hydrateFiles(list) {
  fileUrls.forEach(url => URL.revokeObjectURL(url));
  fileUrls.clear();
  for (const i of list.filter(x => x.type === 'file' && x.fileId)) {
    const node = document.querySelector(`.file-card[data-id="${i.id}"]`);
    if (!node) continue;
    const url = await fileBlobUrl(i);
    if (!url) continue;
    const kind = fileKind(i);
    const preview = node.querySelector('[data-file-preview]');
    if (kind === 'image') preview.innerHTML = `<img alt="" src="${esc(url)}">`;
    else if (kind === 'video') preview.innerHTML = `<video src="${esc(url)}" muted playsinline loop></video>`;
    else if (kind === 'audio') preview.innerHTML = `<div class="file-wave"></div>`;
    node.classList.add('ready');
  }
}

async function openFileModal(id) {
  const item = findItemById(id);
  const file = await loadFileBlob(item);
  if (!file) return;
  const kind = fileKind(item);
  const modal = $('file-modal');
  const body = $('file-modal-body');
  const title = $('file-modal-title');
  if (!modal || !body) return;
  closeFileModal(true);
  title.textContent = item.title || item.fileName || 'File';
  modal.hidden = false;
  if (history.state?.fileModal !== true) history.pushState({ fileModal: true }, '', location.pathname + location.search);
  if (kind === 'pdf') {
    body.innerHTML = '<p class="file-fallback">Opening PDF…</p>';
    try {
      await renderPdfPages(body, file);
    } catch {
      body.innerHTML = `<div class="file-fallback"><p>This PDF cannot be previewed here.</p><button type="button" data-file-dl="${esc(item.id)}">Download ${esc(item.fileName || 'file')}</button></div>`;
    }
    return;
  }
  const url = URL.createObjectURL(file);
  modal.dataset.url = url;
  if (kind === 'image') body.innerHTML = `<img alt="" src="${esc(url)}">`;
  else if (kind === 'video') body.innerHTML = `<video src="${esc(url)}" controls autoplay playsinline></video>`;
  else if (kind === 'audio') body.innerHTML = `<audio src="${esc(url)}" controls autoplay></audio>`;
  else body.innerHTML = `<div class="file-fallback"><p>Preview is not available for this file type.</p><button type="button" data-file-dl="${esc(item.id)}">Download ${esc(item.fileName || 'file')}</button></div>`;
}

async function downloadFileItem(id) {
  const item = findItemById(id);
  const file = await loadFileBlob(item);
  if (!file) return;
  const url = URL.createObjectURL(file);
  const a = document.createElement('a');
  a.href = url;
  a.download = item.fileName || file.name || 'file';
  a.rel = 'noopener';
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

function closeFileModal(fromHistory) {
  const modal = $('file-modal');
  if (!modal || modal.hidden) return;
  modal.hidden = true;
  const url = modal.dataset.url;
  $('file-modal-body').innerHTML = '';
  if (url && url.startsWith('blob:')) URL.revokeObjectURL(url);
  modal.dataset.url = '';
  if (!fromHistory && history.state?.fileModal) history.back();
}

function bindFileModal() {
  const modal = $('file-modal');
  const close = $('file-modal-close');
  if (close) close.onclick = e => {
    e.preventDefault();
    e.stopPropagation();
    closeFileModal();
  };
  if (modal) modal.addEventListener('click', e => {
    if (e.target === modal) closeFileModal();
  });
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape' && modal && !modal.hidden) closeFileModal();
  });
}

function edit(field, id) {
  return isEditing() ? `contenteditable="true" data-field="${field}" data-id="${id}"` : '';
}

function esc(s) {
  return String(s || '').replace(/[&<>"']/g, c => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[c]));
}

function knownPage(name) {
  if (!name || name === 'home') return true;
  if (data?.pages && Object.prototype.hasOwnProperty.call(data.pages, name)) return true;
  return (data.nav || []).some(n => slugFromPath(String(n.href || '')) === name);
}

export async function render() {
  const next = slug();
  const parked = (data.store?.pages || []).some(p => p.slug === next);
  if (parked && !data.pages[next] && !isEditing()) {
    history.replaceState(null, '', '/');
    page = 'home';
  } else if (next !== 'home' && !knownPage(next)) {
    history.replaceState(history.state, '', '/');
    page = 'home';
  } else {
    if (next !== page) hideDrawerSafe();
    page = next;
  }
  await nav();
  await hero();
  await items();
}

function hideDrawerSafe() {
  const d = $('drawer');
  if (d) {
    d.hidden = true;
    d.classList.remove('is-open');
  }
}

export { $, KEY, isAdmin, isEditing, pageData };

window.addEventListener('popstate', () => {
  const modal = $('file-modal');
  if (modal && !modal.hidden) {
    closeFileModal(true);
    return;
  }
  if (page === 'home' && slug() !== 'home') pauseHero(true);
  render();
});

document.addEventListener('click', e => {
  const bar = $('site-nav');
  if (bar?.classList.contains('menu-open') && !e.target.closest('#site-nav')) {
    bar.classList.remove('menu-open');
    $('nav-menu')?.setAttribute('aria-expanded', 'false');
  }
  const view = e.target.closest('[data-file-view]');
  const dl = e.target.closest('[data-file-dl]');
  if (view || dl) {
    e.preventDefault();
    e.stopPropagation();
    const id = (view || dl).getAttribute(view ? 'data-file-view' : 'data-file-dl');
    if (view) openFileModal(id);
    else downloadFileItem(id);
    return;
  }
  const themeBtn = e.target.closest('#theme-toggle');
  if (themeBtn) {
    e.preventDefault();
    e.stopPropagation();
    const next = currentTheme() === 'light' ? 'dark' : 'light';
    sessionStorage.setItem('theme', next);
    if (isAdmin()) {
      data.theme = next;
      saveLocal();
    }
    applyTheme();
    return;
  }
  const a = e.target.closest('[data-link]');
  if (!a) return;
  $('site-nav')?.classList.remove('menu-open');
  $('nav-menu')?.setAttribute('aria-expanded', 'false');
  if (isEditing() && a.closest('.nav')) {
    e.preventDefault();
    return;
  }
  if (isEditing() && (a.classList.contains('box') || a.classList.contains('btn-item') || a.classList.contains('hero-layer'))) return;
  go(a.getAttribute('href'), e);
});

let lastSessionCheck = 0;
async function checkAdminSession() {
  if (!isAdmin()) return;
  const now = Date.now();
  if (now - lastSessionCheck < 5000) return;
  lastSessionCheck = now;
  try {
    const r = await fetch('/api/content', { cache: 'no-store' });
    if (!r.ok) return;
    const live = await r.json();
    if (sessionStale(live)) {
      forceAdminLogout();
      hideDrawerSafe();
      await render();
    }
  } catch {}
}

window.addEventListener('focus', () => { checkAdminSession(); });
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) checkAdminSession();
});

load().then(async () => {
  applyTheme();
  const params = new URLSearchParams(location.search);
  const reset = params.get('reset');
  if (reset && data?.resetToken && reset === data.resetToken) {
    forceAdminLogout();
    $('reset-modal').hidden = false;
  }
  const pwAction = params.get('pw_action');
  const pwToken = params.get('pw_token');
  if (pwAction && pwToken) {
    history.replaceState(null, '', location.pathname);
    if (pwAction === 'confirm') {
      const modal = $('confirm-pass-modal');
      if (modal) {
        modal.hidden = false;
        $('confirm-pass-err').hidden = true;
        $('confirm-pass-yes').onclick = async () => {
          $('confirm-pass-yes').disabled = true;
          $('confirm-pass-yes').textContent = 'Authorizing…';
          try {
            const r = await fetch('/api/content', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ action: 'confirm-password', token: pwToken })
            });
            const result = await r.json().catch(() => ({}));
            if (r.ok && result.ok) {
              forceAdminLogout();
              $('confirm-pass-title').textContent = 'Password changed';
              $('confirm-pass-msg').textContent = 'The admin password has been updated. All active admin sessions have been logged out.';
              $('confirm-pass-yes').hidden = true;
              $('confirm-pass-no').textContent = 'Close';
              await render();
            } else {
              $('confirm-pass-err').hidden = false;
              $('confirm-pass-err').textContent = result.error || 'Authorization failed.';
              $('confirm-pass-yes').disabled = false;
              $('confirm-pass-yes').textContent = 'Confirm & Log Out All';
            }
          } catch {
            $('confirm-pass-err').hidden = false;
            $('confirm-pass-err').textContent = 'Network error. Please try again.';
            $('confirm-pass-yes').disabled = false;
            $('confirm-pass-yes').textContent = 'Confirm & Log Out All';
          }
        };
        $('confirm-pass-no').onclick = async () => {
          try {
            await fetch('/api/content', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ action: 'cancel-password', token: pwToken })
            });
          } catch {}
          modal.hidden = true;
        };
      }
    } else if (pwAction === 'cancel') {
      try {
        await fetch('/api/content', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'cancel-password', token: pwToken })
        });
      } catch {}
    }
  }
  try {
    const { initAdmin } = await import('./admin.js?v=65');
    initAdmin();
  } catch (err) {
    console.error(err);
  }
  bindFileModal();
  await render();
}).catch(err => console.error(err));
