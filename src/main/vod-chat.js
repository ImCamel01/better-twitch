// Chat replay for past streams. Twitch hands it out a page at a time by position in the video, so messages near the
// playhead are fetched first and the rest of the stream is sampled in the background to draw the heat bar.
const { loadEmotes } = require('./emotes');

const URL = process.env.BT_GQL || 'https://gql.twitch.tv/gql';
const CLIENT_ID = 'ue6666qo983tsx6so1t0vnawi233wa'; // same as gql.js
const HASH = 'b70a3591ff0f4e0313d126c6a1502d79a1c02baebb288227c582044aa76adf6a';
const GAP = Number(process.env.BT_CHAT_GAP) || 350; // between requests, so Twitch doesn't start refusing them
const PAUSE = 20000;                                // how long to leave Twitch alone once it does
const AHEAD = 15, BACK = 45;                        // seconds kept loaded either side of the playhead
const MAX_SCAN = 600;                               // background requests per video

class VodChat {
  constructor({ id, duration }) {
    this.id = id; this.duration = duration;
    this.messages = []; this.ids = new Set(); this.covered = []; this.emotes = null;
    this.queue = []; this.scanned = 0; this.refused = 0; this.n = 0;
  }

  // What to show at the playhead right now, from whatever is loaded. Never waits; follow() fills in the rest.
  view(at) {
    this.head = Math.max(0, Math.floor(at)); this.viewed = Date.now();
    this.follow();
    // Step back through the loaded stretches, over small holes that are still being filled.
    let from = this.head + 1;
    for (const [a, b] of [...this.covered].reverse()) if (a <= this.head && b >= from - (from > this.head ? 4 : 10)) from = Math.min(from, a);
    const ready = from <= this.head;
    return { messages: ready ? this.messages.slice(this.index(Math.max(from, this.head - BACK)), this.index(this.head + 1)) : [],
      emotes: this.emotes || {}, none: !!this.none, ready, failed: !!this.failed };
  }

  // The next page the playhead needs: up to AHEAD seconds in front, then older lines, nearest first.
  nextPage() {
    const start = Math.max(0, this.head - 1), front = this.gapAfter(start);
    if (front < Math.min(this.head + AHEAD, this.duration)) return front;
    const oldest = Math.max(0, this.head - BACK);
    const i = this.covered.findIndex(([a, b]) => a <= start && start < b), edge = this.covered[i]?.[0];
    if (edge == null || edge <= oldest) return null;
    // Pages only read forwards, so start about one page's length before the oldest loaded line.
    return Math.max(oldest, this.covered[i - 1]?.[1] ?? 0, edge - Math.max(1, Math.floor(this.span || 5)));
  }

  async follow() {
    if (this.following || this.none || Date.now() < (this.retryAt || 0)) return;
    this.following = true;
    try {
      // Asked again before every page, so a jump or a playhead catching up is served next.
      for (let t; !this.none && Date.now() - this.viewed < 5000 && (t = this.nextPage()) != null;) await this.page(t, true);
      this.failed = false;
    } catch { this.failed = true; this.retryAt = Date.now() + 3000; } finally { this.following = false; }
  }

  // Every message between two positions in seconds, for saving with a clip.
  async range(from, to) {
    from = Math.max(0, Math.floor(from));
    for (let i = 0; i < 12 && !this.none; i++) {
      const next = this.gapAfter(from);
      if (next >= to || next >= this.duration) break;
      await this.page(next, true);
    }
    return { messages: this.messages.slice(this.index(from), this.index(to)), emotes: this.emotes || {}, none: !!this.none };
  }

  // Messages per step across the whole video. Parts not read yet are drawn from the parts around them.
  heat() {
    this.wanted = Date.now();
    this.scan();
    const step = Math.max(5, Math.ceil(this.duration / 2400)), n = Math.ceil(this.duration / step);
    const counts = new Array(n).fill(null);
    for (const [a, b] of this.covered) for (let i = Math.ceil(a / step); (i + 1) * step <= b || (b >= this.duration && i < n); i++) counts[i] = 0;
    // A busy page can be shorter than one step, so scale it up instead of losing it.
    for (const [a, b] of this.covered) {
      const i = Math.min(n - 1, Math.floor((a + b) / 2 / step));
      if (counts[i] === null && b > a) counts[i] = Math.round((this.index(b) - this.index(a)) / (b - a) * step);
    }
    const whole = new Set(counts.flatMap((c, i) => (c === 0 ? [i] : [])));
    for (const m of this.messages) { const i = Math.floor(m.t / step); if (whole.has(i)) counts[i]++; }
    const read = counts.map((c) => c !== null);
    let last = -1;
    for (let i = 0; i <= n; i++) {
      if (i < n && counts[i] === null) continue;
      const a = last < 0 ? counts[i] ?? 0 : counts[last], b = i < n ? counts[i] : a;
      for (let k = last + 1; k < i; k++) counts[k] = Math.round(a + (b - a) * ((k - last) / (i - last)));
      last = i;
    }
    return { start: 0, step, counts, read, done: !!this.done, none: !!this.none };
  }

