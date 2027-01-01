// Edits from before 0.9, in their own older screen: keeps each one, and renders it into a new clip in the library. Each is a
// project like the others (projects.js), with what it is in edit.json. The edits table is only read for one not moved yet.
// Text arrives as pictures drawn by the window (src/ui/editor-draw.js), the same code the preview uses.
const fs = require('fs');
const fsp = fs.promises;
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { tools, run, graphFromFile } = require('./tools');
const { fileFor, factsOf, release } = require('./saves');
const { clean } = require('./names');
const E = require('./editor-model');
const { soft } = require('./shorts');
const { left } = require('./projects-move');

const f3 = (x) => Number(x).toFixed(3);
const HW = { small: '50', high: '70', max: '84' };
const SW = { small: '25', high: '18', max: '14' };

// inputs: one per piece, then the music, then the text pictures. sound: per piece, whether its file has any.
function graph(doc, tm, { clips, sound, width, height, text }) {
  const out = [], n = tm.parts.length, total = f3(tm.total);
  for (const p of tm.parts) {
    const c = clips[p.clip], r = E.crop(p, c.width || width, c.height || height);
    out.push(`[${p.i}:v]setpts=(PTS-STARTPTS)/${p.speed},fps=${tm.fps},tpad=stop_mode=clone:stop_duration=1,trim=end_frame=${p.frames},setpts=PTS-STARTPTS${p.zoom > 1 ? `,crop=${r.w}:${r.h}:${r.x}:${r.y}` : ''},scale=${width}:${height}:force_original_aspect_ratio=decrease:flags=bicubic,pad=${width}:${height}:(ow-iw)/2:(oh-ih)/2,setsar=1,format=yuv420p[v${p.i}]`);
    const speed = []; for (let s = p.speed; s !== 1;) { const x = Math.min(2, Math.max(0.5, s)); speed.push(`atempo=${x}`); s /= x; }
    out.push(sound[p.i] ? `[${p.i}:a]asetpts=PTS-STARTPTS,aresample=48000:async=1:first_pts=0,aformat=channel_layouts=stereo,volume=${p.volume}${speed.length ? `,${speed.join()}` : ''},apad,atrim=end=${f3(p.len)},asetpts=PTS-STARTPTS${soft(p)}[a${p.i}]`
      : `anullsrc=r=48000:cl=stereo,atrim=end=${f3(p.len)},asetpts=PTS-STARTPTS[a${p.i}]`);
  }
  out.push(`${tm.parts.map((p) => `[v${p.i}][a${p.i}]`).join('')}concat=n=${n}:v=1:a=1[base][snd]`);
  const fade = Math.min(doc.fade, tm.total / 2);
  let at = n, sing = 'snd';
  if (doc.music) {
    out.push(`[${at++}:a]aresample=48000,aformat=channel_layouts=stereo,volume=${doc.music.volume},atrim=end=${total},afade=t=out:st=${f3(Math.max(0, tm.total - 1.5))}:d=1.5[mus]`, '[snd][mus]amix=inputs=2:duration=first:normalize=0[mix]');
    sing = 'mix';
  }
  if (text) out.push(`[${at}:v]fps=${tm.fps},scale=out_color_matrix=bt709:out_range=tv,format=yuva420p[txt]`, `[base][txt]overlay=0:0:eof_action=repeat,trim=end_frame=${tm.frames}[over]`);
  out.push(`[${text ? 'over' : 'base'}]${fade ? `fade=t=in:st=0:d=${f3(fade)},fade=t=out:st=${f3(tm.total - fade)}:d=${f3(fade)},` : ''}format=yuv420p[v]`);
  const tail = [doc.level && 'loudnorm=I=-14:TP=-1.5:LRA=11,aresample=48000', fade && `afade=t=in:st=0:d=${f3(fade)},afade=t=out:st=${f3(tm.total - fade)}:d=${f3(fade)}`].filter(Boolean);
  out.push(`[${sing}]${tail.join(',') || 'anull'}[a]`);
  return out.join(';\n');
}

const hasSound = async (file) => /Stream #.*Audio:/.test((await run(tools.ffmpeg, ['-hide_banner', '-i', file], { okCodes: [0, 1] })).stderr);

