// What the Editor's own first page needs beyond the list of projects: a small drawing of each timeline, what was exported
// from it, folders to keep projects in, and new projects in a chosen shape. Folders are only names: no file is moved.
const fs = require('fs');
const fsp = fs.promises;
const path = require('path');
const crypto = require('crypto');
const A = require('./editor-actions');

const SIZES = { vertical: [1080, 1920], wide: [1920, 1080], square: [1080, 1080] };
const kind = (c) => (/\.(mp3|m4a|wav|ogg|aac|flac)$/i.test(c.src) ? 'sound' : /\.html$/i.test(c.src) ? 'text' : /\.(png|jpe?g|gif|webp|svg)$/i.test(c.src) ? 'picture' : 'video');
const ORDER = ['text', 'picture', 'video', 'sound'];

// The timeline as a few rows of [from, to] in parts of its length, at most one row of each kind.
function strip(doc, length) {
  const rows = new Map(), put = (k, a, b) => { if (!rows.has(k)) rows.set(k, []); rows.get(k).push([a, b]); };
  for (const t of doc?.tracks || []) {
    if (t.captions) continue;
    for (const c of t.clips || []) { const s = A.span(c, length); put(kind(c), s.at, s.end); }
  }
  const end = Math.max(0, ...[...rows.values()].flat().map(([, b]) => b));
  if (!(end > 0)) return [];
  const part = (x) => Number((Math.min(end, x) / end).toFixed(4));
  return ORDER.filter((k) => rows.has(k)).map((k) => ({ kind: k, parts: rows.get(k).sort((a, b) => a[0] - b[0]).slice(0, 80).map(([a, b]) => [part(a), part(b)]) }));
}

function editorHomeApi(editor) {
  const { core } = editor, seen = new Map();
  const keep = (patch) => { Object.assign(core.settings, patch); core.save?.(); };
  const folders = () => core.settings.projectFolders || [], inside = () => core.settings.projectIn || {};
  const words = (s) => String(s || '').replace(/\s+/g, ' ').trim().slice(0, 60);

  async function drawing(id) {
    const file = path.join(editor.dir(id), 'film.html'), at = (await fsp.stat(file)).mtimeMs, had = seen.get(id);
    if (had?.at === at) return had.rows;
    const { readFilmFile } = await editor.lib('film-doc'), long = Object.fromEntries((editor.meta(id).clips || []).map((c) => [`assets/${c.name}.mp4`, c.duration])), doc = readFilmFile(await fsp.readFile(file, 'utf8')).value;
    const rows = strip(doc, (src) => long[src]);
    seen.set(id, { at, rows });
    return rows;
  }

  return {
    editorHome: async () => {
      const strips = {}, exports = core.library.db.prepare("SELECT id, title, file, duration, width, height, created_at at, source_ref project FROM clips WHERE source = 'edit' ORDER BY created_at DESC").all().map(({ file, ...c }) => ({ ...c, gone: !fs.existsSync(file) }));
      for (const m of editor.store.all()) if (!m.hidden && !m.older) strips[m.id] = await drawing(m.id).catch(() => []);
      return { strips, exports, folders: folders(), inside: inside() };
    },
    // A new empty project, in the shape asked for.
    editorStart: async (shape) => {
      const id = await editor.blankProject(), size = SIZES[shape];
      if (size) { const file = path.join(editor.dir(id), 'film.html'), html = await fsp.readFile(file, 'utf8'); await fsp.writeFile(file, html.replace(/(viewport" content=")width=\d+, height=\d+/, `$1width=${size[0]}, height=${size[1]}`)); }
      return id;
    },
    projectFolder: (id, name) => {
      const called = words(name);
      if (id) keep({ projectFolders: folders().map((f) => (f.id === id && called ? { ...f, name: called } : f)) });
      else if (called) { if (folders().length >= 200) throw new Error('That is 200 folders. Delete one first.'); id = crypto.randomUUID(); keep({ projectFolders: [...folders(), { id, name: called }] }); }
      return id;
    },
    // The projects in it stay.
    projectFolderDelete: (id) => keep({ projectFolders: folders().filter((f) => f.id !== id), projectIn: Object.fromEntries(Object.entries(inside()).filter(([, f]) => f !== id)) }),
    projectPut: (project, folder) => { const { [project]: was, ...rest } = inside(); keep({ projectIn: folder && folders().some((f) => f.id === folder) ? { ...rest, [project]: folder } : rest }); },
  };
}

module.exports = { editorHomeApi, strip };
