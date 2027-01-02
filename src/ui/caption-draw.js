// Draws a caption. The one place that does: the picker's previews, the Auto Clipper's cards, the vertical editor, the saved
// videos and the Editor's timeline (put in there by scripts/build-captions.mjs). The styles are in caption-presets.js.
import { FONTS, POP, PRESETS, beatsOf, captionLook, inkOf, inkOn, keysOf, lookFromCss, steps, wordsOf, wrap } from '../main/caption-presets.js';

const HEXED = /^#[0-9a-f]{6}$/i;
let fonts;
// Loads every font a style or a person can pick, once.
export const loadCaptionFonts = () => (fonts ??= Promise.all([...new Set([...PRESETS.map((s) => `${s.weight} 80px ${s.font}`), ...Object.values(FONTS).map((f) => `${f.weight || 800} 80px ${f.font}`)])].map((f) => document.fonts.load(f, 'AÄé?').catch(() => null))));

const GROW = [0.8, 0.95, 1.06, 1.03, 1.01, 1];
const ease = (x) => 1 - (1 - x) ** 3;
const face = (s, px, font = s.font) => `${s.italic ? 'italic ' : ''}${s.weight} ${px}px ${font}`;

// The lines of a caption: [{ words: [{ text, x, width, k }], width, px, font, high }]. k: which word of the caption it is.
function rowsOf(ctx, s, px, words, keys, room) {
  const wide = (font, weight) => (text, at) => { ctx.font = face({ ...s, weight }, at, font); ctx.letterSpacing = `${s.spacing * at}px`; return ctx.measureText(text).width; };
  const plain = (list, size) => { const r = wrap(list, size, room, wide(s.font, s.weight), true); return r.rows.map((l) => ({ ...l, px: r.px, font: s.font, weight: s.weight, high: r.px * s.line })); };
  const all = words.map((w, k) => ({ ...w, k })), big = s.mark === 'stack' ? keys[0] : undefined;
  if (big === undefined) return plain(all, px);
  const font = s.bigFont || s.font, weight = s.bigFont ? FONTS.anton.weight : s.weight, want = px * (s.bigFont ? 2.5 : 1.9), one = wrap([all[big]], want, room, wide(font, weight), false);
  return [...(big ? plain(all.slice(0, big), px) : []), { ...one.rows[0], px: one.px, font, weight, high: one.px * (s.bigFont ? 1.24 : 1.14), big: true }, ...(big < all.length - 1 ? plain(all.slice(big + 1), px) : [])];
}

// The lines of a caption, made smaller only when they are taller than the picture.
function fitted(ctx, s, size, list, keys, { W, H }) {
  for (let px = s.size * size, n = 0; ; n++, px *= 0.88) {
    const rows = rowsOf(ctx, s, px, list, keys, Math.min(s.width, W - 60)), h = rows.reduce((sum, r) => sum + r.high, 0);
    if (h <= H - 40 || n > 30) return { rows, h };
  }
}
// How a caption comes out: { shrink: its size against the one picked, lines }.
export function captionFit(look, size, words, at) {
  const s = look, ctx = captionFit.ctx ??= document.createElement('canvas').getContext('2d'), cased = (t) => (s.upper ? t.toLocaleUpperCase() : s.lower ? t.toLocaleLowerCase() : t);
  if (s.enter === 'one' || !words.length) return { shrink: 1, lines: 1 };
  const { rows } = fitted(ctx, s, size, words.map((w) => ({ ...w, text: cased(w.text) })), keysOf(words, s.mark === 'key' || s.mark === 'stack'), at);
  return { shrink: Math.min(...rows.map((r) => r.px)) / (s.size * size), lines: rows.length };
}

