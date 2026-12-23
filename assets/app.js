import { unpack, compileSources, crawlCommons, finalize, decadeOf, safeUrl } from './collect.js?v=20261209';

const $ = (s) => document.querySelector(s);
const ICONS = { links: 'i-link', gedruckt: 'i-printed', alle: 'i-alle', strassenbahn: 'i-strassenbahn', ubahn: 'i-ubahn', autobus: 'i-autobus', umland: 'i-umland', historisch: 'i-historisch', retro: 'i-retro' };
const SORTS = [['mix', 'Gemischt'], ['old', 'Alt → Neu'], ['new', 'Neu → Alt'], ['typ', 'Nach Typ']];
const CHUNK = 60;
const nf = new Intl.NumberFormat('de-AT');

const state = {
  all: [],
  tabs: [],
  view: 'home',     // 'home' | 'catalog'
  tab: '',
  decade: null,
  type: null,
  sort: 'mix',
  query: '',
  list: [],         // aktuell im Raster
  shown: 0,
  lb: { list: [], index: -1 },
  basket: store('sbg-basket', []),
  printed: new Set(store('sbg-printed', [])),   // Liste "Gedruckt" (Reihenfolge = wann hinzugefügt)
  hidePrinted: store('sbg-hide-printed', true), // gedruckte Bilder im Katalog ausblenden
  layout: 1,
  todaySkip: 0,
  todayRec: null,
  generated: null,
  live: false,
};

function store(key, fallback) {
  try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; }
}
function save(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* privater Modus o. Ä. */ }
}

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
        state.all = data.images.map(prep);
        start();
        progress(false);
        return;
      }
    }
  } catch { /* kein Index vorhanden → Live-Modus */ }
  await loadLive();
}

function prep(x) {
  const r = x.id ? x : unpack(x);
  r.dec = decadeOf(r);
  r.vt = r.vt || [];
  return r;
}

function start() {
  renderTabs();
  route();
}

// Fallback ohne vorbereiteten Index: direkt bei Wikimedia Commons nachsehen
async function loadLive() {
  state.live = true;
  const src = await (await fetch('sources.json')).json();
  const cfg = compileSources(src);
  state.tabs = cfg.tabs.map(({ id, label }) => ({ id, label }));
  start();
  const known = new Set();
  let pending = [];
  let timer = null;
  const flush = () => {
    timer = null;
    if (!pending.length) return;
    const first = !state.all.length;
    state.all.push(...pending);
    pending = [];
    if (state.view === 'home') { if (first) renderHome(); else renderCats(); }
    else applyFilter({ keepScroll: true });
  };
  await crawlCommons(cfg, {
    maxDepth: 1,
    maxPerRoot: 150,
    concurrency: 3,
    onProgress: ({ images }) => {
      for (const rec of finalize(images, src)) {
        if (known.has(rec.id)) continue;
        known.add(rec.id);
        pending.push(prep(rec));
      }
      if (!timer) timer = setTimeout(flush, state.all.length ? 1500 : 300);
    },
  });
  flush();
  progress(false);
  if (!state.all.length) $('#empty').hidden = false;
}

// ---------- Navigation (über die Adresse, damit "Zurück" funktioniert) ----------

function go(params) {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v != null && v !== '') p.set(k, v);
  const h = p.toString();
  if (location.hash.slice(1) !== h) location.hash = h;
  else route();
}

function currentParams() {
  return { k: state.tab || 'alle', j: state.decade, t: state.type, s: state.sort !== 'mix' ? state.sort : null };
}

function route() {
  const p = new URLSearchParams(location.hash.slice(1));
  const k = p.get('k');
  if (!k) {
    state.view = 'home';
    show();
    renderHome();
    return;
  }
  if (k === 'links') {
    state.view = 'links';
    state.tab = 'links';
    show();
    markTabs();
    renderLinks();
    return;
  }
  const wasHome = state.view === 'home';
  state.view = 'catalog';
  state.tab = k === 'gedruckt' ? 'gedruckt' : k === 'alle' || !state.tabs.some((t) => t.id === k) ? '' : k;
  state.decade = /^\d{4}$/.test(p.get('j') || '') ? +p.get('j') : null;
  state.type = p.get('t') || null;
  state.sort = SORTS.some(([s]) => s === p.get('s')) ? p.get('s') : 'mix';
  $('#sort-label').textContent = SORTS.find(([s]) => s === state.sort)[1];
  $('#sort').classList.toggle('on', state.sort !== 'mix');
  show();
  markTabs();
  applyFilter({ keepScroll: false, fromHome: wasHome });
}

function show() {
  stopAuto();
  const home = state.view === 'home';
  const links = state.view === 'links';
  $('#home').hidden = !home;
  $('#catalog').hidden = home || links;
  $('#links').hidden = !links;
  document.body.classList.toggle('is-home', home);
  document.body.classList.toggle('is-links', links);
  if (home) markTabs(true);
  if (home || links) window.scrollTo({ top: 0 });
}

// ---------- Links zu anderen Bildergalerien ----------

async function renderLinks() {
  const el = $('#links-list');
  if (el.dataset.done) return;
  let data;
  try { data = await (await fetch('links.json', { cache: 'no-cache' })).json(); } catch { return; }
  el.dataset.done = '1';
  el.replaceChildren(...data.groups.map((g) => {
    const sec = document.createElement('section');
    sec.className = 'link-group';
    const h = document.createElement('h2');
    h.textContent = g.label;
    sec.append(h);
    for (const l of data.links.filter((x) => x.group === g.id)) {
      const a = document.createElement('a');
      a.className = 'link-card';
      a.href = safeUrl(l.url) || '#';
      a.target = '_blank';
      a.rel = 'noopener';
      let host = '';
      try { host = new URL(l.url).hostname.replace(/^www\./, ''); } catch { /* egal */ }
      a.innerHTML = '<span class="link-mono"></span><span class="link-body"><b></b><span></span><small></small></span><svg class="link-go"><use href="#i-right"/></svg>';
      a.querySelector('.link-mono').textContent = l.title.trim()[0].toUpperCase();
      a.querySelector('b').textContent = l.title;
      a.querySelector('.link-body > span').textContent = l.text || '';
      a.querySelector('small').textContent = host;
      sec.append(a);
    }
    return sec;
  }));
}

// ---------- Liste "Gedruckt" ----------

const isDone = (r) => state.printed.has(r.id);
const visible = (r) => !(state.hidePrinted && isDone(r));

function setDone(recs, on) {
  for (const r of recs) {
    if (on) { state.printed.delete(r.id); state.printed.add(r.id); } else state.printed.delete(r.id);
    const t = document.querySelector(`.tile[data-id="${CSS.escape(r.id)}"]`);
    if (t) { t.querySelector('.printed')?.remove(); if (on) t.append(printedEl()); }
  }
  save('sbg-printed', [...state.printed]);
  renderTabs();
  markTabs(state.view === 'home');
  updateStats();
  if (state.lb.index >= 0) updateDoneBtn();
}

