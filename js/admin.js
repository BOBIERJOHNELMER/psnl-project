import {
  $, getData, saveLocal, publishLive, render, uid, isAdmin, isEditing, pageData, getHeroes, applyTheme, currentTheme,
  IDB_LOGO, putLogoFile, getLogoFile, delLogoFile,
  putMedia, getMedia, delMedia, resetHeroPlay, HERO_H, contentBottom, photoStyle,
  overlap, findSpot, go, isSolid, packOf, pushHits, forceAdminLogout
} from './main.js?v=65';

let picked = new Set();
let cropItem;
let fileItem;
let skipClickUntil = 0;
let storeTab = 'bin';
let imageEdit = null;
let pendingPhotoDrop = null;
let storePhotoUrls = [];
const COLOR_SWATCHES = [
  ['White', '#ffffff'], ['Black', '#000000'], ['Gray', '#808080'],
  ['Red', '#e53935'], ['Orange', '#fb8c00'], ['Yellow', '#fdd835'],
  ['Green', '#43a047'], ['Teal', '#00acc1'], ['Blue', '#1e88e5'],
  ['Purple', '#8e24aa'], ['Pink', '#d81b60'], ['Brown', '#6d4c41']
];

function openAdminLogin() {
  if (isAdmin()) return;
  const modal = $('login-modal');
  if (!modal || !modal.hidden) return;
  $('login-err').hidden = true;
  $('login-pass').value = '';
  modal.hidden = false;
  $('login-pass').focus();
}

function applyFontSize(item, root) {
  const input = field(root, 'fontSize');
  if (input) item.fontSize = clamp(Number(input.value) || 10, 10, 100);
}

export function initAdmin() {
  /* Hold Ctrl and press Z and Right Arrow, in either order. */
  const chord = { z: false, right: false };
  const isZ = e => e.code === 'KeyZ' || e.key === 'z' || e.key === 'Z';
  const isRight = e => e.code === 'ArrowRight' || e.key === 'ArrowRight';
  const typingIn = e => e.target?.closest?.('input, textarea, [contenteditable="true"]');
  document.addEventListener('keydown', e => {
    if (e.repeat || typingIn(e)) return;
    const ctrl = e.ctrlKey || e.metaKey;
    if (!ctrl) {
      chord.z = false;
      chord.right = false;
      return;
    }
    if (isZ(e)) {
      chord.z = true;
      e.preventDefault();
    }
    if (isRight(e)) chord.right = true;
    if (!(chord.z && chord.right)) return;
    e.preventDefault();
    e.stopPropagation();
    chord.z = false;
    chord.right = false;
    openAdminLogin();
  });
  document.addEventListener('keyup', e => {
    if (isZ(e)) chord.z = false;
    if (isRight(e)) chord.right = false;
    if (e.key === 'Control' || e.key === 'Meta') {
      chord.z = false;
      chord.right = false;
    }
  });
  window.addEventListener('blur', () => {
    chord.z = false;
    chord.right = false;
  });
  $('login-cancel').onclick = () => { $('login-modal').hidden = true; };
  $('login-form').onsubmit = async e => {
    e.preventDefault();
    const pass = String($('login-pass').value || '').trim();
    let liveVersion = 0;
    let ok = false;
    try {
      const r = await fetch('/api/content', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        cache: 'no-store',
        body: JSON.stringify({ action: 'login', password: pass })
      });
      const live = await r.json().catch(() => ({}));
      if (r.ok && live.ok) {
        ok = true;
        liveVersion = Number(live.authVersion || 0);
      } else if (r.status === 404) {
        ok = !!(pass && pass === String(getData()?.password || '').trim());
      }
    } catch {
      ok = !!(pass && pass === String(getData()?.password || '').trim());
    }
    if (!ok) {
      $('login-err').hidden = false;
      return;
    }
    getData().password = pass;
    sessionStorage.setItem('adminKey', pass);
    sessionStorage.setItem('admin', '1');
    sessionStorage.setItem('adminVersion', String(liveVersion));
    sessionStorage.removeItem('preview');
    $('login-modal').hidden = true;
    saveLocal();
    render();
  };
  $('reset-form')?.addEventListener('submit', e => {
    e.preventDefault();
    const a = $('reset-pass').value;
    const b = $('reset-ok').value;
    const err = $('reset-err');
    if (a.length < 4 || a !== b) {
      err.hidden = false;
      err.textContent = a !== b ? 'Passwords do not match.' : 'Use at least 4 characters.';
      return;
    }
    getData().password = a;
    getData().resetToken = '';
    saveLocal();
    history.replaceState(null, '', location.pathname);
    $('reset-modal').hidden = true;
  });
  $('reset-cancel')?.addEventListener('click', () => {
    $('reset-modal').hidden = true;
    history.replaceState(null, '', location.pathname);
  });

  $('admin-bar').onclick = e => {
    const btn = e.target.closest('[data-act]');
    const act = btn?.getAttribute('data-act');
    if (act && actions[act]) actions[act]();
  };
  $('sel-bar').onclick = e => {
    const btn = e.target.closest('[data-act]');
    const act = btn?.getAttribute('data-act');
    if (act && actions[act]) actions[act]();
  };

  document.addEventListener('click', e => {
    if (!isEditing()) return;
    if (hitPath(e, '.admin-bar, .sel-bar, .drawer, .drawer-resizer, .modal, .hero-tools, .handle')) return;
    if (Date.now() < skipClickUntil) {
      e.preventDefault();
      e.stopPropagation();
      const hit = e.target.closest('.page-background, .box, .section-item, .free-text, .btn-item, .file-card, .shape-item, .marquee-item');
      if (hit?.dataset.id && !picked.has(hit.dataset.id)) choose(hit.dataset.id, addKey(e));
      const item = hit?.dataset.id && pageData().items.find(i => i.id === hit.dataset.id);
      if (item?.type === 'marquee') drawerMarquee(item);
      skipClickUntil = 0;
      return;
    }
    const kill = e.target.closest('.kill');
    if (kill) {
      e.preventDefault();
      e.stopPropagation();
      removeThing(kill.dataset.kill, kill.dataset.killLayer);
      return;
    }
    if (imageEdit && !e.target.closest('.img-edit')) {
      endImageCrop();
      return;
    }
    if (e.target.closest('#site-nav')) {
      if (e.target.closest('#theme-toggle') || e.target.closest('#nav-menu')) return;
      e.preventDefault();
      drawerNav(e.target.closest('[data-nav]')?.dataset.nav);
      return;
    }
    const hit = e.target.closest('.page-background, .box, .section-item, .free-text, .btn-item, .file-card, .shape-item, .marquee-item');
    if (hit) {
      if (e.target.closest('.file-actions')) return;
      e.preventDefault();
      choose(hit.dataset.id, addKey(e));
      const item = pageData().items.find(i => i.id === hit.dataset.id);
      if (item?.type === 'marquee') drawerMarquee(item);
      return;
    }
    if (e.target.closest('.hero-layer')) return;
    clearSelection();
  });

  document.addEventListener('focusout', e => {
    const el = e.target.closest('[contenteditable]');
    if (!el) return;
    const layer = el.closest('[data-layer]');
    if (layer) {
      const found = findLayer(layer.dataset.layer);
      if (found) found.layer.text = el.innerText.trim();
      return;
    }
    const wrap = el.closest('[data-id]');
    const item = pageData().items.find(i => i.id === (wrap?.dataset.id || el.dataset.id));
    if (!item) return;
    if (item.type === 'text') item.body = el.innerText;
    else if (el.dataset.field) item[el.dataset.field] = el.innerText;
    else if (item.type === 'button') item.text = el.innerText.trim();
  });

  $('heroes')?.addEventListener('click', e => {
    if (!isEditing()) return;
    const heroEl = e.target.closest('.hero');
    const hid = heroEl?.dataset.hero;
    if (e.target.closest('[data-hero-import]')) {
      $('hero-file').dataset.hero = hid || e.target.getAttribute('data-hero-import');
      $('hero-file').click();
      return;
    }
    if (e.target.closest('[data-hero-add-text]')) {
      addHeroText(e.target.getAttribute('data-hero-add-text') || hid);
      return;
    }
    if (e.target.closest('[data-hero-media-off]')) {
      removeHeroMedia(e.target.getAttribute('data-hero-media-off') || hid);
      return;
    }
    if (e.target.closest('[data-hero-del]')) {
      removeHeroBanner(e.target.getAttribute('data-hero-del') || hid);
      return;
    }
    if (e.target.closest('[data-kill-layer]')) {
      removeThing(null, e.target.getAttribute('data-kill-layer'));
      return;
    }
    if (e.target.closest('.hero-move')) return;
    const layer = e.target.closest('[data-layer]');
    if (layer) selectLayer(layer.dataset.layer);
    else if (!e.target.closest('.hero-tools, .kill')) selectLayer(null);
  });
  $('heroes')?.addEventListener('input', e => {
    if (e.target.type !== 'color') return;
    const layer = e.target.closest('[data-layer]');
    const found = findLayer(layer?.dataset.layer);
    if (!found) return;
    found.layer.color = e.target.value;
    layer.style.color = found.layer.color;
  });
  $('heroes')?.addEventListener('dragover', e => { if (isEditing()) e.preventDefault(); });
  $('heroes')?.addEventListener('drop', e => {
    if (!isEditing()) return;
    e.preventDefault();
    const file = e.dataTransfer.files[0];
    const hid = e.target.closest('.hero')?.dataset.hero;
    if (file) importHero(file, hid);
  });
  const hf = $('hero-file');
  if (hf) hf.onchange = () => {
    const file = hf.files[0];
    const hid = hf.dataset.hero;
    hf.value = '';
    hf.dataset.hero = '';
    if (file) importHero(file, hid);
  };
  const bf = $('box-file');
  if (bf) bf.onchange = async () => {
    const file = bf.files[0];
    bf.value = '';
    if (!file || !cropItem || !file.type.startsWith('image/')) return;
    cropItem.photo = cropItem.type === 'background' ? await compressPhoto(file) : await fileToData(file);
    cropItem.zoom = 1;
    cropItem.px = 50;
    cropItem.py = 50;
    saveLocal();
    render();
    choose(cropItem.id, false);
  };
  const lf = $('logo-file');
  if (lf) lf.onchange = async () => {
    const file = lf.files[0];
    lf.value = '';
    if (!file || !file.type.startsWith('image/')) return;
    const s = getData();
    if (!s.brand) s.brand = { mode: 'logo', logo: '', links: 'left' };
    await putLogoFile(file);
    s.brand.mode = 'logo';
    s.brand.logo = IDB_LOGO;
    saveLocal();
    await render();
    drawerNav();
  };
  const pf = $('tpl-photo-file');
  if (pf) pf.onchange = async () => {
    const files = [...(pf.files || [])];
    pf.value = '';
    if (files.length) await importStorePhotos(files);
  };
  const mf = $('marquee-file');
  if (mf) mf.onchange = async () => {
    const files = [...(mf.files || [])].filter(file => file.type.startsWith('image/'));
    const item = pageData().items.find(i => i.id === mf.dataset.item);
    const entryIndex = mf.dataset.entryIndex;
    mf.value = '';
    mf.dataset.item = '';
    mf.dataset.entryIndex = '';
    if (!files.length || !item) return;
    const entries = [];
    for (const file of files) entries.push({ type: 'image', value: await compressPhoto(file) });
    if (entryIndex !== '' && item.entries[Number(entryIndex)]) {
      item.entries[Number(entryIndex)] = entries.shift();
    }
    item.entries.push(...entries);
    saveLocal();
    await render();
    drawerMarquee(item);
  };
  const wf = $('widget-file');
  if (wf) wf.onchange = async () => {
    const file = wf.files[0];
    wf.value = '';
    if (!file || !fileItem) return;
    const prev = fileItem.fileId;
    const key = 'file:' + uid();
    await putMedia(key, file);
    fileItem.fileId = key;
    fileItem.fileName = file.name;
    fileItem.fileType = file.type || '';
    fileItem.fileSize = file.size;
    if (prev) await purgeFile({ type: 'file', fileId: prev, id: fileItem.id });
    if (!fileItem.title || fileItem.title === 'File') fileItem.title = file.name.replace(/\.[^.]+$/, '');
    saveLocal();
    await render();
    choose(fileItem.id, false);
  };
  document.addEventListener('pointerdown', e => {
    if (!isEditing()) return;
    if (e.target.closest('.kill, .admin-bar, .sel-bar, .drawer, .drawer-resizer, .modal, .nav')) return;
    const heroMove = e.target.closest('.hero-move');
    if (heroMove) {
      e.preventDefault();
      const hid = heroMove.getAttribute('data-hero-move') || heroMove.closest('.hero')?.dataset.hero;
      const h = getHeroes().find(x => x.id === hid);
      const el = heroMove.closest('.hero');
      if (h && el) grabHero(e, el, h);
      return;
    }
    const layer = e.target.closest('.hero-layer');
    if (layer) {
      const found = findLayer(layer.dataset.layer);
      if (!found) return;
      const stage = layer.closest('.hero').getBoundingClientRect();
      selectLayer(found.layer.id);
      if (e.target.closest('.handle')) resizeItem(e, layer, found.layer, stage);
      else grab(e, layer, found.layer, stage, true);
      return;
    }
    const cropBox = e.target.closest('.img-edit');
    if (cropBox && imageEdit) {
      e.preventDefault();
      panImage(e, imageEdit.item, cropBox);
      return;
    }
    const hit = e.target.closest('.page-background, .box, .section-item, .free-text, .btn-item, .file-card, .shape-item, .marquee-item');
    if (!hit) return;
    if (e.target.closest('.file-actions')) return;
    const item = pageData().items.find(i => i.id === hit.dataset.id);
    if (!item) return;
    if (item.type === 'background') return;
    const stage = ($('site') || $('stage')).getBoundingClientRect();
    const add = addKey(e);
    if (e.target.closest('.handle')) {
      choose(item.id, add);
      skipClickUntil = Date.now() + 600;
      resizeItem(e, hit, item, stage);
      return;
    }
    if (add || !e.target.closest('[contenteditable], input, label')) e.preventDefault();
    choose(item.id, add);
    skipClickUntil = Date.now() + 600;
    if (!add && e.target.closest('[contenteditable], input, label')) return;
    grab(e, hit, item, stage, false);
  });
  document.addEventListener('dblclick', e => {
    if (!isEditing()) return;
    const hit = e.target.closest('.box, .shape-item');
    if (!hit || e.target.closest('.kill, .handle, .drawer, .admin-bar')) return;
    const item = pageData().items.find(i => i.id === hit.dataset.id);
    if (!item?.photo) return;
    e.preventDefault();
    startImageCrop(item, hit);
  });
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape' && imageEdit) endImageCrop();
  });
  document.addEventListener('wheel', e => {
    if (!isEditing() || !imageEdit) return;
    if (!e.target.closest('.img-edit')) return;
    e.preventDefault();
    const item = imageEdit.item;
    item.zoom = clamp((Number(item.zoom) || 1) + (e.deltaY > 0 ? -0.1 : 0.1), 1, 5);
    paintPhoto(item);
    const root = document.querySelector(`#drawer [data-gid="${item.id}"]`) || $('drawer');
    const z = field(root, 'zoom');
    if (z) z.value = item.zoom;
  }, { passive: false });
  bindDrawerChrome();
  bindPanelDragging($('admin-bar'), 'adminToolbar');
  bindPanelDragging($('sel-bar'), 'selectionPanel');
}

