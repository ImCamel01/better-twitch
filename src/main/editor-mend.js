// Keeps a timeline readable. A movement's @keyframes are named after the id of their clip, and CSS has no name that begins with
// a number: a clip called "1v1-chess" could not be zoomed without leaving a film.html the editor refuses. Ids from before are
// put right here, in everything that names them, which also brings back a timeline that was left that way.
const fs = require('fs');
const fsp = fs.promises;
const path = require('path');

const FINE = /^-?[A-Za-z_][\w-]*$/;
const idFor = (name) => { const s = String(name).replace(/[^\w-]+/g, '-').replace(/^-+|-+$/g, '') || 'clip'; return FINE.test(s) ? s : `c-${s}`; };

function mend(text) {
  const had = new Set([...text.matchAll(/<(?:video|audio|img|iframe)\b[^>]*?\sid="([^"]+)"/g)].map((m) => m[1]));
  let out = text;
  for (const id of had) {
    if (FINE.test(id)) continue;
    const base = idFor(id); let next = base;
    for (let n = 2; had.has(next); n++) next = `${base}-${n}`;
    had.add(next);
    const old = id.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    out = out.replace(new RegExp(`(\\s(?!title=|alt=|aria-label=)[\\w-]+=")${old}"`, 'g'), (_, a) => `${a}${next}"`).replace(new RegExp(`(?<![\\p{L}\\p{N}_-])${old}--(?=[a-z])`, 'gu'), () => `${next}--`);
  }
  return out;
}

const write = async (file, text) => { await fsp.writeFile(`${file}.part`, text); await fsp.rename(`${file}.part`, file); };

// Before a project is shown. Mended where it can be; else the last one that could be read is put back, and the other is kept
// beside it. Returns 'mended', 'back' or null.
async function ready(dir, readFilmFile) {
  const file = path.join(dir, 'film.html'), good = path.join(dir, '.openfilm', 'film-good.html'), text = await fsp.readFile(file, 'utf8'), now = mend(text);
  if (readFilmFile(now).value) { if (now !== text) await write(file, now); await keep(dir, now); return now === text ? null : 'mended'; }
  const last = await fsp.readFile(good, 'utf8').catch(() => null);
  if (!last || !readFilmFile(last).value) return null;
  await fsp.writeFile(path.join(dir, '.openfilm', 'film-broken.html'), text); await write(file, last);
  return 'back';
}

// The last timeline that could be read.
async function keep(dir, text) {
  const good = path.join(dir, '.openfilm', 'film-good.html');
  if (await fsp.readFile(good, 'utf8').catch(() => null) === text) return;
  await fsp.mkdir(path.dirname(good), { recursive: true }); await write(good, text);
}

module.exports = { mend, idFor, ready, keep };
