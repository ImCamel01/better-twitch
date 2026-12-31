// Where the camera looks when a tall crop follows the person. Pure arithmetic: what was seen a few times a second goes
// in, a short list of camera positions comes out. All places are shares (0-1) of the source picture, times are seconds.
// A key: [t, x, y, size, ease]. x, y is the middle of the view; size 1 fills the screen's height, less shows more of
// the picture with a blurred background. ease 1: glides on to the next key; 0: goes there evenly; 2: stays, then jumps (a cut).
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const round = (x) => Math.round(x * 10000) / 10000;
const middle = (list) => [...list].sort((a, b) => a - b)[Math.floor(list.length / 2)];

// How far the person may move before the camera does (in screen widths), its top speed (screen widths a second), and its shortest glide.
const PACE = { calm: { still: 0.3, speed: 0.7, least: 0.9 }, normal: { still: 0.18, speed: 1.1, least: 0.7 }, tight: { still: 0.11, speed: 1.7, least: 0.5 } };

// Who to look at in each reading. seen: [{ t, cut, faces: [box], people: [box], move: { x, y, much } }], a box being { x, y, w, h, p }.
// Returns [{ t, cut, x, y, size }], x null where nobody is seen.
function targets(seen, crop) {
  let last = null, lost = 0, rival = 0, pair = 0;
  return seen.map((s) => {
    if (s.cut) { last = null; lost = 0; rival = 0; pair = 0; }
    const area = (b) => b.w * b.h, cx = (b) => b.x + b.w / 2, inside = (f, b) => cx(f) > b.x && cx(f) < b.x + b.w && f.y + f.h / 2 > b.y && f.y + f.h / 2 < b.y + b.h;
    let heads = s.faces.filter((f) => f.h > 0.05).map((f) => ({ ...f, body: s.people.filter((b) => inside(f, b)).sort((a, b) => area(b) - area(a))[0] }));
    // Someone turned away has no face to find: the top of the body stands in, unless a face was there a moment ago.
    if (!heads.length && lost > 6) heads = s.people.filter((b) => b.h > 0.25).map((b) => { const h = Math.min(b.h * 0.3, 0.35), w = h * 0.5; return { x: cx(b) - w / 2, y: b.y, w, h, body: b, guess: true }; });
    const top = Math.max(0, ...heads.map(area));
    // Faces in an alert, a game or a video on screen are much smaller than the person at the desk.
    heads = heads.filter((f) => area(f) > top * 0.35 && !(last && lost < 20 && !f.guess && area(f) < last.area * 0.35 && Math.abs(cx(f) - last.x) > crop * 0.3));
    if (!heads.length) {
      lost++;
      if (lost > 10 && s.move?.much > 0.015 && !s.people.length) return { t: s.t, cut: s.cut, x: s.move.x, y: s.move.y, size: 1 };
      return { t: s.t, cut: s.cut, x: null };
    }
    lost = 0;
    const score = (f) => area(f) * (1 + Math.min(1, (f.lively || 0) * 10)), best = heads.reduce((a, b) => (score(b) > score(a) ? b : a));
    let one = last ? heads.reduce((a, b) => (Math.abs(cx(b) - last.x) < Math.abs(cx(a) - last.x) ? b : a)) : best;
    // Someone else has to stand out for a second and a half before the camera turns to them.
    if (one !== best && score(best) > score(one) * 1.4) { if (++rival > 7) { one = best; rival = 0; } } else rival = 0;
    last = { x: cx(one), area: last && !one.guess ? last.area * 0.8 + area(one) * 0.2 : area(one) };
    let from = one.x - one.w * 0.3, to = one.x + one.w * 1.3;
    const other = heads.filter((f) => f !== one && !f.guess && area(f) > area(one) * 0.6)[0];
    pair = other ? Math.min(6, pair + 1) : Math.max(0, pair - 1);
    if (other && pair > 3) { const a = Math.min(from, other.x - other.w * 0.3), b = Math.max(to, other.x + other.w * 1.3); if (b - a < crop * 1.9) { from = a; to = b; } }
    // Lying or leaning right across the picture: a wide body with the head at one end of it.
    const b = one.body, across = b && b.w > crop * 1.5 && b.w * 1.2 > b.h && Math.abs(cx(one) - cx(b)) > b.w * 0.33;
    const size = clamp(crop / (to - from), 0.5, 1) * (across && to - from <= crop ? 0.75 : 1);
    return { t: s.t, cut: s.cut, x: (from + to) / 2, y: one.y + one.h * 0.5 + 0.1, size, wide: to - from };
  });
}