const actions = {
  add() {
    $('admin-bar').classList.toggle('add-open');
  },
  box() { addItem({ type: 'box', w: 22, h: 22, text: 'Box', href: '/', linkOn: false, photo: '', zoom: 1, px: 50, py: 50 }); },
  background() {
    let item = pageData().items.find(i => i.type === 'background');
    if (!item) {
      item = {
        id: uid(),
        type: 'background',
        color: '#ffffff',
        colorMode: 'theme',
        photo: '',
        topInset: 0,
        rightInset: 0,
        bottomInset: 0,
        leftInset: 0
      };
      pageData().items.unshift(item);
      saveLocal();
    }
    closeAdd();
    render().then(() => {
      choose(item.id, false);
      drawerItem(item);
    });
  },
  button() { addItem({ type: 'button', w: 16, h: 7, text: 'Button', href: '/', linkOn: true, color: '#e3292e', colorMode: 'theme' }); },
  text() { addItem({ type: 'text', w: 28, h: 8, body: 'Text', color: '#ffffff', colorMode: 'theme' }); },
  section() {
    addItem({ type: 'section', title: 'Section', body: '', w: 84, h: 20 });
  },
  store() { closeAdd(); drawerStore(); },
  nav() { closeAdd(); drawerNav(); },
  panel() { closeAdd(); openSelectionDrawer(); },
  group() {
    const items = pageData().items.filter(i => picked.has(i.id));
    if (items.length < 2 || items.some(i => i.type === 'background')) return;
    const gid = uid();
    items.forEach(i => { i.group = gid; });
    saveLocal();
    keepDrawer();
    openSelectionDrawer();
    restorePicked();
  },
  ungroup() {
    pageData().items.forEach(i => { if (picked.has(i.id)) delete i.group; });
    saveLocal();
    keepDrawer();
    openSelectionDrawer();
    restorePicked();
  },
  password() { closeAdd(); drawerHero(); },
  hero() { closeAdd(); drawerHero(); },
  theme() {
    const next = currentTheme() === 'light' ? 'dark' : 'light';
    setTheme(next);
    render();
  },
  'hero-add'() {
    const list = getHeroes();
    const y = contentBottom() > 4 ? contentBottom() + 2 : 0;
    list.push({
      id: uid(),
      type: 'image',
      src: '',
      on: true,
      y,
      h: HERO_H,
      layers: []
    });
    closeAdd();
    saveLocal();
    resetHeroPlay();
    render();
  },
  'hero-remove'() {
    const list = getHeroes();
    const live = list.filter(h => h.on !== false);
    const last = live[live.length - 1];
    if (last) last.on = false;
    closeAdd();
    saveLocal();
    render();
  },
  preview() {
    if (!isAdmin()) return;
    if (isEditing()) sessionStorage.setItem('preview', '1');
    else sessionStorage.removeItem('preview');
    hideDrawer();
    picked.clear();
    closeAdd();
    updateSelBar();
    render();
  },
  toggle() {
    const bar = $('admin-bar');
    bar.classList.toggle('min');
    sessionStorage.setItem('adminBarMin', bar.classList.contains('min') ? '1' : '0');
    $('bar-toggle').textContent = bar.classList.contains('min') ? 'Open' : 'Minimize';
  },
  async save() {
    saveLocal();
    $('save-msg').textContent = 'Publishing…';
    try {
      await publishLive();
      $('save-msg').textContent = 'Live for everyone';
    } catch (err) {
      $('save-msg').textContent = err.status === 413
        ? 'Too large to publish. Use a smaller photo.'
        : err.status === 401
          ? 'Wrong live password. Log out and sign in with the current site password.'
          : (err.message && err.message !== 'Publish failed' ? err.message : 'Could not publish live');
    }
    setTimeout(() => { $('save-msg').textContent = ''; }, 4000);
  },
  export() {
    saveLocal();
    const blob = new Blob([JSON.stringify(getData(), null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'content.json';
    a.click();
  },
  logout() {
    sessionStorage.removeItem('admin');
    sessionStorage.removeItem('adminKey');
    sessionStorage.removeItem('preview');
    hideDrawer();
    render();
  }
};

function closeAdd() {
  $('admin-bar')?.classList.remove('add-open');
}

function addItem(extra) {
  const items = pageData().items;
  const n = items.filter(i => i.type !== 'background').length;
  const isHome = pageData() === getData().pages.home;
  const underHero = isHome
    ? getHeroes().filter(hero => hero.on !== false).reduce((max, hero) =>
      Math.max(max, (Number(hero.y) || 0) + (Number(hero.h) || HERO_H)), 0)
    : 0;
  const item = {
    id: uid(),
    x: 4 + (n % 5) * 8,
    y: Math.max(8, underHero + 2) + (n % 5) * 6,
    ...extra
  };
  items.push(item);
  findSpot(item, items);
  hideDrawer();
  closeAdd();
  skipClickUntil = Date.now() + 400;
  saveLocal();
  render().then(() => choose(item.id, false));
}

function stash() {
  const s = getData();
  if (!s.store) s.store = { items: [], pages: [], photos: [] };
  if (!s.store.items) s.store.items = [];
  if (!s.store.pages) s.store.pages = [];
  if (!s.store.photos) s.store.photos = [];
  return s.store;
}

function linkedSlug(item) {
  if (!item?.linkOn && item?.kind !== 'cta') return '';
  const slug = String(item.href || '').replace(/^\/+/, '').replace(/\/+$/, '');
  if (!slug || slug === 'home' || slug === 'index.html') return '';
  return slug;
}

function askStore(msg) {
  return new Promise(resolve => {
    const m = $('confirm-modal');
    $('confirm-msg').textContent = msg;
    m.hidden = false;
    const done = v => {
      m.hidden = true;
      resolve(v);
    };
    $('confirm-store').onclick = () => done('store');
    $('confirm-delete').onclick = () => done('delete');
    $('confirm-cancel').onclick = () => done('cancel');
  });
}

function fileIdUsed(fileId, exceptId) {
  if (!fileId) return false;
  const s = getData();
  const lists = [...Object.values(s.pages || {}).map(p => p.items || []), s.store?.items || []];
  for (const pg of s.store?.pages || []) lists.push(pg.data?.items || []);
  return lists.some(arr => arr.some(i => i.fileId === fileId && i.id !== exceptId));
}

async function purgeFile(item) {
  if (item?.type === 'file' && item.fileId && !fileIdUsed(item.fileId, item.id)) {
    await delMedia(item.fileId);
  }
}

async function removeThing(id, layerId) {
  if (layerId) {
    getHeroes().forEach(h => {
      h.layers = (h.layers || []).filter(l => l.id !== layerId);
    });
    hideDrawer();
    saveLocal();
    render();
    return;
  }
  if (!id) return;
  const p = pageData();
  const item = p.items.find(i => i.id === id);
  if (!item) return;
  const slug = linkedSlug(item);
  const pageExists = slug && getData().pages[slug];
  const msg = pageExists
    ? 'Do you want to store this item and its page instead of deleting them?'
    : 'Do you want to store this item instead of deleting it?';
  const choice = await askStore(msg);
  if (choice === 'cancel') return;
  if (choice === 'store') storeItem(item, slug);
  else {
    await purgeFile(item);
    wipeItem(item, slug);
  }
  picked.delete(id);
  hideDrawer();
  saveLocal();
  render();
}

function storeItem(item, slug) {
  const bin = stash();
  const p = pageData();
  p.items = p.items.filter(i => i.id !== item.id);
  bin.items.push({ ...JSON.parse(JSON.stringify(item)), _from: slugFromHere() });
  if (slug) storePage(slug);
}

function wipeItem(item, slug) {
  const p = pageData();
  p.items = p.items.filter(i => i.id !== item.id);
  if (slug) wipePage(slug);
}

function slugFromHere() {
  const p = location.pathname.replace(/\/+$/, '') || '/';
  return p === '/' || p === '/index.html' ? 'home' : decodeURIComponent(p.slice(1));
}

function storePage(slug) {
  if (!slug || slug === 'home') return;
  const s = getData();
  const page = s.pages[slug];
  if (!page) return;
  const bin = stash();
  if (!bin.pages.some(p => p.slug === slug)) {
    const label = (s.nav || []).find(n => n.href === '/' + slug || n.href === slug)?.label || slug;
    bin.pages.push({ slug, label, data: JSON.parse(JSON.stringify(page)) });
  }
  delete s.pages[slug];
  s.nav = (s.nav || []).filter(n => n.href !== '/' + slug && n.href !== slug);
}

function wipePage(slug) {
  if (!slug || slug === 'home') return;
  const s = getData();
  delete s.pages[slug];
  s.nav = (s.nav || []).filter(n => n.href !== '/' + slug && n.href !== slug);
  const bin = stash();
  bin.pages = bin.pages.filter(p => p.slug !== slug);
}

function restoreStoredItem(entry, x, y) {
  const item = JSON.parse(JSON.stringify(entry));
  delete item._from;
  item.id = uid();
  item.x = clamp(x, 0, 90);
  item.y = Math.max(0, y);
  pageData().items.push(item);
  findSpot(item, pageData().items);
}

function restoreStoredPage(entry) {
  const s = getData();
  s.pages[entry.slug] = JSON.parse(JSON.stringify(entry.data || { items: [] }));
  stash().pages = stash().pages.filter(p => p.slug !== entry.slug);
}

async function drawerStore(tab) {
  if (tab) storeTab = tab;
  keepDrawer();
  const d = $('drawer');
  d.hidden = false;
  const bin = stash();
  const on = (ok, extra = 'ghost') => ok ? '' : extra;
  if (storeTab === 'template') {
    storePhotoUrls.forEach(url => URL.revokeObjectURL(url));
    storePhotoUrls = [];
    const photoCards = (await Promise.all((bin.photos || []).map(async (p, i) => {
      const file = p.mediaId ? await getMedia(p.mediaId).catch(() => null) : null;
      const src = file ? URL.createObjectURL(file) : (p.photo || '');
      if (src && src.startsWith('blob:')) storePhotoUrls.push(src);
      const thumb = src ? `<img class="tpl-thumb" alt="" src="${attr(src)}">` : '<i class="tpl-mark">PIC</i>';
      return `<div class="store-card tpl-card" data-store-photo="${i}">
        ${thumb}
        <div class="meta"><strong>${attr(p.name || 'Photo')}</strong><span>Photo · drag onto the page</span></div>
        <button type="button" class="ghost" data-del-photo="${i}">Remove</button>
      </div>`;
    }))).join('');
    d.innerHTML = `
      <h3>Store</h3>
      <div class="row">
        <button type="button" id="store-bin" class="${on(false)}">Bin</button>
        <button type="button" id="store-tpl" class="${on(true)}">Template</button>
      </div>
      <p class="err" style="color:var(--muted)">Import a photo to place it on the page. It also stays in Store so you can use it again.</p>
      <label>Photos</label>
      <div class="row"><button type="button" id="store-photo-imp">Import photo</button></div>
      ${photoCards || '<p class="err">No photos yet</p>'}
      <label>Feature templates</label>
      <div class="store-card tpl-card" data-tpl="marquee">
        <i class="tpl-mark">MOVE</i>
        <div class="meta">
          <strong>Marquee</strong>
          <span>Loop text or logos in any direction, with motion effects.</span>
        </div>
      </div>
      <div class="store-card tpl-card" data-tpl="photo">
        <i class="tpl-mark">PIC</i>
        <div class="meta">
          <strong>Photo</strong>
          <span>Drag onto the page, then pick any photo to place it as an item.</span>
        </div>
      </div>
      <div class="store-card tpl-card" data-tpl="file">
        <i class="tpl-mark">FILE</i>
        <div class="meta">
          <strong>File drop</strong>
          <span>Import a file. Viewers can open it on the page and download it.</span>
        </div>
      </div>
      <label>Shapes</label>
      ${['rect|Box', 'round|Round', 'circle|Circle', 'pill|Pill', 'diamond|Diamond', 'triangle|Triangle', 'hex|Hex'].map(pair => {
        const [id, name] = pair.split('|');
        return `<div class="store-card tpl-card" data-tpl="shape:${id}">
          <i class="tpl-shape s-${id}"></i>
          <div class="meta"><strong>${name}</strong><span>Color, photo, crop · drag onto the page</span></div>
        </div>`;
      }).join('')} `;
    d.querySelector('#store-bin').onclick = e => { e.stopPropagation(); drawerStore('bin'); };
    d.querySelector('#store-tpl').onclick = e => { e.stopPropagation(); drawerStore('template'); };
    d.querySelector('#store-photo-imp').onclick = e => {
      e.stopPropagation();
      pendingPhotoDrop = null;
      $('tpl-photo-file')?.click();
    };
    d.querySelectorAll('[data-del-photo]').forEach(btn => {
      btn.onpointerdown = e => e.stopPropagation();
      btn.onclick = async e => {
        e.stopPropagation();
        const photos = stash().photos || [];
        const entry = photos.splice(+btn.dataset.delPhoto, 1)[0];
        if (entry?.mediaId) await delMedia(entry.mediaId).catch(() => {});
        saveLocal();
        drawerStore('template');
      };
    });
    d.querySelectorAll('[data-tpl]').forEach(card => {
      card.onpointerdown = e => startTplDrag(e, card.dataset.tpl);
    });
    d.querySelectorAll('[data-store-photo]').forEach(card => {
      card.onpointerdown = e => {
        if (e.target.closest('[data-del-photo]')) return;
        startStorePhotoDrag(e, +card.dataset.storePhoto);
      };
    });
    return;
  }
  const items = bin.items.map((it, i) => {
    const name = it.text || it.body || it.title || it.fileName || it.type;
    const color = it.color || (it.type === 'button' ? '#e3292e' : it.type === 'file' ? '#e3292e' : '#333');
    return `<div class="store-card" data-store-item="${i}">
      <i class="swatch" style="background:${attr(color)}"></i>
      <div class="meta"><strong>${attr(name)}</strong><span>${attr(it.type)} · drag onto the page</span></div>
    </div>`;
  }).join('');
  const pages = bin.pages.map((pg, i) => `
    <div class="store-card" data-store-page="${i}">
      <div class="meta"><strong>${attr(pg.label || pg.slug)}</strong><span>page /${attr(pg.slug)}</span></div>
      <button type="button" class="ghost" data-restore-page="${i}">Restore</button>
    </div>`).join('');
  d.innerHTML = `
    <h3>Store</h3>
    <div class="row">
      <button type="button" id="store-bin" class="${on(true)}">Bin</button>
      <button type="button" id="store-tpl" class="${on(false)}">Template</button>
    </div>
    <p class="err" style="color:var(--muted)">Stored items are hidden from the site. Drag a box or button onto this page to use it again.</p>
    <label>Items</label>
    ${items || '<p class="err">No stored boxes or buttons</p>'}
    <label>Pages</label>
    ${pages || '<p class="err">No stored pages</p>'}`;
  d.querySelector('#store-bin').onclick = e => { e.stopPropagation(); drawerStore('bin'); };
  d.querySelector('#store-tpl').onclick = e => { e.stopPropagation(); drawerStore('template'); };
  d.querySelectorAll('[data-store-item]').forEach(card => {
    card.onpointerdown = e => startStoreDrag(e, +card.dataset.storeItem);
  });
  d.querySelectorAll('[data-restore-page]').forEach(btn => {
    btn.onclick = async ev => {
      ev.stopPropagation();
      const entry = stash().pages[+btn.dataset.restorePage];
      if (!entry) return;
      restoreStoredPage(entry);
      sessionStorage.removeItem('preview');
      saveLocal();
      await go('/' + entry.slug);
    };
  });
}

function startTplDrag(e, kind) {
  e.preventDefault();
  const ghost = e.currentTarget;
  const startX = e.clientX;
  const startY = e.clientY;
  let dragged = false;
  ghost.style.opacity = '0.5';
  listen(ev => {
    if (Math.hypot(ev.clientX - startX, ev.clientY - startY) >= 6) dragged = true;
    ghost.style.outline = '1px dashed #e3292e';
  }, async ev => {
    ghost.style.opacity = '';
    ghost.style.outline = '';
    if (!dragged) {
      if (kind === 'marquee') addMarquee();
      return;
    }
    const drawer = $('drawer')?.getBoundingClientRect();
    if (drawer && ev.clientX >= drawer.left - 8) {
      drawerStore('template');
      return;
    }
    const site = ($('site') || $('stage')).getBoundingClientRect();
    const x = ((ev.clientX - site.left) / Math.max(site.width, 1)) * 100;
    const y = ((ev.clientY - site.top) / Math.max(window.innerHeight, 1)) * 100;
    if (kind === 'photo') {
      pendingPhotoDrop = { x: clamp(x, 0, 70), y: Math.max(0, y) };
      $('tpl-photo-file')?.click();
      drawerStore('template');
      return;
    }
    if (kind === 'marquee') {
      skipClickUntil = Date.now() + 600;
      addMarquee(clamp(x, 0, 76), Math.max(0, y));
      return;
    }
    const item = kind === 'file' ? {
      id: uid(),
      type: 'file',
      title: 'File',
      fileId: '',
      fileName: '',
      fileType: '',
      fileSize: 0,
      x: clamp(x, 0, 72),
      y: Math.max(0, y),
      w: 28,
      h: 24
    } : {
      id: uid(),
      type: 'shape',
      shape: kind.replace('shape:', '') || 'rect',
      color: '#e3292e',
      colorMode: 'theme',
      photo: '',
      zoom: 1,
      px: 50,
      py: 50,
      x: clamp(x, 0, 80),
      y: Math.max(0, y),
      w: 20,
      h: 20
    };
    pageData().items.push(item);
    findSpot(item, pageData().items);
    saveLocal();
    await render();
    drawerStore('template');
    choose(item.id, false);
  });
}

function addMarquee(x, y) {
  const items = pageData().items;
  const count = items.filter(item => item.type !== 'section').length;
  const underHero = getHeroes().filter(hero => hero.on !== false).length * 80 || 8;
  const item = {
    id: uid(),
    type: 'marquee',
    x: x == null ? 0 : x,
    y: y == null ? underHero + (count % 4) * 5 : y,
    w: 100,
    h: 12,
    entries: [{ type: 'text', value: 'Your brand' }],
    direction: 'left-to-right',
    duration: 24,
    fontSize: 42,
    fontWeight: 600,
    effect: 'none',
    color: '#ffffff',
    colorMode: 'theme',
    fullWidth: true,
    fadeEdges: true,
    hoverEffect: false
  };
  items.push(item);
  findSpot(item, items);
  saveLocal();
  render().then(() => {
    picked.clear();
    picked.add(item.id);
    paintSelection();
    updateSelBar();
    drawerMarquee(item);
  });
}

function startStoreDrag(e, index) {
  e.preventDefault();
  const entry = stash().items[index];
  if (!entry) return;
  const ghost = e.currentTarget;
  ghost.style.opacity = '0.5';
  listen(ev => {
    ghost.style.outline = '1px dashed #3b82f6';
  }, async ev => {
    ghost.style.opacity = '';
    ghost.style.outline = '';
    const site = ($('site') || $('stage')).getBoundingClientRect();
    const x = ((ev.clientX - site.left) / Math.max(site.width, 1)) * 100;
    const y = ((ev.clientY - site.top) / Math.max(window.innerHeight, 1)) * 100;
    const drawer = $('drawer')?.getBoundingClientRect();
    if (drawer && ev.clientX >= drawer.left - 8) {
      drawerStore();
      return;
    }
    restoreStoredItem(entry, x, y);
    stash().items.splice(index, 1);
    saveLocal();
    await render();
    drawerStore();
  });
}

function startStorePhotoDrag(e, index) {
  e.preventDefault();
  const entry = (stash().photos || [])[index];
  if (!entry) return;
  const ghost = e.currentTarget;
  ghost.style.opacity = '0.5';
  listen(ev => {
    ghost.style.outline = '1px dashed #e3292e';
  }, async ev => {
    ghost.style.opacity = '';
    ghost.style.outline = '';
    const drawer = $('drawer')?.getBoundingClientRect();
    if (drawer && ev.clientX >= drawer.left - 8) {
      drawerStore('template');
      return;
    }
    const site = ($('site') || $('stage')).getBoundingClientRect();
    const x = ((ev.clientX - site.left) / Math.max(site.width, 1)) * 100;
    const y = ((ev.clientY - site.top) / Math.max(window.innerHeight, 1)) * 100;
    await placeStoredPhoto(entry, clamp(x, 0, 70), Math.max(0, y));
    saveLocal();
    await render();
    drawerStore('template');
  });
}

function placePhotoItem(photo, x, y) {
  const item = {
    id: uid(),
    type: 'box',
    text: '',
    href: '/',
    linkOn: false,
    photo,
    zoom: 1,
    px: 50,
    py: 50,
    color: '#111111',
    x,
    y,
    w: 28,
    h: 32
  };
  pageData().items.push(item);
  findSpot(item, pageData().items);
  return item;
}

async function placeStoredPhoto(entry, x, y) {
  let photo = entry?.photo || '';
  if (entry?.mediaId) {
    const file = await getMedia(entry.mediaId).catch(() => null);
    if (file) photo = await compressPhoto(file);
  }
  if (!photo) return null;
  return placePhotoItem(photo, x, y);
}

async function importStorePhotos(files) {
  const images = [...files].filter(f => f.type.startsWith('image/'));
  if (!images.length) return;
  const drop = pendingPhotoDrop;
  pendingPhotoDrop = null;
  let n = 0;
  for (const file of images) {
    const photo = await compressPhoto(file);
    const id = uid();
    const key = 'tpl:photo:' + id;
    await putMedia(key, file);
    stash().photos.push({
      id,
      name: String(file.name || 'Photo').replace(/\.[^.]+$/, '') || 'Photo',
      mediaId: key
    });
    const x = drop ? clamp(drop.x + n * 3, 0, 70) : clamp(8 + n * 4, 0, 70);
    const y = drop ? Math.max(0, drop.y + n * 4) : contentBottom() + 2 + n * 8;
    placePhotoItem(photo, x, y);
    n += 1;
  }
  saveLocal();
  await render();
  drawerStore('template');
}

function compressPhoto(file, max = 1400, quality = 0.82) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const scale = Math.min(1, max / Math.max(img.width, img.height));
      const c = document.createElement('canvas');
      c.width = Math.max(1, Math.round(img.width * scale));
      c.height = Math.max(1, Math.round(img.height * scale));
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url);
      resolve(c.toDataURL('image/jpeg', quality));
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      fileToData(file).then(resolve, reject);
    };
    img.src = url;
  });
}

