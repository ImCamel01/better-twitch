// Vertical videos: remembers each clip's edit, gets its captions, and renders the finished file.
// The text layer arrives as pictures drawn by the window (src/ui/short-draw.js), the same code the preview uses.
const fs = require('fs');
const fsp = fs.promises;
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { tools, run, graphFromFile } = require('./tools');
const { fileFor, factsOf, release } = require('./saves');
const { probe } = require('./cutter');
const { Speech } = require('./speech');
const { Sounds } = require('./sounds');
const { isOwn, goneText } = require('./library-query');
const M = require('./short-model');
const { hearing } = require('./hearing');
const cuts = require('./cuts');

const f3 = (x) => Number(x).toFixed(3);
const rect = (r) => `${r.w}:${r.h}:${r.x}:${r.y}`;

// A part that follows the person: the picture sized and slid along its keys. Times are the part's own, as it plays.
function following(edit, p, width, height, v, fps) {
  const [W, H] = M.dims(edit), keys = edit.follow, cuts = [p.a, ...keys.map((k) => k[0]).filter((t) => t > p.a && t < p.b), p.b], near = 0.0005;
  // `fps` shows a new shot up to half a picture early, so the camera has to jump that early too (its keys are 2 ms before the shot).
  const jump = (b) => f3(Math.max(0, (b + 0.002 - p.a) / p.speed - 0.5 / fps));
  const along = (pick) => {
    let out = f3(pick(M.placed(edit, p, width, height, p.a + near)));
    for (let i = 1; i < cuts.length; i++) {
      const [a, b] = [cuts[i - 1], cuts[i]], from = pick(M.placed(edit, p, width, height, a + near)), to = pick(M.placed(edit, p, width, height, b - near)), next = i < cuts.length - 1 ? pick(M.placed(edit, p, width, height, b + near)) : to;
      const s = (t) => f3((t - p.a) / p.speed), K = `clip((t-${s(a)})/${f3(Math.max(0.001, (b - a) / p.speed))},0,1)`, eased = keys.findLast((k) => k[0] <= a + near)?.[4] === 1;
      if (Math.abs(to - from) > 0.3) out += `+${f3(to - from)}*${eased ? `(${K}*${K}*(3-2*${K}))` : K}`;
      if (Math.abs(next - to) > 0.3) out += `+${f3(next - to)}*gte(t,${jump(b)})`;
    }
    return out.replaceAll('+-', '-');
  };
  const w = along((b) => b.w), h = along((b) => b.h), x = along((b) => b.x), y = along((b) => b.y), sized = /clip|gte/.test(w), blur = sized || Number(w) < W - 1 || Number(h) < H - 1;
  const scale = sized ? `scale=w='2*round((${w})/2)':h='2*round((${h})/2)':eval=frame:flags=bicubic` : `scale=${2 * Math.ceil(w / 2)}:${2 * Math.ceil(h / 2)}:flags=bicubic`;
  return { blur, picture: blur ? `${scale},setsar=1[${v}0]` : `${scale},crop=${W}:${H}:x='clip(-(${x}),0,iw-ow)':y='clip(-(${y}),0,ih-oh)',setsar=1,format=yuv420p[${v}]`, over: `overlay=x='${x}':y='${y}':eval=frame,format=yuv420p[${v}]` };
}

// A cut in the sound clicks unless both its sides are faded for a moment. Where a part goes straight on into the next there is no cut.
const soft = (p) => { const d = Math.min(cuts.FADE, p.len / 4); return `${p.fresh ? `,afade=t=in:d=${f3(d)}` : ''}${p.on ? '' : `,afade=t=out:st=${f3(p.len - d)}:d=${f3(d)}`}`; };