function updateDoneBtn() {
  const r = lbCurrent();
  const on = r && isDone(r);
  const b = $('#lb-done');
  b.classList.toggle('on', !!on);
  b.title = on ? 'Von der Liste „Gedruckt“ nehmen' : 'Als gedruckt markieren';
  b.setAttribute('aria-pressed', String(!!on));
}

function updateHideBtn() {
  const b = $('#hide-printed');
  b.classList.toggle('on', state.hidePrinted);
  b.setAttribute('aria-pressed', String(state.hidePrinted));
  b.title = state.hidePrinted ? 'Gedruckte Bilder sind ausgeblendet – einblenden' : 'Gedruckte Bilder ausblenden';
  b.hidden = !state.printed.size || state.tab === 'gedruckt';
}

// ---------- Startseite ----------

// Stabiler Zufall pro Tag
function dayHash(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}
const todayKey = () => new Date().toLocaleDateString('sv-SE'); // JJJJ-MM-TT

function todayPool() {
  // Bevorzugt große, noch nicht gedruckte Bilder
  const fresh = state.all.filter((r) => !state.printed.has(r.id));
  const base = fresh.length ? fresh : state.all;
  const big = base.filter((r) => r.nd || r.w >= 1200);
  return big.length > 20 ? big : base;
}

function todayPick() {
  const pool = todayPool();
  if (!pool.length) return null;
  const day = todayKey();
  const sorted = [...pool].sort((a, b) => dayHash(day + a.id) - dayHash(day + b.id));
  return sorted[state.todaySkip % sorted.length];
}

function renderHome() {
  const r = todayPick();
  state.todayRec = r;
  const img = $('#today-img');
  $('#today-print').disabled = !r;
  $('#today-next').disabled = !r;
  if (r) {
    img.classList.remove('ok');
    img.onload = () => img.classList.add('ok');
    img.onerror = () => { if (img.src !== r.th) img.src = r.th; };
    img.src = r.v;
    img.alt = r.t;
    const tag = [yearText(r), r.vt[0]].filter(Boolean).join(' · ');
    $('#today-tag').textContent = tag;
    $('#today-tag').hidden = !tag;
    $('#today-credit').replaceChildren(...creditNodes(r));
  }
  renderCats();
}

function renderCats() {
  const el = $('#cats');
  const cards = [...state.tabs, { id: '', label: 'Alle Bilder' }];
  if (state.printed.size) cards.push({ id: 'gedruckt', label: 'Gedruckt' });
  cards.push({ id: 'links', label: 'Links' });
  const counts = tabCounts();
  const day = todayKey();
  el.replaceChildren(...cards.map((t) => {
    const inTab = t.id === 'links' ? []
      : t.id === 'gedruckt'
      ? doneList().slice(0, 1)
      : state.all.filter((r) => (!t.id || r.tabs.includes(t.id)) && !isDone(r));
    const good = inTab.filter((r) => r.nd || r.w >= 800);
    const pick = (good.length ? good : inTab).sort((a, b) => dayHash(day + t.id + a.id) - dayHash(day + t.id + b.id))[0];
    const b = document.createElement('button');
    b.className = `cat cat-${t.id || 'alle'}`;
    b.innerHTML = `<img alt="" loading="lazy" referrerpolicy="no-referrer"><span class="cat-label"><svg><use href="#${ICONS[t.id || 'alle']}"/></svg><b></b><small></small></span>`;
    const img = b.querySelector('img');
    img.onload = () => img.classList.add('ok');
    if (pick) img.src = pick.th;
    b.querySelector('b').textContent = t.label;
    b.querySelector('small').textContent = counts[t.id] ? nf.format(counts[t.id]) : '';
    b.onclick = () => go({ k: t.id || 'alle' });
    return b;
  }));
  updateStats();
}

// ---------- Filter & Raster ----------

const norm = (s) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/ß/g, 'ss');

function applyFilter({ keepScroll = false } = {}) {
  const q = norm(state.query.trim());
  const words = q ? q.split(/\s+/) : [];
  const source = state.tab === 'gedruckt' ? doneList() : state.all.filter(visible);
  const base = source.filter((r) => {
    if (state.tab && state.tab !== 'gedruckt' && !r.tabs.includes(state.tab)) return false;
    if (!words.length) return true;
    const hay = r._hay || (r._hay = norm(`${r.t} ${r.a} ${r.y || ''} ${r.dec ? r.dec + 'er' : ''} ${r.vt.join(' ')}`));
    return words.every((w) => hay.includes(w));
  });
  // Facetten: jede Auswahl zählt unter Berücksichtigung der jeweils anderen
  const byType = state.type ? base.filter((r) => r.vt.includes(state.type)) : base;
  const byDecade = state.decade ? base.filter((r) => r.dec === state.decade) : base;
  renderTimeline(byType);
  renderChips(byDecade);
  const list = sortList(state.decade ? byType.filter((r) => r.dec === state.decade) : byType);

  if (keepScroll && state.shown) {
    const seen = new Set(state.list.map((r) => r.id));
    for (const r of list) if (!seen.has(r.id)) state.list.push(r);
  } else {
    state.list = list;
    state.shown = 0;
    $('#grid').replaceChildren();
    if (!keepScroll) window.scrollTo({ top: 0 });
  }
  updateStats();
  $('#empty').hidden = state.list.length > 0 || (state.live && !state.all.length);
  renderMore();
}

// Gedruckte Bilder, zuletzt gedruckte zuerst
function doneList() {
  const byId = state.byId || (state.byId = new Map(state.all.map((r) => [r.id, r])));
  if (byId.size !== state.all.length) { state.byId = null; return doneList(); }
  return [...state.printed].reverse().map((id) => byId.get(id)).filter(Boolean);
}

function sortList(list) {
  if (state.sort === 'mix') {
    if (state.tab === 'gedruckt') return list;
    // jeden Tag eine neue, innerhalb des Tages gleichbleibende Reihenfolge
    const day = todayKey();
    for (const r of list) if (r._day !== day) { r._day = day; r._mix = dayHash(day + r.id); }
    return [...list].sort((a, b) => a._mix - b._mix);
  }
  const key = (r) => r.y || (r.dec ? r.dec + 5 : null);
  const byYear = (a, b, dir) => {
    const ka = key(a), kb = key(b);
    if (ka == null) return kb == null ? 0 : 1;
    if (kb == null) return -1;
    return (ka - kb) * dir;
  };
  if (state.sort === 'typ') {
    return [...list].sort((a, b) => {
      const ta = a.vt[0], tb = b.vt[0];
      if (!ta) return tb ? 1 : byYear(a, b, 1);
      if (!tb) return -1;
      return ta.localeCompare(tb, 'de', { numeric: true }) || byYear(a, b, 1);
    });
  }
  const dir = state.sort === 'old' ? 1 : -1;
  return [...list].sort((a, b) => byYear(a, b, dir));
}

