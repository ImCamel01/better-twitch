// Vertical layouts on the timeline: facecam on gameplay, gameplay with a small facecam, and the others. The boxes are
// the same ones short-model.js works out; here each becomes a video clip whose picture is placed and cropped.
const M = require('./short-model');
const { isVideo, isStill, refit, span } = require('./editor-actions');
const { still, unfollow } = require('./editor-effects');

const EDGE = '<!doctype html>\n<html>\n<head>\n<meta charset="utf-8">\n<style>\nhtml, body { margin: 0; height: 100%; overflow: hidden; background: transparent; }\nbody { box-sizing: border-box; border: 8px solid #fff; }\n</style>\n</head>\n<body>\n<script>window.film = { frame() {} };</script>\n</body>\n</html>\n';
const isCam = (t) => t.attrs?.['data-kind'] === 'cam';

// The clip's picture sized and moved so the piece `src` of it lands on `dst`, with the rest cut away.
function crop(clip, src, dst, w, h) {
  const k = Math.max(dst.w / src.w, dst.h / src.h), r = Math.round;
  clip.box = { x: r(dst.x + dst.w / 2 - (src.x + src.w / 2) * k), y: r(dst.y + dst.h / 2 - (src.y + src.h / 2) * k), w: r(w * k), h: r(h * k) };
  const inset = [dst.y - clip.box.y, clip.box.x + clip.box.w - dst.x - dst.w, clip.box.y + clip.box.h - dst.y - dst.h, dst.x - clip.box.x].map((n) => `${Math.max(0, r(n))}px`).join(' ');
  clip.style = `${plain(clip.style)}clip-path: inset(${inset});`;
}
const plain = (style) => (style || '').replace(/(clip-path|--of-fill):[^;]*;?\s*/g, '').replace(/[^;\s]$/, '$&;').replace(/;$/, '; ');
// Takes the layout off again.
function clear(doc) {
  doc.tracks = doc.tracks.filter((t) => !isCam(t));
  for (const t of doc.tracks) if (!t.captions) for (const c of t.clips) unfollow(doc, c);
  for (const t of doc.tracks) for (const c of t.clips) if (/clip-path/.test(c.style || '')) { const s = plain(c.style).trim(); if (s) c.style = s; else delete c.style; }
}

// choice: { layout, cam: {x,y,w,h} in shares of the picture, game: {x,y,zoom}, camTop, camShare, pip: {x,y,size}, shape? }
// edge: { pages, length, id }, for the white edge a card has around its small facecam.
function frame(doc, choice, size, edge) {
  const look = M.tidyLook(choice), cam = M.tidyCam(choice.cam), e = { ...look, cam, ...(M.SHAPES[choice.shape] && choice.shape !== '9:16' ? { shape: choice.shape } : {}) }, [W, H] = M.dims(e);
  clear(doc);
  const before = doc.stage;
  doc.stage = { w: W, h: H };
  const cams = [], edges = [];
  let layout = look.layout;
  for (const t of doc.tracks) {
    for (const c of t.clips) {
      if (!isVideo(c) && !isStill(c)) { refit(c, before, doc.stage); continue; }
      const { width: w = 1920, height: h = 1080 } = size(c.src) || {};
      const { items, blur } = M.boxes(e, null, w, h);
      layout = M.layoutOf(e);
      const main = items.find((i) => !i.cam) || items[0], over = items.find((i) => i.cam && i !== main);
      if (over) {
        const copy = { ...c, id: `${c.id}-cam`, ...(isVideo(c) ? { volume: 0 } : {}) };
        delete copy.overrides;
        crop(copy, over.src, over.dst, w, h);
        cams.push(copy);
        if (edge && over.edge) {
          const s = span(c, edge.length), id = `${edge.id}${edges.length ? `-${edges.length + 1}` : ''}`, { x, y, w: dw, h: dh } = over.dst;
          edge.pages[`scenes/${id}.html`] = EDGE;
          edges.push({ id, src: `scenes/${id}.html`, ...(s.at ? { at: s.at } : {}), time: [0, s.len], box: { x: x - 4, y: y - 4, w: dw + 8, h: dh + 8 } });
        }
      }
      crop(c, main.src, main.dst, w, h);
      if (blur) c.style = `--of-fill: blur; ${c.style}`;
    }
  }
  // Tracks are listed top first.
  // Beside a facecam, what zooms or moves a clip would move its crop.
  if (cams.length) for (const c of [...cams, ...doc.tracks.flatMap((t) => (t.captions ? [] : t.clips.filter((x) => isVideo(x) || isStill(x))))]) still(c);
  if (cams.length) doc.tracks.splice(Math.max(0, doc.tracks.findIndex((t) => !t.captions && t.clips.some(isVideo))), 0, ...(edges.length ? [{ clips: edges, attrs: { 'data-kind': 'cam' } }] : []), { clips: cams, attrs: { 'data-kind': 'cam' } });
  return layout;
}

module.exports = { frame, clear, crop };
