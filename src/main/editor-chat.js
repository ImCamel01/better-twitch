// The Clip Editor's chat, and this app's own changes to a timeline: a list of actions that editor-actions.js checks and puts in
// film.html. The chat itself is an assistant that works in the project's folder (editor-agent.js) and can use those too.
const fs = require('fs');
const fsp = fs.promises;
const path = require('path');
const claude = require('./auto-claude');
const A = require('./editor-actions');
const { look, preview, viewOf } = require('./editor-layout'), { NEEDS_CAM, SHAPES } = require('./short-model');
const { facesFor, fontOf } = require('./card-look');
const E = require('./editor-effects');
const { tools, run } = require('./tools');
const agent = require('./editor-agent');
const given = require('./editor-given');
const reach = require('./editor-reach');
const graphics = require('./editor-graphics');
const { ownName } = require('./own-name');
const C = require('./cuts');
const { mend, keep: keepGood } = require('./editor-mend');
const { hearing } = require('./hearing');

const WORKING = 'The assistant is still editing. Stop it first, or wait for it.';

async function load(editor, id) {
  E.use(await editor.lib('clip-motion'), await editor.lib('speed-curve'));
  const dir = editor.dir(id), meta = editor.meta(id), found = await fsp.readFile(path.join(dir, 'film.html'), 'utf8'), text = mend(found);
  const { readFilmFile, filmHtml } = await editor.lib('film-doc');
  const read = readFilmFile(text);
  if (!read.value) throw new Error(`The timeline couldn't be read: ${read.problems[0]}`);
  if (text !== found) await fsp.writeFile(path.join(dir, 'film.html'), text);
  await keepGood(dir, text).catch((e) => console.error('clip editor good copy', e.message));
  return { dir, meta, text, doc: read.value, write: async (doc) => {
    // Nothing is written that the editor could not read again.
    const html = filmHtml(doc, text), { value, problems } = readFilmFile(html);
    if (!value) throw new Error(`That would leave a timeline that can't be read, so nothing was changed: ${problems[0]}`);
    await fsp.writeFile(path.join(dir, 'film.html'), html);
  } };
}

// The words of each clip file, listening to it on this computer the first time.
// What was written down for a clip before, if anything.
const saved = async (editor, id) => { try { return (await editor.core.api.shortGet?.(id))?.words; } catch { return null; } };

async function wordsByFile(editor, meta) {
  const out = {};
  for (const c of meta.clips) {
    let words = await saved(editor, c.id);
    if (!words?.length) words = await editor.core.api.shortListen(c.id).catch((e) => { if (/no sound/.test(e.message)) return []; throw e; });
    out[`assets/${c.name}.mp4`] = words;
  }
  return out;
}

// Every sound installed with the app, by its name.
function catalog(editor) {
  const root = path.join(editor.runtime, 'library-mirror/community/v1'), found = {};
  for (const item of given.items(editor)) {
    const file = item.id.startsWith('sound/') && Object.entries(item.files).find(([f]) => f.endsWith('.m4a'));
    if (file) found[item.id.replace('sound/', '')] = { blob: path.join(root, 'blobs', file[1].sha256), len: item.durationMs / 1000 };
  }
  return found;
}

// The editor's own stickers, clip motions and title motions, by the names the actions use.
function extras(editor) {
  if (editor.extras) return editor.extras;
  const root = path.join(editor.runtime, 'node_modules/openfilm/library'), out = { stickers: {}, motions: { in: {}, loop: {}, out: {} }, textFrames: {} };
  try {
    for (const item of JSON.parse(fs.readFileSync(path.join(root, 'index.json'), 'utf8')).items) {
      if (item.id.startsWith('sticker/')) out.stickers[item.id.replace('sticker/', '')] = path.join(root, item.id, 'files');
      if (item.kind === 'motion') out.motions[item.slot][Object.values(item.motion)[0].name.replace(/^motion-\w+-bt-/, '')] = Object.values(item.motion)[0];
    }
    const page = fs.readFileSync(path.join(root, 'text/text/files/text.html'), 'utf8');
    for (const m of page.matchAll(/@keyframes ([\w-]+) \{(?:[^{}]|\{[^{}]*\})*\}/g)) out.textFrames[m[1]] = m[0];
    const fonts = path.join(root, 'text/text/files/fonts'), css = fs.readFileSync(path.join(fonts, 'bt-fonts.css'), 'utf8');
    out.faces = (card, text) => facesFor(css, fontOf(card), text, (name) => fs.readFileSync(path.join(fonts, name)));
  } catch (e) { console.error('clip editor extras', e.message); }
  return editor.extras = out;
}

// How loud each clip file is every `step` seconds, in dB.
async function levels(editor, dir, meta, step, rate) {
  const out = {};
  for (const c of meta.clips) {
    const file = path.join(dir, `.loud-${c.name}.pcm`);
    try {
      await run(tools.ffmpeg, ['-hide_banner', '-y', '-i', await editor.asset(meta.id, c), '-map', '0:a:0', '-vn', '-ac', '1', '-ar', String(rate), '-f', 's16le', file]);
      const b = await fsp.readFile(file), n = rate * step, db = [];
      for (let i = 0; (i + n) * 2 <= b.length; i += n) { let sum = 0; for (let j = 0; j < n; j++) sum += (b.readInt16LE((i + j) * 2) / 32768) ** 2; db.push(10 * Math.log10(sum / n + 1e-10)); }
      out[`assets/${c.name}.mp4`] = db;
    } catch {} finally { await fsp.rm(file, { force: true }); }
  }
  return out;
}

