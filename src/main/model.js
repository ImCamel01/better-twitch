// A model that is downloaded once, the first time it is needed, and then kept: the caption models (speech.js), the sound model
// (sounds.js) and the voice models (voices.js). They come from sherpa-onnx's own releases, packed or as one file.
const fs = require('fs');
const fsp = fs.promises;
const path = require('path');
const crypto = require('crypto');
const { Readable, Transform } = require('stream');
const { pipeline } = require('stream/promises');
const { run } = require('./tools');
const { unpack } = require('./unpack');

const GONE = { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }; // Windows holds on to a file for a moment while it is checked for viruses
// The same goes for moving a folder: it is tried for a few seconds, so that a finished download isn't thrown away.
const move = async (from, to) => { for (let i = 1; ; i++) try { return await fsp.rename(from, to); } catch (e) { if (i > 10 || !['EPERM', 'EACCES', 'EBUSY'].includes(e.code)) throw e; await new Promise((r) => setTimeout(r, i * 100)); } };

class Model {
  // about: { home, name, dir?, url, needed: [files], called, file? (the name of a model that is one file, not packed), sha256?, drop: [what isn't kept] }
  // onState({ state: 'download' | 'unpack' | 'ready' | 'none' | 'failed', percent?, total?, error? })
  constructor(about, onState = () => {}) { Object.assign(this, about); this.dir = about.dir || path.join(this.home, this.name); this.onState = onState; this.ownUnpack = process.platform === 'win32'; }

  get ready() { return this.needed.every((f) => fs.existsSync(path.join(this.dir, f))); }

  // Safe to call from several places at once; they share one download.
  install() {
    if (this.ready) return Promise.resolve();
    return (this.installing ??= this.fetch().finally(() => { this.installing = null; }));
  }

  async fetch() {
    const tmp = path.join(this.home, 'new'), pack = path.join(tmp, 'model.tar.bz2'), { called } = this;
    this.abort = new AbortController();
    try {
      await fsp.rm(tmp, GONE);
      await fsp.mkdir(tmp, { recursive: true });
      this.onState({ state: 'download', percent: 0 });
      const r = await fetch(this.url, { signal: this.abort.signal });
      if (!r.ok) throw new Error(`The ${called} couldn't be downloaded (${r.status}).`);
      const total = Number(r.headers.get('content-length')) || 0, sum = crypto.createHash('sha256');
      let got = 0, told = 0;
      const count = new Transform({ transform: (d, _e, next) => { got += d.length; if (this.sha256) sum.update(d); if (total && Date.now() - told > 300) { told = Date.now(); this.onState({ state: 'download', percent: (got / total) * 100, total }); } next(null, d); } });
      await pipeline(Readable.fromWeb(r.body), count, fs.createWriteStream(pack), { signal: this.abort.signal });
      if (total && got !== total) throw new Error(`The ${called} download stopped early. Try again.`);
      if (this.sha256 && sum.digest('hex') !== this.sha256) throw new Error(`The ${called} that came isn't the one expected, so it wasn't used.`);
      if (this.file) { await fsp.mkdir(path.join(tmp, this.name)); await fsp.rename(pack, path.join(tmp, this.name, this.file)); } else {
      this.onState({ state: 'unpack', percent: 100 });
      // macOS and Linux come with a tar that reads this. The one in Windows 10 doesn't, so there the app does it itself.
      if (this.ownUnpack) await unpack(pack, tmp, { signal: this.abort.signal }); else await run('tar', ['-xjf', pack, '-C', tmp], { signal: this.abort.signal });
      }
      for (const f of this.drop || []) await fsp.rm(path.join(tmp, this.name, f), GONE);
      await fsp.rm(this.dir, GONE);
      await move(path.join(tmp, this.name), this.dir);
      if (!this.ready) throw new Error(`The ${called} download wasn't complete. Try again.`);
      this.onState({ state: 'ready' });
    } catch (e) {
      const stopped = this.abort.signal.aborted;
      this.onState(stopped ? { state: 'none' } : { state: 'failed', error: e.message });
      throw stopped ? new Error('Stopped.') : e.message === 'fetch failed' ? new Error(`The ${called} couldn't be downloaded. Check your connection.`) : e;
    } finally { await fsp.rm(tmp, GONE).catch(() => {}); }
  }

  stop() { this.abort?.abort(); this.child?.kill(); }
}

module.exports = { Model };
