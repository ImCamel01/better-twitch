// Two things the app can hear in a clip beside its words, both on this computer and both off until asked for:
// who is talking (pyannote segmentation, MIT, with 3D-Speaker's CAM++ voice prints, Apache 2.0), and the voices without the game
// behind them (DPDFNet by Ceva, Apache 2.0). Run by sherpa-onnx, each in its own process. Every model is downloaded once.
const fs = require('fs');
const fsp = fs.promises;
const path = require('path');
const crypto = require('crypto');
const { fork } = require('child_process');
const { tools, run } = require('./tools');
const { Model } = require('./model');
const { whoSays } = require('./speech-words');

const FROM = process.env.BT_VOICES_URL || 'https://github.com/k2-fsa/sherpa-onnx/releases/download';
const PARTS = 'sherpa-onnx-pyannote-segmentation-3-0', PRINTS = '3dspeaker_speech_campplus_sv_en_voxceleb_16k.onnx', VOICE = 'dpdfnet2_48khz_hr.onnx';
const LONGEST = 45 * 60; // seconds; telling people apart in more than this takes too much memory
const MOST = 1.5e9; // bytes of them together
const KEPT = 8; // voice files that stay, for a clip that is opened again

// Runs speech-side work in its own process. Resolves with what it says last.
const work = (owner, script, args, { signal, onPercent = () => {} } = {}) => new Promise((resolve, reject) => {
  const p = owner.child = fork(path.join(__dirname, script), args, { stdio: ['ignore', 'ignore', 'pipe', 'ipc'] });
  let err = '', out;
  const stop = () => p.kill(); signal?.addEventListener('abort', stop, { once: true });
  p.stderr.on('data', (d) => { err = (err + d).slice(-4000); });
  p.on('message', (m) => { if (m.done) out = m; else onPercent(m.percent); });
  p.on('error', reject);
  p.on('close', (code) => { owner.child = null; signal?.removeEventListener('abort', stop); if (signal?.aborted) reject(new Error('Stopped.')); else if (out) resolve(out); else { console.error(script, code, err); reject(new Error("The sound of this clip couldn't be read.")); } });
});
const samples = (file, rate, out, signal, mono = '', part = []) => run(tools.ffmpeg, ['-hide_banner', '-nostdin', '-y', ...part, '-i', file, '-map', '0:a:0', '-vn', '-ac', '1', '-ar', String(rate), '-af', `aresample=async=1:first_pts=0${mono}`, '-f', 'f32le', out], { signal })
  .catch((e) => { throw /matches no streams/.test(e.stderr || e.message) ? new Error('This clip has no sound.') : e; });

class Voices {
  constructor(core, onState) {
    this.core = core; this.line = Promise.resolve();
    const home = path.join(core.dataDir, 'voices'), one = (about) => new Model({ dir: process.env.BT_VOICES_DIR && path.join(process.env.BT_VOICES_DIR, about.name), ...about }, onState);
    this.parts = one({ home: path.join(home, 'parts'), name: PARTS, url: `${FROM}/speaker-segmentation-models/${PARTS}.tar.bz2`, needed: ['model.int8.onnx'], drop: ['model.onnx'], called: 'model that tells people apart', sha256: '24615ee884c897d9d2ba09bb4d30da6bb1b15e685065962db5b02e76e4996488' });
    this.prints = one({ home: path.join(home, 'prints'), name: 'campplus', file: PRINTS, url: `${FROM}/speaker-recongition-models/${PRINTS}`, needed: [PRINTS], called: 'model that tells people apart', sha256: '98daf9bcf1c8abf3db374fec4c27a5eda7c58705bb3f180d057b085a72a88bb5' });
    this.voice = one({ home: path.join(home, 'voice'), name: 'dpdfnet', file: VOICE, url: `${FROM}/speech-enhancement-models/${VOICE}`, needed: [VOICE], called: 'voice model', sha256: '0b399f8a58dc4d70d8cd97541f5c39869406145193b957d00a03b66070944928' });
    this.cache = path.join(core.dataDir, 'voice-only'); this.making = new Map();
  }