function clearSelection() {
  picked.clear();
  document.querySelectorAll('.selected').forEach(el => el.classList.remove('selected'));
  hideDrawer();
  updateSelBar();
}

function addKey(e) {
  return !!(e.shiftKey || e.ctrlKey || e.metaKey);
}

function relatedIds(id) {
  const item = pageData().items.find(i => i.id === id);
  if (item?.group) return pageData().items.filter(i => i.group === item.group).map(i => i.id);
  return [id];
}

function paintSelection() {
  document.querySelectorAll('.page-background, .box, .section-item, .free-text, .btn-item, .file-card, .shape-item, .marquee-item, .hero-layer').forEach(b => {
    b.classList.toggle('selected', picked.has(b.dataset.id));
  });
}

function updateSelBar() {
  const bar = $('sel-bar');
  if (!bar) return;
  const n = picked.size;
  bar.hidden = !isEditing() || n < 1;
  if (!bar.hidden) applySavedPanelPosition(bar, 'selectionPanel');
  const groupBtn = $('sel-group');
  const selectedItems = pageData().items.filter(i => picked.has(i.id));
  if (groupBtn) groupBtn.hidden = n < 2 || selectedItems.some(i => i.type === 'background');
  const grouped = pageData().items.some(i => picked.has(i.id) && i.group);
  const un = $('sel-ungroup');
  if (un) un.hidden = !grouped;
}

