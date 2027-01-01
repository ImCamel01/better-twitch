// How an auto clip is framed, once its parts are known: what is seen in it decides the layout, where the camera looks, and where
// the captions and the title sit. Nothing here asks the AI. Pure, but for `see` (follow.js), which looks at the file.
const M = require('./short-model');
const { camera, peopleIn, onWhom, without, spansOf } = require('./follow-path');
const { captionLook, MAX } = require('./caption-presets');
const { HOOK_STYLES } = require('./card-look');

const clamp = (x, a, b) => Math.min(b, Math.max(a, x)), round = (x) => Math.round(x * 1000) / 1000;
const middle = (list) => [...list].sort((a, b) => a - b)[Math.floor(list.length / 2)];
const said = (words) => words.filter((w) => w.w).map((w) => [w.t, w.t + w.d]);
const shotsOf = (seen) => seen.reduce((out, s) => { if (s.cut || !out.length) out.push([]); out.at(-1).push(s); return out; }, []);

// ---------- the edges of the parts ----------
// A part that starts just before the video's own cut, or ends just after one, flashes another picture for a blink. So does a
// black or white one. Those go, as long as nobody says anything there. seen: one list of readings for each stretch.
const FLASH = 0.35, blank = (s) => s.light < 0.03 || s.light > 0.93;
function cleanEdges(parts, seen, words) {
  const all = seen.flat(), quiet = (a, b) => !words.some((w) => w.w && w.t < b - 0.02 && w.t + w.d > a + 0.02);
  // A word's length is a guess that often runs on past its sound: a last moment that only a word well under way reaches into is no speech.
  const ended = (a, b) => b - a <= 0.12 && !words.some((w) => w.w && w.t < b && w.t > a - 0.25);
  const on = (x, y) => x && y && Math.abs(x.b - y.a) < 0.05;
  return parts.map((p, i) => {
    let { a, b } = p;
    const inside = all.filter((s) => s.t > p.a + 0.001 && s.t < p.b - 0.001), cuts = inside.filter((s) => s.cut).map((s) => s.t);
    if (!on(parts[i - 1], p)) {
      const first = cuts.filter((t) => t - a <= FLASH).at(-1), lit = inside.find((s) => !blank(s)), at = all.find((s) => s.t >= p.a - 0.001), dark = at && blank(at);
      for (const t of [first, dark && lit && lit.t - a <= 1.5 ? lit.t : undefined]) if (t > a && quiet(a, t)) a = t;
    }
    if (!on(p, parts[i + 1])) {
      const last = cuts.find((t) => b - t <= FLASH), lit = inside.findLastIndex((s) => !blank(s)), end = lit >= 0 && inside[lit + 1];
      for (const t of [last, end && b - end.t <= 1.5 ? end.t : undefined]) if (t !== undefined && t < b && (quiet(t, b) || ended(t, b))) b = t;
    }
    return b - a >= Math.max(0.4, (p.b - p.a) * 0.5) ? { ...p, a: round(a), b: round(b) } : p;
  });
}

// ---------- the layout ----------
// Someone is in the picture, big enough to be what it is about, most of the time.
const peopled = (seen) => { const all = seen.flat(); return all.length > 0 && all.filter((s) => s.faces.some((f) => f.h > 0.07) || s.people.some((p) => p.h > 0.5)).length >= all.length * 0.5; };

// Two people who sit still, too far apart for one tall picture, going back and forth quickly: one above the other, all through.
// Returns what the layout `split` needs, or null.
function pairOf(seen, { width, height, words }) {
  const all = seen.flat(), crop = (height / width) * (9 / 16), talk = said(words), heard = (t) => talk.some(([a, b]) => t > a - 0.2 && t < b + 0.2);
  let turns = 0, time = 0, held = 0, first = null; const share = [0, 0], boxes = [[], []];
  for (const shot of shotsOf(all)) {
    const who = peopleIn(shot).filter((p) => p.n > shot.length * 0.6).sort((x, y) => x.box.x - y.box.x), long = shot.at(-1).t - shot[0].t;
    time += long;
    if (who.length !== 2) continue;
    const at = who.map((p) => middle(p.at.filter(Boolean).map((f) => f.x + f.w / 2)));
    first ||= at;
    if (at[1] - at[0] < crop * 1.05 || at.some((x, k) => Math.abs(x - first[k]) > 0.06)) continue;
    held += long;
    const on = onWhom(shot, who, heard);
    on.forEach((k, i) => { share[k]++; if (i && on[i - 1] !== k) turns++; });
    who.forEach((p, k) => boxes[k].push(...p.at.filter(Boolean)));
  }
  if (!time || held < time * 0.9 || turns / (time / 60) < 8 || Math.min(...share) < (share[0] + share[1]) * 0.25) return null;
  const aspect = 1080 / 960, box = (list, room) => {
    const x = middle(list.map((f) => f.x + f.w / 2)), y = middle(list.map((f) => f.y + f.h / 2)), tall = middle(list.map((f) => f.h)), h = clamp(Math.min(tall * 3.2, (Math.min(room, Math.max(tall * 0.9, 2 * Math.min(x, 1 - x))) * width) / aspect / height), 0.25, 1), w = Math.min(1, (h * height * aspect) / width);
    return { x: clamp(x - w / 2, 0, 1 - w), y: clamp(y - h * 0.42, 0, 1 - h), w, h };
  };
  const room = first[1] - first[0], [a, b] = boxes.map((l) => box(l, room));
  return { layout: 'split', camTop: true, camShare: 0.5, cam: a, game: { x: b.x + b.w / 2, y: b.y + b.h / 2, zoom: clamp(1 / b.h, 1, 4) } };
}

