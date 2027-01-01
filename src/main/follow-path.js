// Where the camera looks when a tall crop follows the person. Pure arithmetic: what was seen a few times a second goes
// in, a short list of camera positions comes out. All places are shares (0-1) of the source picture, times are seconds.
// A key: [t, x, y, size, ease]. x, y is the middle of the view; size 1 fills the screen's height, less shows more of
// the picture with a blurred background. ease 1: glides on to the next key; 0: goes there evenly; 2: stays, then jumps (a cut).
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const round = (x) => Math.round(x * 10000) / 10000;
const middle = (list) => [...list].sort((a, b) => a - b)[Math.floor(list.length / 2)];

// How far the person may move before the camera does (in screen widths), its top speed (screen widths a second), and its shortest glide.
const PACE = { calm: { still: 0.3, speed: 0.7, least: 0.9 }, normal: { still: 0.18, speed: 1.1, least: 0.7 }, tight: { still: 0.11, speed: 1.7, least: 0.5 } };

const mid = (b) => b.x + b.w / 2, area = (b) => b.w * b.h;
const inside = (f, b) => mid(f) > b.x && mid(f) < b.x + b.w && f.y + f.h / 2 > b.y && f.y + f.h / 2 < b.y + b.h;

// The same without whoever is in this box.
const without = (seen, box) => seen.map((s) => ({ ...s, faces: s.faces.filter((f) => !inside(f, box)), people: s.people.filter((f) => !inside(f, box)) }));

// Everyone in one shot, each with a place for every reading: [{ at: [box or null], n, lips: [how much the mouth moved, or null] }].
function peopleIn(shot) {
  const all = [];
  shot.forEach((s, i) => {
    const free = new Set(all), heads = s.faces.filter((f) => f.h > 0.05).sort((a, b) => area(b) - area(a));
    // The closest pairs first, so two heads side by side don't swap.
    const pairs = heads.flatMap((f) => all.filter((p) => s.t - p.seen < 2 && f.h / p.box.h < 2 && f.h / p.box.h > 0.5).map((p) => ({ f, p, d: Math.hypot((mid(f) - mid(p.box)) / Math.max(f.w, p.box.w), (f.y + f.h / 2 - p.box.y - p.box.h / 2) / Math.max(f.h, p.box.h)) - Math.min(0.2, p.n * 0.02) }))).sort((a, b) => a.d - b.d), done = new Set();
    for (const { f, p, d } of pairs) if (d < 1.1 + Math.min(1, (s.t - p.seen) * 0.8) && free.has(p) && !done.has(f)) { free.delete(p); done.add(f); Object.assign(p, { box: f, seen: s.t, n: p.n + 1 }); p.at[i] = f; }
    for (const f of heads) if (!done.has(f)) { const p = { at: Array(shot.length).fill(null), box: f, seen: s.t, n: 1 }; p.at[i] = f; all.push(p); }
  });
  for (const p of all) { p.lips = p.at.map((f) => (f?.looks ? f.lips / f.looks : null)); p.size = middle(p.at.filter(Boolean).map(area)); }
  // Seen for a blink only, or much smaller than the others (an alert, a game, a picture on the wall): not someone to follow.
  const real = all.filter((p) => p.n >= Math.min(3, shot.length * 0.3)), top = Math.max(0, ...real.map((p) => p.size * Math.min(1, (p.n / shot.length) * 2)));
  return real.filter((p) => p.size > top * 0.25 && p.size > 0.0012);
}

