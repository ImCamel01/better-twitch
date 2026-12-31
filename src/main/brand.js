// What a brand is, and where its parts lie on a picture. A preset says what to make; a brand says how it looks.
//
// A brand: { id, name, logo: { file, w, h, x, y, size, opacity } | null, captions: { style, font, text, color },
//            end: { on, text, color, secs } }
// logo.file is a copy in the app's own data (brands.js). x and y are 0-1 of the room between the edges, so 0 and 1 are the
// corners in every shape. size is the logo's longer side as a share of the picture's shorter one.
// An edit carries the brand as it was when it was put on (stamp), so changing the brand later changes no finished edit.
const { CAPTION_STYLES, FONTS, FACES, captionLook, inkOn } = require('./caption-presets');
const num = (x, a, b, d) => (Number.isFinite(Number(x)) && x !== null && x !== '' && x !== undefined ? Math.min(b, Math.max(a, Number(x))) : d);
const hex = (c, d) => (/^#[0-9a-f]{6}$/i.test(c || '') ? c.toLowerCase() : d);
const FILE = /^[0-9a-f]{40}\.png$/;
const EDGE = 0.05; // room kept between the logo and the edge, of the shorter side

function tidyBrand(b = {}) {
  const l = b.logo, c = b.captions || {}, e = b.end || {};
  return {
    id: String(b.id || '').slice(0, 60), name: String(b.name || '').trim().slice(0, 40) || 'My brand',
    logo: l && FILE.test(l.file) && l.w > 0 && l.h > 0 ? { file: l.file, w: Number(l.w), h: Number(l.h), x: num(l.x, 0, 1, 1), y: num(l.y, 0, 1, 0), size: num(l.size, 0.05, 0.6, 0.18), opacity: num(l.opacity, 0.1, 1, 1) } : null,
    captions: { style: CAPTION_STYLES[c.style] ? c.style : 'pop', font: FONTS[c.font] ? c.font : '', text: hex(c.text, CAPTION_STYLES[c.style]?.text || '#ffffff'), color: hex(c.color, CAPTION_STYLES[c.style]?.color || '#ffe14a'),
      // Only there once set, so a brand from before still counts as the same look.
      ...(c.size > 0 && c.size !== 1 ? { size: num(c.size, 0.5, 2, 1) } : {}), ...(c.y > 0 ? { y: num(c.y, 0.03, 0.97, 0.66) } : {}), ...(c.words > 0 ? { words: Math.round(num(c.words, 1, 8, 3)) } : {}) },
    end: { on: !!e.on, text: String(e.text ?? '').slice(0, 80), color: hex(e.color, '#0e1419'), secs: num(e.secs, 1, 3, 2) },
  };
}
// The same look gives the same key, whatever the brand is called.
function keyOf(b) {
  const { id, name, ...look } = tidyBrand(b), s = JSON.stringify(look);
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193) >>> 0;
  return h.toString(16);
}
const stamp = (b) => { const t = tidyBrand(b); return { ...t, key: keyOf(t) }; };
const tidyStamp = (b) => (b?.id ? stamp(b) : null);
const latest = (list, id) => { const b = (list || []).find((x) => x.id === id); return b ? stamp(b) : null; };
// Whether an edit made with this stamp could be brought up to date.
const stale = (list, used) => { const now = used && latest(list, used.id); return !!now && now.key !== used.key; };

const endSecs = (b) => (b?.end?.on && (b.logo || b.end.text.trim()) ? b.end.secs : 0);
function logoBox(logo, [W, H]) {
  const s = Math.min(W, H), k = (s * logo.size) / Math.max(logo.w, logo.h), w = Math.round(logo.w * k), h = Math.round(logo.h * k), m = s * EDGE;
  return { x: Math.round(m + logo.x * Math.max(0, W - 2 * m - w)), y: Math.round(m + logo.y * Math.max(0, H - 2 * m - h)), w, h };
}
// Where on 0-1 a logo dragged to these pixels sits. Close to a corner or the middle it snaps there.
function logoAt(logo, [W, H], x, y) {
  const b = logoBox(logo, [W, H]), m = Math.min(W, H) * EDGE, at = (v, room) => { const p = num((v - m) / Math.max(1, room), 0, 1, 0), near = [0, 0.5, 1].find((q) => Math.abs(p - q) < 0.04); return near ?? Math.round(p * 1000) / 1000; };
  return { x: at(x, W - 2 * m - b.w), y: at(y, H - 2 * m - b.h) };
}
// The end card, in pixels of a picture 1080 on its short side: the logo over one line of text, in the middle.
function endLook(b) {
  const s = captionLook(b.captions), f = FACES[s.font], logo = b.logo, k = logo && Math.min(480 / logo.w, 360 / logo.h), text = b.end.text.trim();
  return { logo: logo ? { w: Math.round(logo.w * k), h: Math.round(logo.h * k) } : null, text, gap: logo && text ? 56 : 0, font: s.font, weight: s.weight, px: Math.round((64 * f.base) / 88), line: 1.3, nudge: f.nudge || 0, ink: inkOn(b.end.color), back: b.end.color };
}

module.exports = { tidyBrand, stamp, tidyStamp, keyOf, latest, stale, endSecs, logoBox, logoAt, endLook };
