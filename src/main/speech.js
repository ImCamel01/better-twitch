// Captions made on this computer: NVIDIA's Parakeet v3 speech model (25 European languages, CC BY 4.0), run by sherpa-onnx.
// The model is downloaded once, the first time captions are asked for. Audio never leaves the machine.
const fs = require('fs');
const fsp = fs.promises;
const path = require('path');
const { fork } = require('child_process');
const { Readable, Transform } = require('stream');
const { pipeline } = require('stream/promises');
const { tools, run } = require('./tools');

const NAME = 'sherpa-onnx-nemo-parakeet-tdt-0.6b-v3-int8';
const URL_ = process.env.BT_SPEECH_URL || `https://github.com/k2-fsa/sherpa-onnx/releases/download/asr-models/${NAME}.tar.bz2`;
const NEEDED = ['encoder.int8.onnx', 'decoder.int8.onnx', 'joiner.int8.onnx', 'tokens.txt'];

class Speech {
  // onState({ state: 'download' | 'unpack' | 'ready' | 'none' | 'failed', percent?, error? })
  constructor(dataDir, onState = () => {}) { this.home = path.join(dataDir, 'speech'); this.dir = process.env.BT_SPEECH_DIR || path.join(this.home, NAME); this.onState = onState; this.line = Promise.resolve(); }

  get ready() { return NEEDED.every((f) => fs.existsSync(path.join(this.dir, f))); }

  // Safe to call from several places at once; they share one download.
  install() {
    if (this.ready) return Promise.resolve();
    return (this.installing ??= this.fetch().finally(() => { this.installing = null; }));
  }

  async fetch() {
    const tmp = path.join(this.home, 'new'), pack = path.join(tmp, 'model.tar.bz2');
    this.abort = new AbortController();
    try {
      await fsp.rm(tmp, { recursive: true, force: true });
      await fsp.mkdir(tmp, { recursive: true });
      this.onState({ state: 'download', percent: 0 });
      const r = await fetch(URL_, { signal: this.abort.signal });
      if (!r.ok) throw new Error(`The caption model couldn't be downloaded (${r.status}).`);
      const total = Number(r.headers.get('content-length')) || 0;
      let got = 0, told = 0;
      const count = new Transform({ transform: (d, _e, next) => { got += d.length; if (total && Date.now() - told > 300) { told = Date.now(); this.onState({ state: 'download', percent: (got / total) * 100, total }); } next(null, d); } });
      await pipeline(Readable.fromWeb(r.body), count, fs.createWriteStream(pack), { signal: this.abort.signal });
      if (total && got !== total) throw new Error('The caption model download stopped early. Try again.');
      this.onState({ state: 'unpack', percent: 100 });
      // Windows, macOS and Linux all come with a tar that reads this. Windows needs its own copy, not one from a shell.
      const tar = process.platform === 'win32' ? path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'tar.exe') : 'tar';
      await run(tar, ['-xjf', pack, '-C', tmp], { signal: this.abort.signal });
      await fsp.rm(path.join(tmp, NAME, 'test_wavs'), { recursive: true, force: true });
      await fsp.rm(this.dir, { recursive: true, force: true });
      await fsp.rename(path.join(tmp, NAME), this.dir);
      if (!this.ready) throw new Error("The caption model download wasn't complete. Try again.");
      this.onState({ state: 'ready' });
    } catch (e) {
      const stopped = this.abort.signal.aborted;
      this.onState(stopped ? { state: 'none' } : { state: 'failed', error: e.message });
      throw stopped ? new Error('Stopped.') : e.message === 'fetch failed' ? new Error("The caption model couldn't be downloaded. Check your connection.") : e;
    } finally { await fsp.rm(tmp, { recursive: true, force: true }).catch(() => {}); }
  }

  stop() { this.abort?.abort(); this.child?.kill(); }

  // One clip at a time: the model already uses several cores.
  // signal: stops this one, also while it waits for the one before it.
  listen(file, opts) {
    const job = this.line.then(() => { opts?.signal?.throwIfAborted(); return this.hear(file, opts); });
    this.line = job.catch(() => {});
    return job;
  }

  async hear(file, { tmp, signal, onPercent = () => {} }) {
    await this.install(); signal?.throwIfAborted();
    const pcm = path.join(tmp, 'speech.f32');
    await run(tools.ffmpeg, ['-hide_banner', '-nostdin', '-y', '-i', file, '-map', '0:a:0', '-ac', '1', '-ar', '16000', '-f', 'f32le', pcm], { signal })
      .catch((e) => { throw /matches no streams/.test(e.stderr || e.message) ? new Error('This clip has no sound.') : e; });
    signal?.throwIfAborted();
    return new Promise((resolve, reject) => {
      const p = this.child = fork(path.join(__dirname, 'speech-worker.js'), [this.dir, pcm], { stdio: ['ignore', 'ignore', 'pipe', 'ipc'] });
      let err = '', words;
      const stop = () => p.kill(); signal?.addEventListener('abort', stop, { once: true });
      p.stderr.on('data', (d) => { err = (err + d).slice(-4000); });
      p.on('message', (m) => { if (m.words) words = m.words; else onPercent(m.percent); });
      p.on('error', reject);
      p.on('close', (code) => { this.child = null; signal?.removeEventListener('abort', stop); if (signal?.aborted) return reject(new Error('Stopped.')); if (words) return resolve(words); console.error('speech', code, err); reject(new Error("Captions couldn't be made for this clip.")); });
    });
  }
}

module.exports = { Speech };