function renderMore() {
  if (state.view !== 'catalog') return;
  const frag = document.createDocumentFragment();
  const end = Math.min(state.shown + CHUNK, state.list.length);
  for (let i = state.shown; i < end; i++) frag.append(tile(state.list[i], i));
  state.shown = end;
  $('#grid').append(frag);
  requestAnimationFrame(() => {
    if (state.shown < state.list.length && $('#sentinel').getBoundingClientRect().top < innerHeight + 1500) renderMore();
  });
}

function sizeTile(el, r) {
  const ar = Math.min(Math.max(r.w / r.h || 1.4, 0.55), 2.6);
  el.style.flexGrow = ar;
  el.style.width = `calc(var(--row) * ${ar.toFixed(3)})`;
}

function tile(r, i) {
  const b = document.createElement('button');
  b.className = 'tile';
  b.dataset.i = i;
  b.dataset.id = r.id;
  sizeTile(b, r);
  b.setAttribute('aria-label', r.t);
  const img = new Image();
  img.loading = 'lazy';
  img.decoding = 'async';
  img.alt = '';
  img.referrerPolicy = 'no-referrer';
  img.onload = () => {
    img.classList.add('ok');
    // Archivbilder ohne bekannte Größe: Seitenverhältnis nachträglich übernehmen
    if (r.nd && img.naturalWidth) { r.w = img.naturalWidth; r.h = img.naturalHeight; r.nd = false; sizeTile(b, r); }
  };
  img.onerror = () => b.remove();
  img.src = r.th;
  b.append(img);
  const typ = state.type && r.vt.includes(state.type) ? state.type : r.vt[0];
  const info = [yearText(r), typ].filter(Boolean).join(' · ');
  if (info) b.append(Object.assign(document.createElement('span'), { className: 'info', textContent: info }));
  if (state.printed.has(r.id)) b.append(printedEl());
  if (inBasket(r.id)) b.append(markEl());
  return b;
}
const markEl = () => Object.assign(document.createElement('span'), { className: 'mark', innerHTML: '<svg><use href="#i-check"/></svg>' });
const printedEl = () => Object.assign(document.createElement('span'), { className: 'printed', title: 'Schon gedruckt', innerHTML: '<svg><use href="#i-printed"/></svg>' });

function tabCounts() {
  const c = { '': 0, gedruckt: doneList().length };
  for (const r of state.all) {
    if (!visible(r)) continue;
    c['']++;
    for (const t of r.tabs) c[t] = (c[t] || 0) + 1;
  }
  return c;
}

function renderTabs() {
  const nav = $('#tabs');
  nav.replaceChildren();
  const extra = [...(state.printed.size ? [{ id: 'gedruckt', label: 'Gedruckt' }] : []), { id: 'links', label: 'Links' }];
  for (const t of [{ id: '', label: 'Alle' }, ...state.tabs, ...extra]) {
    const b = document.createElement('button');
    b.className = `tab tab-${t.id || 'alle'}`;
    b.dataset.tab = t.id;
    b.innerHTML = `<svg><use href="#${ICONS[t.id || 'alle'] || 'i-alle'}"/></svg><span>${t.label}</span><span class="n"></span>`;
    b.onclick = () => go({ k: t.id || 'alle', s: state.sort !== 'mix' ? state.sort : null });
    nav.append(b);
  }
}

function markTabs(none) {
  for (const b of document.querySelectorAll('.tab')) b.setAttribute('aria-current', String(!none && b.dataset.tab === state.tab));
  if (!none) document.querySelector('.tab[aria-current="true"]')?.scrollIntoView({ inline: 'nearest', block: 'nearest' });
}

function updateStats() {
  const c = tabCounts();
  for (const b of document.querySelectorAll('.tab')) b.querySelector('.n').textContent = c[b.dataset.tab] ? nf.format(c[b.dataset.tab]) : '';
  const when = state.generated ? ` · Stand ${new Date(state.generated).toLocaleDateString('de-AT')}` : state.live ? ' · Live-Vorschau' : '';
  $('#stats').textContent = `${nf.format(state.all.length)} Bilder${when}`;
  updateHideBtn();
}

// Fahrzeugtyp-Chips mit Mini-Vorschau (wie die Vorschläge bei der Google-Bildersuche)
function renderChips(base) {
  const counts = new Map();
  const thumb = new Map();
  for (const r of base) for (const t of r.vt) {
    counts.set(t, (counts.get(t) || 0) + 1);
    if (!thumb.has(t)) thumb.set(t, r.th);
  }
  if (state.type && !counts.has(state.type)) counts.set(state.type, 0);
  const el = $('#chips');
  const types = [...counts.entries()].filter(([t, n]) => n >= 2 || t === state.type).sort((a, b) => b[1] - a[1]).slice(0, 40);
  if (state.type) types.sort((a, b) => (b[0] === state.type) - (a[0] === state.type));
  el.hidden = !types.length;
  const prev = el.scrollLeft;
  el.replaceChildren(...types.map(([t, n]) => {
    const on = t === state.type;
    const b = document.createElement('button');
    b.className = 'chip';
    b.setAttribute('aria-pressed', String(on));
    b.title = `${t} · ${nf.format(n)} Bilder`;
    b.innerHTML = `<img alt="" referrerpolicy="no-referrer"><span></span>${on ? '<svg><use href="#i-close"/></svg>' : ''}`;
    const src = thumb.get(t);
    if (src) b.querySelector('img').src = src; else b.querySelector('img').remove();
    b.querySelector('span').textContent = t;
    b.onclick = () => go({ ...currentParams(), t: on ? null : t });
    return b;
  }));
  el.scrollLeft = state.type ? 0 : prev;
}

// Balken-Zeitleiste der Jahrzehnte
function renderTimeline(base) {
  const counts = new Map();
  for (const r of base) if (r.dec) counts.set(r.dec, (counts.get(r.dec) || 0) + 1);
  const el = $('#timeline');
  if (!counts.size && !state.decade) { el.replaceChildren(); el.classList.add('none'); return; }
  el.classList.remove('none');
  const decs = [...counts.keys(), ...(state.decade ? [state.decade] : [])].sort((a, b) => a - b);
  const all = [];
  for (let d = decs[0]; d <= decs[decs.length - 1]; d += 10) all.push(d);
  const max = Math.max(1, ...counts.values());
  const prev = el.scrollLeft;
  el.replaceChildren(...all.map((d) => {
    const n = counts.get(d) || 0;
    const on = state.decade === d;
    const b = document.createElement('button');
    b.className = 'dec';
    b.disabled = !n && !on;
    b.setAttribute('aria-pressed', String(on));
    b.title = `${d}er · ${nf.format(n)} Bilder`;
    const h = n ? 4 + Math.round(Math.sqrt(n / max) * 26) : 2;
    b.innerHTML = `<span class="col"><i style="height:${h}px"></i></span><span class="lbl">${d}</span>`;
    b.onclick = () => go({ ...currentParams(), j: on ? null : d });
    return b;
  }));
  el.scrollLeft = prev;
  if (state.decade) el.querySelector('[aria-pressed="true"]')?.scrollIntoView({ inline: 'nearest', block: 'nearest' });
}