// What is heard in each clip file and on the film (cuts.js). Files nobody could measure are left out.
async function heardOf(editor, meta, words) {
  const files = {};
  for (const c of meta.clips) { const src = `assets/${c.name}.mp4`, file = await Promise.resolve(editor.asset?.(meta.id, c)).catch(() => null), sound = file && await hearing(file).catch(() => null); if (sound) files[src] = { sound, heard: C.listenTo(words[src] || [], sound, c.duration, await editor.core.sounds?.names(file)) }; }
  return files;
}
const onFilm = (doc, ctx, files) => { const sound = A.filmSound(doc, ctx.length, (src) => files[src]?.sound); return sound && C.listenTo(ctx.words, sound, A.duration(doc, ctx.length), A.filmEvents(doc, ctx.length, (src) => files[src]?.heard.events)); };
// The bad cuts of a timeline that the settings ask to be told of.
const problems = (editor, doc, ctx, files) => A.cutProblems(doc, ctx.length, (src) => files[src]?.heard).filter((x) => (x.kind === 'sentence' ? editor.core.settings.wholeSentences !== false : x.kind === 'sound' ? editor.core.settings.keepSounds !== false && x.gone < 6 : true));
const SAID = { word: 'cuts through a word', sentence: 'cuts someone off in the middle of a sentence', sound: 'loses a sound that has no words', jump: 'takes out so little that it only jumps', tiny: 'leaves a piece too short to follow' };
const listed = (list) => list.slice(0, 12).map((x) => `at ${x.at.toFixed(2)} s the cut ${SAID[x.kind]}${x.name ? ` (${x.name})` : ''}${x.side ? ` (${x.side} of a piece)` : ''}`).join('; ');

function context(editor, meta, dir, words) {
  const clips = Object.fromEntries(meta.clips.map((c) => [`assets/${c.name}.mp4`, c]));
  const sounds = Object.fromEntries(Object.entries(catalog(editor)).map(([name, s]) => [name, { ...s, src: `assets/sfx-${name}.m4a` }]));
  const lengths = { ...Object.fromEntries(Object.values(sounds).map((s) => [s.src, s.len])), ...Object.fromEntries(Object.entries(clips).map(([src, c]) => [src, c.duration])) };
  const length = (src) => lengths[src];
  return { ...extras(editor), brandFile: editor.core.brandFile, length, size: (src) => clips[src] || clips[`assets/${/freeze-(.+)-\d+\.png$/.exec(src)?.[1]}.mp4`], sounds, beep: 'assets/beep-2.wav', stamp: Date.now().toString(36), gap: editor.core.settings.silenceGap, wordsOf: (src) => words[src], dir };
}

// Copies in the sound files the new timeline names.
async function bringSounds(dir, doc, ctx) {
  for (const c of A.clipsOf(doc)) {
    const file = path.join(dir, c.src);
    if (fs.existsSync(file)) continue;
    const sound = Object.values(ctx.sounds).find((s) => s.src === c.src);
    if (sound) await fsp.copyFile(sound.blob, file);
    if (c.src === ctx.beep) await run(tools.ffmpeg, ['-hide_banner', '-y', '-f', 'lavfi', '-i', 'sine=frequency=1000:duration=30,volume=4', '-ac', '2', file]);
  }
}

// What "Undo this" goes back to.
// What project.json says about the look goes back and forth with the timeline.
const LOOK = ['card', 'captionStyle', 'brand', 'beforeBrand'];
const lookOf = (dir) => { const m = JSON.parse(fs.readFileSync(path.join(dir, 'project.json'), 'utf8')); return Object.fromEntries(LOOK.map((k) => [k, m[k]])); };
// Every page, style and caption file of the project, so an answer that made or changed any of them is one Undo.
const TEXT = /\.(html|css|js|mjs|json|svg|vtt|srt|txt)$/i;
async function textFiles(dir, under = '') {
  const out = [];
  for (const e of await fsp.readdir(path.join(dir, under), { withFileTypes: true }).catch(() => [])) {
    const rel = under ? `${under}/${e.name}` : e.name;
    if (e.name.startsWith('.') || ['film.html', 'project.json'].includes(rel) || under === 'captions') continue;
    if (e.isDirectory()) out.push(...await textFiles(dir, rel));
    else if (e.isFile() && TEXT.test(e.name) && (await fsp.stat(path.join(dir, rel))).size < 2e6) out.push([rel, await fsp.readFile(path.join(dir, rel), 'utf8')]);
  }
  return out;
}
async function snapshot(dir, whole) {
  const captions = path.join(dir, 'captions');
  const files = await fsp.readdir(captions).catch(() => []);
  return { look: lookOf(dir), film: await fsp.readFile(path.join(dir, 'film.html'), 'utf8'), captions: await Promise.all(files.map(async (f) => [f, await fsp.readFile(path.join(captions, f), 'utf8')])), ...(whole ? { files: await textFiles(dir), card: await fsp.readFile(path.join(dir, 'project.json'), 'utf8') } : {}) };
}
async function restore(dir, snap) {
  for (const [name, text] of snap.captions) { await fsp.mkdir(path.join(dir, 'captions'), { recursive: true }); await fsp.writeFile(path.join(dir, 'captions', name), text); }
  for (const [name, text] of snap.files || []) { await fsp.mkdir(path.dirname(path.join(dir, name)), { recursive: true }); await fsp.writeFile(path.join(dir, name), text); }
  const file = path.join(dir, 'project.json');
  // At once and whole: the project's notes are read and kept from other places too.
  if (snap.look) { fs.writeFileSync(`${file}.part`, JSON.stringify({ ...JSON.parse(fs.readFileSync(file, 'utf8')), ...snap.look })); fs.renameSync(`${file}.part`, file); }
  await fsp.writeFile(path.join(dir, 'film.html'), snap.film);
}

