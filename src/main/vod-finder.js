// Finds the best moments of a past stream. Twitch only hands out chat replay a page at a time, so busy streams are sampled
// first, then the most promising spots are read in full and judged the same way as a live stream.
const { Finder, Levels, judge, shape, LEVELS, WINDOW } = require('./finder');
const { read, sum } = require('./signals');
const { loudness } = require('./loudness');
const { parseMedia } = require('./hls');
const { STEP, row, inOrder, loudRow, viewerRow, ranked } = require('./series');

const IDLE = 20000; // stop working this long after the screen stops asking
class Fixed extends Levels { trim() {} }
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

class VodFinder {
  constructor(tracker, v) {
    this.tracker = tracker; this.core = tracker.core; this.v = v; this.levels = new Fixed();
    this.moments = []; this.checked = new Map(); this.done = false; this.made = []; this.muted = []; this.lines = new Map(); this.asked = Date.now();
    this.run().catch((e) => console.error('vod moments', e.message));
  }

  get length() { return this.v.duration * 1000; }
  close() { this.closed = true; }
  // On when Moment finder is on for this streamer, or was asked to look through just this stream. Off, chat is still read for the timeline.
  get on() { return !!this.asked1 || this.tracker.finding(this.v.meta.login); }
  turnOn() { this.asked1 = true; this.touch(); }
  touch() { this.asked = Date.now(); }
  // Waits while nobody is looking. False once closed.
  async awake() { while (!this.closed && Date.now() - this.asked > IDLE) await sleep(1000); return !this.closed; }

  async run() {
    const { chat, id } = this.v, tw = this.core.twitch;
    const extras = Promise.all([
      this.tracker.madeBy(id, 300000).then((l) => { this.made = l.map((c) => ({ ...c, at: c.offset * 1000 })); }).catch(() => {}),
      ...(this.v.meta.site === 'kick' ? [] : [tw.muted(id).then((l) => { this.muted = l; }).catch(() => {})]),
    ]);
    const sound = this.listen().catch(() => {});
    while (await this.awake() && !chat.done && !chat.none) { chat.heat(); if (this.on) this.early(); await sleep(2000); }
    await extras;
    while (!this.on && await this.awake()) { this.idle = true; await sleep(500); }
    this.idle = false;
    // The best guesses are read properly, best first. Sound can still be loading for later ones, so they're judged once more at the end.
    const most = Math.min(60, Math.max(8, Math.ceil(this.length / 3600e3 * 14)));
    for (let n = 0; n < most && await this.awake(); n++) {
      const next = this.guess().find((g) => ![...this.checked.keys()].some((t) => Math.abs(t - g.t) < 30000));
      if (!next) break;
      this.checked.set(next.t, []);
      if (!chat.none) await this.readAll(next.t / 1000 - 45, next.t / 1000 + 40);
      this.checked.set(next.t, this.look(next.t));
      this.collect(); this.progress = (n + 1) / most;
    }
    await sound;
    for (const t of this.checked.keys()) this.checked.set(t, this.look(t));
    this.collect();
    this.done = !this.closed;
  }

  // While chat is still being read, spots that happen to be complete are shown already.
  early() {
    const { chat } = this.v;
    let n = 0;
    for (const g of this.guess().slice(0, 40)) {
      const a = Math.max(0, g.t / 1000 - 45), b = Math.min(this.v.duration, g.t / 1000 + 40);
      if (g.score < 30 || chat.gapAfter(a) < b || [...this.checked.keys()].some((t) => Math.abs(t - g.t) < 30000)) continue;
      this.checked.set(g.t, this.look(g.t));
      if (++n === 5) break;
    }
    if (n) this.collect();
  }

  async readAll(a, b) {
    const { chat } = this.v; a = Math.max(0, Math.floor(a)); b = Math.min(this.v.duration, b);
    for (let i = 0; i < 80 && !chat.none && await this.awake(); i++) { const next = chat.gapAfter(a); if (next >= b) return; await chat.page(next, false).catch(() => {}); a = Math.max(a, next); }
  }

  line(m) { let l = this.lines.get(m.n); if (l === undefined) { const s = read(m, this.tracker.prefs(), this.v.chat.emotes); this.lines.set(m.n, l = s && { ts: m.t * 1000, who: m.login, name: m.name, text: m.text, s }); } return l; }
  chatIn(a, b) { const { chat } = this.v; return chat.messages.slice(chat.index(a / 1000), chat.index(b / 1000)).map((m) => this.line(m)).filter(Boolean); }

  // Eight-second looks at every part of chat read so far. Pages shorter than that are scaled up.
  looks() {
    const out = [], { chat } = this.v, key = chat.covered.length + chat.messages.length;
    if (this.lookKey === key) return this.lookList;
    for (const [a, b] of chat.covered) {
      const from = a * 1000, to = Math.max(b, a + 1) * 1000;
      if (to - from <= WINDOW) { if (to - from >= 1000) out.push({ t: to, v: sum(this.chatIn(from, to), to - from) }); continue; }
      for (let t = from + WINDOW; t <= to; t += WINDOW / 2) out.push({ t, v: sum(this.chatIn(t - WINDOW, t), WINDOW) });
    }
    this.lookKey = key;
    return this.lookList = out;
  }

