// The cheap way to follow a stream: the recorder keeps the smallest picture for sound and backup, and this only notes where the
// source-quality pieces are. They're fetched once something happens, so ten quiet streams cost about as much as watching one in 480p.
const fsp = require('fs').promises;
const path = require('path');
const { parseMedia } = require('./hls');
const { YtDlp } = require('./ytdlp');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const KEEP = 4.5 * 60000; // Twitch lets go of pieces after 4 to 7 minutes

class SourceTail {
  constructor(rec, height = () => 0) { this.rec = rec; this.height = height; this.list = []; this.gen = 0; this.saved = new Map(); this.loop(); }

  // The best picture, or the best one that isn't over the height picked in settings.
  pick(formats) { const h = this.height(), ok = h ? formats.filter((f) => f.codec === 'h264' && f.height <= h) : []; return ok[0] || YtDlp.pick(formats); }

  async loop() {
    while (!this.closed) {
      const f = this.rec.formats?.length ? this.pick(this.rec.formats) : null;
      if (f) {
        if (f.url !== this.url) { this.url = f.url; this.format = f; this.gen++; this.seen = new Set(); }
        try {
          const res = await fetch(f.url, { headers: f.headers, signal: AbortSignal.timeout(8000) });
          if (res.ok) for (const s of parseMedia(await res.text(), f.url).segments) {
            if (s.prefetch || s.pdt == null || this.seen.has(s.seq)) continue;
            this.seen.add(s.seq); this.list.push({ ...s, gen: this.gen, look: `${f.height}/${f.fps}/${f.codec}`, headers: f.headers });
          }
        } catch {}
        const cut = Date.now() - KEEP;
        while (this.list[0]?.pdt < cut) { this.saved.delete(this.list[0].url); this.list.shift(); }
      }
      await sleep(4000);
    }
  }

  pieces(a, b) { return this.list.filter((s) => s.pdt + s.dur * 1000 > a + 20 && s.pdt < b - 20); }
  // Starts fetching right away, so a moment is safe even if Twitch lets go of its pieces quickly.
  hold(a, b) { for (const s of this.pieces(a, b)) if (!s.ad && !this.saved.has(s.url)) this.saved.set(s.url, this.get(s.url, s.headers)); }
  async get(url, headers) {
    for (let i = 0; i < 3; i++) { try { const r = await fetch(url, { headers, signal: AbortSignal.timeout(15000) }); if (r.ok) return Buffer.from(await r.arrayBuffer()); } catch {} await sleep(400); }
    return null;
  }

  // Same shape as Recorder.runs. Null when a piece is missing or an ad, so the caller can use the backup.
  async runs(a, b, dir) {
    this.hold(a, b);
    const list = this.pieces(a, b), out = [];
    if (!list.length || list[0].pdt > a + 4000 || list.some((s) => s.ad)) return null;
    let prev = null;
    for (const [i, s] of list.entries()) {
      if (prev && prev.gen === s.gen && s.pdt - prev.pdt - prev.dur * 1000 > 1500) return null;
      if (prev && prev.gen !== s.gen && s.pdt < prev.pdt + prev.dur * 1000 - 500) continue;
      const body = await this.saved.get(s.url);
      if (!body) return null;
      const file = path.join(dir, `t${i}.${s.map ? 'm4s' : 'ts'}`);
      await fsp.writeFile(file, body);
      if (!prev || s.disc || s.map !== prev.map || s.gen !== prev.gen) {
        let init = null;
        if (s.map) { const m = await this.get(s.map, s.headers); if (!m) return null; init = path.join(dir, `i${i}.mp4`); await fsp.writeFile(init, m); }
        out.push({ gen: s.gen, look: s.look, init, files: [], start: s.pdt, dur: 0 });
      }
      out.at(-1).files.push(file); out.at(-1).dur += s.dur;
      prev = s;
    }
    return out;
  }

  close() { this.closed = true; this.saved.clear(); }
}

module.exports = { SourceTail };
