// What a vertical edit is, and the arithmetic both the preview and the export use, so they can't drift apart.
//
// An edit: { layout, camTop, camShare, game, frame, pip, hook, captions, tag, audio   <- the "look", reusable on other clips
//            title, cam, parts }                                                      <- about this one clip
// parts are the stretches of the clip that are kept, in order: [{ a, b, layout?, zoom?, speed? }], in clip seconds.
// Words are [{ t, d, w, bleep? }], in clip seconds. Boxes are 0-1 fractions of the source picture.
const W = 1080, H = 1920;
const LAYOUTS = { split: 'Facecam and gameplay', fill: 'Fill the screen', fit: 'Full frame, blurred background', pip: 'Gameplay with small facecam', cam: 'Just the facecam' };
const NEEDS_CAM = ['split', 'pip', 'cam'];
const LOOK = {
  layout: 'split', camTop: true, camShare: null, game: { x: 0.5, y: 0.5, zoom: 1 }, frame: { y: 0.5, zoom: 1 }, pip: { x: 0.94, y: 0.12, size: 0.42 },
  hook: { on: true, style: 'white', size: 1, y: 0.2, secs: 4 },
  captions: { on: true, style: 'pop', color: '#ffe14a', size: 1, y: 0.66, words: 3 },
  tag: { on: false, text: '', y: 0.92 },
  audio: { level: true, bleep: 'off', mask: false },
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
    captions: { on: !!c.on, style: String(c.style), color: /^#[0-9a-f]{6}$/i.test(c.color) ? c.color : D.captions.color, size: num(c.size, 0.5, 2, 1), y: num(c.y, 0.03, 0.97, D.captions.y), words: Math.round(num(c.words, 1, 8, 3)) },
    tag: { on: !!t.on, text: String(t.text || '').slice(0, 60), y: num(t.y, 0.03, 0.97, D.tag.y) },
    audio: { level: !!a.level, bleep: pick(a.bleep, ['off', 'mute', 'bleep'], 'off'), mask: !!a.mask },
  };
}
const MIN = 0.1; // seconds; shorter pieces are dropped
function tidy(e = {}, duration) {
  const parts = (Array.isArray(e.parts) && e.parts.length ? e.parts : [{ a: 0, b: duration }])
    .map((p) => ({ a: num(p.a, 0, duration, 0), b: num(p.b, 0, duration, duration), zoom: num(p.zoom, 1, 3, 1), speed: num(p.speed, 0.25, 4, 1), ...(LAYOUTS[p.layout] ? { layout: p.layout } : {}) }))
    .filter((p) => p.b - p.a >= MIN);
  return { ...tidyLook(e), title: String(e.title || '').slice(0, 200), cam: tidyCam(e.cam), parts: parts.length ? parts : [{ a: 0, b: duration, zoom: 1, speed: 1 }] };
}
const wordList = (t) => [...new Set(String(t || '').split(/[,\n]+/).map((w) => bare(w.trim()).toLowerCase()).filter(Boolean))];
// The settings in prefs-vertical.js, as the look a new vertical starts with and the choices around it.
function prefsOf(s = {}) {
  const part = (x) => (x === undefined ? undefined : x / 100), given = (o) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined));
  return {
    start: s.verticalStart || 'last', autoCaptions: s.autoCaptions !== false, autoCut: !!s.cutSilence, gap: num(s.silenceGap, 0.2, 3, 0.6), size: s.verticalSize === 720 ? 720 : 1080, fps: s.verticalFps || 0,
    quality: s.encodeQuality || 'high', goal: s.verticalGoal || 0, safe: !!s.verticalSafe, bleepWords: wordList(s.bleepWords), allowWords: wordList(s.allowWords),
    look: tidyLook({ layout: s.verticalLayout, camTop: s.facecamTop, tag: given({ on: s.verticalTag }),
      captions: given({ on: s.verticalCaptions, style: s.captionStyle, color: s.captionColor, words: s.captionWords, size: part(s.captionSize), y: part(s.captionHeight) }),
      hook: given({ on: s.hookOn, style: s.hookStyle, secs: s.hookSecs, size: part(s.hookSize), y: part(s.hookHeight) }), audio: given({ bleep: s.swearing, mask: s.swearStars, level: s.levelVolume }) }),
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

// Where each piece of the source goes for one part: { blur, items: [{ src, dst, cam?, edge? }] }. Both in pixels, all even numbers.
function boxes(e, part, sw, sh) {
  const full = { x: 0, y: 0, w: even(sw - 0.99), h: even(sh - 0.99) }, layout = layoutOf(e, part), z = part?.zoom || 1, c = e.cam;
  const cam = c && { x: c.x * sw, y: c.y * sh, w: c.w * sw, h: c.h * sh };
  const game = (w, h) => cover(full, w / h, e.game.zoom * z, e.game.x, e.game.y);
  if (layout === 'split') {
    const camH = even(e.camShare ? H * e.camShare : clamp((W * cam.h) / cam.w, 400, 960)), rest = H - camH;
    return { blur: false, items: [{ cam: true, src: cover(cam, W / camH), dst: { x: 0, y: e.camTop ? 0 : rest, w: W, h: camH } }, { src: game(W, rest), dst: { x: 0, y: e.camTop ? camH : 0, w: W, h: rest } }] };
  }
  if (layout === 'cam') return { blur: false, items: [{ cam: true, src: cover(cam, W / H, z), dst: { x: 0, y: 0, w: W, h: H } }] };
  if (layout === 'fit') {
    // Wider than the screen when zoomed, so trim the sides instead of letting it spill over.
    const zoom = e.frame.zoom * z, h = Math.min(H, even((W * full.h * zoom) / full.w)), src = cover(full, W / h, Math.max(1, (zoom * W * full.h) / (full.w * h)), 0.5, 0.5);
    return { blur: true, items: [{ src, dst: { x: 0, y: even((H - h) * e.frame.y), w: W, h } }] };
  }
  const items = [{ src: game(W, H), dst: { x: 0, y: 0, w: W, h: H } }];
  if (layout === 'pip') {
    const w = even(W * e.pip.size), h = Math.min(H, even((w * cam.h) / cam.w));
    items.push({ cam: true, edge: true, src: cover(cam, w / h), dst: { x: even((W - w) * e.pip.x), y: even((H - h) * e.pip.y), w, h } });
  }
  return { blur: false, items };
}

// Output timing. Every part lasts a whole number of frames, so sound, picture and captions stay together over many cuts.
function timing(e, fps) {
  let frame = 0;
  const parts = e.parts.map((p, i) => {
    const frames = Math.max(1, Math.round(((p.b - p.a) / p.speed) * fps));
    const x = { ...p, i, frame, frames, at: frame / fps, len: frames / fps };
    frame += frames;
    return x;
  });
  return { fps, parts, frames: frame, total: frame / fps };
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

// Groups the kept words into what is on screen at once: [{ from, to, first, last, words: [{ i, text, from }] }], in output seconds.
// Works on any edit; `first` and `last` point back into the word list so a line can be edited.
function pages(e, words, tm) {
  const out = [], per = e.captions.words;
  for (const p of tm.parts) {
    let page = null;
    words.forEach((x, i) => {
      const mid = x.t + x.d / 2;
      if (!x.w || mid < p.a || mid >= p.b) return;
      const from = Math.max(p.at, toOut(tm, p, x.t)), to = Math.min(p.at + p.len, toOut(tm, p, x.t + x.d)), prev = page?.words.at(-1);
      if (!page || page.words.length >= per || from - prev.to > 0.7 || /[.!?…]["')]?$/.test(words[prev.i].w)) { page = { from, words: [], first: i }; out.push(page); }
      page.words.push({ i, from, to, text: e.audio.mask && bleeped(x) ? mask(x.w) : x.w });
      page.last = i;
    });
  }
  out.forEach((p, k) => { p.to = Math.min(tm.total, p.words.at(-1).to + 0.35, out[k + 1]?.from ?? Infinity); });
  return out;
}

// Which picture is on screen at output time t. Same key, same picture.
const POP = 5; // steps of 1/30 s
function state(e, tm, pgs, t) {
  const n = pgs.findIndex((p) => t >= p.from - 1e-6 && t < p.to - 1e-6), page = n < 0 ? null : pgs[n], part = partAtOut(tm, t);
  let word = 0;
  if (page) page.words.forEach((w, k) => { if (t >= w.from - 1e-6) word = k; });
  const hook = e.hook.on && !!e.title.trim() && (!e.hook.secs || t < e.hook.secs);
  const pop = page ? Math.min(POP, Math.floor((t - page.from) * 30 + 1e-3)) : 0, pip = layoutOf(e, part) === 'pip';
  return { page, word, hook, pop, pip, key: `${hook ? 'h' : ''}${pip ? 'p' : ''}${page ? `${n}.${word}.${pop}` : ''}` };
}
// The export's text layer: [{ key, frames, t }], one entry per change.
function overlayRuns(e, words, tm) {
  const pgs = e.captions.on ? pages(e, words, tm) : [], runs = [];
  for (let f = 0; f < tm.frames; f++) {
    const t = f / tm.fps, s = state(e, tm, pgs, t);
    if (runs.at(-1)?.key === s.key) runs.at(-1).frames++; else runs.push({ key: s.key, frames: 1, t });
  }
  return runs;
}

// New text for the words first..last. Same number of words keeps every time; otherwise they share the stretch out by length.
function retype(words, first, last, text) {
  const old = words.slice(first, last + 1), now = text.trim().split(/\s+/).filter(Boolean);
  let next;
  if (now.length === old.length) next = old.map((x, i) => (x.w === now[i] ? x : { t: x.t, d: x.d, w: now[i] }));
  else {
    const from = old[0].t, to = old.at(-1).t + old.at(-1).d, weight = now.map((w) => w.length + 2), sum = weight.reduce((a, b) => a + b, 0);
    let at = from;
    next = now.map((w, i) => { const d = ((to - from) * weight[i]) / sum, x = { t: +at.toFixed(3), d: +d.toFixed(3), w }; at += d; return x; });
  }
  return [...words.slice(0, first), ...next, ...words.slice(last + 1)];
}

// Cuts the stretches where nobody talks for longer than `gap`, leaving a little air around the words.
function tighten(parts, words, gap = 0.6, air = 0.15) {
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
function split(parts, t) {
  const i = parts.findIndex((p) => t > p.a + MIN && t < p.b - MIN);
  return i < 0 ? parts : [...parts.slice(0, i), { ...parts[i], b: t }, { ...parts[i], a: t }, ...parts.slice(i + 1)];
}

module.exports = { W, H, LAYOUTS, NEEDS_CAM, LOOK, prefsOf, setSwears, MIN, POP, tidy, tidyCam, tidyLook, lookOf, boxes, layoutOf, timing, partAtOut, toSource, toOut, bleeped, isSwear, mask, pages, state, overlayRuns, retype, tighten, split };