async function restorePicked() {
  await render();
  paintSelection();
  updateSelBar();
}

function field(root, name) {
  return root?.querySelector(`[data-f="${name}"]`);
}

function sizeFields(item, heightUnit = 'vh', heightMax = 400) {
  return `
    <label>Width (%)</label>
    <input data-f="width" type="number" min="2" max="100" step="1" value="${Math.round(Number(item.w) || 2)}">
    <label>Height (${heightUnit})</label>
    <input data-f="height" type="number" min="2" max="${heightMax}" step="1" value="${Math.round(Number(item.h) || 2)}">`;
}

function fontSizeFields(item, fallback) {
  const value = clamp(Math.round(Number(item.fontSize) || fallback), 10, 100);
  return `
    <label>Font size <output data-f="fontSizeLabel">${value}%</output></label>
    <input data-f="fontSize" type="range" min="10" max="100" step="1" value="${value}">`;
}

function colorFields(color) {
  const current = String(color || '#ffffff').toLowerCase();
  return `
    <label>Color</label>
    <div class="color-palette" role="group" aria-label="Choose a color">
      ${COLOR_SWATCHES.map(([name, value]) => `
        <button type="button" class="color-swatch" data-color-choice="${value}"
          style="--swatch-color:${value}" aria-label="${name}" title="${name}"
          aria-pressed="${current === value}"></button>`
      ).join('')}
    </div>
    <details class="advanced-color">
      <summary>Advanced color</summary>
      <label>Custom color</label>
      <input data-f="color" type="color" value="${attr(color || '#ffffff')}">
    </details>`;
}

function applySizeFields(item, root, heightMax = 400) {
  const width = field(root, 'width');
  const height = field(root, 'height');
  if (width) item.w = clamp(Number(width.value) || 2, 2, 100);
  if (height) item.h = clamp(Number(height.value) || 2, 2, heightMax);
}

function openSelectionDrawer() {
  const d = $('drawer');
  if (!d || !isEditing()) return;
  const items = pageData().items.filter(i => picked.has(i.id));
  if (!items.length) {
    d.hidden = true;
    d.classList.remove('is-open');
    return;
  }
  keepDrawer();
  if (items.length === 1) drawerItem(items[0]);
  else drawerGroup(items);
}

function choose(id, add) {
  if (!id) return;
  const ids = relatedIds(id);
  if (!add) picked.clear();
  ids.forEach(x => picked.add(x));
  paintSelection();
  updateSelBar();
  hideDrawer();
}

function typeLabel(item) {
  if (item.type === 'background') return 'Background';
  if (item.type === 'button') return 'Button';
  if (item.type === 'text') return 'Text';
  if (item.type === 'shape') return 'Shape';
  if (item.type === 'file') return 'File';
  if (item.type === 'marquee') return 'Marquee';
  return 'Box';
}

function itemHeading(item, i) {
  const name = item.text || item.body || item.title || item.fileName || '';
  const n = i + 1;
  return name ? `${typeLabel(item)} ${n} — ${name}` : `${typeLabel(item)} ${n}`;
}

function settingOption(title, contents) {
  return contents
    ? `<details class="drawer-option" data-setting-option><summary>${title}</summary><div class="drawer-option-content">${contents}</div></details>`
    : '';
}

function bindSettingOptions(root) {
  const options = [...(root?.querySelectorAll('[data-setting-option]') || [])];
  options.forEach(option => {
    option.addEventListener('toggle', () => {
      if (!option.open) return;
      options.forEach(other => {
        if (other !== option) other.open = false;
      });
    });
  });
}

function editorColor(item, fallback, surface = false) {
  const color = String(item.color || '').trim().toLowerCase();
  const defaults = ['#fff', '#ffffff', '#000', '#000000', '#e8e8e8'];
  if (surface && item.type === 'box') defaults.push('#141414');
  const followsTheme = item.colorMode === 'theme'
    || (item.colorMode !== 'custom' && (!color || defaults.includes(color)));
  if (!followsTheme) return item.color || fallback;
  const light = document.body.classList.contains('theme-light');
  return surface ? (light ? '#ffffff' : '#000000') : (light ? '#000000' : '#ffffff');
}

function heroTextColor(item) {
  const color = String(item.color || '').trim().toLowerCase();
  const neutralColors = ['#fff', '#ffffff', '#000', '#000000', 'white', 'black', '#e8e8e8'];
  if (color && !neutralColors.includes(color)) return item.color;
  return document.body.classList.contains('theme-light') ? '#000000' : '#ffffff';
}

function fieldsHtml(item) {
  if (item.type === 'background') {
    return `
      ${settingOption('Color', colorFields(editorColor(item, '#ffffff', true)))}
      ${settingOption('Image', `
        <div class="nav-logo-preview">${item.photo ? '<span>Image ready</span>' : '<span>No background image</span>'}</div>
        <div class="row">
          <button type="button" data-f="imp">Import image</button>
          <button type="button" class="ghost" data-f="rm">Remove image</button>
        </div>`)}
      ${settingOption('Page edges', `
        <label>Top inset (vh)</label>
        <input data-f="topInset" type="number" min="0" max="100" step="1" value="${Number(item.topInset) || 0}">
        <label>Right inset (%)</label>
        <input data-f="rightInset" type="number" min="0" max="50" step="1" value="${Number(item.rightInset) || 0}">
        <label>Bottom inset (vh)</label>
        <input data-f="bottomInset" type="number" min="0" max="100" step="1" value="${Number(item.bottomInset) || 0}">
        <label>Left inset (%)</label>
        <input data-f="leftInset" type="number" min="0" max="50" step="1" value="${Number(item.leftInset) || 0}">`)}`;
  }
  if (item.type === 'marquee') return '<p class="err" style="color:var(--muted)">Open this marquee individually to edit its contents.</p>';
  if (item.type === 'file') {
    const has = !!item.fileId;
    return `
      ${settingOption('Title', `
        <label>Title</label>
        <input data-f="text" value="${attr(item.title || '')}" placeholder="Press kit, resume, lookbook">`)}
      ${settingOption('Size', sizeFields(item))}
      ${settingOption('File', `
        <div class="nav-logo-preview">${has ? `<span>${attr(item.fileName || 'File ready')} · saved</span>` : '<span>No file yet</span>'}</div>
        <div class="row">
          <button type="button" data-f="imp">Import</button>
          <button type="button" class="ghost" data-f="rm">Remove</button>
        </div>`)}`;
  }
  const fallbackColor = item.type === 'button' || item.type === 'shape'
    ? '#e3292e'
    : item.type === 'text' ? '#ffffff' : '#141414';
  const colorVal = editorColor(item, fallbackColor, item.type !== 'text');
  const photo = (item.type === 'box' || item.type === 'shape') ? `
    <label>Photo</label>
    <div class="row">
      <button type="button" data-f="imp">Import</button>
      <button type="button" class="ghost" data-f="rm">Remove</button>
    </div>
    <label>Zoom</label>
    <input data-f="zoom" type="range" min="1" max="5" step="0.05" value="${item.zoom || 1}">
    <label>Crop X</label>
    <input data-f="px" type="range" min="0" max="100" value="${item.px == null ? 50 : item.px}">
    <label>Crop Y</label>
    <input data-f="py" type="range" min="0" max="100" value="${item.py == null ? 50 : item.py}">
    <p class="err" style="color:var(--muted)">Double-click the photo to drag, zoom, and crop it inside the box.</p>` : '';
  const shapePick = item.type === 'shape' ? `
    <label>Shape</label>
    <select data-f="shape">
      ${['rect', 'round', 'circle', 'pill', 'diamond', 'triangle', 'hex'].map(s =>
        `<option value="${s}"${item.shape === s ? ' selected' : ''}>${s}</option>`
      ).join('')}
    </select>` : '';
  const name = item.type === 'text' ? `
    <label>Text</label>
    <input data-f="text" value="${attr(item.body)}">` : item.type === 'shape' ? '' : `
    <label>Name</label>
    <input data-f="text" value="${attr(item.text)}">`;
  const link = (item.type === 'text' || item.type === 'shape') ? '' : linkFields(item);
  const fontSize = item.type === 'text' || item.type === 'button'
    ? fontSizeFields(item, item.type === 'button' ? 28 : 32)
    : '';
  const content = settingOption('Content', name);
  const size = settingOption('Size', sizeFields(item));
  const typography = settingOption('Typography', fontSize);
  const shapeOption = settingOption('Shape', shapePick);
  const colorOption = settingOption('Color', colorFields(colorVal));
  const image = settingOption('Image', photo);
  const linkOption = settingOption('Link', link);
  return `${content}${size}${typography}${shapeOption}${colorOption}${image}${linkOption}`;
}

function applyFields(item, root) {
  applySizeFields(item, root);
  applyFontSize(item, root);
  if (item.type === 'background') {
    const color = field(root, 'color');
    if (color) item.color = color.value;
    ['topInset', 'rightInset', 'bottomInset', 'leftInset'].forEach(key => {
      const input = field(root, key);
      if (input) item[key] = clamp(Number(input.value) || 0, 0, key === 'leftInset' || key === 'rightInset' ? 50 : 100);
    });
    return;
  }
  const textEl = field(root, 'text');
  if (textEl) {
    if (item.type === 'text') item.body = textEl.value;
    else if (item.type === 'file') item.title = textEl.value.trim() || item.fileName || 'File';
    else item.text = textEl.value;
  }
  const color = field(root, 'color');
  if (color) item.color = color.value;
  const shape = field(root, 'shape');
  if (shape) item.shape = shape.value || item.shape;
  const zoom = field(root, 'zoom');
  if (zoom) item.zoom = +zoom.value;
  const px = field(root, 'px');
  if (px) item.px = +px.value;
  const py = field(root, 'py');
  if (py) item.py = +py.value;
  if (item.type !== 'text' && item.type !== 'shape' && item.type !== 'file') applyLinkFields(item, root);
}

function bindFields(item, root) {
  bindSettingOptions(root);
  bindColor(item, field(root, 'color'), root);
  if (item.type !== 'background') {
    bindFontSize(item, root);
    bindLinkFields(item, root);
  }
  const live = () => {
    const el = document.querySelector(`.tile[data-id="${item.id}"] img`);
    if (el) el.style.cssText = photoStyle(item);
  };
  field(root, 'zoom')?.addEventListener('input', e => { item.zoom = +e.target.value; live(); });
  field(root, 'px')?.addEventListener('input', e => { item.px = +e.target.value; live(); });
  field(root, 'py')?.addEventListener('input', e => { item.py = +e.target.value; live(); });
  field(root, 'imp')?.addEventListener('click', e => {
    e.preventDefault();
    e.stopPropagation();
    if (item.type === 'file') {
      fileItem = item;
      $('widget-file').click();
    } else {
      cropItem = item;
      $('box-file').click();
    }
  });
  field(root, 'rm')?.addEventListener('click', async e => {
    e.preventDefault();
    e.stopPropagation();
    if (item.type === 'file') {
      await purgeFile(item);
      item.fileId = '';
      item.fileName = '';
      item.fileType = '';
      item.fileSize = 0;
    } else item.photo = '';
    saveLocal();
    await render();
    openSelectionDrawer();
  });
}

function drawerGroup(items) {
  keepDrawer();
  const d = $('drawer');
  if (!d) return;
  d.hidden = false;
  d.classList.add('is-open');
  cropItem = items.find(i => i.type === 'box' || i.type === 'shape') || items[0];
  d.innerHTML = `
    <h3>Group</h3>
    <p class="err" style="color:var(--muted)">${items.length} grouped items. Each block is one item.</p>
    ${items.map((item, i) => `
      <section class="group-block" data-gid="${attr(item.id)}">
        <h4>${attr(itemHeading(item, i))}</h4>
        ${fieldsHtml(item)}
      </section>`).join('')}
    <div class="row">
      <button type="button" data-f="apply-all">Apply all</button>
    </div>`;
  items.forEach(item => {
    const root = d.querySelector(`[data-gid="${item.id}"]`);
    if (root) bindFields(item, root);
  });
  field(d, 'apply-all').onclick = () => {
    items.forEach(item => {
      const root = d.querySelector(`[data-gid="${item.id}"]`);
      if (root) applyFields(item, root);
    });
    saveLocal();
    render().then(() => openSelectionDrawer());
  };
}

