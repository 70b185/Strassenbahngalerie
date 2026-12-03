// Gemeinsames Modul zum Einsammeln der Bilder.
// Läuft im Browser (Live-Modus) und in Node ≥ 18 (scripts/build-index.mjs).

const COMMONS_API = 'https://commons.wikimedia.org/w/api.php';
const OPENVERSE_API = 'https://api.openverse.org/v1';
const THUMB_WIDTH = 500;      // Wikimedia-Standardgröße für Vorschaubilder
const VIEW_WIDTH = 1920;      // Wikimedia-Standardgröße für die Großansicht
const IMAGE_MIME = /^image\/(jpeg|png|webp|tiff|gif)$/;

const isNode = typeof window === 'undefined';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export function compileSources(src) {
  const rx = (list = []) => list.map((s) => new RegExp(s, 'i'));
  return {
    ...src,
    excludeRx: rx(src.exclude),
    excludeFilesRx: rx(src.excludeFiles),
    tabRx: (src.tabs || []).map((t) => ({ id: t.id, rx: rx(t.keywords) })),
  };
}

export function classify(text, cfg) {
  const out = [];
  for (const t of cfg.tabRx) if (t.rx.some((r) => r.test(text))) out.push(t.id);
  return out;
}

function stripHtml(s = '') {
  return String(s)
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/\s+/g, ' ')
    .trim();
}

function prettyTitle(fileTitle) {
  return fileTitle
    .replace(/^File:/, '')
    .replace(/\.[a-z0-9]{3,4}$/i, '')
    .replace(/_/g, ' ')
    .trim();
}

async function getJson(url, { headers = {}, retries = 4 } = {}) {
  for (let attempt = 0; ; attempt++) {
    try {
      const res = await fetch(url, { headers });
      if (res.status === 429 || res.status >= 500) throw Object.assign(new Error(`HTTP ${res.status}`), { retry: true, status: res.status });
      if (!res.ok) throw Object.assign(new Error(`HTTP ${res.status}`), { status: res.status });
      return await res.json();
    } catch (e) {
      if (attempt >= retries || (e.status && !e.retry)) throw e;
      await sleep(1500 * 2 ** attempt);
    }
  }
}

function nodeHeaders(userAgent) {
  return isNode ? { 'User-Agent': userAgent || 'Strassenbahngalerie/1.0 (https://github.com/70b185/Strassenbahngalerie)' } : {};
}

// ---------- Wikimedia Commons ----------

/** Holt alle Dateien + Unterkategorien einer Kategorie (inkl. Bildinfos). */
async function fetchCategory(title, opts) {
  const files = [];
  const subcats = [];
  const params = {
    action: 'query',
    format: 'json',
    formatversion: '2',
    origin: '*',
    generator: 'categorymembers',
    gcmtitle: `Category:${title}`,
    gcmtype: 'file|subcat',
    gcmlimit: '50',
    prop: 'imageinfo',
    iiprop: 'url|size|mime|extmetadata',
    iiurlwidth: String(THUMB_WIDTH),
    iiextmetadatafilter: 'Artist|LicenseShortName|LicenseUrl|DateTimeOriginal|ObjectName',
  };
  let cont = {};
  const byId = new Map();
  do {
    const qs = new URLSearchParams({ ...params, ...cont });
    const data = await getJson(`${COMMONS_API}?${qs}`, { headers: nodeHeaders(opts.userAgent) });
    for (const p of data?.query?.pages || []) {
      if (p.ns === 14) {
        const name = p.title.replace(/^Category:/, '');
        if (!subcats.includes(name)) subcats.push(name);
      } else if (p.ns === 6) {
        const prev = byId.get(p.pageid) || { title: p.title };
        if (p.imageinfo?.[0]) prev.info = p.imageinfo[0];
        byId.set(p.pageid, prev);
      }
    }
    cont = data.continue || null;
  } while (cont);
  for (const f of byId.values()) if (f.info) files.push(f);
  return { files, subcats };
}

// Großansicht: 1920px-Fassung, oder Original wenn kleiner. TIFFs immer als JPG-Vorschau.
function viewUrl(thumb, orig, width) {
  const tif = /\.tiff?$/i.test(orig);
  if (!thumb || thumb === orig || !/(^|\/|-)\d+px-/.test(thumb)) return orig;
  if (width > VIEW_WIDTH || tif) return thumb.replace(/(\d+)px-(?!.*\d+px-)/, `${Math.min(width, VIEW_WIDTH)}px-`);
  return orig;
}

