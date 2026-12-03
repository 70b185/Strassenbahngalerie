import { unpack, compileSources, crawlCommons, finalize } from './collect.js';

const $ = (s) => document.querySelector(s);
const ICONS = { alle: 'i-alle', strassenbahn: 'i-strassenbahn', ubahn: 'i-ubahn', autobus: 'i-autobus', historisch: 'i-historisch' };
const CHUNK = 60;
const nf = new Intl.NumberFormat('de-AT');

const state = {
  all: [],
  tabs: [],
  tab: '',
  query: '',
  list: [],
  shown: 0,
  index: -1,
  basket: loadBasket(),
  layout: 1,
  generated: null,
  live: false,
};

// ---------- Daten laden ----------

async function load() {
  progress(true);
  try {
    const res = await fetch('data/gallery.json', { cache: 'no-cache' });
    if (res.ok) {
      const data = await res.json();
      if (data.images?.length) {
        state.tabs = data.tabs;
        state.generated = data.generated;
        state.all = data.images.map(unpack);
        renderTabs();
        applyFilter();
        progress(false);
        return;
      }
    }
  } catch { /* kein Index vorhanden → Live-Modus */ }
  await loadLive();
}

// Fallback ohne vorbereiteten Index: direkt bei Wikimedia Commons nachsehen
async function loadLive() {
  state.live = true;
  const src = await (await fetch('sources.json')).json();
  const cfg = compileSources(src);
  state.tabs = cfg.tabs.map(({ id, label }) => ({ id, label }));
  renderTabs();
  const known = new Set();
  let pending = [];
  let timer = null;
  const flush = () => {
    timer = null;
    if (!pending.length) return;
    state.all.push(...pending);
    pending = [];
    applyFilter({ keepScroll: true });
  };
  await crawlCommons(cfg, {
    maxDepth: 1,
    maxPerRoot: 150,
    concurrency: 3,
    onProgress: ({ images }) => {
      for (const rec of finalize(images)) {
        if (known.has(rec.id)) continue;
        known.add(rec.id);
        pending.push(rec);
      }
      if (!timer) timer = setTimeout(flush, state.all.length ? 1500 : 300);
    },
  });
  flush();
  progress(false);
  if (!state.all.length) $('#empty').hidden = false;
}

// ---------- Filter & Raster ----------

const norm = (s) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/ß/g, 'ss');

function applyFilter({ keepScroll = false } = {}) {
  const q = norm(state.query.trim());
  const words = q ? q.split(/\s+/) : [];
  const list = state.all.filter((r) => {
    if (state.tab && !r.tabs.includes(state.tab)) return false;
    if (!words.length) return true;
    const hay = r._hay || (r._hay = norm(`${r.t} ${r.a} ${r.d}`));
    return words.every((w) => hay.includes(w));
  });
  if (keepScroll && state.shown) {
    // im Live-Modus neue Bilder einfach hinten anhängen
    const seen = new Set(state.list.map((r) => r.id));
    for (const r of list) if (!seen.has(r.id)) state.list.push(r);
  } else {
    state.list = list;
    state.shown = 0;
    $('#grid').replaceChildren();
    if (!keepScroll) window.scrollTo({ top: 0 });
  }
  updateCounts();
  $('#empty').hidden = state.list.length > 0 || (state.live && !state.all.length);
  renderMore();
}

function renderMore() {
  const grid = $('#grid');
  const frag = document.createDocumentFragment();
  const end = Math.min(state.shown + CHUNK, state.list.length);
  for (let i = state.shown; i < end; i++) frag.append(tile(state.list[i], i));
  state.shown = end;
  grid.append(frag);
  requestAnimationFrame(() => {
    if (state.shown < state.list.length && $('#sentinel').getBoundingClientRect().top < innerHeight + 1500) renderMore();
  });
}

