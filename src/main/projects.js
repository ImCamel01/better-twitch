// Where the Editor's projects are: one folder each, named like the project, in "Projects" in the app's main folder.
//   Harvest/Projects/Heist night best bits/project.json, film.html, assets/ ...
// A project is known by the id inside its project.json, never by its folder's name, so renaming the folder in the app, Finder
// or Explorer breaks nothing. `folder` in project.json is the name the app last saw: another one means the person renamed it.
// Projects made in an earlier place (another main folder, another "Projects" folder) are still found there.
const fs = require('fs');
const fsp = fs.promises;
const path = require('path');
const crypto = require('crypto');
const { fileFor, folderFor, freeIn, release } = require('./saves');
const { fileName } = require('./naming');

const ID = /^[A-Za-z0-9-]{1,80}$/;
const slug = (s) => String(s || '').normalize('NFKD').replace(/[^A-Za-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'clip';
const same = (a, b) => a.normalize('NFC') === b.normalize('NFC');
const read = (dir) => { try { const m = JSON.parse(fs.readFileSync(path.join(dir, 'project.json'), 'utf8')); return m && typeof m === 'object' ? m : null; } catch { return null; } };
// Never half a file, whatever happens meanwhile.
function write(dir, meta) { const at = path.join(dir, 'project.json'); fs.writeFileSync(`${at}.part`, JSON.stringify(meta)); fs.renameSync(`${at}.part`, at); }
const gone = () => new Error('That project is not here anymore.');

class Projects {
  constructor(core, data = core.dataDir) {
    this.core = core; this.index = new Map(); this.ready = Promise.resolve();
    this.old = path.join(data, 'editor-projects'); // where they were before 0.16
    this.waiting = new Set(); // the ones still there, see projects-move.js
  }

  root() { return this.core.settings.clipsDir ? folderFor(this.core, 'project') : this.old; }
  places() { return [...new Set([this.root(), ...(this.core.settings.projectPlaces || [])])]; }
  // Remembers the place, so projects stay found when another one is picked.
  remember(root) {
    const s = this.core.settings;
    if (!s.clipsDir || s.projectPlaces?.includes(root)) return;
    s.projectPlaces = [...(s.projectPlaces || []), root]; this.core.save?.();
  }
  // A known place on a drive that isn't connected. Going on would make second projects beside the ones on it.
  check() {
    const root = this.root();
    if (this.core.settings.projectPlaces?.includes(root) && !fs.existsSync(root) && !fs.existsSync(path.dirname(root))) throw new Error(`Your Projects folder can't be reached. Connect its drive and try again: ${root}`);
  }

  // Every project there is, by id. Folders renamed or copied by hand are put in order on the way.
  scan() {
    const found = new Map();
    for (const place of this.places()) {
      let names = [];
      try { names = fs.readdirSync(place, { withFileTypes: true }).filter((d) => d.isDirectory() && !d.name.startsWith('.')).map((d) => d.name); } catch {}
      const here = names.map((name) => ({ name, dir: path.join(place, name), meta: read(path.join(place, name)) })).filter((x) => x.meta), mine = new Set();
      // Of two with one id, the one with the name the app gave it is the project; then the oldest.
      const born = (x) => { try { return fs.statSync(x.dir).birthtimeMs; } catch { return 0; } }, own = (x) => (x.meta.folder && same(x.meta.folder, x.name) ? 0 : 1);
      here.sort((a, b) => own(a) - own(b) || born(a) - born(b));
      for (const x of here) {
        const m = x.meta; let changed = false;
        if (!m.id) { m.id = ID.test(x.name) && !found.has(x.name) ? x.name : this.newId(x.name); changed = true; }
        else if (mine.has(m.id)) { x.meta = this.unlinked(m, this.newId(x.name)); x.meta.name = x.name; x.meta.folder = x.name; write(x.dir, x.meta); }
        else if (found.has(m.id)) continue; // the same project in an earlier place
        if (!x.meta.folder) { x.meta.folder = x.name; changed = true; } else if (!same(x.meta.folder, x.name)) { x.meta.name = x.name; x.meta.folder = x.name; delete x.meta.refolder; changed = true; }
        if (changed) try { write(x.dir, x.meta); } catch {}
        mine.add(x.meta.id); found.set(x.meta.id, { dir: x.dir, meta: x.meta });
      }
    }
    for (const name of this.waiting) { const dir = path.join(this.old, name), meta = read(dir), id = meta?.id || name; if (meta && ID.test(id) && !found.has(id)) found.set(id, { dir, meta: { ...meta, id } }); }
    this.index = new Map([...found].map(([id, x]) => [id, x.dir]));
    return found;
  }
  all() { return [...this.scan().values()].map((x) => x.meta); }

  // The project's folder now.
  dir(id) {
    if (!ID.test(id)) throw gone();
    const at = this.index.get(id), m = at && read(at);
    if (m && (m.id || path.basename(at)) === id && (!m.folder || same(m.folder, path.basename(at)))) return at;
    const found = this.scan().get(id);
    if (found) return found.dir;
    this.check();
    const bare = path.join(this.root(), id);
    if (fs.existsSync(bare) && !fs.existsSync(path.join(bare, 'project.json'))) return bare;
    throw gone();
  }
  meta(id) { const m = read(this.dir(id)); if (!m) throw gone(); return { ...m, id }; }
  write(id, meta) { const dir = this.dir(id); write(dir, { ...meta, id, folder: read(dir)?.folder || path.basename(dir) }); }
  keep(id, meta) { this.write(id, { ...meta, updated: Date.now() }); }

  newId(name) { return `${slug(name)}-${crypto.randomUUID().slice(0, 8)}`; }
  // A copy's own notes: no auto clip or older draft leads to it.
  unlinked({ auto, wasAuto, short, refolder, ...m }, id) { return { ...m, id, from: `copy-${id}`, ...(auto || wasAuto ? { wasAuto: auto || wasAuto } : {}) }; }

  // An empty new folder for a project of this name. The name on disk can get a number behind it.
  async folder(name) {
    this.check();
    const dir = await fileFor(this.core, 'project', { title: name, ext: '' });
    this.remember(path.dirname(dir));
    return dir;
  }
  // A new project, there from the start with only its notes. id: the one it should get.
  async make(name, meta, id = this.newId(name)) {
    const dir = await this.folder(name);
    try { await fsp.mkdir(dir); write(dir, { name, updated: Date.now(), ...meta, id, folder: path.basename(dir) }); } finally { release(dir); }
    this.index.set(id, dir);
    return id;
  }

  // Gives the folder the project's name. When the system is still using it, it is done another time.
  refolder(id) {
    const dir = this.dir(id), { refolder, ...meta } = this.meta(id), was = path.basename(dir), want = fileName('project', { title: meta.name }, this.core.settings);
    let to = dir, later = false;
    if (was !== want && !(was.startsWith(`${want} `) && /^\d+$/.test(was.slice(want.length + 1)))) {
      to = was.toLowerCase() === want.toLowerCase() ? path.join(path.dirname(dir), want) : freeIn(path.dirname(dir), want, '');
      try { fs.renameSync(dir, to); } catch (e) { console.error('project folder', e.message); release(to); to = dir; later = true; }
    }
    write(to, { ...meta, folder: path.basename(to), ...(later ? { refolder: true } : {}) });
    this.index.set(id, to);
  }

  // Copied beside it first and named last, so a copy that was cut short is never listed.
  async duplicate(id) {
    const from = this.dir(id), meta = this.meta(id), name = `${meta.name} copy`, to = await this.folder(name), part = path.join(path.dirname(to), `.copy-${crypto.randomUUID().slice(0, 8)}`);
    try {
      await fsp.cp(from, part, { recursive: true, verbatimSymlinks: true, mode: fs.constants.COPYFILE_FICLONE, filter: (f) => !/^\.openfilm[\\/](cache|id|opened|media-runs)([\\/]|$)|^\.(export|frame|loud)-/.test(path.relative(from, f)) });
      const made = this.newId(name);
      write(part, { ...this.unlinked(meta, made), name, folder: path.basename(to), updated: Date.now() });
      await fsp.rename(part, to);
      this.index.set(made, to);
      return made;
    } catch (e) { await fsp.rm(part, { recursive: true, force: true }).catch(() => {}); throw e; } finally { release(to); }
  }

  // Auto Clipper cards and the project each one opens.
  autos() { const out = new Map(); for (const m of this.all()) if (m.auto && !m.hidden) out.set(m.auto, m.id); return out; }
}

module.exports = { Projects, slug, read, write };
