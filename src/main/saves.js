// Where everything the app saves goes. Every video or picture the app makes gets its path from fileFor, and from nowhere else.
// As it comes, before anyone changes it in Settings:
//
//   Harvest/
//     Aurora/
//       Clips/2026-12-25 heist night/he said it.mp4
//       Vertical clips/he said it.mp4
//       Clips from Twitch/chat called it.mp4
//       Screenshots/mayor face.png
//       Full streams/2026-12-25 heist night.mp4
//       Stream parts/2026-12-25 heist night 1h00m00s to 1h10m00s.mp4
//     Projects/heist night best bits/   (one folder for each Editor project, see projects.js)
//
// naming.js holds the rules. Files that are already saved stay where they are when a setting changes: the library knows each one
// by its full path, and CapCut projects point at them.
const fs = require('fs');
const path = require('path');
const { isRoot, videosIn } = require('./places');
const { KINDS, folders, fileName, streamerFolder } = require('./naming');

const taken = new Set(); // paths handed out but not written yet, so two saves at once can't pick the same name

// Uses a folder that's already there however its letters are cased, so one streamer never gets two.
function inside(root, names) {
  return names.reduce((dir, name) => {
    let there = [];
    try { there = fs.readdirSync(dir); } catch {}
    return path.join(dir, there.find((n) => n === name) || there.find((n) => n.toLowerCase() === name.toLowerCase()) || name);
  }, root);
}
// Projects can have a place of their own, picked in Settings.
const folderFor = (core, kind, facts = {}) => (kind === 'project' && core.settings.projectsDir) || inside(core.settings.clipsDir, folders(kind, facts, core.settings));

function freeIn(dir, name, ext) {
  for (let i = 1; ; i++) {
    const f = path.join(dir, `${name}${i > 1 ? ` ${i}` : ''}${ext}`), there = fs.existsSync(f);
    if (there) taken.delete(f.toLowerCase());
    else if (!taken.has(f.toLowerCase())) { taken.add(f.toLowerCase()); return f; }
  }
}

// A new, unused path, with its folder made. kind is a key of KINDS in naming.js.
// facts: channel (the streamer's display name), at (when the stream started, in ms), stream (its title), game, title (what the
// person called it), suffix, ext. Pass all you know: people can put any of them in their file names.
async function fileFor(core, kind, { ext = '.mp4', ...facts }) {
  const dir = folderFor(core, kind, facts);
  await fs.promises.mkdir(dir, { recursive: true });
  return freeIn(dir, fileName(kind, facts, core.settings), ext);
}

// What fileFor wants to know, from a clip in the library.
const factsOf = (c) => ({ channel: c.channel, at: c.stream_at, stream: c.stream_title, game: c.game });

// The path for a saved clip under a new title. It stays in its folder.
const renamed = (core, clip, title) => freeIn(path.dirname(clip.file), fileName('clip', { ...factsOf(clip), title }, core.settings), path.extname(clip.file));

// Gives a path back when the save didn't happen.
const release = (file) => { if (file) taken.delete(file.toLowerCase()); };

// The app folder for a place the person picked: always one folder called Harvest, or Better Twitch when that is there already.
const rootIn = (dir) => (isRoot(path.basename(dir)) ? dir : videosIn(dir));
// The same for a place picked for the projects.
const projectsIn = (core, dir) => { const name = folders('project', {}, core.settings)[0]; return path.basename(dir).toLowerCase() === name.toLowerCase() ? dir : path.join(dir, name); };

// The folder to open for a streamer, or for one kind of their saves. Falls back to the closest one that exists.
function openable(core, { channel, kind } = {}) {
  const root = core.settings.clipsDir, known = Object.hasOwn(KINDS, kind || '');
  let dir = root;
  if (kind === 'project') { dir = folderFor(core, kind); fs.mkdirSync(dir, { recursive: true }); return dir; }
  if (channel && known) dir = inside(root, folders(kind, { channel }, core.settings).slice(0, 2));
  else if (channel && core.settings.folderOrder !== 'kind') dir = inside(root, [streamerFolder(channel)]);
  while (dir !== root && !fs.existsSync(dir)) dir = path.dirname(dir);
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

module.exports = { fileFor, folderFor, inside, freeIn, projectsIn, factsOf, renamed, release, rootIn, openable };