const facecam = (editor, meta) => editor.core.settings.cams?.[meta.clips[0] && editor.core.library.get(meta.clips[0].id)?.login] || null;

async function followPaths(editor, id, meta, dir, spans, stage, a) {
  if (!editor.core.follow) throw new Error("Following the person doesn't work here.");
  const out = {};
  for (const c of meta.clips) {
    const src = `assets/${c.name}.mp4`;
    if (spans[src]) out[src] = await editor.core.follow({ file: path.join(dir, src), id: c.id, spans: spans[src], width: c.width, height: c.height, pace: a.pace, both: a.both, close: a.close, view: viewOf(stage), onPercent: (p) => editor.core.send('clip-editor', { id, following: p }) });
  }
  return out;
}

// Changes the timeline. Returns the lines that say what changed; the state before is kept for undo.
// quiet: part of an answer, whose Undo covers it.
// guard: the cuts are the assistant's, and land where they can be made. told: the bad cuts it knows of already, by key.
async function perform(editor, id, actions, { quiet = false, guard = null, told = null } = {}) {
  if (!quiet && turn?.id === id) throw new Error(WORKING);
  const { dir, meta, text, doc, write } = await load(editor, id);
  const before = await snapshot(dir);
  const cutting = actions.some((a) => a.type === 'cut_silence' || (guard && ['cut', 'keep'].includes(a.type)));
  const needsWords = cutting || actions.some((a) => a.type === 'captions' || a.name === 'swears');
  const words = needsWords || doc.tracks.some((t) => t.captions) ? await wordsByFile(editor, meta) : {};
  // A bleep looks at the words when they are known; it doesn't wait for a clip to be listened to.
  if (!needsWords && actions.some((a) => a.type === 'bleep')) for (const c of meta.clips) words[`assets/${c.name}.mp4`] ||= await saved(editor, c.id) || [];
  const ctx = context(editor, meta, dir, words);
  ctx.words = A.spoken(doc, ctx.length, ctx.wordsOf);
  const files = cutting ? await heardOf(editor, meta, words) : {};
  if (cutting) Object.assign(ctx, { heard: onFilm(doc, ctx, files), guard, keepSounds: editor.core.settings.keepSounds });
  const were = cutting && guard ? problems(editor, doc, ctx, files).map((x) => x.key) : [];
  // The person is found on this computer, in the stretches that are on the timeline.
  if (actions.some((a) => a.type === 'follow' && a.on !== false && !a.paths)) {
    const S = editor.core.settings, a = { pace: S.followPace, close: S.followClose || 1, both: S.followBoth !== false, ...actions.find((x) => x.type === 'follow' && x.on !== false) };
    // A layout put on in the same go decides the shape.
    const shaped = actions.findLast((x) => x.type === 'frame'), [w, h] = shaped ? SHAPES[shaped.shape] || SHAPES['9:16'] : [doc.stage.w, doc.stage.h];
    const paths = await followPaths(editor, id, meta, dir, A.followSpans(doc, ctx.length), { w, h }, a);
    actions = actions.map((x) => (x.type === 'follow' && x.on !== false && !x.paths ? { ...a, ...x, paths } : x));
  }
  const had = doc.tracks.some((t) => t.captions);
  if (actions.some((a) => a.name === 'loud')) ctx.loud = Object.fromEntries(Object.entries(await levels(editor, dir, meta, 0.25, 2000)).map(([src, db]) => [src, E.peaks(db, 0.25)]));
  if (actions.some((a) => a.type === 'bleep' || a.name === 'swears')) ctx.levels = await levels(editor, dir, meta, 0.01, 16000);
  // The Memes panel puts things where the playhead is.
  if (actions.some((a) => a.at === 'playhead')) { const at = await editor.playhead(); actions = actions.map((a) => (a.at === 'playhead' ? { ...a, at } : a)); }
  // The facecam box marked once for this streamer is what a layout uses when none is given.
  // It may be from another kind of stream, so it is only used where they are really in it.
  let known = facecam(editor, meta), whole = false;
  if (known && actions.some((a) => a.type === 'frame' && !a.cam && !a.edge && NEEDS_CAM.includes(a.layout))) {
    const { kind } = await look(editor, { id, meta, dir, doc, length: ctx.length }, known).catch(() => ({}));
    whole = kind === 'camera'; if (whole || kind === 'moved') known = null;
  }
  const result = A.apply(doc, actions.map((a) => (a.type === 'frame' && !a.cam ? { ...a, cam: known, ...(whole && NEEDS_CAM.includes(a.layout) ? { layout: 'fill' } : {}) } : a)), ctx);
  if (whole) result.notes.push('The camera fills the whole picture in this clip, so there is no separate facecam. It fills the screen instead.');
  if (!result.changes.length) return { changes: [], notes: result.notes };
  // Something was done by hand while the clip was listened to: worked out again on the timeline as it is now.
  if (await fsp.readFile(path.join(dir, 'film.html'), 'utf8') !== text) return perform(editor, id, actions, { quiet, guard, told });
  // The check of its own cuts, said at once, so it can put them right in the same go.
  if (cutting && guard) {
    const bad = problems(editor, doc, ctx, files).filter((x) => !were.includes(x.key));
    bad.forEach((x) => told?.add(x.key));
    if (bad.length && !actions.some((a) => a.exact)) result.notes.push(`Check these unless the person asked for them: ${listed(bad)}.`);
  }
  if (result.captions && !result.captions.on) doc.tracks = doc.tracks.filter((t) => !t.captions);
  for (const [file, html] of Object.entries(result.pages)) { await fsp.mkdir(path.dirname(path.join(dir, file)), { recursive: true }); await fsp.writeFile(path.join(dir, file), html); }
  for (const [to, from] of Object.entries(result.files)) await fsp.cp(from, path.join(dir, to), { recursive: true });
  // The picture that is on screen at that moment: the last one at or before it, as the editor's own freeze frame takes it.
  for (const [src, s] of Object.entries(result.stills)) if (!fs.existsSync(path.join(dir, src))) await run(tools.ffmpeg, ['-hide_banner', '-y', '-noaccurate_seek', '-ss', String(s.at), '-i', path.join(dir, s.of), '-vf', 'fps=1000:start_time=0:round=up:eof_action=pass', '-frames:v', '1', '-an', '-update', '1', path.join(dir, src)]);
  await bringSounds(dir, doc, ctx);
  await write(doc);
  try {
    const style = result.captions?.on;
    const { on, ...asked } = result.captions || {}, { style: _, fill, ...look } = asked;
    if (style) { editor.keep(id, { ...editor.meta(id), captionStyle: { ...editor.meta(id).captionStyle, ...look } }); }
    // Captions are made again when asked for, and after anything that moved the words.
    if (style || (had && result.timed && result.captions?.on !== false)) await editor.captions(id, style ? asked : {});
    if (result.brand !== undefined) await editor.brandCaptions(id, result.brand);
  } catch (e) { await restore(dir, before); throw e; }
  if (!quiet) {
    editor.undos.set(id, [...(editor.undos.get(id) || []).slice(-19), { before, after: await snapshot(dir), at: Date.now() }]);
    editor.redos.delete(id);
  }
  return { changes: result.changes, notes: result.notes };
}

