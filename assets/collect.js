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
    relevanceRx: rx(src.relevance),
    typeCats: (src.types?.fromCategories || []).map((t) => ({ ...t, rx: new RegExp(t.pattern, 'i') })),
    typeRules: (src.types?.rules || []).map((t) => ({ ...t, rx: new RegExp(t.rx, 'i') })),
    typeAliases: src.types?.aliases || {},
  };
}

/**
 * Kommt einer der Orte als ganzes Wort vor? „wien“ trifft „Wien-Hietzing“ und „Wien:“,
 * aber nicht „Wienerstraße“ (Berlin). Mehrwortige Einträge wie „wiener linien“ gehen auch.
 */
export function placeMatcher(list = []) {
  if (!list.length) return () => true;
  const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '[\\s_-]+');
  const rx = new RegExp(`(?<![\\p{L}])(?:${list.map(esc).join('|')})(?![\\p{L}])`, 'iu');
  return (text) => rx.test(text);
}

/** Hat der Text erkennbar mit Verkehrsmitteln zu tun? */
export function isRelevant(text, cfg) {
  return !cfg.relevanceRx?.length || cfg.relevanceRx.some((r) => r.test(text));
}

/** Fahrzeugtypen (mit zugehöriger Rubrik) aus Titel und optional Kategoriename. */
export function detectTypes(text, catName, cfg) {
  const out = new Map();
  const add = (label, tab) => {
    label = (cfg.typeAliases?.[label] || label).trim();
    if (label && !out.has(label)) out.set(label, tab || null);
  };
  for (const t of cfg.typeCats || []) {
    const m = catName && catName.match(t.rx);
    if (m) add(t.label || `${t.prefix || ''}${m[1]}`, t.tab);
  }
  for (const t of cfg.typeRules || []) if (t.rx.test(`${text} ${catName || ''}`)) add(t.label, t.tab);
  return out;
}

export function vehicleTypes(text, catName, cfg) {
  return [...detectTypes(text, catName, cfg).keys()];
}

/** Ist das eine Kategorie für einen bestimmten Fahrzeugtyp? */
const isTypeCategory = (catName, cfg) => (cfg.typeCats || []).some((t) => t.rx.test(catName));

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

// ---------- Aufnahmejahr ----------

const THIS_YEAR = new Date().getFullYear();
const YEAR_RX = /(?<![\d,])(1[89]\d\d|20[0-4]\d)(?![\d,]|\.\d)/g;

/** Erstes plausibles Jahr (1860 … heute) in einem Text. */
export function yearIn(text = '') {
  for (const m of String(text).matchAll(YEAR_RX)) {
    const y = +m[1];
    if (y >= 1860 && y <= THIS_YEAR) return y;
  }
  return null;
}

/** Jahr oder Jahrzehnt aus einem Commons-Kategorienamen, z. B. "2015 in tram transport in Vienna", "… in the 1990s". */
export function yearFromCategory(name = '') {
  let m = name.match(/^(\d{4}) in /) || name.match(/ (\d{4})$/) || name.match(/\((\d{4})\)$/);
  if (m && +m[1] >= 1860 && +m[1] <= THIS_YEAR) return { y: +m[1] };
  m = name.match(/\b(1[89]\d0|20[0-4]0)s\b/);
  if (m) return { dc: +m[1] };
  return null;
}

function mergeYear(rec, info) {
  if (!info) return;
  if (info.y && !rec.y) rec.y = info.y;
  if (info.dc && !rec.y && !rec.dc) rec.dc = info.dc;
}

export const decadeOf = (r) => (r.y ? Math.floor(r.y / 10) * 10 : r.dc || null);

