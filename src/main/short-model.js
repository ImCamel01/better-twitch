// What a vertical edit is, and the arithmetic both the preview and the export use, so they can't drift apart.
//
// An edit: { layout, camTop, camShare, game, frame, pip, hook, captions, tag, audio   <- the "look", reusable on other clips
//            title, cam, parts, follow?, brand? }                                     <- about this one clip
// brand: the brand it was made with, as it was then (brand.js): its logo, and an end card after the last part.
// follow: where a filled screen looks over time (follow-path.js).
// parts are the stretches of the clip that are kept, in order: [{ a, b, layout?, zoom?, speed? }], in clip seconds.
// Words are [{ t, d, w, bleep?, key?, who? }], in clip seconds; who: 0 talks most (voices.js). audio.game: how loud all but the voices is. Boxes are 0-1 fractions of the source picture.
const { tidyKeys, viewAt } = require('./follow-path');
const { FONTS, POP, beatsOf, captionLook, steps } = require('./caption-presets');
const { tidyStamp, endSecs } = require('./brand');
const { noTiny, together } = require('./cuts');
const W = 1080, H = 1920;
// The shapes a finished video can have. An edit without a shape is 9:16; everything here is worked out on its own canvas.
const SHAPES = { '9:16': [W, H], '1:1': [1080, 1080], '16:9': [1920, 1080] };
const dims = (e) => SHAPES[e?.shape] || SHAPES['9:16'];
const LAYOUTS = { split: 'Facecam and gameplay', fill: 'Fill the screen', fit: 'Full frame, blurred background', pip: 'Gameplay with small facecam', cam: 'Just the facecam' };
const NEEDS_CAM = ['split', 'pip', 'cam'];
const LOOK = {
  layout: 'split', camTop: true, camShare: null, game: { x: 0.5, y: 0.5, zoom: 1 }, frame: { y: 0.5, zoom: 1 }, pip: { x: 0.94, y: 0.12, size: 0.42 },
  hook: { on: true, style: 'white', size: 1, y: 0.2, secs: 4 },
  captions: { on: true, style: 'pop', color: '#ffe14a', size: 1, y: 0.66, words: 3 },
  tag: { on: false, text: '', y: 0.92 },
  audio: { level: true, bleep: 'off', mask: false, game: 1 },
};

const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const num = (x, a, b, d) => (Number.isFinite(Number(x)) && x !== null && x !== '' ? clamp(Number(x), a, b) : d);
const even = (x) => Math.round(x / 2) * 2;
const pick = (x, list, d) => (list.includes(x) ? x : d);

function tidyCam(c) {
  if (!c) return null;
  const x = num(c.x, 0, 1, 0), y = num(c.y, 0, 1, 0), w = num(c.w, 0, 1 - x, 0), h = num(c.h, 0, 1 - y, 0);
  return w > 0.02 && h > 0.02 ? { x, y, w, h } : null;
}