// A change to the look that isn't one of the actions, kept for undo like theirs. work(doc, ctx) changes the timeline and answers
// { changes, after }: after runs once the timeline is written.
async function reshape(editor, id, work) {
  const { dir, meta, doc, write } = await load(editor, id), before = await snapshot(dir), changes = [];
  try {
    const r = await work(doc, context(editor, meta, dir, {}));
    await write(doc); await r.after(); changes.push(...r.changes);
  } catch (e) { await restore(dir, before); throw e; }
  editor.undos.set(id, [...(editor.undos.get(id) || []).slice(-19), { before, after: await snapshot(dir), at: Date.now() }]);
  editor.redos.delete(id);
  return { changes, notes: [] };
}

// Takes back the chat's last change, or puts it back.
async function move(editor, id, redo) {
  const [from, to] = redo ? [editor.redos, editor.undos] : [editor.undos, editor.redos];
  const step = from.get(id)?.pop();
  if (!step) throw new Error(`There's nothing from the chat to ${redo ? 'redo' : 'undo'} since the app was opened.`);
  await restore(editor.dir(id), redo ? step.after : step.before);
  step.at = Date.now();
  to.set(id, [...(to.get(id) || []), step]);
  const meta = editor.meta(id), chat = meta.chat || [];
  const m = redo ? chat.find((x) => x.changes && x.undone) : chat.findLast((x) => x.changes && !x.undone);
  if (m) m.undone = !redo;
  editor.keep(id, meta);
  return chat;
}
const undo = (editor, id) => { if (turn?.id === id) throw new Error(WORKING); return move(editor, id, false); };

// The timeline was written to disk. A change made by hand there ends what the app itself could redo, or Redo would bring
// that back in place of the hand's. What the arrows write, and what the app's own steps look like, is not one.
function handChanged(editor, id, film) {
  const redos = editor.redos.get(id);
  if (!redos?.length || Date.now() - (editor.keyed || 0) < 700) return;
  if ([...(editor.undos.get(id) || []), ...redos].some((s) => s.before.film === film || s.after.film === film)) return;
  editor.redos.delete(id);
}

// Captions are files beside the timeline: one changed by hand after the app's step is the newer change, though the timeline
// is as the app left it. Captions that only followed a cut are not.
async function captionsByHand(editor, id, step, was) {
  if (!((await editor.captionHand?.()) > (step.at || 0))) return false;
  const of = (list) => JSON.stringify(list.filter(([f]) => f.endsWith('.vtt')).sort());
  return of((await snapshot(editor.dir(id))).captions) !== of(was.captions);
}

// The header's arrows: the newest change wins, whether the chat made it or it was made by hand in the editor.
async function arrow(editor, id, redo) {
  if (turn?.id === id) throw new Error(WORKING);
  const step = (redo ? editor.redos : editor.undos).get(id)?.at(-1);
  if (step) {
    const now = await fsp.readFile(path.join(editor.dir(id), 'film.html'), 'utf8');
    const was = redo ? step.before : step.after;
    if (now === was.film && !(await captionsByHand(editor, id, step, was))) return { chat: await move(editor, id, redo), ours: true };
  }
  editor.keyed = Date.now();
  editor.key(redo);
  return { chat: editor.meta(id).chat || [], ours: false };
}

