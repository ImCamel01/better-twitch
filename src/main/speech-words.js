// The plain arithmetic behind captions: where to split long audio, and how the model's pieces become words.

// Splits at the quietest moment near every 30 seconds, so no word is cut in half.
function chunks(samples, rate, every = 30, slack = 8) {
  const out = [], hop = Math.round(rate / 20);
  let from = 0;
  while (samples.length - from > (every + slack) * rate) {
    let best = from + every * rate, low = Infinity;
    for (let i = from + (every - slack) * rate; i < from + (every + slack) * rate; i += hop) {
      let e = 0;
      for (let k = i; k < i + hop * 4 && k < samples.length; k += 4) e += samples[k] * samples[k];
      if (e < low) { low = e; best = i + hop * 2; }
    }
    out.push([from, best]); from = best;
  }
  if (samples.length > from) out.push([from, samples.length]);
  return out;
}

// Written without spaces between words: Chinese, Japanese, Thai, Lao, Khmer, Burmese.
const UNSPACED = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Thai}\p{Script=Lao}\p{Script=Khmer}\p{Script=Myanmar}]/u;
// Cuts such a run into words where a dictionary says so. Japanese endings stay with the word they belong to.
function apart({ t, end, w, marks }) {
  if (!UNSPACED.test(w) || typeof Intl.Segmenter !== 'function') return [{ t, end, w }];
  const out = [];
  for (const { segment, index, isWordLike } of new Intl.Segmenter(undefined, { granularity: 'word' }).segment(w)) {
    const last = out.at(-1), at = marks.findLast((m) => m.i <= index)?.t ?? t;
    if (last && (isWordLike === false || (/^\p{Script=Hiragana}+$/u.test(segment) && [...last.w].length + [...segment].length <= 10 && !/[。、！？]$/.test(last.w)))) last.w += segment;
    else out.push({ t: at, w: segment });
  }
  return out.map((x, i) => ({ ...x, end: out[i + 1]?.t ?? end }));
}

// { tokens, timestamps, durations? } -> [{ t, d, w }], in seconds. A token that starts with a space starts a word.
function wordsFrom({ tokens = [], timestamps = [], durations = [] }, offset, limit) {
  const out = [];
  tokens.forEach((raw, i) => {
    const text = raw.replace(/\u2581/g, ' '), t = offset + (timestamps[i] || 0);
    if (/^<.*>$/.test(text.trim())) return;
    const end = t + (durations[i] || 0.08);
    if (/^\s/.test(text) || !out.length) out.push({ t, end, w: text.trim(), marks: [{ i: 0, t }] });
    else {
      const last = out.at(-1);
      if (!last.w) last.t = t; // the space came as a piece of its own
      last.marks.push({ i: last.w.length, t }); last.w += text.trim(); if (!/^[.,!?;:]+$/.test(text)) last.end = end;
    }
  });
  const words = out.filter((x) => x.w).flatMap(apart);
  return words.map(({ t, end, w }, i) => {
    const next = words[i + 1]?.t ?? limit;
    // The model marks where a word starts better than where it ends, so a word lasts until the next one, within reason.
    const stop = Math.min(next, Math.max(end, t + Math.min(0.6, 0.12 + w.length * 0.055)));
    return { t: +t.toFixed(3), d: +Math.max(0.05, stop - t).toFixed(3), w };
  });
}

// The words with who says each. turns: [[from, to, person]]. People are numbered by how much they talk, so 0 is nearly always the
// streamer. Someone heard for only a moment is most likely a mistake and counts as the one talking around them.
function whoSays(words, turns) {
  const long = new Map();
  for (const [a, b, p] of turns) long.set(p, (long.get(p) || 0) + b - a);
  const all = [...long.values()].reduce((x, y) => x + y, 0), people = [...long].filter(([, s]) => s >= Math.max(0.8, all * 0.03)).sort((a, b) => b[1] - a[1]).map(([p]) => p), real = turns.filter(([, , p]) => people.includes(p));
  const plain = words.map(({ who, ...w }) => w);
  if (people.length < 2) return plain.map((w) => ({ ...w, who: 0 }));
  return plain.map((w) => {
    const from = w.t, to = w.t + w.d, far = ([a, b]) => Math.max(a - to, from - b); // below 0: how long they overlap
    return { ...w, who: people.indexOf(real.reduce((best, x) => (far(x) < far(best) ? x : best))[2]) };
  });
}

module.exports = { chunks, wordsFrom, whoSays };