  // What's normal around a spot, from both sides since the whole stream is there.
  usual(t, looks) {
    let near = looks.filter((l) => Math.abs(l.t - t) < 360000 && Math.abs(l.t - t) > 25000);
    if (near.length < 12) near = looks.filter((l) => Math.abs(l.t - t) > 25000).sort((a, b) => Math.abs(a.t - t) - Math.abs(b.t - t)).slice(0, 20);
    return near.map((l) => l.v);
  }

  // Spots worth reading in full, best first. Also keeps the score line for the timeline.
  guess() {
    const looks = this.looks(), scored = [];
    for (const l of looks) { const b = this.usual(l.t, looks); if (b.length >= 8) scored.push({ t: l.t, score: judge(l.v, b, { loud: this.levels.peak(l.t - 18000, l.t - 2000), weigh: this.tracker.prefs().weigh }).score }); }
    // Spots other people clipped are worth a look even when chat was only sampled nearby.
    for (const g of groups(this.made)) scored.push({ t: g.at + 8000, score: Math.min(60, 15 + g.list.length * 8 + Math.log10(1 + g.views) * 6), made: true });
    this.scored = scored.filter((s) => !s.made);
    const out = [];
    for (const s of scored.sort((a, b) => b.score - a.score)) if (s.score >= 18 && !out.some((o) => Math.abs(o.t - s.t) < 30000)) out.push(s);
    return out;
  }

  look(t) {
    const found = new Map(), from = Math.max(0, t - 45000), to = Math.min(this.length, t + 40000), before = this.usual(t, this.looks());
    if (before.length < 8) return [];
    const f = new Finder({ start: from, levels: this.levels, level: () => 'many', prefs: () => this.tracker.prefs(), onMoment: (m) => found.set(m.id, m) });
    f.sums = Array.from({ length: Math.max(12, Math.min(before.length, 50)) }, (_, i) => ({ t: from - 1000 - i * 4000, v: before[i % before.length] }));
    f.lines = this.chatIn(from, to);
    f.to = null;
    for (let s = from + 1000; s <= to; s += 1000) f.step(s);
    if (f.open) f.tell(to, false);
    const list = [...found.values()];
    // A spot people clipped counts even when chat stayed calm.
    const g = groups(this.made).find((x) => Math.abs(x.at + 8000 - t) < 25000);
    if (g && !list.some((m) => Math.abs(m.at - g.at) < 30000)) {
      const now = sum(this.chatIn(g.at - 1000, g.at + 7000), WINDOW), v = judge(now, before, { loud: this.levels.peak(g.at - 12000, g.at + 6000), weigh: this.tracker.prefs().weigh });
      list.push(shape(`c${Math.round(g.at)}`, g.at + 6000, g.at + 18000, v, this.chatIn(g.at - 5000, g.at + 12000), this.levels, false, this.length, this.tracker.prefs().cut));
    }
    return list;
  }

  collect() {
    const bar = LEVELS[this.core.settings.momentLevel] || LEVELS.normal, all = [];
    for (const m of [...this.checked.values()].flat()) {
      const made = this.made.filter((c) => c.at > m.start - 15000 && c.at < m.end + 15000), views = made.reduce((n, c) => n + c.views, 0), x = { ...m, reasons: [...m.reasons], end: Math.min(m.end, this.length) };
      if (made.length) {
        x.score = Math.min(100, Math.round(x.score + Math.min(30, 6 + made.length * 4 + Math.log10(1 + views) * 3)));
        x.reasons.unshift({ type: 'made', label: `${made.length === 1 ? '1 clip' : `${made.length} clips`} already made here, ${views} views` });
        if (x.type === 'chat') x.title = 'Other people clipped this';
      }
      x.id = `v${this.v.id}-${Math.round(x.at / 1000)}`;
      if (x.score >= bar && this.tracker.wanted(x)) all.push(x);
    }
    const out = [];
    for (const m of all.sort((a, b) => b.score - a.score)) if (!out.some((o) => Math.min(o.end, m.end) - Math.max(o.start, m.start) > 5000)) out.push(m);
    this.moments = out.sort((a, b) => a.at - b.at);
  }