function drawerItem(item) {
  if (item.type === 'marquee') return drawerMarquee(item);
  if (item.type === 'file') return drawerFile(item);
  cropItem = item;
  const d = $('drawer');
  d.hidden = false;
  d.classList.add('is-open');
  d.innerHTML = `
    <h3>${typeLabel(item)}</h3>
    ${fieldsHtml(item)}
    <div class="row">
      <button type="button" data-f="apply">Apply</button>
      <button type="button" class="ghost" data-f="del">Delete</button>
    </div>`;
  bindFields(item, d);
  field(d, 'apply').onclick = () => {
    applyFields(item, d);
    saveLocal();
    render();
    choose(item.id, false);
  };
  field(d, 'del').onclick = () => removeThing(item.id);
}

function applyMarqueeFields(item, root) {
  applySizeFields(item, root);
  item.entries = [...root.querySelectorAll('.marquee-entry')].map(row => ({
    type: row.querySelector('[data-entry-type]').value === 'image' ? 'image' : 'text',
    value: row.querySelector('[data-entry-value]').value
  }));
  item.direction = field(root, 'direction').value;
  item.duration = clamp(Number(field(root, 'duration').value) || 24, 4, 120);
  item.fontSize = clamp(Number(field(root, 'fontSize').value) || 42, 10, 100);
  item.fontWeight = clamp(Number(field(root, 'fontWeight').value) || 600, 300, 900);
  item.effect = field(root, 'effect').value;
  item.color = field(root, 'color').value || '#ffffff';
  item.fullWidth = field(root, 'fullWidth').checked;
  item.fadeEdges = field(root, 'fadeEdges').checked;
  item.hoverEffect = field(root, 'hoverEffect').checked;
  if (item.fullWidth) item.w = 100;
}

function drawerMarquee(item) {
  keepDrawer();
  const d = $('drawer');
  if (!d) return;
  d.hidden = false;
  d.classList.add('is-open');
  const entries = Array.isArray(item.entries) ? item.entries : [];
  d.innerHTML = `
    <h3>Marquee</h3>
    ${settingOption('Items', `
      <p class="err" style="color:var(--muted)">Paste an image URL, or choose Upload to select a file from your computer.</p>
      ${entries.map((entry, index) => `
        <div class="marquee-entry" data-entry-index="${index}">
          <select data-entry-type aria-label="Marquee item type">
            <option value="text"${entry.type === 'image' ? '' : ' selected'}>Text</option>
            <option value="image"${entry.type === 'image' ? ' selected' : ''}>Image</option>
          </select>
          <input data-entry-value value="${attr(entry.value || '')}" placeholder="${entry.type === 'image' ? 'Image URL' : 'Text'}" aria-label="${entry.type === 'image' ? 'Image URL' : 'Marquee text'}">
          ${entry.type === 'image' ? `<button type="button" class="ghost" data-marquee-upload-entry="${index}">Upload</button>` : '<span aria-hidden="true"></span>'}
          <button type="button" class="ghost" data-marquee-remove="${index}" aria-label="Remove item">×</button>
        </div>`).join('')}
      <div class="row">
        <button type="button" data-marquee-add-text>Add text</button>
        <button type="button" data-marquee-add-image-url>Add image URL</button>
        <button type="button" data-marquee-upload>Upload image</button>
      </div>`)}
    ${settingOption('Layout', `
      <label class="check"><input data-f="fullWidth" type="checkbox"${item.fullWidth ? ' checked' : ''}>Full width (edge to edge)</label>
      ${sizeFields({ ...item, w: item.fullWidth ? 100 : item.w })}
      <label>Direction</label>
      <select data-f="direction">
        ${[['left-to-right', 'Left to right'], ['right-to-left', 'Right to left'], ['up-to-down', 'Up to down'], ['down-to-up', 'Down to up']].map(([value, name]) =>
          `<option value="${value}"${(item.direction || 'left-to-right') === value ? ' selected' : ''}>${name}</option>`
        ).join('')}
      </select>
      <label class="check"><input data-f="fadeEdges" type="checkbox"${item.fadeEdges === false ? '' : ' checked'}>Fade marquee edges</label>
      <label class="check"><input data-f="hoverEffect" type="checkbox"${item.hoverEffect ? ' checked' : ''}>Lift and enlarge on hover</label>`)}
    ${settingOption('Speed', `
      <label>Speed <output data-f="durationLabel">${clamp(Number(item.duration) || 24, 4, 120)}s</output></label>
      <input data-f="duration" type="range" min="4" max="120" step="1" value="${clamp(Number(item.duration) || 24, 4, 120)}">`)}
    ${settingOption('Text style', `
      <label>Text size <output data-f="fontSizeLabel">${clamp(Number(item.fontSize) || 42, 10, 100)}%</output></label>
      <input data-f="fontSize" type="range" min="10" max="100" step="1" value="${clamp(Number(item.fontSize) || 42, 10, 100)}">
      <label>Text weight</label>
      <select data-f="fontWeight">
        ${[300, 400, 500, 600, 700, 800, 900].map(weight =>
          `<option value="${weight}"${Number(item.fontWeight) === weight || (!item.fontWeight && weight === 600) ? ' selected' : ''}>${weight}</option>`
        ).join('')}
      </select>
      <label>Text color</label>
      <input data-f="color" type="color" value="${attr(editorColor(item, '#ffffff'))}">`)}
    ${settingOption('Effect', `
      <label>Effect</label>
      <select data-f="effect">
        ${[['none', 'None'], ['drop', 'Drop shadow'], ['glow', 'Glow'], ['echo', 'Echo']].map(([value, name]) =>
          `<option value="${value}"${(item.effect || 'none') === value ? ' selected' : ''}>${name}</option>`
        ).join('')}
      </select>`)}
    <div class="row">
      <button type="button" data-f="apply">Apply</button>
      <button type="button" class="ghost" data-f="del">Delete</button>
    </div>`;
  bindSettingOptions(d);
  const marqueeColor = field(d, 'color');
  const markMarqueeColorCustom = () => {
    item.color = marqueeColor.value;
    item.colorMode = 'custom';
    const node = document.querySelector(`[data-id="${item.id}"]`);
    node?.classList.remove('theme-follow-text');
    if (node) node.style.color = item.color;
  };
  marqueeColor?.addEventListener('input', markMarqueeColorCustom);
  marqueeColor?.addEventListener('change', markMarqueeColorCustom);
  d.querySelectorAll('[data-marquee-remove]').forEach(button => {
    button.onclick = () => {
      applyMarqueeFields(item, d);
      item.entries.splice(Number(button.dataset.marqueeRemove), 1);
      saveLocal();
      drawerMarquee(item);
    };
  });
  d.querySelector('[data-marquee-add-text]').onclick = () => {
    applyMarqueeFields(item, d);
    item.entries.push({ type: 'text', value: '' });
    saveLocal();
    drawerMarquee(item);
  };
  d.querySelector('[data-marquee-add-image-url]').onclick = () => {
    applyMarqueeFields(item, d);
    item.entries.push({ type: 'image', value: '' });
    saveLocal();
    drawerMarquee(item);
  };
  const chooseImage = entryIndex => {
    applyMarqueeFields(item, d);
    saveLocal();
    const input = $('marquee-file');
    input.dataset.item = item.id;
    input.dataset.entryIndex = entryIndex == null ? '' : String(entryIndex);
    input.click();
  };
  d.querySelector('[data-marquee-upload]').onclick = () => chooseImage();
  d.querySelectorAll('[data-marquee-upload-entry]').forEach(button => {
    button.onclick = () => chooseImage(Number(button.dataset.marqueeUploadEntry));
  });
  d.querySelectorAll('[data-entry-type]').forEach(select => {
    select.onchange = () => {
      applyMarqueeFields(item, d);
      saveLocal();
      drawerMarquee(item);
    };
  });
  const widthField = field(d, 'width');
  const fullWidthField = field(d, 'fullWidth');
  widthField.disabled = fullWidthField.checked;
  fullWidthField.onchange = () => {
    widthField.disabled = fullWidthField.checked;
    if (fullWidthField.checked) widthField.value = '100';
  };
  field(d, 'duration').addEventListener('input', e => {
    d.querySelector('[data-f="durationLabel"]').textContent = `${e.target.value}s`;
  });
  field(d, 'fontSize').addEventListener('input', e => {
    d.querySelector('[data-f="fontSizeLabel"]').textContent = `${e.target.value}%`;
  });
  field(d, 'apply').onclick = async () => {
    applyMarqueeFields(item, d);
    saveLocal();
    await render();
    drawerMarquee(item);
  };
  field(d, 'del').onclick = () => removeThing(item.id);
}

function drawerFile(item) {
  fileItem = item;
  keepDrawer();
  const d = $('drawer');
  d.hidden = false;
  const has = !!item.fileId;
  d.innerHTML = `
    <h3>File</h3>
    ${settingOption('Title', `
      <label>Title</label>
      <input id="f-text" value="${attr(item.title || '')}" placeholder="Press kit, resume, lookbook">`)}
    ${settingOption('Size', sizeFields(item))}
    ${settingOption('File', `
      <div class="nav-logo-preview">${has ? `<span>${attr(item.fileName || 'File ready')} · saved</span>` : '<span>No file yet</span>'}</div>
      <div class="row">
        <button type="button" id="f-imp">Import</button>
        <button type="button" class="ghost" id="f-rm">Remove</button>
      </div>
      <p class="err" style="color:var(--muted)">Viewers can open this file on the page and download it. Import PDF, photo, video, or any other file.</p>`)}
    <div class="row">
      <button type="button" id="f-apply">Apply</button>
      <button type="button" class="ghost" id="f-del">Delete</button>
    </div>`;
  bindSettingOptions(d);
  d.querySelector('#f-imp').onclick = e => {
    e.preventDefault();
    e.stopPropagation();
    $('widget-file').click();
  };
  d.querySelector('#f-rm').onclick = async e => {
    e.preventDefault();
    e.stopPropagation();
    await purgeFile(item);
    item.fileId = '';
    item.fileName = '';
    item.fileType = '';
    item.fileSize = 0;
    saveLocal();
    await render();
    choose(item.id, false);
  };
  d.querySelector('#f-apply').onclick = e => {
    e.preventDefault();
    e.stopPropagation();
    item.title = d.querySelector('#f-text').value.trim() || item.fileName || 'File';
    applySizeFields(item, d);
    saveLocal();
    render().then(() => choose(item.id, false));
  };
  d.querySelector('#f-del').onclick = () => removeThing(item.id);
}

function pageList() {
  const stored = new Set((getData().store?.pages || []).map(p => p.slug));
  return Object.keys(getData().pages || {}).filter(k => k !== 'home' && !stored.has(k));
}

function slugify(s) {
  return String(s || '').toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'page';
}

function uniqueSlug(base) {
  let slug = slugify(base);
  const pages = getData().pages;
  if (!pages[slug]) return slug;
  let n = 2;
  while (pages[`${slug}-${n}`]) n += 1;
  return `${slug}-${n}`;
}

function ensurePage(slug) {
  const s = getData();
  if (!slug || slug === 'home') return;
  if (!s.pages[slug]) s.pages[slug] = { items: [] };
}

function fillCreatedPath(d, href) {
  const input = field(d, 'href');
  if (input) input.value = href;
  const sel = field(d, 'page');
  if (!sel) return;
  if (![...sel.options].some(o => o.value === href)) {
    sel.insertAdjacentHTML('beforeend', `<option value="${attr(href)}">${attr(href)}</option>`);
  }
  sel.value = href;
}

function linkFields(item) {
  const pages = pageList().map(k =>
    `<option value="/${k}"${item.href === '/' + k ? ' selected' : ''}>/${k}</option>`
  ).join('');
  return `
    <label class="check"><input data-f="linkon" type="checkbox"${item.linkOn ? ' checked' : ''}> Clickable link</label>
    <div class="link-box" data-f="linkbox"${item.linkOn ? '' : ' hidden'}>
      <label>Existing page</label>
      <select data-f="page">
        <option value="">Custom path</option>
        ${pages}
      </select>
      <label>Link path</label>
      <input data-f="href" value="${attr(item.href)}" placeholder="/work">
      <label>Or create a new page</label>
      <input data-f="newpage" placeholder="Page name">
      <div class="row">
        <button type="button" data-f="create">Create page</button>
        <button type="button" class="ghost" data-f="open">Open page</button>
      </div>
    </div>`;
}