// What the assistant is told of the timeline with each message, and the words of it in a file of their own.
function describe(doc, ctx, meta) {
  const tracks = doc.tracks.map((t, i) => (t.captions ? `track ${i + 1}: captions` : `track ${i + 1}: ${t.clips.map((c) => { const s = A.span(c, ctx.length); return `${c.id} ${s.at.toFixed(1)}-${s.end.toFixed(1)}`; }).join(', ')}`));
  return [`Frame ${doc.stage.w}x${doc.stage.h}. Length ${A.duration(doc, ctx.length).toFixed(1)} s. Captions ${doc.tracks.some((t) => t.captions) ? `on ${JSON.stringify(meta.captionStyle || {})}` : 'off'}.`, ...tracks].join('\n').slice(0, 6000);
}
function wordsText(spoken, where = 'Seconds on the timeline') {
  const lines = [];
  for (const w of spoken) {
    const last = lines.at(-1);
    if (last && last.words.length < 10 && w.t - last.end < 0.6) { last.words.push(w); last.end = w.t + w.d; } else lines.push({ words: [w], end: w.t + w.d });
  }
  return `${where}, then the word said.\n${lines.map((l) => l.words.map((w) => `${w.t.toFixed(2)} ${w.w}`).join('  ')).join('\n') || '(no talking heard)'}\n`;
}
// Which stretch of which file plays when: captions follow it.
const cuts = (doc) => JSON.stringify(A.clipsOf(doc).map((c) => [c.src, c.at, c.time, c.speed, c.reverse]));

const remembered = (chat) => chat.slice(-6).map((m) => `${m.role === 'you' ? 'Person' : 'You'}: ${m.text}${m.files ? ` [attached ${m.files.join(', ')}]` : ''}${m.changes ? ` [${m.changes.join('; ')}${m.undone ? '; then undone' : ''}]` : ''}`).join('\n').slice(-2000);

const say = (editor, id, ...messages) => { const meta = editor.meta(id); for (const m of meta.chat || []) if (m.actions) { delete m.actions; m.dropped = true; } meta.chat = [...(meta.chat || []), ...messages].slice(-40); editor.keep(id, meta); return meta.chat; };

async function status(editor) {
  return (editor.claude.status || claude.status)(editor.core.settings.autoClaudePath);
}

// The answer being worked on: { id, text, steps: [{ text, state }], stop }. One at a time, whichever project it is for.
let turn = null;
const now = (id) => (turn && turn.id === id ? { asked: turn.asked, files: turn.files, about: turn.about, text: turn.text, steps: turn.steps } : null);
const stopChat = (id) => { if (turn && (!id || turn.id === id)) turn.control.abort(); };

// What the assistant asks of this app beside changes to the timeline. Answers the lines it reads, or null.
async function ownAsk(editor, id, a, box, { signal, step }) {
  const own = { library: 'Looked through your Library', use_clip: 'Adding a clip from your Library', download: 'Downloading from a link' }[a?.type];
  if (own) {
    if (reach.levelOf(editor.core.settings) === 'project') throw new Error('The person has not allowed this. They can in Settings, Editor, "What the assistant can reach".');
    const done = step(own);
    try { const said = a.type === 'library' ? reach.clips(editor, a.search) : a.type === 'use_clip' ? await reach.useClip(editor, id, a.id, agent.ownBodies) : await reach.download(editor, editor.dir(id), a, signal); done(true); return said; }
    catch (e) { done(false); throw e; }
  }
  if (a?.type !== 'listen') return null;
  const heard = step('Listening to a file');
  let words; try { words = await given.hear(editor, id, a.file, signal); heard(true); } catch (e) { heard(false); throw e; }
  const file = `${agent.BOX}/words-${path.basename(String(a.file).split('#')[0]).replace(/[^\w.-]/g, '_')}.txt`;
  await fsp.writeFile(path.join(box().root, file), wordsText(words, 'Seconds in the file itself'));
  return words.length ? `${words.length} words heard. They are in ${file}, each with its second in that file.` : 'No talking was heard in it.';
}

// model: for the one that is picked. files: [{ path, name }] or [{ name, data }]. picked: what the message is about.
// still: what was picked for an earlier message and is picked yet.
// An answer with unsent never reached the assistant: the page gives the words and files back.
// The sound model is downloaded once, before the first request. Without it the assistant goes by how loud things are.
async function soundModel(editor, signal, step, say) {
  const { core } = editor, sounds = core.sounds;
  if (!sounds?.wanted) return;
  const text = 'Downloading the sound model, one time only', done = step(text);
  const tell = ({ type, data }) => { if (type === 'sounds' && data.state === 'download' && data.percent) say(`${text}, ${Math.round(data.percent)}%`); };
  core.on('event', tell);
  try { const ok = await sounds.fetched(signal); say(text); done(ok); } finally { core.off('event', tell); }
}

