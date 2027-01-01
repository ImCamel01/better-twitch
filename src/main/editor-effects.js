// The Memes panel's effects, and what keeps a moving clip right when the timeline is cut: each is the editor's own
// keyframes, speed curve or clips, so the picture in the editor and the saved video play the same thing.
// The two modules are the editor's (clip-motion.mjs, speed-curve.mjs), handed over once by use().
const { viewAt } = require('./follow-path');
let M = null, S = null;
const use = (motion, curve) => { M = motion; S = curve; };
const round = (x) => Math.round(x * 1000) / 1000;

// Which second of its file a clip plays `t` seconds into it on the film, and the other way round.
const clockOf = (c, s) => (c.speedCurve && S ? S.curveClock(c.speedCurve, s.from, s.to, s.speed) : null);
const inFile = (c, s, t) => { const k = clockOf(c, s); return k ? S.clockSource(k, t) : s.from + t * s.speed; };
const onFilm = (c, s, sec) => { const k = clockOf(c, s); return k ? S.clockFilm(k, sec) : (sec - s.from) / s.speed; };

// One part of a clip that was cut: it moves as the whole clip did from there on. `part`: { id, from (seconds into the
// clip it was), to, len (the whole clip's), rate, first, last }, and for a speed that changes `at`: where a second of the part ends up.
function cutMotion(doc, whole, one, part) {
  if (!M || !whole.style || !/animation/.test(whole.style)) return;
  const own = new Set(M.KEYED_PROPS.map((p) => M.motionName(whole.id, p)));
  const kept = M.animationsOf(whole.style).filter((e) => !own.has(e.split(/\s+/)[0])).flatMap((e) => {
    if (HELD.test(e)) return [e];
    const { length, delay, rest } = timed(e, part.len);
    // A loop goes on from where it was; a way in or out cut in its middle goes on in the next part.
    if (/\binfinite\b/.test(e)) return [part.from > 0 ? late(e, part.from) : e];
    if (/^motion-in-/.test(e) && !part.first) return part.from < delay + length - 0.01 ? [written(rest, length, delay - part.from)] : [];
    if (/^motion-out-/.test(e) && !part.last) return part.to > delay + 0.01 ? [written(rest, length, delay - part.from)] : [];
    return [e];
  });
  const keys = M.shiftMotion(stepped(M.readMotion(whole, doc.keyframes), part.from), -part.from);
  // Keys at rest say nothing, unless they stand over what a preset does.
  if (!kept.length) for (const p of Object.keys(keys)) if (keys[p].every((k) => String(k.v) === String(M.MOTION_REST[p]))) delete keys[p];
  const pace = (style) => (part.rate !== 1 && M.retimedStyle(style, part.rate)) || style, rest = M.withAnimations(whole.style, kept);
  if (part.at) for (const p of Object.keys(keys)) keys[p] = keys[p].map((k) => ({ ...k, t: round(part.at(k.t)) }));
  const out = M.writeMotion({ id: one.id, style: part.at ? pace(rest) : rest }, keys);
  const style = part.at ? out.style : pace(out.style);
  if (style) one.style = style; else delete one.style;
  set(doc, out.keyframes);
}
// A move cut in its middle goes on along its own curve: that stretch in short steps, as a curve can't start half way.
function stepped(motion, at) {
  for (const [p, keys] of Object.entries(motion)) {
    const i = keys.findIndex((k, n) => k.t < at && keys[n + 1]?.t > at);
    if (i < 0 || !keys[i].ease || keys[i].ease === 'linear') continue;
    const end = keys[i + 1].t, n = Math.max(2, Math.ceil((end - at) / 0.1));
    motion[p] = [...keys.slice(0, i), { t: keys[i].t, v: keys[i].v }, ...Array.from({ length: n }, (_, k) => { const t = round(at + ((end - at) * k) / n); return { t, v: M.valueAt(p, keys, t) }; }), ...keys.slice(i + 1)];
  }
  return motion;
}
// A frozen frame holds what the clip was doing `t` seconds into its `len`: its own keyframes at that moment's value, and a
// preset slowed so far down that it stands still there.
const HELD = /\s100000s\s/;
function hold(doc, c, shot, t, len, secs) {
  if (!M || !/animation/.test(c.style || '')) return;
  const own = new Set(M.KEYED_PROPS.map((p) => M.motionName(c.id, p))), motion = M.readMotion(c, doc.keyframes), held = {};
  for (const [p, keys] of Object.entries(motion)) { const v = M.valueAt(p, keys, t); held[p] = [{ t: 0, v }, { t: secs, v }]; }
  const presets = M.animationsOf(c.style).filter((e) => !own.has(e.split(/\s+/)[0])).map((e) => (HELD.test(e) ? e : stopped(e, t, len)));
  if (!presets.length) for (const [p, [k]] of Object.entries(held)) if (String(k.v) === String(M.MOTION_REST[p])) delete held[p];
  const out = M.writeMotion({ id: shot.id, style: M.withAnimations(c.style, presets) }, held);
  if (out.style) shot.style = out.style; else delete shot.style;
  set(doc, out.keyframes);
}
// A clip made larger for good about the middle of the screen: its slides grow with it.
function scaleMoves(doc, c, k) {
  const motion = M.readMotion(c, doc.keyframes);
  if (!motion.translate) return;
  motion.translate = motion.translate.map((q) => ({ ...q, v: q.v.map((n) => n * k) }));
  const out = M.writeMotion(c, motion);
  c.style = out.style; set(doc, out.keyframes);
}
const secsOf = (x) => parseFloat(x) * (/ms$/.test(x) ? 0.001 : 1);
// An animation's own times: how long, how late (a way out counts from the clip's end, `len`), and the words around them.
function timed(entry, len) {
  const times = [], rest = entry.split(/\s+(?![^(]*\))/).filter((x) => {
    const end = /^calc\(var\(--clip-length\) - ([\d.]+m?s)\)$/.exec(x);
    if (end) { times.push(len - secsOf(end[1])); return false; }
    if (/^-?[\d.]+m?s$/.test(x)) { times.push(secsOf(x)); return false; }
    return true;
  });
  return { length: times[0] || 1, delay: times[1] || 0, rest };
}
const written = (rest, length, delay) => [rest[0], `${round(length)}s`, `${round(delay)}s`, ...rest.slice(1)].join(' ');
function stopped(entry, t, len) {
  const { length, delay, rest } = timed(entry, len);
  return written(rest, 100000, ((delay - t) / length) * 100000);
}
function late(entry, by) {
  const { length, delay, rest } = timed(entry);
  return written(rest, length, (delay - by) % length);
}
function set(doc, frames) {
  doc.keyframes = { ...doc.keyframes };
  for (const [n, b] of Object.entries(frames)) if (b == null) delete doc.keyframes[n]; else doc.keyframes[n] = b;
}