// One ffmpeg graph for the whole short. Input i is part i; the text layer comes last.
function graph(edit, tm, { width, height, sound, words, size = 1080 }) {
  const out = [], n = tm.parts.length, [W, H] = M.dims(edit);
  for (const p of tm.parts) {
    const v = `v${p.i}`, on = edit.follow && M.layoutOf(edit, p) === 'fill' ? following(edit, p, width, height, v, tm.fps) : null, { blur, items } = on ? { blur: on.blur, items: [null] } : M.boxes(edit, p, width, height), need = items.length + (blur ? 1 : 0);
    const taps = Array.from({ length: need }, (_, k) => `[${v}s${k}]`);
    out.push(`[${p.i}:v]setpts=PTS/${p.speed},fps=${tm.fps}:start_time=0,tpad=stop_mode=clone:stop_duration=1,trim=end_frame=${p.frames},setpts=PTS-STARTPTS${need > 1 ? `,split=${need}` : ''}${taps.join('')}`);
    const scaled = (it, k) => `${taps[k]}crop=${rect(it.src)},scale=${it.dst.w}:${it.dst.h}:flags=bicubic,setsar=1`;
    if (blur) {
      const s = M.boxes({ ...edit, layout: 'fill', follow: null, game: { x: 0.5, y: 0.5, zoom: 1 } }, { zoom: 1 }, width, height).items[0].src;
      out.push(`${taps[items.length]}crop=${rect(s)},scale=${W / 4}:${H / 4},gblur=sigma=10,lutyuv=y=(val-16)*0.62+16:u=(val-128)*0.62+128:v=(val-128)*0.62+128,scale=${W}:${H},setsar=1[${v}b]`);
    }
    const [one, two] = items;
    if (on) { out.push(`${taps[0]}${on.picture}`); if (blur) out.push(`[${v}b][${v}0]${on.over}`); }
    else if (blur) out.push(`${scaled(one, 0)}[${v}0]`, `[${v}b][${v}0]overlay=${one.dst.x}:${one.dst.y},format=yuv420p[${v}]`);
    else if (!two) out.push(`${scaled(one, 0)},format=yuv420p[${v}]`);
    else if (one.dst.h + two.dst.h === H) {
      out.push(`${scaled(one, 0)}[${v}0]`, `${scaled(two, 1)}[${v}1]`, `${one.dst.y < two.dst.y ? `[${v}0][${v}1]` : `[${v}1][${v}0]`}vstack,format=yuv420p[${v}]`);
    } else out.push(`${scaled(one, 0)}[${v}0]`, `${scaled(two, 1)}[${v}1]`, `[${v}0][${v}1]overlay=${two.dst.x}:${two.dst.y},format=yuv420p[${v}]`);
    if (sound) {
      const quiet = edit.audio.bleep === 'off' ? [] : words.filter((x) => M.bleeped(x) && x.t < p.b && x.t + x.d > p.a).map((x) => `between(t,${f3(x.t - p.a)},${f3(x.t + x.d - p.a)})`);
      const speed = []; for (let s = p.speed; s !== 1;) { const x = Math.min(2, Math.max(0.5, s)); speed.push(`atempo=${x}`); s /= x; }
      out.push(`[${p.i}:a]asetpts=PTS-STARTPTS,aresample=48000:async=1:first_pts=0,aformat=channel_layouts=stereo${quiet.length ? `,volume=0:enable='${quiet.join('+')}'` : ''}${speed.length ? `,${speed.join()}` : ''},apad,atrim=end=${f3(p.len)},asetpts=PTS-STARTPTS${soft(p)}[a${p.i}]`);
    }
  }
  const each = tm.parts.map((p) => `[v${p.i}]${sound ? `[a${p.i}]` : ''}`).join('');
  out.push(n > 1 ? `${each}concat=n=${n}:v=1:a=${sound ? 1 : 0}[base]${sound ? '[snd]' : ''}` : `[v0]null[base]${sound ? ';[a0]anull[snd]' : ''}`);
  // An end card is a picture that covers everything, over the last frame held still.
  const all = tm.frames + tm.tail, base = tm.tail ? 'held' : 'base';
  if (tm.tail) out.push(`[base]tpad=stop_mode=clone:stop=${tm.tail}[held]`);
  out.push(`[${n}:v]fps=${tm.fps},scale=out_color_matrix=bt709:out_range=tv,format=yuva420p[txt]`, `[${base}][txt]overlay=0:0:eof_action=repeat,trim=end_frame=${all}${size === 1080 ? '' : `,scale=${(W * size) / 1080}:-2:flags=bicubic`},format=yuv420p[v]`);
  if (sound) {
    const beeps = edit.audio.bleep !== 'bleep' ? [] : tm.parts.flatMap((p) => words.filter((x) => M.bleeped(x) && x.t < p.b && x.t + x.d > p.a).map((x) => `between(t,${f3(Math.max(p.at, M.toOut(tm, p, x.t)))},${f3(Math.min(p.at + p.len, M.toOut(tm, p, x.t + x.d)))})`));
    const level = `${edit.audio.level ? 'loudnorm=I=-14:TP=-1.5:LRA=11,aresample=48000' : 'anull'}${tm.tail ? `,apad,atrim=end=${f3(tm.all)}` : ''}`;
    if (beeps.length) out.push(`[snd]${level}[loud]`, `sine=f=1000:r=48000:d=${f3(tm.total)},volume='0.35*(${beeps.join('+')})':eval=frame,aformat=channel_layouts=stereo[beep]`, '[loud][beep]amix=inputs=2:duration=first:normalize=0[a]');
    else out.push(`[snd]${level}[a]`);
  }
  return out.join(';\n');
}