function tile(r, i) {
  const ar = Math.min(Math.max(r.w / r.h || 1.5, 0.55), 2.6);
  const b = document.createElement('button');
  b.className = 'tile';
  b.dataset.i = i;
  b.dataset.id = r.id;
  b.style.flexGrow = ar;
  b.style.width = `calc(var(--row) * ${ar.toFixed(3)})`;
  b.setAttribute('aria-label', r.t);
  const img = new Image();
  img.loading = 'lazy';
  img.decoding = 'async';
  img.alt = '';
  img.referrerPolicy = 'no-referrer';
  img.onload = () => img.classList.add('ok');
  img.onerror = () => b.remove();
  img.src = r.th;
  b.append(img);
  if (inBasket(r.id)) b.append(markEl());
  return b;
}
const markEl = () => Object.assign(document.createElement('span'), { className: 'mark', innerHTML: '<svg><use href="#i-check"/></svg>' });

function renderTabs() {
  const nav = $('#tabs');
  nav.replaceChildren();
  const all = [{ id: '', label: 'Alle' }, ...state.tabs];
  for (const t of all) {
    const b = document.createElement('button');
    b.className = 'tab';
    b.dataset.tab = t.id;
    b.innerHTML = `<svg><use href="#${ICONS[t.id || 'alle'] || 'i-alle'}"/></svg><span>${t.label}</span><span class="n"></span>`;
    b.onclick = () => {
      if (location.hash.slice(1) !== t.id) location.hash = t.id;
      else if (state.tab !== t.id) setTab(t.id);
    };
    nav.append(b);
  }
  setTab(location.hash.slice(1), true);
}

function setTab(id, silent) {
  if (id && !state.tabs.some((t) => t.id === id)) id = '';
  state.tab = id;
  for (const b of document.querySelectorAll('.tab')) b.setAttribute('aria-current', String(b.dataset.tab === id));
  document.querySelector('.tab[aria-current="true"]')?.scrollIntoView({ inline: 'nearest', block: 'nearest' });
  if (!silent) applyFilter();
}

function updateCounts() {
  const c = { '': state.all.length };
  for (const r of state.all) for (const t of r.tabs) c[t] = (c[t] || 0) + 1;
  for (const b of document.querySelectorAll('.tab')) b.querySelector('.n').textContent = c[b.dataset.tab] ? nf.format(c[b.dataset.tab]) : '';
  const when = state.generated ? ` · Stand ${new Date(state.generated).toLocaleDateString('de-AT')}` : state.live ? ' · Live-Vorschau' : '';
  $('#stats').textContent = `${nf.format(state.all.length)} Bilder${when}`;
}

// ---------- Großansicht ----------

function openLightbox(i) {
  state.index = i;
  $('#lightbox').hidden = false;
  document.body.style.overflow = 'hidden';
  showCurrent();
}

function closeLightbox() {
  $('#lightbox').hidden = true;
  document.body.style.overflow = '';
  $('#lb-img').removeAttribute('src');
  const t = document.querySelector(`.tile[data-i="${state.index}"]`);
  t?.focus({ preventScroll: true });
  t?.scrollIntoView({ block: 'nearest' });
  state.index = -1;
}

function showCurrent() {
  const r = state.list[state.index];
  if (!r) return;
  const low = $('#lb-low');
  const hi = $('#lb-img');
  low.classList.remove('hide');
  low.src = r.th;
  low.classList.add('ok');
  hi.classList.remove('ok');
  hi.alt = r.t;
  hi.onload = () => { if (hi.dataset.id === r.id) { hi.classList.add('ok'); low.classList.add('hide'); } };
  hi.dataset.id = r.id;
  hi.referrerPolicy = 'no-referrer';
  hi.src = r.v;
  $('#lb-title').textContent = r.t;
  const res = r.w && r.h ? `${r.w} × ${r.h}` : '';
  $('#lb-meta').textContent = [r.a, r.l, r.d, res].filter(Boolean).join(' · ');
  $('#lb-source').href = r.p;
  $('#lb-original').href = r.o;
  updateAddBtn();
  $('#lb-prev').style.visibility = state.index > 0 ? '' : 'hidden';
  $('#lb-next').style.visibility = state.index < state.list.length - 1 ? '' : 'hidden';
  // Nachbarn vorladen
  for (const d of [1, -1]) { const n = state.list[state.index + d]; if (n) { const p = new Image(); p.referrerPolicy = 'no-referrer'; p.src = n.v; } }
}

