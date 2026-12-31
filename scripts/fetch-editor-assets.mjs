// Downloads the editor's effects, transitions, filters, stickers, sounds, text styles, music and templates into
// editor/library-mirror/. Footage is only listed there (324 MB): the app fetches a clip the first time it is wanted.
// Only packs marked CC0 (public domain) in the catalog are taken; anything else stops the script.
// Left out on purpose: the "ganda" sounds and beats (unclear where they come from).
import { mkdirSync, writeFileSync, existsSync, readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
const FROM = 'https://openfilm.dev/library/community/v1', to = 'editor/library-mirror/community/v1';
const WANT = ['effects', 'filters', 'transitions', 'stickers', 'sounds', 'word-art', 'music', 'templates', 'footage'], LATER = ['footage'];
const get = async (u) => { const r = await fetch(u); if (!r.ok) throw new Error(`${r.status} for ${u}`); return Buffer.from(await r.arrayBuffer()); };
const all = JSON.parse(await get(`${FROM}/catalog.json`));
const packs = all.packs.filter((p) => WANT.includes(p.id));
const ids = new Set(packs.flatMap((p) => p.items));
const list = Array.isArray(all.items) ? all.items : Object.values(all.items);
const items = list.filter((i) => ids.has(i.id));
for (const x of [...packs, ...items]) if (x.license !== 'CC0-1.0') throw new Error(`${x.id} is ${x.license}, not CC0`);
mkdirSync(`${to}/blobs`, { recursive: true });
const later = new Set(packs.filter((p) => LATER.includes(p.id)).flatMap((p) => p.items));
const files = items.filter((i) => !later.has(i.id)).flatMap((i) => Object.values(i.files || {}));
let n = 0;
await Promise.all(Array.from({ length: 8 }, async () => {
  for (let f; (f = files[n++]);) {
    const at = `${to}/blobs/${f.sha256}`;
    if (existsSync(at)) continue;
    const b = await get(`${FROM}/blobs/${f.sha256}`);
    if (createHash('sha256').update(b).digest('hex') !== f.sha256) throw new Error('A download did not match its checksum.');
    writeFileSync(at, b);
  }
}));
writeFileSync(`${to}/catalog.json`, JSON.stringify({ ...all, packs, items: Array.isArray(all.items) ? items : Object.fromEntries(items.map((i) => [i.id, i])) }));
console.log(`${items.length} items, ${files.length} files`);
