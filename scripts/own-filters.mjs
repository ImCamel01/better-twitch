// Puts Harvest's own filters (own-filters.json) into the editor's library, first in the pack of filters. Run after
// fetch-editor-assets.mjs; running it again changes nothing. They are shown on the same sample photo as the others.
import { readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
const at = 'editor/library-mirror/community/v1/catalog.json', catalog = JSON.parse(readFileSync(at)), { pack, items } = JSON.parse(readFileSync('scripts/own-filters.json'));
const by = 'Harvest', version = 1, license = 'CC0-1.0', hash = (x) => createHash('sha256').update(JSON.stringify(x)).digest('hex');
const sample = catalog.items.find((i) => i.id === 'filter/clean-bright').files['sample.jpg'];
const own = items.map((i) => ({ ...i, by, version, license, revision: hash(i), durationMs: 0, files: { 'sample.jpg': sample } })), ids = own.map((i) => i.id);
catalog.items = [...own, ...catalog.items.filter((i) => i.by !== by)];
catalog.packs = catalog.packs.filter((p) => p.by !== by).map((p) => (p.id === pack ? { ...p, items: [...ids, ...p.items.filter((i) => !ids.includes(i))] } : p));
writeFileSync(at, JSON.stringify(catalog));