// Fills in anything missing and keeps every number in range. Saved edits and looks from older versions go through here too.
function tidyLook(e = {}) {
  const D = LOOK, g = { ...D.game, ...e.game }, f = { ...D.frame, ...e.frame }, p = { ...D.pip, ...e.pip }, h = { ...D.hook, ...e.hook }, c = { ...D.captions, ...e.captions }, t = { ...D.tag, ...e.tag }, a = { ...D.audio, ...e.audio };
  return {
    layout: pick(e.layout, Object.keys(LAYOUTS), D.layout), camTop: e.camTop !== false, camShare: num(e.camShare, 0.2, 0.7, null),
    game: { x: num(g.x, 0, 1, 0.5), y: num(g.y, 0, 1, 0.5), zoom: num(g.zoom, 1, 4, 1) }, frame: { y: num(f.y, 0, 1, 0.5), zoom: num(f.zoom, 1, 3, 1) },
    pip: { x: num(p.x, 0, 1, D.pip.x), y: num(p.y, 0, 1, D.pip.y), size: num(p.size, 0.2, 0.9, D.pip.size) },
    hook: { on: !!h.on, style: String(h.style), size: num(h.size, 0.5, 2, 1), y: num(h.y, 0.03, 0.97, D.hook.y), secs: num(h.secs, 0, 600, D.hook.secs) },
    captions: { on: !!c.on, style: String(c.style), color: /^#[0-9a-f]{6}$/i.test(c.color) ? c.color : D.captions.color, size: num(c.size, 0.5, 2, 1), y: num(c.y, 0.03, 0.97, D.captions.y), words: Math.round(num(c.words, 1, 8, 3)), ...(c.who ? { who: true } : {}), ...(FONTS[c.font] ? { font: c.font } : {}), ...(/^#[0-9a-f]{6}$/i.test(c.text) ? { text: c.text } : {}) },
    tag: { on: !!t.on, text: String(t.text || '').slice(0, 60), y: num(t.y, 0.03, 0.97, D.tag.y) },
    audio: { level: !!a.level, bleep: pick(a.bleep, ['off', 'mute', 'bleep'], 'off'), mask: !!a.mask, game: num(a.game, 0, 1, 1) },
  };
}
// captions.moves: [[seconds of the clip, y]], where the captions change place at a cut because no one place stays clear (framing.js).
const tidyMoves = (list) => { const ok = (Array.isArray(list) ? list : []).filter((m) => Array.isArray(m) && m.every(Number.isFinite) && m.length === 2).slice(0, 200).map(([t, y]) => [t, clamp(y, 0.03, 0.97)]); return ok.length > 1 ? ok : null; };
// The motion graphic over it (auto-graphics.js): { id, at, secs }, in seconds of the finished video.
const tidyGraphic = (g) => (g && /^[\w-]{1,60}$/.test(g.id) && g.at >= 0 && g.secs > 0 ? { id: g.id, at: Number(g.at), secs: Number(g.secs) } : null);
const MIN = 0.1; // seconds; shorter pieces are dropped
function tidy(e = {}, duration) {
  const parts = (Array.isArray(e.parts) && e.parts.length ? e.parts : [{ a: 0, b: duration }])
    .map((p) => ({ a: num(p.a, 0, duration, 0), b: num(p.b, 0, duration, duration), zoom: num(p.zoom, 1, 3, 1), speed: num(p.speed, 0.25, 4, 1), ...(LAYOUTS[p.layout] ? { layout: p.layout } : {}) }))
    .filter((p) => p.b - p.a >= MIN);
  const look = tidyLook(e), moves = tidyMoves(e.captions?.moves);
  if (moves) look.captions.moves = moves;
  return { ...look, title: String(e.title || '').slice(0, 200), cam: tidyCam(e.cam), ...(SHAPES[e.shape] && e.shape !== '9:16' ? { shape: e.shape } : {}), ...(tidyKeys(e.follow) ? { follow: tidyKeys(e.follow) } : {}), ...(tidyStamp(e.brand) ? { brand: tidyStamp(e.brand) } : {}), ...(tidyGraphic(e.graphic) ? { graphic: tidyGraphic(e.graphic) } : {}), parts: parts.length ? parts : [{ a: 0, b: duration, zoom: 1, speed: 1 }] };
}
const wordList = (t) => [...new Set(String(t || '').split(/[,\n]+/).map((w) => bare(w.trim()).toLowerCase()).filter(Boolean))];
// The settings in prefs-vertical.js, as the look a new vertical starts with and the choices around it.
function prefsOf(s = {}) {
  const part = (x) => (x === undefined ? undefined : x / 100), given = (o) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined));
  return {
    start: s.verticalStart || 'last', autoCaptions: s.autoCaptions !== false, autoCut: !!s.cutSilence, gap: num(s.silenceGap, 0.2, 3, 0.6), size: s.verticalSize === 720 ? 720 : 1080, fps: s.verticalFps || 0,
    quality: s.encodeQuality || 'high', goal: s.verticalGoal || 0, safe: !!s.verticalSafe, bleepWords: wordList(s.bleepWords), allowWords: wordList(s.allowWords),
    look: tidyLook({ layout: s.verticalLayout, camTop: s.facecamTop, tag: given({ on: s.verticalTag }),
      captions: given({ on: s.verticalCaptions, who: s.captionSpeakers || undefined, style: s.captionStyle, color: s.captionColor, text: s.captionText || undefined, font: s.captionFont || undefined, words: s.captionWords, size: part(s.captionSize), y: part(s.captionHeight) }),
      hook: given({ on: s.hookOn, style: s.hookStyle, secs: s.hookSecs, size: part(s.hookSize), y: part(s.hookHeight) }), audio: given({ game: part(s.gameSound), bleep: s.swearing, mask: s.swearStars, level: s.levelVolume }) }),
  };
}
const lookOf = (e) => tidyLook(e);