async function getJson(url, { headers = {}, retries = 6 } = {}) {
  for (let attempt = 0; ; attempt++) {
    try {
      const res = await fetch(url, { headers });
      if (res.status === 429 || res.status >= 500) {
        const wait = Number(res.headers?.get?.('retry-after')) || 0;
        throw Object.assign(new Error(`HTTP ${res.status}`), { retry: true, status: res.status, wait });
      }
      if (!res.ok) {
        let detail = '';
        try { detail = (await res.text()).slice(0, 200); } catch { /* egal */ }
        throw Object.assign(new Error(`HTTP ${res.status} ${detail}`.trim()), { status: res.status });
      }
      return await res.json();
    } catch (e) {
      if (attempt >= retries || (e.status && !e.retry)) throw e;
      await sleep(Math.max((e.wait || 0) * 1000, 3000 * 2 ** attempt));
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
    if (opts.pauseMs) await sleep(opts.pauseMs);
  } while (cont);
  for (const f of byId.values()) if (f.info) files.push(f);
  return { files, subcats };
}

// Wikimedia hängt Tracking-Parameter (?utm_source=…) an Bildadressen – für das
// Zusammensetzen der Adressen müssen sie weg.
const stripQuery = (u) => (u ? String(u).replace(/\?[^/]*$/, '') : u);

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
  const url = stripQuery(ii.url);
  const thumburl = stripQuery(ii.thumburl);
  const thumb = thumburl || url;
  const view = viewUrl(thumburl, url, ii.width);
  return {
    id: 'c:' + f.title.replace(/^File:/, ''),
    src: 'commons',
    t: stripHtml(m.ObjectName?.value) || prettyTitle(f.title),
    th: thumb,
    v: view,
    o: url, // Original = beste Auflösung (für Druck & Download)
    w: ii.width,
    h: ii.height,
    p: ii.descriptionurl,
    a: stripHtml(m.Artist?.value).slice(0, 300),
    l: stripHtml(m.LicenseShortName?.value),
    lu: m.LicenseUrl?.value || '',
    y: yearIn(stripHtml(m.DateTimeOriginal?.value)) || yearIn(prettyTitle(f.title)),
    tabs: [],
  };
}

/**
 * Durchsucht alle konfigurierten Commons-Kategorien.
 * onProgress({images, category}) wird nach jeder Kategorie aufgerufen.
 */
