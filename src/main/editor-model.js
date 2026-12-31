// What an edit in the Clip Editor is, and the arithmetic both the preview and the saved file use.
//
// { name, pieces: [{ id, clip, a, b, speed, volume, zoom, x, y }],   <- stretches of library clips, in order, a and b in clip seconds
//   texts: [{ id, text, from, to, x, y, size, style, color }],        <- on screen from..to seconds of the finished video
//   captions: { on, style, color, size, y, words }, words: { clipId: [{ t, d, w }] }   <- words only where someone fixed them
//   music: { file, name, volume } | null, level, fade }
const M = require('./short-model');
const { FONTS, POP, beatsOf, captionLook, steps } = require('./caption-presets');

const MIN = M.MIN;
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const num = (x, a, b, d) => (Number.isFinite(Number(x)) && x !== null && x !== '' ? clamp(Number(x), a, b) : d);
const even = (x) => Math.max(2, Math.round(x / 2) * 2);
const CAPTIONS = { on: false, style: 'pop', color: '#ffe14a', size: 1, y: 0.82, words: 4 };
const uid = () => Math.random().toString(36).slice(2, 10);

const piece = (clip, more) => ({ id: uid(), clip: clip.id, a: 0, b: clip.duration, speed: 1, volume: 1, zoom: 1, x: 0.5, y: 0.5, ...more });

// Fills in anything missing and keeps every number in range. durations: { clipId: seconds }; pieces of clips that are gone drop out.
function tidy(doc = {}, durations) {
  const pieces = (doc.pieces || []).filter((p) => durations[p.clip] > 0).map((p) => {
    const d = durations[p.clip], a = num(p.a, 0, d, 0);
    return { id: String(p.id || uid()), clip: p.clip, a, b: num(p.b, a, d, d), speed: num(p.speed, 0.25, 4, 1), volume: num(p.volume, 0, 2, 1), zoom: num(p.zoom, 1, 4, 1), x: num(p.x, 0, 1, 0.5), y: num(p.y, 0, 1, 0.5) };
  }).filter((p) => p.b - p.a >= MIN);
  const texts = (doc.texts || []).map((t) => ({ id: String(t.id || uid()), text: String(t.text || '').slice(0, 200), from: num(t.from, 0, 36000, 0), to: num(t.to, 0, 36000, 3), x: num(t.x, 0, 1, 0.5), y: num(t.y, 0.03, 0.97, 0.15), size: num(t.size, 0.4, 3, 1), style: String(t.style || 'white'), color: /^#[0-9a-f]{6}$/i.test(t.color) ? t.color : '#ffe14a' }));
  const c = { ...CAPTIONS, ...doc.captions };
  const words = {};
  for (const [id, list] of Object.entries(doc.words || {})) if (Array.isArray(list)) words[id] = list.map((w) => ({ t: Number(w.t), d: Number(w.d), w: String(w.w), ...(w.key === undefined ? {} : { key: !!w.key }) }));
  return {
    name: String(doc.name || 'My edit').slice(0, 100), pieces, texts,
    captions: { on: !!c.on, style: String(c.style), color: /^#[0-9a-f]{6}$/i.test(c.color) ? c.color : CAPTIONS.color, size: num(c.size, 0.5, 2, 1), y: num(c.y, 0.05, 0.95, CAPTIONS.y), words: Math.round(num(c.words, 1, 10, 4)),
      // look 2: drawn by caption-draw.js, as everywhere else. Edits from before keep how they were drawn.
      ...(c.look === 2 ? { look: 2, ...(FONTS[c.font] ? { font: c.font } : {}), ...(/^#[0-9a-f]{6}$/i.test(c.text) ? { text: c.text } : {}) } : {}) },
    words, music: doc.music?.file ? { file: String(doc.music.file), name: String(doc.music.name || 'Music'), volume: num(doc.music.volume, 0, 1, 0.25) } : null,
    level: !!doc.level, fade: num(doc.fade, 0, 3, 0),
  };
}

const timing = (doc, fps) => M.timing({ parts: doc.pieces }, fps);

// Caption pages over the whole edit. words: { clipId: list }.
function pages(doc, words, tm) {
  if (!doc.captions.on) return [];
  const e = { captions: doc.captions, audio: { mask: false } };
  return tm.parts.flatMap((p) => M.pages(e, doc.words[p.clip] || words[p.clip] || [], { parts: [p], total: p.at + p.len }));
}

// What text is on screen at output time t. Same key, same picture.
function state(doc, pgs, t) {
  const n = pgs.findIndex((p) => t >= p.from - 1e-6 && t < p.to - 1e-6), page = n < 0 ? null : pgs[n];
  let word = 0;
  if (page) page.words.forEach((w, k) => { if (t >= w.from - 1e-6) word = k; });
  const moves = page && doc.captions.look === 2, pop = moves ? steps(t, page.from, POP) : 0, beat = moves ? steps(t, page.words[word].from, beatsOf(captionLook(doc.captions))) : 0;
  const texts = doc.texts.filter((x) => x.text.trim() && t >= x.from - 1e-6 && t < x.to - 1e-6);
  return { page, word, pop, beat, texts, key: `${texts.map((x) => x.id).join()}|${page ? `${n}.${word}${moves ? `.${pop}.${beat}` : ''}` : ''}` };
}

function overlayRuns(doc, words, tm) {
  const pgs = pages(doc, words, tm), runs = [];
  for (let f = 0; f < tm.frames; f++) {
    const s = state(doc, pgs, f / tm.fps);
    if (runs.at(-1)?.key === s.key) runs.at(-1).frames++; else runs.push({ key: s.key, frames: 1, state: s });
  }
  return runs;
}

// The piece of the source picture a zoomed piece shows, in even pixels.
function crop(p, sw, sh) {
  const w = even((sw - 1) / p.zoom), h = even((sh - 1) / p.zoom);
  return { w, h, x: Math.round(clamp(p.x * sw - w / 2, 0, sw - w) / 2) * 2, y: Math.round(clamp(p.y * sh - h / 2, 0, sh - h) / 2) * 2 };
}

// Size and frame rate of the saved file, from the first clip and the settings.
function frame(first, settings = {}) {
  const sw = first?.width || 1920, sh = first?.height || 1080, want = Number(settings.editorSize) || 0, H = want || sh;
  return { width: even((sw / sh) * H), height: even(H), fps: Number(settings.editorFps) || Math.min(60, Math.max(24, Math.round(first?.fps) || 60)) };
}

// True when the edit is just one whole clip, so there is nothing to save first.
const untouched = (doc, durations) => {
  const [p, more] = doc.pieces;
  return !more && !!p && p.a < 0.05 && p.b > durations[p.clip] - 0.05 && p.speed === 1 && p.volume === 1 && p.zoom === 1 && !doc.music && !doc.level && !doc.fade;
};

module.exports = { MIN, CAPTIONS, uid, piece, tidy, timing, pages, state, overlayRuns, crop, frame, untouched };
