import Hls from 'hls.js';
import { clamp } from './lib.jsx';

// Reading and setting a video element's position in the player's own units (ms).
export function posOf(h, v, live) {
  if (!live) return v.currentTime * 1000;
  const d = h?.latestLevelDetails;
  const f = d?.fragments.findLast((x) => x.start <= v.currentTime + 0.05) || d?.fragments[0];
  return f?.programDateTime ? f.programDateTime + (v.currentTime - f.start) * 1000 : null;
}
export function placeOf(h, ms, live) {
  if (!live) return Math.max(0, ms / 1000);
  const d = h?.latestLevelDetails;
  if (!d) return null;
  const f = d.fragments.findLast((x) => x.programDateTime <= ms) || d.fragments[0];
  return f.start + clamp((ms - f.programDateTime) / 1000, 0, f.duration);
}

// Stills for hovering and trimming, read by a second hidden player so the one you're watching never moves.
export class Frames {
  // board: Twitch's own sheet of small pictures for a past stream. Coarse, but there at once.
  constructor(src, live, board) { Object.assign(this, { src, live, board, cache: new Map(), queue: [], sheets: new Map() }); }
  // Close enough for a glance. fresh: drop whatever else was waiting, the pointer has moved on.
  async near(ms, fresh) {
    const b = this.board;
    if (b) {
      const n = Math.min(b.count - 1, Math.floor(ms / 1000 / b.each)), per = b.cols * b.rows, page = Math.floor(n / per), k = n % per;
      if (b.images[page]) {
        if (!this.sheets.has(page)) this.sheets.set(page, new Promise((ok) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => ok(null); i.src = b.images[page]; }));
        const img = await this.sheets.get(page);
        if (img) { const c = document.createElement('canvas'); c.width = 192; c.height = 108; c.getContext('2d').drawImage(img, (k % b.cols) * b.width, Math.floor(k / b.cols) * b.height, b.width, b.height, 0, 0, 192, 108); return c; }
      }
    }
    if (fresh) this.clear();
    return this.get(ms);
  }
  get(ms) {
    const k = Math.round(ms / 500);
    if (this.cache.has(k)) return Promise.resolve(this.cache.get(k));
    return new Promise((done) => { this.queue.push({ k, ms, done }); this.run(); });
  }
  clear() { this.queue.splice(0).forEach((q) => q.done(null)); }
  open() {
    if (this.hls) return;
    this.video = Object.assign(document.createElement('video'), { muted: true });
    this.hls = new Hls({ maxBufferLength: 1, maxMaxBufferLength: 2, backBufferLength: 0, startPosition: 0, liveMaxLatencyDuration: Infinity, liveSyncDuration: 4 });
    this.ready = new Promise((ok) => this.hls.once(Hls.Events.LEVEL_UPDATED, ok));
    this.hls.on(Hls.Events.ERROR, (_e, d) => { if (d.fatal) this.shut(); });
    this.hls.loadSource(this.src); this.hls.attachMedia(this.video);
  }
  async run() {
    if (this.busy) return;
    this.busy = true;
    while (this.queue.length && !this.closed) {
      const { k, ms, done } = this.queue.pop(); // newest first: that's where the pointer is now
      this.open();
      const f = await Promise.race([this.grab(ms).catch(() => null), new Promise((r) => setTimeout(() => r(null), this.live ? 2500 : 8000))]);
      if (f) { this.cache.set(k, f); if (this.cache.size > 300) this.cache.delete(this.cache.keys().next().value); }
      done(f);
    }
    this.busy = false;
  }
  async grab(ms) {
    await this.ready;
    const v = this.video, to = placeOf(this.hls, ms, this.live);
    if (to == null) return null;
    if (Math.abs(v.currentTime - to) > 0.02 || v.readyState < 2) {
      const there = new Promise((ok) => v.addEventListener('seeked', ok, { once: true }));
      v.currentTime = to;
      await there;
    }
    const c = document.createElement('canvas');
    c.width = 192; c.height = 108;
    c.getContext('2d').drawImage(v, 0, 0, 192, 108);
    return c;
  }
  shut() { this.hls?.destroy(); this.hls = null; }
  close() { this.closed = true; this.clear(); this.shut(); }
}