// Who the camera is on at each reading of a shot: an index into `who`. talk(t): is anyone heard talking then.
// The mouth decides. Turning to someone costs something, so the camera stays through a short reply and never flips back and forth.
const TURN = 1.6;
function onWhom(shot, who, talk) {
  if (who.length < 2) return shot.map(() => 0);
  const R = 3, big = Math.max(...who.map((p) => p.size));
  const moves = who.map((p) => shot.map((_, i) => { let sum = 0, n = 0; for (let k = Math.max(0, i - R); k <= Math.min(shot.length - 1, i + R); k++) if (p.lips[k] != null) { sum += Math.min(0.25, p.lips[k]); n++; } return n ? sum / n : 0; }));
  const worth = shot.map((s, i) => { const all = moves.map((m) => m[i]), sum = all.reduce((a, b) => a + b, 0), sure = talk(s.t) ? Math.min(1, Math.max(...all) / 0.05) : 0; return who.map((p, k) => sure * (all[k] / (sum + 0.01)) + 0.05 * Math.sqrt(p.size / big) + (p.at.slice(Math.max(0, i - 5), i + 6).some(Boolean) ? 0.1 : -0.3)); });
  // The best way through the whole shot, not one reading at a time.
  let best = worth[0].slice(); const from = [];
  for (let i = 1; i < shot.length; i++) {
    const step = Math.min(0.4, shot[i].t - shot[i - 1].t) * 5, top = best.indexOf(Math.max(...best)), back = [];
    best = best.map((v, k) => { const stay = v >= best[top] - TURN; back.push(stay ? k : top); return (stay ? v : best[top] - TURN) + worth[i][k] * step; });
    from.push(back);
  }
  const out = Array(shot.length); let k = best.indexOf(Math.max(...best));
  for (let i = shot.length - 1; i >= 0; i--) { out[i] = k; if (i) k = from[i - 1][k]; }
  // Nobody is shown for less than a second and a bit.
  for (let a = 0, b; a < out.length; a = b) { for (b = a + 1; b < out.length && out[b] === out[a];) b++; if ((shot[b] || shot.at(-1)).t - shot[a].t < 1.2 && (a || b < out.length)) out.fill(a ? out[a - 1] : out[b], a, b); }
  return out;
}

// Where to look in each reading of one shot: [{ t, x, y, size, wide, who }], x null where there is nobody.
function targets(shot, crop, { both = true, whole = false, talk = () => true } = {}) {
  const who = peopleIn(shot), on = who.length ? onWhom(shot, who, talk) : [], lively = who.map((p) => { const l = p.lips.filter((v) => v != null); return l.reduce((a, b) => a + b, 0) / (l.length || 1); });
  let was = null;
  return shot.map((s, i) => {
    const p = who[on[i]], f = p && (p.at[i] || p.at.slice(0, i).findLast(Boolean) || p.at.find(Boolean));
    if (!f) {
      // Someone turned away or far off has no face to find: the top of the body stands in.
      const b = s.people.filter((x) => x.h > 0.12).sort((x, y) => (was == null ? area(y) - area(x) : Math.abs(mid(x) - was) - Math.abs(mid(y) - was)))[0];
      if (!b) return { t: s.t, x: null };
      was = mid(b); const w = Math.min(b.w, b.h * 0.3);
      return { t: s.t, who: -1, x: was, y: b.y + Math.min(b.h * 0.3, 0.35), size: 1, wide: w };
    }
    let from = f.x - f.w * 0.3, to = f.x + f.w * 1.3;
    const talks = (k) => lively[k] > 0.03, rest = who.map((x, k) => ({ b: x.at[i], k })).filter((o) => o.b && o.k !== on[i] && area(o.b) > area(f) * 0.35).sort((x, y) => Math.abs(mid(x.b) - mid(f)) - Math.abs(mid(y.b) - mid(f)));
    // Others beside them come into the picture as long as everyone fits, and whoever talks is not pushed to the side for it.
    if (both) for (const { b: o } of rest) {
      const a = Math.min(from, o.x - o.w * 0.15), b = Math.max(to, o.x + o.w * 1.15);
      if (b - a < crop * (whole ? 1.9 : 0.96) && (whole || !talks(on[i]) || Math.abs((a + b) / 2 - mid(f)) < crop * 0.16)) { from = a; to = b; }
    }
    // A little to the side when the edge would go through someone else's face.
    if (!whole) {
      const c = (from + to) / 2, most = crop * 0.14, near = (x) => x + crop / 2 > to - f.w * 0.3 && x - crop / 2 < from + f.w * 0.3 && Math.abs(x - c) <= most;
      const sliced = (x) => rest.reduce((n, { b: o }) => n + [x - crop / 2, x + crop / 2].filter((e) => e > o.x + o.w * 0.05 && e < o.x + o.w * 0.95).length, 0);
      if (sliced(c)) { const x = rest.flatMap(({ b: o }) => [o.x + crop / 2, o.x + o.w - crop / 2, o.x - crop / 2, o.x + o.w + crop / 2]).filter((v) => near(v) && !sliced(v)).sort((p, q) => Math.abs(p - c) - Math.abs(q - c))[0]; if (x !== undefined) { from += x - c; to += x - c; } }
    }
    return { t: s.t, who: on[i], x: (from + to) / 2, y: f.y + f.h * 0.5 + 0.1, size: whole ? clamp(crop / (to - from), 0.5, 1) : 1, wide: to - from };
  });
}

