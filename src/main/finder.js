// Finds moments worth clipping from how chat reacts and how loud the stream gets.
// Works on one clock in ms: wall time for live streams, time into the video for past ones.
const { read, sum, TYPES } = require('./signals');

const WINDOW = 8000;     // how much chat is judged at once
const LAG = 6000;        // chat reacts this long after it happens on stream
const LOOKBACK = 240000; // what counts as normal comes from this much chat before
const LEVELS = { few: 62, normal: 46, many: 32 };
const LABEL = { funny: 'laughing', hype: 'hyped', shock: 'shocked', fail: 'calling it a fail', sad: 'sad' };

const median = (l) => { if (!l.length) return 0; const s = [...l].sort((a, b) => a - b); return s[s.length >> 1]; };
const spread = (l, m) => 1.48 * median(l.map((x) => Math.abs(x - m)));
const ramp = (x, from, to) => Math.min(1, Math.max(0, (x - from) / (to - from)));
const times = (x) => `${x >= 10 ? Math.round(x) : x.toFixed(1)}x`;

// How unusual x is next to what came before. Quiet chats need a few more people before anything counts.
function unusual(x, before) { const m = median(before); return (x - m) / Math.max(Math.sqrt(m + 1.5), spread(before, m)); }

// now: sum() of the last stretch. before: sums of the minutes leading up to it. loud: { by } dB above normal. events: raids and gifts close by.
function judge(now, before, { loud = null, raid = false, gifts = 0, weigh = {} } = {}) {
  const w = { people: 1, reactions: 1, clip: 1, loud: 1, ...weigh };
  const users = before.map((b) => b.users), usual = median(users), z = unusual(now.users, users), reasons = [];
  let score = 45 * w.people * ramp(z, 2, 11);
  const faster = now.users / Math.max(usual, 1);
  if (z > 2) reasons.push({ type: 'chat', label: `${times(faster)} more people typing`, value: score });
  let type = 'chat', best = 0;
  for (const k of TYPES) {
    const kz = unusual(now[k], before.map((b) => b[k])), share = now[k] / Math.max(now.users, 1), p = 28 * w.reactions * ramp(kz, 2, 9) * ramp(share, 0.05, 0.3);
    if (p > best) { best = p; type = k; }
  }
  if (best > 6) { score += best; reasons.push({ type, label: `${Math.round(now[type])} people ${LABEL[type]}`, value: best }); } else type = 'chat';
  const usualClip = median(before.map((b) => b.clip)), clip = now.clip - usualClip;
  if (clip >= 2 && w.clip) { const p = 30 * w.clip * ramp(clip, 1, 7); score += p; reasons.push({ type: 'clip', label: `${now.clip} people said clip it`, value: p }); if (clip >= 5) type = 'clip'; }
  const mz = unusual(now.mine || 0, before.map((b) => b.mine || 0));
  if (now.mine >= 2 && mz > 1.5) { const p = 35 * ramp(mz, 0.5, 5); score += p; reasons.push({ type: 'mine', label: `${Math.round(now.mine)} people used your trigger words`, value: p }); }
  if (now.most >= 5 && now.same > 0.25 && z > 2) { const p = 10 * ramp(now.same, 0.2, 0.6); score += p; reasons.push({ type: 'word', label: `everyone typing ${now.word}`, value: p }); }
  if (loud && loud.by >= 6 && w.loud) { const p = 18 * w.loud * ramp(loud.by, 4, 16); score += p * (score > 15 ? 1 : 0.4); reasons.push({ type: 'loud', label: `${Math.round(loud.by)} dB louder than usual`, value: p }); if (type === 'chat' && p > 9) type = 'loud'; }
  // Things that make chat jump without anything worth clipping.
  if (now.votes / Math.max(now.users, 1) > 0.35) { score *= 0.35; reasons.push({ type: 'vote', label: 'looks like a chat vote', value: -1 }); }
  else if (now.asked) { score *= 0.35; reasons.push({ type: 'vote', label: `looks like a giveaway or an answer (${now.word})`, value: -1 }); }
  if (raid) { score *= 0.5; reasons.push({ type: 'raid', label: 'a raid just came in', value: -1 }); }
  if (gifts >= 5) { score *= 0.6; reasons.push({ type: 'gifts', label: `${gifts} subs just gifted`, value: -1 }); }
  reasons.sort((a, b) => b.value - a.value);
  return { score: Math.round(Math.min(100, score)), z, faster, type, word: now.word, alone: now.alone, reasons: reasons.map(({ type: t, label }) => ({ type: t, label })) };
}