// aspect: the source's width over its height; view: the screen's.
function camera(seen, { aspect = 16 / 9, view = 9 / 16, pace = 'normal' } = {}) {
  const crop = Math.min(1, view / aspect), P = PACE[pace] || PACE.normal, all = targets(seen, crop), keys = [];
  let cam = null;
  const put = (t, c, ease = 0) => keys.push([round(t), round(c.x), round(c.y), round(c.size), ease]);
  const half = (size) => Math.min(0.5, crop / size / 2), hold = (x, size) => clamp(x, half(size), 1 - half(size));
  for (let a = 0, b; a < all.length; a = b) {
    for (b = a + 1; b < all.length && !all[b].cut;) b++;
    const shot = all.slice(a, b), found = shot.filter((s) => s.x != null);
    const start = shot[0].t, end = shot.at(-1).t;
    if (!found.length) { cam ||= { x: 0.5, y: 0.5, size: 1 }; put(start, cam); put(end, cam, 2); continue; }
    // Not seen for a moment: stays where they were. One odd reading among its neighbours doesn't count.
    let was = found[0];
    const full = shot.map((s) => (s.x == null ? { ...was, t: s.t } : (was = s)));
    // The camera waits for a small move, but never so long that a big head touches the edge.
    const still = crop * Math.min(P.still, Math.max(0.09, 0.46 - middle(found.map((s) => s.wide || 0)) / crop / 2));
    const near = (i, r, k) => full.slice(Math.max(0, i - r), i + r + 1).map((s) => s[k]);
    const want = full.map((s, i) => { const size = Math.min(1, middle(near(i, 2, 'size'))); return { t: s.t, size, x: hold(middle(near(i, 1, 'x')), size), y: clamp(middle(near(i, 2, 'y')), 0, 1) }; });
    const ahead = (t, secs) => want.filter((w) => w.t >= t - 0.001 && w.t <= t + secs);
    const spot = (list) => { const size = Math.min(...list.map((w) => w.size)); return { size, x: hold(middle(list.map((w) => w.x)), size), y: middle(list.map((w) => w.y)) }; };
    const off = (w) => Math.abs(hold(w.x, cam.size) - cam.x) > still / cam.size || Math.abs(w.y - cam.y) > 0.16 || w.size < cam.size - 0.05;
    const first = spot(ahead(start, 1));
    // A cut that leaves them where they were leaves the camera there too.
    if (!cam || Math.abs(first.x - cam.x) > still || Math.abs(first.size - cam.size) > 0.05 || Math.abs(first.y - cam.y) > 0.16) cam = first;
    put(start, cam);
    let free = start;
    for (let i = 0; i < want.length; i++) {
      const w = want[i];
      if (w.t < free) continue;
      const later = ahead(w.t, 2), closer = cam.size < 0.99 && later.length > 8 && later.every((x) => x.size > cam.size + 0.12);
      if (!closer && !(off(w) && (!want[i + 1] || off(want[i + 1])))) continue;
      const far = Math.abs(w.x - cam.x) / crop, dur = clamp(far / P.speed, P.least, 1.6), from = Math.max(free, w.t - 0.3), soon = ahead(from + dur * 0.6, 1.2);
      const next = spot(soon.length ? soon : [w]);
      if (Math.abs(next.x - cam.x) < still * 0.75 && Math.abs(next.size - cam.size) < 0.04 && Math.abs(next.y - cam.y) < 0.1) continue; // there and back again
      const long = clamp(Math.abs(next.x - cam.x) / crop / P.speed, P.least, 1.6), until = Math.min(end, from + long);
      if (until - from < 0.3) break;
      put(from, cam, 1); put(until, next); cam = next; free = until;
    }
    if (end > keys.at(-1)[0]) put(end, cam, 2); else keys.at(-1)[4] = 2;
  }
  // Two keys at one time: the later one is the jump.
  return keys.filter((k, i) => { const n = keys[i + 1], p = keys[i - 1]; return !(n && p && String(n.slice(1, 4)) === String(k.slice(1, 4)) && String(p.slice(1, 4)) === String(k.slice(1, 4)) && !p[4] && !k[4] && !n[4]) && !(n && n[0] === k[0]); });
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

module.exports = { camera, targets, viewAt, tidyKeys, spansOf, PACE };