function commonsRecord(f) {
  const ii = f.info;
  const m = ii.extmetadata || {};
  const thumb = ii.thumburl || ii.url;
  const view = viewUrl(ii.thumburl, ii.url, ii.width);
  return {
    id: 'c:' + f.title.replace(/^File:/, ''),
    src: 'commons',
    t: stripHtml(m.ObjectName?.value) || prettyTitle(f.title),
    th: thumb,
    v: view,
    o: ii.url, // Original = beste Auflösung (für Druck & Download)
    w: ii.width,
    h: ii.height,
    p: ii.descriptionurl,
    a: stripHtml(m.Artist?.value).slice(0, 120),
    l: stripHtml(m.LicenseShortName?.value),
    lu: m.LicenseUrl?.value || '',
    d: stripHtml(m.DateTimeOriginal?.value).slice(0, 10),
    tabs: [],
  };
}

/**
 * Durchsucht alle konfigurierten Commons-Kategorien.
 * onProgress({images, category}) wird nach jeder Kategorie aufgerufen.
 */
export async function crawlCommons(cfg, { maxDepth, maxPerRoot, concurrency = 4, onProgress, userAgent, log = () => {} } = {}) {
  const cache = new Map(); // Kategorie → Promise<{files, subcats}>
  const images = new Map(); // id → record
  const getCat = (t) => {
    if (!cache.has(t)) cache.set(t, fetchCategory(t, { userAgent }).catch((e) => { log(`  ! ${t}: ${e.message}`); return { files: [], subcats: [] }; }));
    return cache.get(t);
  };

  for (const rootDef of cfg.commons) {
    const root = typeof rootDef === 'string' ? { title: rootDef } : rootDef;
    const depthLimit = Math.min(root.depth ?? cfg.defaultDepth ?? 3, maxDepth ?? Infinity);
    const limit = maxPerRoot ?? cfg.maxPerRoot ?? Infinity;
    const seen = new Set([root.title]);
    let queue = [root.title];
    let count = 0;
    log(`» ${root.title} (Tiefe ${depthLimit})`);

    for (let depth = 0; depth <= depthLimit && queue.length && count < limit; depth++) {
      const next = [];
      for (let i = 0; i < queue.length && count < limit; i += concurrency) {
        const slice = queue.slice(i, i + concurrency);
        const results = await Promise.all(slice.map(getCat));
        results.forEach(({ files, subcats }, k) => {
          const catName = slice[k];
          for (const f of files) {
            if (count >= limit) break;
            if (!IMAGE_MIME.test(f.info.mime) || f.info.width < (cfg.minWidth || 0)) continue;
            if (cfg.excludeFilesRx.some((r) => r.test(f.title))) continue;
            const id = 'c:' + f.title.replace(/^File:/, '');
            let rec = images.get(id);
            if (!rec) { rec = commonsRecord(f); images.set(id, rec); count++; }
            const tabs = new Set(rec.tabs);
            if (root.tab) tabs.add(root.tab);
            classify(`${f.title} ${catName}`, cfg).forEach((t) => tabs.add(t));
            rec.tabs = [...tabs];
          }
          for (const s of subcats) {
            if (seen.has(s) || cfg.excludeRx.some((r) => r.test(s))) continue;
            seen.add(s);
            next.push(s);
          }
          onProgress?.({ images, category: catName });
        });
      }
      queue = next;
    }
    log(`  ${count} neue Bilder, gesamt ${images.size}`);
  }
  return images;
}

// ---------- Openverse (Flickr u. a.) ----------

export async function openverseToken(clientId, clientSecret, userAgent) {
  const res = await fetch(`${OPENVERSE_API}/auth_tokens/token/`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded', ...nodeHeaders(userAgent) },
    body: new URLSearchParams({ grant_type: 'client_credentials', client_id: clientId, client_secret: clientSecret }),
  });
  if (!res.ok) throw new Error(`Openverse-Token: HTTP ${res.status}`);
  return (await res.json()).access_token;
}