const TITLES = { funny: 'Chat is laughing', hype: 'Chat is hyped', shock: 'Chat is shocked', fail: 'Chat is calling it a fail', sad: 'Chat is sad', clip: 'Chat wants this clipped', loud: 'The stream got loud', chat: 'Chat went off' };
const titleOf = (v) => (v.type !== 'clip' && v.type !== 'loud' && v.word && v.alone && v.reasons.some((r) => r.type === 'word') ? `Chat spammed ${v.word}` : TITLES[v.type]);

// Loudness over time, in half-second steps of dB.
class Levels {
  constructor(step = 500) { this.step = step; this.at = new Map(); }
  add(start, list) { list.forEach((v, i) => this.at.set(Math.round(start / this.step) + i, v)); }
  between(a, b) { const out = []; for (let k = Math.floor(a / this.step); k < b / this.step; k++) { const v = this.at.get(k); if (v != null) out.push([k * this.step, v]); } return out; }
  // The loudest second in a stretch, and how far it stands out from the two minutes before.
  peak(a, b) {
    const usual = this.between(a - 120000, a).map((x) => x[1]).filter((v) => v > -60), here = this.between(a, b);
    if (usual.length < 60 || here.length < 4) return null;
    let at = 0, top = -99;
    for (let i = 1; i < here.length; i++) { const v = (here[i][1] + here[i - 1][1]) / 2; if (v > top) { top = v; at = here[i - 1][0]; } }
    const sorted = usual.sort((x, y) => x - y);
    return { at, by: top - sorted[Math.floor(sorted.length * 0.6)] };
  }
  // The quietest spot, which is usually a breath between sentences.
  quiet(a, b) {
    const l = this.between(a, b); let best = null, low = 99;
    for (const [t, v] of l) if (v < low) { low = v; best = t; }
    return best;
  }
  trim(before) { const k = before / this.step; for (const t of this.at.keys()) { if (t < k) this.at.delete(t); else break; } }
}

// Ready-made cut: a run-up that starts on a pause, and an ending once chat has had its laugh.
const CUT = { before: 14, after: 9, min: 15, max: 60 }; // seconds
function cutPoints(at, calm, levels, max = Infinity, cut = {}) {
  const c = { ...CUT, ...cut }, lead = c.before * 1000, start = levels?.quiet(at - lead - Math.min(6000, lead / 2), at - lead + Math.min(5000, lead / 2)) ?? at - lead;
  let end = Math.min(Math.max(at + c.after * 1000, calm - LAG), start + Math.max(c.min, c.max - 4) * 1000);
  end = levels?.quiet(end, end + 4000) ?? end;
  return { start: Math.max(0, Math.round(start)), end: Math.round(Math.min(max, Math.max(end, start + c.min * 1000))) };
}

const linesOf = (list, v) => {
  const seen = new Set(), out = [], fits = (l) => l.s.clip || l.s.kinds.has(v.type) || (v.word && l.s.words.includes(v.word));
  for (const l of [...list.filter(fits), ...list]) { const k = l.text.toLowerCase(); if (seen.has(k) || l.text.length > 120) continue; seen.add(k); out.push({ name: l.name, text: l.text }); if (out.length === 3) break; }
  return out;
};

// Follows chat as it comes in. onMoment is called when one starts, when it grows, and once more when it's over.
class Finder {
  constructor({ start, levels = new Levels(), level = () => 'normal', prefs = () => ({}), emotes = () => null, onMoment = () => {} }) {
    Object.assign(this, { began: start, levels, level, prefs, emotes, onMoment });
    this.lines = []; this.sums = []; this.trail = []; this.events = []; this.open = null; this.last = null; this.tick = null;
  }

