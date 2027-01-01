// Where a video may be cut without sounding broken, and the check of every cut. Plain arithmetic, no state. The Auto Clipper and the
// Editor's assistant both go by it. What to keep is the AI's to decide; this only keeps its cuts from landing badly.
//
// words: [{ t, d, w }]. sound: { step, db } from hearing.js, how loud the file is every `step` seconds, or null when it isn't known.
// parts: [{ a, b, zoom?, … }], in order, all in seconds of the same file.
// (The 30 to 200 ms of room at an edge and the fade on every join follow github.com/browser-use/video-use; the words and code are ours.)
const { CUES } = require('./sound-names');
const UNDER = 24; // dB under the talking: from here down nothing worth hearing is left
const JOIN = 0.3; // two parts with less than this between them are one: a jump that short only looks like a mistake
const TINY = 1; // seconds; a shorter piece between two cuts flickers by
const REACH = 6; // how far an edge may move to get to the end of a sentence
const RESTORE = 2.5; // a sound without words is put back when the hole it fell in is no longer than this
const RESTORECUE = 4; // the same for one the sound model names: a laugh, an alert, a shot
const CUE = 3; // how far an edge may move to let such a sound finish
const FADE = 0.02; // the fade on each side of a join, so it doesn't click

const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const round = (x) => Math.round(x * 1000) / 1000;
const end = (w) => w.t + w.d;
const DOT = /[.!?…。！？]["'”’)\]]*$/;
const together = (a, b) => a.clip === b.clip && Math.abs(b.a - a.b) < 0.002; // split for a zoom, not cut

// How loud the talking is: a word three quarters up the list, as words the recogniser placed a little wrong are half silence.
function voiceLevel({ db, step }, words) {
  const each = words.map((w) => db.slice(Math.round(w.t / step), Math.round(end(w) / step))).filter((x) => x.length).map((x) => 10 * Math.log10(x.reduce((n, v) => n + 10 ** (v / 10), 0) / x.length)).filter((v) => v > -50).sort((x, y) => x - y);
  if (each.length > 2) return each[Math.floor(each.length * 0.75)];
  // Nobody talks: the loud tenth of what there is.
  return db.length ? [...db].sort((x, y) => x - y)[Math.floor(db.length * 0.9)] : -20;
}

// The stretches where nothing is heard: [[from, to]]. A single tick of the mouse doesn't end one.
function quietRuns(sound, words, least = 0.1) {
  if (!sound?.db?.length) return [];
  const { db, step } = sound, under = Math.max(-70, voiceLevel(sound, words) - UNDER), out = [];
  let from = null, loud = 0;
  for (let i = 0; i <= db.length; i++) {
    if (i < db.length && db[i] < under) { from ??= i; loud = 0; continue; }
    if (from === null) continue;
    if (i < db.length && ++loud * step <= 0.041) continue;
    const to = i < db.length ? i - loud + 1 : i - loud;
    if ((to - from) * step >= least) out.push([round(from * step), round(to * step)]);
    from = null; loud = 0;
  }
  return out;
}

// Everything the functions below look at, worked out once. events: [{ from, to, name, sure }] from sounds.js, or null without the sound
// model; then loudness alone decides.
function listenTo(words, sound, duration, events = null) {
  const said = (words || []).filter((w) => w.w).sort((x, y) => x.t - y.t), dots = said.filter((w) => DOT.test(w.w)).length;
  // Some languages come without full stops; there a pause ends a sentence.
  const pause = dots * 60 >= said.length ? 0.9 : 0.45;
  const last = said.map((w, i) => !said[i + 1] || DOT.test(w.w) || said[i + 1].t - end(w) >= pause);
  return { words: said, last, first: said.map((_, i) => !i || last[i - 1]), sound: sound?.db?.length ? sound : null, quiet: quietRuns(sound, said), duration, events: events || [], cues: (events || []).filter((e) => CUES.has(e.name)) };
}

const quietAt = (h, t) => h.quiet.find(([a, b]) => t >= a - 0.001 && t <= b + 0.001);
function quietest(h, from, to) {
  if (!h.sound || to <= from) return null;
  const { db, step } = h.sound;
  let best = null, low = Infinity;
  for (let i = Math.max(0, Math.ceil(from / step)); (i + 0.5) * step <= to && i < db.length; i++) if (db[i] < low) { low = db[i]; best = (i + 0.5) * step; }
  return best;
}
// The place to stop after word i, and to begin before it. The recogniser knows where a word starts better than where it ends, so
// the sound decides: the first quiet after it (a laugh on its heels is let out), or the softest moment between the two words.
function after(h, i) {
  const w = h.words[i], next = h.words[i + 1], most = Math.min(next ? next.t : h.duration, h.duration), stop = Math.min(end(w), most);
  if (!h.sound) return clamp(stop + 0.1, w.t, Math.max(w.t, most));
  const lo = w.t + Math.max(0.08, (stop - w.t) * 0.6), q = h.quiet.find(([a, b]) => b > lo && a < Math.min(most, stop + 1.2) && (b > stop - 0.05 || b - a >= 0.2));
  if (q) return Math.min(Math.max(q[0], lo) + 0.12, q[1], h.duration);
  return quietest(h, stop - 0.08, Math.min(most + 0.02, stop + 0.25)) ?? stop;
}
function before(h, i) {
  const w = h.words[i], prev = h.words[i - 1], lo = prev ? Math.min(end(prev), w.t) : 0;
  if (!h.sound) return clamp(w.t - 0.05, lo, w.t);
  const q = h.quiet.findLast(([a, b]) => a < w.t + 0.04 && b > Math.max(prev ? prev.t + prev.d * 0.6 : 0, w.t - 0.5));
  if (q) return Math.max(q[0], Math.min(q[1], w.t + 0.04) - 0.08);
  return quietest(h, Math.max(lo - 0.08, w.t - 0.2, 0), w.t + 0.04) ?? Math.max(lo, w.t - 0.05);
}

// The sentence a moment falls in: [first word, last word], or null between two. A breath to either side counts as between.
function sentenceAt(h, t) {
  const i = h.words.findIndex((w, k) => t < end(w) - 0.02 || (!h.last[k] && t < h.words[k + 1].t));
  if (i < 0) return null;
  let a = i, b = i;
  while (!h.first[a]) a--;
  while (!h.last[b]) b++;
  return t > h.words[a].t + 0.02 ? [a, b] : null;
}
// Without a sentence's end in reach: the longest breath in it nearby.
function breath(h, t, [a, b]) {
  let best = -1, most = 0.12;
  for (let i = a; i < b; i++) { const g = h.words[i + 1].t - end(h.words[i]), far = Math.abs(end(h.words[i]) - t); if (far < 3 && g + (/[,;:]$/.test(h.words[i].w) ? 0.2 : 0) - far * 0.03 > most) { most = g + (/[,;:]$/.test(h.words[i].w) ? 0.2 : 0) - far * 0.03; best = i; } }
  return best;
}
// A moment that is in a sound without words moves out of it, if it is quiet close by.
function outOfSound(h, t, side) {
  if (!h.sound || quietAt(h, t)) return t;
  if (side < 0) { const q = h.quiet.findLast(([, b]) => b <= t && t - b < 0.6), prev = h.words.findLast((w) => end(w) <= t); return q && (!prev || end(prev) <= q[1]) ? Math.max(q[0], q[1] - 0.08) : t; }
  const q = h.quiet.find(([a]) => a >= t && a - t < 1.2), next = h.words.find((w) => w.t >= t); return q && (!next || next.t >= q[0]) ? Math.min(q[1], q[0] + 0.12) : t;
}

// Where a kept part starts. whole: sentences are finished; without it only words are.
function startAt(h, t, whole = true) {
  t = clamp(t, 0, h.duration);
  if (t < 0.05) return 0;
  const s = sentenceAt(h, t);
  if (!s) { const i = h.words.findIndex((w) => w.t >= t - 0.021); return i >= 0 && h.words[i].t - t < 0.15 ? before(h, i) : outOfSound(h, t, -1); }
  const [a, b] = s;
  if (whole) {
    // Meant for the next one, and only a little early.
    if (end(h.words[b]) - t < 0.35 && t - h.words[a].t > 0.35 && h.words[b + 1]) return before(h, b + 1);
    if (t - h.words[a].t <= REACH) return before(h, a);
    if (h.words[b + 1] && h.words[b + 1].t - t <= REACH) return before(h, b + 1);
    const k = breath(h, t, s);
    if (k >= 0) return before(h, k + 1);
  }
  return before(h, nearWord(h, t, s));
}
// The word a start in the middle of a sentence belongs to: the one it is in, unless that is nearly over.
function nearWord(h, t, [a, b]) { let i = a; while (i < b && t > h.words[i].t + Math.min(h.words[i].d, h.words[i + 1].t - h.words[i].t) * 0.6) i++; return i; }
function endAt(h, t, whole = true) {
  t = clamp(t, 0, h.duration);
  if (t > h.duration - 0.05) return h.duration;
  const s = sentenceAt(h, t);
  if (!s) { const i = h.words.findLastIndex((w) => w.t < t); return i >= 0 && t - end(h.words[i]) < 0.15 ? after(h, i) : outOfSound(h, t, 1); }
  const [a, b] = s;
  if (whole) {
    if (t - h.words[a].t < 0.35 && end(h.words[b]) - t > 0.35 && a > 0) return after(h, a - 1);
    if (end(h.words[b]) - t <= REACH) return after(h, b);
    if (a > 0 && t - end(h.words[a - 1]) <= REACH) return after(h, a - 1);
    const k = breath(h, t, s);
    if (k >= 0) return after(h, k);
  }
  const i = nearWord(h, t, s);
  return t <= h.words[i].t + 0.05 && i > a ? after(h, i - 1) : after(h, i);
}

const inside = (h, a, b) => h.words.filter((w) => w.t + w.d / 2 > a && w.t + w.d / 2 < b);
// How many seconds of a stretch are neither words nor quiet: a laugh, an alert, music, the game.
function soundIn(h, a, b) {
  if (!h.sound || b <= a) return 0;
  let left = [[a, b]];
  for (const [x, y] of [...h.quiet, ...h.words.map((w) => [w.t - 0.1, end(w) + 0.15])]) left = left.flatMap(([p, q]) => (y <= p || x >= q ? [[p, q]] : [[p, x], [y, q]].filter(([m, n]) => n - m > 0.03)));
  return left.reduce((n, [p, q]) => n + q - p, 0);
}

// An edge in the middle of a laugh, an alert or a shot moves to where that sound is over (or begins), unless someone talks there.
// Its name comes with the time to half a second, so real quiet and words still decide the exact spot.
const cueAt = (h, t, near) => (h.cues || []).find((e) => e.from - near < t && e.to > t + 0.1);
function endCue(h, t) {
  const e = t < h.duration && !quietAt(h, t) && cueAt(h, t, 0.3);
  if (!e || e.to - t > CUE) return t;
  const i = h.words.findIndex((w) => end(w) > t + 0.05), q = h.quiet.find(([a]) => a > t && a < e.to + 0.5);
  const to = Math.min(h.duration, q ? Math.min(q[1], q[0] + 0.12) : e.to);
  return i >= 0 && h.words[i].t < to ? (h.words[i].t > t ? before(h, i) : t) : to;
}
function startCue(h, t) {
  const e = t > 0 && !quietAt(h, t) && (h.cues || []).find((x) => x.from < t - 0.1 && x.to > t);
  if (!e || t - e.from > CUE) return t;
  const i = h.words.findLastIndex((w) => w.t < t - 0.05), q = h.quiet.findLast(([, b]) => b < t && b > e.from - 0.5), from = q ? Math.max(q[0], q[1] - 0.08) : e.from;
  return i >= 0 && end(h.words[i]) > from ? (end(h.words[i]) < t ? Math.min(t, after(h, i)) : t) : from;
}
const cueIn = (h, a, b) => (h.cues || []).find((e) => Math.min(b, e.to) - Math.max(a, e.from) > 0.25);
// How long a hole may be for the sound in it to be put back.
const restore = (h, a, b) => (cueIn(h, a, b) ? RESTORECUE : RESTORE);

// The AI's parts with every edge moved to where it can be cut: whole sentences (or whole words), out of the middle of a sound,
// no holes too short to see, and no sound lost between two of them. A part that only starts a zoom keeps its place.
function safeParts(parts, h, { whole = true, sounds = true } = {}) {
  const list = parts.filter((p) => p.b > p.a).sort((x, y) => x.a - y.a).map((p) => ({ ...p })), out = [];
  list.forEach((p, i) => {
    const prev = list[i - 1], next = list[i + 1];
    p.from = prev && p.a - prev.b < JOIN ? null : startAt(h, p.a, whole);
    p.to = next && next.a - p.b < JOIN ? null : endAt(h, p.b, whole);
    if (sounds) { if (p.from !== null) p.from = startCue(h, p.from); if (p.to !== null) p.to = endCue(h, p.to); }
  });
  for (const { from, to, ...p } of list) {
    const prev = out.at(-1), one = { ...p, a: from ?? prev?.b ?? p.a, b: to ?? p.b };
    if (prev) {
      const hole = one.a - prev.b, lost = hole > 0 && !inside(h, prev.b, one.a).length && sounds && hole <= restore(h, prev.b, one.a) && soundIn(h, prev.b, one.a) > 0.15;
      if (hole < JOIN || lost) { if (sameLook(prev, one)) { prev.b = Math.max(prev.b, one.b); continue; } if (hole > 0 || one.a < prev.b) one.a = prev.b; }
    }
    if (one.b - one.a >= 0.1) out.push(one);
  }
  return out;
}
const sameLook = (x, y) => (x.zoom || 1) === (y.zoom || 1) && (x.speed || 1) === (y.speed || 1) && x.layout === y.layout && !!x.pauses === !!y.pauses;

// Cuts between pieces that are too short go back in, the shortest first. `cut`: which of the parts' ends are such cuts and may.
function noTiny(parts, may) {
  const out = parts.map((p) => ({ ...p }));
  for (;;) {
    let best = null;
    for (let i = 0; i < out.length; i++) {
      let a = i, b = i;
      while (a > 0 && together(out[a - 1], out[a])) a--;
      while (b < out.length - 1 && together(out[b], out[b + 1])) b++;
      if (out[b].b - out[a].a >= TINY) continue;
      for (const k of [a - 1, b]) if (k >= 0 && k < out.length - 1 && may(out[k], out[k + 1])) { const hole = out[k + 1].a - out[k].b; if (!best || hole < best.hole) best = { k, hole }; }
    }
    if (!best) return out;
    const [x, y] = [out[best.k], out[best.k + 1]];
    if (sameLook(x, y)) { x.b = y.b; out.splice(best.k + 1, 1); } else x.b = y.a;
  }
}

// What is wrong with the cuts of a video: [{ kind, at, side }]. word: in the middle of a word. sentence: in the middle of a sentence.
// sound: something heard without words fell out. jump: hardly anything was taken out. tiny: a piece too short to follow.
function checkCuts(parts, h) {
  const runs = [], bad = [];
  for (const p of parts) if (runs.length && together(runs.at(-1), p)) runs.at(-1).b = p.b; else runs.push({ a: p.a, b: p.b });
  const midWord = (t) => !quietAt(h, t) && h.words.some((w, i) => t > w.t + 0.07 && t < Math.min(end(w), h.words[i + 1]?.t ?? Infinity) - 0.09);
  const kept = (r) => { const list = h.words.flatMap((w, i) => (w.t + w.d / 2 > r.a && w.t + w.d / 2 < r.b ? [i] : [])); return [list[0], list.at(-1)]; };
  runs.forEach((r, i) => {
    const prev = runs[i - 1], next = runs[i + 1], [first, last] = kept(r), before = prev && kept(prev)[1], then = next && kept(next)[0];
    if (r.a > 0.05) { if (midWord(r.a)) bad.push({ kind: 'word', at: r.a, side: 'start' }); else if (first !== undefined && !h.first[first] && before !== first - 1 && h.words[first].t - r.a < 1) bad.push({ kind: 'sentence', at: r.a, side: 'start' }); }
    if (r.b < h.duration - 0.05) { if (midWord(r.b)) bad.push({ kind: 'word', at: r.b, side: 'end' }); else if (last !== undefined && !h.last[last] && then !== last + 1 && r.b - end(h.words[last]) < 1) bad.push({ kind: 'sentence', at: r.b, side: 'end' }); }
    if (next) {
      if (next.a > r.b && next.a - r.b < 0.2) bad.push({ kind: 'jump', at: r.b, to: next.a });
      else if (next.a > r.b && next.a - r.b < 12 && !inside(h, r.b, next.a).length && soundIn(h, r.b, next.a) > 0.15) bad.push({ kind: 'sound', at: r.b, to: next.a, ...(cueIn(h, r.b, next.a) ? { name: cueIn(h, r.b, next.a).name } : {}) });
    }
    if (prev && next && r.b - r.a < TINY && !(first !== undefined && h.first[first] && h.last[last])) bad.push({ kind: 'tiny', at: r.a, to: r.b });
  });
  return bad;
}

// The same for stretches that are taken out: [[from, to]]. One inside a single sentence is a slip or a filler word, so there only
// whole words count.
function safeCuts(ranges, h, { whole = true, sounds = true } = {}) {
  return ranges.map(([x, y]) => {
    const s = sentenceAt(h, x), e = sentenceAt(h, y), full = whole && !(s && e && s[0] === e[0]);
    const late = (t) => (sounds ? endCue(h, t) : t), soon = (t) => (sounds ? startCue(h, t) : t);
    const a = x < 0.05 ? 0 : late(endAt(h, x, full)), b = y > h.duration - 0.05 ? h.duration : soon(startAt(h, y, full));
    if (b - a > 0.05) return [round(a), round(b)];
    const p = x < 0.05 ? 0 : endAt(h, x, false), q = y > h.duration - 0.05 ? h.duration : startAt(h, y, false);
    return q - p > 0.05 ? [round(p), round(q)] : [x, y];
  });
}

// What can be heard beside the words, in lines for the AI. Sounds have names when the sound model is there (sounds.js).
function heardNotes(h, events = h.events || [], most = 60) {
  if (!h.sound) return 'The sound could not be measured.';
  const { db, step } = h.sound, voice = voiceLevel(h.sound, h.words), f = (x) => x.toFixed(1), lines = [];
  const loudness = (a, b) => { const list = db.slice(Math.round(a / step), Math.max(Math.round(a / step) + 1, Math.round(b / step))).sort((x, y) => x - y), v = (list[Math.floor(list.length * 0.9)] ?? -90) - voice; return v > 5 ? 'very loud' : v > -4 ? 'loud' : v > -14 ? 'medium' : 'soft'; };
  for (const e of events) lines.push({ from: e.from, to: e.to, weigh: 50 + e.to - e.from, text: `${e.name}, ${loudness(e.from, e.to)}` });
  // Between the words: what is neither quiet nor said.
  let at = 0;
  for (const w of [...h.words, { t: h.duration, d: 0 }]) {
    const a = at ? at + 0.15 : 0, b = w.t - 0.1, held = b - a > 0.3 ? soundIn(h, a, b) : 0;
    if (held > 0.3 && !events.some((e) => e.from < b && e.to > a)) lines.push({ from: a, to: b, weigh: 20 + held + (loudness(a, b).includes('loud') ? 10 : 0), text: `sound without words, ${loudness(a, b)}` });
    at = Math.max(at, end(w));
  }
  for (const [a, b] of h.quiet) if (b - a >= 0.6) lines.push({ from: a, to: b, weigh: b - a, text: 'quiet' });
  // Shouting: words much louder than the talking around them.
  for (const w of h.words) { const x = db.slice(Math.round(w.t / step), Math.round(end(w) / step)), top = x.length ? Math.max(...x) : -90; if (top > voice + 7) { const l = lines.at(-1); if (l?.shout && w.t - l.to < 2) l.to = end(w); else lines.push({ from: w.t, to: end(w), weigh: 15, shout: true, text: 'talking gets loud' }); } }
  if (!lines.length) return 'Nothing beside the talking.';
  return lines.sort((x, y) => y.weigh - x.weigh).slice(0, most).sort((x, y) => x.from - y.from).map((l) => `${f(l.from)}-${f(l.to)} ${l.text}`).join('\n');
}

module.exports = { RESTORE, restore, startCue, endCue, FADE, TINY, JOIN, REACH, DOT, listenTo, quietRuns, voiceLevel, startAt, endAt, before, after, sentenceAt, safeParts, safeCuts, noTiny, checkCuts, soundIn, heardNotes, together };