// look: captionLook() or lookFromCss(). size: 1 is the style's own. words: [{ text, key }]. now: { word, pop, beat }, as counted
// by stateOf. at: { W, H, y, cx, align } in pixels of a picture 1080 on its short side; y is the middle, 0-1.
export function drawCaptionLook(ctx, look, size, words, now, at) {
  const s = look, { W, H } = at, tint = s.tint, active = now.word, cased = (t) => (s.upper ? t.toLocaleUpperCase() : s.lower ? t.toLocaleLowerCase() : t);
  const keys = keysOf(words, s.mark === 'key' || s.mark === 'stack');
  let list = words.map((w) => ({ ...w, text: cased(w.text) }));
  if (s.enter === 'one') list = list.slice(active, active + 1);
  if (!list.length) return null;
  const { rows, h } = fitted(ctx, s, size, list, keys, at), widest = Math.max(...rows.map((r) => r.width)), px = rows[0].px;
  const top = Math.min(H - h - 20, Math.max(20, at.y * H - h / 2)), cx = at.cx ?? W / 2, align = at.align && at.align !== 'center' ? at.align : s.left ? 'left' : 'center';
  let y = top;
  const all = rows.flatMap((r, i) => {
    r.x = align === 'left' ? cx - widest / 2 : align === 'right' ? cx + widest / 2 - r.width : cx - r.width / 2; r.top = y; y += r.high;
    return r.words.map((w, n) => ({ ...w, k: s.enter === 'one' ? active : w.k, i, px: r.px, font: r.font, weight: r.weight, big: r.big, x: r.x + w.x, base: r.top + r.high / 2 + r.px * 0.35, last: n === r.words.length - 1 }));
  });
  const box = s.box && { ...s.box, color: s.box.color === 'tint' ? tint : s.box.color }, ink = s.box?.color === 'tint' ? inkOn(tint) : s.text, own = (w) => (s.box?.color === 'tint' ? ink : inkOf(w.who, ink));
  ctx.save();
  ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic'; ctx.lineJoin = 'round';
  const mx = cx, my = top + h / 2, grow = s.enter === 'page' ? GROW[Math.min(now.pop, POP)] : 1;
  ctx.translate(mx, my); ctx.scale(grow, grow); if (s.lean) ctx.transform(1, 0, -s.lean, 1, 0, 0); ctx.translate(-mx, -my);
  if (box) {
    ctx.fillStyle = box.color; ctx.beginPath();
    if (box.one) ctx.roundRect(cx - widest / 2 - px * box.x, top - px * box.y, widest + px * box.x * 2, h + px * box.y * 2, px * box.r);
    // Each line its own box; they touch, so they read as one shape.
    else rows.forEach((r, i) => ctx.roundRect(r.x - r.px * box.x, r.top - (i ? 1 : 0), r.width + r.px * box.x * 2, r.high + (i ? 1 : 0), r.px * box.r));
    ctx.fill();
  }
  if (s.id === 'lower') { ctx.fillStyle = tint; ctx.beginPath(); ctx.roundRect(cx - widest / 2 - px * 0.5, top + px * 0.12, px * 0.12, h - px * 0.24, px * 0.06); ctx.fill(); }
  const beat = now.beat, part = beatsOf(s) ? beat / beatsOf(s) : 1;
  if (s.mark === 'run') for (const w of all) if (w.k <= active) {
    ctx.font = face({ ...s, weight: w.weight }, w.px, w.font);
    const full = w.width + w.px * 0.1 + (w.last ? 0.1 * w.px : ctx.measureText(' ').width), from = w.x - w.px * 0.1, k = w.k === active ? ease(part) : 1;
    ctx.fillStyle = tint; ctx.fillRect(from, w.base - w.px * 0.86, full * k, w.px * 1.12);
  }
  if (s.mark === 'box') { const w = all.find((x) => x.k === active); if (w) { ctx.fillStyle = tint; ctx.beginPath(); const pad = s.pad || 0.17; ctx.roundRect(w.x - w.px * pad, w.base - w.px * 0.92, w.width + w.px * pad * 2, w.px * 1.2, w.px * 0.2); ctx.fill(); } }
  const lit = (w) => (s.mark === 'box' || s.mark === 'run') ? false : s.mark === 'color' ? w.k === active || keys.includes(w.k) : s.mark === 'said' || s.mark === 'sing' ? w.k <= active : keys.includes(w.k);
  const color = (w) => (s.mark === 'box' && w.k === active) || (s.mark === 'run' && (w.k < active || (w.k === active && part > 0.4))) ? inkOn(HEXED.test(tint) ? tint : '#ffe14a') : lit(w) && s.box?.color !== 'tint' ? tint : keys.includes(w.k) && s.mark === 'box' ? tint : own(w);
  const flat = (w) => (s.mark === 'box' && w.k === active) || (s.mark === 'run' && w.k <= active); // on its own box: no edge, no shadow
  // Each word where it is drawn at this moment: moved, faint, or only part of it said.
  const draw = (w, pen) => {
    let text = w.text, scale = 1, lift = 0, alpha = 1;
    if (s.enter === 'word') { if (w.k > active) return; if (w.k === active) { const p = part; scale = p < 0.55 ? 0.4 + (0.74 * p) / 0.55 : 1.14 - (0.14 * (p - 0.55)) / 0.45; alpha = Math.min(1, 0.35 + p * 2); } }
    if (s.enter === 'hop' && w.k === active) { lift = part < 0.35 ? part / 0.35 : part < 0.65 ? 1 - ((part - 0.35) / 0.3) * 1.18 : -0.18 * (1 - (part - 0.65) / 0.35); scale = 1 + 0.1 * Math.max(0, lift); lift *= 0.28 * w.px; }
    if (s.enter === 'one') scale = part < 0.6 ? 0.7 + (0.37 * part) / 0.6 : 1.07 - (0.07 * (part - 0.6)) / 0.4;
    if (s.enter === 'type') { if (w.k > active) return; if (w.k === active && beat < beatsOf(s)) text = [...text].slice(0, Math.max(1, Math.ceil(([...text].length * (beat + 1)) / Math.min(beatsOf(s), [...text].length + 1)))).join(''); }
    if (s.mark === 'sing' && w.k > active && !keys.includes(w.k)) alpha = 0.62;
    ctx.save(); ctx.globalAlpha = alpha; ctx.font = face({ ...s, weight: w.weight }, w.px, w.font); ctx.letterSpacing = `${s.spacing * w.px}px`;
    if (scale !== 1 || lift) { const x = w.x + w.width / 2, b = w.base - w.px * 0.35; ctx.translate(x, b - lift); ctx.scale(scale, scale); ctx.translate(-x, -b); }
    pen(text, w); ctx.restore();
  };
  // Shadows first, then edges, then letters, so no word's edge covers its neighbour.
  const edge = (w) => { ctx.lineWidth = w.px * s.outline; };
  // A shadow alone: the words are drawn far off the picture and only their shadow falls on it. A shadow's place is in the canvas's own pixels.
  const FAR = 20000, zoom = () => { const m = ctx.getTransform(); return Math.hypot(m.a, m.b); };
  for (const [x, yy, blur, c] of s.shadow) for (const w of all) if (!flat(w)) draw(w, (text) => {
    const k = zoom(), off = blur ? FAR : 0, X = w.x - off + (blur ? 0 : x * w.px), Y = w.base + (blur ? 0 : yy * w.px);
    if (blur) { ctx.shadowColor = c; ctx.shadowBlur = blur * w.px * k; ctx.shadowOffsetX = (FAR + x * w.px) * k; ctx.shadowOffsetY = yy * w.px * k; }
    ctx.fillStyle = ctx.strokeStyle = blur ? '#000' : c;
    edge(w); if (s.outline) ctx.strokeText(text, X, Y); ctx.fillText(text, X, Y);
  });
  if (s.mark === 'glow') {
    for (const w of all) draw(w, (text) => { ctx.shadowColor = 'rgba(0,0,0,0.75)'; ctx.shadowBlur = w.px * 0.3 * zoom(); ctx.strokeStyle = 'rgba(0,0,0,0.5)'; ctx.lineWidth = w.px * 0.1; ctx.strokeText(text, w.x, w.base); });
    for (const w of all) draw(w, (text) => { const on = w.k === active || keys.includes(w.k); ctx.shadowColor = tint; ctx.strokeStyle = tint; ctx.lineWidth = w.px * 0.07; for (const b of on ? [0.6, 0.35, 0.15] : [0.3, 0.12]) { ctx.shadowBlur = w.px * b * zoom(); ctx.strokeText(text, w.x, w.base); } });
  }
  if (s.outline) for (const w of all) if (!flat(w)) draw(w, (text) => { ctx.strokeStyle = s.ink; edge(w); ctx.strokeText(text, w.x, w.base); });
  for (const w of all) draw(w, (text) => {
    ctx.fillStyle = color(w); ctx.fillText(text, w.x, w.base);
    if (s.enter === 'type' && w.k === active && (beat < beatsOf(s) || w.k < words.length - 1)) { const x = w.x + ctx.measureText(text).width + w.px * 0.08; ctx.fillStyle = tint; ctx.fillRect(x, w.base - w.px * 0.68, w.px * 0.09, w.px * 0.84); }
  });
  ctx.restore();
  return { x: cx - widest / 2, y: top, w: widest, h };
}