// Quality is the app-wide encodeQuality setting.
const HW = { small: '50', high: '70', max: '84' };
const SW = { small: '25', high: '18', max: '14' };

// texts: [{ file, frames }], pictures in order. Shows each for that many frames.
async function render({ file, edit, words, texts, out, dir, width, height, fps, sound, size, quality = 'high', onPercent = () => {}, signal }) {
  const tm = M.timing(edit, fps), list = path.join(dir, 'text.txt'), script = path.join(dir, 'graph.txt');
  // Pictures get a 1/1000 s clock, else ffmpeg rounds their times to 25 frames a second.
  await fsp.writeFile(list, `ffconcat version 1.0\n${[...texts, texts.at(-1)].map((t) => `file '${path.basename(t.file)}'\noption framerate 1000\nduration ${(t.frames / fps).toFixed(6)}\n`).join('')}`);
  await fsp.writeFile(script, graph(edit, tm, { width, height, sound, words, size }));
  const fromFile = await graphFromFile();
  const inputs = tm.parts.flatMap((p) => ['-ss', f3(p.a), '-t', f3(p.len * p.speed + 0.1), '-i', file]);
  const args = (codec) => ['-hide_banner', '-nostdin', '-y', '-progress', 'pipe:1', '-nostats', ...inputs, '-f', 'concat', '-safe', '0', '-i', list, fromFile, script,
    '-map', '[v]', ...(sound ? ['-map', '[a]', '-c:a', 'aac', '-b:a', '192k', '-ar', '48000'] : []), ...codec, '-r', String(fps), '-pix_fmt', 'yuv420p', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-color_range', 'tv',
    '-t', f3(tm.all), '-movflags', '+faststart', out];
  const onLine = (l) => { const m = /^out_time_us=(\d+)/.exec(l); if (m) onPercent(Math.min(99, (m[1] / 1e6 / tm.all) * 100)); };
  if (process.platform === 'darwin') {
    try { return await run(tools.ffmpeg, args(['-c:v', 'h264_videotoolbox', '-q:v', HW[quality] || HW.high, '-allow_sw', '1']), { onLine, signal }); } catch (e) { if (signal?.aborted) throw e; }
  }
  return run(tools.ffmpeg, args(['-c:v', 'libx264', '-preset', 'veryfast', '-crf', SW[quality] || SW.high]), { onLine, signal });
}

const fpsOf = (clip, want) => want || Math.min(60, Math.max(24, Math.round(clip.fps) || 60));

