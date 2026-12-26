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

// { tokens, timestamps, durations? } -> [{ t, d, w }], in seconds. A token that starts with a space starts a word.
function wordsFrom({ tokens = [], timestamps = [], durations = [] }, offset, limit) {
  const out = [];
  tokens.forEach((raw, i) => {
    const text = raw.replace(/\u2581/g, ' '), t = offset + (timestamps[i] || 0);
    if (/^<.*>$/.test(text.trim())) return;
    const end = t + (durations[i] || 0.08);
    if (/^\s/.test(text) || !out.length) out.push({ t, end, w: text.trim() });
    else { out.at(-1).w += text.trim(); if (!/^[.,!?;:]+$/.test(text)) out.at(-1).end = end; }
  });
  const words = out.filter((x) => x.w);
  return words.map(({ t, end, w }, i) => {
    const next = words[i + 1]?.t ?? limit;
    // The model marks where a word starts better than where it ends, so a word lasts until the next one, within reason.
    const stop = Math.min(next, Math.max(end, t + Math.min(0.6, 0.12 + w.length * 0.055)));
    return { t: +t.toFixed(3), d: +Math.max(0.05, stop - t).toFixed(3), w };
  });
}

module.exports = { chunks, wordsFrom };
