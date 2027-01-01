// What can be counted in a finished video: where it cuts, how long nobody talks, how loud it is, how it opens and ends.
const { tools, run } = require('./tools');

const RATE = 30, r1 = (x) => Math.round(x * 10) / 10, r2 = (x) => Math.round(x * 100) / 100;
const median = (l) => { if (!l.length) return null; const s = [...l].sort((a, b) => a - b), n = s.length >> 1; return s.length % 2 ? s[n] : (s[n - 1] + s[n]) / 2; };

// scores: [[second, how different this picture is from the one before, 0-1]]. A cut is a single jump that stands out from the
// movement around it: a hand waving or captions changing give many middling ones, a cut gives one.
function cutsFrom(scores) {
  const out = [];
  scores.forEach(([t, s], i) => {
    if (s < 0.06 || t < 0.25) return;
    const near = [];
    for (let k = i - 1; k >= 0 && t - scores[k][0] < 0.65; k--) if (i - k > 1) near.push(scores[k][1]);
    for (let k = i + 1; k < scores.length && scores[k][0] - t < 0.65; k++) if (k - i > 1) near.push(scores[k][1]);
    if (s < 0.3 && s < 2.2 * (near.sort((a, b) => b - a)[2] || 0)) return;
    if (Math.max(scores[i - 1]?.[1] || 0, scores[i + 1]?.[1] || 0) > s) return;
    // Two this close are one: the stronger stays.
    if (out.length && t - out.at(-1)[0] < 0.25) { if (s > out.at(-1)[1]) out[out.length - 1] = [t, s]; return; }
    out.push([t, s]);
  });
  return out.map(([t]) => r2(t));
}
async function cuts(file, { signal } = {}) {
  const { stdout } = await run(tools.ffmpeg, ['-hide_banner', '-nostdin', '-i', file, '-an', '-vf', `fps=${RATE},scale=192:-2:flags=area,select='gte(scene,0)',metadata=print:key=lavfi.scene_score:file=-`, '-f', 'null', '-'], { signal });
  const scores = []; let t = null;
  for (const l of stdout.split('\n')) { const a = /pts_time:([\d.]+)/.exec(l), b = /scene_score=([\d.]+)/.exec(l); if (a) t = Number(a[1]); else if (b && t !== null) { scores.push([t, Number(b[1])]); t = null; } }
  return cutsFrom(scores);
}

// Overall loudness (LUFS), and the stretches where there is no sound at all.
async function sound(file, { signal } = {}) {
  const { stderr } = await run(tools.ffmpeg, ['-hide_banner', '-nostdin', '-i', file, '-vn', '-af', 'silencedetect=n=-38dB:d=0.25,ebur128', '-f', 'null', '-'], { signal, okCodes: [0, 1, 234] });
  if (!/Audio:/.test(stderr)) return { loud: null, silent: 0 };
  const all = [...stderr.matchAll(/\bI:\s+(-?[\d.]+) LUFS/g)].at(-1);
  return { loud: all ? r1(Number(all[1])) : null, silent: r1([...stderr.matchAll(/silence_duration: ([\d.]+)/g)].reduce((n, m) => n + Number(m[1]), 0)) };
}

// words: [{ t, d, w }]. The gaps between words are what a clipper leaves in when tightening a video.
function talk(words, duration) {
  const said = (words || []).filter((w) => w.w);
  if (said.length < 5) return { talks: false, starts: null, rests: null, longest: null, pace: 0 };
  const gaps = said.slice(1).map((w, i) => w.t - (said[i].t + said[i].d)).filter((g) => g > 0.12).sort((a, b) => a - b), last = said.at(-1);
  // The longest pause that isn't a one-off: 9 out of 10 are shorter.
  return { talks: true, starts: r1(said[0].t), rests: r1(Math.max(0, duration - last.t - last.d)), longest: gaps.length ? r2(gaps[Math.floor((gaps.length - 1) * 0.9)]) : 0.2, pace: Math.round(said.length / (duration / 60)) };
}

async function measure(file, { duration, words, signal }) {
  const [at, s] = await Promise.all([cuts(file, { signal }), sound(file, { signal })]);
  return { duration: r1(duration), cuts: at, every: r1(duration / (at.length + 1)), ...s, ...talk(words, duration) };
}

const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
// The numbers of a style, from all its examples together: { every: seconds between cuts or 0, pause: the longest one, length: [from, to] }.
function together(list) {
  const some = (k) => list.map((x) => x[k]).filter((x) => x !== null && x !== undefined), long = some('duration');
  const lone = long.length < 3, low = Math.min(...long) * (lone ? 0.75 : 0.9), high = Math.max(...long) * (lone ? 1.25 : 1.1);
  const every = median(some('every')), pause = median(some('longest'));
  return { every: every < 20 && list.filter((x) => x.cuts.length).length * 2 > list.length ? clamp(Math.round(every * 2) / 2, 0.5, 20) : 0, pause: pause === null ? null : clamp(r1(pause), 0.2, 3), length: [clamp(Math.round(low), 5, 170), clamp(Math.max(Math.round(high), Math.round(low) + 5), 10, 180)] };
}

module.exports = { cutsFrom, cuts, sound, talk, measure, together, median };