export async function crawlCommons(cfg, { maxDepth, maxPerRoot, concurrency = 2, pauseMs = 0, onProgress, userAgent, log = () => {} } = {}) {
  const cache = new Map(); // Kategorie → Promise<{files, subcats}>
  const images = new Map(); // id → record
  const getCat = (t) => {
    if (!cache.has(t)) cache.set(t, fetchCategory(t, { userAgent, pauseMs }).catch((e) => { log(`  ! ${t}: ${e.message}`); return { files: [], subcats: [] }; }));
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
            // Allgemeine Kategorien: nur Bilder, deren Titel ein Verkehrsmittel nennt
            // (oder die in einer Fahrzeugtyp-Kategorie liegen)
            if (root.strict && !isRelevant(prettyTitle(f.title), cfg) && !isTypeCategory(catName, cfg)) continue;
            const id = 'c:' + f.title.replace(/^File:/, '');
            let rec = images.get(id);
            if (!rec) { rec = commonsRecord(f); images.set(id, rec); count++; }
            const tabs = new Set(rec.tabs);
            if (root.tab && !root.strict) tabs.add(root.tab);
            classify(prettyTitle(f.title), cfg).forEach((t) => tabs.add(t));
            if (!root.strict) classify(catName, cfg).forEach((t) => tabs.add(t));
            const types = detectTypes(prettyTitle(f.title), catName, cfg);
            for (const tab of types.values()) if (tab) tabs.add(tab);
            rec.tabs = [...tabs];
            mergeYear(rec, yearFromCategory(catName));
            if (types.size) rec.vt = [...new Set([...(rec.vt || []), ...types.keys()])];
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
  const inPlace = placeMatcher(ov.mustMatch);
  const ovExclude = (ov.exclude || []).map((s) => new RegExp(s, 'iu'));
  let headers = { ...nodeHeaders(userAgent), ...(token ? { Authorization: `Bearer ${token}` } : {}) };
  let pageSize = token ? 50 : 20; // Openverse erlaubt höchstens 20 (ohne) bzw. 50 (mit Zugang) pro Seite

  for (const q of ov.queries) {
    let added = 0;
    for (let page = 1; page <= maxPages; page++) {
      const qs = new URLSearchParams({ q: q.q, page_size: String(pageSize), page: String(page), mature: 'false' });
      if (ov.excludeSources?.length) qs.set('excluded_source', ov.excludeSources.join(','));
      let data;
      try {
        data = await getJson(`${OPENVERSE_API}/images/?${qs}`, { headers });
      } catch (e) {
        if (page === 1 && token && (e.status === 400 || e.status === 401 || e.status === 403)) {
          // Zugang wird nicht akzeptiert → ohne Schlüssel weitermachen
          log(`  ! Openverse mit Zugang abgelehnt (${e.message}) – weiter ohne Schlüssel`);
          token = null;
          headers = nodeHeaders(userAgent);
          pageSize = 20;
          page = 0;
          continue;
        }
        if (page > 1 && (e.status === 400 || e.status === 401)) break; // Seitenlimit erreicht
        log(`  ! Openverse "${q.q}" S.${page}: ${e.message}`);
        break;
      }
      for (const r of data.results || []) {
        const tagText = (r.tags || []).map((t) => t.name).join(' ');
        const title = r.title || '';
        const text = `${title} ${tagText}`;
        const lower = text.toLowerCase();
        if (!inPlace(text)) continue;
        if (ovExclude.some((rx) => rx.test(text))) continue;
        if (cfg.excludeFilesRx.some((rx) => rx.test(text))) continue;
        if (/wikimedia\.org/.test(r.foreign_landing_url || '')) continue;
        if (r.width && r.width < (cfg.minWidth || 0)) continue;
        // Rubrik und Typ zuerst aus dem Titel; Schlagworte („bus u-bahn s-bahn …“) nur als Rückfall,
        // sonst landet ein Straßenbahnfoto gleichzeitig in Autobus, U-Bahn und Umland.
        const tabsOf = (s) => {
          const ty = detectTypes(s, '', cfg);
          return { ty, tabs: new Set([...classify(s, cfg), ...[...ty.values()].filter(Boolean)]) };
        };
        let { ty: types, tabs } = tabsOf(title);
        if (!tabs.size) ({ ty: types, tabs } = tabsOf(text));
        // Nur übernehmen, wenn Titel/Schlagworte erkennbar ein Verkehrsmittel oder die Wiener Linien nennen
        if (!tabs.size && !lower.includes('wiener linien')) continue;
        // Rubrik der Suche nur, wenn das Bild selbst keine eindeutige Rubrik hat
        if (q.tab && !tabs.size) tabs.add(q.tab);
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
          a: (r.creator || '').slice(0, 300),
          l: `CC ${String(r.license || '').toUpperCase()} ${r.license_version || ''}`.replace('CC CC0', 'CC0').replace('CC PDM', 'Public Domain').trim(),
          lu: r.license_url || '',
          y: yearIn(r.title) || yearIn(tagText),
          vt: [...types.keys()],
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

// ---------- Europeana (historische Archivfotos) ----------

export function licenseFromUrl(u = '') {
  const s = String(u).toLowerCase();
  if (s.includes('publicdomain/mark')) return 'Public Domain';
  if (s.includes('publicdomain/zero')) return 'CC0';
  const m = s.match(/licenses\/([a-z-]+)\/(\d\.\d)/);
  if (m) return `CC ${m[1].toUpperCase()} ${m[2]}`;
  if (s.includes('rightsstatements.org/vocab/noc')) return 'Kein Urheberrecht';
  return 'Freie Lizenz';
}

const first = (v) => (Array.isArray(v) ? v[0] : v) || '';

export async function crawlEuropeana(cfg, images, { key = 'api2demo', delayMs = 600, log = () => {}, userAgent } = {}) {
  const eu = cfg.europeana;
  if (!eu?.enabled) return images;
  const inPlace = placeMatcher(eu.mustMatchPlace);
  const euExclude = (eu.exclude || []).map((s) => new RegExp(s, 'iu'));
  for (const q of eu.queries) {
    let cursor = '*';
    let added = 0;
    for (let page = 0; page < (eu.maxPagesPerQuery || 10) && cursor; page++) {
      const qs = new URLSearchParams({
        wskey: key, query: q.q, reusability: 'open', media: 'true', thumbnail: 'true',
        qf: 'TYPE:IMAGE', rows: '100', profile: 'standard', cursor,
      });
      let data;
      try {
        data = await getJson(`https://api.europeana.eu/record/v2/search.json?${qs}`, { headers: nodeHeaders(userAgent) });
      } catch (e) {
        log(`  ! Europeana "${q.q}": ${e.message}`);
        break;
      }
      for (const it of data.items || []) {
        const title = first(it.title) || first(it.dcTitleLangAware && Object.values(it.dcTitleLangAware)[0]);
        const desc = [].concat(it.dcDescription || []).join(' ');
        const text = `${title} ${desc}`;
        // Ort und Verkehrsbezug müssen im TITEL stehen: Beschreibungen nennen oft nur das
        // Museum („Natural History Museum, Vienna“) oder zählen viele Städte auf.
        if (!inPlace(title)) continue;
        if (!isRelevant(title, cfg)) continue;
        if (euExclude.some((rx) => rx.test(text))) continue;
        if (cfg.excludeFilesRx.some((rx) => rx.test(text))) continue;
        const thumb = first(it.edmPreview);
        const full = first(it.edmIsShownBy) || thumb;
        if (!thumb) continue;
        const id = 'e:' + it.id;
        const types = detectTypes(title, '', cfg);
        const tabs = new Set([...classify(title, cfg), ...[...types.values()].filter(Boolean)]);
        if (q.tab && !tabs.size) tabs.add(q.tab);
        const existing = images.get(id);
        if (existing) { existing.tabs = [...new Set([...existing.tabs, ...tabs])]; continue; }
        images.set(id, {
          id, src: 'europeana',
          t: String(title || 'Ohne Titel').replace(/\s+/g, ' ').trim().slice(0, 160),
          th: thumb, v: full, o: full,
          p: it.guid || `https://www.europeana.eu/item${it.id}`,
          w: 1200, h: 900, nd: true,
          a: String(first(it.dcCreator) || first(it.dataProvider) || '').slice(0, 300),
          l: licenseFromUrl(first(it.rights)),
          y: yearIn(first(it.year)) || yearIn(title) || yearIn(desc),
          vt: [...types.keys()],
          tabs: [...tabs],
        });
        added++;
      }
      cursor = data.nextCursor;
      await sleep(delayMs);
    }
    log(`» Europeana "${q.q}": ${added} neue Bilder, gesamt ${images.size}`);
  }
  return images;
}

// ---------- Kulturpool (u. a. Wien Museum, CC0) ----------
// Öffentliche Such-API des österreichischen Kulturpools (https://api.kulturpool.at/reference/),
// ohne Schlüssel. Die Wien-Museum-Bilder kommen so über den offiziellen Weg (Kulturpool liefert
// auch an Europeana); die interne API der Online Sammlung darf laut Wien Museum nicht genutzt werden.

const KULTURPOOL_API = 'https://api.kulturpool.at/v2/search';

/** „"WIEN II., …" (Originaltitel) 2., Vorgartenstraße …“ → beschreibender Teil ohne Zusätze. */
export function kulturpoolTitle(t = '') {
  let s = String(t);
  const i = s.indexOf('(Originaltitel)');
  if (i >= 0 && s.slice(i + 15).trim().length > 5) s = s.slice(i + 15);
  return s.replace(/\((Originaltitel|Beschreibender Titel|Titel|Reproduktion)\)/g, '')
    .replace(/\s+/g, ' ').replace(/^[\s,;–-]+|[\s,;–-]+$/g, '').slice(0, 160);
}

export async function crawlKulturpool(cfg, images, { delayMs = 400, log = () => {}, userAgent } = {}) {
  const kp = cfg.kulturpool;
  if (!kp?.enabled) return images;
  const titleRx = (kp.titleMustMatch || []).map((s) => new RegExp(s, 'iu'));
  const exclRx = (kp.exclude || []).map((s) => new RegExp(s, 'iu'));
  const badTypes = new Set(kp.excludeTypes || []);
  const allowedTabs = new Set(kp.tabs || cfg.tabs?.map((t) => t.id) || []);
  const providers = (kp.dataProviders || []).map((p) => `"${p}"`).join(',');
  const filter = [`edmType:=IMAGE`, `edmRightsReusePolicy:=OPEN`, providers && `dataProvider:=[${providers}]`].filter(Boolean).join(' && ');
  const perPage = Math.min(kp.perPage || 250, 250);
  // Das Museum besitzt viele Ansichtskarten mehrfach: gleicher Titel + gleiches Jahr → nur das größte Bild behalten
  const byTitle = new Map();
  for (const q of kp.queries || []) {
    let added = 0;
    for (let page = 1; page <= (kp.maxPagesPerQuery || 20); page++) {
      const qs = new URLSearchParams({ q: q.q, filter_by: filter, per_page: String(perPage), page: String(page), facet_by: '' });
      let data;
      try {
        data = await getJson(`${KULTURPOOL_API}?${qs}`, { headers: nodeHeaders(userAgent) });
      } catch (e) {
        log(`  ! Kulturpool "${q.q}" S.${page}: ${e.message}`);
        break;
      }
      for (const { document: d } of data.hits || []) {
        if (!d?.uuid || !d.previewImage || !d.isShownBy) continue;
        const rights = [].concat(d.edmRightsName || []);
        if (![].concat(d.edmRightsReusePolicy || []).includes('OPEN')) continue;
        const title = kulturpoolTitle(d.title);
        const full = String(d.title || '');
        if (titleRx.length && !titleRx.some((r) => r.test(full))) continue;
        if (exclRx.some((r) => r.test(full)) || cfg.excludeFilesRx.some((r) => r.test(full))) continue;
        if ([].concat(d.dcType || []).some((t) => badTypes.has(t))) continue;
        // Hausnummern („Vorgartenstraße 152a“) sähen sonst wie Buslinien („13A“) aus
        const forClass = full.replace(/((?:stra(?:ß|ss)e|gasse|platz|weg|ring|kai|zeile|allee|markt|lände|gürtel|steig|hof)\.?)\s+\d+[a-z]?(?:\s*[-–]\s*\d+[a-z]?)?\b/giu, '$1');
        const types = detectTypes(forClass, '', cfg);
        const tabs = new Set([...classify(forClass, cfg), ...[...types.values()].filter(Boolean)].filter((t) => allowedTabs.has(t)));
        if (!tabs.size) tabs.add(q.tab || 'strassenbahn');
        const id = 'k:' + d.uuid;
        const existing = images.get(id);
        if (existing) { existing.tabs = [...new Set([...existing.tabs, ...tabs])]; continue; }
        // Größe aus Megapixel und Seitenverhältnis; fehlt sie, übernimmt die Kachel das Verhältnis nach dem Laden
        const mp = +d.imageMegapixel, ar = +d.imageAspectRatio;
        const known = mp > 0 && ar > 0;
        const w = known ? Math.round(Math.sqrt(mp * 1e6 * ar)) : 1200;
        const h = known ? Math.round(w / ar) : 900;
        const fromDate = Number.isFinite(d.dateMin) ? new Date(d.dateMin * 1000).getUTCFullYear() : null;
        const y = yearIn([].concat(d.date || []).join(' ')) || (fromDate >= 1860 && fromDate <= THIS_YEAR ? fromDate : null);
        let who = first(d.creator) || String(first(d.dcRights)).replace(/^Foto:\s*/i, '').replace(/,?\s*Wien Museum$/i, '');
        if (/^(unbekannt|unknown|anonym|n\.\s*n\.?)$/i.test(who.trim())) who = '';
        const provider = d.dataProvider || 'Kulturpool';
        const dupKey = `${title.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()}|${y || ''}`;
        const twin = images.get(byTitle.get(dupKey));
        if (twin) {
          twin.tabs = [...new Set([...twin.tabs, ...tabs])];
          if (w * h <= twin.w * twin.h) continue;
          images.delete(twin.id);
          twin.tabs.forEach((t) => tabs.add(t)); // Rubriken des Zwillings übernehmen
          added--;
        }
        byTitle.set(dupKey, id);
        images.set(id, {
          id, src: 'kulturpool',
          t: title || 'Ohne Titel',
          th: d.previewImage, v: d.isShownBy, o: d.isShownBy,
          p: d.isShownAt || d.url,
          w, h, ...(known ? {} : { nd: true }),
          a: [who, provider].filter(Boolean).join(' / ').slice(0, 300),
          l: rights.includes('CC0') ? 'CC0' : rights.includes('Public Domain') ? 'Public Domain' : licenseFromUrl(first(d.edmRights)),
          y,
          vt: [...types.keys()],
          tabs: [...tabs],
        });
        added++;
      }
      if (!data.hits?.length || page * perPage >= (data.found || 0)) break;
      await sleep(delayMs);
    }
    log(`» Kulturpool "${q.q}": ${added} neue Bilder, gesamt ${images.size}`);
    await sleep(delayMs);
  }
  return images;
}

// ---------- Lizenz-Links ----------

/** Link zum Lizenztext; aus dem Lizenznamen abgeleitet, wenn die Quelle keinen liefert. */
export function licenseUrl(l = '', lu = '') {
  if (/^https?:\/\//i.test(lu)) return lu.replace(/^http:/i, 'https:');
  const s = String(l).trim();
  let m = s.match(/^CC BY((?:-(?:NC|ND|SA))*) (\d\.\d)(?: ([a-z]{2}))?$/i);
  if (m) return `https://creativecommons.org/licenses/by${m[1].toLowerCase()}/${m[2]}/${m[3] ? m[3].toLowerCase() + '/' : ''}`;
  if (/^CC0/i.test(s)) return 'https://creativecommons.org/publicdomain/zero/1.0/';
  if (/^GFDL/i.test(s)) return 'https://www.gnu.org/licenses/old-licenses/fdl-1.2.html';
  if (/^FAL$/i.test(s)) return 'https://artlibre.org/licence/lal/de1-3/';
  return '';
}

/** Nur http(s)-Adressen zulassen (Schutz vor javascript:- und data:-Links aus fremden Daten). */
export const safeUrl = (u) => (/^https?:\/\//i.test(String(u || '')) ? String(u) : '');

// ---------- Kompaktes Speicherformat für data/gallery.json ----------

const UPLOAD = 'https://upload.wikimedia.org/wikipedia/commons/';

export function pack(r) {
  const base = { w: r.w, h: r.h, g: r.tabs };
  if (r.a) base.a = r.a;
  if (r.l) base.l = r.l;
  // Lizenz-Link nur speichern, wenn er sich nicht aus dem Namen ergibt
  const lu = licenseUrl('', r.lu);
  if (lu && lu !== licenseUrl(r.l)) base.lu = lu;
  if (r.vt?.length) base.vt = r.vt;
  if (r.nd) base.nd = 1;
  if (r.y) base.y = r.y;
  else if (r.dc) base.dc = r.dc;
  if (r.src === 'commons' && r.o.startsWith(UPLOAD)) {
    const o = stripQuery(r.o);
    const th = stripQuery(r.th);
    const f = o.slice(UPLOAD.length);
    const out = { f, ...base };
    const ts = th.split('/').pop();
    if (th !== o) out.ts = ts;
    const fileName = decodeURIComponent(f.split('/').pop());
    if (r.t !== prettyTitle(fileName)) out.t = r.t;
    return out;
  }
  return { i: r.id, s: r.src, th: r.th, o: r.o, p: r.p, t: r.t, ...base };
}

export function unpack(x) {
  if (x.f) {
    // ältere Verzeichnisse enthalten noch die Tracking-Parameter
    x = { ...x, f: stripQuery(x.f), ts: stripQuery(x.ts) };
    const fileName = decodeURIComponent(x.f.split('/').pop());
    const o = UPLOAD + x.f;
    const th = x.ts ? `${UPLOAD}thumb/${x.f}/${x.ts}` : o;
    const v = viewUrl(th, o, x.w);
    return {
      id: 'c:' + fileName, src: 'commons', t: x.t || prettyTitle(fileName), th, v, o,
      p: 'https://commons.wikimedia.org/wiki/File:' + encodeURIComponent(fileName.replace(/ /g, '_')),
      w: x.w, h: x.h, a: x.a || '', l: x.l || '', lu: licenseUrl(x.l, x.lu), y: x.y || null, dc: x.dc || null, vt: x.vt || [], tabs: x.g || [],
    };
  }
  const o = safeUrl(x.o);
  return { id: x.i, src: x.s, t: x.t, th: safeUrl(x.th), v: o, o, p: safeUrl(x.p), w: x.w, h: x.h, a: x.a || '', l: x.l || '', lu: licenseUrl(x.l, x.lu), y: x.y || null, dc: x.dc || null, vt: x.vt || [], nd: !!x.nd, tabs: x.g || [] };
}

// Stabil gemischte Reihenfolge, damit die Galerie abwechslungsreich ist
// (sonst stünden Hunderte Bilder derselben Serie hintereinander).
export function finalize(images, cfg) {
  const arr = [...images.values()].filter((r) => r.th && r.w && r.h);
  for (const t of cfg?.tabs || []) {
    if (!t.maxYear) continue;
    for (const r of arr) {
      const d = decadeOf(r);
      const old = r.y ? r.y <= t.maxYear : d != null && d + 9 <= t.maxYear;
      if (old && !r.tabs.includes(t.id)) r.tabs = [...r.tabs, t.id];
    }
  }
  const hash = (s) => { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return h >>> 0; };
  return arr.sort((a, b) => hash(a.id) - hash(b.id));
}
