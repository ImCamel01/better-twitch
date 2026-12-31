// Keeps the last stretch of a live channel on disk, in source quality.
// The player rewinds inside this buffer and clips are cut straight out of it.
const fs = require('fs');
const fsp = fs.promises;
const path = require('path');
const { EventEmitter } = require('events');
const { parseMedia } = require('./hls');
const { YtDlp } = require('./ytdlp');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const LOW_DISK = 5e9;
const SLACK = 500; // after a reconnect, timestamps can disagree by this many ms
const smallest = (l) => [...l].sort((a, b) => (a.codec !== 'h264') - (b.codec !== 'h264') || a.height - b.height || a.fps - b.fps)[0];
const lookOf = (f) => `${f.height}/${f.fps}/${f.codec}`;

class Recorder extends EventEmitter {
  constructor({ channel, dir, ytdlp, quality, windowMs, light = false, source = null }) {
    super();
    Object.assign(this, { channel, ytdlp, quality, windowMs, light, source });
    this.dir = path.join(dir, `${channel}-${Date.now()}`);
    this.segments = []; // { n, file, dur, pdt, disc, ad, gen, look, map }
    this.nextN = 0; this.gen = 0; this.dropped = 0; this.bytes = 0;
    this.status = 'starting'; this.error = null; this.waiters = new Set();
  }

  setStatus(s, error = null) { this.status = s; this.error = error; this.wake(); this.emit('status', this.summary()); }

  summary() {
    const f = this.segments[0], l = this.segments.at(-1);
    return {
      channel: this.channel, status: this.status, error: this.error, bytes: this.bytes,
      start: f?.pdt ?? null, end: l ? l.pdt + l.dur * 1000 : null, inAd: !!l?.ad, quality: this.format?.id ?? null,
      qualities: (this.formats || []).map(({ id, height, fps, codec }) => ({ id, height, fps, codec })),
      ads: this.adRanges(),
    };
  }

  adRanges() {
    const out = [];
    for (const s of this.segments) {
      if (!s.ad) continue;
      const end = s.pdt + s.dur * 1000, last = out.at(-1);
      if (last && s.pdt - last[1] < 500) last[1] = end; else out.push([s.pdt, end]);
    }
    return out;
  }

  async start() {
    await fsp.mkdir(this.dir, { recursive: true });
    this.loop().catch((e) => this.setStatus('error', e.message));
  }

  async connect() {
    // source: a site other than Twitch says where its own video is.
    const formats = this.source ? await this.source() : (await this.ytdlp.resolve(`https://www.twitch.tv/${this.channel}`)).formats;
    this.formats = formats;
    this.format = this.light ? smallest(formats) : YtDlp.pick(formats, this.quality);
    this.gen = this.nextGen = (this.nextGen || 0) + 1; this.seen = new Map();
  }

  setQuality(id) { this.quality = id; this.wantReconnect = true; }

  async loop() {
    let failures = 0;
    while (!this.stopped) {
      if (!this.format || this.wantReconnect) {
        this.wantReconnect = false;
        try { await this.connect(); failures = 0; } catch (e) {
          if (this.stopped) return;
          if (/not currently live|offline|is not live/i.test(e.message)) return this.finish();
          if (/does not exist/i.test(e.message) || ++failures > 5) return this.setStatus('error', e.message);
          this.setStatus(this.segments.length ? 'reconnecting' : 'starting', e.message);
          await sleep(2000 * failures);
          continue;
        }
      }
      try {
        const res = await fetch(this.format.url, { headers: this.format.headers, signal: AbortSignal.timeout(10000) });
        if (!res.ok) throw new Error(`The video server answered ${res.status}.`);
        const pl = parseMedia(await res.text(), this.format.url);
        failures = 0;
        this.take(pl);
        if (pl.ended) { await this.chain; return this.finish(); }
      } catch (e) {
        if (++failures >= 3) { this.format = null; failures = 0; }
      }
      await sleep(900);
    }
  }

  // New segments from the stream we follow.
  take(pl) {
    for (const s of this.fresh(pl, this.seen)) this.push(this.load(s, this.gen, this.format));
  }

  // Segments not seen before.
  fresh(pl, seen) {
    const out = [];
    for (const s of pl.segments) {
      const known = seen.get(s.seq);
      if (known) {
        // Prefetch segments start with a guessed length; correct it once Twitch lists them properly.
        if (known.prefetch && !s.prefetch) {
          known.prefetch = false; known.dur = s.dur; known.ad = s.ad;
          if (s.pdt != null) known.pdt = s.pdt;
        }
        continue;
      }
      seen.set(s.seq, s);
      if (seen.size > 500) seen.delete(seen.keys().next().value);
      out.push(s);
    }
    return out;
  }

  load(s, gen, format) {
    // `seen` holds this same object, so later corrections reach a segment that is still downloading.
    const seg = Object.assign(s, { gen, look: lookOf(format) });
    return { seg, body: this.fetchBody(s.url), init: s.map ? this.fetchInit(s.map) : null };
  }

  push({ seg, body, init }) {
    this.chain = (this.chain || Promise.resolve()).then(() => this.commit(seg, body, init)).catch(() => {});
  }