// Puts keyframes on a clip between two of its seconds; what it did there before gives way, the rest stays.
function addKeys(doc, c, prop, keys) {
  const motion = M.readMotion(c, doc.keyframes), was = motion[prop], a = keys[0].t, b = keys.at(-1).t;
  const base = (t) => M.valueAt(prop, was, t);
  const on = (t, v) => (Array.isArray(v) ? v.map((n, i) => n + base(t)[i]) : base(t) * v);
  const hold = was ? [{ t: round(Math.max(0, a - 0.001)), v: base(a) }] : [];
  const made = keys.map((k) => ({ ...k, v: on(k.t, k.v) }));
  motion[prop] = [...(was || []).filter((k) => k.t < a - 0.001), ...(a > 0.001 ? hold : []), ...made, ...(was || []).filter((k) => k.t > b)];
  const out = M.writeMotion(c, motion);
  if (out.style) c.style = out.style; else delete c.style;
  set(doc, out.keyframes);
  if (prop === 'scale' && follows(c)) aboutMiddle(doc, c, keys);
}
// A clip that follows the person lies off to a side, and grows about its own middle: it is moved along so that what is in the
// middle of the screen stays there.
function aboutMiddle(doc, c, keys) {
  const motion = M.readMotion(c, doc.keyframes), was = motion.translate, off = [c.box.x + c.box.w / 2 - doc.stage.w / 2, c.box.y + c.box.h / 2 - doc.stage.h / 2];
  const a = keys[0].t, b = keys.at(-1).t, moves = was && String(M.valueAt('translate', was, a)) !== String(M.valueAt('translate', was, b));
  const put = (t, v, ease) => ({ t: round(t), v: M.valueAt('translate', was, t).map((n, i) => (n + off[i]) * v - off[i]), ...(ease ? { ease } : {}) });
  const made = moves ? Array.from({ length: Math.ceil((b - a) / 0.05) + 1 }, (_, i) => { const t = Math.min(b, a + i * 0.05); return put(t, M.valueAt('scale', keys, t)); }) : keys.map((k) => put(k.t, k.v, k.ease));
  motion.translate = [...stepped({ translate: was || [] }, a).translate.filter((k) => k.t < a - 0.001), ...(was && a > 0.001 ? [{ t: round(a - 0.001), v: M.valueAt('translate', was, a) }] : []), ...made, ...(was || []).filter((k) => k.t > b)];
  const out = M.writeMotion(c, motion);
  c.style = out.style; set(doc, out.keyframes);
}

