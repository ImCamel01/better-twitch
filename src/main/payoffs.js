// Finds where a clip pays off before anything is cut: the AI names the payoff first and works back to the setup it needs. This counts
// what chat, sound and words point at, teaches that order, and keeps each video to its own payoff. Plain arithmetic, no state.
const C = require('./cuts');
const { read } = require('./signals');

const clamp = (x, a, b) => Math.min(b, Math.max(a, x)), f1 = (x) => Number(x).toFixed(1);
const LAG = [0.5, 7]; // chat answers this many seconds after what it saw
const APART = 8; // two peaks closer than this are one
const REACTION = /^(wh?a+t|no+|yo+|bro+|bruh|damn+|holy|omg|wow+|whoa+|oh+|ha(ha)+|insane|crazy|dead|lol|lmao+|wtf|nah|really|seriously|serious|ridiculous|boom|let'?s)$/i;
const CUES = { laughing: 3, screaming: 3, 'clapping or cheering': 2.5, crying: 2.5, 'a gunshot or explosion': 1.5, 'a bang or crash': 1.5, 'a sound effect': 1.5, 'an alert or ding': 0.5, 'a siren or horn': 1 };
const FEEL = { funny: 'laughing', hype: 'hyped', shock: 'shocked', fail: 'calling it a fail', sad: 'sad' };

// The seconds where several signs meet, best first: [{ t, weigh, signs: [text] }]. events: [{ from, to, name }], sounds with names.
function peaks(h, chat = [], events = h.events || []) {
  const end = h.duration;
  if (!(end > 0)) return [];
  const n = Math.ceil(end) + 1, sound = Array.from({ length: n }, () => ({ v: 0, say: '' })), words = Array(n).fill(0), lines = chat.filter((m) => m.t >= 0 && m.t <= end + 8).map((m) => ({ t: m.t, who: m.login || m.name || '', s: read(m) })).filter((m) => m.s);
  const put = (t, v, say) => { const i = clamp(Math.floor(t), 0, n - 1); if (v > sound[i].v) sound[i] = { v, say }; };
  for (const e of events) if (CUES[e.name]) put(e.from, CUES[e.name] * (e.sure ?? 0.8), e.name);
  if (h.sound) {
    const { db, step } = h.sound, voice = C.voiceLevel(h.sound, h.words);
    for (let t = 0; t < end; t++) {
      const x = db.slice(Math.round(t / step), Math.round((t + 1) / step)), was = db.slice(Math.round(Math.max(0, t - 3) / step), Math.round(t / step));
      if (x.length < 5 || was.length < 20) continue;
      const mean = (l) => l.reduce((a, b) => a + b, 0) / l.length, loud = [...x].sort((a, b) => b - a)[Math.floor(x.length * 0.1)], jump = mean(x) - mean(was), talk = h.words.some((w) => w.t < t + 1 && w.t + w.d > t);
      // Talking that starts again after a pause is no event; something loud without words is.
      if (loud > voice - 4 && jump > 6) { if (!talk || loud > voice + 3) put(t, clamp(jump / 8, 0.6, 2), talk ? 'suddenly loud' : 'a loud sound without words'); }
      else if (loud > voice + 6) put(t, 1.5, talk ? 'talking gets loud' : 'a loud sound without words');
    }
  }
  for (const w of h.words) if (REACTION.test(w.w.replace(/[^\p{L}']/gu, '')) || /!$/.test(w.w)) words[clamp(Math.floor(w.t), 0, n - 1)] += 0.5;
  // Chat in people, not lines, so one spammer is no crowd. The usual is the middle of all stretches that long.
  const span = 4, people = (a, b) => new Set(lines.filter((m) => m.t >= a && m.t < b).map((m) => m.who || m.t)).size, each = Array.from({ length: n }, (_, t) => people(t, t + span)), usual = Math.max(1, [...each].sort((a, b) => a - b)[Math.floor(n / 2)]);
  const all = [];
  for (let t = 0; t < n - 1; t++) {
    const s = [t - 1, t, t + 1].map((i) => sound[i] && { ...sound[i], v: sound[i].v * (i === t ? 1 : 0.9) }).filter(Boolean).sort((a, b) => b.v - a.v)[0], w = Math.min(1.5, (words[t] || 0) + (words[t + 1] || 0));
    let best = 0, at = 0, fit = 0;
    for (let c = Math.ceil(t + LAG[0]); c <= t + LAG[1] && c < n; c++) { const before = c >= span ? each[c - span] : usual, now = each[c]; if (now >= 4) { const r = now / Math.max(usual, before), f = (r - 1) * (1 - Math.abs(c - t - 3) / 8); if (f > fit) { fit = f; best = r; at = c; } } }
    // Five people where there were two is less of a crowd than fifty where there were twenty.
    const crowd = best >= 1.5 ? clamp(fit * 1.8, 0, 4) * Math.min(1, each[at] / 10) : 0;
    const signs = [];
    if (s?.v) signs.push(s.say);
    if (crowd) {
      const k = {}; for (const m of lines) if (m.t >= at && m.t < at + span) for (const x of m.s.kinds) k[x] = (k[x] || 0) + 1;
      const top = Object.entries(k).sort((a, b) => b[1] - a[1])[0];
      signs.push(`chat jumps to ${f1(best)} times as many people at ${at}${top && top[1] >= 3 ? `, mostly ${FEEL[top[0]]}` : ''}`);
    }
    if (w >= 1) signs.push('words of surprise');
    const weigh = (s?.v || 0) + crowd + (w >= 1 ? w : 0);
    if (weigh >= 1.5) all.push({ t, weigh: weigh + (signs.length > 1 ? 1 : 0), signs, silent: !h.words.some((x) => x.t < t + 2 && x.t + x.d > t - 1) });
  }
  const out = [];
  for (const p of all.sort((a, b) => b.weigh - a.weigh || a.t - b.t)) if (!out.some((x) => Math.abs(x.t - p.t) < APART)) out.push(p);
  return out.slice(0, Math.round(clamp(3 + end / 30, 3, 14)));
}
const peakNotes = (list) => (list.length ? `Counted from chat, sound and words, strongest first. Only hints: a peak can be a donation or plain noise, and a quiet line can be the best moment in the clip.\n${list.map((p) => `${f1(p.t)} ${p.signs.join(', ')}${p.silent ? ' (nobody talks here)' : ''}`).join('\n')}` : 'Nothing stands out in chat or sound. Go by the words and the stills.');
// Where an extra still tells most: strong peaks without talking first, away from the stills there are.
const stillsAt = (list, have, most = 3) => { const out = []; for (const p of [...list].sort((a, b) => b.silent - a.silent || b.weigh - a.weigh)) if (out.length < most && ![...have, ...out].some((t) => Math.abs(t - p.t - 0.5) < 2)) out.push(p.t + 0.5); return out; };

const BACKWARDS = `How to find the videos: backwards, from the payoff.
1. Fill "moments" first. Each one is a payoff: the exact second where something lands, like a punchline, a reveal, a fail, a win, or a face that says it all. Not where the talking about it starts. Go by chat, sound and words together. Chat comes a few seconds late, so look just before it jumps. A moment can have no words at all: someone walking out, a scream, a noise everybody heard.
2. For each, go back to its "setup": the latest second a stranger can start from and still get it. The question, the claim, the plan, the danger. Too late and the payoff is noise, too early and they are gone before it comes.
3. Say in "needs" what a stranger would still not understand, like who someone is or what happened earlier. If that decides whether it lands and the clip never says it, set "stands" to false and make no video of it. Leave "needs" empty when nothing is missing.
4. Make videos only of moments that stand. One payoff, one video: never two videos around the same moment, or two that say the same thing. "payoff" and "setup" repeat its seconds, and "parts" has to hold both.
- The first second decides. Begin on a voice or something happening, not on a breath, an "um", or the end of the sentence before.
- Once the reaction has peaked, stop. Don't trail off into the next topic, a thank you or dead air.
When a style or the editor's own instructions ask for another opening, ending or choice of moments, do it their way.`;

const num = { type: 'number' }, text = { type: 'string' };
// The answer's shape with the moments first, so they are thought through before anything is cut.
const withPayoff = (schema) => {
  const { note, videos } = schema.properties, item = videos.items;
  return { ...schema, required: ['moments', ...schema.required], properties: {
    moments: { type: 'array', items: { type: 'object', properties: { payoff: num, what: text, setup: num, needs: text, stands: { type: 'boolean' } }, required: ['payoff', 'what', 'setup', 'stands'] } },
    note, videos: { ...videos, items: { ...item, properties: { payoff: num, setup: num, ...item.properties }, required: ['payoff', 'setup', ...item.required] } } } };
};

const payoffOf = (video, duration) => { const t = video?.payoff; return typeof t === 'number' && t >= 0 && t <= duration ? t : null; };
const holds = (parts, t) => t === null || t === undefined || parts.some((p) => t >= p.a - 0.3 && t <= p.b + 0.05);
// A video without its own payoff is always broken. Put back when it is just outside; further off, the number is more likely wrong than the cut.
function holdPayoff(parts, h, t, how = {}) {
  if (!parts.length || holds(parts, t)) return parts;
  const out = parts.map((p) => ({ ...p })), i = out.findLastIndex((p) => p.b < t), prev = out[i], next = out[i + 1];
  if (prev && t - prev.b <= REACH && (!next || t - prev.b <= next.a - t)) prev.b = Math.min(next?.a ?? h.duration, Math.max(t + 0.3, C.endAt(h, Math.min(h.duration, t + 0.8), how.whole !== false)));
  else if (next && next.a - t <= REACH) next.a = Math.max(prev?.b ?? 0, Math.min(t - 0.2, C.startAt(h, Math.max(0, t - 0.5), how.whole !== false)));
  return out;
}
const REACH = 8;

const length = (parts) => parts.reduce((n, p) => n + p.b - p.a, 0);
function shared(a, b) { let n = 0; for (const p of a) for (const q of b) n += Math.max(0, Math.min(p.b, q.b) - Math.max(p.a, q.a)); return n; }
// The same moment twice: most of the shorter one is in the other.
const same = (a, b) => shared(a, b) > 0.5 * Math.min(length(a), length(b));
// The best of each moment, in the order given. had: [[from, to]] of videos made earlier. Returns { keep, twins }.
function apart(list, had = []) {
  const keep = [], twins = [];
  for (const x of list) {
    const old = had.some(([a, b]) => shared(x.edit.parts, [{ a, b }]) > 0.7 * length(x.edit.parts)), t = x.v.payoff;
    (old || keep.some((k) => same(k.edit.parts, x.edit.parts) || (typeof t === 'number' && Math.abs(t - k.v.payoff) < 2 && shared(k.edit.parts, x.edit.parts) > 0)) ? twins : keep).push(x);
  }
  return { keep, twins };
}

module.exports = { peaks, peakNotes, stillsAt, BACKWARDS, withPayoff, payoffOf, holds, holdPayoff, apart, same };