// Biggest piece of `box` (pixels) with the wanted shape, made smaller by zoom and centred as near cx, cy (0-1 within box) as it fits.
function cover(box, aspect, zoom = 1, cx = 0.5, cy = 0.5) {
  let w = box.w, h = w / aspect;
  if (h > box.h) { h = box.h; w = h * aspect; }
  w = Math.max(16, even(w / zoom)); h = Math.max(16, even(h / zoom));
  const x = even(box.x + clamp(cx * box.w - w / 2, 0, Math.max(0, box.w - w))), y = even(box.y + clamp(cy * box.h - h / 2, 0, Math.max(0, box.h - h)));
  return { x: Math.max(0, x), y: Math.max(0, y), w, h };
}

const layoutOf = (e, part) => { const l = part?.layout || e.layout; return NEEDS_CAM.includes(l) && !e.cam ? (l === 'pip' ? 'fill' : 'fit') : l; };

// How a filled screen that follows the person lies at a second of the clip: the whole picture's box on it, in pixels, uneven.
function placed(e, part, sw, sh, t) {
  const [W, H] = dims(e), v = viewAt(e.follow, t), k = Math.max(W / sw, H / sh) * v.size * (part?.zoom || 1), w = sw * k, h = sh * k;
  const along = (at, len, room) => (len > room ? clamp(room / 2 - at * len, room - len, 0) : (room - len) / 2);
  return { x: along(v.x, w, W), y: along(v.y, h, H), w, h };
}

// Where each piece of the source goes for one part: { blur, items: [{ src, dst, cam?, edge? }] }. Both in pixels, all even numbers.
function boxes(e, part, sw, sh, t) {
  const [W, H] = dims(e), full = { x: 0, y: 0, w: even(sw - 0.99), h: even(sh - 0.99) }, layout = layoutOf(e, part), z = part?.zoom || 1, c = e.cam;
  const cam = c && { x: c.x * sw, y: c.y * sh, w: c.w * sw, h: c.h * sh };
  const game = (w, h) => cover(full, w / h, e.game.zoom * z, e.game.x, e.game.y);
  if (layout === 'split') {
    const camH = even(e.camShare ? H * e.camShare : clamp((W * cam.h) / cam.w, (H * 5) / 24, H / 2)), rest = H - camH;
    return { blur: false, items: [{ cam: true, src: cover(cam, W / camH), dst: { x: 0, y: e.camTop ? 0 : rest, w: W, h: camH } }, { src: game(W, rest), dst: { x: 0, y: e.camTop ? camH : 0, w: W, h: rest } }] };
  }
  if (layout === 'cam') return { blur: false, items: [{ cam: true, src: cover(cam, W / H, z), dst: { x: 0, y: 0, w: W, h: H } }] };
  if (layout === 'fit') {
    // Wider than the screen when zoomed, so trim the sides instead of letting it spill over.
    const zoom = e.frame.zoom * z;
    // A tall clip on a wider screen: whole, with the blur at its sides.
    if (e.shape && full.w / full.h < W / H - 0.01) { const w = even((H * full.w) / full.h); return { blur: true, items: [{ src: cover(full, w / H, zoom), dst: { x: even((W - w) / 2), y: 0, w, h: H } }] }; }
    const h = Math.min(H, even((W * full.h * zoom) / full.w)), src = cover(full, W / h, Math.max(1, (zoom * W * full.h) / (full.w * h)), 0.5, 0.5);
    return { blur: true, items: [{ src, dst: { x: 0, y: even((H - h) * e.frame.y), w: W, h } }] };
  }
  if (layout === 'fill' && e.follow) {
    const p = placed(e, part, sw, sh, t ?? part?.a ?? 0), k = p.w / sw, x = Math.max(0, p.x), y = Math.max(0, p.y), w = Math.min(W, p.x + p.w) - x, h = Math.min(H, p.y + p.h) - y;
    return { blur: w < W - 1 || h < H - 1, items: [{ src: { x: (x - p.x) / k, y: (y - p.y) / k, w: w / k, h: h / k }, dst: { x, y, w, h } }] };
  }
  const items = [{ src: game(W, H), dst: { x: 0, y: 0, w: W, h: H } }];
  if (layout === 'pip') {
    const w = even(W * e.pip.size), h = Math.min(H, even((w * cam.h) / cam.w));
    items.push({ cam: true, edge: true, src: cover(cam, w / h), dst: { x: even((W - w) * e.pip.x), y: even((H - h) * e.pip.y), w, h } });
  }
  return { blur: false, items };
}

