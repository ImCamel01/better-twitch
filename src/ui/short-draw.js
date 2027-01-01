// Draws the text layer of a vertical video: hook, captions, name tag. The preview and the export both use this,
// so what you see is what lands in the file. Everything is in the pixels of the
// edit's own shape (dims in short-model.js), 1080x1920 for most.
import { boxes, dims, overlayRuns, pages, state, timing } from '../main/short-model.js';
import { HOOK_STYLES, MAX, wrap } from '../main/card-look.js';
import { drawCaptionOn, loadCaptionFonts } from './caption-draw.js';
import { endLook, logoBox } from '../main/brand.js';

const A = "'Archivo Variable', sans-serif";
export { HOOK_STYLES };
export { CAPTION_STYLES, COLORS } from '../main/caption-presets.js';
let W = 1080, H = 1920; // the shape being drawn, set by drawText

let fonts;
export const loadFonts = () => (fonts ??= Promise.all([loadCaptionFonts(), ...Object.values(HOOK_STYLES).map((s) => document.fonts.load(`${s.weight} 80px ${s.font}`, 'AÄé?'))]));

const face = (s, px) => `${s.weight} ${px}px ${s.font}`;
function setUp(ctx, s, px) { ctx.font = face(s, px); ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic'; ctx.lineJoin = 'round'; }

// The lines, broken as wrap() says, with the pen set to the size they ended up in.
function lines(ctx, s, px, words, max, even) {
  const r = wrap(words, px, max, (text, at) => { ctx.font = face(s, at); return ctx.measureText(text).width; }, even);
  setUp(ctx, s, r.px);
  return r;
}
const balance = (ctx, s, px, words, max) => lines(ctx, s, px, words, max, true);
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

function drawTag(ctx, e) {
  const s = { font: A, weight: 700 }, { rows, px } = lines(ctx, s, 40, [{ text: e.tag.text.trim() }], MAX);
  ctx.fillStyle = '#fff'; stroke(ctx, rows[0].words[0].text, (W - rows[0].width) / 2, middle(e.tag.y, px) + px * 0.85, px, 0.16);
}

// The logos of brands, as pictures ready to draw. They come through the app, so the canvas can still be saved.
const logos = new Map();
export const logoOf = (brand) => { const l = logos.get(brand?.logo?.file); return l instanceof ImageBitmap ? l : null; };
export async function loadLogo(brand) {
  const file = brand?.logo?.file;
  if (!file) return;
  if (!logos.has(file)) logos.set(file, window.app.call('brandPicture', file).then((bytes) => createImageBitmap(new Blob([bytes], { type: 'image/png' }))).then((b) => { logos.set(file, b); }, (e) => { logos.delete(file); throw e; }));
  await logos.get(file);
}
export function drawEnd(ctx, e) {
  [W, H] = dims(e);
  const l = endLook(e.brand), pic = logoOf(e.brand);
  ctx.fillStyle = l.back; ctx.fillRect(0, 0, W, H);
  const t = l.text ? balance(ctx, l, l.px, l.text.split(/\s+/).map((text) => ({ text })), MAX) : null, lh = t ? t.px * l.line : 0, h = (l.logo?.h || 0) + l.gap + (t ? lh * t.rows.length : 0);
  let y = (H - h) / 2;
  if (l.logo) { if (pic) ctx.drawImage(pic, (W - l.logo.w) / 2, y, l.logo.w, l.logo.h); y += l.logo.h + l.gap; }
  if (!t) return;
  setUp(ctx, l, t.px); ctx.fillStyle = l.ink;
  t.rows.forEach((r, i) => ctx.fillText(r.words.map((w) => w.text).join(' '), (W - r.width) / 2, y + i * lh + lh / 2 + t.px * 0.35));
}
function drawLogo(ctx, e) {
  const pic = logoOf(e.brand), l = e.brand.logo, b = logoBox(l, [W, H]);
  if (!pic) return;
  ctx.save(); ctx.globalAlpha = l.opacity; ctx.imageSmoothingQuality = 'high'; ctx.drawImage(pic, b.x, b.y, b.w, b.h); ctx.restore();
}

// s comes from state() in short-model.js. pip is where the small facecam sits, for its edge.
export function drawText(ctx, e, s, pip) {
  [W, H] = dims(e);
  if (s.pip && pip) { ctx.strokeStyle = '#fff'; ctx.lineWidth = 8; ctx.strokeRect(pip.x, pip.y, pip.w, pip.h); }
  if (e.tag.on && e.tag.text.trim()) drawTag(ctx, e);
  if (s.page) drawCaptionOn(ctx, W, H, s.page.y ? { ...e.captions, y: s.page.y } : e.captions, s.page.words, s);
  if (s.hook) drawHook(ctx, e);
  if (e.brand?.logo) drawLogo(ctx, e);
}

// Draws one frame of the picture part from the playing video, the way ffmpeg will.
let small;
// The picture on screen and its own second. A playing video's clock, and the picture it hands out, can each be one ahead of the other, which
// would frame the last or first picture of a shot for its neighbour. So each picture is kept as it comes, together with its time.
const shown = new WeakMap();
function pictureOf(video) {
  if (!video.requestVideoFrameCallback) return { pic: video, t: video.currentTime };
  let s = shown.get(video);
  if (!s) {
    shown.set(video, s = { pic: document.createElement('canvas'), t: null });
    const mine = s, keep = (_, meta) => {
      const { videoWidth: w, videoHeight: h } = video;
      if (!video.paused && w) { if (mine.pic.width !== w || mine.pic.height !== h) { mine.pic.width = w; mine.pic.height = h; } mine.pic.getContext('2d').drawImage(video, 0, 0); mine.t = meta.mediaTime; }
      video.requestVideoFrameCallback(keep);
    };
    video.requestVideoFrameCallback(keep);
  }
  return !video.paused && !video.seeking && s.t !== null && Math.abs(s.t - video.currentTime) < 0.25 ? s : { pic: video, t: video.currentTime };
}

export function drawPicture(ctx, e, part, video) {
  const sw = video.videoWidth, sh = video.videoHeight, [W, H] = dims(e);
  if (!sw) return null;
  const { pic, t } = e.follow ? pictureOf(video) : { pic: video, t: video.currentTime }, { blur, items } = boxes(e, part, sw, sh, t);
  if (blur) {
    small ||= document.createElement('canvas');
    if (small.width !== W / 4 || small.height !== H / 4) { small.width = W / 4; small.height = H / 4; }
    const s = boxes({ ...e, layout: 'fill', follow: null, game: { x: 0.5, y: 0.5, zoom: 1 } }, { zoom: 1 }, sw, sh).items[0].src, c = small.getContext('2d');
    c.filter = 'blur(10px) brightness(.62)';
    c.drawImage(pic, s.x, s.y, s.w, s.h, -12, -21, W / 4 + 24, H / 4 + 42); // a little oversize, so the blur doesn't fade at the edges
    ctx.drawImage(small, 0, 0, W, H);
  }
  for (const { src: s, dst: d } of items) ctx.drawImage(pic, s.x, s.y, s.w, s.h, d.x, d.y, d.w, d.h);
  return items.find((i) => i.edge)?.dst;
}

// Every different text picture for the export, as PNG bytes. send(n, bytes) stores one; resolves with [[n, frames]].
export async function drawAll(e, words, fps, size, send, { onPercent, stopped }) {
  await Promise.all([loadFonts(), loadLogo(e.brand)]);
  const tm = timing(e, fps), runs = overlayRuns(e, words, tm), seen = new Map(), out = [];
  const pgs = e.captions.on ? pages(e, words, tm) : [];
  const canvas = new OffscreenCanvas(...dims(e)), ctx = canvas.getContext('2d');
  for (const [i, r] of runs.entries()) {
    if (stopped()) throw new Error('Stopped.');
    if (!seen.has(r.key)) {
      const s = state(e, tm, pgs, r.t), part = tm.parts.find((p) => r.t < p.at + p.len - 1e-6) || tm.parts.at(-1);
      ctx.reset();
      if (r.end) drawEnd(ctx, e); else drawText(ctx, e, s, boxes(e, part, size.width, size.height).items.find((x) => x.edge)?.dst);
      seen.set(r.key, seen.size);
      await send(seen.get(r.key), new Uint8Array(await (await canvas.convertToBlob({ type: 'image/png' })).arrayBuffer()));
    }
    out.push([seen.get(r.key), r.frames]);
    onPercent(((i + 1) / runs.length) * 100);
  }
  return out;
}