// Follow the person: the picture placed so the camera's view (follow-path.js) fills the screen, by the clip's own keyframes.
// s is the clip's span, size the picture's own size, keys the camera's positions in seconds of the file.
const follows = (c) => c.attrs?.['data-bt-follow'] === '1';
function follow(doc, c, s, keys, size) {
  const { w: W, h: H } = doc.stage, sw = size?.width || 1920, sh = size?.height || 1080, fill = Math.max(W / sw, H / sh);
  // How far a punch-in had zoomed this piece stays.
  const zoom = c.box?.w ? Math.min(3, Math.max(1, c.box.w / (sw * fill))) : 1, w = sw * fill * zoom, h = sh * fill * zoom;
  const steps = [];
  const put = (sec, ease) => {
    const v = viewAt(keys, sec, (k) => M.eased('ease-in-out', k)), room = (len, full) => Math.max(0, (len * v.size - full) / 2), slide = (at, len, full) => Math.min(room(len, full), Math.max(-room(len, full), (0.5 - at) * len * v.size));
    steps.push({ t: Math.max(0, round(onFilm(c, s, sec))), x: slide(v.x, w, W), y: slide(v.y, h, H), size: v.size, ease });
  };
  const inside = keys.filter((k) => k[0] > s.from + 0.02 && k[0] < s.to - 0.02), marks = [s.from, ...inside.map((k) => k[0]), s.to];
  marks.forEach((sec, i) => {
    const n = keys.findLastIndex((k) => k[0] <= sec + 0.0001), on = keys[n]?.[4] === 1, next = marks[i + 1];
    // A glide the clip's edge cuts through goes on in short steps.
    const whole = on && Math.abs(keys[n][0] - sec) < 0.001 && next != null && Math.abs(keys[n + 1]?.[0] - next) < 0.001;
    put(sec, whole ? 'ease-in-out' : keys[n]?.[4] === 2 ? 'hold' : undefined);
    if (on && !whole && next != null) for (let t = sec + 0.1; t < next - 0.05; t += 0.1) put(t);
  });
  // Before a jump the camera holds. Written 1 ms before it, the hold can round onto the jump and get lost, and the jump becomes a slide:
  // so the key it has been resting on since holds instead, or else it is kept a little further away.
  for (let i = steps.length - 2; i > 0; i--) {
    const q = steps[i], p = steps[i - 1]; if (q.ease !== 'hold') continue;
    if (!p.ease && ['x', 'y', 'size'].every((k) => Math.abs(p[k] - q[k]) < 0.01)) { p.ease = 'hold'; steps.splice(i, 1); } else q.t = Math.max(p.t, Math.min(q.t, round(steps[i + 1].t - 0.005)));
  }
  const same = (k) => steps.every((x) => Math.abs(x[k] - steps[0][k]) < 0.5), sized = steps.some((x) => Math.abs(x.size - steps[0].size) > 0.004), slid = !same('x') || !same('y');
  const added = effects(doc, c), motion = M.readMotion(c, doc.keyframes);
  delete motion.translate; delete motion.scale;
  const [ox, oy, k] = slid || sized ? [0, 0, 1] : [steps[0].x, steps[0].y, steps[0].size];
  // Standing still all through needs no keyframes: the clip just lies there.
  c.box = { x: Math.round((W - w * k) / 2 + ox), y: Math.round((H - h * k) / 2 + oy), w: Math.round(w * k), h: Math.round(h * k) };
  const lean = (list) => list.filter((q, i) => { const p = list[i - 1], n = list[i + 1]; return !(p && n && String(p.v) === String(q.v) && String(n.v) === String(q.v)); });
  if (slid || sized) motion.translate = lean(steps.map((x) => ({ t: x.t, v: [round(x.x), round(x.y)], ...(x.ease ? { ease: x.ease } : {}) })));
  if (sized || (k === 1 && steps[0].size < 0.996)) motion.scale = lean(steps.map((x) => ({ t: x.t, v: x.size, ...(x.ease ? { ease: x.ease } : {}) })));
  const style = (c.style || '').replace(/(clip-path|--of-fill):[^;]*;?\s*/g, '').trim(), blur = steps.some((x) => w * x.size < W - 1 || h * x.size < H - 1);
  const out = M.writeMotion({ id: c.id, style: `${blur ? '--of-fill: blur; ' : ''}${style}`.trim() }, motion);
  if (out.style) c.style = out.style; else delete c.style;
  set(doc, out.keyframes);
  c.attrs = { ...c.attrs, 'data-bt-follow': '1' };
  replay(doc, c, added);
}
// The zoom punches, shakes and slow pushes on a clip, told by the shape of their size keys, so they can be put back when
// the person's own moves are written or taken away.
function effects(doc, c) {
  const keys = M.readMotion(c, doc.keyframes).scale || [], out = [];
  for (let i = 0; i < keys.length; i++) for (const [name, [secs, at]] of Object.entries(SHAPE)) {
    const j = i + at.length - 1;
    if (!keys[j]) continue;
    const t = keys[i].t, d = keys[j].t - t, n = Math.max(2, Math.round(d / 0.05));
    if (d < 0.1 || d > secs + 0.01) continue;
    const marks = name === 'shake' ? [0, 1 / n, 1 - 1 / n, 1] : name === 'push' ? [0, (d - 0.03) / d, 1] : at;
    const k = keys[i + 1].v / keys[i].v;
    if (marks.some((x, m) => Math.abs(keys[i + m].t - (t + x * d)) > 0.006) || !(k > 1.04) || !(keys[i + 1].v / keys[j].v > 1.04)) continue;
    out.push({ name, t, d, k }); i = j; break;
  }
  return out;
}
const replay = (doc, c, list) => { for (const e of list) MOVES[e.name](doc, c, e.t, e.d, doc.stage, e.name === 'punch' ? Math.round(e.k * 100) / 100 : undefined); };
// Lets go of the person: the clip's moves go, what is left is a clip like any other.
function unfollow(doc, c) {
  if (!follows(c)) return;
  const added = effects(doc, c), motion = M.readMotion(c, doc.keyframes);
  delete motion.translate; delete motion.scale;
  const out = M.writeMotion(c, motion);
  if (out.style) c.style = out.style; else delete c.style;
  set(doc, out.keyframes);
  const { 'data-bt-follow': _, ...attrs } = c.attrs;
  if (Object.keys(attrs).length) c.attrs = attrs; else delete c.attrs;
  replay(doc, c, added);
}

