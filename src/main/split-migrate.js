// 0.14.0 gave the Editor and the Auto Clipper a page each. Drafts that were only made from an Auto Clipper clip and never
// touched go back behind that clip's card; everything else stays an edit. Safe to run again: nothing is deleted, only
// project.json and the clip's own row get notes, and both are copied to backup-before-0.14.0 first.
const fs = require('fs');
const path = require('path');
const { DatabaseSync } = require('node:sqlite');

const read = (file) => JSON.parse(fs.readFileSync(file, 'utf8'));
const LATER = 15000; // writing the captions is the last step of making a draft, moments after project.json

// Whether someone changed this draft after it was made. Anything unclear counts as changed.
function touched(dir, meta, title) {
  if (meta.chat?.length || meta.clips?.length !== 1 || meta.name !== title || !meta.updated) return true;
  const files = [path.join(dir, 'film.html')], captions = path.join(dir, 'captions');
  if (fs.existsSync(captions)) files.push(...fs.readdirSync(captions).map((f) => path.join(captions, f)));
  return files.some((f) => fs.statSync(f).mtimeMs > meta.updated + LATER);
}

function splitDrafts(data) {
  const file = path.join(data, 'library.db'), projects = path.join(data, 'editor-projects'), backup = path.join(data, 'backup-before-0.14.0'), done = path.join(backup, 'done.json');
  if (!fs.existsSync(file) || fs.existsSync(done)) return null;
  const db = new DatabaseSync(file);
  try {
    if (!db.prepare("SELECT 1 FROM sqlite_master WHERE name = 'auto_shorts'").get()) return null;
    const ids = fs.existsSync(projects) ? fs.readdirSync(projects).filter((id) => fs.existsSync(path.join(projects, id, 'project.json'))) : [];
    fs.mkdirSync(backup, { recursive: true });
    if (!fs.existsSync(path.join(backup, 'library.db'))) {
      const part = path.join(backup, 'library.db.part');
      fs.rmSync(part, { force: true });
      db.exec(`VACUUM INTO '${part.replaceAll("'", "''")}'`);
      fs.renameSync(part, path.join(backup, 'library.db'));
    }
    // The videos in a draft are copies nothing here touches, so they are left out.
    for (const id of ids) {
      const to = path.join(backup, 'editor-projects', id);
      if (!fs.existsSync(path.join(to, 'project.json'))) fs.cpSync(path.join(projects, id), to, { recursive: true, preserveTimestamps: true, filter: (f) => !/[\\/](assets|cache)$/.test(f) });
    }
    const clips = db.prepare('SELECT * FROM auto_shorts ORDER BY at DESC').all().map((r) => ({ ...r, data: JSON.parse(r.data) }));
    const out = { clips: clips.length, edits: ids.length, behindCard: [], edited: [] };
    for (const id of ids) {
      const dir = path.join(projects, id), at = path.join(dir, 'project.json');
      let meta;
      try { meta = read(at); } catch { continue; }
      if (meta.auto || !String(meta.from).startsWith('short-')) continue;
      const from = clips.find((c) => c.clip_id === meta.clips?.[0]?.id && c.data.edit?.title === meta.name);
      if (!from) continue;
      const changed = touched(dir, meta, from.data.edit.title);
      const next = `${at}.part`;
      fs.writeFileSync(next, JSON.stringify({ ...meta, auto: from.id, ...(changed ? {} : { hidden: true }) }));
      fs.renameSync(next, at);
      out[changed ? 'edited' : 'behindCard'].push(id);
    }
    // Clips approved before know which finished video is theirs.
    const has = db.prepare("SELECT 1 FROM sqlite_master WHERE name = 'verticals'").get();
    for (const c of clips.filter((x) => has && x.state === 'approved' && !x.data.vertical)) {
      const v = db.prepare('SELECT id FROM verticals WHERE clip_id = ? AND title = ? AND at >= ? ORDER BY at DESC').get(c.clip_id, c.data.title, c.at);
      if (v) db.prepare('UPDATE auto_shorts SET data = ? WHERE id = ?').run(JSON.stringify({ ...c.data, vertical: v.id }), c.id);
    }
    fs.writeFileSync(done, JSON.stringify(out, null, 2));
    return out;
  } finally { db.close(); }
}

module.exports = { splitDrafts };