export async function crawlOpenverse(cfg, images, { token, delayMs = 3500, maxPages = 50, userAgent, log = () => {} } = {}) {
  const ov = cfg.openverse;
  if (!ov?.enabled) return images;
  const must = (ov.mustMatch || []).map((s) => s.toLowerCase());
  const headers = { ...nodeHeaders(userAgent), ...(token ? { Authorization: `Bearer ${token}` } : {}) };
  const pageSize = token ? 200 : 20;

  for (const q of ov.queries) {
    let added = 0;
    for (let page = 1; page <= maxPages; page++) {
      const qs = new URLSearchParams({ q: q.q, page_size: String(pageSize), page: String(page), mature: 'false' });
      if (ov.excludeSources?.length) qs.set('excluded_source', ov.excludeSources.join(','));
      let data;
      try {
        data = await getJson(`${OPENVERSE_API}/images/?${qs}`, { headers });
      } catch (e) {
        if (e.status === 400 || e.status === 401) break; // Seitenlimit erreicht
        log(`  ! Openverse "${q.q}" S.${page}: ${e.message}`);
        break;
      }
      for (const r of data.results || []) {
        const tagText = (r.tags || []).map((t) => t.name).join(' ');
        const text = `${r.title || ''} ${tagText}`;
        const lower = text.toLowerCase();
        if (must.length && !must.some((m) => lower.includes(m))) continue;
        if (cfg.excludeFilesRx.some((rx) => rx.test(text))) continue;
        if (/wikimedia\.org/.test(r.foreign_landing_url || '')) continue;
        if (r.width && r.width < (cfg.minWidth || 0)) continue;
        const tabs = new Set(classify(text, cfg));
        // Nur übernehmen, wenn Titel/Schlagworte erkennbar ein Verkehrsmittel oder die Wiener Linien nennen
        if (!tabs.size && !lower.includes('wiener linien')) continue;
        if (q.tab) tabs.add(q.tab);
        const id = 'o:' + r.id;
        const existing = images.get(id);
        if (existing) { existing.tabs = [...new Set([...existing.tabs, ...tabs])]; continue; }
        images.set(id, {
          id,
          src: r.source || 'openverse',
          t: (r.title || 'Ohne Titel').trim(),
          th: r.thumbnail || r.url,
          v: r.url,
          o: r.url,
          w: r.width || 1200,
          h: r.height || 900,
          p: r.foreign_landing_url,
          a: (r.creator || '').slice(0, 120),
          l: `CC ${String(r.license || '').toUpperCase()} ${r.license_version || ''}`.replace('CC CC0', 'CC0').replace('CC PDM', 'Public Domain').trim(),
          lu: r.license_url || '',
          d: '',
          tabs: [...tabs],
        });
        added++;
      }
      if (!data.results?.length || page >= (data.page_count || 0)) break;
      await sleep(delayMs);
    }
    log(`» Openverse "${q.q}": ${added} neue Bilder, gesamt ${images.size}`);
    await sleep(delayMs);
  }
  return images;
}

// ---------- Kompaktes Speicherformat für data/gallery.json ----------

const UPLOAD = 'https://upload.wikimedia.org/wikipedia/commons/';

export function pack(r) {
  const base = { w: r.w, h: r.h, g: r.tabs };
  if (r.a) base.a = r.a;
  if (r.l) base.l = r.l;
  if (r.d) base.d = r.d;
  if (r.src === 'commons' && r.o.startsWith(UPLOAD)) {
    const f = r.o.slice(UPLOAD.length);
    const out = { f, ...base };
    const ts = r.th.split('/').pop();
    if (r.th !== r.o) out.ts = ts;
    const fileName = decodeURIComponent(f.split('/').pop());
    if (r.t !== prettyTitle(fileName)) out.t = r.t;
    return out;
  }
  return { i: r.id, s: r.src, th: r.th, o: r.o, p: r.p, t: r.t, ...base };
}

export function unpack(x) {
  if (x.f) {
    const fileName = decodeURIComponent(x.f.split('/').pop());
    const o = UPLOAD + x.f;
    const th = x.ts ? `${UPLOAD}thumb/${x.f}/${x.ts}` : o;
    const v = viewUrl(th, o, x.w);
    return {
      id: 'c:' + fileName, src: 'commons', t: x.t || prettyTitle(fileName), th, v, o,
      p: 'https://commons.wikimedia.org/wiki/File:' + encodeURIComponent(fileName.replace(/ /g, '_')),
      w: x.w, h: x.h, a: x.a || '', l: x.l || '', d: x.d || '', tabs: x.g || [],
    };
  }
  return { id: x.i, src: x.s, t: x.t, th: x.th, v: x.o, o: x.o, p: x.p, w: x.w, h: x.h, a: x.a || '', l: x.l || '', d: x.d || '', tabs: x.g || [] };
}

// Stabil gemischte Reihenfolge, damit die Galerie abwechslungsreich ist
// (sonst stünden Hunderte Bilder derselben Serie hintereinander).
export function finalize(images) {
  const arr = [...images.values()].filter((r) => r.th && r.w && r.h);
  const hash = (s) => { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return h >>> 0; };
  return arr.sort((a, b) => hash(a.id) - hash(b.id));
}
