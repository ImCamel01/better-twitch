// Captions made on this computer: NVIDIA's Parakeet v3 speech model (25 European languages, CC BY 4.0), or for any other language
// Meta's Omnilingual ASR (Apache 2.0), which writes no commas or full stops. Run by sherpa-onnx. A model is downloaded once, the first time captions are asked for. Audio never leaves the machine.
const path = require('path');
const { fork } = require('child_process');
const { tools, run } = require('./tools');
const { Model } = require('./model');

const NAME = 'sherpa-onnx-nemo-parakeet-tdt-0.6b-v3-int8';
const URL_ = process.env.BT_SPEECH_URL || `https://github.com/k2-fsa/sherpa-onnx/releases/download/asr-models/${NAME}.tar.bz2`;
const NEEDED = ['encoder.int8.onnx', 'decoder.int8.onnx', 'joiner.int8.onnx', 'tokens.txt'];

const OTHER = 'sherpa-onnx-omnilingual-asr-1600-languages-300M-ctc-v2-int8-2026-02-05';

class Speech extends Model {
  // core: { dataDir, settings }
  constructor(core, onState) {
    const { dataDir } = core;
    super({ home: path.join(dataDir, 'speech'), name: NAME, dir: process.env.BT_SPEECH_DIR, url: URL_, needed: NEEDED, called: 'caption model', drop: ['test_wavs'] }, onState); this.line = Promise.resolve(); this.core = core;
    this.other = new Model({ home: path.join(dataDir, 'speech-other'), name: OTHER, dir: process.env.BT_SPEECH_OTHER_DIR, url: process.env.BT_SPEECH_OTHER_URL || `https://github.com/k2-fsa/sherpa-onnx/releases/download/asr-models/${OTHER}.tar.bz2`, needed: ['model.int8.onnx', 'tokens.txt'], called: 'caption model', drop: ['test_wavs'],
      sha256: process.env.BT_SPEECH_OTHER_URL ? undefined : '951b32409aade32bd525310bb39e9666773ba3fc611a39e817f620936d76c631' }, onState);
  }

  // The model for the language picked in Settings, whether it is here, and how big its download is.
  get model() { return this.core.settings?.captionLanguage === 'other' ? this.other : this; }
  get here() { return this.model.ready; }
  get megabytes() { return this.model === this.other ? 290 : 490; }

  // One clip at a time: the model already uses several cores.
  // signal: stops this one, also while it waits for the one before it.
  listen(file, opts) {
    const job = this.line.then(() => { opts?.signal?.throwIfAborted(); return this.hear(file, opts); });
    this.line = job.catch(() => {});
    return job;
  }

  async hear(file, { tmp, signal, onPercent = () => {} }) {
    const { model } = this;
    await model.install(); signal?.throwIfAborted();
    const pcm = path.join(tmp, 'speech.f32');
    await run(tools.ffmpeg, ['-hide_banner', '-nostdin', '-y', '-i', file, '-map', '0:a:0', '-ac', '1', '-ar', '16000', '-f', 'f32le', pcm], { signal })
      .catch((e) => { throw /matches no streams/.test(e.stderr || e.message) ? new Error('This clip has no sound.') : e; });
    signal?.throwIfAborted();
    return new Promise((resolve, reject) => {
      const p = this.child = fork(path.join(__dirname, 'speech-worker.js'), [model.dir, pcm, model === this.other ? 'other' : 'usual'], { stdio: ['ignore', 'ignore', 'pipe', 'ipc'] });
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