// Zoom punch, shake and slow push, on the clip `c` from its second `t`; `room` is what is left of it.
const MOVES = {
  punch(doc, c, t, room, stage, k = 1.25) {
    const d = Math.min(0.6, room);
    addKeys(doc, c, 'scale', [{ t, v: 1, ease: 'ease-out' }, { t: t + d * 0.2, v: k }, { t: t + d * 0.55, v: k, ease: 'ease-in-out' }, { t: t + d, v: 1 }]);
    return d;
  },
  shake(doc, c, t, room, stage) {
    const d = Math.min(0.5, room), n = Math.max(2, Math.round(d / 0.05)), far = Math.min(stage.w, stage.h) * 0.022, way = [[0, 0], [-1, 0.7], [0.9, -0.8], [-0.7, -0.6], [0.8, 0.5], [-0.5, 0.8], [0.6, -0.4]];
    addKeys(doc, c, 'translate', Array.from({ length: n + 1 }, (_, i) => ({ t: t + (d * i) / n, v: i === n ? [0, 0] : way[i % way.length].map((x) => x * far * (1 - (i / n) * 0.6)) })));
    // A little closer while it shakes, so no edge of the picture shows.
    addKeys(doc, c, 'scale', [{ t, v: 1 }, { t: t + d / n, v: 1.08 }, { t: t + d - d / n, v: 1.08 }, { t: t + d, v: 1 }]);
    return d;
  },
  push(doc, c, t, room) {
    const d = Math.min(3, room);
    addKeys(doc, c, 'scale', [{ t, v: 1, ease: 'ease-in-out' }, { t: t + d - 0.03, v: 1.15 }, { t: t + d, v: 1 }]);
    return d;
  },
};