// ---------- where the words go ----------
// What must stay in sight at one moment, on the finished screen: [{ x, y, w, h, cost }], shares of it.
function onScreen(edit, part, s, width, height) {
  const [W, H] = M.dims(edit), { items } = M.boxes(edit, part, width, height, s.t), out = [];
  const put = (b, cost) => {
    for (const { src, dst } of items) {
      const x0 = Math.max(b.x * width, src.x), x1 = Math.min((b.x + b.w) * width, src.x + src.w), y0 = Math.max(b.y * height, src.y), y1 = Math.min((b.y + b.h) * height, src.y + src.h);
      if (x1 <= x0 || y1 <= y0) continue;
      const kx = dst.w / src.w, ky = dst.h / src.h;
      out.push({ x: (dst.x + (x0 - src.x) * kx) / W, y: (dst.y + (y0 - src.y) * ky) / H, w: ((x1 - x0) * kx) / W, h: ((y1 - y0) * ky) / H, ...cost });
    }
  };
  for (const f of s.faces) { put(f, { kind: 'face' }); put({ ...f, y: f.y - f.h * 0.3, h: f.h * 0.3 }, { kind: 'hair' }); }
  // Letters in the picture: places next to each other in a row are one line of them, and a lone one is only an edge.
  const rows = new Map();
  for (const [k] of s.text || []) { const y = Math.floor(k / 32); rows.set(y, [...(rows.get(y) || []), k % 32]); }
  for (const [y, xs] of rows) { xs.sort((a, b) => a - b); for (let i = 0, j; i < xs.length; i = j) { for (j = i + 1; j < xs.length && xs[j] - xs[j - 1] <= 2;) j++; if (j - i >= 2) put({ x: xs[i] / 32, y: y / 18, w: (xs[j - 1] - xs[i] + 1) / 32, h: 1 / 18 }, { kind: 'text' }); } }
  if (!s.faces.length && s.move?.much > 0.02) put({ x: s.move.x - 0.06, y: s.move.y - 0.1, w: 0.12, h: 0.2 }, { kind: 'move' });
  return out.filter((b) => b.w > 0.02 && b.h > 0.008);
}
// How much a band of text, its middle at y, is in the way of these, 0 to about 1.
const WEIGHT = { face: 1, hair: 0.25, text: 0.7, move: 0.3 };
function inWay(things, y, half, wide) {
  let most = 0, more = 0;
  for (const b of things) {
    const up = Math.min(y + half, b.y + b.h) - Math.max(y - half, b.y), side = Math.min(0.5 + wide / 2, b.x + b.w) - Math.max(0.5 - wide / 2, b.x);
    if (up <= 0 || side <= 0) continue;
    // Small faces far back matter less than the one the clip is about.
    const v = WEIGHT[b.kind] * Math.min(1, up / Math.min(b.h, half * 2) + 0.15) * Math.min(1, side / Math.min(b.w, wide) + 0.1) * (b.kind === 'face' || b.kind === 'hair' ? clamp(b.h / 0.1, 0.3, 1) : 1);
    if (v > most) { more += most * 0.2; most = v; } else more += v * 0.2;
  }
  return Math.min(1.3, most + more);
}
// About how tall and wide a block of text gets, as shares of the screen.
function sizeOf(px, texts, max, line, upper, [W, H]) {
  const wide = texts.map((t) => t.length * px * (upper ? 0.62 : 0.54)), rows = wide.map((w) => Math.min(3, Math.ceil(w / max))).sort((a, b) => a - b);
  return { half: ((rows[Math.floor(rows.length * 0.8)] || 1) * px * line) / H / 2 + 0.006, wide: Math.min(max, Math.max(px * 3, middle(wide) || max)) / W };
}
// Kept clear of what TikTok, Shorts and Reels lay over a tall video: the top bar, and the name and text at the bottom.
const ROOM = { '9:16': { top: 0.1, bottom: 0.79, like: 0.68, hook: 0.2 }, '1:1': { top: 0.05, bottom: 0.95, like: 0.8, hook: 0.14 }, '16:9': { top: 0.05, bottom: 0.95, like: 0.86, hook: 0.14 } };
const CHANGE = 0.8; // what moving the captions costs, in seconds of being fully in the way
const SPOTS = { top: 0.2, middle: 0.5, bottom: 0.7 };