function shortsApi(core) {
  const db = core.library.db, jobs = new Map();
  db.exec('CREATE TABLE IF NOT EXISTS shorts (clip_id TEXT PRIMARY KEY REFERENCES clips(id) ON DELETE CASCADE, edit TEXT, words TEXT)');
  // Finished videos have their own record and folder, so they outlive the clip they came from.
  db.exec('CREATE TABLE IF NOT EXISTS verticals (id TEXT PRIMARY KEY, file TEXT NOT NULL, clip_id TEXT, title TEXT, login TEXT, channel TEXT, layout TEXT, at INTEGER, duration REAL, width INTEGER, height INTEGER, fps INTEGER, size INTEGER)');
  const idOf = (file) => `v${crypto.createHash('sha1').update(path.resolve(file)).digest('hex').slice(0, 20)}`;
  const addVertical = async (file, c, { layout, at }) => {
    const id = idOf(file), p = await probe(file);
    await run(tools.ffmpeg, ['-hide_banner', '-nostdin', '-y', '-ss', String(Math.min(1, p.duration / 3)), '-i', file, '-frames:v', '1', '-vf', 'scale=360:-2', '-q:v', '4', path.join(core.thumbDir, `${id}.jpg`)]).catch(() => {});
    db.prepare('INSERT OR REPLACE INTO verticals VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)').run(id, file, c.id, c.title, c.login || '', c.channel || '', layout, at, p.duration, p.width, p.height, p.fps, p.size);
    return id;
  };
  core.vertical = (id) => { const v = db.prepare('SELECT * FROM verticals WHERE id = ?').get(id); return v ? { ...v } : null; };
  core.isVertical = (file) => !!core.vertical(idOf(String(file)));
  // Verticals made before they had their own page are only listed on their clip.
  const adopt = async () => {
    for (const c of core.library.list()) for (const e of c.exports) if (!core.vertical(idOf(e.file)) && fs.existsSync(e.file)) await addVertical(e.file, c, { layout: e.layout, at: e.at || c.created_at }).catch((err) => console.error('vertical', err.message));
  };
  let adopted;

  const speech = new Speech(core.dataDir, (s) => core.send('speech', s));
  core.speech = speech;
  core.sounds = new Sounds(core, (s) => core.send('sounds', s));
  const history = () => ({ last: null, streamers: {}, saved: [], ...core.settings.shorts }); // looks used and named
  const prefs = () => { const p = M.prefsOf(core.settings); M.setSwears(p); return p; };
  const keep = (p) => { core.settings.shorts = { ...history(), ...p }; core.save(); };
  const row = (id) => db.prepare('SELECT * FROM shorts WHERE clip_id = ?').get(id);
  const need = (id) => { const c = core.library.get(id); if (!c) throw new Error('That clip is no longer in the library.'); if (!fs.existsSync(c.file)) throw new Error(goneText(c)); return c; };
  const put = (id, k, v) => db.prepare(`INSERT INTO shorts (clip_id, ${k}) VALUES (?, ?) ON CONFLICT(clip_id) DO UPDATE SET ${k} = excluded.${k}`).run(id, v == null ? null : JSON.stringify(v));

  const get = (id) => {
    const c = need(id), r = row(id), p = prefs(), h = history(), saved = r?.edit && JSON.parse(r.edit), look = (p.start === 'last' && (h.streamers[c.login] || h.last)) || p.look;
    const edit = M.tidy(saved || { ...look, title: c.hook || '', cam: core.settings.cams[c.login] }, c.duration);
    if (!saved && !edit.tag.text) edit.tag.text = isOwn(c) ? '' : `twitch.tv/${c.login || ''}`;
    const words = r?.words ? JSON.parse(r.words) : null;
    const { chat, ...clip } = c;
    return { clip, fps: fpsOf(c, p.fps), prefs: p, edit, fresh: !saved, words, ready: speech.ready };
  };

  const quiet = async (id, words = row(id)?.words && JSON.parse(row(id).words)) => {
    const sound = core.settings.keepSounds === false ? null : await hearing(need(id).file);
    return sound && cuts.quietRuns(sound, words || []);
  };

  return {
    verticals: async () => {
      await (adopted ??= adopt().catch((e) => { adopted = null; throw e; }));
      return db.prepare('SELECT v.*, c.id AS source FROM verticals v LEFT JOIN clips c ON c.id = v.clip_id ORDER BY v.at DESC').all().map((v) => ({ ...v, folder: path.dirname(v.file), missing: !fs.existsSync(v.file) }));
    },
    // The file goes to the system trash; the clip it was made from stays.
    verticalDelete: async (id) => {
      const v = core.vertical(id);
      if (!v) return;
      if (fs.existsSync(v.file)) await core.trash(v.file);
      const c = v.clip_id && core.library.get(v.clip_id);
      if (c) core.library.update([c.id], { exports: c.exports.filter((e) => e.file !== v.file) });
      db.prepare('DELETE FROM verticals WHERE id = ?').run(id);
      await fsp.rm(path.join(core.thumbDir, `${id}.jpg`), { force: true });
      core.send('library', {});
    },
    shortGet: async (id) => {
      const s = get(id);
      if (s.fresh && s.prefs.autoCut && s.words?.length) s.edit.parts = M.tighten(s.edit.parts, s.words, s.prefs.gap, 0.15, await quiet(id, s.words));
      return s;
    },
    // Where nothing at all is heard, for cutting silence: [[from, to]], or null to go by the words alone.
    shortQuiet: (id) => quiet(id),
    shortSave: (id, edit) => { put(id, 'edit', M.tidy(edit, need(id).duration)); },
    shortDrafts: () => db.prepare('SELECT c.id, c.title, c.channel, c.duration FROM shorts s JOIN clips c ON c.id = s.clip_id WHERE s.edit IS NOT NULL').all(),
    shortWords: (id, words) => { need(id); put(id, 'words', words && words.map(({ t, d, w, bleep, key }) => ({ t: Number(t), d: Number(d), w: String(w), ...(bleep === undefined ? {} : { bleep: !!bleep }), ...(key === undefined ? {} : { key: !!key }) }))); },
    // Listens to the clip and saves its words. The first call downloads the speech model.
    shortListen: async (id, { signal } = {}) => {
      const c = need(id);
      return core.withTmp(async (tmp) => {
        const words = await speech.listen(c.file, { tmp, signal, onPercent: (percent) => core.send('short-listen', { id, percent }) });
        if (core.library.get(id)) put(id, 'words', words);
        return words;
      });
    },
    shortWords: (id, words) => { need(id); put(id, 'words', words); },
    shortPrefs: history,
    shortLook: (name, look) => { const saved = history().saved.filter((x) => x.name !== name); keep({ saved: look ? [...saved, { name: String(name).slice(0, 60), look: M.lookOf(look) }] : saved }); return history(); },
    shortCam: (login, cam) => { cam = M.tidyCam(cam); if (!login || !cam) return; core.settings.cams = { ...core.settings.cams, [login]: cam }; core.save(); },

    // A render: begin, send every text picture, then render.
    shortBegin: async () => { const job = crypto.randomUUID(); jobs.set(job, { dir: await fsp.mkdtemp(path.join(os.tmpdir(), 'harvest-short-')), abort: new AbortController() }); return job; },
    shortText: async (job, n, bytes) => { const j = jobs.get(job); if (!j) throw new Error('Stopped.'); if (!Number.isInteger(n)) throw new Error('Bad picture number.'); await fsp.writeFile(path.join(j.dir, `${n}.png`), bytes); },
    shortCancel: async (job) => { const j = jobs.get(job); if (!j) return; j.abort.abort(); if (!j.busy) { jobs.delete(job); await fsp.rm(j.dir, { recursive: true, force: true }); } },
    // texts: [[picture number, frames]]
    shortRender: async ({ job, id, edit, words, texts, title }) => {
      const j = jobs.get(job), c = need(id);
      if (!j) throw new Error('Stopped.');
      j.busy = true;
      edit = M.tidy(edit, c.duration);
      const file = await fileFor(core, 'vertical', { ...factsOf(c), title: title || c.title }), part = path.join(path.dirname(file), `.${job}.mp4`), p = prefs();
      try {
        const { stderr } = await run(tools.ffmpeg, ['-hide_banner', '-i', c.file], { okCodes: [0, 1] });
        await render({ file: c.file, edit, words: words || [], texts: texts.map(([n, frames]) => ({ file: path.join(j.dir, `${n}.png`), frames })), out: part, dir: j.dir, width: c.width, height: c.height, fps: fpsOf(c, p.fps), size: p.size, quality: p.quality,
          sound: /Stream #.*Audio:/.test(stderr), signal: j.abort.signal, onPercent: (percent) => core.send('short', { job, id, percent }) });
        await fsp.rename(part, file);
        const now = core.library.get(id), vertical = await addVertical(file, title ? { ...c, title } : c, { layout: edit.layout, at: Date.now() });
        if (now) core.library.update([id], { exports: [...now.exports.filter((e) => fs.existsSync(e.file)), { file, layout: edit.layout, at: Date.now() }] });
        const look = M.lookOf(edit);
        // A brand's look is the brand's, not this streamer's.
        if (!edit.brand) keep({ last: { ...look, tag: { ...look.tag, text: '' } }, streamers: c.login ? { ...history().streamers, [c.login]: look } : history().streamers });
        core.send('library', {});
        return { file, id: vertical };
      } catch (e) { throw j.abort.signal.aborted ? new Error('Stopped.') : e; } finally { release(file); jobs.delete(job); await fsp.rm(part, { force: true }).catch(() => {}); await fsp.rm(j.dir, { recursive: true, force: true }).catch(() => {}); }
    },
  };
}

module.exports = { shortsApi, render, graph, soft };
