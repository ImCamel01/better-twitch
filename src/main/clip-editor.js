// The Clip Editor: a timeline editor built from source in editor/ (see THIRD_PARTY_NOTICES.md), run by a small
// server on this computer and shown inside the window. Each project is a folder with film.html and links to its clips (see
// projects.js for where and how they are found).
const { app, WebContentsView, dialog, session, shell } = require('electron');
const fs = require('fs');
const fsp = fs.promises;
const http = require('http');
const path = require('path');
const { createHash } = require('crypto');
const { pathToFileURL } = require('url');
const { spawn } = require('child_process');
const { tools, run } = require('./tools');
const { fileFor, folderFor, factsOf, projectsIn, release } = require('./saves');
const { clean } = require('./names');
const { Projects, slug } = require('./projects');
const { idFor, ready } = require('./editor-mend');
const { ownName, theirs } = require('./own-name');
const { move, left } = require('./projects-move');
const { graphicOf, pageOf } = require('./auto-graphics');
const chat = require('./editor-chat');
const M = require('./short-model');
const cutter = require('./cutter');
const A = require('./editor-actions'), { styleCaptions } = A;
const { lookOver, notesOf, damaged } = require('./finished');
const { cardText, cardSize, titlePage } = require('./card-look');
const P = require('./caption-presets');
const captionsApi = require('./captions-api');
const B = require('./brand');
const { OpenLog, short } = require('./editor-log');

