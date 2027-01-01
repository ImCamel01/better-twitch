// Before 0.22 a clip saved from Twitch was listed under whoever made the clip instead of the streamer. This asks Twitch who the
// streamer is and puts those right: the clip, what was made from it, and the folder its video is in. Clips Twitch no longer has are
// left alone. What was changed is written to clip-streamers.json in the data folder.
const fs = require('fs');
const path = require('path');
const { streamerFolder } = require('./naming');
const { inside, freeIn, release } = require('./saves');
const { day } = require('./names');
const capcut = require('./capcut');

const slugIn = (url) => /(?:clips\.twitch\.tv\/|\/clip\/)([\w-]+)/.exec(url || '')?.[1] || null;

// CapCut projects point at the video where it was.
function inCapCut(file, root = capcut.ROOT) {
  let dirs = [];
  try { dirs = fs.readdirSync(root, { withFileTypes: true }).filter((d) => d.isDirectory()); } catch { return false; }
  const name = path.basename(file);
  return dirs.some((d) => ['draft_content.json', 'draft_info.json'].some((f) => { try { return fs.readFileSync(path.join(root, d.name, f), 'utf8').includes(name); } catch { return false; } }));
}

// The same place under the right streamer's folder. Null when it isn't in a folder of the wrong one.
function placeFor(core, file, was, now) {
  const root = path.resolve(core.settings.clipsDir), parts = path.relative(root, path.dirname(file)).split(path.sep), old = streamerFolder(was).toLowerCase();
  const i = parts.slice(0, 2).findIndex((p) => p.toLowerCase() === old);
  if (parts[0] === '..' || i < 0) return null;
  parts[i] = streamerFolder(now);
  return inside(root, parts);
}

function move(core, c, name) {
  const dir = placeFor(core, c.file, c.channel, name);
  if (!dir || !fs.existsSync(c.file)) return c.file;
  fs.mkdirSync(dir, { recursive: true });
  const { name: base, ext } = path.parse(c.file), to = freeIn(dir, base, ext);
  try {
    // A CapCut project keeps finding it: the same video under both names, taking no extra space.
    if (inCapCut(c.file)) fs.linkSync(c.file, to); else fs.renameSync(c.file, to);
  } catch (e) { console.error('move clip', e.message); return c.file; } finally { release(to); }
  // Folders this left empty go too. rmdir refuses when anything is still in one.
  for (let d = path.dirname(c.file), n = 0; n < 2 && d !== path.resolve(core.settings.clipsDir); d = path.dirname(d), n++) {
    try { if (fs.readdirSync(d).join() === '.DS_Store') fs.rmSync(path.join(d, '.DS_Store')); fs.rmdirSync(d); } catch { break; }
  }
  return to;
}

async function fixStreamers(core) {
  const { db } = core.library, rows = db.prepare("SELECT id, title, file, login, channel, stream_key, stream_at, source_ref FROM clips WHERE source = 'twitch' AND coalesce(clipped_by, '') = ''").all().filter((c) => slugIn(c.source_ref));
  if (!rows.length) return [];
  const owners = await core.twitch.clipOwners([...new Set(rows.map((c) => slugIn(c.source_ref)))]), done = [];
  for (const c of rows) {
    const who = owners[slugIn(c.source_ref)];
    if (!who) continue;
    if (who.login === c.login) { db.prepare('UPDATE clips SET clipped_by = ? WHERE id = ?').run(who.by, c.id); continue; }
    const file = move(core, c, who.name), key = `twitch-${who.name}-${day(c.stream_at)}`;
    core.library.all(() => {
      db.prepare('UPDATE clips SET login = ?, channel = ?, stream_key = ?, file = ?, clipped_by = ? WHERE id = ?').run(who.login, who.name, key, file, who.by, c.id);
      // Edits made from it, and finished videos.
      const made = db.prepare("SELECT id FROM clips WHERE source = 'edit' AND login = ? AND stream_key = ?").all(c.login, c.stream_key);
      for (const m of [c, ...made]) db.prepare('UPDATE verticals SET login = ?, channel = ? WHERE clip_id = ? AND login = ?').run(who.login, who.name, m.id, c.login);
      for (const m of made) db.prepare('UPDATE clips SET login = ?, channel = ?, stream_key = ? WHERE id = ?').run(who.login, who.name, key, m.id);
    });
    done.push({ id: c.id, title: c.title, from: { login: c.login, channel: c.channel, stream_key: c.stream_key, file: c.file }, to: { login: who.login, channel: who.name, stream_key: key, file } });
  }
  if (done.length) {
    const log = path.join(core.dataDir, 'clip-streamers.json');
    let had = [];
    try { had = JSON.parse(fs.readFileSync(log, 'utf8')); } catch {}
    fs.writeFileSync(log, JSON.stringify([...had, ...done], null, 2));
    core.send('library', {});
  }
  return done;
}

module.exports = { fixStreamers, slugIn };