// Is that move at that place already? Told by its keyframes: the shares of its length they are at, and how far they go.
// A punch asked for with another strength takes the old one's place.
const SHAPE = { punch: [0.6, [0, 0.2, 0.55, 1]], shake: [0.5, [0, 0.1, 0.9, 1]], push: [3, [0, 0.99, 1]] };
function again(doc, c, name, t, len, k = 1.25) {
  const keys = M.readMotion(c, doc.keyframes).scale || [], [secs, at] = SHAPE[name], d = Math.min(secs, len - t);
  const near = (x) => keys.find((q) => Math.abs(q.t - x) < 0.006);
  for (const { t: from } of keys) {
    const long = Math.min(secs, len - from);
    if (long < 0.1 || from >= t + d - 0.01 || from + long <= t + 0.01) continue;
    const found = (name === 'push' ? [0, (long - 0.03) / long, 1] : at).map((x) => near(from + x * long));
    if (found.some((q) => !q) || !(found[1].v / found[0].v > 1.04) || !(found[1].v / found.at(-1).v > 1.04)) continue;
    if (name !== 'punch' || Math.abs(found[1].v / found[0].v - k) < 0.01) return true;
    const motion = M.readMotion(c, doc.keyframes);
    motion.scale = motion.scale.filter((q) => q.t <= from + 0.0005 || q.t >= from + long - 0.0005);
    const out = M.writeMotion(c, motion);
    c.style = out.style; set(doc, out.keyframes);
    return false;
  }
  return false;
}

// Fast, then slow, then back: the speeds over a stretch of a file `a` to `b`, as the editor's own speed curve has them.
const ramp = (a, b, speed = 1) => [[0, 1], [0.2, 3], [0.5, 3], [0.7, 0.5], [0.85, 0.5], [1, 1]].map(([x, v]) => [round(a + (b - a) * x), round(v * speed)]);
const average = (points, a, b) => S.curveAverage(points, a, b);

// The loudest moments of a list of loudness readings (dB, one every `step` seconds), at least `apart` seconds from each other.
function peaks(db, step, { most = 5, over = 7, apart = 3 } = {}) {
  const middle = [...db].sort((a, b) => a - b)[Math.floor(db.length / 2)] ?? 0, out = [];
  for (const [v, i] of db.map((v, i) => [v, i]).sort((a, b) => b[0] - a[0])) {
    if (v < middle + over || out.length >= most) break;
    if (out.every((t) => Math.abs(t - i * step) >= apart)) out.push(round(i * step));
  }
  return out.sort((a, b) => a - b);
}

// Where a word is really heard: the recogniser can be a quarter of a second off, and a swear that starts before its beep is heard.
// `db` is the loudness of the file every `step` seconds; from and to are the word in it. With no pause next to the word (talk or a game going on) it takes a little more on that side.
function heard(db, step, from, to) {
  const a = Math.round(from / step), b = Math.min(db.length - 1, Math.round(to / step)), back = Math.round(0.3 / step), on = Math.round(0.2 / step);
  const loud = Math.max(...db.slice(Math.max(0, a - back), b + 1)) - 20;
  let i = a, j = b;
  if (!(loud > -60) || a >= db.length) return [from, to];
  while (i > 0 && i > a - back && db[i - 1] >= loud) i--;
  while (j < db.length && j < b + on && db[j] >= loud) j++;
  // A consonant is quiet before the voice comes in: 0.06 s for it.
  const start = db[a] < loud && i === a ? from : i > a - back ? i * step - 0.06 : from - 0.12, end = j === b ? to : j < b + on ? j * step + 0.02 : to + 0.1;
  return [Math.max(0, Math.min(from, start)), Math.max(to, end)];
}

// How loud the talking is, in dB: a word three quarters up the list, as the ones the recogniser placed a little wrong are half silence.
function voice(db, step, words) {
  const each = words.map((w) => db.slice(Math.round(w.t / step), Math.max(1, Math.round((w.t + w.d) / step)))).filter((x) => x.length).map((x) => 10 * Math.log10(x.reduce((n, v) => n + 10 ** (v / 10), 0) / x.length)).filter((v) => v > -50).sort((x, y) => x - y);
  return each.length ? each[Math.floor(each.length * 0.75)] : null;
}

// Moves the size or the place of a clip: not for pieces of a facecam layout, whose crop would move with them.
const MOVING = /--(translate|scale|rotate)$|^motion-(in|out|loop)-/;
function still(c) {
  if (!M || !/animation/.test(c.style || '')) return;
  const style = M.withAnimations(c.style, M.animationsOf(c.style).filter((e) => !MOVING.test(e.split(/\s+/)[0])));
  if (style) c.style = style; else delete c.style;
}

module.exports = { view: viewAt, follow, follows, unfollow, scaleMoves, use, inFile, onFilm, cutMotion, hold, again, MOVES, ramp, average, peaks, heard, voice, still, preset: (style, slot, p) => M.withPreset(style, slot, p) };