async function chat(editor, id, message, { model, files = [], picked = [], still = [] } = {}) {
  message = String(message || '').trim().slice(0, 8000);
  if (!message && !files.length) return editor.meta(id).chat || [];
  const mineSaid = { role: 'you', text: message, ...(files.length ? { files: files.map((f) => f.name) } : {}), ...(picked.length ? { about: picked.map((p) => [p.name, p.detail].filter(Boolean).join(', ')) } : {}) };
  if (turn) throw new Error('The assistant is still working. Stop it first, or wait for it.');
  const s = editor.core.settings, who = aiOf(editor), account = await who.status();
  if (!account.ready) return [...(editor.meta(id).chat || []), mineSaid, { role: 'claude', text: `${who.name} is not connected yet.`, connect: true, unsent: true }];
  const mine = turn = { id, asked: message, files: mineSaid.files, about: mineSaid.about, text: '', steps: [], control: new AbortController() }, { signal } = mine.control;
  let sent = 0, later;
  const tell = () => { if (later) return; later = setTimeout(() => { later = null; sent = Date.now(); if (turn === mine) editor.core.send('clip-editor', { id, turn: { asked: mine.asked, files: mine.files, about: mine.about, text: mine.text, steps: mine.steps } }); }, Math.max(0, 80 - (Date.now() - sent))); };
  const step = (text) => {
    if (!text) return () => {};
    const last = mine.steps.at(-1), it = last?.text === text && last.state !== 'failed' ? last : { text, state: 'now' };
    if (it !== last) mine.steps.push(it); else it.state = 'now';
    mine.text = ''; tell();
    return (ok) => { it.state = ok ? 'done' : 'failed'; tell(); };
  };
  let box, before, unlock, reached = false;
  try {
    await editor.live?.(id, true);
    const hears = editor.meta(id).clips.length > 0; // a project of only graphics has nothing to listen to
    if (hears) await soundModel(editor, signal, step, (text) => { mine.steps.at(-1).text = text; tell(); });
    const listened = step(hears ? 'Listening to your clip' : 'Looking at your project');
    const { dir, meta, doc, text: film } = await load(editor, id);
    const words = await wordsByFile(editor, meta), ctx = context(editor, meta, dir, words), measured = await heardOf(editor, meta, words), known = new Set();
    ctx.words = A.spoken(doc, ctx.length, ctx.wordsOf);
    const heard = onFilm(doc, ctx, measured);
    mine.steps.pop(); listened(true);
    if (signal.aborted) throw new Error('Stopped.');
    if (!await agent.ownBodies(dir) && who.id === 'gpt') throw new Error("This disk can't keep your original safe while this assistant works. Pick the other one for this project.");
    if (reach.levelOf(s) === 'all') unlock = await agent.lockOriginals(dir);
    before = await snapshot(dir, true);
    const taking = files.length && step(files.length > 1 ? 'Adding your files' : 'Adding your file'), brought = await given.bringFiles(dir, files);
    if (taking) taking(true);
    const did = [], drawn = new Map(); // drawn: the graphics of this answer, by name
    const far = reach.levelOf(s); if (far !== 'project') reach.freeMedia(editor.home);
    box = await agent.openBox(editor, id, { signal, reach: far, words: `${wordsText(ctx.words)}${heard ? `\nHeard beside the words, in the same seconds:\n${C.heardNotes(heard)}\n` : ''}`, library: given.libraryText(editor), graphics: graphics.guideFor(doc), perform: async (asked) => {
      const actions = [], told = [];
      for (let a of Array.isArray(asked) ? asked : [asked]) { if (a?.type === 'graphic') { a = await graphics.made(editor, id, a, { signal, step, say: (text) => { mine.steps.at(-1).text = text; tell(); } }); told.push(...(a.notes || [])); } const said = await ownAsk(editor, id, a, () => box, { signal, step }); if (said) told.push(said); else actions.push(a); }
      if (!actions.length) return { changes: [], notes: told };
      const r = await perform(editor, id, actions, { quiet: true, told: known, guard: { whole: s.wholeSentences !== false, sounds: s.keepSounds !== false } });
      r.notes = [...told, ...(r.notes || [])];
      // One drawn again in the same answer takes the place of its first try, which Undo never goes back to.
      for (const a of actions) if (a.type === 'graphic' && a.src) { const was = drawn.get(a.name); if (was) await fsp.rm(path.join(dir, was.src), { force: true }); drawn.set(a.name, { src: a.src, fresh: was ? was.fresh : r.changes.some((c) => /^Motion graphic .* added at/.test(c)) }); if (drawn.get(a.name).fresh) r.changes = r.changes.map((c) => c.replace(/^(Motion graphic “.*”) changed at/, '$1 added at')); }
      for (const c of r.changes) step(c)(true);
      did.push(...r.changes);
      return r;
    } });
    const at = await editor.playhead?.() ?? 0, sessions = meta.sessions || {};
    const about = [
      `<project>\n${describe(doc, ctx, meta)}\nThe playhead is at ${Number(at).toFixed(2)} s.`,
      picked.length ? `The person points at: ${picked.map((p) => `${p.name}${p.link ? ` (${p.link})` : ''}${p.facts ? `: ${p.facts}` : ''}`).join('; ').slice(0, 2000)}` : '',
      !picked.length && still.length ? `Still picked on the timeline: ${still.map((p) => `${p.name}${p.link ? ` (${p.link})` : ''}`).join('; ').slice(0, 1000)}` : '',
      `Media in the project: ${(await given.inProject(dir, film)).map((m) => `${m.src}${m.used ? '' : ' (not on the timeline)'}`).join(', ') || 'none'}`,
      brought.length ? `The person attached these to this message. They are copied into the project: ${brought.map((b) => `${b.src} (${b.facts})`).join(', ')}. Look at each before you answer.` : '', '</project>',
    ].filter(Boolean).join('\n');
    const system = agent.SYSTEM.replace('REACH', () => agent.REACH[far]).replace('ASKFIRST', agent.ASK[s.editorChatApply] || agent.ASK.small).replace('GRAPHICS', () => agent.GRAPHICS[s.graphicsMode] || agent.GRAPHICS.suggest).replace('STYLES', require('./caption-presets').PRESETS.map((p) => p.id).join('|')).replace('SOUNDS', () => Object.keys(ctx.sounds).join('|') || 'none here');
    const go = async (session, instead) => who.turn({ reach: far, keep: keptFrom(editor), box, system, session, model, signal, step, text: (t) => { mine.text = ownName(t); tell(); },
      message: instead || `${about}\n\n${session || !(meta.chat || []).length ? '' : `Said before in this chat:\n${remembered(meta.chat)}\n\n`}${message || 'I attached files. Look at them and say in a sentence or two what they are and what you could do with them here. Change nothing yet.'}` });
    let answer; reached = true;
    try { answer = await go(sessions[who.id]); } catch (e) { if (!e.gone || !sessions[who.id]) throw e; answer = await go(null); }
    // Cuts it made by hand in the timeline get the same check. Only when one is bad, and once, it is asked to look again.
    const bad = signal.aborted ? [] : await newProblems(editor, id, doc, ctx, measured, known).catch((e) => { console.error('clip editor cuts', e.message); return []; });
    if (bad.length) {
      const looked = step('Checking the cuts');
      const again = await go(answer.session, `A check of your cuts, from the app: ${listed(bad)}. Put right what the person did not ask for, by moving the edge to the end or start of the sentence or bringing the sound back. Leave what they asked for as it is. Then answer the person again as you would have, without a word about this check.`).catch((e) => { if (signal.aborted) throw e; console.error('clip editor cuts', e.message); return null; });
      looked(!!again);
      if (again?.text.trim()) answer = again;
    }
    const done = await settle(editor, id, before, did, mine.steps);
    const shown = step('Showing it on the timeline');
    await editor.livePlayed?.(id, signal);
    shown(true);
    editor.keep(id, { ...editor.meta(id), sessions: { ...sessions, [who.id]: answer.session } });
    return say(editor, id, mineSaid, { role: 'claude', by: who.id, text: ownName(answer.text.trim()) || 'Done.', ...done });
  } catch (e) {
    // What was changed before it stopped stays, and can be undone like any other.
    const done = before ? await settle(editor, id, before, [], mine.steps).catch(() => ({})) : {};
    const stopped = signal.aborted, limit = /limit|quota|429|overloaded/i.test(e.message);
    return say(editor, id, mineSaid, { role: 'claude', by: who.id, bad: !stopped, ...(reached ? {} : { unsent: true }), text: stopped ? 'Stopped.' : limit ? `Your ${who.name} plan says it's at its limit for now: ${e.message}` : ownName(e.message), ...(e.kind === 'connect' && !stopped ? { connect: true } : {}), ...done });
  } finally { clearTimeout(later); await box?.close().catch(() => {}); await unlock?.(); turn = null; await editor.live?.(id, false); editor.core.send('clip-editor', { id, over: true }); }
}