// Where the captions and the title go: { captions, hook, moves }. spot: a place picked by someone, 0-1, or null. hookSpot the same.
// moves: [[seconds of the clip, y]] when no single place stays clear: the captions change place there, at a cut.
function places(edit, seen, words, { width, height, spot = null, hookSpot = null, maySwitch = true }) {
  const usual = ROOM[edit.shape || '9:16'], room = edit.layout === 'split' && edit.camShare === 0.5 ? { ...usual, like: 0.5 } : usual, size = M.dims(edit), tm = M.timing(edit, 30), pgs = edit.captions.on ? M.pages(edit, words, tm) : [], all = seen.flat();
  const look = captionLook(edit.captions), box = HOOK_STYLES[edit.hook.style] || HOOK_STYLES.white, title = edit.hook.on ? String(edit.title || '').trim() : '';
  const cap = sizeOf(look.size * (edit.captions.size || 1), pgs.map((p) => p.words.map((w) => w.text).join(' ')), Math.min(look.width || MAX, MAX), 1.25, look.upper, size), top = sizeOf(box.size * edit.hook.size, [title], MAX - 60, 1.42, false, size);
  // Every reading that makes it into the video, with how long it stands and what is written over it then.
  const views = [];
  for (const p of tm.parts) {
    const list = all.filter((s) => s.t >= p.a - 0.25 && s.t < p.a + p.len * p.speed - 0.001);
    list.forEach((s, i) => {
      const a = Math.max(s.t, p.a), b = Math.min(list[i + 1]?.t ?? Infinity, p.a + p.len * p.speed), from = M.toOut(tm, p, a), to = M.toOut(tm, p, b);
      if (b <= a) return;
      const over = (x, y) => Math.max(0, Math.min(to, y) - Math.max(from, x));
      views.push({ t: a, cut: s.cut || (!i && p.fresh), things: onScreen(edit, p, { ...s, t: a }, width, height), said: pgs.reduce((n, g) => n + over(g.from, g.to), 0), titled: title ? over(0, edit.hook.secs || Infinity) : 0 });
    });
  }
  // The title reads first, so captions at the top leave it its place above them.
  const over = title && hookSpot === null ? top.half * 2 + 0.012 : 0, steps = []; for (let y = Math.ceil((room.top + over + cap.half) * 50) / 50; y <= room.bottom - cap.half + 1e-6; y += 0.02) steps.push(round(y));
  const cost = (list, key, y, t) => { const sum = list.reduce((n, v) => n + v[key], 0); return sum ? list.reduce((n, v) => n + v[key] * inWay(v.things, y, t.half, t.wide), 0) / sum : 0; };
  const lean = (y, to) => Math.max(0, Math.abs(y - to) - 0.03) * 0.3;
  const best = (list, ys, key, t, to, more = () => 0) => ys.map((y) => ({ y, way: cost(list, key, y, t) })).map((c) => ({ ...c, all: c.way + lean(c.y, to) + more(c.y) })).sort((a, b) => a.all - b.all)[0];
  const out = { captions: edit.captions.y, hook: edit.hook.y, moves: null };
  if (pgs.length) {
    if (spot !== null) out.captions = spot;
    else if (steps.length) {
      const one = best(views, steps, 'said', cap, room.like);
      out.captions = one.y; out.way = one.way;
      // One place is in the way a lot, and changing it at the cuts helps a lot: then it does, but it never hops around.
      if (maySwitch && one.way > 0.12) {
        const near = steps.filter((y) => Math.abs(y - one.y) <= 0.24), shots = []; for (const v of views) { if (v.cut || !shots.length) shots.push([]); shots.at(-1).push(v); }
        const secs = (s) => s.reduce((n, v) => n + v.said, 0), table = shots.map((s) => near.map((y) => (cost(s, 'said', y, cap) + lean(y, one.y) * 0.3) * secs(s)));
        // The places that are least in the way over all shots together, where every change has its price.
        let sum = near.map((y, k) => table[0][k]); const from = [];
        for (const row of table.slice(1)) { const least = sum.indexOf(Math.min(...sum)); from.push(sum.map((v, k) => (v <= sum[least] + CHANGE ? k : least))); sum = sum.map((v, k) => Math.min(v, sum[least] + CHANGE) + row[k]); }
        let k = sum.indexOf(Math.min(...sum)); const at = [k]; for (const back of from.reverse()) at.unshift(k = back[k]);
        const way = shots.reduce((n, s, i) => n + cost(s, 'said', near[at[i]], cap) * secs(s), 0) / (secs(views) || 1), spots = shots.map((s, i) => [round(s[0].t), near[at[i]]]).filter((x, i) => !i || at[i] !== at[i - 1]);
        if (spots.length > 1 && way < one.way * 0.65) Object.assign(out, { moves: spots, way });
      }
    }
  }
  if (title) {
    // Never on top of the captions: that is unreadable, whoever picked the places.
    const near = pgs.length && !(edit.hook.secs && pgs[0].from >= edit.hook.secs) ? out.moves ? views.filter((v) => v.titled).map((v) => (out.moves.findLast(([t]) => t <= v.t) || out.moves[0])[1]) : [out.captions] : [], apart = top.half + cap.half + 0.012, free = (y) => near.every((c) => Math.abs(y - c) >= apart);
    const ys = []; for (let y = Math.ceil((room.top + top.half) * 50) / 50; y <= room.bottom - top.half; y += 0.02) ys.push(round(y));
    const ok = ys.filter(free);
    if (hookSpot !== null) out.hook = free(hookSpot) || !ok.length ? hookSpot : ok.sort((a, b) => Math.abs(a - hookSpot) - Math.abs(b - hookSpot))[0];
    else if (ok.length) out.hook = best(views, ok, 'titled', top, room.hook, (y) => (near.some((c) => c < y) ? 0.15 : 0)).y;
  }
  return out;
}