  // The whole stream's sound, from the small audio-only copy.
  async listen() {
    const a = this.v.audio;
    if (!a) return;
    const res = await fetch(a.url, { headers: a.http_headers, signal: AbortSignal.timeout(15000) });
    if (!res.ok) return;
    const list = parseMedia(await res.text(), a.url).segments, groupsOf = [];
    let t = 0;
    for (const s of list) { s.t = t; t += s.dur; }
    for (let i = 0; i < list.length;) { const g = [list[i++]]; while (i < list.length && g.length < 12 && list[i].map === g[0].map && !list[i].disc) g.push(list[i++]); groupsOf.push(g); }
    const get = async (url) => { for (let i = 0; i < 3; i++) { try { const r = await fetch(url, { headers: a.http_headers, signal: AbortSignal.timeout(20000) }); if (r.ok) return Buffer.from(await r.arrayBuffer()); } catch {} await sleep(500); } throw new Error('A piece of sound is missing.'); };
    let next = 0;
    await Promise.all([0, 1, 2].map(async () => {
      while (next < groupsOf.length && await this.awake()) {
        const g = groupsOf[next++];
        try { this.levels.add(g[0].t * 1000, await loudness(await Promise.all([...(g[0].map ? [g[0].map] : []), ...g.map((s) => s.url)].map(get)))); } catch {}
      }
    }));
  }

  result() { this.touch(); if (!this.on) return { off: true, moments: [], done: false, progress: 0 }; return { moments: this.moments, done: this.done, progress: this.done ? 1 : 0.5 * (this.v.chat.none || this.v.chat.done ? 1 : Math.min(0.95, this.v.chat.scanned / 300)) + 0.5 * (this.progress || 0) }; }

  activity() {
    this.touch();
    const { v } = this, to = this.length, n = Math.ceil(to / STEP), { chat } = v, key = `${chat.covered.length}/${chat.messages.length}`;
    if (this.rowKey !== key) {
      // Steps with no chat read yet stay marked as unread. Busy pages shorter than a step are scaled up.
      const c = Object.fromEntries(['messages', 'chatters', 'funny', 'hype', 'shock'].map((k) => [k, Array(n).fill(0)])), read = Array(n).fill(false), spikes = Array(n).fill(0);
      for (let i = 0; i < n; i++) {
        const a = i * STEP / 1000, b = Math.min(v.duration, a + STEP / 1000);
        const parts = chat.covered.filter(([x, y]) => x < b && y > a).map(([x, y]) => [Math.max(x, a), Math.min(y, b)]), have = parts.reduce((s, [x, y]) => s + y - x, 0);
        if (have < 1) continue;
        const lines = parts.flatMap(([x, y]) => chat.messages.slice(chat.index(x), chat.index(y))), k = (b - a) / have, who = new Set();
        read[i] = true; c.messages[i] = Math.round(lines.length * k);
        for (const m of lines) { who.add(m.login); const s = this.line(m)?.s; if (s) for (const x of ['funny', 'hype', 'shock']) if (s.kinds.has(x)) c[x][i] += k; }
        c.chatters[i] = Math.round(who.size * k);
        for (const x of ['funny', 'hype', 'shock']) c[x][i] = Math.round(c[x][i]);
      }
      this.guess();
      for (const s of this.scored) { const i = Math.min(n - 1, Math.floor((s.t - 4000) / STEP)); if (i >= 0) spikes[i] = Math.max(spikes[i], s.score); }
      this.rowKey = key; this.rows = { ...c, read, spikes };
    }
    const r = this.rows, base = { start: 0, step: STEP, read: r.read }, series = (k) => ({ ...base, counts: r[k], top: Math.max(1, ...r[k]) }), any = (k) => (r[k].some(Boolean) ? row(k, series(k)) : null), has = !chat.none || r.read.some(Boolean);
    const started = v.meta.startedAt, seen = started ? this.tracker.finds.viewers(v.meta.login, started - 60000, started + to).map((x) => ({ ...x, at: x.at - started })) : [], top = Math.max(1, ...this.made.map((c) => c.views));
    return { from: 0, to, done: this.done || (!!this.idle && !this.on), rows: inOrder([
      has || this.moments.length ? row('spikes', { ...series('spikes'), top: 100, line: LEVELS[this.core.settings.momentLevel] || LEVELS.normal, items: ranked(this.on ? this.moments : []) }) : null,
      this.made.length ? row('clips', { items: this.made.map((c) => ({ at: c.at, label: `${c.title || 'Clip'}, ${c.views} views${c.by ? `, by ${c.by}` : ''}`, size: Math.max(0.15, Math.sqrt(c.views / top)), url: c.url })) }) : null,
      has ? row('messages', series('messages')) : null, has ? row('chatters', series('chatters')) : null, any('funny'), any('hype'), any('shock'),
      loudRow(this.levels, 0, to), viewerRow(seen, 0, to),
      v.meta.chapters.length ? row('category', { items: v.meta.chapters.map((c) => ({ at: c.start * 1000, end: c.end * 1000, label: c.title })) }) : null,
      this.muted.length ? row('muted', { items: this.muted.map((m) => ({ at: m.start * 1000, end: m.end * 1000, label: 'Muted by Twitch' })) }) : null,
    ]) };
  }
}

// Clips made within 25 seconds of each other are of the same thing.
function groups(made) {
  const out = [];
  for (const c of [...made].sort((a, b) => a.at - b.at)) { const g = out.at(-1); if (g && c.at - g.at < 25000) { g.list.push(c); g.views += c.views; } else out.push({ at: c.at, list: [c], views: c.views }); }
  return out;
}

module.exports = { VodFinder, groups };