const PARTITION = 'persist:clip-editor';
const local = (url) => /^(data|blob|devtools):/.test(url) || /^(https?|ws):\/\/(127\.0\.0\.1|localhost)(:\d+)?\//.test(url);
const attr = (s) => String(s).replace(/[&"<>]/g, (c) => ({ '&': '&amp;', '"': '&quot;', '<': '&lt;', '>': '&gt;' }[c]));
const SIZE = /viewport" content="width=(\d+), height=(\d+)/;
const shapeOf = (html) => { const [, w, h] = (SIZE.exec(html) || []).map(Number); return h > w ? 'vertical' : w && w === h ? 'square' : 'wide'; };
const num = (x) => Number(x.toFixed(3));
const stamp = (s) => { const ms = Math.round(s * 1000), p = (n, l = 2) => String(n).padStart(l, '0'); return `${p(Math.floor(ms / 3600000))}:${p(Math.floor(ms / 60000) % 60)}:${p(Math.floor(ms / 1000) % 60)}.${p(ms % 1000, 3)}`; };

// The starting timeline: the clips one after another, on a canvas shaped like the first one (or the shape asked for, by name
// or as [width, height]).
function film(clips, shape) {
  const first = clips[0] || {};
  const [W, H] = Array.isArray(shape) ? shape : shape === 'vertical' ? [1080, 1920] : M.SHAPES[shape] ? M.SHAPES[shape] : [first.width || 1920, first.height || 1080];
  let at = 0;
  const rows = clips.map((c) => {
    const k = Math.min(W / (c.width || W), H / (c.height || H)), w = Math.round((c.width || W) * k), h = Math.round((c.height || H) * k);
    const skip = c.start || 0;
    const row = `  <video id="${attr(idFor(c.name))}" src="assets/${attr(c.name)}.mp4${skip ? `#t=${skip}` : ''}"${at ? ` at="${num(at)}"` : ''} style="left: ${Math.round((W - w) / 2)}px; top: ${Math.round((H - h) / 2)}px; width: ${w}px; height: ${h}px"></video>`;
    at += c.duration - skip;
    return row;
  });
  return `<!doctype html>\n<html>\n<head>\n<meta charset="utf-8">\n<meta name="viewport" content="width=${W}, height=${H}">\n</head>\n<body>\n<section>\n${rows.join('\n')}\n</section>\n</body>\n</html>\n`;
}

// The project the editor's own page is on, by the id the editor gives it.
const projectAt = (url) => { try { return decodeURIComponent(/^\/projects\/([^/]+)/.exec(new URL(url).pathname)?.[1] || '') || null; } catch { return null; } };
const failure = (kind, text) => Object.assign(new Error(text), { kind });
const STALE = { stale: true };
// The packs of the free library that came with the app before 0.18.0.
const FIRST_PACKS = ['effects', 'filters', 'transitions', 'stickers', 'sounds', 'word-art'];

// A clip's transcript with a card's own captions in it, words and times as the card shows them. The note (the editor's
// transcripts.mjs) has it shown as written. A word is lit from the first picture at its time, which is after it to the editor.
const early = (s) => stamp(Math.max(0, Math.ceil(s * 1000 - 0.01) - 1) / 1000);
const exactVtt = (cues) => `WEBVTT\n\nNOTE Each cue is one subtitle, shown as it is written.\n\n${cues.map((q) => `${early(q.t)} --> ${early(q.end)}\n${q.words.map((w, i) => (i ? `<${early(w.t)}>` : '') + attr(w.w).replace(/&quot;/g, '"')).join(' ')}\n`).join('\n')}`;

// Caption lines of a few words each, broken at pauses.
function lines(words, size) {
  const out = [];
  for (const w of words) {
    const last = out.at(-1);
    if (last && last.words.length < size && w.t - last.end < 0.7 && !/[.!?]$/.test(last.words.at(-1))) { last.words.push(w.w); last.at.push(w.t); last.end = w.t + w.d; } else out.push({ t: w.t, end: w.t + w.d, words: [w.w], at: [w.t] });
  }
  return out;
}

// An edit's plain old title page, told by its words, made a page with the card's title box. The old page file is kept for undo.
function retitle(doc, dir, from, ctx) {
  const words = from.title.trim(), plain = (s) => s.replace(/<[^>]+>/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();
  const card = { ...from.hook, color: from.captions.color };
  let n = 0;
  for (const c of doc.tracks.filter((t) => !t.captions).flatMap((t) => t.clips)) {
    if (!/^scenes\/[\w.\p{L}\p{N}-]+\.html$/u.test(c.src) || c.overrides?.length) continue;
    let page = ''; try { page = fs.readFileSync(path.join(dir, c.src), 'utf8'); } catch { continue; }
    if (plain(/<body[^>]*>([\s\S]*?)(?:<script|<\/body)/.exec(page)?.[1] || '') !== plain(attr(words))) continue;
    c.src = c.src.replace(/\.html$/, `-card${ctx.stamp}.html`); fs.writeFileSync(path.join(dir, c.src), titlePage(words, card, ctx.faces?.(card, words)));
    n++;
  }
  return n > 0;
}

class ClipEditor {
  constructor({ core, window, claude = {} }) {
    this.loud = new Map(); // projects whose game sound could not be turned down, and why: told once
    this.claude = claude; this.undos = new Map(); this.redos = new Map();
    this.core = core; this.window = window; this.view = null; this.current = null; this.busy = null;
    this.data = app.getPath('userData');
    this.runtime = app.isPackaged ? path.join(process.resourcesPath, 'editor') : path.join(__dirname, '../../editor/runtime');
    this.home = path.join(this.data, 'editor-home');
    this.store = core.projects ||= new Projects(core, this.data);
    this.lengths = new Map();
    this.begin();
    this.old = path.join(this.data, 'editor-projects-before-update');
    this.log = new OpenLog(path.join(this.data, 'editor-opens.log'));
  }

  // Projects from before 0.16 move to the Projects folder once. Everything else waits for it.
  begin() {
    const db = this.core.library?.db;
    if (!db || !this.core.settings.clipsDir) return;
    try { const todo = left(this.store, db); this.store.ready = move(this.store, db, todo).catch((e) => console.error('moving projects', e)); } catch (e) { console.error('moving projects', e); }
  }

  get projects() { return this.store.root(); }
  dir(id) { return this.store.dir(id); }
  meta(id) { return this.store.meta(id); }
  keep(id, meta) { this.store.keep(id, meta); }

  list() {
    return this.store.all().filter((m) => !m.hidden).map((m) => ({ id: m.id, name: m.name, folder: m.folder, updated: this.edited(m), thumb: m.clips?.[0]?.id, pieces: m.clips?.length || 0, auto: !!(m.auto || m.wasAuto), linked: !!m.auto, ...(m.older ? { older: true } : {}), ...(m.short ? { short: m.short } : {}) })).sort((a, b) => b.updated - a.updated);
  }
  // When it was last worked on: its notes, or its timeline, which the editor saves by itself.
  edited(m) { let at = m.updated || 0; try { const dir = this.dir(m.id); for (const f of ['film.html', 'captions']) { const s = fs.statSync(path.join(dir, f), { throwIfNoEntry: false }); if (s) at = Math.max(at, s.mtimeMs); } } catch {} return Math.round(at); }

  // What the Projects page shows. Every project gets a picture: the clip's own, or one taken from its video.
  async drafts() {
    this.store.check();
    for (const m of this.store.all()) if (m.refolder && !this.busy) await this.settle(m.id).catch((e) => console.error('project folder', e.message));
    const out = this.list();
    for (const d of out) {
      const meta = this.meta(d.id), first = meta.clips[0];
      Object.assign(d, await this.looks(d.id, meta).catch(() => ({})), { missing: meta.clips.some((c) => (meta.older ? !fs.existsSync(this.core.library.get(c.id)?.file || '') : !this.source(d.id, c).file)) });
      if (!first) continue;
      const own = path.join(this.core.thumbDir, `${first.id}.jpg`);
      if (fs.existsSync(own)) continue;
      const file = this.source(d.id, first).file, thumb = this.core.library.get(first.id) ? first.id : `draft-${d.id}`;
      if (file && !meta.older) await cutter.previews(file, first.duration, path.join(this.core.thumbDir, thumb)).catch((e) => console.error('draft picture', e.message));
      d.thumb = thumb;
    }
    return out;
  }

  // Its length and format, read from the timeline.
  async looks(id, meta) {
    if (meta.older) { const { pieces } = JSON.parse(await fsp.readFile(path.join(this.dir(id), 'edit.json'), 'utf8')), c = this.core.library.get(pieces[0]?.clip); return { length: pieces.reduce((n, p) => n + (p.b - p.a) / p.speed, 0), shape: c && c.height > c.width ? 'vertical' : 'wide' }; }
    const file = path.join(this.dir(id), 'film.html'), at = (await fsp.stat(file)).mtimeMs, had = this.lengths.get(id);
    if (had?.at === at) return had.looks;
    const looks = { shape: shapeOf(await fsp.readFile(file, 'utf8')), length: await chat.length(this, id).catch(() => 0) };
    this.lengths.set(id, { at, looks });
    return looks;
  }

  // Where a clip's video is: the library's file, the one the project leads to (the editor finds moved files by itself), or the project's own copy in projects from before 0.16.
  source(id, c) {
    const at = path.join(this.dir(id), 'assets', `${c.name}.mp4`), own = fs.lstatSync(at, { throwIfNoEntry: false });
    if (own?.isFile()) return { file: at, own: true };
    const lib = this.core.library.get(c.id) || this.core.vertical?.(c.id);
    let leads = null;
    try { leads = own ? fs.readlinkSync(at) : JSON.parse(fs.readFileSync(path.join(this.dir(id), '.openfilm/media-links.json'), 'utf8')).find((x) => x.name === `assets/${c.name}.mp4`)?.to; } catch {}
    return { file: [c.found && c.file, lib?.file, leads, c.file].find((f) => f && fs.existsSync(f)) || null };
  }
  async asset(id, c) { return this.source(id, c).file || path.join(this.dir(id), 'assets', `${c.name}.mp4`); }

  // Points the project at a clip's video, where it is. The editor follows links only to files it was told of, and keeps them in
  // its own notes where the system makes none (Windows without developer mode).
  async attach(id, c, file) {
    process.env.OPENFILM_HOME = this.home;
    const links = await import(pathToFileURL(path.join(this.runtime, 'node_modules/openfilm/src/media-links.mjs')).href);
    const dir = this.dir(id), name = `assets/${c.name}.mp4`, at = path.join(dir, name);
    links.addLinkedPlaces([file]);
    if (await fsp.readlink(at).catch(() => null) === file) return;
    await fsp.rm(at, { force: true });
    try { await fsp.symlink(file, at, 'file'); } catch (e) {
      if (!['EPERM', 'EACCES', 'ENOSYS', 'ENOTSUP', 'EINVAL', 'UNKNOWN'].includes(e.code)) throw e;
      const to = fs.realpathSync.native(file); // the only spelling the editor takes here
      if (links.mediaReferences(dir).find((x) => x.name === name)?.to !== to) links.changeMediaReferences(dir, (all) => [...all.filter((x) => x.name !== name), { name, to, directory: false, added: Date.now() }]);
    }
  }
  // Clips that were moved or renamed in the library are followed. Returns the ones that are nowhere.
  async relink(id) {
    const meta = this.meta(id), missing = [];
    let moved = false;
    for (const c of meta.clips) {
      const { file, own } = this.source(id, c);
      if (own) continue;
      if (!file) { missing.push({ name: c.name, title: c.title, file: c.file }); continue; }
      await this.attach(id, c, file);
      if (c.file !== file) { c.file = file; moved = true; }
    }
    if (moved) this.store.write(id, meta);
    return missing;
  }
  // "Find file": the person shows where a missing video is now.
  async find(id, name) {
    const meta = this.meta(id), c = meta.clips.find((x) => (meta.older ? x.id : x.name) === name);
    if (!c) throw new Error('That clip is not in this project.');
    const r = await dialog.showOpenDialog(this.window(), { properties: ['openFile'], title: `Find "${c.title}"`, filters: [{ name: 'Video', extensions: ['mp4', 'mov', 'mkv', 'webm', 'm4v'] }] });
    if (r.canceled || !r.filePaths[0]) return false;
    const file = r.filePaths[0], lib = this.core.library.get(c.id), want = c.duration || lib?.duration;
    const out = await run(tools.ffprobe, ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width:format=duration', '-of', 'json', file]).then((x) => JSON.parse(x.stdout), () => null);
    if (!out?.streams?.length) throw new Error("That file isn't a video that can be read.");
    if (want && Math.abs(Number(out.format.duration) - want) > 1) throw new Error("That video isn't as long as the one this project uses, so it wasn't used.");
    if (meta.older) { if (!lib) throw new Error('That clip is no longer in the library.'); this.core.library.update([c.id], { file }); return true; }
    c.file = file; c.found = true;
    this.store.write(id, meta);
    await this.attach(id, c, file);
    return true;
  }

  // game: how loud all but the voices is (voices.js). Below 1 the project gets a copy of the clip with that sound.
  async bring(id, clipIds, meta, game = (this.core.settings.gameSound ?? 100) / 100, parts = null) {
    const assets = path.join(this.dir(id), 'assets'), added = [];
    await fsp.mkdir(assets, { recursive: true });
    for (const clipId of clipIds) {
      const c = this.core.library.get(clipId) || this.core.vertical?.(clipId);
      if (!c || !fs.existsSync(c.file)) continue;
      let name = slug(c.title);
      for (let n = 2; meta.clips.some((x) => x.name === name) || fs.existsSync(path.join(assets, `${name}.mp4`)); n++) name = `${slug(c.title)}-${n}`;
      // A long video would take minutes and a second copy of it on the disk. It, and one where it fails, keeps its sound, and the page says so.
      let lower = game < 1;
      if (lower && c.duration > 30 * 60) { lower = false; this.loud.set(id, `“${c.title}” is longer than 30 minutes, so its game sound is not turned down here.`); }
      if (lower) lower = await this.core.voices.quieter(c.file, game, path.join(assets, `${name}.mp4`), { parts }).then(() => true, async (e) => { console.error('voices', e.message); await fsp.rm(path.join(assets, `${name}.mp4`), { force: true }); this.loud.set(id, /no sound|matches no streams/.test(e.stderr || e.message) ? null : `The game sound of “${c.title}” could not be turned down, so it is as loud as in the clip.`); return false; });
      if (!lower) await this.attach(id, { name }, c.file);
      const out = await run(tools.ffprobe, ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=start_time', '-of', 'csv=p=0', c.file]).catch(() => null);
      const late = Number.parseFloat(out?.stdout) || 0;
      const one = { id: clipId, ...(late > 0.02 && late < 0.5 ? { start: num(late + 0.005) } : {}), name, file: c.file, title: c.title, duration: c.duration, width: c.width, height: c.height, fps: c.fps };
      meta.clips.push(one); added.push(one);
    }
    return added;
  }

  // Opens the edit for these clips, carrying on with the last one made from the same clips unless Settings says otherwise.
  async create(clipIds) {
    const same = clipIds.join(',');
    if (this.core.settings.editorReopen !== 'fresh') { const old = this.where((m) => !m.hidden && m.from === same); if (old) return old.id; }
    const have = clipIds.map((x) => this.core.library.get(x) || this.core.vertical?.(x)).filter((c) => c && fs.existsSync(c.file));
    if (!have.length) throw new Error("Those clips aren't in the library anymore.");
    const name = have.length > 1 ? `${have[0].title} and ${have.length - 1} more` : have[0].title, meta = { from: same, name, clips: [] };
    // Listed only once it is whole.
    const id = await this.store.make(name, { ...meta, hidden: true });
    try {
      const clips = await this.bring(id, clipIds, meta);
      await fsp.writeFile(path.join(this.dir(id), 'film.html'), film(clips, this.core.settings.editorShape));
      this.keep(id, meta);
    } catch (e) { await fsp.rm(this.dir(id), { recursive: true, force: true }); throw e; }
    return id;
  }

  // "New project": nothing in it yet.
  async blankProject() {
    const id = await this.store.make('New project', { clips: [], hidden: true }), dir = this.dir(id);
    await fsp.mkdir(path.join(dir, 'assets'), { recursive: true });
    await fsp.writeFile(path.join(dir, 'film.html'), film([], this.core.settings.editorShape === 'vertical' ? 'vertical' : 'wide'));
    this.keep(id, { from: `new-${id}`, name: path.basename(dir), clips: [] });
    return id;
  }

  // Any project whose own notes say this, the newest first. Hidden ones too.
  where(test) {
    this.store.check();
    return this.store.all().filter((m) => !m.older && test(m)).sort((a, b) => !!a.hidden - !!b.hidden || b.updated - a.updated)[0];
  }

  // "Open in Editor" on an Auto Clipper card: its own edit, made the first time and the same one after that.
  fromAuto(id) {
    this.making ||= new Map();
    if (!this.making.has(id)) this.making.set(id, this.autoEdit(id).then((project) => { this.log.add('returned', { card: id, project: short(project) }); return project; }, (e) => { this.log.add('not returned', { card: id }); throw e; }).finally(() => this.making.delete(id)));
    return this.making.get(id);
  }
  async autoEdit(id) {
    const had = this.where((m) => m.auto === id);
    if (had) {
      if (had.hidden) { const { hidden, ...meta } = this.meta(had.id); this.keep(had.id, meta); }
      // The one on screen is never swapped under the person; next time, when it isn't.
      const s = !had.card && had.id !== this.current && had.id !== this.wanted && this.core.api.autoGet(id);
      return s && this.untouched(had.id, s) ? this.renew(had.id, s).catch((e) => { console.error('clip editor renew', e.message); return had.id; }) : had.id;
    }
    const s = this.core.api.autoGet(id);
    if (!s) throw new Error('That clip is not here anymore.');
    return this.fromShort(s.clip_id, s.edit, { auto: id }, s.title);
  }

  // Whether an edit made from a card is provably as it was made: no file of its timeline was written after that, and it was
  // never renamed, talked about or branded. Any doubt counts as changed.
  untouched(id, s) {
    try {
      const dir = this.dir(id), meta = this.meta(id), done = meta.updated + 2000;
      if (meta.chat || meta.brand || meta.beforeBrand || meta.clips.length !== 1 || meta.name !== s.edit.title) return false;
      // The notes are written last when it is made. Written again much later, something was done to it.
      if (!(Math.abs(meta.updated - fs.statSync(path.join(dir, 'film.html')).mtimeMs) < 60000)) return false;
      if (fs.readdirSync(dir).some((f) => !['film.html', 'project.json', 'assets', 'captions', 'scenes', '.openfilm', '.DS_Store'].includes(f))) return false;
      const files = ['film.html', ...['captions', 'scenes', 'assets'].flatMap((d) => (fs.existsSync(path.join(dir, d)) ? fs.readdirSync(path.join(dir, d), { recursive: true }).map((f) => path.join(d, f)) : []))];
      return files.every((f) => { const at = fs.statSync(path.join(dir, f)); return !at.isFile() || at.mtimeMs <= done; });
    } catch { return false; }
  }

  // An untouched edit from before edits looked like their card, made again. The one it replaces is set aside whole, never deleted.
  async renew(id, s) {
    const made = await this.fromShort(s.clip_id, s.edit, { auto: s.id }, s.title);
    try {
      await fsp.mkdir(this.old, { recursive: true });
      let to = path.join(this.old, id);
      for (let n = 2; fs.existsSync(to); n++) to = path.join(this.old, `${id}-${n}`);
      await fsp.rename(this.dir(id), to);
    } catch (e) { console.error('clip editor set aside', e.message); this.unlink(id); }
    return made;
  }
  // The card no longer opens this edit. It stays under Projects, with its timeline as it is.
  unlink(id) { const { auto, ...meta } = this.meta(id); this.store.write(id, { ...meta, wasAuto: auto }); }

  // A vertical edit made before the editor had layouts, or an Auto Clipper clip, opened on the timeline. link: what it came from.
  async fromShort(clipId, edit, link, title) {
    if (!link) { const had = this.core.settings.editorReopen !== 'fresh' && this.where((m) => m.short === clipId); if (had) return had.id; link = { short: clipId }; }
    const s = await this.core.api.shortGet(clipId), from = M.tidy(edit || s.edit, s.clip.duration);
    const called = title || from.title || s.clip.title, id = this.store.newId(called), meta = { from: `short-${id}`, clips: [], hidden: true }, shape = M.SHAPES[from.shape] ? from.shape : 'vertical';
    await this.store.make(called, meta, id);
    const [clip] = await this.bring(id, [clipId], meta, from.audio.game, from.parts).catch(async (e) => { await fsp.rm(this.dir(id), { recursive: true, force: true }); throw e; });
    if (!clip) { await fsp.rm(this.dir(id), { recursive: true, force: true }); throw new Error("That clip isn't in the library anymore."); }
    meta.name = title || from.title || clip.title;
    meta.captionStyle = { size: 'large', highlight: from.captions.color, y: Math.round(from.captions.y * 100), words: from.captions.words };
    // Its captions, volume and starred swear words, as the card has them.
    // Cut to whole pictures, as the card's own video is; its words are still grouped by the parts it has.
    const whole = M.framed(from.parts, s.fps || 30), end = whole.at(-1);
    if (end.b > clip.duration) end.b = clip.duration;
    meta.card = this.cardOf(from, whole);
    await fsp.writeFile(path.join(this.dir(id), 'film.html'), film([clip], shape));
    this.keep(id, meta);
    try {
    // The timeline starts where the clip's picture does, which can be a moment after its sound.
    const on = (t) => Math.max(0, t - (clip.start || 0)), total = clip.duration, cuts = [], speeds = [], zooms = [];
    let end = 0, out = 0;
    for (const p of whole) {
      if (on(p.a) - on(end) > 0.05) cuts.push([on(end), on(p.a)]);
      if (p.speed !== 1) speeds.push({ type: 'speed', from: on(p.a), to: on(p.b), rate: p.speed });
      if (p.zoom > 1.04) zooms.push({ type: 'zoom', from: on(p.a), to: on(p.b), amount: p.zoom });
      end = Math.max(end, p.b); out += (p.b - p.a) / p.speed;
    }
    if (total - end > 0.05) cuts.push([on(end), on(total)]);
    // The title is timed on the finished video, so with parts cut out of its stretch it covers more of the clip.
    const parts = whole, tm = M.timing({ parts }, 1000), first = parts[0].a, last = Math.max(...parts.map((p) => p.b));
    const hook = from.hook.on && from.title.trim() ? [{ type: 'text', text: from.title, from: on(first), to: on(from.hook.secs && from.hook.secs < tm.total ? M.toSource(tm, from.hook.secs) : last), card: { ...from.hook, color: from.captions.color } }] : [];
    const tag = from.tag.on && from.tag.text.trim() ? [{ type: 'text', text: from.tag.text, from: on(first), to: on(last), card: { tag: true, y: from.tag.y } }] : [];
    const swears = from.audio.bleep === 'off' ? [] : M.hushes(s.words).map(([a, b]) => [on(a), on(b)]);
    await chat.perform(this, id, [{ type: 'frame', layout: from.layout, cam: from.cam, game: from.game, frame: from.frame, camTop: from.camTop, camShare: from.camShare, pip: from.pip, shape: from.shape, edge: true }, ...zooms, ...tag, ...hook, ...(swears.length ? [{ type: 'bleep', ranges: swears, silent: from.audio.bleep === 'mute' }] : []), ...speeds, ...(cuts.length ? [{ type: 'cut', ranges: cuts }] : []), ...(from.follow && from.layout === 'fill' ? [{ type: 'follow', on: true, paths: { [`assets/${clip.name}.mp4`]: from.follow } }] : [])]);
    if (from.captions.on) await chat.perform(this, id, [{ type: 'captions', on: true }]).catch(() => {});
    const drawn = graphicOf(this.core, from);
    if (drawn) {
      const name = 'clip-graphic', src = `assets/graphic-${name}-${Date.now().toString(36)}.webm`;
      await fsp.copyFile(drawn.file, path.join(this.dir(id), src));
      await fsp.cp(path.dirname(pageOf(this.core, drawn.id)), path.join(this.dir(id), 'graphics', name), { recursive: true }).catch(() => {});
      await chat.perform(this, id, [{ type: 'graphic', name, src, at: drawn.at, secs: drawn.secs }]);
    }
    if (from.brand) {
      // Taken off again, the captions get the look they would have had without it.
      const { style, color } = M.prefsOf(this.core.settings).look.captions, now = this.meta(id), { font, text, ...plain } = from.captions;
      this.keep(id, { ...now, beforeBrand: { card: { ...now.card, captions: { ...plain, style, color } }, captionStyle: now.captionStyle, heads: {} } });
      await chat.perform(this, id, [{ type: 'brand', brand: { ...from.brand, keepStyle: from.captions.style !== from.brand.captions.style } }]);
    }
    this.undos.delete(id);
    // Listed and linked only once it is finished.
    const { hidden, ...done } = this.meta(id);
    this.keep(id, { ...done, ...link });
    // Its older version is not listed beside it, or again once this is deleted.
    const s = this.core.settings;
    if (link.short && !s.tallDone?.includes(link.short)) { s.tallDone = [...(s.tallDone || []), link.short]; this.core.save?.(); }
    } catch (e) { await fsp.rm(this.dir(id), { recursive: true, force: true }); throw e; }
    return id;
  }

  cardOf(e, whole = []) { return { captions: e.captions, level: e.audio.level, mask: e.audio.mask, parts: [...e.parts].sort((x, y) => x.a - y.a).map(({ a, b, speed }, i) => ({ a, b, speed, ...(whole[i] && whole[i].b !== b ? { to: num(whole[i].b) } : {}) })) }; }

  // "Use the auto clip's look" on an edit from before edits looked like their card: its captions and title box, on the
  // timeline as it is now. Cuts, sounds and words changed by hand stay. Undone like any other change.
  async cardLook(id) {
    const { auto } = this.meta(id), s = auto && this.core.api.autoGet(auto);
    if (!s) throw new Error('The auto clip this came from is not here anymore.');
    const from = M.tidy(s.edit, (await this.core.api.shortGet(s.clip_id)).clip.duration);
    return chat.reshape(this, id, async (doc, ctx) => {
      const meta = this.meta(id), changes = [];
      if (from.hook.on && from.title.trim() && retitle(doc, this.dir(id), from, ctx)) changes.push("The auto clip's title box");
      this.keep(id, { ...meta, captionStyle: { size: 'large', highlight: from.captions.color, y: Math.round(from.captions.y * 100), words: from.captions.words }, card: this.cardOf(from) });
      const had = doc.tracks.some((t) => t.captions);
      return { changes, after: async () => {
        if (!from.captions.on || !had) return;
        await this.captions(id).catch((e) => { if (!/No talking/.test(e.message)) throw e; });
        const folder = path.join(this.dir(id), 'captions'), lib = await this.lib('captions');
        for (const f of (await fsp.readdir(folder)).filter((x) => x.endsWith('.vtt'))) { const file = path.join(folder, f); await fsp.writeFile(file, cardText(await fsp.readFile(file, 'utf8'), from.captions, lib)); }
        changes.push("The auto clip's captions");
      } };
    });
  }

  async addClips(id, clipIds) {
    const meta = this.meta(id), added = await this.bring(id, clipIds, meta), file = path.join(this.dir(id), 'film.html'), html = await fsp.readFile(file, 'utf8');
    // In an empty project they go straight on the timeline.
    if (added.length && !/<(video|audio|img|iframe)\b/.test(html)) { const size = SIZE.exec(html); await fsp.writeFile(file, film(added, size && [Number(size[1]), Number(size[2])])); }
    this.keep(id, meta);
    return added.length;
  }

  // The folder follows, at once or, for the one the editor has open, as soon as it is let go.
  async rename(id, name) {
    const meta = this.meta(id), next = clean(name, 100) || meta.name;
    if (next === meta.name) return next;
    this.keep(id, { ...meta, name: next, refolder: true });
    if (id !== this.current && id !== this.wanted && !this.busy) await this.settle(id);
    return next;
  }
  // The editor lets go of a project, so its folder can be renamed or put in the Trash.
  async letGo(id) {
    if (this.busy) throw new Error('A video is still being saved. Try again when it is done.');
    if (id !== this.current && id !== this.wanted) return;
    this.wanted = null; this.blank();
    await this.turn; await this.gone;
  }
  async settle(id) { await this.letGo(id); this.store.refolder(id); }
  async remove(id) { await this.letGo(id); await shell.trashItem(this.dir(id)); this.undos.delete(id); this.redos.delete(id); }
  // One is made from what is on disk, which is everything: the editor saves each change as it is made.
  duplicate(id) { return this.store.duplicate(id); }
  reveal(id) { shell.showItemInFolder(this.dir(id)); }
  async choosePlace(main) {
    const s = this.core.settings;
    if (main) s.projectsDir = '';
    else {
      const r = await dialog.showOpenDialog(this.window(), { properties: ['openDirectory', 'createDirectory'], defaultPath: path.dirname(this.projects) });
      if (r.canceled || !r.filePaths[0]) return;
      s.projectsDir = projectsIn(this.core, r.filePaths[0]);
    }
    this.core.save();
  }

  async mirror() {
    if (this.mirrorUrl) return this.mirrorUrl;
    const root = path.join(this.runtime, 'library-mirror'), kept = path.join(this.data, 'editor-library');
    this.server = http.createServer(async (req, res) => {
      const rel = path.normalize(decodeURIComponent(req.url.split('?')[0]));
      let file = path.join(root, rel);
      const here = (f) => fs.existsSync(f) && fs.statSync(f).isFile();
      try { if (file.startsWith(root + path.sep) && !here(file)) file = await this.footage(rel, kept); } catch (e) { console.error('clip editor library', e.message); file = null; }
      if (!file || !(file.startsWith(root + path.sep) || file.startsWith(kept + path.sep)) || !here(file)) { res.writeHead(404); return res.end(); }
      res.writeHead(200, { 'content-type': file.endsWith('.json') ? 'application/json' : 'application/octet-stream', 'content-length': fs.statSync(file).size });
      fs.createReadStream(file).pipe(res);
    });
    await new Promise((r) => this.server.listen(0, '127.0.0.1', r));
    this.server.unref();
    return (this.mirrorUrl = `http://127.0.0.1:${this.server.address().port}`);
  }

  // Footage is too big to come with the app: a clip of the free library is fetched the first time it is wanted, checked against
  // the list that came with the app, and kept.
  footage(rel, kept) {
    const sha = /^[\\/]community[\\/]v1[\\/]blobs[\\/]([0-9a-f]{64})$/.exec(rel)?.[1];
    if (!sha) return null;
    if (!this.listed) this.listed = new Map(Object.values(JSON.parse(fs.readFileSync(path.join(this.runtime, 'library-mirror/community/v1/catalog.json'), 'utf8')).items).flatMap((i) => Object.values(i.files || {})).map((f) => [f.sha256, f.bytes]));
    if (!this.listed.has(sha)) return null;
    const file = path.join(kept, sha), coming = (this.coming ||= new Map());
    if (fs.existsSync(file)) return file;
    if (!coming.has(sha)) coming.set(sha, (async () => {
      const r = await fetch(`https://openfilm.dev/library/community/v1/blobs/${sha}`, { signal: AbortSignal.timeout(300000) });
      if (!r.ok) throw new Error(`${r.status} for a library file`);
      const b = Buffer.from(await r.arrayBuffer());
      if (createHash('sha256').update(b).digest('hex') !== sha) throw new Error('A library file did not match its checksum.');
      await fsp.mkdir(kept, { recursive: true });
      await fsp.writeFile(`${file}.part`, b); await fsp.rename(`${file}.part`, file);
      return file;
    })().finally(() => coming.delete(sha)));
    return coming.get(sha);
  }

  // What comes with the app is in the editor's library from the start, and what a newer app adds is put in once. A pack taken
  // out by hand stays out.
  stock() {
    const file = path.join(this.home, 'shared', 'prefs.json');
    let prefs = {};
    try { prefs = JSON.parse(fs.readFileSync(file, 'utf8')); } catch {}
    let packs = [], given = [];
    try { packs = JSON.parse(fs.readFileSync(path.join(this.runtime, 'library-mirror/community/v1/catalog.json'), 'utf8')).packs.map((p) => `${p.by.toLowerCase()}/${p.id}`); } catch { return; }
    const note = path.join(this.home, 'shared', 'bt-packs.json');
    try { given = JSON.parse(fs.readFileSync(note, 'utf8')); } catch { if (prefs.libraryInstalled) given = packs.filter((p) => FIRST_PACKS.includes(p.split('/')[1])); }
    const fresh = packs.filter((p) => !given.includes(p));
    if (!fresh.length) return;
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, JSON.stringify({ ...prefs, libraryInstalled: [...new Set([...(prefs.libraryInstalled || []), ...fresh])] }));
    fs.writeFileSync(note, JSON.stringify([...new Set([...given, ...packs])]));
  }

  // One command of the editor's own command line, run in a project's folder with everything outside this computer off.
  async cliEnv() {
    const nowhere = 'http://127.0.0.1:9', bin = path.dirname(tools.ffmpeg || '');
    return {
      ...process.env, ELECTRON_RUN_AS_NODE: '1', PATH: [bin, process.env.PATH].filter(Boolean).join(path.delimiter),
      OPENFILM_HOME: this.home, OPENFILM_SHARED_HOME: path.join(this.home, 'shared'), OPENFILM_LIBRARY: this.projects, OPENFILM_SAVED: path.join(this.home, 'saved'),
      OPENFILM_LIBRARY_URL: await this.mirror(), OPENFILM_API_URL: nowhere, OPENFILM_COMMUNITY_URL: nowhere,
      OPENFILM_NO_STATS: '1', OPENFILM_NO_UPDATE_CHECK: '1', OPENFILM_DISABLE_ACCOUNT_VIEW: '1', OPENFILM_NO_BROWSER: '1',
      PLAYWRIGHT_BROWSERS_PATH: path.join(this.data, 'editor-browser'),
      ...(this.core.settings.chipExport === false ? { HARVEST_NO_CHIP: '1' } : {}),
    };
  }
  async cli(args, cwd, onText, started) {
    const env = await this.cliEnv();
    return new Promise((resolve, reject) => {
      const child = spawn(process.execPath, [path.join(this.runtime, 'node_modules/openfilm/bin/openfilm.mjs'), ...args], { cwd, env });
      let out = '';
      const read = (d) => { out = (out + d).slice(-20000); onText?.(String(d)); };
      child.stdout.on('data', read); child.stderr.on('data', read);
      child.on('error', reject);
      child.on('close', (code) => { if (!code) return resolve(out); console.error('clip editor', args[0], args[1], out); reject(new Error(ownName(out.trim().split('\n').at(-1) || '').slice(0, 200) || 'The Clip Editor stopped.')); });
      if (args[1] === 'render') this.busy = child;
      started?.(child, reject);
    });
  }

  facts(meta) {
    const c = (meta.clips[0] && this.core.library.get(meta.clips[0].id)) || {};
    return { streamer: c.channel || null, site: c.login ? (c.login.startsWith('youtube~') ? 'YouTube' : c.login.startsWith('kick~') ? 'Kick' : 'Twitch') : null, chat: meta.chat || [], clips: meta.clips.map((x) => ({ id: x.id, title: x.title, duration: x.duration })) };
  }
  // Opens an edit in the view and returns what the page around it shows. One at a time, so the editor's server is started
  // only once, and the newest one asked for wins: an older one still on its way answers { stale: true }.
  // auto: the card it was opened from, when it was.
  open(id, { auto } = {}) {
    this.wanted = id;
    if (this.opening && this.opening.id !== id) this.opening.stop?.();
    if (this.current !== id) this.blank();
    const mine = (this.turn || Promise.resolve()).then(async () => {
      if (this.wanted !== id) return STALE;
      try { return await this.show(id, auto); } catch (e) {
        if (this.wanted !== id) return STALE;
        if (this.current !== id || e.kind === 'not its own') this.blank(); // the same edit read again stays where it is
        this.log.add('failed', { card: auto, project: short(id), why: e.kind || 'other' });
        throw e;
      }
    });
    this.turn = mine.catch(() => {});
    return mine;
  }

  // The view with no project in it.
  blank() {
    this.current = null; this.hide(); clearInterval(this.saving); this.watching?.close(); this.watching = null;
    if (this.view && this.view.webContents.getURL() !== 'about:blank') this.gone = this.view.webContents.loadURL('about:blank').catch(() => {});
  }

  // The editor's address for a project. Stopped when a newer one is asked for, or when nothing is heard for too long.
  async address(id) {
    const job = this.opening = { id };
    let quiet, starting = !this.up;
    try {
      const out = await this.cli(['open', this.dir(id)], this.dir(id), (t) => {
        quiet?.refresh();
        // The server on its way is waited for. Left halfway, the next one would start a second beside it.
        if (/Studio/.test(t)) { starting = !/^Studio +http/m.test(t); }
        if (/download/i.test(t)) this.core.send('clip-editor', { id, setup: true });
      }, (child, end) => {
        const stop = (e) => { child.kill(); end(e); };
        quiet = setTimeout(() => stop(failure('timeout', 'The Editor took too long to answer.')), this.patience || 60000);
        job.stop = () => { if (!starting) stop(failure('stale', 'Another project was opened.')); };
      });
      const url = out.match(/http:\/\/127\.0\.0\.1:\d+\/\S+/)?.[0];
      if (!url) throw failure('start', "The Editor didn't start.");
      this.up = true;
      return url;
    } catch (e) {
      if (e.kind) throw e;
      console.error('clip editor open', e.message);
      throw failure('start', /did not start|didn't start/.test(e.message) ? "The Editor's own server didn't start." : "The Editor's own server gave an error.");
    } finally { clearTimeout(quiet); if (this.opening === job) this.opening = null; }
  }

  async show(id, auto) {
    const meta = this.meta(id), began = Date.now();
    if (auto && meta.auto !== auto) throw failure('not its own', "The project that was found isn't this clip's, so it was not opened.");
    this.stock();
    const missing = await this.relink(id);
    const mended = await this.lib('film-doc').then((m) => ready(this.dir(id), m.readFilmFile)).catch((e) => { console.error('clip editor mend', e.message); return null; });
    if (mended === 'back') { const now = this.meta(id); this.keep(id, { ...now, chat: [...(now.chat || []), { role: 'claude', text: 'The timeline of this project was damaged, so I put back the last version that worked. The newest changes may be missing.' }].slice(-40) }); }
    const url = await this.address(id);
    if (this.wanted !== id) return STALE;
    const own = (await fsp.readFile(path.join(this.dir(id), '.openfilm', 'id'), 'utf8').catch(() => '')).trim();
    const right = () => !!own && !!this.view && projectAt(this.view.webContents.getURL()) === own;
    if (this.current !== id || !right()) {
      this.current = null; this.hide();
      if (!this.view) this.build();
      let load;
      for (let n = 0; n < 2 && !right(); n++) await this.view.webContents.loadURL(url).then(() => { load = null; }, (e) => { load = e; });
      if (this.wanted !== id) return STALE;
      if (load && !right()) throw failure('load', "The Editor's page didn't load.");
      if (!right()) throw failure('mismatch', 'The Editor came back with a different project, so it was not shown.');
      this.current = id; this.own = own; this.tellLive();
      this.log.add('loaded', { card: auto || meta.auto, project: short(id), ms: Date.now() - began });
      // The panel with the files, sounds, text and effects shows from the start, unless Settings says to leave it as it was.
      if (this.core.settings.editorPanel) this.view.webContents.executeJavaScript(`new Promise((done) => { let n = 0; const look = () => { const b = document.querySelector('[data-viewer-library]'); if (!b && n++ < 100) return setTimeout(look, 200); if (b && b.getAttribute('aria-pressed') !== 'true') b.click(); done(); }; look(); })`).catch(() => {});
    } else if (this.view.getVisible?.() === false) this.log.add('loaded', { card: auto || meta.auto, project: short(id), ms: 0 });
    this.watchSaves(id, missing.length);
    // The caption picker's own presets and favorites, now and whenever they change.
    const tell = this.core.captionsChanged = () => this.view?.webContents.executeJavaScript(captionsApi.tell(this.core, this.plainStyle())).catch(() => {});
    tell();
    const html = await fsp.readFile(path.join(this.dir(id), 'film.html'), 'utf8');
    const loud = this.loud.get(id) || null; this.loud.delete(id);
    return { id, name: meta.name, loud, oldLook: !!meta.auto && !meta.card && !!this.core.api.autoGet(meta.auto), brand: this.brandOn(id, html), follows: /data-bt-follow="1"/.test(html), shape: shapeOf(html), missing, ...this.facts(meta), bare: !/<(video|audio|img|iframe)\b/.test(html), length: await chat.length(this, id).catch(() => null) };
  }

  // Tells the page each time the editor has written a change to disk, and when a missing video turned up.
  watchSaves(id, missing) {
    clearInterval(this.saving);
    const last = () => { try { return this.edited(this.meta(id)); } catch { return 0; } };
    let was = last();
    this.saving = setInterval(() => { const at = last(); if (at > was) { was = at; this.core.send('clip-editor', { id, saved: at }); }
      try { if (missing && this.meta(id).clips.every((c) => this.source(id, c).file)) { missing = 0; this.core.send('clip-editor', { id, found: true }); } } catch {}
    }, 1000);
    this.saving.unref?.();
    this.watching?.close(); this.watching = null;
    const file = path.join(this.dir(id), 'film.html');
    try {
      this.watching = fs.watch(this.dir(id), (_, name) => { if (!name || name === 'film.html') { try { chat.handChanged(this, id, fs.readFileSync(file, 'utf8')); } catch {} } });
      this.watching.on('error', () => {}); this.watching.unref?.();
    } catch {}
  }

  build() {
    const ses = session.fromPartition(PARTITION);
    ses.webRequest.onBeforeRequest((d, done) => done({ cancel: !local(d.url) }));
    this.view = new WebContentsView({ webPreferences: { partition: PARTITION, sandbox: true, contextIsolation: true } });
    this.view.setBackgroundColor('#08090c');
    this.view.setVisible(false);
    this.view.webContents.setWindowOpenHandler(({ url }) => {
      if (url === 'http://127.0.0.1/harvest/cut-silence' && this.current) this.core.send('clip-editor', { id: this.current, ask: 'cut-silence' });
      // The captions panel wants captions of a clip nobody has listened to yet.
      const make = captionsApi.asked(this.core, url)?.make;
      if (make && this.current) this.core.send('clip-editor', { id: this.current, ask: 'captions', fill: make });
      // Anywhere else is a page of the web, such as where a service's key is made: the person's own browser has it.
      if (/^https:\/\//.test(url) && !theirs(url)) shell.openExternal(url).catch(() => {});
      return { action: 'deny' };
    });
    this.view.webContents.on('will-navigate', (e, url) => { if (!local(url)) e.preventDefault(); });
    // The page moving to another project by itself is never left on screen.
    this.view.webContents.on('did-navigate-in-page', (_e, url, main) => {
      const at = main && this.current && projectAt(url);
      if (!at || at === this.own) return;
      const id = this.current; this.log.add('failed', { project: short(id), why: 'moved' }); this.blank();
      this.core.send('clip-editor', { id, lost: true });
    });
    this.window().contentView.addChildView(this.view);
  }

  // Where the page wants the editor, in its own units; null hides it. Shown only while it holds the edit the page is about.
  bounds(rect, id) {
    if (!this.view) return;
    if (!rect || !id || id !== this.current || projectAt(this.view.webContents.getURL()) !== this.own) return this.view.setVisible(false);
    const z = this.window().webContents.getZoomFactor();
    this.view.setBounds({ x: Math.round(rect.x * z), y: Math.round(rect.y * z), width: Math.round(rect.width * z), height: Math.round(rect.height * z) });
    this.view.setVisible(true);
  }
  hide() { this.view?.setVisible(false); }

  // The assistant at work in a project: its editor takes no edits by hand meanwhile, and what is written is played on the
  // timeline step by step, unless Settings says not to. Said again whenever the view loads a project (show).
  async live(id, on) {
    this.liveIn = on ? id : null;
    // A change by hand still on its way to the file is written first.
    if (on && this.current === id) await this.inView('new Promise((r) => setTimeout(r, 250))', 1000);
    await this.tellLive();
  }
  tellLive() {
    const on = !!this.current && this.liveIn === this.current, said = JSON.stringify({ on, play: this.core.settings.editorLive !== false });
    return this.inView(`window.__btLiveWant = ${said}; window.__btLive?.set(${said}); 1`, 2000);
  }
  // Until everything the assistant wrote has been played. Stop shows the rest at once.
  async livePlayed(id, signal) {
    if (this.current !== id) return;
    const skip = () => this.inView('window.__btLive?.skip(); 1', 1000);
    if (signal.aborted) await skip(); else signal.addEventListener('abort', skip, { once: true });
    await this.inView('window.__btLive?.finish().then(() => 1)', 45000);
    signal.removeEventListener('abort', skip);
  }
  // A page that is closing or stuck never holds up the app.
  inView(code, ms) {
    if (!this.view) return Promise.resolve();
    let t; return Promise.race([this.view.webContents.executeJavaScript(code).catch(() => {}), new Promise((r) => { t = setTimeout(r, ms); })]).finally(() => clearTimeout(t));
  }

  // Opens one of the library's shelves in the editor: the project's own files, sounds, text and so on.
  tool(name) {
    if (!this.view || !/^(media|sound|music|text|effect|transition|sticker|filter|template|voice)$/.test(name)) return false;
    return this.view.webContents.executeJavaScript(`(async () => {
      const wait = () => new Promise((r) => setTimeout(r, 120));
      const toggle = document.querySelector('[data-viewer-library]'); if (!toggle) return false;
      const tab = () => document.querySelector('[data-library-tab="${name === 'media' ? 'project' : `cat:${name}`}"]');
      if (toggle.getAttribute('aria-pressed') !== 'true') toggle.click();
      for (let n = 0; n < 20 && !tab(); n++) await wait();
      tab()?.click();
      return !!tab();
    })()`);
  }
  // The Captions button opens the captions' settings, for the piece of the timeline picked there. Every press, never closes them.
  captionSettings() {
    if (!this.view) return false;
    return this.view.webContents.executeJavaScript('!!window.__btCaptionSettings?.()');
  }
  // When a caption was last changed by hand in the editor.
  captionHand() { return this.view ? this.view.webContents.executeJavaScript('window.__btCaptionHand || 0').catch(() => 0) : 0; }
  // The header's undo and redo are the editor's own, as its keys do them.
  key(redo) {
    if (!this.view) return;
    const modifiers = [process.platform === 'darwin' ? 'meta' : 'control', ...(redo ? ['shift'] : [])];
    this.view.webContents.focus();
    for (const type of ['keyDown', 'keyUp']) this.view.webContents.sendInputEvent({ type, keyCode: 'Z', modifiers });
  }

  colored(meta) { return meta.card ? !!meta.card.captions.who : !!this.core.settings.captionSpeakers; }
  // asked: what this change says about their look. A file made now gets the plain look first; one that was there keeps its own.
  async captions(id, asked = {}) {
    const meta = this.meta(id), dir = this.dir(id), folder = path.join(dir, 'captions');
    const files = async () => (await fsp.readdir(folder).catch(() => [])).filter((f) => f.endsWith('.vtt'));
    // The editor makes no new captions while a file of ones taken off is there, so that one is put aside.
    if (!/<track /.test(await fsp.readFile(path.join(dir, 'film.html'), 'utf8'))) for (const f of await files()) await fsp.rename(path.join(folder, f), path.join(folder, `${f}.old`));
    const had = await files(), before = Object.fromEntries(await Promise.all(had.map(async (f) => [f, await fsp.readFile(path.join(folder, f), 'utf8')])));
    // As many words at once as was asked, else as the captions have now.
    const size = asked.words || Number(/--bt-words: (\d+)/.exec(Object.values(before).join())?.[1]) || (asked.style && P.CAPTION_STYLES[asked.style]?.words) || meta.captionStyle?.words || this.core.settings.editorCaptionWords, marks = [];
    const fill = asked.fill ? ['--fill', JSON.stringify(asked.fill)] : [];
    // Each person's words in their own color, when the card or the settings ask for it and it is known who talks.
    const who = this.colored(meta);
    let done = 0;
    const said = []; // every word again with who says it
    for (const c of meta.clips) {
      const kept = await chat.saved(this, c.id);
      let words = kept?.length && (meta.card || !this.core.api.shortOtherLanguage?.(c.id)) ? kept : await this.core.api.shortListen(c.id).catch((e) => { if (/no sound/.test(e.message)) return []; throw e; });
      // Heard before colors for people were asked for.
      if (who && words.length && words.every((w) => w.who === undefined)) words = await this.core.api.shortWho(c.id, words).catch((e) => { console.error('who', e.message); return words; });
      if (!words.length || !fs.readFileSync(path.join(dir, 'film.html'), 'utf8').includes(`assets/${c.name}.mp4`)) continue;
      said.push(...words.map((w) => ({ text: w.w, ...(who && w.who ? { who: w.who } : {}) })));
      marks.push(...words.map((w) => ({ text: w.w, key: w.key, ...(who && w.who ? { who: w.who } : {}) })));
      if (meta.card?.mask) words = words.map((w) => (M.bleeped(w) ? { ...w, w: M.mask(w.w) } : w));
      if (meta.card) {
        await fsp.writeFile(path.join(dir, 'assets', `${c.name}.vtt`), exactVtt(M.clipPages(words, c === meta.clips[0] && meta.card.parts, size, who)));
        await this.cli(['film', 'captions', `assets/${c.name}.mp4`, '--exact', ...fill], dir); done++;
        continue;
      }
      const cues = lines(words, size);
      await fsp.writeFile(path.join(dir, 'assets', `${c.name}.vtt`), `WEBVTT\n\n${cues.map((q) => `${stamp(q.t)} --> ${stamp(q.end)}\n${q.words.map((w, i) => (i ? `<${stamp(q.at[i])}>${w}` : w)).join(' ')}\n`).join('\n')}`);
      const txt = path.join(dir, `.${c.name}.lines.txt`);
      await fsp.writeFile(txt, cues.map((q) => q.words.join(' ')).join('\n'));
      try { await this.cli(['film', 'captions', `assets/${c.name}.mp4`, '--lines', txt, ...fill], dir); done++; } finally { await fsp.rm(txt, { force: true }); }
    }
    if (!done) throw new Error('No talking was heard in these clips.');
    const { styledText, ownSizeOf, CAPTION_LIB } = await this.lib('caption-styles'), { style, fill: _, ...look } = asked;
    for (const f of await files()) {
      const file = path.join(folder, f), was = await fsp.readFile(file, 'utf8');
      let text = was;
      if (!had.includes(f)) text = meta.card ? cardText(text, meta.card.captions, CAPTION_LIB) : styleCaptions(text, { ...this.plainCaptions(), ...meta.captionStyle });
      if (style) text = styledText(text, style, this.core.settings.captionPresets);
      text = text.replace(/--bt-words: \d+/, `--bt-words: ${size}`);
      // Words made to stand out by hand stay so when their captions are written again.
      const keys = before[f] ? CAPTION_LIB.readVtt(before[f]).cues.flatMap((q) => P.wordsOf(q, CAPTION_LIB)).map(({ who: _, ...w }) => w) : marks;
      if (keys.some((k) => k.key !== undefined || k.who)) text = CAPTION_LIB.writeVtt(P.keepKeys(CAPTION_LIB.readVtt(text), keys, CAPTION_LIB));
      if (before[f] && (said.some((w) => w.who) || /<c\.[^>]*who\d/.test(text))) text = CAPTION_LIB.writeVtt(P.sayWho(CAPTION_LIB.readVtt(text), said, CAPTION_LIB));
      text = styleCaptions(text, look, look.size ? ownSizeOf(text) || cardSize(text) : null);
      if (text !== was) await fsp.writeFile(file, text);
    }
    return done;
  }

  // A brand's captions on every caption file, or the look they had before it (brand null).
  async brandCaptions(id, brand) {
    const meta = this.meta(id), folder = path.join(this.dir(id), 'captions'), lib = await this.lib('captions'), files = (await fsp.readdir(folder).catch(() => [])).filter((f) => f.endsWith('.vtt'));
    const before = meta.beforeBrand || { card: meta.card, captionStyle: meta.captionStyle, heads: {} }, keepStyle = brand?.keepStyle ?? (meta.brand?.id === brand?.id && meta.brand?.keepStyle);
    // Plain captions stand on their line; a card's lie around it.
    const line = !meta.card && files.length ? Number(/viewportanchor:[\d.]+%,([\d.]+)%/.exec(await fsp.readFile(path.join(folder, files[0]), 'utf8'))?.[1]) : 0;
    const was = meta.card?.captions || { size: 1, y: line ? Math.max(0.1, line / 100 - 0.06) : 0.66 };
    // The style picked on the page for this card stays when it isn't the brand's.
    const captions = brand && P.brandLook(was, brand.captions, keepStyle && was.style);
    const plain = { ...M.prefsOf(this.core.settings).look.captions, ...(before.card?.captions || {}) };
    for (const f of files) {
      const file = path.join(folder, f), text = await fsp.readFile(file, 'utf8'), vtt = lib.readVtt(text);
      if (brand) { if (!meta.beforeBrand) before.heads[f] = { styles: vtt.styles, regions: vtt.regions }; await fsp.writeFile(file, brand.captions.words ? lib.writeVtt(P.regroup(lib.readVtt(cardText(text, captions, lib)), captions.words, lib)) : cardText(text, captions, lib)); }
      else await fsp.writeFile(file, before.heads[f] ? lib.writeVtt({ ...vtt, ...before.heads[f] }) : cardText(text, plain, lib));
    }
    const { card, captionStyle, beforeBrand, brand: _, ...rest } = this.meta(id);
    this.keep(id, brand ? { ...rest, captionStyle, card: { ...card, captions }, beforeBrand: before, brand: { id: brand.id, name: brand.name, key: brand.key, ...(keepStyle ? { keepStyle } : {}), items: !!brand.logo || !!B.endSecs(brand) } } : { ...rest, card: before.card, captionStyle: before.captionStyle });
  }
  // The brand on this edit, and whether it has changed since. Undone or taken off by hand on the timeline, there is none.
  brandOn(id, html) {
    const b = this.meta(id).brand;
    if (!b || (b.items && !/data-bt-brand="/.test(html))) return null;
    return { id: b.id, name: b.name, stale: B.stale(this.core.settings.brands, b) };
  }
  // brandId: the one to put on, or bring up to date; null takes it off.
  brand(id, brandId) {
    const brand = brandId ? B.latest(this.core.settings.brands, brandId) : null;
    if (brandId && !brand) throw new Error('That brand is not here anymore.');
    return chat.perform(this, id, [{ type: 'brand', brand, name: this.meta(id).brand?.name }]);
  }

  // The plain captions, as set in Settings.
  plainCaptions() { const s = this.core.settings; return { size: s.editorCaptionSize || 'large', ...(s.editorCaptionLight !== false ? { highlight: '#ffd54a' } : {}) }; }
  plainStyle() { const p = this.plainCaptions(); return { size: { small: 3.5, medium: 5, large: 7 }[p.size], highlight: p.highlight || null }; }
  // One of the editor's own modules, which both it and this file use.
  lib(name) { return import(pathToFileURL(path.join(this.runtime, `node_modules/openfilm/plugins/film/lib/${name}.mjs`)).href); }

  // Where the playhead is, in seconds.
  // What the person has picked on the timeline and which shelf of the library is open, for the page around the editor.
  async picked() {
    return (await this.view?.webContents.executeJavaScript(`(() => {
      const p = window.__btPicked || {}, open = document.querySelector('[data-viewer-library]')?.getAttribute('aria-pressed') === 'true';
      const tab = open && document.querySelector('[data-library-tab][aria-pressed="true"], [data-library-tab][aria-selected="true"], [data-library-tab][aria-current="true"]')?.dataset.libraryTab;
      const bench = window.__btBench;
      return { bench: bench ? { now: bench.now, list: bench.list, more: bench.more?.() || [] } : null, shelf: tab ? (/^(project|files)$/.test(tab) ? 'media' : tab.replace('cat:', '')) : null, refs: [...(p.refs || []), ...(p.range ? [p.range] : [])].slice(0, 8).map((r) => ({ name: r.label, detail: r.detail, link: r.link, facts: r.facts })) };
    })()`).catch(() => null)) || { shelf: null, bench: null, refs: [] };
  }
  // Preview, Edit, Board and the rest: which of the editors has the space.
  bench(name) { return !!this.view && this.view.webContents.executeJavaScript(`(() => { const b = window.__btBench, one = b?.list.find((x) => x.id === ${JSON.stringify(String(name))}); if (one) b.pick(one.id); return !!one; })()`).catch(() => false); }
  // One of the editor's own buttons, by its place in the list above.
  more(n) { return !!this.view && this.view.webContents.executeJavaScript(`window.__btBench?.act(${Number(n) || 0})`).then(() => true, () => false); }
  // Files to give the assistant with a message.
  async chatFiles() {
    const r = await dialog.showOpenDialog(this.window(), { properties: ['openFile', 'multiSelections'], title: 'Add files', buttonLabel: 'Add' });
    return r.canceled ? [] : r.filePaths.slice(0, 10).map((f) => ({ path: f, name: path.basename(f) }));
  }
  async playhead() { return Number(await this.view?.webContents.executeJavaScript('window.__btTime?.() ?? 0').catch(() => 0)) || 0; }

  // Captions follow a cut a moment later. A video is saved only once they have.
  async captionsSettled(id) {
    for (let n = 0; n < 60 && this.current === id && this.view; n++) {
      if (!await this.view.webContents.executeJavaScript("!!document.querySelector('[data-captions-updating]')").catch(() => false)) return;
      await new Promise((r) => setTimeout(r, 200));
    }
  }

  // What an export of this project comes out as, with the size and frame rate from Settings.
  async exportPlan(id) {
    const meta = this.meta(id), s = this.core.settings, first = meta.clips[0], source = (first && this.core.library.get(first.id)) || { channel: null };
    const size = SIZE.exec(await fsp.readFile(path.join(this.dir(id), 'film.html'), 'utf8')), full = size && [Number(size[1]), Number(size[2])];
    const own = Math.max(0, ...meta.clips.map((c) => c.fps || 0)) || (meta.clips.length ? 30 : 60); // without a clip it is all graphics, which are smoother at 60
    return { meta, source, full, scale: full && s.editorSize !== 'source' ? Number(s.editorSize) / Math.min(...full) : 1, own, fps: s.editorFps || own, title: clean(meta.name, 100) || first?.title || 'Untitled' };
  }
  // For the Export panel: what you get, where it goes, the newest export that is still there, and the one being made now.
  async exportInfo(id) {
    const { full, own, title, source } = await this.exportPlan(id);
    const last = this.core.library.db.prepare("SELECT id, title, file, created_at FROM clips WHERE source = 'edit' AND source_ref = ? ORDER BY created_at DESC").all(id).find((c) => fs.existsSync(c.file));
    return { title, full, fps: own, folder: folderFor(this.core, 'clip', { ...factsOf(source), title }), last: last ? { ...last } : null, now: this.exportNow() };
  }
  exportNow() { const x = this.exporting; return x && { id: x.id, name: x.name, state: x.state, percent: x.percent, left: x.left }; }
  exportSay(more) { Object.assign(this.exporting, more); this.core.send('clip-editor', { id: this.exporting.id, export: this.exportNow() }); }
  stopExport() {
    const x = this.exporting;
    if (!x || x.state === 'finishing') return false;
    x.stopped = true; this.busy?.kill();
    return true;
  }

  // Renders the timeline and saves it as a new clip in the library. Every page hears how far it is, so one opened halfway can show it.
  async export(id) {
    if (this.exporting || this.busy) throw new Error('Another video is still being exported.');
    const x = this.exporting = { id, name: this.meta(id).name, state: 'starting', percent: 0, left: null, stopped: false };
    const goOn = () => { if (x.stopped) throw new Error('Export stopped.'); };
    let part, file, end;
    try {
      this.exportSay({});
      await this.captionsSettled(id);
      const { meta, source, scale, fps, title } = await this.exportPlan(id), dir = this.dir(id);
      goOn();
      part = path.join(dir, `.export-${Date.now()}.mp4`);
      const args = ['film', 'render', '--out', part, '--fps', String(fps)];
      if (this.core.settings.editorLevel || meta.card?.level) args.push('--loudness', '-14');
      if (scale !== 1) args.push('--scale', String(scale));
      let from = null, frames = 0;
      await this.cli(args, dir, (t) => {
        const m = [...t.matchAll(/(\d+)\s*\/\s*(\d+)\s*frames/g)].at(-1);
        if (!m || x.stopped) return;
        const done = Number(m[1]), all = Number(m[2]), now = Date.now();
        frames = all;
        if (!from && done) from = { done, now };
        const spent = from ? now - from.now : 0;
        this.exportSay({ state: 'making', percent: Math.min(99, Math.floor((100 * done) / all)), left: spent > 4000 && done > from.done ? Math.round(((all - done) * spent) / (done - from.done) / 1000) : null });
      }, () => { if (x.stopped) this.busy?.kill(); });
      goOn();
      this.exportSay({ state: 'finishing', percent: 100, left: null });
      const seen = await lookOver(part, { secs: frames / fps, sound: meta.clips.length > 0 });
      if (seen.broken && seen.broken !== 'it has no sound') throw damaged(seen.broken);
      file = await fileFor(this.core, 'clip', { ...factsOf(source), title });
      await fsp.copyFile(part, file);
      const { login, channel, stream_key, stream_title, stream_at, game, start_ms, hook } = source;
      const made = await this.core.finishClip(file, { title, login, channel, stream_key, stream_title, stream_at, game, start_ms, hook, source: 'edit', source_ref: id, status: 'ready', tags: ['edited'] });
      await this.learned(id).catch((e) => console.error('style', e.message));
      this.keep(id, this.meta(id)); // as it is now: it can have been talked about or renamed meanwhile
      const { chat, ...clip } = made;
      end = { state: 'done', clip, notes: notesOf(seen) };
      return clip;
    } catch (e) {
      end = x.stopped ? { state: 'stopped' } : { state: 'failed', error: e.message };
      throw x.stopped ? new Error('Export stopped.') : e;
    } finally {
      this.busy = null; release(file); if (part) await fsp.rm(part, { force: true }).catch(() => {});
      this.exporting = null;
      this.core.send('clip-editor', { id, export: { id, name: x.name, ...end } });
    }
  }

  // An auto clip made in a style, changed here and exported: what was changed teaches that style (style-taste.js).
  async learned(id) {
    const { auto, clips } = this.meta(id), card = auto && this.core.taste && this.core.api.autoGet(auto), clip = card?.style && clips.find((c) => c.id === card.clip_id);
    if (!clip) return;
    const { doc } = await chat.load(this, id), src = `assets/${clip.name}.mp4`, late = clip.start || 0;
    this.core.taste.fixed(card, A.mainClips(doc).filter((c) => c.src === src).map((c) => { const s = A.span(c, () => clip.duration); return [s.from + late, s.to + late]; }));
  }

  // Ends the editor's server when the app quits.
  stop() {
    this.busy?.kill(); chat.stopChat(); clearInterval(this.saving); this.watching?.close();
    try {
      const run = JSON.parse(fs.readFileSync(path.join(this.home, 'run.json'), 'utf8'));
      for (const pid of [run.supervisor, run.pid]) { try { if (pid) process.kill(pid); } catch {} }
    } catch {}
    this.server?.close();
  }

  api() {
    const calls = {
      clipEditorList: () => this.drafts(),
      clipEditorNew: () => this.blankProject(),
      clipEditorBench: (name) => this.bench(name),
      clipEditorMore: (n) => this.more(n),
      clipEditorDuplicate: (id) => this.duplicate(id),
      clipEditorReveal: (id) => this.reveal(id),
      clipEditorFind: (id, name) => this.find(id, name),
      projectsPlace: () => this.projects,
      chooseProjectsFolder: (main) => this.choosePlace(main),
      clipEditorCreate: (ids) => this.create(ids),
      clipEditorOpen: (id, opts) => this.open(id, opts),
      clipEditorBounds: (rect, id) => this.bounds(rect, id),
      clipEditorClicked: (card) => this.log.add('clicked', { card }),
      clipEditorCardLook: (id) => this.cardLook(id),
      clipEditorRename: (id, name) => this.rename(id, name),
      clipEditorDelete: (id) => this.remove(id),
      clipEditorAdd: (id, ids) => this.addClips(id, ids),
      clipEditorCaptions: (id) => this.captions(id),
      clipEditorExport: (id) => this.export(id),
      clipEditorExportInfo: (id) => this.exportInfo(id),
      clipEditorExportStop: () => this.stopExport(),
      clipEditorChat: (id, text, opts) => chat.chat(this, id, text, opts),
      clipEditorChatStop: (id) => chat.stopChat(id),
      clipEditorChatNow: (id) => chat.now(id),
      clipEditorChats: (id) => chat.chats(this, id),
      clipEditorChatNew: (id) => chat.newChat(this, id),
      clipEditorChatOpen: (id, n) => chat.openChat(this, id, n),
      clipEditorPicked: () => this.picked(),
      clipEditorChatFiles: () => this.chatFiles(),
      clipEditorMedia: async (id) => require('./editor-given').inProject(this.dir(id), await fsp.readFile(path.join(this.dir(id), 'film.html'), 'utf8')),
      clipEditorPlan: (id, yes) => chat.answerPlan(this, id, yes),
      clipEditorUndoChat: (id) => chat.undo(this, id),
      clipEditorDo: (id, actions) => chat.perform(this, id, actions),
      clipEditorClaude: () => chat.status(this),
      clipEditorTool: (name) => this.tool(name),
      clipEditorCaptionSettings: () => this.captionSettings(),
      clipEditorArrow: (id, redo) => chat.arrow(this, id, redo),
      clipEditorWords: (id) => chat.transcript(this, id),
      clipEditorFixWord: (id, src, i, text) => chat.fixWord(this, id, src, i, text),
      clipEditorFixWho: (id, list, who) => chat.fixWho(this, id, list, who),
      clipEditorQuiet: (id) => chat.quiet(this, id),
      clipEditorBrand: (id, brandId) => this.brand(id, brandId),
      clipEditorFacecam: (id) => chat.facecam(this, this.meta(id)),
      clipEditorLayoutLook: (id) => chat.layoutLook(this, id),
      clipEditorReframe: (id, options) => chat.reframePreview(this, id, options),
      // video: the finished video it was asked for from. One the Auto Clipper made has an edit of its own.
      clipEditorFromShort: (clipId, video) => { const s = video && this.core.api.autoList().shorts.find((x) => x.vertical === video); return s ? this.fromAuto(s.id) : this.fromShort(clipId); },
      clipEditorFromAuto: (id) => this.fromAuto(id),
      clipEditorGraphics: async (id) => ({ tool: this.core.graphics.state(), list: require('./editor-graphics').listed((await chat.load(this, id)).doc) }),
    };
    // These touch no project's files, and placing the view can't wait.
    const now = ['clipEditorBounds', 'clipEditorClicked', 'clipEditorTool', 'clipEditorBench', 'clipEditorMore', 'clipEditorCaptionSettings', 'clipEditorClaude', 'clipEditorChatStop', 'clipEditorChatNow', 'clipEditorPicked', 'clipEditorExportStop', 'projectsPlace'];
    return Object.fromEntries(Object.entries(calls).map(([name, fn]) => [name, now.includes(name) ? fn : async (...a) => { await this.store.ready; return fn(...a); }]));
  }
}

module.exports = { ClipEditor, film, lines, projectAt, exactVtt };