function bindLinkFields(item, d) {
  const box = field(d, 'linkbox');
  const on = field(d, 'linkon');
  if (!on || !box) return;
  on.onchange = () => { box.hidden = !on.checked; };
  field(d, 'page')?.addEventListener('change', e => {
    if (e.target.value) field(d, 'href').value = e.target.value;
  });
  field(d, 'create')?.addEventListener('click', e => {
    e.preventDefault();
    e.stopPropagation();
    const name = field(d, 'newpage').value.trim() || item.text || item.body || 'Page';
    const slug = uniqueSlug(name);
    ensurePage(slug);
    item.linkOn = true;
    item.href = '/' + slug;
    on.checked = true;
    box.hidden = false;
    fillCreatedPath(d, item.href);
    const nameField = field(d, 'newpage');
    if (nameField) nameField.value = '';
    saveLocal();
  });
  field(d, 'open')?.addEventListener('click', async e => {
    e.preventDefault();
    e.stopPropagation();
    applyLinkFields(item, d);
    const slug = (item.href || '').replace(/^\/+/, '');
    if (!slug || slug === 'home') return;
    ensurePage(slug);
    sessionStorage.removeItem('preview');
    saveLocal();
    await go('/' + slug);
  });
}

function applyLinkFields(item, d) {
  const on = field(d, 'linkon');
  if (!on) return;
  item.linkOn = on.checked;
  item.href = field(d, 'href')?.value.trim() || '/';
  const slug = item.href.replace(/^\/+/, '');
  if (item.linkOn && slug && slug !== 'home') ensurePage(slug);
}