// texts: [{ file, frames }] in order, or none.
async function render({ doc, clips, texts, out, dir, width, height, fps, quality = 'high', onPercent = () => {}, signal }) {
  const tm = E.timing(doc, fps), script = path.join(dir, 'graph.txt'), list = path.join(dir, 'text.txt');
  const sound = await Promise.all(tm.parts.map((p) => hasSound(clips[p.clip].file)));
  const inputs = tm.parts.flatMap((p) => ['-ss', f3(p.a), '-t', f3(p.len * p.speed + 0.1), '-i', clips[p.clip].file]);
  if (doc.music) inputs.push('-stream_loop', '-1', '-i', doc.music.file);
  if (texts.length) {
    await fsp.writeFile(list, `ffconcat version 1.0\n${[...texts, texts.at(-1)].map((t) => `file '${path.basename(t.file)}'\noption framerate 1000\nduration ${(t.frames / fps).toFixed(6)}\n`).join('')}`);
    inputs.push('-f', 'concat', '-safe', '0', '-i', list);
  }
  await fsp.writeFile(script, graph(doc, tm, { clips, sound, width, height, text: !!texts.length }));
  const fromFile = await graphFromFile();
  const args = (codec) => ['-hide_banner', '-nostdin', '-y', '-progress', 'pipe:1', '-nostats', ...inputs, fromFile, script, '-map', '[v]', '-map', '[a]', '-c:a', 'aac', '-b:a', '192k', '-ar', '48000', ...codec,
    '-r', String(fps), '-pix_fmt', 'yuv420p', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-color_range', 'tv', '-t', f3(tm.total), '-movflags', '+faststart', out];
  const onLine = (l) => { const m = /^out_time_us=(\d+)/.exec(l); if (m) onPercent(Math.min(99, (m[1] / 1e6 / tm.total) * 100)); };
  if (process.platform === 'darwin') {
    try { return await run(tools.ffmpeg, args(['-c:v', 'h264_videotoolbox', '-q:v', HW[quality] || HW.high, '-allow_sw', '1']), { onLine, signal }); } catch (e) { if (signal?.aborted) throw e; }
  }
  return run(tools.ffmpeg, args(['-c:v', 'libx264', '-preset', 'veryfast', '-crf', SW[quality] || SW.high]), { onLine, signal });
}

function editorApi(core) {
  const db = core.library.db, jobs = new Map(), picked = new Set();
  db.exec('CREATE TABLE IF NOT EXISTS edits (id TEXT PRIMARY KEY, name TEXT, doc TEXT, updated INTEGER)');
  const inTable = (id) => db.prepare('SELECT * FROM edits WHERE id = ?').get(id);
  const project = (id) => { try { const m = core.projects.meta(id); return m.older ? m : null; } catch { return null; } };
  const docFile = (id) => path.join(core.projects.dir(id), 'edit.json');
  const row = (id) => {
    const m = project(id);
    if (!m) return inTable(id);
    return { id, name: m.name, updated: m.updated, doc: JSON.stringify({ ...JSON.parse(fs.readFileSync(docFile(id), 'utf8')), name: m.name }) };
  };
  const read = (id) => { const r = row(id); if (!r) throw new Error('That edit is gone.'); return JSON.parse(r.doc); };
  const clipOf = (id) => { const c = core.library.get(id); if (!c || !fs.existsSync(c.file)) return null; const { chat, ...clip } = c; return clip; };
  const heard = (id) => { try { const r = db.prepare('SELECT words FROM shorts WHERE clip_id = ?').get(id); return r?.words ? JSON.parse(r.words) : null; } catch { return null; } };
  const gather = (ids) => {
    const clips = {}, words = {};
    for (const id of new Set(ids)) { const c = clipOf(id); if (c) { clips[id] = c; words[id] = heard(id); } }
    return { clips, words };
  };
  const durations = (clips) => Object.fromEntries(Object.values(clips).map((c) => [c.id, c.duration]));
  const put = (id, doc) => {
    const m = project(id);
    if (!m) return void toTable(id, doc);
    const file = docFile(id);
    fs.writeFileSync(`${file}.part`, JSON.stringify(doc)); fs.renameSync(`${file}.part`, file);
    core.projects.keep(id, { ...m, name: doc.name, ...(doc.name !== m.name ? { refolder: true } : {}), clips: [...new Set(doc.pieces.map((p) => p.clip))].map((c) => ({ id: c, title: core.library.get(c)?.title || m.clips.find((x) => x.id === c)?.title || 'A clip' })) });
  };
  const toTable = (id, doc) => db.prepare('INSERT INTO edits VALUES (?, ?, ?, ?) ON CONFLICT(id) DO UPDATE SET name = excluded.name, doc = excluded.doc, updated = excluded.updated').run(id, doc.name, JSON.stringify(doc), Date.now());

  core.editMusic = (id) => { try { return read(id).music?.file; } catch { return null; } };
  core.musicPicked = (file) => picked.add(file);

  return {
    // The ones that could not be moved to the Projects folder yet. The rest are in clipEditorList.
    editLeft: async () => {
      await core.projects.ready;
      const moved = left(core.projects, db).done.edits;
      return db.prepare('SELECT * FROM edits ORDER BY updated DESC').all().filter((r) => !moved[r.id]).map((r) => ({ id: r.id, name: r.name, updated: r.updated, thumb: JSON.parse(r.doc).pieces[0]?.clip || null }));
    },
    editOpen: async (id) => {
      await core.projects.ready;
      const saved = read(id), all = gather(saved.pieces.map((p) => p.clip)), doc = E.tidy(saved, durations(all.clips));
      return { id, doc, ...all, missing: saved.pieces.length - doc.pieces.length, lost: (project(id)?.clips || []).filter((c) => !all.clips[c.id]).map((c) => ({ id: c.id, title: c.title, file: core.library.get(c.id)?.file || null })) };
    },
    // Clips being added to an open edit.
    editClips: (ids) => gather(ids),
    editSave: (id, doc) => {
      const before = row(id);
      if (!before) return;
      const { clips } = gather((doc.pieces || []).map((p) => p.clip)), next = E.tidy(doc, durations(clips));
      // Music can only be a file the person chose in the system's own file window.
      if (next.music && !picked.has(next.music.file) && JSON.parse(before.doc).music?.file !== next.music.file) next.music = null;
      put(id, next);
    },

    editBegin: async () => { const job = crypto.randomUUID(); jobs.set(job, { dir: await fsp.mkdtemp(path.join(os.tmpdir(), 'harvest-edit-')), abort: new AbortController() }); return job; },
    editText: async (job, n, bytes) => { const j = jobs.get(job); if (!j) throw new Error('Stopped.'); if (!Number.isInteger(n)) throw new Error('Bad picture number.'); await fsp.writeFile(path.join(j.dir, `${n}.png`), bytes); },
    editCancel: async (job) => { const j = jobs.get(job); if (!j) return; j.abort.abort(); if (!j.busy) { jobs.delete(job); await fsp.rm(j.dir, { recursive: true, force: true }); } },
    // clean leaves text and captions out, for a video that gets its own in the vertical window.
    editRender: async ({ job, id, texts = [] }) => {
      const j = jobs.get(job);
      if (!j) throw new Error('Stopped.');
      j.busy = true;
      let file, part;
      try {
        const saved = read(id), { clips } = gather(saved.pieces.map((p) => p.clip)), doc = E.tidy(saved, durations(clips));
        if (doc.pieces.length < saved.pieces.length) throw new Error("One of the clips in this edit is gone. Open the edit again to see what's left.");
        if (!doc.pieces.length) throw new Error('There is nothing in this edit yet.');
        if (doc.music && !fs.existsSync(doc.music.file)) throw new Error(`The music file "${doc.music.name}" was moved or deleted. Pick it again.`);
        const first = clips[doc.pieces[0].clip], { width, height, fps } = E.frame(first, core.settings), title = clean(doc.name, 100) || first.title;
        file = await fileFor(core, 'clip', { ...factsOf(first), title });
        part = path.join(path.dirname(file), `.${job}.mp4`);
        await render({ doc, clips, texts: texts.map(([n, frames]) => ({ file: path.join(j.dir, `${n}.png`), frames })), out: part, dir: j.dir, width, height, fps, quality: core.settings.encodeQuality, signal: j.abort.signal, onPercent: (percent) => core.send('edit', { job, percent }) });
        await fsp.rename(part, file);
        const { login, channel, stream_key, stream_title, stream_at, game, start_ms, hook } = first;
        const made = await core.finishClip(file, { title, login, channel, stream_key, stream_title, stream_at, game, start_ms, hook, source: 'edit', source_ref: id, status: 'ready', tags: ['edited'] });
        const { chat, ...clip } = made;
        return clip;
      } catch (e) { throw j.abort.signal.aborted ? new Error('Stopped.') : e; } finally { release(file); jobs.delete(job); if (part) await fsp.rm(part, { force: true }).catch(() => {}); await fsp.rm(j.dir, { recursive: true, force: true }).catch(() => {}); }
    },
  };
}

module.exports = { editorApi, render, graph };
