// Captions made on this computer: NVIDIA's Parakeet v3 speech model (25 European languages, CC BY 4.0), run by sherpa-onnx.
// The model is downloaded once, the first time captions are asked for. Audio never leaves the machine.
const path = require('path');
const { fork } = require('child_process');
const { tools, run } = require('./tools');
const { Model } = require('./model');

const NAME = 'sherpa-onnx-nemo-parakeet-tdt-0.6b-v3-int8';
const URL_ = process.env.BT_SPEECH_URL || `https://github.com/k2-fsa/sherpa-onnx/releases/download/asr-models/${NAME}.tar.bz2`;
const NEEDED = ['encoder.int8.onnx', 'decoder.int8.onnx', 'joiner.int8.onnx', 'tokens.txt'];

class Speech extends Model {
  constructor(dataDir, onState) { super({ home: path.join(dataDir, 'speech'), name: NAME, dir: process.env.BT_SPEECH_DIR, url: URL_, needed: NEEDED, called: 'caption model', drop: ['test_wavs'] }, onState); this.line = Promise.resolve(); }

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
