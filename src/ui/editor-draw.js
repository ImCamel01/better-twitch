// Draws an edit: the picture and the text on top. The preview and the saved file both use this text, so they match.
import { overlayRuns, timing } from '../main/editor-model.js';
import { CAPTION_STYLES, HOOK_STYLES } from './short-draw.js';
import { drawCaptionOn } from './caption-draw.js';

// Where each text ended up, for dragging it: { id | 'captions': { x, y, w, h } } in output pixels.
function lines(ctx, words, max) {
  const out = [[]];
  let width = 0;
  const space = ctx.measureText(' ').width;
  for (const w of words) {
    const wide = ctx.measureText(w.text).width;
    if (out.at(-1).length && (w.br || width + space + wide > max)) { out.push([]); width = 0; }
    width += (out.at(-1).length ? space : 0) + wide;
    out.at(-1).push({ ...w, wide });
  }
  return out.map((row) => ({ row, width: row.reduce((n, w) => n + w.wide, 0) + space * Math.max(0, row.length - 1), space }));
}

function block(ctx, W, H, { words, style, px, cx, cy, color, mark }) {
  ctx.font = `${style.weight} ${px}px ${style.font}`; ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round';
  const rows = lines(ctx, words, W * 0.9), lh = px * 1.3, height = lh * rows.length, width = Math.max(...rows.map((r) => r.width));
  const left = Math.min(W - width / 2 - 8, Math.max(width / 2 + 8, cx * W)), top = Math.min(H - height - 8, Math.max(8, cy * H - height / 2));
  const boxed = 'fill' in style;
  if (boxed) {
    ctx.fillStyle = style.fill || color;
    rows.forEach((r, i) => { ctx.beginPath(); ctx.roundRect(left - r.width / 2 - px * 0.35, top + i * lh - (i ? 1 : 0), r.width + px * 0.7, lh + (i ? 1 : 0), px * 0.2); ctx.fill(); });
  }
  rows.forEach((r, i) => {
    let x = left - r.width / 2;
    const y = top + i * lh + lh / 2;
    for (const w of r.row) {
      const lit = w.lit && mark !== 'none';
      if (lit && mark === 'box') { ctx.fillStyle = color; ctx.beginPath(); ctx.roundRect(x - px * 0.12, y - px * 0.6, w.wide + px * 0.24, px * 1.2, px * 0.18); ctx.fill(); }
      if (!boxed && style.outline) { ctx.strokeStyle = '#000'; ctx.lineWidth = px * style.outline; ctx.strokeText(w.text, x, y); }
      if (!boxed && !style.outline) { ctx.shadowColor = 'rgb(0 0 0 / .8)'; ctx.shadowBlur = px * 0.18; }
      ctx.fillStyle = boxed ? style.text : lit ? (mark === 'box' ? '#111' : color) : '#fff';
      ctx.fillText(w.text, x, y);
      ctx.shadowBlur = 0;
      x += w.wide + r.space;
    }
  });
  return { x: left - width / 2, y: top, w: width, h: height };
}

export function drawText(ctx, W, H, doc, s) {
  const unit = Math.min(W, H * 1.2) / 1080, spots = {};
  if (s.page && doc.captions.look === 2) {
    const k = Math.min(W, H) / 1080;
    ctx.save(); ctx.scale(k, k);
    const at = drawCaptionOn(ctx, W / k, H / k, doc.captions, s.page.words, s);
    ctx.restore();
    if (at) spots.captions = { x: at.x * k, y: at.y * k, w: at.w * k, h: at.h * k };
  } else if (s.page) {
    const style = CAPTION_STYLES[doc.captions.style] || CAPTION_STYLES.pop;
    const words = s.page.words.map((w, k) => ({ text: style.upper ? w.text.toUpperCase() : w.text, lit: k === s.word }));
    spots.captions = block(ctx, W, H, { words, style, px: style.size * 0.75 * unit * doc.captions.size, cx: 0.5, cy: doc.captions.y, color: doc.captions.color, mark: style.mark });
  }
  for (const t of s.texts) {
    const style = HOOK_STYLES[t.style] || HOOK_STYLES.white;
    const words = t.text.trim().split('\n').flatMap((l, i) => l.trim().split(/\s+/).filter(Boolean).map((text, k) => ({ text, br: i > 0 && k === 0 })));
    spots[t.id] = block(ctx, W, H, { words, style, px: style.size * unit * t.size, cx: t.x, cy: t.y, color: t.color, mark: 'none' });
  }
  return spots;
}

// The text of the whole video as see-through pictures. send(n, bytes) takes each one. Returns [[picture number, frames]].
export async function drawAll(doc, words, size, send, { stopped = () => false, onPercent = () => {} } = {}) {
  const runs = overlayRuns(doc, words, timing(doc, size.fps));
  if (runs.every((r) => !r.state.page && !r.state.texts.length)) return [];
  const canvas = new OffscreenCanvas(size.width, size.height), ctx = canvas.getContext('2d'), made = new Map(), out = [];
  for (const [i, r] of runs.entries()) {
    if (stopped()) throw new Error('Stopped.');
    let n = made.get(r.key);
    if (n === undefined) {
      n = made.size; made.set(r.key, n);
      ctx.clearRect(0, 0, size.width, size.height);
      drawText(ctx, size.width, size.height, doc, r.state);
      await send(n, new Uint8Array(await (await canvas.convertToBlob({ type: 'image/png' })).arrayBuffer()));
      onPercent((i / runs.length) * 100);
    }
    out.push([n, r.frames]);
  }
  return out;
}