  async fetchBody(url) {
    for (let i = 0; i < 3 && !this.stopped; i++) {
      try {
        const r = await fetch(url, { headers: this.format?.headers, signal: AbortSignal.timeout(15000) });
        if (r.ok) return Buffer.from(await r.arrayBuffer());
      } catch {}
      await sleep(300);
    }
    return null;
  }

  fetchInit(url) {
    this.inits ??= new Map();
    if (!this.inits.has(url)) {
      const file = path.join(this.dir, `init-${this.inits.size}.mp4`);
      this.inits.set(url, this.fetchBody(url).then(async (b) => { if (b) await fsp.writeFile(file, b); return b ? file : null; }));
    }
    return this.inits.get(url);
  }

  async commit(seg, bodyP, initP) {
    const body = await bodyP;
    if (this.stopped) return;
    if (!body) { this.gap = true; return; }
    const last = this.segments.at(-1);
    const end = last ? last.pdt + last.dur * 1000 : Date.now() - seg.dur * 1000;
    seg.pdt ??= end;
    if (last && last.gen !== seg.gen) {
      if (seg.pdt < end - SLACK) return; // already have this from the copy we were on before
      seg.disc = true;
    }
    if (this.gap) { seg.disc = true; this.gap = false; }
    seg.initFile = initP ? await initP : null;
    seg.n = this.nextN++;
    seg.size = body.length;
    seg.file = path.join(this.dir, `${seg.n}.${seg.initFile ? 'm4s' : 'ts'}`);
    await fsp.writeFile(seg.file, body);
    this.segments.push(seg);
    this.bytes += seg.size;
    this.emit('segment', seg);
    if (this.status !== 'live') this.setStatus('live'); else this.wake();
    if (seg.n % 15 === 0) await this.checkDisk();
    this.trim();
  }

  async checkDisk() {
    try { const s = await fsp.statfs(this.dir); this.lowDisk = s.bavail * s.bsize < LOW_DISK; } catch {}
  }

  trim() {
    const end = this.segments.at(-1).pdt;
    const keep = this.lowDisk ? Math.min(this.windowMs, 5 * 60000) : this.windowMs;
    while (this.segments.length > 5 && this.segments[0].pdt < end - keep) {
      const s = this.segments.shift();
      if (s.disc) this.dropped++;
      this.bytes -= s.size;
      // Give a clip that is being cut right now time to finish reading.
      setTimeout(() => fsp.rm(s.file, { force: true }).catch(() => {}), 60000).unref();
    }
  }

  wake() { for (const w of this.waiters) w(); this.waiters.clear(); }

  async waitFor(n, ms = 6000) {
    const until = Date.now() + ms;
    while (this.nextN <= n && !this.stopped && this.status !== 'ended' && Date.now() < until) {
      await new Promise((r) => { const t = setTimeout(done, until - Date.now()); const self = this; function done() { clearTimeout(t); self.waiters.delete(done); r(); } this.waiters.add(done); });
    }
  }

  playlist() {
    const list = this.segments;
    const max = Math.ceil(Math.max(2, ...list.slice(-50).map((s) => s.dur), ...list.slice(0, 50).map((s) => s.dur)));
    const out = ['#EXTM3U', '#EXT-X-VERSION:7', `#EXT-X-TARGETDURATION:${max}`,
      `#EXT-X-SERVER-CONTROL:CAN-BLOCK-RELOAD=YES,HOLD-BACK=${max * 3}`,
      `#EXT-X-MEDIA-SEQUENCE:${list[0]?.n ?? 0}`, `#EXT-X-DISCONTINUITY-SEQUENCE:${this.dropped}`];
    let map = null;
    list.forEach((s, i) => {
      if (s.disc && i) out.push('#EXT-X-DISCONTINUITY');
      if (s.initFile && s.initFile !== map) { map = s.initFile; out.push(`#EXT-X-MAP:URI="init/${path.basename(map)}"`); }
      out.push(`#EXT-X-PROGRAM-DATE-TIME:${new Date(s.pdt).toISOString()}`, `#EXTINF:${s.dur.toFixed(3)},`, `seg/${s.n}${path.extname(s.file)}`);
    });
    if (this.status === 'ended') out.push('#EXT-X-ENDLIST');
    return out.join('\n') + '\n';
  }

  segment(n) { return this.segments[n - (this.segments[0]?.n ?? 0)]; }

  // Unbroken runs of real stream (no ads, no gaps) that cover [start, end].
  runs(start, end) {
    const runs = [];
    let prev = null;
    for (const s of this.segments) {
      if (s.pdt + s.dur * 1000 <= start + 20 || s.pdt >= end - 20 || s.ad) continue;
      if (!prev || prev.n + 1 !== s.n || s.disc || s.gen !== prev.gen || s.initFile !== prev.initFile) runs.push({ gen: s.gen, look: s.look, init: s.initFile, files: [], start: s.pdt, dur: 0 });
      runs.at(-1).files.push(s.file); runs.at(-1).dur += s.dur;
      prev = s;
    }
    return runs;
  }

  finish() { this.setStatus('ended'); }

  async stop() {
    this.stopped = true; this.wake(); this.removeAllListeners();
    await sleep(100);
    await fsp.rm(this.dir, { recursive: true, force: true }).catch(() => {});
  }
}

module.exports = { Recorder };