  add(m) {
    if (m.notice) this.events.push({ at: m.ts, ...m.notice });
    const s = read(m, this.prefs(), this.emotes());
    if (s) this.lines.push({ ts: m.ts, who: m.login, name: m.name, text: m.text, s });
  }

  window(t) { const out = []; for (let i = this.lines.length - 1; i >= 0 && this.lines[i].ts > t - WINDOW - 5000; i--) if (this.lines[i].ts <= t && this.lines[i].ts > t - WINDOW) out.push(this.lines[i]); return out.reverse(); }

  // Judges every whole second up to t.
  to(t) {
    this.tick ??= this.began;
    if (t - this.tick > 60000) this.tick = t - 60000;
    while (this.tick + 1000 <= t) this.step(this.tick += 1000);
  }

  step(t) {
    const list = this.window(t), now = sum(list, WINDOW), before = this.sums.filter((s) => s.t <= t - 16000 && s.t > t - LOOKBACK).map((s) => s.v);
    if (Math.round(t / 1000) % 4 === 0 && t - this.began >= WINDOW) this.sums.push({ t, v: now });
    if (Math.round(t / 1000) % 30 === 0) { this.lines = this.lines.filter((l) => l.ts > t - 90000); this.sums = this.sums.filter((s) => s.t > t - LOOKBACK); this.events = this.events.filter((e) => e.at > t - 120000); this.levels.trim(t - 400000); }
    if (before.length < 12) return;
    const v = judge(now, before, { loud: this.levels.peak(t - 18000, t - 2000), ...near(this.events, t), weigh: this.prefs().weigh });
    this.onScore?.(t, v.score);
    this.trail.push({ t, z: v.z }); if (this.trail.length > 60) this.trail.shift();
    const bar = LEVELS[this.level()] || LEVELS.normal, o = this.open;
    if (!o) {
      if (v.score < bar || !(v.z > 2 || v.reasons.some((r) => r.type === 'mine'))) return;
      if (this.last && t - this.last.until < 12000) return;
      let i = this.trail.length - 1;
      while (i > 0 && t - this.trail[i].t < 15000 && this.trail[i - 1].z > 1.5) i--;
      this.open = { id: `h${Math.round(t)}`, onset: this.trail[i].t, top: v, topAt: t, low: 0, list, before };
      return this.tell(t, true);
    }
    if (v.score > o.top.score) { const grew = v.score - o.told >= 4; o.top = v; o.topAt = t; o.list = list; if (grew) this.tell(t, true); }
    o.low = v.score < o.top.score * 0.5 || v.z < 1.5 ? o.low + 1 : 0;
    if (o.low >= 5 || t - o.onset > 50000) { this.tell(t - o.low * 1000, false); this.last = { until: t }; this.open = null; }
  }

  tell(calm, live) {
    const o = this.open; o.told = o.top.score;
    this.onMoment(shape(o.id, o.onset, calm, o.top, o.list, this.levels, live, undefined, this.prefs().cut));
  }
}

function shape(id, onset, calm, v, list, levels, live = false, max, cut) {
  const peak = levels.peak(onset - 14000, onset + 1000), at = Math.max(0, peak?.by >= 6 ? peak.at : onset - LAG);
  return { id, kind: 'heat', type: v.type, at, ...cutPoints(at, calm, levels, max, cut), score: v.score, strength: Number(v.faster.toFixed(1)), word: v.word, title: titleOf(v), reasons: v.reasons, lines: linesOf(list, v), live };
}
const near = (events, t) => ({ raid: events.some((e) => e.kind === 'raid' && e.at > t - 60000 && e.at <= t), gifts: events.filter((e) => e.kind === 'sub' && e.at > t - 25000 && e.at <= t).reduce((n, e) => n + e.n, 0) });

module.exports = { Finder, Levels, judge, shape, near, LEVELS, WINDOW, LAG };