// fresh: a part that starts after a cut. on: one that the next goes straight on from.
// `total` is the clip's own parts; an end card adds `tail` frames, `all` seconds in the end.
// Output timing. Every part lasts a whole number of frames, so sound, picture and captions stay together over many cuts.
function timing(e, fps) {
  let frame = 0, last = null;
  const parts = e.parts.map((p, i) => {
    // Split for a zoom, not cut: it goes on exactly where the part before it stopped, or the sound would skip.
    const on = !!last && together(e.parts[i - 1], p), a = on ? last.a + last.len * last.speed : p.a;
    const frames = Math.max(1, Math.round(((p.b - a) / p.speed) * fps));
    const x = { ...p, a, i, frame, frames, at: frame / fps, len: frames / fps };
    if (on) last.on = true; else x.fresh = true;
    frame += frames;
    return last = x;
  });
  const tail = Math.round(endSecs(e.brand) * fps);
  return { fps, parts, frames: frame, total: frame / fps, tail, all: (frame + tail) / fps };
}
const partAtOut = (tm, t) => tm.parts.find((p) => t < p.at + p.len) || tm.parts.at(-1);
const toSource = (tm, t) => { const p = partAtOut(tm, t); return clamp(p.a + (t - p.at) * p.speed, p.a, p.b); };
const toOut = (tm, p, s) => p.at + (s - p.a) / p.speed;

const SWEARS = /^(motherf\w+|\w*fuck\w*|fck\w*|\w*shit\w*|bitch\w*|cunt\w*|pussy|pussies|dicks?|dickhead\w*|cock|cocks|cocksucker\w*|asshole\w*|whore\w*|slut\w*|nigg\w*|fag|fags|faggot\w*|retard\w*|bastard\w*|cum|cumming|scheiß\w*|scheiss\w*|fick\w*|gefickt|fotze\w*|hurensohn\w*|arschloch\w*|wichser\w*|puta\w*|mierda|joder|putain|merde)$/i;
const bare = (w) => w.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '');
let mine = { add: new Set(), skip: new Set() };
const setSwears = ({ bleepWords, allowWords }) => { mine = { add: new Set(bleepWords), skip: new Set(allowWords) }; };
const isSwear = (w) => { const b = bare(w).toLowerCase(); return mine.add.has(b) || (!mine.skip.has(b) && SWEARS.test(b)); };
const bleeped = (word) => word.bleep ?? isSwear(word.w);
const mask = (w) => { const b = bare(w); return b.length < 3 ? w : w.replace(b, b[0] + '*'.repeat(b.length - 2) + b.at(-1)); };

// When nothing is to be heard: every bleeped word with a little before and after it, as a word's time is only right to about a tenth of a
// second and its first letter would slip through. The margins are ffmpeg-skill's (c) 2026 kajisho5, MIT (src/tools/redact/spoken.rs at 79cd9ec0);
// the one after gives way to the next word.
function hushes(words) {
  const out = [];
  (words || []).forEach((w, i) => {
    if (!w.w || !bleeped(w)) return;
    const end = w.t + w.d, next = words[i + 1], a = Math.max(0, w.t - 0.08), b = end + (next && !bleeped(next) ? clamp(next.t - end, 0.03, 0.12) : 0.12), last = out.at(-1);
    if (last && a <= last[1] + 0.02) last[1] = Math.max(last[1], b); else out.push([a, b]);
  });
  return out;
}