function bindColor(item, input, root) {
  const update = () => {
    if (!input) return;
    item.color = input.value;
    item.colorMode = 'custom';
    root?.querySelectorAll('[data-color-choice]').forEach(button => {
      button.setAttribute('aria-pressed', String(button.dataset.colorChoice === item.color.toLowerCase()));
    });
    const node = item.kind
      ? document.querySelector(`[data-layer="${item.id}"]`)
      : document.querySelector(`[data-id="${item.id}"]`);
    if (!node) return;
    if (item.type === 'text' || item.kind) {
      node.classList.remove('theme-follow-text');
      node.style.color = item.color;
    } else {
      node.classList.remove('theme-follow-surface');
      node.style.background = item.color;
    }
  };
  input?.addEventListener('input', update);
  input?.addEventListener('change', update);
  root?.querySelectorAll('[data-color-choice]').forEach(button => {
    button.addEventListener('click', () => {
      if (!input) return;
      input.value = button.dataset.colorChoice;
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
  });
}

function bindFontSize(item, root) {
  const input = field(root, 'fontSize');
  if (!input) return;
  input.addEventListener('input', () => {
    item.fontSize = clamp(Number(input.value) || 10, 10, 100);
    const output = field(root, 'fontSizeLabel');
    if (output) output.textContent = `${item.fontSize}%`;
    const node = item.kind
      ? document.querySelector(`[data-layer="${item.id}"]`)
      : document.querySelector(`[data-id="${item.id}"]`);
    const text = node?.querySelector('span');
    if (text) text.style.fontSize = `${item.fontSize}cqh`;
  });
}

function hitPath(e, sel) {
  if (e.target instanceof Element && e.target.closest(sel)) return true;
  const path = typeof e.composedPath === 'function' ? e.composedPath() : [];
  return path.some(n => n instanceof Element && n.matches(sel));
}

function applyPanelPosition(panel, key, left, top) {
  const width = panel.getBoundingClientRect().width || panel.offsetWidth;
  const height = panel.getBoundingClientRect().height || panel.offsetHeight;
  const viewportWidth = document.documentElement.clientWidth || window.innerWidth;
  const viewportHeight = document.documentElement.clientHeight || window.innerHeight;
  const x = clamp(left, 0, Math.max(0, viewportWidth - width));
  const y = clamp(top, 0, Math.max(0, viewportHeight - height));
  panel.style.left = `${x}px`;
  panel.style.top = `${y}px`;
  panel.style.right = 'auto';
  panel.style.bottom = 'auto';
  panel.style.transform = 'none';
  sessionStorage.setItem(`${key}X`, String(Math.round(x)));
  sessionStorage.setItem(`${key}Y`, String(Math.round(y)));
}

function keepPanelInViewport(panel, key) {
  if (panel.hidden) return;
  const rect = panel.getBoundingClientRect();
  const viewportWidth = document.documentElement.clientWidth || window.innerWidth;
  const viewportHeight = document.documentElement.clientHeight || window.innerHeight;
  const margin = 8;
  const left = clamp(rect.left, margin, Math.max(margin, viewportWidth - rect.width - margin));
  const top = clamp(rect.top, margin, Math.max(margin, viewportHeight - rect.height - margin));
  if (Math.abs(left - rect.left) > 1 || Math.abs(top - rect.top) > 1) {
    applyPanelPosition(panel, key, left, top);
  }
}

function applySavedPanelPosition(panel, key) {
  const left = sessionStorage.getItem(`${key}X`);
  const top = sessionStorage.getItem(`${key}Y`);
  if (panel.hidden || left === null || top === null) return;
  applyPanelPosition(panel, key, Number(left), Number(top));
}

function clearPanelPosition(panel) {
  ['left', 'top', 'right', 'bottom', 'transform'].forEach(property => panel.style.removeProperty(property));
}

function bindPanelDragging(panel, key, enabled = () => true) {
  if (!panel || panel.dataset.dragBound === 'true') return;
  if (!panel.querySelector('.panel-drag-handle')) return;
  panel.dataset.dragBound = 'true';
  if (key !== 'drawerPanel') applySavedPanelPosition(panel, key);
  if (typeof ResizeObserver === 'function') {
    const observer = new ResizeObserver(() => keepPanelInViewport(panel, key));
    observer.observe(panel);
  }
  new MutationObserver(() => {
    if (!panel.hidden && (key !== 'drawerPanel' || drawerSide() === 'top')) {
      applySavedPanelPosition(panel, key);
    }
  }).observe(panel, { attributes: true, attributeFilter: ['hidden'] });
  panel.addEventListener('pointerdown', e => {
    if (e.button !== 0 || !e.target.closest('.panel-drag-handle') || !enabled()) return;
    e.preventDefault();
    e.stopPropagation();
    const rect = panel.getBoundingClientRect();
    const startX = e.clientX;
    const startY = e.clientY;
    const move = ev => applyPanelPosition(panel, key, rect.left + ev.clientX - startX, rect.top + ev.clientY - startY);
    const finish = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', finish);
      window.removeEventListener('pointercancel', finish);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', finish);
    window.addEventListener('pointercancel', finish);
  });
  window.addEventListener('resize', () => {
    if (panel.hidden) return;
    const left = sessionStorage.getItem(`${key}X`);
    const top = sessionStorage.getItem(`${key}Y`);
    if (left !== null && top !== null && (key !== 'drawerPanel' || drawerSide() === 'top')) {
      applyPanelPosition(panel, key, Number(left), Number(top));
    }
  });
}

function hideDrawer() {
  const d = $('drawer');
  if (!d) return;
  d.hidden = true;
  d.classList.remove('is-open');
  applyDrawerSide();
}

function drawerSide() {
  const saved = sessionStorage.getItem('drawerSide');
  return saved === 'left' || saved === 'top' ? saved : 'right';
}

function applyDrawerSide() {
  const d = $('drawer');
  if (!d) return;
  const side = drawerSide();
  d.classList.toggle('drawer-left', side === 'left');
  d.classList.toggle('drawer-right', side === 'right');
  d.classList.toggle('drawer-top', side === 'top');
  $('sel-bar')?.classList.toggle('drawer-open', side === 'top' && !d.hidden);
  d.querySelectorAll('[data-drawer-side]').forEach(btn => {
    btn.classList.toggle('ghost', btn.getAttribute('data-drawer-side') !== side);
  });
  const grip = $('drawer-resizer');
  if (!grip) return;
  grip.hidden = d.hidden || side === 'top';
  if (side === 'top') {
    d.style.removeProperty('width');
    if (!d.hidden && d.dataset.topPositionApplied !== 'true') {
      applySavedPanelPosition(d, 'drawerPanel');
      d.dataset.topPositionApplied = 'true';
    }
    return;
  }
  d.dataset.topPositionApplied = 'false';
  if (!d.hidden) {
    const rect = d.getBoundingClientRect();
    grip.style.left = `${(side === 'right' ? rect.left : rect.right) - 6}px`;
    grip.setAttribute('aria-valuenow', String(Math.round(rect.width)));
  }
}

function setDrawerSide(side) {
  const next = side === 'left' || side === 'top' ? side : 'right';
  const previous = drawerSide();
  const d = $('drawer');
  if (previous === 'top' && next !== 'top' && d) clearPanelPosition(d);
  sessionStorage.setItem('drawerSide', next);
  applyDrawerSide();
  if (next !== 'top') {
    const width = Number(sessionStorage.getItem('drawerWidth'));
    if (width > 0) setDrawerWidth(width);
  }
}

function setDrawerWidth(width) {
  const d = $('drawer');
  if (!d) return;
  const maximum = Math.max(260, window.innerWidth * 0.92);
  const next = clamp(width, 260, maximum);
  d.style.width = `${next}px`;
  sessionStorage.setItem('drawerWidth', String(Math.round(next)));
  applyDrawerSide();
}

function ensureDrawerResizer() {
  let grip = $('drawer-resizer');
  if (grip) return grip;
  grip = document.createElement('div');
  grip.id = 'drawer-resizer';
  grip.className = 'drawer-resizer';
  grip.hidden = true;
  grip.tabIndex = 0;
  grip.setAttribute('role', 'separator');
  grip.setAttribute('aria-orientation', 'vertical');
  grip.setAttribute('aria-valuemin', '260');
  grip.setAttribute('aria-label', 'Resize sidebar');
  grip.title = 'Drag to resize sidebar';
  document.body.appendChild(grip);

  grip.addEventListener('pointerdown', e => {
    if (e.button !== 0) return;
    const d = $('drawer');
    if (!d || d.hidden) return;
    e.preventDefault();
    const side = drawerSide();
    const rect = d.getBoundingClientRect();
    const startX = e.clientX;
    const startWidth = rect.width;
    const move = ev => setDrawerWidth(
      startWidth + (side === 'right' ? startX - ev.clientX : ev.clientX - startX)
    );
    const finish = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', finish);
      window.removeEventListener('pointercancel', finish);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', finish);
    window.addEventListener('pointercancel', finish);
  });
  grip.addEventListener('keydown', e => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    e.preventDefault();
    const d = $('drawer');
    if (!d) return;
    const increase = drawerSide() === 'right' ? e.key === 'ArrowLeft' : e.key === 'ArrowRight';
    const width = d.getBoundingClientRect().width + (increase ? 16 : -16);
    setDrawerWidth(width);
  });
  return grip;
}

function ensureDrawerChrome() {
  const d = $('drawer');
  if (!d) return;
  ensureDrawerResizer();
  if (!d.querySelector('.drawer-chrome')) {
    const bar = document.createElement('div');
    bar.className = 'drawer-chrome';
    const side = drawerSide();
    bar.innerHTML = `<div class="row">
      <button type="button" class="panel-drag-handle" aria-label="Move editor panel" title="Drag to move"></button>
      <button type="button" class="${side === 'left' ? '' : 'ghost'}" data-drawer-side="left">Left</button>
      <button type="button" class="${side === 'right' ? '' : 'ghost'}" data-drawer-side="right">Right</button>
      <button type="button" class="${side === 'top' ? '' : 'ghost'}" data-drawer-side="top">Top</button>
      <button type="button" class="ghost" data-drawer-close>Close</button>
    </div>`;
    d.prepend(bar);
  }
  bindPanelDragging(d, 'drawerPanel', () => drawerSide() === 'top');
}

function bindDrawerChrome() {
  const d = $('drawer');
  if (!d) return;
  ensureDrawerChrome();
  const savedWidth = Number(sessionStorage.getItem('drawerWidth'));
  if (savedWidth > 0 && drawerSide() !== 'top') setDrawerWidth(savedWidth);
  applyDrawerSide();
  if (drawerSide() === 'top') applySavedPanelPosition(d, 'drawerPanel');
  d.addEventListener('click', e => {
    const close = e.target.closest('[data-drawer-close]');
    if (close) {
      e.preventDefault();
      e.stopPropagation();
      hideDrawer();
      return;
    }
    const sideBtn = e.target.closest('[data-drawer-side]');
    if (sideBtn) {
      e.preventDefault();
      e.stopPropagation();
      setDrawerSide(sideBtn.getAttribute('data-drawer-side'));
    }
  });
  new MutationObserver(() => {
    applyDrawerSide();
    ensureDrawerChrome();
  }).observe(d, { childList: true, attributes: true, attributeFilter: ['hidden'] });
  window.addEventListener('resize', applyDrawerSide);
}

function keepDrawer() {
  skipClickUntil = Date.now() + 1200;
  const d = $('drawer');
  if (!d) return;
  d.hidden = false;
  d.classList.add('is-open');
  applyDrawerSide();
}

let logoPreviewUrl = '';

function brandState(s) {
  if (!s.brand) s.brand = { mode: 'name', logo: '', links: 'left' };
  if (s.brand.mode !== 'logo') s.brand.mode = 'name';
  if (!['left', 'center', 'right'].includes(s.brand.links)) s.brand.links = 'left';
  return s.brand;
}

async function drawerNav(focusIndex) {
  keepDrawer();
  const s = getData();
  if (!s.nav) s.nav = [];
  const brand = brandState(s);
  const d = $('drawer');
  d.hidden = false;
  if (logoPreviewUrl) {
    URL.revokeObjectURL(logoPreviewUrl);
    logoPreviewUrl = '';
  }
  let logoUrl = '';
  if (brand.logo === IDB_LOGO) {
    const file = await getLogoFile();
    if (file) {
      logoPreviewUrl = URL.createObjectURL(file);
      logoUrl = logoPreviewUrl;
    }
  } else if (brand.logo) {
    logoUrl = brand.logo;
  }
  const on = (ok, extra = 'ghost') => ok ? '' : extra;
  const rows = s.nav.map((n, i) => `
    <div class="nav-row">
      <div>
        <label>Label</label>
        <input data-nav-label="${i}" value="${attr(n.label)}">
      </div>
      <div>
        <label>Link</label>
        <input data-nav-href="${i}" value="${attr(n.href)}" placeholder="/about">
      </div>
      <div class="nav-actions">
        <button type="button" data-nav-create="${i}">Create page</button>
        <button type="button" class="ghost" data-nav-open="${i}">Open page</button>
        <button type="button" class="ghost" data-nav-del="${i}">Remove</button>
      </div>
    </div>`).join('');
  d.innerHTML = `
    <h3>Navbar</h3>
    <label>Brand</label>
    <div class="row">
      <button type="button" id="n-brand-name" class="${on(brand.mode === 'name')}">Site name</button>
      <button type="button" id="n-brand-logo" class="${on(brand.mode === 'logo')}">Image logo</button>
    </div>
    <label>Site name</label>
    <input id="n-site" value="${attr(s.site)}">
    <label>Logo</label>
    <div class="nav-logo-preview">${logoUrl ? `<img alt="" src="${attr(logoUrl)}">` : '<span>No logo yet</span>'}</div>
    <div class="row">
      <button type="button" id="n-logo-imp">Import</button>
      <button type="button" class="ghost" id="n-logo-rm">Remove</button>
    </div>
    <label>Link position</label>
    <div class="row">
      <button type="button" data-nav-pos="left" class="${on(brand.links === 'left')}">Left</button>
      <button type="button" data-nav-pos="center" class="${on(brand.links === 'center')}">Center</button>
      <button type="button" data-nav-pos="right" class="${on(brand.links === 'right')}">Right</button>
    </div>
    ${rows || '<p class="err">No links yet</p>'}
    <div class="row">
      <button type="button" id="n-add">Add link</button>
      <button type="button" id="n-apply">Apply</button>
    </div>`;
  const applyFields = () => {
    s.site = d.querySelector('#n-site').value.trim() || s.site;
    s.nav.forEach((n, i) => {
      const label = d.querySelector(`[data-nav-label="${i}"]`);
      const href = d.querySelector(`[data-nav-href="${i}"]`);
      if (label) n.label = label.value.trim() || n.label;
      if (href) n.href = href.value.trim() || '/';
    });
  };
  const refresh = async (focus) => {
    saveLocal();
    await render();
    await drawerNav(focus);
  };
  const slugOf = href => String(href || '').replace(/^\/+/, '').replace(/\/+$/, '');
  d.querySelector('#n-brand-name').onclick = async e => {
    e.preventDefault();
    e.stopPropagation();
    applyFields();
    brand.mode = 'name';
    await refresh(focusIndex);
  };
  d.querySelector('#n-brand-logo').onclick = async e => {
    e.preventDefault();
    e.stopPropagation();
    applyFields();
    brand.mode = 'logo';
    await refresh(focusIndex);
  };
  d.querySelector('#n-logo-imp').onclick = e => {
    e.preventDefault();
    e.stopPropagation();
    applyFields();
    $('logo-file').click();
  };
  d.querySelector('#n-logo-rm').onclick = async e => {
    e.preventDefault();
    e.stopPropagation();
    applyFields();
    brand.logo = '';
    brand.mode = 'name';
    await delLogoFile();
    await refresh(focusIndex);
  };
  d.querySelectorAll('[data-nav-pos]').forEach(btn => {
    btn.onclick = async e => {
      e.preventDefault();
      e.stopPropagation();
      applyFields();
      brand.links = btn.dataset.navPos;
      await refresh(focusIndex);
    };
  });
  d.querySelector('#n-add').onclick = async e => {
    e.preventDefault();
    e.stopPropagation();
    applyFields();
    const used = new Set(s.nav.map(n => String(n.label || '').toLowerCase()));
    let label = 'Link';
    let n = 2;
    while (used.has(label.toLowerCase())) {
      label = 'Link ' + n;
      n += 1;
    }
    s.nav.push({ label, href: '/' });
    await refresh(s.nav.length - 1);
  };
  d.querySelectorAll('[data-nav-del]').forEach(btn => {
    btn.onclick = async e => {
      e.preventDefault();
      e.stopPropagation();
      applyFields();
      s.nav.splice(+btn.dataset.navDel, 1);
      await refresh();
    };
  });
  d.querySelectorAll('[data-nav-create]').forEach(btn => {
    btn.onclick = async e => {
      e.preventDefault();
      e.stopPropagation();
      applyFields();
      const i = +btn.dataset.navCreate;
      const n = s.nav[i];
      if (!n) return;
      let slug = slugOf(n.href);
      if (!slug || slug === 'home') slug = uniqueSlug(n.label || 'page');
      ensurePage(slug);
      n.href = '/' + slug;
      await refresh(i);
    };
  });
  d.querySelectorAll('[data-nav-open]').forEach(btn => {
    btn.onclick = async e => {
      e.preventDefault();
      e.stopPropagation();
      applyFields();
      const n = s.nav[+btn.dataset.navOpen];
      if (!n) return;
      const slug = slugOf(n.href);
      saveLocal();
      if (!slug || slug === 'home') {
        await go('/');
        await drawerNav(+btn.dataset.navOpen);
        return;
      }
      ensurePage(slug);
      sessionStorage.removeItem('preview');
      await go('/' + slug);
    };
  });
  d.querySelector('#n-apply').onclick = async e => {
    e.preventDefault();
    e.stopPropagation();
    applyFields();
    s.nav.forEach(n => {
      n.label = (n.label || '').trim() || 'Link';
      n.href = (n.href || '').trim() || '/';
    });
    await refresh();
  };
  const focus = d.querySelector(`[data-nav-label="${focusIndex}"]`);
  if (focus) focus.focus();
}

function findLayer(id) {
  if (!id) return null;
  for (const h of getHeroes()) {
    const layer = (h.layers || []).find(l => l.id === id);
    if (layer) return { hero: h, layer };
  }
  return null;
}

function selectLayer(id) {
  picked.clear();
  document.querySelectorAll('.page-background, .box, .section-item, .free-text, .btn-item, .shape-item, .file-card, .marquee-item').forEach(b => b.classList.remove('selected'));
  document.querySelectorAll('.hero-layer').forEach(b => b.classList.toggle('selected', b.dataset.layer === id));
  const found = findLayer(id);
  if (found) drawerLayer(found.layer);
  else hideDrawer();
}

function drawerLayer(item) {
  const d = $('drawer');
  keepDrawer();
  d.hidden = false;
  d.classList.add('is-open');
  if (item.kind === 'cta' && item.linkOn == null) item.linkOn = true;
  const link = item.kind === 'cta' ? linkFields(item) : '';
  d.innerHTML = `
    <h3>Hero ${item.kind === 'cta' ? 'button' : 'text'}</h3>
    <label>Text</label>
    <input id="f-text" value="${attr(item.text)}">
    ${sizeFields(item, '%')}
    ${fontSizeFields(item, item.kind === 'cta' ? 28 : 42)}
    ${colorFields(heroTextColor(item))}
    ${link}
    <div class="row">
      <button type="button" id="f-apply">Apply</button>
      <button type="button" class="ghost" id="f-del">Delete</button>
    </div>`;
  bindColor(item, field(d, 'color'), d);
  bindFontSize(item, d);
  if (item.kind === 'cta') bindLinkFields(item, d);
  d.querySelector('#f-apply').onclick = () => {
    item.text = d.querySelector('#f-text').value;
    applySizeFields(item, d);
    applyFontSize(item, d);
    item.color = field(d, 'color').value;
    if (item.kind === 'cta') applyLinkFields(item, d);
    saveLocal();
    render();
    selectLayer(item.id);
  };
  d.querySelector('#f-del').onclick = () => removeThing(null, item.id);
}

function addHeroText(heroId) {
  const h = getHeroes().find(x => x.id === heroId) || getHeroes()[0];
  if (!h) return;
  if (!h.layers) h.layers = [];
  h.layers.push({
    id: uid(), kind: 'text', text: 'Text', x: 20, y: 20, w: 40, h: 10, color: '#ffffff'
  });
  saveLocal();
  render();
}

function drawerHero() {
  const list = getHeroes();
  const s = getData();
  const d = $('drawer');
  d.hidden = false;
  const theme = s.theme === 'light' ? 'light' : 'dark';
  d.innerHTML = `
    <h3>Settings</h3>
    <label>Site name</label>
    <input id="h-site" value="${attr(s.site)}">
    <label>Theme</label>
    <div class="row">
      <button type="button" id="h-dark" class="${theme === 'dark' ? '' : 'ghost'}">Dark</button>
      <button type="button" id="h-light" class="${theme === 'light' ? '' : 'ghost'}">Light</button>
    </div>
    <p class="err" style="color:var(--muted)">${list.filter(h => h.on !== false).length} hero banner(s). Drag Move banner to place it. New banners sit below existing items.</p>
    <label>Change password</label>
    <input id="h-pass-new" type="password" placeholder="New password" autocomplete="new-password">
    <input id="h-pass-ok" type="password" placeholder="Confirm new password" autocomplete="new-password">
    <p class="err" id="h-pass-err" hidden></p>
    <p class="err" style="color:var(--muted)">Changing the password sends an authorization email to jebb2023-1748-13408@bicol-u.edu.ph. The password stays the same until that email is confirmed. Confirming also logs every admin session out of the site.</p>
    <div class="row"><button type="button" id="h-pass">Change password</button></div>
    <div class="row"><button type="button" id="h-apply">Apply</button></div>`;
  d.querySelector('#h-dark').onclick = () => { setTheme('dark'); drawerHero(); };
  d.querySelector('#h-light').onclick = () => { setTheme('light'); drawerHero(); };
  d.querySelector('#h-pass').onclick = () => changePassword();
  d.querySelector('#h-apply').onclick = () => {
    s.site = d.querySelector('#h-site').value.trim() || s.site;
    saveLocal();
    render();
    drawerHero();
  };
}

function drawerPassword() {
  keepDrawer();
  const d = $('drawer');
  d.hidden = false;
  d.innerHTML = `
    <h3>Change password</h3>
    <label>New password</label>
    <input id="h-pass-new" type="password" placeholder="New password" autocomplete="new-password">
    <label>Confirm</label>
    <input id="h-pass-ok" type="password" placeholder="Confirm new password" autocomplete="new-password">
    <p class="err" id="h-pass-err" hidden></p>
    <p class="err" style="color:var(--muted)">An authorization email will be sent to jebb2023-1748-13408@bicol-u.edu.ph. The password will only change after you confirm via the link in that email. All admin sessions will be logged out.</p>
    <div class="row"><button type="button" id="h-pass">Change password</button></div>`;
  d.querySelector('#h-pass').onclick = () => changePassword();
}

function setTheme(mode) {
  const next = mode === 'light' ? 'light' : 'dark';
  getData().theme = next;
  sessionStorage.setItem('theme', next);
  saveLocal();
  applyTheme();
}

async function changePassword() {
  const s = getData();
  const next = $('h-pass-new')?.value || '';
  const ok = $('h-pass-ok')?.value || '';
  const err = $('h-pass-err');
  if (next.length < 4) {
    err.hidden = false;
    err.textContent = 'Use at least 4 characters.';
    return;
  }
  if (next !== ok) {
    err.hidden = false;
    err.textContent = 'Passwords do not match.';
    return;
  }
  const token = uid() + uid() + uid();
  err.hidden = false;
  err.textContent = 'Requesting authorization…';
  try {
    const r = await fetch('/api/content', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-psnl-password': sessionStorage.getItem('adminKey') || s.password || '' },
      body: JSON.stringify({ action: 'request-password', nextPassword: next, token, password: sessionStorage.getItem('adminKey') || s.password || '' })
    });
    const result = await r.json().catch(() => ({}));
    if (!r.ok || !result.ok) {
      err.textContent = result.error || 'Failed to request password change.';
      return;
    }
  } catch (e) {
    err.textContent = 'Network error requesting password change.';
    return;
  }
  const confirmUrl = location.origin + '/?pw_action=confirm&pw_token=' + encodeURIComponent(token);
  const cancelUrl = location.origin + '/?pw_action=cancel&pw_token=' + encodeURIComponent(token);
  let mailed = false;
  let mailError = '';
  try {
    const mail = await fetch('/api/notify-password', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ site: s.site, confirmUrl, cancelUrl })
    });
    const mailResult = await mail.json().catch(() => ({}));
    mailed = mail.ok && mailResult.ok === true;
    if (!mailed && mailResult.error) mailError = mailResult.error;
    else if (!mailed) mailError = `Email service returned HTTP ${mail.status}.`;
  } catch {
    mailError = 'Network error while contacting the email service.';
  }
  if ($('h-pass-new')) $('h-pass-new').value = '';
  if ($('h-pass-ok')) $('h-pass-ok').value = '';
  if (mailed) {
    err.textContent = 'Authorization email sent to jebb2023-1748-13408@bicol-u.edu.ph. The password will not change, and admin sessions stay signed in, until you click Authorize in that email.';
  } else {
    let requestCancelled = false;
    try {
      const cancel = await fetch('/api/content', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'cancel-password', token })
      });
      requestCancelled = cancel.ok;
    } catch {}
    err.textContent = `Email could not be sent: ${mailError} The password was not changed.${requestCancelled ? '' : ' The pending request could not be cancelled; contact the site administrator before retrying.'}`;
  }
}