// The bad cuts on the timeline now that were not there before and that it wasn't told of.
async function newProblems(editor, id, was, ctx, files, told) {
  if (!Object.keys(files).length) return [];
  const { doc } = await load(editor, id), had = new Set(problems(editor, was, ctx, files).map((x) => x.key));
  if (cuts(was) === cuts(doc)) return [];
  return problems(editor, doc, ctx, files).filter((x) => !had.has(x.key) && !told.has(x.key));
}

// After an answer: captions follow a cut made by hand of the assistant, and everything it changed is one Undo.
async function settle(editor, id, before, did, steps) {
  const dir = editor.dir(id), card = path.join(dir, 'project.json');
  let own; try { own = JSON.parse(await fsp.readFile(card, 'utf8')).id === JSON.parse(before.card).id; } catch {}
  if (!own) await fsp.writeFile(card, before.card);
  const list = steps.map((x) => ({ text: x.text, ok: x.state !== 'failed' }));
  let after = await snapshot(dir, true);
  const { readFilmFile } = await editor.lib('film-doc'), was = readFilmFile(before.film).value, is = readFilmFile(after.film);
  if (!is.value) { await restore(dir, before); throw new Error(`The change left the timeline unreadable, so it was put back: ${is.problems[0]}`); }
  if (!did.length && after.film !== before.film && was?.tracks.some((t) => t.captions) && is.value.tracks.some((t) => t.captions) && cuts(was) !== cuts(is.value) && JSON.stringify(after.captions) === JSON.stringify(before.captions)) {
    await editor.captions(id, {}).catch((e) => console.error('clip editor captions after chat', e.message));
    after = await snapshot(dir, true);
  }
  const same = after.film === before.film && JSON.stringify([after.captions, after.files, after.look]) === JSON.stringify([before.captions, before.files, before.look]);
  if (same) return { steps: list };
  editor.undos.set(id, [...(editor.undos.get(id) || []).slice(-19), { before, after, at: Date.now() }]);
  editor.redos.delete(id);
  // One line for each thing it did: captions set three times are the last of them, and what it made by hand counts too.
  const hand = list.filter((x) => x.ok && /^(Made|Edited|Worked on|Put it on|Added something)/.test(x.text)).map((x) => x.text);
  const about = (c) => (/^Captions/.test(c) ? 'captions' : /^Motion graphic “.*?”/.exec(c)?.[0] || c), all = [...did, ...hand];
  const lines = all.filter((c, i) => !all.slice(i + 1).some((d) => about(d) === about(c)));
  return { steps: list, changes: lines.length > 1 ? lines.filter((c) => c !== 'Edited the timeline' || !did.length) : lines.length ? lines : ['Changed the timeline'] };
}

// Sign-ins and keys the app keeps, closed to the assistant's own file tools also when it may read the whole computer.
const keptFrom = (editor) => (editor.data ? [...['gpt.json', 'twitch-cookies.txt', 'settings.json', 'Cookies', 'gpt-agent/**', 'editor-home/key', 'editor-home/run.json', 'editor-home/providers.json'].map((f) => path.join(editor.data, f)), path.join(require('os').homedir(), '.codex/auth.json'), path.join(require('os').homedir(), '.claude/.credentials.json')].map((f) => (process.platform === 'win32' ? `/${f.replace(/\\/g, '/').replace(/^([A-Za-z]):/, (_, d) => d.toLowerCase())}` : f)) : []);