  // One at a time: each uses several cores.
  turn(signal, job) { const now = this.line.then(() => { signal?.throwIfAborted(); return job(); }); this.line = now.catch(() => {}); return now; }

  // The words with who says each: 0 is the one who talks most.
  who(file, words, { tmp, signal } = {}) {
    if (!words.length) return words;
    return this.turn(signal, async () => {
      await this.parts.install(); await this.prints.install(); signal?.throwIfAborted();
      const pcm = path.join(tmp, 'who.f32');
      await samples(file, 16000, pcm, signal);
      if ((await fsp.stat(pcm)).size / 4 / 16000 > LONGEST) throw new Error('This video is too long to tell the people in it apart.');
      const { turns } = await work(this, 'voices-worker.js', ['who', path.join(this.parts.dir, 'model.int8.onnx'), path.join(this.prints.dir, PRINTS), pcm], { signal });
      return whoSays(words, turns);
    });
  }

  // The voices for the pieces a video uses, so a short out of an hour doesn't wait for the hour. { file, from, to }: where in the clip it starts and ends.
  async around(file, parts, opts = {}) {
    const from = Math.max(0, Math.floor(Math.min(...parts.map((p) => p.a)) / 5) * 5 - 5), to = Math.ceil(Math.max(...parts.map((p) => p.b)) / 5) * 5 + 5;
    return { file: await this.only(file, { ...opts, span: [from, to] }), from, to };
  }

  // A sound file with only the voices, as long as the clip's own sound and in step with it. Kept for a while. span: only from there to there.
  async only(file, { signal, onPercent, span } = {}) {
    const at = await fsp.stat(file), key = crypto.createHash('sha1').update(`${file} ${at.size} ${at.mtimeMs}${span ? ` ${span.join('-')}` : ''}`).digest('hex').slice(0, 20), out = path.join(this.cache, `${key}.wav`);
    if (fs.existsSync(out)) { const now = new Date(); await fsp.utimes(out, now, now).catch(() => {}); return out; }
    // Shared by everyone who asks for it, and only given up when all of them have.
    let job = this.making.get(key);
    if (!job || job.stop.signal.aborted) {
      const stop = new AbortController(), signal = stop.signal, hear = new Set();
      job = { stop, hear, users: 0 };
      job.done = this.turn(signal, async () => {
      await this.voice.install(); signal?.throwIfAborted();
      await fsp.mkdir(this.cache, { recursive: true });
      // One is made at a time, so raw sound that is here was left by a quit halfway.
      for (const f of await fsp.readdir(this.cache)) if (f.endsWith('.f32')) await fsp.rm(path.join(this.cache, f), { force: true }).catch(() => {});
      const raw = path.join(this.cache, `${key}.f32`), clean = path.join(this.cache, `${key}.voice.f32`), part = path.join(this.cache, `${key}.part.wav`);
      try {
        // Both ways by hand: ffmpeg's own mixing makes two channels into a louder one, and one into two quieter ones.
        const ch = Number((await run(tools.ffprobe, ['-v', 'error', '-select_streams', 'a:0', '-show_entries', 'stream=channels', '-of', 'csv=p=0', file]).catch(() => null))?.stdout) || 2;
        await samples(file, 48000, raw, signal, ch > 1 ? ',aformat=channel_layouts=stereo,pan=mono|c0=0.5*c0+0.5*c1' : '', span ? ['-ss', String(span[0]), '-t', String(span[1] - span[0])] : []);
        await work(this, 'voices-worker.js', ['only', path.join(this.voice.dir, VOICE), raw, clean], { signal, onPercent: (p) => hear.forEach((f) => f(p)) });
        await run(tools.ffmpeg, ['-hide_banner', '-nostdin', '-y', '-f', 'f32le', '-ar', '48000', '-ac', '1', '-i', clean, ...(ch > 1 ? ['-af', 'pan=stereo|c0=c0|c1=c0'] : []), '-c:a', 'pcm_s16le', part], { signal });
        await fsp.rename(part, out);
      } finally { for (const f of [raw, clean, part]) await fsp.rm(f, { force: true }).catch(() => {}); }
      await this.tidy(out);
      return out;
    }).finally(() => { if (this.making.get(key) === job) this.making.delete(key); });
      job.done.catch(() => {}); this.making.set(key, job);
    }
    job.users++; if (onPercent) job.hear.add(onPercent);
    let off; const given = new Promise((_, no) => { off = () => no(new Error('Stopped.')); if (signal?.aborted) off(); else signal?.addEventListener('abort', off, { once: true }); });
    try { return await Promise.race([job.done, given]); } finally { signal?.removeEventListener('abort', off); job.hear.delete(onPercent); if (!--job.users) job.stop.abort(); }
  }
  // The same pieces as they will sound, with the game at `game`: one file, for a preview. { file, from }
  async mixed(file, parts, game, opts) {
    const v = await this.around(file, parts, opts), out = v.file.replace(/\.wav$/, `-${Math.round(game * 100)}.wav`), part = out.replace(/\.wav$/, '.part.wav');
    if (!fs.existsSync(out)) {
      try { await run(tools.ffmpeg, ['-hide_banner', '-nostdin', '-y', '-ss', String(v.from), '-i', file, '-i', v.file, '-filter_complex', `${under('[0:a]', '[1:a]', game, '')},atrim=end=${v.to - v.from}[a]`, '-map', '[a]', '-c:a', 'pcm_s16le', part]); await fsp.rename(part, out); } finally { await fsp.rm(part, { force: true }).catch(() => {}); }
      await this.tidy(out);
    }
    return { file: out, from: v.from };
  }
  async tidy(keep) {
    const all = await Promise.all((await fsp.readdir(this.cache)).filter((f) => f.endsWith('.wav')).map(async (f) => { const at = path.join(this.cache, f); const x = await fsp.stat(at).catch(() => ({ mtimeMs: 0, size: 0 })); return { at, t: x.mtimeMs, size: x.size }; }));
    let sum = 0;
    for (const [n, x] of all.sort((a, b) => b.t - a.t).entries()) if (((sum += x.size) > MOST || n >= KEPT) && x.at !== keep) await fsp.rm(x.at, { force: true }).catch(() => {});
  }

