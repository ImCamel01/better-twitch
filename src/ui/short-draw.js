// Draws the text layer of a vertical video: hook, captions, name tag. The preview and the export both use this,
// so what you see is what lands in the file. Everything is in 1080x1920 pixels.
import { H, POP, W, boxes, overlayRuns, pages, state, timing } from '../main/short-model.js';

const M = "'Montserrat Variable', sans-serif", A = "'Archivo Variable', sans-serif";
export const CAPTION_STYLES = {
  pop: { name: 'Pop', font: M, weight: 900, size: 88, upper: true, outline: 0.2, mark: 'color' },
  box: { name: 'Box', font: M, weight: 800, size: 78, outline: 0.12, mark: 'box' },
  punch: { name: 'Punch', font: "'Anton'", weight: 400, size: 112, upper: true, outline: 0.14, mark: 'color' },
  comic: { name: 'Comic', font: "'Luckiest Guy'", weight: 400, size: 96, upper: true, outline: 0.2, mark: 'color' },
  loud: { name: 'Loud', font: "'Bangers'", weight: 400, size: 116, upper: true, outline: 0.16, mark: 'color' },
  clean: { name: 'Clean', font: A, weight: 650, size: 68, outline: 0, mark: 'none' },
};
export const HOOK_STYLES = {
  white: { name: 'White box', font: A, weight: 750, size: 62, fill: '#ffffff', text: '#111111' },
  dark: { name: 'Dark box', font: A, weight: 750, size: 62, fill: '#0e1419', text: '#ffffff' },
  color: { name: 'Color box', font: M, weight: 850, size: 60, fill: null, text: '#111111' },
  outline: { name: 'Outline', font: M, weight: 900, size: 74, text: '#ffffff', outline: 0.2 },
};
export const COLORS = ['#ffe14a', '#3dff7f', '#4ad8ff', '#ff5a5a', '#ff7bd5', '#ffffff'];
const MAX = 900;

let fonts;
export const loadFonts = () => (fonts ??= Promise.all([...Object.values(CAPTION_STYLES), ...Object.values(HOOK_STYLES)].map((s) => document.fonts.load(`${s.weight} 80px ${s.font}`, 'AÄé?'))));