// Which word is said and how far everything has moved at second t. Same answer, same picture.
export function stateOf(look, page, t) {
  let word = 0;
  page.words.forEach((w, k) => { if (t >= w.from - 1e-6) word = k; });
  return { word, pop: steps(t, page.from, POP), beat: steps(t, page.words[word]?.from ?? page.from, beatsOf(look)) };
}

// Captions as the app keeps them, { style, font, text, color, size, y }, on a picture W x H.
export const drawCaptionOn = (ctx, W, H, captions, words, now) => drawCaptionLook(ctx, captionLook(captions), captions.size || 1, words, now, { W, H, y: captions.y });

// ---------- the Editor's timeline (timeline.mjs) ----------

// A caption in one of the styles gets a canvas over its words, which stay under it, unseen, for picking and moving. Returns what
// draws it at a second of the film (true when the picture changed), or null when the page's own words are to be shown.
export function captionCanvas({ cue, text, words, layer, stage, region, lib }) {
  const css = getComputedStyle(words), get = (k) => css.getPropertyValue(k);
  if (!get('--bt-preset').trim()) return null;
  const look = lookFromCss(get);
  if (!look) return null;
  const unit = Math.min(stage.w, stage.h) / 1080, W = stage.w / unit, H = stage.h / unit, size = (parseFloat(get('--size')) * 10.8) / look.size, page = { from: cue.start, words: wordsOf(cue, lib) };
  const align = getComputedStyle(text).textAlign, side = align === 'left' || align === 'start' ? 'left' : align === 'right' || align === 'end' ? 'right' : 'center';
  return { css, place(scale) {
    const ghost = document.createElement('span');
    ghost.style.cssText = 'opacity: 0; -webkit-text-stroke: 0;'; ghost.append(...words.childNodes); words.append(ghost);
    text.style.background = 'none'; words.style.position = 'relative';
    const canvas = document.createElement('canvas'), dpr = Math.min(2, scale);
    canvas.width = Math.round(stage.w * dpr); canvas.height = Math.round(stage.h * dpr); canvas.dataset.btCaption = look.id;
    // Where the whole picture is, seen from the words, measured with their motion taken off.
    const moving = [text, words].map((el) => [el, el.style.animation]);
    for (const [el] of moving) el.style.animation = 'none';
    canvas.style.cssText = `position: absolute; left: 0; top: 0; width: ${stage.w}px; height: ${stage.h}px; max-width: none; pointer-events: none;`;
    words.append(canvas);
    const all = layer.getBoundingClientRect(), k = stage.w / (all.width || 1), c = canvas.getBoundingClientRect(), t = text.getBoundingClientRect();
    canvas.style.left = `${(all.left - c.left) * k}px`; canvas.style.top = `${(all.top - c.top) * k}px`;
    for (const [el, was] of moving) el.style.animation = was;
    const at = { W, H, align: side, ...(region != null && side === 'center' ? { y: region } : { y: ((t.top + t.height / 2 - all.top) * k) / stage.h, cx: ((t.left + t.width / 2 - all.left) * k) / unit }) };
    if (region != null) at.y = region;
    const ctx = canvas.getContext('2d'); let shown = '';
    return (second) => {
      const now = stateOf(look, page, second), key = `${now.word}.${look.enter === 'page' ? now.pop : 0}.${now.beat}`;
      if (key === shown) return false;
      shown = canvas.dataset.at = key; // said in the markup too: an export shares one picture between moments whose markup is the same
      ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, canvas.width, canvas.height); ctx.setTransform(canvas.width / W, 0, 0, canvas.height / H, 0, 0);
      drawCaptionLook(ctx, look, size, page.words, now, at);
      return true;
    };
  } };
}