// Flashes, fast cuts and a picture that shakes look like many cuts in a row. Pictures shown for a blink don't each get a place of their
// own: together they are one shot when that lasts, else they belong to the shot that follows.
function calmed(seen) {
  const shots = [];
  for (const s of seen) { if (s.cut || !shots.length) shots.push([]); shots.at(-1).push(s); }
  const long = (i) => (shots[i + 1]?.[0].t ?? shots[i].at(-1).t) - shots[i][0].t, out = [];
  for (let i = 0; i < shots.length; i++) {
    let j = i, all = 0;
    while (j < shots.length && long(j) < 0.3 && (j === i || Math.abs(shots[j][0].t - shots[j - 1].at(-1).t) < 0.3)) all += long(j++);
    if (j === i) { out.push(shots[i]); continue; }
    const next = shots[j], joins = next && all < 0.8 && Math.abs(next[0].t - shots[j - 1].at(-1).t) < 0.3;
    out.push([...shots.slice(i, j), ...(joins ? [next] : [])].flat());
    i = joins ? j : j - 1;
  }
  return out.flatMap((l) => l.map((s, i) => (!!s.cut === !i ? s : { ...s, cut: !i })));
}

// aspect: the source's width over its height; view: the screen's.
// close: how far it is zoomed in past filling the screen; sizes and places stay shares of that closer view.
// both: people close together are kept in the picture together, when they fit.
// whole: two who don't fit are shown smaller, with a blurred background, for that whole shot. Without it the screen is always full and
//   the camera is on whoever talks. It turns to someone else with a cut, never a slide, and keeps one size all through a shot.
// skip: a box whose faces don't count (a facecam in the corner).
// talk: [[from, to]] where someone is heard talking, or nothing when that isn't known.
function camera(seen, { aspect = 16 / 9, view = 9 / 16, pace = 'normal', both = true, close = 1, whole = false, talk, skip } = {}) {
  if (skip) seen = without(seen, skip);
  const crop = Math.min(1, view / aspect) / close, P = PACE[pace] || PACE.normal, keys = [], heard = talk?.length ? (t) => talk.some(([a, b]) => t > a - 0.2 && t < b + 0.2) : () => true;
  let cam = null;
  seen = calmed(seen);
  const put = (t, c, ease = 0) => keys.push([round(t), round(c.x), round(c.y), round(c.size), ease]);
  const half = (size) => Math.min(0.5, crop / size / 2), hold = (x, size) => clamp(x, half(size), 1 - half(size));
  for (let a = 0, b; a < seen.length; a = b) {
    for (b = a + 1; b < seen.length && !seen[b].cut;) b++;
    const shot = seen.slice(a, b), all = targets(shot, crop, { both, whole, talk: heard }), start = shot[0].t, end = shot.at(-1).t, found = all.filter((s) => s.x != null);
    if (!found.length) {
      // Nobody in it: where something moves, or the middle.
      const busy = shot.filter((s) => s.move?.much > 0.012), at = busy.length > shot.length * 0.3 ? { x: hold(middle(busy.map((s) => s.move.x)), 1), y: middle(busy.map((s) => s.move.y)), size: 1 } : { x: 0.5, y: 0.5, size: 1 };
      cam = at; put(start, cam); put(end, cam, 2); continue;
    }
    // One size for the whole shot.
    const size = whole ? middle(found.map((s) => s.size)) : 1;
    // Not seen for a moment: stays where they were.
    let was = found[0];
    const full = all.map((s) => (s.x == null ? { ...was, t: s.t } : (was = s)));
    for (let m = 0, n; m < full.length; m = n) {
      for (n = m + 1; n < full.length && full[n].who === full[m].who;) n++;
      const run = full.slice(m, n), from = m ? run[0].t : start, to = n < full.length ? full[n].t : end;
      // The camera waits for a small move, but never so long that a big head touches the edge.
      const still = crop * Math.min(P.still, Math.max(0.09, 0.46 - middle(run.map((s) => s.wide || 0)) / crop / 2));
      const near = (i, r, k) => run.slice(Math.max(0, i - r), i + r + 1).map((s) => s[k]);
      const want = run.map((s, i) => ({ t: s.t, x: hold(middle(near(i, 2, 'x')), size), y: clamp(middle(near(i, 2, 'y')), 0, 1) }));
      const ahead = (t, secs) => want.filter((w) => w.t >= t - 0.001 && w.t <= t + secs);
      const spot = (list) => ({ size, x: hold(middle(list.map((w) => w.x)), size), y: middle(list.map((w) => w.y)) });
      const off = (w) => Math.abs(w.x - cam.x) > still / size || (close > 1 && Math.abs(w.y - cam.y) > 0.16);
      // One place for as long as they stay around it, else where the first second fits.
      const xs = want.map((w) => w.x).sort((x, y) => x - y), low = xs[Math.floor(xs.length * 0.05)], high = xs[Math.ceil(xs.length * 0.95) - 1], calm = high - low < (still / size) * 1.6, early = ahead(from, 1).map((w) => w.x), lo = Math.min(...early), hi = Math.max(...early);
      const first = { ...spot(calm ? want : ahead(from, 1)), ...(calm ? { x: hold((low + high) / 2, size) } : { x: hold(hi - lo < crop * 0.6 ? (hi + lo) / 2 : want[0].x, size) }) };
      // A cut that leaves them where they were leaves the camera there too.
      if (!cam || Math.abs(first.x - cam.x) > still * 0.5 || Math.abs(size - cam.size) > 0.01 || Math.abs(first.y - cam.y) > 0.16) cam = first;
      if (m && keys.length) { keys.at(-1)[4] = 2; }
      put(from, cam);
      let free = from;
      for (let i = 0; i < want.length; i++) {
        const w = want[i];
        if (w.t < free || !(off(w) && (!want[i + 1] || off(want[i + 1])))) continue;
        const far = Math.abs(w.x - cam.x) / crop, dur = clamp(far / P.speed, P.least, 1.6), go = Math.max(free, w.t - 0.3), soon = ahead(go + dur * 0.6, 1.2);
        const next = spot(soon.length ? soon : [w]);
        if (Math.abs(next.x - cam.x) < still * 0.75 && Math.abs(next.y - cam.y) < 0.1) continue; // there and back again
        const long = clamp(Math.abs(next.x - cam.x) / crop / P.speed, P.least, 1.6), until = Math.min(to, go + long);
        if (until - go < 0.3) break;
        put(go, cam, 1); put(until, next); cam = next; free = until;
      }
      if (to > keys.at(-1)[0]) put(to, cam, 2); else keys.at(-1)[4] = 2;
    }
  }
  // Two keys at one time: the camera stays until just before, then jumps. A jump comes a hair before the first picture of a shot, never after it.
  keys.forEach((k, i) => { const p = keys[i - 1]; if (p && p[4] === 2) { k[0] = round(Math.max(p[0], k[0] - 0.002)); p[0] = Math.min(p[0], round(k[0] - 0.001)); } });
  const same = (a, b) => String(a.slice(1, 4)) === String(b.slice(1, 4));
  return keys.filter((k, i) => { const n = keys[i + 1], p = keys[i - 1]; return !(n && p && same(n, k) && same(p, k) && p[4] !== 1 && k[4] !== 1 && n[4] !== 1); });
}