const face = (s, px) => `${s.weight} ${px}px ${s.font}`;
function setUp(ctx, s, px) { ctx.font = face(s, px); ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic'; ctx.lineJoin = 'round'; }

// Breaks words into lines that fit, shrinking the type when a single word is too wide. A line break typed by hand is kept.
function lines(ctx, s, px, words, max) {
  setUp(ctx, s, px);
  const widest = Math.max(...words.map((w) => ctx.measureText(w.text).width));
  if (widest > max) { px = Math.floor((px * max) / widest); setUp(ctx, s, px); }
  const space = ctx.measureText(' ').width, out = [{ words: [], width: 0 }];
  for (const w of words) {
    const width = ctx.measureText(w.text).width;
    let l = out.at(-1);
    if (l.words.length && (w.br || l.width + space + width > max)) out.push(l = { words: [], width: 0 });
    const x = l.words.length ? l.width + space : 0;
    l.words.push({ ...w, x, width }); l.width = x + width;
  }
  return { rows: out, px };
}
// A two-word last line reads better than one stray word.
function balance(ctx, s, px, words, max) {
  const r = lines(ctx, s, px, words, max);
  if (r.rows.length < 2 || words.some((w) => w.br)) return r;
  let best = r;
  for (let m = max - 60; m > max * 0.5; m -= 40) { const t = lines(ctx, s, r.px, words, m); if (t.rows.length > r.rows.length || t.px !== r.px) break; best = t; }
  return best;
}
const middle = (y, h) => Math.min(H - h - 20, Math.max(20, y * H - h / 2));

function stroke(ctx, text, x, y, px, outline) {
  if (outline) { ctx.strokeStyle = '#000'; ctx.lineWidth = px * outline; ctx.strokeText(text, x, y); }
  ctx.fillText(text, x, y);
}

function drawHook(ctx, e) {
  const s = HOOK_STYLES[e.hook.style] || HOOK_STYLES.white, words = e.title.trim().split('\n').flatMap((l, i) => l.trim().split(/\s+/).filter(Boolean).map((text, k) => ({ text, br: i > 0 && k === 0 })));
  const { rows, px } = balance(ctx, s, s.size * e.hook.size, words, MAX - 60), lh = px * 1.42, top = middle(e.hook.y, lh * rows.length), boxed = s.outline === undefined;
  if (boxed) {
    ctx.fillStyle = s.fill || e.captions.color; ctx.beginPath();
    // Each line gets its own box; they touch, so they read as one shape.
    rows.forEach((r, i) => ctx.roundRect((W - r.width) / 2 - px * 0.42, top + i * lh - (i ? 1 : 0), r.width + px * 0.84, lh + (i ? 1 : 0), px * 0.3));
    ctx.fill();
  }
  setUp(ctx, s, px);
  rows.forEach((r, i) => { const text = r.words.map((w) => w.text).join(' '); ctx.fillStyle = s.text; stroke(ctx, text, (W - r.width) / 2, top + i * lh + lh / 2 + px * 0.35, px, s.outline); });
}

function drawCaption(ctx, e, page, active, pop) {
  const s = CAPTION_STYLES[e.captions.style] || CAPTION_STYLES.pop, tint = e.captions.color;
  const { rows, px } = balance(ctx, s, s.size * e.captions.size, page.words.map((w) => ({ ...w, text: s.upper ? w.text.toLocaleUpperCase() : w.text })), MAX), lh = px * 1.2, h = lh * rows.length, top = middle(e.captions.y, h);
  const grow = s.mark === 'none' ? 1 : [0.8, 0.95, 1.06, 1.03, 1.01, 1][Math.min(pop, POP)];
  ctx.save();
  ctx.translate(W / 2, top + h / 2); ctx.scale(grow, grow); ctx.translate(-W / 2, -(top + h / 2));
  setUp(ctx, s, px);
  let n = 0;
  const all = rows.flatMap((r, i) => r.words.map((w) => ({ ...w, k: n++, px: (W - r.width) / 2 + w.x, base: top + i * lh + lh / 2 + px * 0.35 })));
  if (s.mark === 'box') { const w = all[active]; if (w) { ctx.fillStyle = tint; ctx.beginPath(); ctx.roundRect(w.px - px * 0.17, w.base - px * 0.92, w.width + px * 0.34, px * 1.2, px * 0.2); ctx.fill(); } }
  if (s.mark === 'none') { ctx.shadowColor = 'rgb(0 0 0 / .85)'; ctx.shadowBlur = px * 0.22; ctx.shadowOffsetY = px * 0.04; }
  // Outlines first, so no word's edge covers its neighbour.
  if (s.outline) { ctx.strokeStyle = '#000'; ctx.lineWidth = px * s.outline; for (const w of all) if (s.mark !== 'box' || w.k !== active) ctx.strokeText(w.text, w.px, w.base); }
  for (const w of all) { ctx.fillStyle = w.k === active && s.mark === 'color' ? tint : w.k === active && s.mark === 'box' ? '#111111' : '#ffffff'; ctx.fillText(w.text, w.px, w.base); }
  ctx.restore();
}

function drawTag(ctx, e) {
  const s = { font: A, weight: 700 }, { rows, px } = lines(ctx, s, 40, [{ text: e.tag.text.trim() }], MAX);
  ctx.fillStyle = '#fff'; stroke(ctx, rows[0].words[0].text, (W - rows[0].width) / 2, middle(e.tag.y, px) + px * 0.85, px, 0.16);
}

// s comes from state() in short-model.js. pip is where the small facecam sits, for its edge.
export function drawText(ctx, e, s, pip) {
  if (s.pip && pip) { ctx.strokeStyle = '#fff'; ctx.lineWidth = 8; ctx.strokeRect(pip.x, pip.y, pip.w, pip.h); }
  if (e.tag.on && e.tag.text.trim()) drawTag(ctx, e);
  if (s.page) drawCaption(ctx, e, s.page, s.word, s.pop);
  if (s.hook) drawHook(ctx, e);
}

// Draws one frame of the picture part from the playing video, the way ffmpeg will.
let small;
export function drawPicture(ctx, e, part, video) {
  const sw = video.videoWidth, sh = video.videoHeight;
  if (!sw) return null;
  const { blur, items } = boxes(e, part, sw, sh);
  if (blur) {
    small ||= Object.assign(document.createElement('canvas'), { width: 270, height: 480 });
    const s = boxes({ ...e, layout: 'fill', game: { x: 0.5, y: 0.5, zoom: 1 } }, { zoom: 1 }, sw, sh).items[0].src, c = small.getContext('2d');
    c.filter = 'blur(10px) brightness(.62)';
    c.drawImage(video, s.x, s.y, s.w, s.h, -12, -21, 294, 522); // a little oversize, so the blur doesn't fade at the edges
    ctx.drawImage(small, 0, 0, W, H);
  }
  for (const { src: s, dst: d } of items) ctx.drawImage(video, s.x, s.y, s.w, s.h, d.x, d.y, d.w, d.h);
  return items.find((i) => i.edge)?.dst;
}

// Every different text picture for the export, as PNG bytes. send(n, bytes) stores one; resolves with [[n, frames]].
export async function drawAll(e, words, fps, size, send, { onPercent, stopped }) {
  await loadFonts();
  const tm = timing(e, fps), runs = overlayRuns(e, words, tm), seen = new Map(), out = [];
  const pgs = e.captions.on ? pages(e, words, tm) : [];
  const canvas = new OffscreenCanvas(W, H), ctx = canvas.getContext('2d');
  for (const [i, r] of runs.entries()) {
    if (stopped()) throw new Error('Stopped.');
    if (!seen.has(r.key)) {
      const s = state(e, tm, pgs, r.t), part = tm.parts.find((p) => r.t < p.at + p.len - 1e-6) || tm.parts.at(-1);
      ctx.reset();
      drawText(ctx, e, s, boxes(e, part, size.width, size.height).items.find((x) => x.edge)?.dst);
      seen.set(r.key, seen.size);
      await send(seen.get(r.key), new Uint8Array(await (await canvas.convertToBlob({ type: 'image/png' })).arrayBuffer()));
    }
    out.push([seen.get(r.key), r.frames]);
    onPercent(((i + 1) / runs.length) * 100);
  }
  return out;
}
