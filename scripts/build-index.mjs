#!/usr/bin/env node
// Sammelt alle Bilder aus den in sources.json konfigurierten Quellen
// und schreibt sie nach data/gallery.json.
//
//   node scripts/build-index.mjs                 # alles
//   node scripts/build-index.mjs --quick         # schneller Testlauf (Tiefe 1, max. 200 je Kategorie)
//   node scripts/build-index.mjs --no-openverse  # ohne Openverse
//   node scripts/build-index.mjs --no-europeana  # ohne Europeana
//   node scripts/build-index.mjs --no-kulturpool # ohne Kulturpool (Wien Museum)
//
// Optional: OPENVERSE_CLIENT_ID / OPENVERSE_CLIENT_SECRET (mehr Openverse-Treffer),
//           EUROPEANA_KEY (eigener Europeana-Schlüssel statt des Demo-Schlüssels)

import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { compileSources, crawlCommons, crawlOpenverse, crawlEuropeana, crawlKulturpool, openverseToken, finalize, pack } from '../assets/collect.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const args = new Set(process.argv.slice(2));
const quick = args.has('--quick');
const log = (m) => console.log(m);

const cfg = compileSources(JSON.parse(await readFile(join(root, 'sources.json'), 'utf8')));
const t0 = Date.now();

const images = await crawlCommons(cfg, {
  maxDepth: quick ? 1 : undefined,
  maxPerRoot: quick ? 200 : undefined,
  concurrency: 2,
  pauseMs: 250,
  log,
});

if (!args.has('--no-openverse')) {
  let token;
  const { OPENVERSE_CLIENT_ID: id, OPENVERSE_CLIENT_SECRET: secret } = process.env;
  if (id && secret) {
    try { token = await openverseToken(id, secret); log('Openverse: mit Zugangsschlüssel'); }
    catch (e) { log(`Openverse-Token fehlgeschlagen (${e.message}), weiter ohne.`); }
  }
  await crawlOpenverse(cfg, images, { token, maxPages: quick ? 1 : 50, log });
}

if (!args.has('--no-europeana')) {
  await crawlEuropeana(cfg, images, { key: process.env.EUROPEANA_KEY || 'api2demo', log });
}

if (!args.has('--no-kulturpool')) {
  await crawlKulturpool(cfg, images, { log });
}

const list = finalize(images, cfg);
const counts = Object.fromEntries(cfg.tabs.map((t) => [t.id, list.filter((r) => r.tabs.includes(t.id)).length]));
const decades = {};
for (const r of list) { const d = r.y ? Math.floor(r.y / 10) * 10 : r.dc; if (d) decades[d] = (decades[d] || 0) + 1; }
const out = {
  generated: new Date().toISOString(),
  total: list.length,
  counts,
  tabs: cfg.tabs.map(({ id, label }) => ({ id, label })),
  images: list.map(pack),
};

await mkdir(join(root, 'data'), { recursive: true });
await writeFile(join(root, 'data', 'gallery.json'), JSON.stringify(out));
log(`\nFertig: ${list.length} Bilder in ${Math.round((Date.now() - t0) / 1000)} s → data/gallery.json`);
const types = {};
for (const r of list) for (const t of r.vt || []) types[t] = (types[t] || 0) + 1;
log(`  Fahrzeugtypen: ${Object.entries(types).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${v}`).join(', ')}`);
log(`  mit Jahresangabe: ${Object.values(decades).reduce((a, b) => a + b, 0)}`);
log(Object.entries(decades).map(([k, v]) => `  ${k}er: ${v}`).join('\n'));
log(Object.entries(counts).map(([k, v]) => `  ${k}: ${v}`).join('\n'));