const smooth = (k) => k * k * (3 - 2 * k);
// The view at a second of the file: { x, y, size }.
function viewAt(keys, t, ease = smooth) {
  let i = keys.findIndex((k) => k[0] > t);
  if (i < 0) i = keys.length;
  const a = keys[Math.max(0, i - 1)], b = keys[Math.min(keys.length - 1, i)];
  if (a[4] === 2 && t < b[0]) return { x: a[1], y: a[2], size: a[3] };
  const k = b[0] > a[0] ? clamp((t - a[0]) / (b[0] - a[0]), 0, 1) : 0, e = a[4] ? ease(k) : k, at = (n) => a[n] + (b[n] - a[n]) * e;
  return { x: at(1), y: at(2), size: at(3) };
}
const tidyKeys = (keys) => {
  const ok = (Array.isArray(keys) ? keys : []).filter((k) => Array.isArray(k) && k.length >= 4 && k.slice(0, 4).every(Number.isFinite)).slice(0, 5000).map(([t, x, y, size, ease]) => [t, clamp(x, 0, 1), clamp(y, 0, 1), clamp(size, 0.3, 1), ease === 2 ? 2 : ease ? 1 : 0]).sort((a, b) => a[0] - b[0]);
  return ok.length ? ok : null;
};
// The stretches of a file to look at, close ones as one.
const spansOf = (parts) => [...parts].map((p) => [p.a, p.b]).sort((a, b) => a[0] - b[0]).reduce((out, [a, b]) => { const l = out.at(-1); if (l && a - l[1] < 0.25) l[1] = Math.max(l[1], b); else out.push([a, b]); return out; }, []);