  // A copy of a video with the game at `game` (0-1) behind the voices. The picture is not touched.
  // parts: only from the first to the last of them, the rest stays as it is.
  async quieter(file, game, out, { parts, ...opts } = {}) {
    const v = parts?.length ? await this.around(file, parts, opts) : { file: await this.only(file, opts) }, voice = v.file;
    await run(tools.ffmpeg, ['-hide_banner', '-nostdin', '-y', '-i', file, '-i', voice, '-filter_complex', `${under('[0:a]', '[1:a]', game, '', parts?.length ? v : null)}[a]`, '-map', '0:v', '-map', '[a]', '-c:v', 'copy', '-c:a', 'aac', '-b:a', '192k', '-movflags', '+faststart', out], { signal: opts.signal });
  }
}

// ffmpeg filters: a clip's sound with the game at `game`. All of it at that volume, and the rest of the voices on top. n keeps the names apart.
// A sound that starts after the picture keeps its silence before it, as in the file with the voices.
const even = 'aresample=48000:async=1:first_pts=0,aformat=channel_layouts=stereo';
// span: where the voice file belongs, when the rest of the clip stays as loud as it is.
const under = (all, voice, game, n, span = null) => `${all}${even},volume=${span ? `'if(between(t,${span.from},${span.to}),${game.toFixed(3)},1)':eval=frame` : game.toFixed(3)}[g${n}];${voice}${even},volume=${(1 - game).toFixed(3)}${span ? `,adelay=${span.from * 1000}:all=1` : ''}[o${n}];[g${n}][o${n}]amix=inputs=2:duration=first:normalize=0`;

module.exports = { Voices, under };