// Groups the kept words into what is on screen at once: [{ from, to, first, last, words: [{ i, text, from }] }], in output seconds.
// Works on any edit; `first` and `last` point back into the word list so a line can be edited.
function pages(e, words, tm) {
  const out = [], per = e.captions.words;
  for (const p of tm.parts) {
    let page = null;
    words.forEach((x, i) => {
      const mid = x.t + x.d / 2;
      if (!x.w || mid < p.a || mid >= p.b) return;
      const from = Math.max(p.at, toOut(tm, p, x.t)), to = Math.min(p.at + p.len, toOut(tm, p, x.t + x.d)), prev = page?.words.at(-1), other = e.captions.who && prev && (words[prev.i].who || 0) !== (x.who || 0);
      if (!page || other || page.words.length >= per || from - prev.to > 0.7 || /[.!?…]["')]?$/.test(words[prev.i].w)) { page = { from, words: [], first: i }; const m = e.captions.moves?.findLast(([t]) => t <= mid); if (m) page.y = m[1]; out.push(page); }
      page.words.push({ i, from, to, text: e.audio.mask && bleeped(x) ? mask(x.w) : x.w, ...(x.key === undefined ? {} : { key: x.key }), ...(e.captions.who && x.who ? { who: x.who } : {}) });
      page.last = i;
    });
  }
  out.forEach((p, k) => { p.to = Math.min(tm.total, p.words.at(-1).to + 0.35, out[k + 1]?.from ?? Infinity); });
  return out;
}

// A card's parts as long as they are in its saved video, a whole number of pictures each, so a timeline cut to them stays in step
// with it. One that goes straight on into the next is left alone.
function framed(parts, fps) {
  const all = [...parts].sort((x, y) => x.a - y.a);
  return all.map((p, i) => {
    const speed = p.speed || 1, b = p.a + (Math.max(1, Math.round(((p.b - p.a) / speed) * fps)) / fps) * speed, next = all[i + 1]?.a ?? Infinity;
    return next - p.b <= 0.05 || b > next ? { ...p } : { ...p, b };
  });
}

// The same groups for a timeline made of the whole clip: [{ t, end, words: [{ t, w }] }], in clip seconds. What the edit left out
// is grouped too, for when it is brought back. A part's `to`: where the timeline is cut after it, when that isn't b. A caption's end may lie past its part: it stays that long over the cut.
function clipPages(words, kept, size, who = false) {
  const parts = [...(kept?.length ? kept : [{ a: 0, b: Infinity }])].sort((x, y) => x.a - y.a), all = [];
  let end = 0;
  for (const p of parts) { if (p.a > end) all.push({ a: end, b: p.a, speed: 1 }); all.push({ ...p, speed: p.speed || 1 }); end = Math.max(end, p.to ?? p.b); }
  if (end < Infinity) all.push({ a: end, b: Infinity, speed: 1 });
  return all.flatMap((p) => {
    const own = pages({ captions: { words: size, who }, audio: { mask: false } }, words, { parts: [{ ...p, at: 0, len: (p.b - p.a) / p.speed }], total: Infinity }), src = (t) => p.a + t * p.speed;
    return own.map((x) => ({ t: src(x.from), end: src(x.to), words: x.words.map((w) => ({ t: src(w.from), w: w.text })) }));
  });
}

// Which picture is on screen at output time t. Same key, same picture.
function state(e, tm, pgs, t) {
  const n = pgs.findIndex((p) => t >= p.from - 1e-6 && t < p.to - 1e-6), page = n < 0 ? null : pgs[n], part = partAtOut(tm, t);
  let word = 0;
  if (page) page.words.forEach((w, k) => { if (t >= w.from - 1e-6) word = k; });
  const hook = e.hook.on && !!e.title.trim() && (!e.hook.secs || t < e.hook.secs);
  const pop = page ? steps(t, page.from, POP) : 0, beat = page ? steps(t, page.words[word].from, beatsOf(captionLook(e.captions))) : 0, pip = layoutOf(e, part) === 'pip';
  return { page, word, hook, pop, beat, pip, key: `${hook ? 'h' : ''}${pip ? 'p' : ''}${page ? `${n}.${word}.${pop}.${beat}` : ''}` };
}
// The export's text layer: [{ key, frames, t }], one entry per change.
function overlayRuns(e, words, tm) {
  const pgs = e.captions.on ? pages(e, words, tm) : [], runs = [];
  for (let f = 0; f < tm.frames; f++) {
    const t = f / tm.fps, s = state(e, tm, pgs, t);
    if (runs.at(-1)?.key === s.key) runs.at(-1).frames++; else runs.push({ key: s.key, frames: 1, t });
  }
  if (tm.tail) runs.push({ key: 'end', frames: tm.tail, t: tm.total, end: true });
  return runs;
}

// New text for the words first..last. Same number of words keeps every time; otherwise they share the stretch out by length.
function retype(words, first, last, text) {
  const old = words.slice(first, last + 1), now = text.trim().split(/\s+/).filter(Boolean);
  const said = (x) => (x.who === undefined ? {} : { who: x.who });
  let next;
  if (now.length === old.length) next = old.map((x, i) => (x.w === now[i] ? x : { t: x.t, d: x.d, w: now[i], ...said(x) }));
  else {
    const from = old[0].t, to = old.at(-1).t + old.at(-1).d, weight = now.map((w) => w.length + 2), sum = weight.reduce((a, b) => a + b, 0);
    let at = from;
    next = now.map((w, i) => { const d = ((to - from) * weight[i]) / sum, x = { t: +at.toFixed(3), d: +d.toFixed(3), w, ...said(old[0]) }; at += d; return x; });
  }
  return [...words.slice(0, first), ...next, ...words.slice(last + 1)];
}

// Cuts the stretches where nobody talks for longer than `gap`, leaving a little air around the words. quiet: where nothing at all is
// heard (cuts.js quietRuns). With it only those go, so a laugh, an alert, music or the game stays. A part with `pauses` keeps them all.
function tighten(parts, words, gap = 0.6, air = 0.15, quiet = null) {
  if (quiet) {
    const holes = stillness(words, quiet, gap, air);
    return noTiny(parts.flatMap((p) => {
      if (p.pauses) return [p];
      let left = [[p.a, p.b]];
      for (const [x, y] of holes) left = left.flatMap(([a, b]) => (y <= a || x >= b ? [[a, b]] : [[a, x], [y, b]].filter(([m, n]) => n - m >= MIN)));
      return left.map(([a, b]) => ({ ...p, a, b }));
    }), (x, y) => holes.some(([a, b]) => Math.abs(a - x.b) < 0.002 && Math.abs(b - y.a) < 0.002));
  }
  return parts.flatMap((p) => {
    const inside = words.filter((x) => x.w && x.t < p.b && x.t + x.d > p.a);
    if (!inside.length) return [p];
    const out = [];
    let a = Math.max(p.a, inside[0].t - air), end = inside[0].t + inside[0].d;
    for (const x of inside.slice(1)) {
      if (x.t - end > gap) { out.push({ ...p, a, b: Math.min(p.b, end + air) }); a = x.t - air; }
      end = Math.max(end, x.t + x.d);
    }
    out.push({ ...p, a, b: Math.min(p.b, end + air) });
    return out.filter((x) => x.b - x.a >= MIN);
  });
}
// The quiet stretches longer than `gap` that can go, with a breath left at both ends and every word whole, also a whispered one.
function stillness(words, quiet, gap, air = 0.15) {
  return quiet.flatMap(([a, b]) => {
    let left = [[a, b]];
    for (const w of words) if (w.w && w.t < b && w.t + Math.min(w.d, 0.25) > a) left = left.flatMap(([p, q]) => { const s = w.t - 0.02, e = w.t + Math.min(w.d, 0.25); return e <= p || s >= q ? [[p, q]] : [[p, s], [e, q]]; });
    return left.filter(([p, q]) => q - p >= gap).map(([p, q]) => [p + air, q - Math.min(air, 0.1)]);
  }).filter(([a, b]) => b - a >= 0.2);
}
function split(parts, t) {
  const i = parts.findIndex((p) => t > p.a + MIN && t < p.b - MIN);
  return i < 0 ? parts : [...parts.slice(0, i), { ...parts[i], b: t }, { ...parts[i], a: t }, ...parts.slice(i + 1)];
}

module.exports = { W, H, SHAPES, dims, LAYOUTS, NEEDS_CAM, LOOK, prefsOf, setSwears, MIN, POP, tidy, tidyCam, tidyLook, lookOf, boxes, placed, layoutOf, timing, partAtOut, toSource, toOut, bleeped, hushes, isSwear, mask, pages, clipPages, framed, state, overlayRuns, retype, tighten, stillness, split };