// What kind of picture it is, from a few glances through the clip. cam: where this streamer's facecam was last time.
//   camera: the camera fills the picture. facecam: the box from last time still has them in it. moved: they are somewhere
//   else. unknown: nobody was seen, or there is no box to compare with. x, y: where they mostly are.
function judge(seen, cam) {
  const big = seen.map((s) => { const f = [...s.faces].sort((a, b) => b.w * b.h - a.w * a.h)[0]; return f && { x: f.x + f.w / 2, y: f.y + f.h / 2, h: f.h, body: Math.max(0, ...s.people.filter((b) => f.x + f.w / 2 > b.x && f.x + f.w / 2 < b.x + b.w && f.y + f.h / 2 > b.y && f.y + f.h / 2 < b.y + b.h).map((b) => b.h)) }; }).filter(Boolean);
  if (!big.length || big.length < seen.length / 4) return { kind: 'unknown' };
  const most = (test) => big.filter(test).length >= big.length / 2, at = { x: round(middle(big.map((b) => b.x))), y: round(middle(big.map((b) => b.y))) };
  if (cam && most((b) => b.x > cam.x && b.x < cam.x + cam.w && b.y > cam.y && b.y < cam.y + cam.h)) return { kind: 'facecam', ...at };
  // No facecam box is this big: a body over half the height of the picture, or a face near a quarter of it.
  if (most((b) => b.body > 0.55 || b.h > 0.22)) return { kind: 'camera', ...at };
  return { kind: cam ? 'moved' : 'unknown', ...at };
}

module.exports = { judge, without, camera, targets, peopleIn, onWhom, viewAt, tidyKeys, spansOf, PACE };