  async scan() {
    if (this.scanning || this.done || this.none) return;
    this.scanning = true;
    try {
      // Coarse first, then halfway between, so the whole bar fills in early.
      for (let gap = Math.max(60, this.duration / 60); this.scanned < (this.maxScan || MAX_SCAN); gap /= 2) {
        let hit = false;
        for (let t = gap / 2; t < this.duration; t += gap) {
          if (this.gapAfter(t) > t) continue;
          if (Date.now() - this.wanted > 10000 || this.none) return;
          if (this.scanned++ >= (this.maxScan || MAX_SCAN)) break;
          hit = true;
          await this.page(Math.floor(t), false);
        }
        if (!hit && gap < 10) break;
        if (gap < 4) break;
      }
      this.done = true;
    } catch { this.wanted = 0; } finally { this.scanning = false; }
  }

  index(t) { let a = 0, b = this.messages.length; while (a < b) { const m = (a + b) >> 1; if (this.messages[m].t < t) a = m + 1; else b = m; } return a; }
  gapAfter(t) { const c = this.covered.find(([a, b]) => a <= t && t < b); return c ? c[1] : t; }
  cover(a, b) {
    const out = [];
    for (const c of this.covered) if (c[1] < a || c[0] > b) out.push(c); else { a = Math.min(a, c[0]); b = Math.max(b, c[1]); }
    this.covered = [...out, [a, b]].sort((x, y) => x[0] - y[0]);
  }

  // One request at a time; what the person is looking at jumps ahead of the background scan.
  page(offset, first) {
    return new Promise((resolve, reject) => {
      this.queue[first ? 'unshift' : 'push']({ offset, resolve, reject });
      this.pump();
    });
  }
  async pump() {
    if (this.busy) return;
    this.busy = true;
    while (this.queue.length) {
      const q = this.queue.shift();
      if (this.none) { q.resolve(null); continue; }
      try { q.resolve(this.gapAfter(q.offset) > q.offset ? null : await this.load(q.offset)); } catch (e) { q.reject(e); }
      await new Promise((r) => setTimeout(r, GAP));
    }
    this.busy = false;
  }

  async load(offset) {
    const res = await fetch(URL, {
      method: 'POST', headers: { 'Content-Type': 'application/json', 'Client-ID': CLIENT_ID }, signal: AbortSignal.timeout(12000),
      body: JSON.stringify({ operationName: 'VideoCommentsByOffsetOrCursor', variables: { videoID: this.id, contentOffsetSeconds: offset },
        extensions: { persistedQuery: { version: 1, sha256Hash: HASH } } }),
    });
    const body = await res.json().catch(() => ({}));
    // If Twitch wants proof of a real browser, that's a no. Leave chat replay off for this video.
    if ([401, 403].includes(res.status) || /integrity/i.test(JSON.stringify([body.errors, body.message, body.extensions?.challenge ? 'integrity' : '']))) {
      this.none = true; throw new Error('Twitch is not sharing chat replay for this video.');
    }
    const video = res.ok ? body.data?.video : null;
    const edges = video?.comments?.edges, info = video?.comments?.pageInfo;
    // Twitch says "slow down" with an empty page that looks just like a video without chat.
    if (!edges || (!edges.length && !info?.hasNextPage && !info?.hasPreviousPage)) {
      if (++this.refused >= 3) { this.none = true; throw new Error('Chat replay is not available right now.'); }
      await new Promise((r) => setTimeout(r, edges ? PAUSE : 1500));
      return this.load(offset);
    }
    this.refused = 0;
    if (!this.emotes && video.creator?.id) { this.emotes = {}; loadEmotes(video.creator.id).then((e) => { this.emotes = e || {}; }).catch(() => {}); }
    let last = offset;
    const fresh = [];
    for (const { node } of edges) {
      last = Math.max(last, node.contentOffsetSeconds);
      if (!node.commenter || this.ids.has(node.id)) continue;
      this.ids.add(node.id);
      const parts = node.message?.fragments || [];
      fresh.push({ n: ++this.n, t: node.contentOffsetSeconds, login: node.commenter.login, name: node.commenter.displayName || node.commenter.login, color: node.message?.userColor || null,
        badges: (node.message?.userBadges || []).map((b) => b.setID).filter(Boolean), text: parts.map((p) => p.text).join(''),
        emotes: parts.filter((p) => p.emote?.emoteID).map((p) => ({ id: p.emote.emoteID, name: p.text.trim() })) });
    }
    if (fresh.length) this.messages = [...this.messages, ...fresh].sort((a, b) => a.t - b.t || a.n - b.n);
    // The last second on a page can be cut short, so it is only counted when nothing follows.
    if (info?.hasNextPage) this.span = last - offset;
    this.cover(offset, info?.hasNextPage ? Math.max(last, offset + 1) : this.duration);
  }
}

module.exports = { VodChat };