function step(d) {
  const n = state.index + d;
  if (n < 0 || n >= state.list.length) return;
  state.index = n;
  if (n >= state.shown - 5) renderMore();
  showCurrent();
}

function updateAddBtn() {
  const r = state.list[state.index];
  const on = r && inBasket(r.id);
  const b = $('#lb-add');
  b.classList.toggle('on', !!on);
  b.querySelector('use').setAttribute('href', on ? '#i-check' : '#i-plus');
  b.title = on ? 'Auf der Druckliste' : 'Zur Druckliste';
}

// ---------- Druckliste ----------

function loadBasket() {
  try { return JSON.parse(localStorage.getItem('sbg-basket') || '[]'); } catch { return []; }
}
function saveBasket() {
  try { localStorage.setItem('sbg-basket', JSON.stringify(state.basket)); } catch { /* egal */ }
}
const inBasket = (id) => state.basket.some((r) => r.id === id);

function toggleBasket(r) {
  if (inBasket(r.id)) state.basket = state.basket.filter((x) => x.id !== r.id);
  else {
    const { _hay, ...clean } = r;
    state.basket.push(clean);
    toast('Zur Druckliste hinzugefügt');
  }
  saveBasket();
  updateBasketUi();
  const t = document.querySelector(`.tile[data-id="${CSS.escape(r.id)}"]`);
  if (t) { t.querySelector('.mark')?.remove(); if (inBasket(r.id)) t.append(markEl()); }
}

function updateBasketUi() {
  const n = state.basket.length;
  const badge = $('#basket-count');
  badge.hidden = !n;
  if (badge.textContent !== String(n)) { badge.textContent = n; badge.classList.remove('pop'); void badge.offsetWidth; badge.classList.add('pop'); }
  const list = $('#drawer-list');
  list.replaceChildren(...state.basket.map((r) => {
    const d = document.createElement('div');
    d.className = 'item';
    d.innerHTML = `<img alt="" referrerpolicy="no-referrer"><button class="rm" aria-label="Entfernen"><svg><use href="#i-close"/></svg></button>`;
    d.querySelector('img').src = r.th;
    d.querySelector('.rm').onclick = () => toggleBasket(r);
    return d;
  }));
  $('#drawer-empty').hidden = n > 0;
  $('#drawer-print').disabled = !n;
  $('#drawer-clear').hidden = !n;
  if (state.index >= 0) updateAddBtn();
}

function openDrawer(open) {
  $('#drawer').hidden = !open;
  $('#scrim').hidden = !open;
}

// ---------- Drucken ----------

// Für den Druck immer die größte darstellbare Fassung verwenden
const printSrc = (r) => (/\.tiff?$/i.test(r.o) ? r.v : r.o);

async function printImages(recs, perPage) {
  if (!recs.length) return;
  const root = $('#print-root');
  root.replaceChildren();
  const imgs = [];
  for (let i = 0; i < recs.length; i += perPage) {
    const group = recs.slice(i, i + perPage);
    const pg = document.createElement('section');
    pg.className = `pg n${perPage}`;
    if (perPage === 1 && group[0].w > group[0].h) pg.classList.add('quer');
    for (const r of group) {
      const fig = document.createElement('figure');
      const img = new Image();
      img.referrerPolicy = 'no-referrer';
      img.src = printSrc(r);
      imgs.push({ img, r });
      const cap = document.createElement('figcaption');
      cap.textContent = [r.t, r.a && `Foto: ${r.a}`, r.l].filter(Boolean).join(' · ');
      fig.append(img, cap);
      pg.append(fig);
    }
    root.append(pg);
  }
  toast('Bilder werden für den Druck geladen …', 0);
  await Promise.all(imgs.map(({ img, r }) => new Promise((res) => {
    const done = () => res();
    const timer = setTimeout(() => { if (!img.complete) img.src = r.v; setTimeout(done, 8000); }, 25000);
    img.onload = () => { clearTimeout(timer); done(); };
    img.onerror = () => { clearTimeout(timer); if (img.src !== r.v) { img.onerror = done; img.onload = done; img.src = r.v; } else done(); };
  })));
  toast(null);
  window.print();
}
window.addEventListener('afterprint', () => $('#print-root').replaceChildren());