// The one picked for the chat in Settings, and how it is run.
function aiOf(editor) {
  const s = editor.core.settings, hooks = editor.assistant || {};
  if (s.aiChat === 'gpt') {
    let launch; // asked for again with every message: a ChatGPT sign-in lasts an hour
    return {
      id: 'gpt', name: 'GPT',
      status: async () => { const found = !editor.core.gptAgent && agent.findCodex(); launch = editor.core.gptAgent ? await editor.core.gptAgent.agentLaunch() : { ready: !!found, codexPath: found }; return launch; },
      turn: (o) => (hooks.gpt || agent.codexTurn)({ ...o, model: o.model || s.gptChatModel || undefined, launch }),
    };
  }
  return {
    id: 'claude', name: 'Claude',
    status: async () => { const a = await status(editor); return { ...a, ready: a.found && a.signedIn }; },
    turn: (o) => (hooks.claude || agent.claudeTurn)({ ...o, override: s.autoClaudePath, model: ['haiku', 'sonnet', 'opus'].includes(o.model) ? o.model : s.editorChatModel || 'sonnet' }),
  };
}

// Earlier chats of a project. A new one starts fresh: the assistant remembers nothing of the ones before.
const titled = (chat) => { const m = chat.find((x) => x.role === 'you'); return (m?.text || m?.files?.join(', ') || '').slice(0, 80) || 'Chat'; };
const chats = (editor, id) => (editor.meta(id).chats || []).map((c, n) => ({ n, title: titled(c.chat), at: c.at })).reverse();
function newChat(editor, id) {
  if (turn?.id === id) throw new Error('The assistant is still working.');
  const { chat = [], sessions, chats: old = [], ...meta } = editor.meta(id);
  editor.keep(id, { ...meta, chat: [], chats: [...old, ...(chat.length ? [{ chat, sessions, at: Date.now() }] : [])].slice(-20) });
  return [];
}
function openChat(editor, id, n) {
  const picked = (editor.meta(id).chats || [])[n];
  if (!picked) return editor.meta(id).chat || [];
  newChat(editor, id);
  const meta = editor.meta(id);
  editor.keep(id, { ...meta, chat: picked.chat, sessions: picked.sessions, chats: meta.chats.filter((c) => c.at !== picked.at) });
  return picked.chat;
}

// "Apply" or "No thanks" on a shown plan.
async function answerPlan(editor, id, yes) {
  const meta = editor.meta(id), m = (meta.chat || []).findLast((x) => x.actions);
  if (!m) return meta.chat || [];
  const { actions } = m;
  const done = yes ? await perform(editor, id, actions) : null;
  const now = editor.meta(id), same = now.chat.findLast((x) => x.actions);
  delete same.actions; delete same.plan;
  if (done) same.changes = done.changes; else same.dropped = true;
  editor.keep(id, now);
  return now.chat;
}

// How long the timeline is now.
async function length(editor, id) {
  const { doc, meta } = await load(editor, id);
  return A.duration(doc, context(editor, meta, editor.dir(id), {}).length);
}

// Every word on the timeline, for the words panel.
async function transcript(editor, id) {
  const { doc, meta } = await load(editor, id), words = await wordsByFile(editor, meta);
  const ctx = context(editor, meta, editor.dir(id), words);
  return { words: A.spoken(doc, ctx.length, ctx.wordsOf), length: A.duration(doc, ctx.length), end: A.endCard(doc)?.at, people: editor.colored(meta) };
}

// Somebody else says these words: [{ src, i }], who: 0 is the one who talks most.
async function fixWho(editor, id, list, who) {
  const meta = editor.meta(id), all = await wordsByFile(editor, meta);
  if (!Number.isInteger(who) || who < 0 || who > 4) return;
  for (const c of meta.clips) {
    const src = `assets/${c.name}.mp4`, mine = new Set(list.filter((x) => x.src === src).map((x) => x.i));
    if (mine.size && all[src]) editor.core.api.shortWords(c.id, all[src].map((w, i) => (mine.has(i) ? { ...w, who } : w)));
  }
  if (/<track /.test(await fsp.readFile(path.join(editor.dir(id), 'film.html'), 'utf8'))) await editor.captions(id);
}

// A typo put right: the word is changed where the clip's words are kept, and the captions written again.
async function fixWord(editor, id, src, i, text) {
  const meta = editor.meta(id), clip = meta.clips.find((c) => `assets/${c.name}.mp4` === src);
  const words = clip && (await wordsByFile(editor, meta))[src], next = String(text || '').trim().slice(0, 60);
  if (!words?.[i] || !next) return;
  words[i] = { ...words[i], w: next };
  editor.core.api.shortWords(clip.id, words);
  if (/<track /.test(await fsp.readFile(path.join(editor.dir(id), 'film.html'), 'utf8'))) await editor.captions(id);
}

// What cutting the quiet parts would take out, before anything is cut.
async function quiet(editor, id) {
  const { doc, meta } = await load(editor, id), words = await wordsByFile(editor, meta), ctx = context(editor, meta, editor.dir(id), words), S = editor.core.settings;
  ctx.words = A.spoken(doc, ctx.length, ctx.wordsOf);
  const length = A.duration(doc, ctx.length), heard = S.keepSounds === false ? null : onFilm(doc, ctx, await heardOf(editor, meta, words));
  return A.quietParts(ctx.words, Math.min(length, A.endCard(doc)?.at ?? length), S.silenceGap || 0.6, heard);
}

// For the Layout screen, before anything is changed.
async function layoutLook(editor, id) { const { dir, meta, doc } = await load(editor, id); return look(editor, { id, meta, dir, doc, length: context(editor, meta, dir, {}).length }, facecam(editor, meta)); }
async function reframePreview(editor, id, options) { const { dir, meta, doc } = await load(editor, id); return preview(editor, { meta, dir, doc, length: context(editor, meta, dir, {}).length }, options); }

module.exports = { layoutLook, reframePreview, saved, length, transcript, fixWord, fixWho, quiet, facecam, chat, now, stopChat, chats, newChat, openChat, answerPlan, perform, reshape, undo, arrow, handChanged, status, load };