// ---------- Großansicht ----------

function openLightbox(list, i) {
  stopAuto();
  state.lb = { list, index: i };
  $('#lightbox').hidden = false;
  document.body.style.overflow = 'hidden';
  showCurrent();
  pairSendCurrent();
}

function closeLightbox() {
  $('#lightbox').hidden = true;
  document.body.style.overflow = '';
  $('#lb-img').removeAttribute('src');
  if (state.view === 'catalog') {
    const id = lbCurrent()?.id;
    const t = id && document.querySelector(`.tile[data-id="${CSS.escape(id)}"]`);
    t?.focus({ preventScroll: true });
    t?.scrollIntoView({ block: 'nearest' });
  }
  state.lb.index = -1;
}

const lbCurrent = () => state.lb.list[state.lb.index];

function showCurrent() {
  const r = lbCurrent();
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
  const res = r.w && r.h && !r.nd ? `${r.w} × ${r.h}` : '';
  const info = [yearText(r), r.vt.join(', '), res].filter(Boolean).join(' · ');
  const credit = creditNodes(r);
  $('#lb-meta').replaceChildren(...(info ? [info, ...(credit.length ? [' · '] : [])] : []), ...credit);
  $('#lb-source').href = safeUrl(r.p) || '#';
  $('#lb-original').href = safeUrl(r.o) || '#';
  updateAddBtn();
  updateDoneBtn();
  const { index, list } = state.lb;
  $('#lb-prev').style.visibility = index > 0 ? '' : 'hidden';
  $('#lb-next').style.visibility = index < list.length - 1 ? '' : 'hidden';
  for (const d of [1, -1]) { const n = list[index + d]; if (n) { const p = new Image(); p.referrerPolicy = 'no-referrer'; p.src = n.v; } }
}

function step(d) {
  const n = state.lb.index + d;
  if (n < 0 || n >= state.lb.list.length) return;
  state.lb.index = n;
  if (state.lb.list === state.list && n >= state.shown - 5) renderMore();
  showCurrent();
  pairSendCurrent();
}

function updateAddBtn() {
  const r = lbCurrent();
  const on = r && inBasket(r.id);
  const b = $('#lb-add');
  b.classList.toggle('on', !!on);
  b.querySelector('use').setAttribute('href', on ? '#i-check' : '#i-plus');
  b.title = on ? 'Auf der Druckliste' : 'Zur Druckliste';
}

// ---------- Druckliste ----------

const inBasket = (id) => state.basket.some((r) => r.id === id);

function toggleBasket(r) {
  if (!r) return;
  if (inBasket(r.id)) state.basket = state.basket.filter((x) => x.id !== r.id);
  else {
    const { _hay, ...clean } = r;
    state.basket.push(clean);
    toast('Zur Druckliste hinzugefügt');
  }
  save('sbg-basket', state.basket);
  updateBasketUi();
  const t = document.querySelector(`.tile[data-id="${CSS.escape(r.id)}"]`);
  if (t) { t.querySelector('.mark')?.remove(); if (inBasket(r.id)) t.append(markEl()); }
}