// ---------- Kleinkram ----------

let toastTimer;
function toast(msg, ms = 1600) {
  const t = $('#toast');
  clearTimeout(toastTimer);
  if (!msg) { t.hidden = true; return; }
  t.textContent = msg;
  t.hidden = false;
  if (ms) toastTimer = setTimeout(() => { t.hidden = true; }, ms);
}

function progress(on) { $('#progress').hidden = !on; }

function shuffle() {
  const a = state.list;
  for (let i = a.length - 1; i > 0; i--) { const j = (Math.random() * (i + 1)) | 0; [a[i], a[j]] = [a[j], a[i]]; }
  state.shown = 0;
  $('#grid').replaceChildren();
  window.scrollTo({ top: 0, behavior: 'smooth' });
  renderMore();
}

// ---------- Ereignisse ----------

$('#grid').addEventListener('click', (e) => {
  const t = e.target.closest('.tile');
  if (t) openLightbox(+t.dataset.i);
});
new IntersectionObserver((es) => { if (es[0].isIntersecting) renderMore(); }, { rootMargin: '1500px' }).observe($('#sentinel'));
window.addEventListener('hashchange', () => setTab(location.hash.slice(1)));

let qTimer;
$('#q').addEventListener('input', (e) => {
  clearTimeout(qTimer);
  qTimer = setTimeout(() => { state.query = e.target.value; applyFilter(); }, 180);
});
$('#shuffle').onclick = shuffle;

$('#lb-close').onclick = closeLightbox;
$('#lb-prev').onclick = () => step(-1);
$('#lb-next').onclick = () => step(1);
$('#lb-add').onclick = () => toggleBasket(state.list[state.index]);
$('#lb-print').onclick = () => printImages([state.list[state.index]], 1);
$('#lightbox').addEventListener('click', (e) => { if (e.target.classList.contains('lb-stage')) closeLightbox(); });

let touchX = null;
$('#lightbox').addEventListener('touchstart', (e) => { touchX = e.touches[0].clientX; }, { passive: true });
$('#lightbox').addEventListener('touchend', (e) => {
  if (touchX == null) return;
  const dx = e.changedTouches[0].clientX - touchX;
  if (Math.abs(dx) > 50) step(dx < 0 ? 1 : -1);
  touchX = null;
});

document.addEventListener('keydown', (e) => {
  if (!$('#lightbox').hidden) {
    if (e.key === 'Escape') closeLightbox();
    else if (e.key === 'ArrowLeft') step(-1);
    else if (e.key === 'ArrowRight') step(1);
    else if (e.key === '+') toggleBasket(state.list[state.index]);
    else if (e.key.toLowerCase() === 'p' && !e.metaKey && !e.ctrlKey) printImages([state.list[state.index]], 1);
    return;
  }
  if (e.key === 'Escape' && !$('#drawer').hidden) openDrawer(false);
  if (e.key === '/' && document.activeElement !== $('#q')) { e.preventDefault(); $('#q').focus(); }
});

$('#basket-btn').onclick = () => openDrawer(true);
$('#drawer-close').onclick = () => openDrawer(false);
$('#scrim').onclick = () => openDrawer(false);
$('#drawer-clear').onclick = () => { state.basket = []; saveBasket(); updateBasketUi(); document.querySelectorAll('.tile .mark').forEach((m) => m.remove()); };
$('#drawer-print').onclick = () => printImages(state.basket, state.layout);
for (const b of document.querySelectorAll('#layout button')) {
  b.onclick = () => {
    state.layout = +b.dataset.n;
    for (const x of document.querySelectorAll('#layout button')) x.setAttribute('aria-checked', String(x === b));
  };
}

updateBasketUi();
load();
