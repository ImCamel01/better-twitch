// 0.16 moved the Editor's projects from the app's own data folder to "Projects" in the main folder, where people can see them,
// and gave the older edits from the database a folder there too. Everything is backed up to backup-before-0.16.0, copied beside
// its new place, compared with the original, and only then given its name. The originals stay where they were.
// Safe to stop and run again: what is done is written down one by one, and a half made copy is made again.
const fs = require('fs');
const fsp = fs.promises;
const path = require('path');
const crypto = require('crypto');
const { release } = require('./saves');
const { read, write } = require('./projects');

const CACHE = /(^|[\\/])\.openfilm[\\/]cache([\\/]|$)/; // made again by the editor when needed
const readJson = (file) => { try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return null; } };
const save = (file, text) => { fs.writeFileSync(`${file}.part`, text); fs.renameSync(`${file}.part`, file); };

// Every file below a folder, except the cache.
function files(dir, at = '') {
  return fs.readdirSync(path.join(dir, at), { withFileTypes: true }).flatMap((d) => {
    const rel = path.join(at, d.name);
    return CACHE.test(rel) ? [] : d.isDirectory() ? files(dir, rel) : [rel];
  });
}
async function alike(a, b) {
  const [x, y] = await Promise.all([fsp.open(a), fsp.open(b)]);
  try {
    if ((await x.stat()).size !== (await y.stat()).size) return false;
    const p = Buffer.alloc(1 << 20), q = Buffer.alloc(1 << 20);
    for (let at = 0; ; ) {
      const [m, n] = await Promise.all([x.read(p, 0, p.length, at), y.read(q, 0, q.length, at)]);
      if (m.bytesRead !== n.bytesRead || !p.subarray(0, m.bytesRead).equals(q.subarray(0, n.bytesRead))) return false;
      if (!m.bytesRead) return true;
      at += m.bytesRead;
    }
  } finally { await x.close(); await y.close(); }
}
// A video takes no second space where the drive can share it. Nothing ever writes in one, so sharing is safe.
async function copy(from, to) {
  await fsp.mkdir(path.dirname(to), { recursive: true });
  const at = await fsp.lstat(from);
  if (at.isSymbolicLink()) return fsp.symlink(await fsp.readlink(from), to);
  if (/\.(mp4|mov|mkv|webm)$/i.test(from)) {
    try { await fsp.copyFile(from, to, fs.constants.COPYFILE_FICLONE_FORCE); return fsp.utimes(to, at.atime, at.mtime); } catch { await fsp.rm(to, { force: true }); }
    try { return await fsp.link(from, to); } catch {}
  }
  await fsp.copyFile(from, to); await fsp.utimes(to, at.atime, at.mtime);
}
async function copyAll(from, to, list) {
  for (const f of list) {
    const a = path.join(from, f), b = path.join(to, f);
    await copy(a, b);
    if (!(await fsp.lstat(a)).isSymbolicLink() && !(await alike(a, b))) throw new Error(`The copy of ${f} came out different.`);
  }
}

// What still has to move. Read before anything else, so the projects not moved yet are listed from where they are.
function left(projects, db) {
  const data = path.dirname(projects.old), note = path.join(data, 'backup-before-0.16.0', 'done.json'), done = { projects: {}, edits: {}, ...readJson(note) };
  if (!projects.core.settings.clipsDir) return { data, note, done, folders: [], rows: [] };
  let folders = [], rows = [];
  try { folders = fs.readdirSync(projects.old).filter((n) => !n.startsWith('.') && !done.projects[n] && read(path.join(projects.old, n))); } catch {}
  if (db.prepare("SELECT 1 FROM sqlite_master WHERE name = 'edits'").get()) rows = db.prepare('SELECT * FROM edits').all().filter((r) => !done.edits[r.id]);
  // One whose making was cut short, never shown to anyone, stays behind.
  folders = folders.filter((n) => { const m = read(path.join(projects.old, n)); return !m.hidden || m.auto; });
  projects.waiting = new Set(folders);
  return { data, note, done, folders, rows };
}

async function move(projects, db, todo = left(projects, db)) {
  const { data, note, done, folders, rows } = todo, backup = path.dirname(note), failed = [];
  if (!folders.length && !rows.length) return { ...done, failed };
  fs.mkdirSync(backup, { recursive: true });
  if (!fs.existsSync(path.join(backup, 'library.db'))) {
    const part = path.join(backup, 'library.db.part');
    fs.rmSync(part, { force: true });
    db.exec(`VACUUM INTO '${part.replaceAll("'", "''")}'`);
    fs.renameSync(part, path.join(backup, 'library.db'));
  }
  if (fs.existsSync(path.join(data, 'settings.json')) && !fs.existsSync(path.join(backup, 'settings.json'))) fs.copyFileSync(path.join(data, 'settings.json'), path.join(backup, 'settings.json'));
  const there = projects.scan(), isNew = (id) => there.has(id) && path.dirname(there.get(id).dir) !== projects.old;
  // fill puts the content in a folder nobody sees yet; the notes are written last, then it gets its name.
  const put = async (id, meta, fill) => {
    const to = await projects.folder(meta.name || 'Untitled'), part = path.join(path.dirname(to), `.moving-${id}`);
    try {
      await fsp.rm(part, { recursive: true, force: true });
      await fsp.mkdir(part, { recursive: true });
      await fill(part);
      write(part, { ...meta, id, folder: path.basename(to) });
      await fsp.rename(part, to);
      projects.index.set(id, to);
    } finally { release(to); }
  };
  for (const name of folders) {
    const from = path.join(projects.old, name);
    try {
      const meta = read(from), id = meta.id || (/^[A-Za-z0-9-]{1,80}$/.test(name) ? name : `project-${crypto.createHash('sha1').update(name).digest('hex').slice(0, 12)}`);
      if (!isNew(id)) {
        const list = files(from), kept = path.join(backup, 'editor-projects', name);
        // The videos are left out: they are copies of clips, and the originals here stay as well.
        if (!fs.existsSync(path.join(kept, 'project.json'))) await copyAll(from, kept, list.filter((f) => !/^assets[\\/].*\.(mp4|mov|mkv|webm)$/i.test(f) && f !== 'project.json').concat('project.json'));
        await put(id, meta, (part) => copyAll(from, part, list.filter((f) => f !== 'project.json')));
      }
      done.projects[name] = id; save(note, JSON.stringify(done, null, 2));
      projects.waiting.delete(name);
    } catch (e) { console.error('moving project', name, e.message); failed.push(name); }
  }
  for (const r of rows) {
    try {
      if (!isNew(r.id)) {
        const clips = [...new Set(JSON.parse(r.doc).pieces.map((p) => p.clip))].map((id) => ({ id, title: db.prepare('SELECT title FROM clips WHERE id = ?').get(id)?.title || 'A clip' }));
        await put(r.id, { older: true, name: r.name, updated: r.updated, clips }, async (part) => {
          const file = path.join(part, 'edit.json');
          await fsp.writeFile(file, r.doc);
          if (await fsp.readFile(file, 'utf8') !== r.doc) throw new Error('The copy came out different.');
        });
      }
      done.edits[r.id] = true; save(note, JSON.stringify(done, null, 2));
    } catch (e) { console.error('moving older edit', r.id, e.message); failed.push(r.id); }
  }
  return { ...done, failed };
}

module.exports = { left, move };