function updateBasketUi() {
  const n = state.basket.length;
  const badge = $('#basket-count');
  badge.hidden = !n;
  if (badge.textContent !== String(n)) { badge.textContent = n; badge.classList.remove('pop'); void badge.offsetWidth; badge.classList.add('pop'); }
  $('#drawer-list').replaceChildren(...state.basket.map((r) => {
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
  if (state.lb.index >= 0) updateAddBtn();
}

function openDrawer(open) {
  $('#drawer').hidden = !open;
  $('#scrim').hidden = !open;
}

// ---------- Drucken ----------

// Für den Druck immer die größte darstellbare Fassung verwenden
/** Link für die Bildunterschrift im Druck: ohne https://, lesbar statt %-kodiert.
 *  Bei Kacheln (2 oder 4 pro Seite) nur die Adresse der Quellseite, ohne Pfad. */
function printLink(r, short) {
  const u = short ? safeUrl(r.p) : r.lu || safeUrl(r.p);
  if (!u) return '';
  let s = u;
  try { s = decodeURI(u); } catch { /* bleibt kodiert */ }
  s = s.replace(/^https?:\/\/(www\.)?/i, '').replace(/\/$/, '');
  return short ? 'Quelle: ' + s.split('/')[0] : s;
}

// Für den Druck reichen 3840 px Breite (über 300 dpi auf A4). Riesige Originale (bis 20.000 px)
// bremsen den Druck und werden z. B. in der Firefox-Druckvorschau beim Zoomen nur teilweise gezeichnet.
const PRINT_WIDTH = 3840; // Wikimedia-Standardgröße
function printSrc(r) {
  if (/\.tiff?$/i.test(r.o)) return r.v;
  if (r.w > PRINT_WIDTH && /(^|\/|-)\d+px-/.test(r.th || '')) return r.th.replace(/(\d+)px-(?!.*\d+px-)/, `${PRINT_WIDTH}px-`);
  return r.o;
}

async function printImages(recs, perPage) {
  recs = recs.filter(Boolean);
  if (!recs.length) return;
  const root = $('#print-root');
  root.replaceChildren();
  const imgs = [];
  for (let i = 0; i < recs.length; i += perPage) {
    const group = recs.slice(i, i + perPage);
    const pg = document.createElement('section');
    pg.className = `pg n${perPage}`;
    if (perPage === 1 && group[0].h > group[0].w) pg.classList.add('hoch');
    for (const r of group) {
      const fig = document.createElement('figure');
      const img = new Image();
      img.referrerPolicy = 'no-referrer';
      img.src = printSrc(r);
      imgs.push({ img, r });
      const cap = document.createElement('figcaption');
      // Ab der Lizenz eine neue Zeile, damit die Bildunterschrift schmaler wird
      const line1 = [r.t, yearText(r), r.a && `Foto: ${r.a}`].filter(Boolean).join(' · ');
      const line2 = [r.l && licenseText(r), printLink(r, perPage > 1)].filter(Boolean).join(' · ');
      cap.append(...[line1, line2].filter(Boolean).flatMap((t, i) => (i ? [document.createElement('br'), t] : [t])));
      fig.append(img, cap);
      pg.append(fig);
    }
    root.append(pg);
  }
  // Immer A4 quer; nur ein einzelnes hohes Bild kommt ins Hochformat
  const hoch = perPage === 1 && recs[0].h > recs[0].w;
  let pageStyle = $('#print-page');
  if (!pageStyle) { pageStyle = document.createElement('style'); pageStyle.id = 'print-page'; document.head.append(pageStyle); }
  pageStyle.textContent = `@page { size: A4 ${hoch ? 'portrait' : 'landscape'}; margin: 0; }`;
  toast('Bild wird vorbereitet …', 0);
  await Promise.all(imgs.map(({ img, r }) => new Promise((res) => {
    const done = () => res();
    const timer = setTimeout(() => { if (!img.complete) img.src = r.v; setTimeout(done, 8000); }, 25000);
    img.onload = () => { clearTimeout(timer); done(); };
    img.onerror = () => {
      clearTimeout(timer);
      const fallback = img.src !== r.v ? r.v : img.src !== r.th ? r.th : null;
      if (fallback) { img.onerror = done; img.onload = done; img.src = fallback; } else done();
    };
  })));
  toast(null);
  // Auf die Liste "Gedruckt" – Bild des Tages und Katalog blenden es dann aus
  setDone(recs, true);
  window.print();
}
window.addEventListener('afterprint', () => $('#print-root').replaceChildren());

// ---------- Kleinkram ----------

// Verständlicher Lizenzname (Commons liefert z. B. nur „Attribution“)
const licenseText = (r) => (/^attribution$/i.test(r.l) ? 'Freie Nutzung mit Namensnennung' : r.l);

/** Urheber:in + Lizenz (mit Link zum Lizenztext) + Link zur Quelle, als DOM-Knoten. */
function creditNodes(r) {
  const out = [];
  if (r.a) out.push(`Foto: ${r.a}`);
  if (r.l) {
    const lu = safeUrl(r.lu);
    if (lu) out.push(Object.assign(document.createElement('a'), { href: lu, target: '_blank', rel: 'noopener', textContent: licenseText(r) }));
    else out.push(licenseText(r));
  }
  const p = safeUrl(r.p);
  if (p) out.push(Object.assign(document.createElement('a'), { href: p, target: '_blank', rel: 'noopener', textContent: 'Quelle' }));
  return out.flatMap((n, i) => (i ? [' · ', n] : [n]));
}

const yearText = (r) => (r.y ? String(r.y) : r.dec ? `${r.dec}er` : '');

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

window.addEventListener('hashchange', route);
$('.brand').onclick = (e) => { e.preventDefault(); go({}); };

$('#grid').addEventListener('click', (e) => {
  const t = e.target.closest('.tile');
  if (t) openLightbox(state.list, +t.dataset.i);
});
new IntersectionObserver((es) => { if (es[0].isIntersecting) renderMore(); }, { rootMargin: '1500px' }).observe($('#sentinel'));

let qTimer;
$('#q').addEventListener('input', (e) => {
  clearTimeout(qTimer);
  qTimer = setTimeout(() => { state.query = e.target.value; applyFilter(); }, 180);
});
$('#shuffle').onclick = () => {
  if (state.sort !== 'mix') { go({ ...currentParams(), s: null }); setTimeout(shuffle, 0); } else shuffle();
};
$('#sort').onclick = () => {
  const i = SORTS.findIndex(([k]) => k === state.sort);
  const next = SORTS[(i + 1) % SORTS.length][0];
  go({ ...currentParams(), s: next === 'mix' ? null : next });
};

// Startseite
$('#today-print').onclick = () => printImages([state.todayRec], 1);
$('#today-next').onclick = () => { state.todaySkip++; renderHome(); };
$('#today-open').onclick = () => { if (state.todayRec) openLightbox([state.todayRec], 0); };

// Großansicht
$('#lb-close').onclick = closeLightbox;
$('#lb-prev').onclick = () => step(-1);
$('#lb-next').onclick = () => step(1);
$('#lb-add').onclick = () => toggleBasket(lbCurrent());
$('#lb-done').onclick = () => { const r = lbCurrent(); if (r) setDone([r], !isDone(r)); };
$('#hide-printed').onclick = () => {
  state.hidePrinted = !state.hidePrinted;
  save('sbg-hide-printed', state.hidePrinted);
  toast(state.hidePrinted ? 'Gedruckte Bilder ausgeblendet' : 'Gedruckte Bilder eingeblendet');
  applyFilter();
};
$('#lb-print').onclick = () => printImages([lbCurrent()], 1);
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
  if ($('#pair').open) return;
  if (!$('#lightbox').hidden) {
    if (e.key === 'Escape') closeLightbox();
    else if (e.key === 'ArrowLeft') step(-1);
    else if (e.key === 'ArrowRight') step(1);
    else if (e.key === '+') toggleBasket(lbCurrent());
    else if (e.key.toLowerCase() === 'p' && !e.metaKey && !e.ctrlKey) printImages([lbCurrent()], 1);
    return;
  }
  if (e.key === 'Escape' && !$('#drawer').hidden) openDrawer(false);
  if (e.key === '/' && state.view === 'catalog' && document.activeElement !== $('#q')) { e.preventDefault(); $('#q').focus(); }
});

// Druckliste
$('#basket-btn').onclick = () => openDrawer(true);
$('#drawer-close').onclick = () => openDrawer(false);
$('#scrim').onclick = () => openDrawer(false);
$('#drawer-clear').onclick = () => { state.basket = []; save('sbg-basket', []); updateBasketUi(); document.querySelectorAll('.tile .mark').forEach((m) => m.remove()); };
$('#drawer-print').onclick = () => printImages(state.basket, state.layout);
for (const b of document.querySelectorAll('#layout button')) {
  b.onclick = () => {
    state.layout = +b.dataset.n;
    for (const x of document.querySelectorAll('#layout button')) x.setAttribute('aria-checked', String(x === b));
  };
}

// ---------- Auto-Scroll: ganz langsam durch die Übersicht ----------
// Startet per Knopf, stoppt bei jeder Bewegung der Maus, Tippen, Taste oder Scrollrad.

const AUTO_SPEED = 22;   // Pixel pro Sekunde
const AUTO_GRACE = 1200; // ms nach dem Start, in denen Mausbewegungen noch nicht stoppen
const auto = { on: false, raf: 0, last: 0, y: 0, seen: 0, since: 0, mx: null, my: null };
const mouse = { x: null, y: null };

function autoTick(t) {
  if (!auto.on) return;
  const dt = Math.min(t - (auto.last || t), 100);
  auto.last = t;
  const max = document.documentElement.scrollHeight - innerHeight;
  // Hat sich die Position von außen geändert (z. B. Sprung), dort weitermachen
  if (Math.abs(scrollY - auto.seen) > 2) auto.y = scrollY;
  auto.y = Math.min(auto.y + (AUTO_SPEED * dt) / 1000, max);
  window.scrollTo({ top: auto.y, behavior: 'instant' });
  auto.seen = scrollY;
  if (auto.y >= max - 1 && state.shown >= state.list.length) { stopAuto(); toast('Ende der Liste'); return; }
  auto.raf = requestAnimationFrame(autoTick);
}

function startAuto() {
  if (auto.on || state.view !== 'catalog' || !$('#lightbox').hidden) return;
  auto.on = true;
  auto.last = 0;
  auto.y = auto.seen = scrollY;
  auto.since = performance.now();
  auto.mx = mouse.x; auto.my = mouse.y;
  updateAutoBtn();
  toast(matchMedia('(hover: hover)').matches ? 'Maus bewegen zum Anhalten' : 'Tippen zum Anhalten', 2200);
  auto.raf = requestAnimationFrame(autoTick);
}

function stopAuto() {
  if (!auto.on) return;
  auto.on = false;
  cancelAnimationFrame(auto.raf);
  updateAutoBtn();
}

function updateAutoBtn() {
  const b = $('#autoscroll');
  b.classList.toggle('on', auto.on);
  b.setAttribute('aria-pressed', String(auto.on));
  b.setAttribute('aria-label', auto.on ? 'Durchblättern anhalten' : 'Langsam durchblättern');
  b.querySelector('use').setAttribute('href', auto.on ? '#i-pause' : '#i-play');
}

$('#autoscroll').onclick = (e) => { e.stopPropagation(); auto.on ? stopAuto() : startAuto(); };
// Echte Mausbewegung (Browser melden beim Scrollen teils "Bewegungen" ohne Ortswechsel)
document.addEventListener('mousemove', (e) => {
  mouse.x = e.screenX; mouse.y = e.screenY;
  if (!auto.on) return;
  if (auto.mx == null || performance.now() - auto.since < AUTO_GRACE) { auto.mx = e.screenX; auto.my = e.screenY; return; }
  if (Math.abs(e.screenX - auto.mx) + Math.abs(e.screenY - auto.my) > 3) stopAuto();
}, { passive: true });
for (const ev of ['wheel', 'touchstart', 'keydown']) document.addEventListener(ev, stopAuto, { passive: true, capture: true });
document.addEventListener('pointerdown', (e) => { if (!e.target.closest('#autoscroll')) stopAuto(); }, { capture: true });

// ---------- MIDI: ein Knopf am MIDI-Controller blättert in der Großansicht weiter ----------
// Der Knopf in der Großansicht (#lb-midi) fragt den Browser nach MIDI-Zugriff und wartet dann
// auf einen Tastendruck: Der erste gedrückte Knopf wird gemerkt (localStorage "sbg-midi") und
// blättert ab dann zum nächsten Bild. Erneut auf #lb-midi tippen = anderen Knopf zuweisen.
// Web MIDI gibt es in Chrome, Edge und Opera (Firefox nur mit Zusatz-Erlaubnis, Safari gar nicht)
// und nur über HTTPS (GitHub Pages) oder localhost.

// Controller mit MPE (z. B. ROLI Lightpad) schicken jede Berührung auf einem anderen Kanal und dazu laufend
// Bewegungsdaten. Bei Noten zählt deshalb nur die Tonhöhe, und diese Control Changes sind nie ein Knopf:
// Dateneingabe/RPN (MPE-Einrichtung), CC 74 (Fingerbewegung), Kanal-Modus
const NOT_A_BUTTON = (cc) => cc === 6 || cc === 38 || cc === 74 || (cc >= 96 && cc <= 101) || cc >= 120;

// Früher gespeicherte Knöpfe ("note:0:60", "cc:3:74") auf das jetzige Format bringen
function loadMidiBtn() {
  const [kind, ch, nr] = String(store('sbg-midi', null) ?? '').split(':');
  if (kind === 'cc' && NOT_A_BUTTON(+nr)) return null;
  if (kind === 'note') return `note:${nr ?? ch}`;
  return nr ? `${kind}:${ch}:${nr}` : null;
}

const midi = { access: null, learn: false, btn: loadMidiBtn(), last: 0 };

// Liefert einen Schlüssel wie "note:60", wenn die Nachricht ein "Knopf gedrückt" ist, sonst null
function midiPress(data) {
  const [status, a = 0, b = 0] = data;
  const kind = status & 0xf0;
  const ch = status & 0x0f;
  if (kind === 0x90 && b > 0) return `note:${a}`;            // Note On (Velocity 0 = Note Off)
  if (kind === 0xb0 && b > 0 && !NOT_A_BUTTON(a)) return `cc:${ch}:${a}`;        // Control Change (Loslassen = 0)
  if (kind === 0xc0) return `pc:${ch}:${a}`;                 // Program Change (Fußschalter)
  return null;
}

function onMidiMessage(e) {
  const key = midiPress(e.data);
  if (!key) return;
  if (midi.learn || !midi.btn) {
    midi.btn = key;
    midi.learn = false;
    save('sbg-midi', key);
    updateMidiBtn();
    updateBleBtn();
    toast('MIDI-Knopf gespeichert');
    return;
  }
  if (key !== midi.btn || $('#lightbox').hidden) return;
  const now = performance.now();
  if (now - midi.last < 120) return; // prellende Knöpfe
  midi.last = now;
  step(1);
}

function attachMidiInputs() {
  if (!midi.access) return;
  for (const input of midi.access.inputs.values()) input.onmidimessage = onMidiMessage;
}

async function connectMidi() {
  if (midi.access) return true;
  try {
    midi.access = await navigator.requestMIDIAccess();
  } catch {
    return false;
  }
  attachMidiInputs();
  midi.access.onstatechange = (e) => {
    if (e.port.type === 'input' && e.port.state === 'connected') attachMidiInputs();
    updateMidiBtn();
  };
  updateMidiBtn();
  return true;
}

function midiInputCount() {
  return midi.access ? [...midi.access.inputs.values()].filter((i) => i.state === 'connected').length : 0;
}

function updateMidiBtn() {
  const b = $('#lb-midi');
  const on = !!(midi.access && midi.btn && !midi.learn && midiInputCount());
  b.classList.toggle('on', on);
  b.classList.toggle('learn', midi.learn === 'midi');
  b.setAttribute('aria-pressed', String(on));
  const label = midi.learn === 'midi' ? 'Jetzt Knopf am MIDI-Controller drücken'
    : on ? 'MIDI-Knopf verbunden (tippen, um einen anderen Knopf zu wählen)'
    : 'MIDI-Knopf verbinden';
  b.title = label;
  b.setAttribute('aria-label', label);
}

if (navigator.requestMIDIAccess) {
  $('#lb-midi').hidden = false;
  $('#lb-midi').onclick = async () => {
    if (midi.learn) { midi.learn = false; updateMidiBtn(); updateBleBtn(); toast(null); return; }
    if (!(await connectMidi())) { toast('Kein Zugriff auf MIDI erlaubt', 2600); return; }
    if (!midiInputCount()) { toast('Kein MIDI-Gerät gefunden', 2600); return; }
    midi.learn = 'midi';
    updateMidiBtn();
    updateBleBtn();
    toast('Jetzt den Knopf am Controller drücken', 0);
  };
  // Schon einmal eingerichtet: ohne Nachfrage wieder verbinden, wenn der Browser es erlaubt
  if (midi.btn) {
    navigator.permissions?.query({ name: 'midi' })
      .then((p) => { if (p.state === 'granted') connectMidi(); })
      .catch(() => {});
  }
}

// ---------- Bluetooth-MIDI direkt im Browser (Web Bluetooth) ----------
// Der Knopf #lb-ble verbindet einen Bluetooth-LE-MIDI-Controller direkt mit der Seite, ohne dass
// Windows ihn koppeln oder als MIDI-Gerät kennen muss. Die Knopfdrücke laufen durch dieselbe
// Logik wie bei Web MIDI (gemerkter Knopf in "sbg-midi"). Web Bluetooth gibt es in Chrome und
// Edge (Windows, macOS, Android, ChromeOS), nicht in Firefox und Safari.

const BLE_MIDI_SERVICE = '03b80e5a-ede8-4b33-a751-6ce34ec4c700';
const BLE_MIDI_CHAR = '7772e5db-3868-4112-a1a9-f2669d106bf3';
const ble = { device: null, connected: false, retry: 0 };

// Anzahl der Datenbytes je Statusbyte
function midiDataLen(status) {
  if (status >= 0xf8) return 0;                       // Echtzeit (Clock, Start, Stop …)
  if (status === 0xf1 || status === 0xf3) return 1;
  if (status === 0xf2) return 2;
  if (status >= 0xf4) return 0;
  const k = status & 0xf0;
  return k === 0xc0 || k === 0xd0 ? 1 : 2;
}

// Zerlegt ein BLE-MIDI-Paket (Kopfbyte, dann Zeitstempel + Nachrichten, auch "Running Status")
function parseBleMidi(bytes, emit) {
  let i = 1;
  let status = 0;
  while (i < bytes.length) {
    if (bytes[i] & 0x80) {                // Zeitstempel-Byte
      i++;
      if (i >= bytes.length) break;
      if (bytes[i] & 0x80) {
        const s = bytes[i++];
        if (s >= 0xf8) { emit([s]); continue; } // Echtzeit unterbricht den Running Status nicht
        status = s;
      }
    }
    if (!status) break;
    if (status === 0xf0) {                // SysEx: bis zum Ende überspringen
      while (i < bytes.length && bytes[i] !== 0xf7) i++;
      i++;
      status = 0;
      continue;
    }
    const n = midiDataLen(status);
    if (i + n > bytes.length) break;
    emit([status, ...bytes.slice(i, i + n)]);
    i += n;
    if (status >= 0xf0) status = 0;       // Systemnachrichten haben keinen Running Status
  }
}

function onBleData(e) {
  const v = e.target.value;
  const bytes = Array.from(new Uint8Array(v.buffer, v.byteOffset, v.byteLength));
  parseBleMidi(bytes, (data) => onMidiMessage({ data }));
}

async function bleConnect(device) {
  const server = await device.gatt.connect();
  const service = await server.getPrimaryService(BLE_MIDI_SERVICE);
  const ch = await service.getCharacteristic(BLE_MIDI_CHAR);
  ch.addEventListener('characteristicvaluechanged', onBleData);
  await ch.startNotifications();
  ble.connected = true;
  ble.retry = 0;
  updateBleBtn();
  keepAwake();
}

function bleOnDisconnect() {
  ble.connected = false;
  updateBleBtn();
  // Kurz weg (Akku, Reichweite): ein paar Mal still neu verbinden
  if (ble.device && ble.retry < 5) {
    const wait = 1000 * 2 ** ble.retry++;
    setTimeout(() => { if (!ble.connected && ble.device) bleConnect(ble.device).catch(bleOnDisconnect); }, wait);
  } else if (ble.device) {
    toast('Bluetooth-Controller getrennt', 2600);
  }
}

async function bleUse(device) {
  if (ble.device && ble.device !== device) ble.device.removeEventListener('gattserverdisconnected', bleOnDisconnect);
  ble.device = device;
  device.addEventListener('gattserverdisconnected', bleOnDisconnect);
  await bleConnect(device);
}

function updateBleBtn() {
  const b = $('#lb-ble');
  if (b.hidden) return;
  const on = ble.connected && !!midi.btn && midi.learn !== 'ble';
  b.classList.toggle('on', on);
  b.classList.toggle('learn', midi.learn === 'ble');
  b.setAttribute('aria-pressed', String(on));
  const label = midi.learn === 'ble' ? 'Jetzt Knopf am Bluetooth-Controller drücken'
    : on ? 'Bluetooth-Controller verbunden (tippen, um einen anderen Knopf zu wählen)'
    : 'Bluetooth-MIDI-Controller verbinden';
  b.title = label;
  b.setAttribute('aria-label', label);
}

function bleLearn() {
  midi.learn = 'ble';
  updateBleBtn();
  updateMidiBtn();
  toast('Jetzt den Knopf am Controller drücken', 0);
}

if (navigator.bluetooth?.requestDevice) {
  $('#lb-ble').hidden = false;
  updateBleBtn();
  $('#lb-ble').onclick = async () => {
    if (midi.learn) { midi.learn = false; updateBleBtn(); updateMidiBtn(); toast(null); return; }
    if (ble.connected) { bleLearn(); return; }
    let device;
    try {
      // requestDevice muss direkt im Klick passieren (Nutzergeste)
      device = await navigator.bluetooth.requestDevice({ filters: [{ services: [BLE_MIDI_SERVICE] }] });
    } catch (err) {
      if (err?.name === 'NotFoundError') return; // Auswahl abgebrochen
      toast(err?.name === 'SecurityError' || err?.name === 'NotAllowedError'
        ? 'Bluetooth ist hier nicht erlaubt' : 'Bluetooth nicht verfügbar', 2600);
      return;
    }
    toast('Verbinde …', 0);
    try {
      await bleUse(device);
    } catch {
      toast('Verbindung fehlgeschlagen', 2600);
      return;
    }
    if (midi.btn) toast('Bluetooth-Controller verbunden'); else bleLearn();
  };
  // Schon erlaubte Geräte beim Laden still wieder verbinden (wo der Browser getDevices kennt)
  if (midi.btn && navigator.bluetooth.getDevices) {
    navigator.bluetooth.getDevices()
      .then((ds) => { const d = ds[0]; if (d) return bleUse(d); })
      .catch(() => {});
  }
}

// ---------- Handy und PC koppeln ----------
// Beide Geräte öffnen dieselbe Seite und teilen sich einen 8-stelligen Code (localStorage "sbg-pair").
// Wird auf einem Gerät geblättert, zeigt das andere dasselbe Bild. So kann ein MIDI-Controller am
// Handy hängen und trotzdem den PC mitsteuern. Übertragen wird über ntfy.sh (HTTPS, ohne Konto):
// senden per POST, empfangen per EventSource. Das Gratis-Limit sind 250 Nachrichten am Tag,
// deshalb wird bei schnellem Blättern höchstens einmal pro Sekunde das jeweils letzte Bild gesendet.

// Abgeschaltet: ntfy.sh lehnt Nachrichten von fremden Webseiten ab (403). Erst mit einem anderen Dienst wieder einschalten.
const PAIR_ENABLED = false;
const PAIR_HOST = 'https://ntfy.sh';
const PAIR_GAP = 1000;
const PAIR_WAIT = 10000;
const randomDigits = (n) => Array.from(crypto.getRandomValues(new Uint32Array(n)), (x) => x % 10).join('');
const pair = { code: store('sbg-pair', null), me: randomDigits(12), es: null, peer: false, last: 0, timer: 0, wait: 0, applying: false };
let wakeLock = null;

async function pairPost(msg) {
  if (!pair.code) return;
  try {
    const res = await fetch(`${PAIR_HOST}/sbg-${pair.code}?cache=no&firebase=no`, { method: 'POST', body: JSON.stringify({ f: pair.me, ...msg }) });
    if (res.status === 429) toast('Kopplung: Limit für heute erreicht', 3000);
    else if (!res.ok) pairStatus('Der Dienst ntfy.sh meldet einen Fehler.');
  } catch {
    pairStatus('ntfy.sh ist nicht erreichbar, vielleicht vom Netzwerk gesperrt.');
  }
}

function pairSendCurrent() {
  if (!pair.peer || pair.applying || pair.timer) return;
  pair.timer = setTimeout(() => {
    pair.timer = 0;
    pair.last = Date.now();
    const r = lbCurrent();
    if (r) pairPost({ i: r.id });
  }, Math.max(0, pair.last + PAIR_GAP - Date.now()));
}

function pairShow(id) {
  const rec = state.all.find((r) => r.id === id);
  if (!rec || lbCurrent()?.id === id) return;
  // Ein noch nicht gesendetes eigenes Bild ist damit überholt
  clearTimeout(pair.timer);
  pair.timer = 0;
  pair.applying = true;
  if ($('#lightbox').hidden) {
    const i = state.list.indexOf(rec);
    if (i >= 0) openLightbox(state.list, i); else openLightbox([rec], 0);
  } else {
    const { list, index } = state.lb;
    const i = list.indexOf(rec);
    // Am anderen Gerät ist vielleicht eine andere Rubrik offen: Bild an dieser Stelle einfügen
    state.lb = i >= 0 ? { list, index: i } : { list: list.toSpliced(index + 1, 0, rec), index: index + 1 };
    showCurrent();
  }
  pair.applying = false;
}

function onPairMessage(e) {
  let m;
  try { m = JSON.parse(JSON.parse(e.data).message); } catch { return; }
  if (!m || m.f === pair.me) return;
  const fresh = !pair.peer;
  clearTimeout(pair.wait);
  pair.peer = true;
  pairStatus('Verbunden. Beide Geräte blättern jetzt gemeinsam.', true);
  if (fresh) toast('Geräte sind gekoppelt', 2600);
  if (m.hello) pairPost({ ack: 1 });
  if (typeof m.i === 'string') pairShow(m.i);
}

function pairStatus(text, ok = false) {
  $('#pair-status').textContent = text;
  $('#pair-status').classList.toggle('ok', ok);
  $('#pair-off').hidden = !pair.peer;
  const b = $('#lb-pair');
  b.classList.toggle('on', pair.peer);
  b.setAttribute('aria-pressed', String(pair.peer));
}

function pairConnect(code) {
  pairDisconnect();
  pair.code = code;
  save('sbg-pair', code);
  $('#pair-code').textContent = `${code.slice(0, 4)} ${code.slice(4)}`;
  pairStatus('Warte auf das andere Gerät …');
  const es = new EventSource(`${PAIR_HOST}/sbg-${code}/sse`);
  pair.es = es;
  es.onmessage = onPairMessage;
  // Auch nach jedem Wiederverbinden melden, damit beide Seiten voneinander wissen
  es.onopen = () => pairPost({ hello: 1 });
  es.onerror = () => {
    if (!pair.peer) pairStatus('ntfy.sh ist nicht erreichbar, vielleicht vom Netzwerk gesperrt.');
    // Nach einem HTTP-Fehler gibt EventSource auf, dann später selbst neu versuchen
    if (es.readyState === EventSource.CLOSED) setTimeout(() => { if (pair.es === es) pairConnect(code); }, 30000);
  };
}

function pairDisconnect() {
  pair.es?.close();
  clearTimeout(pair.timer);
  clearTimeout(pair.wait);
  Object.assign(pair, { es: null, peer: false, timer: 0 });
}

function pairJoin() {
  const code = $('#pair-input').value.replace(/\D/g, '');
  if (code.length !== 8) { pairStatus('Der Code hat 8 Ziffern.'); return; }
  $('#pair-input').value = '';
  pairConnect(code);
  pair.wait = setTimeout(() => {
    if (!pair.peer) pairStatus('Das andere Gerät antwortet nicht. Ist dort die Seite offen und der Code richtig?');
  }, PAIR_WAIT);
}

$('#lb-pair').onclick = () => {
  if (!pair.es) pairConnect(pair.code || randomDigits(8));
  $('#pair').showModal();
};
$('#pair-close').onclick = () => $('#pair').close();
$('#pair').addEventListener('click', (e) => { if (e.target === $('#pair')) $('#pair').close(); });
$('#pair-join').onclick = pairJoin;
$('#pair-input').addEventListener('keydown', (e) => { if (e.key === 'Enter') pairJoin(); });
$('#pair-off').onclick = () => {
  pairDisconnect();
  pair.code = null;
  save('sbg-pair', null);
  pairStatus('');
  $('#pair').close();
  toast('Kopplung beendet');
};

// Mit verbundenem Bluetooth-Controller den Bildschirm anlassen: Schläft das Handy ein, reißt die Verbindung ab
async function keepAwake() {
  if (!ble.connected || document.hidden || !navigator.wakeLock || (wakeLock && !wakeLock.released)) return;
  try { wakeLock = await navigator.wakeLock.request('screen'); } catch { /* z. B. Energiesparmodus */ }
}
document.addEventListener('visibilitychange', keepAwake);

// Schon einmal gekoppelt: beim Laden von selbst wieder verbinden
$('#lb-pair').hidden = !PAIR_ENABLED;
if (PAIR_ENABLED && pair.code) pairConnect(pair.code);

updateBasketUi();
load();