async function notifyPassword() {}

async function importHero(file, heroId) {
  const video = file.type.startsWith('video/');
  if (!video && !file.type.startsWith('image/')) return;
  const h = getHeroes().find(x => x.id === heroId) || getHeroes().filter(x => x.on !== false).pop() || getHeroes()[0];
  if (!h) return;
  h.type = video ? 'video' : 'image';
  const key = 'hero:' + h.id;
  if (!video && file.size < 1.2e6) {
    h.src = await fileToData(file);
    await delMedia(key);
  } else {
    await putMedia(key, file);
    h.src = 'idb:hero:' + h.id;
  }
  resetHeroPlay();
  saveLocal();
  render();
}

async function removeHeroMedia(heroId) {
  const h = getHeroes().find(x => x.id === heroId) || getHeroes()[0];
  if (!h) return;
  h.src = '';
  h.type = 'image';
  await delMedia('hero:' + h.id);
  resetHeroPlay();
  saveLocal();
  render();
}

async function removeHeroBanner(heroId) {
  const list = getHeroes();
  const h = list.find(x => x.id === heroId);
  if (!h) return;
  h.on = false;
  saveLocal();
  render();
}

function fileToData(file) {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(r.result);
    r.onerror = reject;
    r.readAsDataURL(file);
  });
}

function members(item) {
  const list = pageData().items;
  const ids = new Set();
  const add = i => {
    packOf(i, list).forEach(x => ids.add(x.id));
  };
  if (picked.has(item.id) && picked.size > 1) {
    list.forEach(i => { if (picked.has(i.id)) add(i); });
  } else add(item);
  return list.filter(i => ids.has(i.id));
}

function nodesOf(group) {
  return group.map(i => document.querySelector(`[data-id="${i.id}"]`)).filter(Boolean);
}

function listen(move, end) {
  const onMove = ev => {
    ev.preventDefault();
    move(ev);
  };
  const onEnd = ev => {
    document.removeEventListener('pointermove', onMove, true);
    document.removeEventListener('pointerup', onEnd, true);
    document.removeEventListener('pointercancel', onEnd, true);
    end(ev);
  };
  document.addEventListener('pointermove', onMove, { capture: true, passive: false });
  document.addEventListener('pointerup', onEnd, true);
  document.addEventListener('pointercancel', onEnd, true);
}

function paintPhoto(item) {
  const el = document.querySelector(`[data-id="${item.id}"] img`);
  if (el) el.style.cssText = photoStyle(item);
}

function startImageCrop(item, box) {
  endImageCrop(false);
  imageEdit = { item, id: item.id };
  box.classList.add('img-edit');
  choose(item.id, false);
}

function endImageCrop(save = true) {
  if (!imageEdit) return;
  document.querySelectorAll('.img-edit').forEach(n => n.classList.remove('img-edit'));
  if (save) saveLocal();
  imageEdit = null;
}

function panImage(e, item, box) {
  const rect = box.getBoundingClientRect();
  const x0 = e.clientX;
  const y0 = e.clientY;
  const px0 = item.px == null ? 50 : Number(item.px);
  const py0 = item.py == null ? 50 : Number(item.py);
  listen(ev => {
    const dx = ((ev.clientX - x0) / Math.max(rect.width, 1)) * 100;
    const dy = ((ev.clientY - y0) / Math.max(rect.height, 1)) * 100;
    item.px = clamp(px0 + dx, 0, 100);
    item.py = clamp(py0 + dy, 0, 100);
    paintPhoto(item);
    const root = document.querySelector(`#drawer [data-gid="${item.id}"]`) || $('drawer');
    const sx = field(root, 'px');
    const sy = field(root, 'py');
    if (sx) sx.value = item.px;
    if (sy) sy.value = item.py;
  }, () => {
    skipClickUntil = Date.now() + 400;
    saveLocal();
  });
}

function grabHero(e, el, hero) {
  const y0 = e.clientY;
  const startY = Number(hero.y) || 0;
  let dragging = false;
  listen(ev => {
    const dy = ev.clientY - y0;
    if (!dragging) {
      if (Math.abs(dy) < 6) return;
      dragging = true;
      el.classList.add('dragging');
    }
    el.style.transform = `translateY(${dy}px)`;
  }, async ev => {
    skipClickUntil = Date.now() + 600;
    el.classList.remove('dragging');
    el.style.transform = '';
    if (!dragging) return;
    const dy = ((ev.clientY - y0) / Math.max(window.innerHeight, 1)) * 100;
    settleHero(hero, startY + dy);
    saveLocal();
    await render();
  });
}

function settleHero(hero, y) {
  hero.y = Math.max(0, y);
  const top = hero.y;
  const bottom = hero.y + (Number(hero.h) || HERO_H);
  pageData().items.forEach(i => {
    if (i.y == null) return;
    const ib = (Number(i.y) || 0) + (Number(i.h) || 0);
    if (i.y < bottom && ib > top) i.y = bottom + 2;
  });
  getHeroes().forEach(o => {
    if (o.id === hero.id || o.on === false) return;
    const ot = Number(o.y) || 0;
    const ob = ot + (Number(o.h) || HERO_H);
    if (ot < bottom && ob > top) o.y = bottom + 2;
  });
}

function grab(e, el, item, stage, isLayer) {
  const group = isLayer ? [item] : members(item);
  const nodes = isLayer ? [el] : nodesOf(group);
  const x0 = e.clientX;
  const y0 = e.clientY;
  const list = isLayer ? [] : pageData().items;
  const start = group.map(i => ({ id: i.id, x: i.x, y: i.y }));
  const bounds = group.map((i, index) => ({
    left: Number(start[index].x) || 0,
    top: Number(start[index].y) || 0,
    right: (Number(start[index].x) || 0) + (Number(i.w) || 16)
  }));
  const groupLeft = Math.min(...bounds.map(b => b.left));
  const groupRight = Math.max(...bounds.map(b => b.right));
  const groupTop = Math.min(...bounds.map(b => b.top));
  const origin = list.map(i => ({ id: i.id, x: i.x, y: i.y }));
  const movingIds = new Set(group.map(i => i.id));
  const need = addKey(e) ? 16 : 6;
  let dragging = false;
  let raf = 0;
  const pw = Math.max(stage.width, 1);
  const yBase = isLayer ? Math.max(stage.height, 1) : Math.max(window.innerHeight, 1);
  const home = () => {
    const map = new Map(origin.map(o => [o.id, o]));
    list.forEach(i => {
      if (movingIds.has(i.id)) return;
      const o = map.get(i.id);
      if (!o) return;
      i.x = o.x;
      i.y = o.y;
    });
  };
  const project = (ev) => {
    const dx = clamp(((ev.clientX - x0) / pw) * 100, -groupLeft, Math.max(-groupLeft, 100 - groupRight));
    const dy = Math.max(((ev.clientY - y0) / yBase) * 100, -groupTop);
    start.forEach(s => {
      const i = isLayer ? item : list.find(x => x.id === s.id);
      if (!i) return;
      i.x = (s.x || 0) + dx;
      i.y = (s.y || 0) + dy;
    });
    return { dx, dy };
  };
  listen(ev => {
    const dx = ev.clientX - x0;
    const dy = ev.clientY - y0;
    if (!dragging) {
      if (Math.hypot(dx, dy) < need) return;
      dragging = true;
      nodes.forEach(n => {
        n.classList.add('dragging');
        n.style.zIndex = '80';
      });
    }
    nodes.forEach(n => {
      n.style.transform = `translate(${dx}px, ${dy}px)`;
    });
    if (isLayer) return;
    if (raf) return;
    raf = requestAnimationFrame(() => {
      raf = 0;
      home();
      project(ev);
      const moved = pushHits(group, list, movingIds);
      moved.forEach(paintPos);
    });
  }, async ev => {
    skipClickUntil = Date.now() + 1200;
    if (raf) cancelAnimationFrame(raf);
    if (dragging) {
      if (!isLayer) {
        home();
        project(ev);
        pushHits(group, list, movingIds).forEach(paintPos);
      } else {
        const dy = ((ev.clientY - y0) / yBase) * 100;
        item.x = clamp((start[0].x || 0) + ((ev.clientX - x0) / pw) * 100, 0, 98);
        item.y = clamp((start[0].y || 0) + dy, 0, 400);
      }
      nodes.forEach(n => {
        n.classList.remove('dragging');
        n.style.transform = '';
        n.style.zIndex = '';
      });
      group.forEach(paintPos);
      origin.forEach(o => {
        if (movingIds.has(o.id)) return;
        const i = list.find(x => x.id === o.id);
        if (i) paintPos(i);
      });
      saveLocal();
    }
  });
}

function paintPos(item) {
  const el = document.querySelector(`[data-id="${item.id}"]`) || document.querySelector(`[data-layer="${item.id}"]`);
  if (!el) return;
  if (el.dataset.layer) {
    el.style.left = `${item.x}%`;
    el.style.top = `${item.y}%`;
    el.style.width = `${item.w}%`;
    el.style.height = `${item.h}%`;
  } else {
    el.style.left = `${item.x}%`;
    el.style.top = `${item.y}vh`;
  }
}

function resizeItem(e, el, item, stage) {
  e.preventDefault();
  e.stopPropagation();
  const rect = el.getBoundingClientRect();
  if (item.type === 'marquee' && item.fullWidth) {
    item.fullWidth = false;
    el.classList.remove('edge-to-edge');
    el.style.removeProperty('--marquee-left');
    el.style.removeProperty('--marquee-width');
    const parent = el.offsetParent;
    if (parent) {
      const parentRect = parent.getBoundingClientRect();
      el.style.left = `${rect.left - parentRect.left - parent.clientLeft}px`;
    }
    el.style.width = `${rect.width}px`;
  }
  const sx = e.clientX;
  const sy = e.clientY;
  const minW = 36;
  const minH = 28;
  el.classList.add('dragging');
  listen(ev => {
    const wpx = Math.max(minW, rect.width + (ev.clientX - sx));
    const hpx = Math.max(minH, rect.height + (ev.clientY - sy));
    el.style.width = `${wpx}px`;
    el.style.height = `${hpx}px`;
    if (item.type === 'marquee') window.dispatchEvent(new Event('marquee:resize'));
  }, async ev => {
    skipClickUntil = Date.now() + 500;
    const wpx = Math.max(minW, rect.width + (ev.clientX - sx));
    const hpx = Math.max(minH, rect.height + (ev.clientY - sy));
    const pw = Math.max(stage.width, 1);
    const ph = item.kind ? Math.max(stage.height, 1) : Math.max(window.innerHeight, 1);
    item.w = clamp((wpx / pw) * 100, 2, 100);
    item.h = Math.max(2, (hpx / ph) * 100);
    if (!item.kind) {
      const list = pageData().items;
      const movingIds = new Set(packOf(item, list).map(i => i.id));
      pushHits([item], list, movingIds).forEach(paintPos);
    }
    el.classList.remove('dragging');
    saveLocal();
    await restorePicked();
  });
}

function clamp(n, a, b) { return Math.max(a, Math.min(b, n)); }
function attr(s) {
  return String(s || '').replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
}
