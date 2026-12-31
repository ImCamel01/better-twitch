// The Clip Editor's chat, and this app's own changes to a timeline: a list of actions that editor-actions.js checks and puts in
// film.html. The chat itself is an assistant that works in the project's folder (editor-agent.js) and can use those too.
const fs = require('fs');
const fsp = fs.promises;
const path = require('path');
const claude = require('./auto-claude');
const A = require('./editor-actions');
const { facesFor, fontOf } = require('./card-look');
const E = require('./editor-effects');
const { tools, run } = require('./tools');
const agent = require('./editor-agent');
const { clean } = require('./names');
const { ownName } = require('./own-name');

const SOUNDS = ['whoosh-short', 'whoosh-swing', 'boom-trailer', 'boom-metal', 'boing', 'sad-trombone', 'bell-ding', 'ding-ding', 'applause', 'click', 'drop', 'pluck', 'glitch-short', 'camera-shutter', 'error', 'confirm', 'question', 'idea', 'message', 'riser-noise', 'heartbeat'];

const WORKING = 'The assistant is still editing. Stop it first, or wait for it.';

async function load(editor, id) {
  E.use(await editor.lib('clip-motion'), await editor.lib('speed-curve'));
  const dir = editor.dir(id), meta = editor.meta(id), text = await fsp.readFile(path.join(dir, 'film.html'), 'utf8');
  const { readFilmFile, filmHtml } = await editor.lib('film-doc');
  const read = readFilmFile(text);
  if (!read.value) throw new Error(`The timeline couldn't be read: ${read.problems[0]}`);
  return { dir, meta, text, doc: read.value, write: (doc) => fsp.writeFile(path.join(dir, 'film.html'), filmHtml(doc, text)) };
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

function catalog(editor) {
  const root = path.join(editor.runtime, 'library-mirror/community/v1'), found = {};
  try {
    for (const item of JSON.parse(fs.readFileSync(path.join(root, 'catalog.json'), 'utf8')).items) {
      const name = item.id.replace('sound/', '');
      const file = item.id.startsWith('sound/') && SOUNDS.includes(name) && Object.entries(item.files).find(([f]) => f.endsWith('.m4a'));
      if (file) found[name] = { blob: path.join(root, 'blobs', file[1].sha256), len: item.durationMs / 1000 };
    }
  } catch {}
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

async function followPaths(editor, id, meta, dir, spans, stage) {
  if (!editor.core.follow) throw new Error("Following the person doesn't work here.");
  const out = {};
  for (const c of meta.clips) {
    const src = `assets/${c.name}.mp4`;
    if (spans[src]) out[src] = await editor.core.follow({ file: path.join(dir, src), id: c.id, spans: spans[src], width: c.width, height: c.height, pace: editor.core.settings.followPace, view: stage.w > stage.h ? undefined : stage.w / stage.h, onPercent: (p) => editor.core.send('clip-editor', { id, following: p }) });
  }
  return out;
}

// Changes the timeline. Returns the lines that say what changed; the state before is kept for undo.
// quiet: part of an answer, whose Undo covers it.
async function perform(editor, id, actions, { quiet = false } = {}) {
  if (!quiet && turn?.id === id) throw new Error(WORKING);
  const { dir, meta, text, doc, write } = await load(editor, id);
  const before = await snapshot(dir);
  const needsWords = actions.some((a) => ['cut_silence', 'captions'].includes(a.type) || a.name === 'swears');
  const words = needsWords || doc.tracks.some((t) => t.captions) ? await wordsByFile(editor, meta) : {};
  // A bleep looks at the words when they are known; it doesn't wait for a clip to be listened to.
  if (!needsWords && actions.some((a) => a.type === 'bleep')) for (const c of meta.clips) words[`assets/${c.name}.mp4`] ||= await saved(editor, c.id) || [];
  const ctx = context(editor, meta, dir, words);
  ctx.words = A.spoken(doc, ctx.length, ctx.wordsOf);
  // The person is found on this computer, in the stretches that are on the timeline.
  if (actions.some((a) => a.type === 'follow' && a.on !== false && !a.paths)) {
    const paths = await followPaths(editor, id, meta, dir, A.followSpans(doc, ctx.length), doc.stage);
    actions = actions.map((a) => (a.type === 'follow' && a.on !== false && !a.paths ? { ...a, paths } : a));
  }
  const had = doc.tracks.some((t) => t.captions);
  if (actions.some((a) => a.name === 'loud')) ctx.loud = Object.fromEntries(Object.entries(await levels(editor, dir, meta, 0.25, 2000)).map(([src, db]) => [src, E.peaks(db, 0.25)]));
  if (actions.some((a) => a.type === 'bleep' || a.name === 'swears')) ctx.levels = await levels(editor, dir, meta, 0.01, 16000);
  // The Memes panel puts things where the playhead is.
  if (actions.some((a) => a.at === 'playhead')) { const at = await editor.playhead(); actions = actions.map((a) => (a.at === 'playhead' ? { ...a, at } : a)); }
  // The facecam box marked once for this streamer is what a layout uses when none is given.
  const known = facecam(editor, meta);
  const result = A.apply(doc, actions.map((a) => (a.type === 'frame' && !a.cam ? { ...a, cam: known } : a)), ctx);
  if (!result.changes.length) return { changes: [], notes: result.notes };
  // Something was done by hand while the clip was listened to: worked out again on the timeline as it is now.
  if (await fsp.readFile(path.join(dir, 'film.html'), 'utf8') !== text) return perform(editor, id, actions, { quiet });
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
function wordsText(spoken) {
  const lines = [];
  for (const w of spoken) {
    const last = lines.at(-1);
    if (last && last.words.length < 10 && w.t - last.end < 0.6) { last.words.push(w); last.end = w.t + w.d; } else lines.push({ words: [w], end: w.t + w.d });
  }
  return `Seconds on the timeline, then the word said.\n${lines.map((l) => l.words.map((w) => `${w.t.toFixed(2)} ${w.w}`).join('  ')).join('\n') || '(no talking heard)'}\n`;
}
// Which stretch of which file plays when: captions follow it.
const cuts = (doc) => JSON.stringify(A.clipsOf(doc).map((c) => [c.src, c.at, c.time, c.speed, c.reverse]));

const remembered = (chat) => chat.slice(-6).map((m) => `${m.role === 'you' ? 'Person' : 'You'}: ${m.text}${m.changes ? ` [${m.changes.join('; ')}${m.undone ? '; then undone' : ''}]` : ''}`).join('\n').slice(-2000);

const say = (editor, id, ...messages) => { const meta = editor.meta(id); for (const m of meta.chat || []) if (m.actions) { delete m.actions; m.dropped = true; } meta.chat = [...(meta.chat || []), ...messages].slice(-40); editor.keep(id, meta); return meta.chat; };

async function status(editor) {
  return (editor.claude.status || claude.status)(editor.core.settings.autoClaudePath);
}

// The answer being worked on: { id, text, steps: [{ text, state }], stop }. One at a time, whichever project it is for.
let turn = null;
const now = (id) => (turn && turn.id === id ? { asked: turn.asked, text: turn.text, steps: turn.steps } : null);
const stopChat = (id) => { if (turn && (!id || turn.id === id)) turn.control.abort(); };

// Files given with a message are copied into the project; the person's own stay where they are.
async function bringFiles(dir, files) {
  const out = [];
  for (const f of files.slice(0, 10)) {
    const ext = path.extname(f.name || f.path || '').toLowerCase().replace(/[^.\w]/g, '') || '.png';
    const base = clean(path.basename(f.name || f.path, path.extname(f.name || f.path))).replace(/\s+/g, '-').slice(0, 50) || 'file';
    let name = base + ext; for (let n = 2; fs.existsSync(path.join(dir, 'assets', name)); n++) name = `${base}-${n}${ext}`;
    const to = path.join(dir, 'assets', name);
    if (f.data) await fsp.writeFile(to, Buffer.from(String(f.data).split(',').pop(), 'base64')); else await fsp.copyFile(f.path, to, fs.constants.COPYFILE_FICLONE);
    out.push(`assets/${name}`);
  }
  return out;
}

// model: for the one that is picked. files: [{ path, name }] or [{ name, data }]. picked: what the message is about.
async function chat(editor, id, message, { model, files = [], picked = [] } = {}) {
  message = String(message || '').trim().slice(0, 8000);
  if (!message) return editor.meta(id).chat || [];
  if (turn) throw new Error('The assistant is still working. Stop it first, or wait for it.');
  const s = editor.core.settings, who = aiOf(editor), account = await who.status();
  if (!account.ready) return [...(editor.meta(id).chat || []), { role: 'you', text: message }, { role: 'claude', text: `${who.name} is not connected yet.`, connect: true }];
  const mine = turn = { id, asked: message, text: '', steps: [], control: new AbortController() }, { signal } = mine.control;
  let sent = 0, later;
  const tell = () => { if (later) return; later = setTimeout(() => { later = null; sent = Date.now(); if (turn === mine) editor.core.send('clip-editor', { id, turn: { asked: mine.asked, text: mine.text, steps: mine.steps } }); }, Math.max(0, 80 - (Date.now() - sent))); };
  const step = (text) => {
    if (!text) return () => {};
    const last = mine.steps.at(-1), it = last?.text === text && last.state !== 'failed' ? last : { text, state: 'now' };
    if (it !== last) mine.steps.push(it); else it.state = 'now';
    mine.text = ''; tell();
    return (ok) => { it.state = ok ? 'done' : 'failed'; tell(); };
  };
  let box, before;
  try {
    await editor.live?.(id, true);
    const listened = step('Listening to your clip');
    const { dir, meta, doc } = await load(editor, id);
    const ctx = context(editor, meta, dir, await wordsByFile(editor, meta));
    mine.steps.pop(); listened(true);
    if (signal.aborted) throw new Error('Stopped.');
    if (!await agent.ownBodies(dir) && who.id === 'gpt') throw new Error("This disk can't keep your original safe while GPT works. Use Claude for this project.");
    before = await snapshot(dir, true);
    const brought = await bringFiles(dir, files);
    const did = [];
    box = await agent.openBox(editor, id, { signal, words: wordsText(A.spoken(doc, ctx.length, ctx.wordsOf)), perform: async (actions) => {
      const r = await perform(editor, id, Array.isArray(actions) ? actions : [actions], { quiet: true });
      for (const c of r.changes) step(c)(true);
      did.push(...r.changes);
      return r;
    } });
    const at = await editor.playhead?.() ?? 0, sessions = meta.sessions || {};
    const about = [
      `<project>\n${describe(doc, ctx, meta)}\nThe playhead is at ${Number(at).toFixed(2)} s.`,
      picked.length ? `The person points at: ${picked.map((p) => `${p.name}${p.link ? ` (${p.link})` : ''}${p.facts ? `: ${p.facts}` : ''}`).join('; ').slice(0, 2000)}` : '',
      brought.length ? `Files given with this message, copied into the project: ${brought.join(', ')}` : '', '</project>',
    ].filter(Boolean).join('\n');
    const system = agent.SYSTEM.replace('ASKFIRST', agent.ASK[s.editorChatApply] || agent.ASK.small).replace('STYLES', require('./caption-presets').PRESETS.map((p) => p.id).join('|')).replace('SOUNDS', Object.keys(ctx.sounds).join('|') || 'none here');
    const go = async (session) => who.turn({ box, system, session, model, signal, step, text: (t) => { mine.text = ownName(t); tell(); },
      message: `${about}\n\n${session || !(meta.chat || []).length ? '' : `Said before in this chat:\n${remembered(meta.chat)}\n\n`}${message}` });
    let answer;
    try { answer = await go(sessions[who.id]); } catch (e) { if (!e.gone || !sessions[who.id]) throw e; answer = await go(null); }
    const done = await settle(editor, id, before, did, mine.steps);
    const shown = step('Showing it on the timeline');
    await editor.livePlayed?.(id, signal);
    shown(true);
    editor.keep(id, { ...editor.meta(id), sessions: { ...sessions, [who.id]: answer.session } });
    return say(editor, id, { role: 'you', text: message }, { role: 'claude', by: who.id, text: ownName(answer.text.trim()) || 'Done.', ...done });
  } catch (e) {
    // What was changed before it stopped stays, and can be undone like any other.
    const done = before ? await settle(editor, id, before, [], mine.steps).catch(() => ({})) : {};
    const stopped = signal.aborted, limit = /limit|quota|429|overloaded/i.test(e.message);
    return say(editor, id, { role: 'you', text: message }, { role: 'claude', by: who.id, bad: !stopped, text: stopped ? 'Stopped.' : limit ? `Your ${who.name} plan says it's at its limit for now: ${e.message}` : ownName(e.message), ...done });
  } finally { clearTimeout(later); await box?.close().catch(() => {}); turn = null; await editor.live?.(id, false); editor.core.send('clip-editor', { id, over: true }); }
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
  const hand = list.filter((x) => x.ok && /^(Made|Edited|Worked on)/.test(x.text)).map((x) => x.text);
  const about = (c) => (/^Captions/.test(c) ? 'captions' : c), all = [...did, ...hand];
  const lines = all.filter((c, i) => !all.slice(i + 1).some((d) => about(d) === about(c)));
  return { steps: list, changes: lines.length > 1 ? lines.filter((c) => c !== 'Edited the timeline' || !did.length) : lines.length ? lines : ['Changed the timeline'] };
}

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
const titled = (chat) => chat.find((m) => m.role === 'you')?.text.slice(0, 80) || 'Chat';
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
  return { words: A.spoken(doc, ctx.length, ctx.wordsOf), length: A.duration(doc, ctx.length), end: A.endCard(doc)?.at };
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
  const { words, length, end } = await transcript(editor, id);
  return A.silences(words, Math.min(length, end ?? length), editor.core.settings.silenceGap || 0.6);
}

module.exports = { saved, length, transcript, fixWord, quiet, facecam, chat, now, stopChat, chats, newChat, openChat, answerPlan, perform, reshape, undo, arrow, handChanged, status, load };
