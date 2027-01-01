// Which sounds are heard in a clip and when (a laugh, an alert, music): the CED-tiny model by Xiaomi (CC BY 4.0), run by sherpa-onnx on
// this computer. Downloaded once, the first time the AI is asked to cut. Without it the app goes by how loud things are (hearing.js).
const fs = require('fs');
const path = require('path');
const { fork } = require('child_process');
const { tools, run } = require('./tools');
const { Model } = require('./model');
const { eventsFrom } = require('./sound-names');

const NAME = 'sherpa-onnx-ced-tiny-audio-tagging-2024-04-19';
const URL_ = process.env.BT_SOUNDS_URL || `https://github.com/k2-fsa/sherpa-onnx/releases/download/audio-tagging-models/${NAME}.tar.bz2`;
const WAIT = 3 * 60000; // a slow download goes on by itself after this, and this clip goes by loudness
const AGAIN = 10 * 60000; // after a download that failed, the next clips don't wait for it again at once

class Sounds extends Model {
  constructor(core, onState) {
    super({ home: path.join(core.dataDir, 'sounds'), name: NAME, dir: process.env.BT_SOUNDS_DIR, url: URL_, needed: ['model.int8.onnx', 'class_labels_indices.csv'], called: 'sound model', drop: ['test_wavs', 'model.onnx'],
      sha256: process.env.BT_SOUNDS_URL ? undefined : '84baf315b57d61aa69480c4fee878dab54cbc7be3e877db334e65d8b087e23c3' }, onState);
    this.core = core; this.known = new Map(); this.line = Promise.resolve(); this.failed = 0;
  }

  // It should be fetched before the next cut.
  get wanted() { return this.core.settings.nameSounds !== false && !this.ready && Date.now() - this.failed >= AGAIN; }

  // Gets the model, for as long as is worth waiting for. True when it is there.
  async fetched(signal) {
    let off, late;
    const over = new Promise((done) => { off = () => done(); late = setTimeout(done, WAIT); if (signal?.aborted) done(); else signal?.addEventListener('abort', off, { once: true }); });
    await Promise.race([this.install().catch((e) => { this.failed = Date.now(); console.error('sounds', e.message); }), over]);
    clearTimeout(late); signal?.removeEventListener('abort', off);
    return this.ready;
  }

  // [{ from, to, name, sure }], or null when nobody can say: switched off, not there, or it didn't work. Never a reason to stop.
  // fetch: get the model when it isn't there yet. Otherwise only what is there is used.
  async names(file, { signal, fetch = false } = {}) {
    if (this.core.settings.nameSounds === false || !file) return null;
    try {
      if (!this.ready && !(fetch && this.wanted && await this.fetched(signal))) return null;
      const at = fs.statSync(file), key = `${file} ${at.size} ${at.mtimeMs}`;
      if (!this.known.has(key)) {
        if (this.known.size > 20) this.known.delete(this.known.keys().next().value);
        const job = this.line.then(() => { signal?.throwIfAborted(); return this.core.withTmp((tmp) => this.hear(file, tmp, signal)); });
        this.line = job.catch(() => {}); this.known.set(key, job); job.catch(() => this.known.delete(key));
      }
      return await this.known.get(key);
    } catch (e) { if (!signal?.aborted) console.error('sounds', e.message); return null; }
  }

  async hear(file, tmp, signal) {
    const pcm = path.join(tmp, 'sounds.f32');
    await run(tools.ffmpeg, ['-hide_banner', '-nostdin', '-y', '-i', file, '-map', '0:a:0', '-vn', '-ac', '1', '-ar', '16000', '-af', 'aresample=async=1:first_pts=0', '-f', 'f32le', pcm], { signal });
    const long = fs.statSync(pcm).size / 4 / 16000;
    return new Promise((resolve, reject) => {
      const p = this.child = fork(path.join(__dirname, 'sounds-worker.js'), [this.dir, pcm], { stdio: ['ignore', 'ignore', 'pipe', 'ipc'] });
      let err = '', looks;
      const stop = () => p.kill(); signal?.addEventListener('abort', stop, { once: true });
      p.stderr.on('data', (d) => { err = (err + d).slice(-2000); });
      p.on('message', (m) => { looks = m.looks; });
      p.on('error', reject);
      p.on('close', (code) => { this.child = null; signal?.removeEventListener('abort', stop); if (looks) resolve(eventsFrom(looks, long)); else reject(new Error(signal?.aborted ? 'Stopped.' : `No answer (${code}). ${err}`)); });
    });
  }
}

module.exports = { Sounds };