// Where the captions were put by someone, or null: picked on the page, in the style, the brand, a preset of their own, or dragged
// there on this streamer's last video.
function picked(settings, edit, usual) {
  const spot = settings.autoCaptionSpot || 'auto';
  if (SPOTS[spot]) return SPOTS[spot];
  if (spot === 'always') return null;
  let tweak = null; try { tweak = JSON.parse(settings.autoCaptionTweak || 'null'); } catch { /* not one */ }
  const choice = settings.autoCaptionStyle || 'auto', own = (settings.captionPresets || []).find((p) => p.id === choice), plain = M.LOOK.captions.y;
  // Older versions wrote the usual height down beside a changed color or size. Together with those, and no different, it was not a choice.
  const beside = tweak && 'size' in tweak && Math.abs(tweak.y * 100 - (settings.captionHeight ?? plain * 100)) < 0.5;
  if (tweak?.style === choice && tweak.y && !beside) return tweak.y;
  if (own?.look?.y) return own.look.y;
  if (choice === 'auto' && edit.brand?.captions?.y) return edit.brand.captions.y;
  const height = (settings.captionHeight ?? plain * 100) / 100;
  return choice === 'auto' && usual !== undefined && Math.abs(usual - plain) > 0.005 ? usual : Math.abs(height - plain) > 0.005 ? height : null;
}

// The whole of it. edit: as the AI and the settings made it. base: the look it was made on. see: follow.js. skip: the facecam's box.
// Anything that can't be done is left as it was: the video is always made.
async function frame(edit, { see, file, id, width, height, words = [], settings = {}, base, skip = null, signal, onPercent }) {
  const raw = await see({ file, id, spans: spansOf(edit.parts), width, height, signal, onPercent });
  if (!raw.flat().length) return edit;
  const seen = skip ? raw.map((l) => without(l, skip)) : raw, view = M.dims(edit)[0] / M.dims(edit)[1], two = settings.autoTwo || 'auto';
  let out = { ...edit, parts: cleanEdges(edit.parts, raw, words) };
  if (settings.autoLayout !== false && settings.autoFull !== false && out.layout === 'fit' && edit.shape !== '16:9' && peopled(seen)) out.layout = 'fill';
  if (out.layout === 'fill' && settings.autoFollow !== false) {
    const pair = two === 'auto' && !edit.shape && settings.autoLayout !== false && pairOf(seen, { width, height, words });
    if (pair) out = { ...out, ...pair };
    else { const keys = camera(seen.flat(), { aspect: width / height, view, pace: settings.followPace, whole: two === 'whole', talk: said(words) }); if (keys.length) out.follow = keys; }
  }
  const spot = picked(settings, edit, base?.captions?.y), hookHeight = base?.hook?.y ?? M.LOOK.hook.y;
  const at = places(out, raw, words, { width, height, spot, hookSpot: Math.abs(hookHeight - M.LOOK.hook.y) > 0.005 ? hookHeight : null, maySwitch: true });
  out.captions = { ...out.captions, y: at.captions, ...(at.moves ? { moves: at.moves } : {}) };
  out.hook = { ...out.hook, y: at.hook };
  return M.tidy(out, Infinity);
}

module.exports = { frame, cleanEdges, peopled, pairOf, places, picked, SPOTS };
