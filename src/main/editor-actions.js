// Edits to a Clip Editor timeline, made from a short list of actions: what the chat box asks for, and Cut silence.
// Pure: it takes the parsed film.html and returns the new one, plus the text pages to write.
const E = require('./editor-effects');
const { spansOf } = require('./follow-path');
const { isSwear, tighten } = require('./short-model');
const C = require('./cuts');
const { titlePage, endPage } = require('./card-look');
const { PRESETS } = require('./caption-presets');
const { logoBox, endSecs, endLook } = require('./brand');
const round = (x) => Math.round(x * 1000) / 1000;
const within = (x, lo, hi, d) => (Number.isFinite(+x) && x !== null && x !== '' ? Math.min(hi, Math.max(lo, +x)) : d);
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const color = (c, d) => (/^#[0-9a-f]{6}$/i.test(c || '') ? c : d);
const clock = (s) => `${Math.floor(s / 60)}:${(s % 60).toFixed(1).padStart(4, '0')}`;

// A frozen frame of a video, which a layout places as it does the video.
const isStill = (c) => /^assets\/freeze-/.test(c.src);
const isBeep = (c) => /^assets\/beep(-2)?\.\w+$/.test(c.src);
// A motion graphic (graphics.js): a see-through video that is laid over the film, not part of what was filmed.
const isGraphic = (c) => /^assets\/graphic-[\w-]+\.webm$/.test(c.src);
const graphicName = (c) => c.attrs?.['data-bt-graphic'];
const isVideo = (c) => /\.(mp4|mov|webm|mkv)$/i.test(c.src) && !isGraphic(c);
const clipsOf = (doc) => doc.tracks.filter((t) => !t.captions).flatMap((t) => t.clips);
// Without the facecam copies a layout adds: they are the same moments a second time, and silent.
const mainClips = (doc) => doc.tracks.filter((t) => !t.captions && t.attrs?.['data-kind'] !== 'cam').flatMap((t) => t.clips);
// Where a clip sits on the film and which seconds of its file it plays. `length` gives a file's own length.
function span(c, length) {
  const from = c.time?.[0] ?? 0, to = c.time?.[1] ?? length(c.src) ?? from + 5, speed = c.speed || 1, at = c.at || 0;
  return { at, from, to, speed, len: (to - from) / speed, end: at + (to - from) / speed };
}
const duration = (doc, length) => round(Math.max(0, ...clipsOf(doc).map((c) => span(c, length).end)));

// What is said, placed on the film: [{t, d, w}].
function spoken(doc, length, wordsOf) {
  const out = [];
  for (const c of mainClips(doc).filter(isVideo)) {
    const s = span(c, length);
    for (const [i, w] of (wordsOf(c.src) || []).entries()) {
      if (w.t + w.d / 2 < s.from || w.t + w.d / 2 > s.to) continue;
      const t = E.onFilm(c, s, Math.max(w.t, s.from));
      out.push({ t: round(s.at + t), d: round(E.onFilm(c, s, w.t + w.d) - t), w: w.w, src: c.src, i, ...(w.who === undefined ? {} : { who: w.who }) });
    }
  }
  return out.sort((a, b) => a.t - b.t);
}

// The stretches with nobody talking that are longer than `gap`, leaving a breath on each side.
function silences(words, total, gap) {
  if (!words.length) return [];
  const out = [], pad = 0.15;
  let end = 0;
  for (const w of [...words, { t: total, d: 0 }]) {
    if (w.t - end >= gap) out.push([round(end ? end + pad : 0), round(w.t === total ? total : w.t - pad)]);
    end = Math.max(end, w.t + w.d);
  }
  return out.filter(([a, b]) => b - a > 0.05);
}

// The same by the sound: only where nothing at all is heard. heard: cuts.js listenTo, of the film.
function stillParts(heard, total, gap) {
  const kept = tighten([{ a: 0, b: total }], heard.words, gap, 0.15, heard.quiet), out = [];
  let at = 0;
  for (const p of [...kept, { a: total, b: total }]) { if (p.a - at > 0.05) out.push([round(at), round(p.a)]); at = Math.max(at, p.b); }
  return out;
}
const quietParts = (words, total, gap, heard) => (heard?.sound ? stillParts(heard, total, gap) : silences(words, total, gap));

// How loud the film is, out of how loud its files are: { step, db }. soundOf(src): the same of a file, or null. A short sound laid
// over the video counts as heard.
function filmSound(doc, length, soundOf) {
  const step = 0.02, db = Array(Math.ceil(duration(doc, length) / step)).fill(-90), put = (i, v) => { if (i >= 0 && i < db.length && v > db[i]) db[i] = v; };
  let any = false;
  for (const c of clipsOf(doc)) {
    const s = span(c, length), over = !isVideo(c) && /\.(m4a|mp3|wav|aac|ogg|flac)$/i.test(c.src) && s.len <= 10, own = isVideo(c) && c.volume !== 0 && soundOf(c.src);
    if (!over && !own) continue;
    if (own) any = true;
    for (let i = Math.round(s.at / step); i * step < s.end; i++) put(i, own ? own.db[Math.floor(E.inFile(c, s, Math.max(0, (i + 0.5) * step - s.at)) / own.step)] ?? -90 : -12);
  }
  return any ? { step, db } : null;
}

// The named sounds of the files, in film seconds. eventsOf(src): [{ from, to, name, sure }] or null.
function filmEvents(doc, length, eventsOf) {
  const out = [];
  for (const c of clipsOf(doc)) {
    if (!isVideo(c) || c.volume === 0 || c.reverse) continue;
    const s = span(c, length);
    for (const e of eventsOf(c.src) || []) { const from = Math.max(e.from, s.from), to = Math.min(e.to, s.to); if (to - from > 0.1) out.push({ ...e, from: round(s.at + E.onFilm(c, s, from)), to: round(s.at + E.onFilm(c, s, to)) }); }
  }
  // One that goes on over a split is one sound.
  return out.sort((x, y) => x.from - y.from).reduce((list, e) => { const p = list.findLast((x) => x.name === e.name); if (p && e.from - p.to < 0.05) p.to = Math.max(p.to, e.to); else list.push(e); return list; }, []);
}

// What is wrong with the cuts on the timeline: [{ kind, at, key }], at in film seconds. heardOf(src): cuts.js listenTo of a file.
function cutProblems(doc, length, heardOf) {
  const out = [];
  for (const t of doc.tracks) {
    if (t.captions || t.attrs?.['data-kind'] === 'cam') continue;
    const rows = t.clips.filter(isVideo).map((c) => ({ c, s: span(c, length) })).sort((x, y) => x.s.at - y.s.at), groups = [];
    for (const r of rows) {
      const g = groups.at(-1), last = g?.at(-1);
      if (r.c.reverse || r.c.volume === 0) continue;
      if (last && last.c.src === r.c.src && Math.abs(last.s.end - r.s.at) < 0.03 && r.s.from > last.s.to - 0.002) g.push(r); else groups.push([r]);
    }
    for (const g of groups) {
      const heard = heardOf(g[0].c.src);
      if (!heard) continue;
      for (const x of C.checkCuts(g.map(({ s }) => ({ a: s.from, b: s.to })), heard)) {
        const { c, s } = g.find((r) => x.at >= r.s.from - 0.01 && x.at <= r.s.to + 0.01) || g[0];
        out.push({ kind: x.kind, side: x.side, gone: x.kind === 'sound' ? x.to - x.at : 0, name: x.name, at: round(s.at + E.onFilm(c, s, Math.min(s.to, Math.max(s.from, x.at)))), key: `${c.src} ${x.kind} ${x.side || ''} ${x.at.toFixed(1)}` });
      }
    }
  }
  return out;
}

// Splits every clip at the edges of the given stretches, drops what is cut and changes the speed of what is sped up,
// closing the gaps. Times are film seconds as they were before.
// speeds: [from, to, rate], or with a fourth, { src, a, b, speed, curve }, the one clip there that speeds up and down along
// that curve. `gaps` ([at, seconds]) opens room at a moment: what follows moves on, for a frozen frame to go in.
function retime(doc, length, { cuts = [], speeds = [], splits = [], gaps = [] }) {
  const total = duration(doc, length);
  const edges = [...new Set([0, total, ...splits, ...gaps.map(([at]) => at), ...[...cuts, ...speeds].flatMap(([a, b]) => [a, b])].map((x) => round(within(x, 0, total, 0))))].sort((a, b) => a - b);
  const cut = (t) => cuts.some(([a, b]) => t > a && t < b);
  const speedAt = (t) => speeds.find(([a, b]) => t > a && t < b);
  // How long the stretch from one moment to another takes once its speed is changed.
  const takes = (from, to) => {
    const [start, , rate, ramp] = speedAt((from + to) / 2) || [0, 0, 1];
    if (!ramp) return (to - from) / rate;
    const sec = (t) => ramp.a + (t - start) * ramp.speed, one = { speedCurve: ramp.curve }, s = { from: ramp.a, to: ramp.b, speed: E.average(ramp.curve, ramp.a, ramp.b) };
    return E.onFilm(one, s, sec(to)) - E.onFilm(one, s, sec(from));
  };
  const flow = (t) => { let at = 0; for (let i = 1; i < edges.length && edges[i - 1] < t; i++) if (!cut((edges[i - 1] + edges[i]) / 2)) at += takes(edges[i - 1], Math.min(t, edges[i])); return at; };
  // Where a moment ends up; `after`: of what starts there, which a gap at that very moment moves on.
  const map = (t, after) => round(flow(t) + gaps.reduce((n, [at, d]) => n + (t > at + 0.001 || (after && t >= at - 0.001) ? d : 0), 0));
  const ids = new Set(clipsOf(doc).map((c) => c.id));
  const fresh = (id) => { let n = 2; while (ids.has(`${id}-${n}`)) n++; ids.add(`${id}-${n}`); return `${id}-${n}`; };
  for (const track of doc.tracks) {
    if (track.captions) continue;
    const starts = track.clips.map((c) => c.at || 0);
    track.clips = track.clips.flatMap((c) => {
      const s = span(c, length), points = [s.at, ...edges.filter((e) => e > s.at + 0.02 && e < s.end - 0.02), s.end];
      const video = isVideo(c), still = isStill(c);
      let parts = [];
      for (let i = 1; i < points.length; i++) {
        const a = points[i - 1], b = points[i], mid = (a + b) / 2;
        if (cut(mid) || b - a < 0.02) continue;
        const [start, , rate, ramp] = speedAt(mid) || [0, 0, 1];
        const mine = ramp && video && !c.speedCurve && c.src === ramp.src && Math.abs(E.inFile(c, s, a - s.at) - ramp.a - (a - start) * ramp.speed) < 0.03;
        parts.push({ a, b, r: ramp ? (video ? (b - a) / takes(a, b) : 1) : rate, curve: mine ? ramp.curve : null, ramp });
      }
      if (!parts.length) return [];
      // A text page, a sticker, a motion graphic or a picture is one thing: cut in the middle, it stays one and just gets shorter.
      if ((isGraphic(c) || /\.(html|png|jpe?g|webp|gif|svg|avif)$/i.test(c.src)) && !still) { const at = map(parts[0].a, true), one = { ...c, at, time: [s.from, round(s.from + map(parts.at(-1).b) - at)] }; if (!one.at) delete one.at; toLength(one); return [one]; }
      // A beep covers a word, so it keeps to it: longer or shorter with the picture, and silent under a frozen frame.
      if (isBeep(c)) return parts.map((p, i) => { const at = map(p.a, true); return { ...c, id: i ? fresh(c.id) : c.id, at, time: [0, round(map(p.b) - at)] }; });
      // Music and sound effects play on at their own speed under a frozen frame or a ramp, whole.
      if (!video && !still) parts = parts.reduce((out, p) => {
        const last = out.at(-1);
        if (last && last.b === p.a && last.r === p.r && !splits.some((x) => Math.abs(x - p.a) < 0.001)) { last.b = p.b; last.on = true; } else out.push({ ...p, on: Boolean(p.ramp) });
        return out;
      }, []);
      const whole = parts.length === 1 && parts[0].a === s.at && parts[0].b === s.end && parts[0].r === 1 && !parts[0].curve;
      return parts.map((p, i) => {
        const one = { ...c, id: i ? fresh(c.id) : c.id, at: map(p.a, true) };
        if (!whole) {
          one.time = [round(E.inFile(c, s, p.a - s.at)), round(E.inFile(c, s, p.b - s.at))];
          if (still) one.time = [one.time[0], round(one.time[0] + map(p.b) - one.at)];
          // A speed that changes keeps its points in both parts; each part has its own average.
          else if (p.curve || c.speedCurve) { one.speedCurve = p.curve || c.speedCurve.map(([sec, v]) => [sec, round(v * p.r)]); one.speed = E.average(one.speedCurve, ...one.time); }
          else if (s.speed * p.r !== 1) one.speed = round(s.speed * p.r); else delete one.speed;
          E.cutMotion(doc, c, one, { from: round(p.a - s.at), to: round(p.b - s.at), len: s.len, rate: p.r, at: p.curve ? (t) => takes(p.a, p.a + t) : null, first: !i, last: i === parts.length - 1 });
          // A fade stays on the end of the clip it was on.
          if (one.overrides) one.overrides = one.overrides.map((o) => (o.fade ? { ...o, fade: [i ? 0 : o.fade[0], i < parts.length - 1 ? 0 : o.fade[1]] } : o));
        }
        // It still ends with the film, before what follows it and where a cut begins.
        if (p.on) {
          const next = starts.filter((x) => x > s.at + 0.001).sort((x, y) => x - y)[0], ends = Math.min(map(i < parts.length - 1 ? p.b : total), next == null ? Infinity : map(next, true)), n = span(one, length);
          if (n.end > ends + 0.001) one.time = [n.from, round(E.inFile(one, n, Math.max(0.02, ends - n.at)))];
        }
        if (!one.at) delete one.at;
        return one;
      });
    });
  }
  doc.tracks = doc.tracks.filter((t) => t.captions || t.clips.length);
  return map;
}

// A text page that times its way out is told how long it shows.
function toLength(c) {
  if (!/--clip-length/.test(c.attrs?.['data-props'] || '')) return;
  const rest = (c.overrides || []).filter((o) => o.at !== ':root'), own = (c.overrides || []).find((o) => o.at === ':root');
  c.overrides = [...rest, { at: ':root', ...own, style: { ...own?.style, '--clip-length': `${c.time[1]}s` } }];
}

// The first track with room for this clip among those marked `kind`, or a new one (on top, or underneath for sounds).
function place(doc, length, kind, clip, bottom) {
  const s = span(clip, length);
  const free = doc.tracks.find((t) => t.attrs?.['data-kind'] === kind && t.clips.every((c) => { const o = span(c, length); return s.end <= o.at || s.at >= o.end; }));
  if (free) { free.clips.push(clip); free.clips.sort((a, b) => (a.at || 0) - (b.at || 0)); return; }
  doc.tracks[bottom ? 'push' : 'unshift']({ clips: [clip], attrs: { 'data-kind': kind } });
}

const STYLES = PRESETS.map((p) => p.id);
const TEXT_AT = { top: 'flex-start', middle: 'center', bottom: 'flex-end' };
// How a title comes, moves and goes: the editor's own title motions, by the same names.
const TEXT_MOVES = { in: ['pop', 'rise', 'stamp', 'bounce-in', 'type', 'slide-left'], loop: ['pulse', 'wiggle', 'shake'], out: ['fade-out', 'zoom-out', 'wipe-out'] };
const SECS = { type: 1, 'bounce-in': 0.7, pulse: 1, wiggle: 0.8, shake: 0.4 };
// What a brand put on the timeline says so on itself: "logo <id>" or "end <id>".
const branded = (c) => c.attrs?.['data-bt-brand'];
const endCard = (doc) => clipsOf(doc).find((c) => /^end /.test(branded(c) || ''));
function textMotion(a, frames) {
  const pick = (slot) => (TEXT_MOVES[slot].includes(a[slot]) && frames?.[a[slot]] ? a[slot] : null), on = { in: pick('in'), loop: pick('loop'), out: pick('out') };
  const t = (n) => SECS[n] || 0.45, list = [];
  if (on.in) list.push(`${on.in} ${t(on.in)}s cubic-bezier(.2, .8, .2, 1) both`);
  if (on.loop) list.push(`${on.loop} ${t(on.loop)}s ease-in-out ${on.in ? t(on.in) : 0}s infinite`);
  if (on.out) list.push(`${on.out} ${t(on.out)}s cubic-bezier(.6, 0, .8, .2) calc(var(--clip-length) - ${t(on.out)}s) forwards`);
  if (!list.length) return '';
  return `\n${[...new Set(Object.values(on).filter(Boolean))].map((n) => frames[n]).join('\n')}\ndiv { animation: ${list.join(', ')}; }`;
}
function textPage(text, a, frames) {
  const size = { small: 5, medium: 8, large: 12 }[a.size] || 8;
  return `<!doctype html>\n<html>\n<head>\n<meta charset="utf-8">\n<style>\nhtml, body { margin: 0; width: 100%; height: 100%; overflow: hidden; background: transparent; }\nbody { display: flex; flex-direction: column; align-items: center; justify-content: ${TEXT_AT[a.position] || 'flex-start'}; }\ndiv { max-width: 90%; margin: 7vmin 0; font: 900 ${size}vmin/1.1 "Archivo", "Arial Black", system-ui, sans-serif; text-align: center; color: ${color(a.color, '#ffffff')}; -webkit-text-stroke: .12em #000; paint-order: stroke fill; }${textMotion(a, frames)}\n</style>\n</head>\n<body>\n<div>${esc(text)}</div>\n<script>window.film = { frame() {} };</script>\n</body>\n</html>\n`;
}

// Makes a video fill a new shape: cropped to cover it, or whole with a blurred copy of itself behind.
function fitBox(c, stage, size, fit) {
  const w = size?.width || 1920, h = size?.height || 1080;
  const k = (fit === 'crop' ? Math.max : Math.min)(stage.w / w, stage.h / h);
  c.box = { x: Math.round((stage.w - w * k) / 2), y: Math.round((stage.h - h * k) / 2), w: Math.round(w * k), h: Math.round(h * k) };
  const style = (c.style || '').replace(/--of-fill:[^;]*;?\s*/g, '').trim();
  const next = fit === 'blur' && (c.box.w < stage.w - 2 || c.box.h < stage.h - 2) ? `--of-fill: blur; ${style}`.trim() : style;
  if (next) c.style = next; else delete c.style;
}

// Everything that is not the video keeps its place in a new shape: its middle at the same share of the picture, as big
// against the short side, all of it inside. What fills the picture fills the new one. Where it was is written on it, so
// going back to that shape puts it back exactly, unless it was moved by hand since.
const flat = (b) => [b.x, b.y, b.w ?? '', b.h ?? ''].map((n) => (n === '' ? 'auto' : Math.round(n * 1000) / 1000)).join(' ');
const shapeOf = (s) => `${s.w}x${s.h}`;
function refit(c, before, after) {
  if (!c.box || shapeOf(before) === shapeOf(after)) return;
  let from = before, was = c.box;
  const kept = c.attrs?.['data-bt-place']?.split(' | ');
  if (kept?.length === 3 && kept[2] === `${shapeOf(before)} ${flat(c.box)}`) {
    const [w, h] = kept[0].split('x').map(Number), [x, y, bw, bh] = kept[1].split(' ').map((n) => (n === 'auto' ? undefined : +n));
    from = { w, h }; was = { ...c.box, x, y, w: bw, h: bh };
    for (const k of ['w', 'h']) if (was[k] === undefined) delete was[k];
  }
  const { 'data-bt-place': _, ...attrs } = c.attrs || {};
  if (shapeOf(from) === shapeOf(after)) c.box = was;
  else {
    const page = /\.html$/i.test(c.src), w = was.w ?? c.size?.w ?? (page ? from.w : 0), h = was.h ?? c.size?.h ?? (page ? from.h : 0);
    if (was.x <= 0 && was.y <= 0 && was.x + w >= from.w && was.y + h >= from.h) c.box = { ...was, x: 0, y: 0, w: after.w, h: after.h };
    else {
      const k = Math.min(Math.min(after.w, after.h) / Math.min(from.w, from.h), after.w / (w || 1), after.h / (h || 1)), nw = w * k, nh = h * k;
      const put = (mid, a, b, size) => Math.round(Math.min(b - size, Math.max(0, (mid / a) * b - size / 2)));
      c.box = { ...was, x: put(was.x + w / 2, from.w, after.w, nw), y: put(was.y + h / 2, from.h, after.h, nh), ...(w && (was.w != null || k !== 1) ? { w: Math.round(nw) } : {}), ...(h && (was.h != null || k !== 1) ? { h: Math.round(nh) } : {}) };
      attrs['data-bt-place'] = [shapeOf(from), flat(was), `${shapeOf(after)} ${flat(c.box)}`].join(' | ');
    }
  }
  if (Object.keys(attrs).length) c.attrs = attrs; else delete c.attrs;
}

// The stretches of each file that are on the film, for the camera to look at.
function followSpans(doc, length) {
  const by = {};
  for (const c of mainClips(doc).filter(isVideo)) { const s = span(c, length); (by[c.src] ||= []).push({ a: s.from, b: s.to }); }
  return Object.fromEntries(Object.entries(by).map(([src, parts]) => [src, spansOf(parts)]));
}
// Points every piece that fills the picture at the person. a.paths: the camera's keys for each file.
function followed(doc, length, ctx, a) {
  const F = require('./editor-frame');
  // A square edit stays square, and is only cropped again when its picture doesn't fill it yet.
  const square = doc.stage.h === doc.stage.w, small = square && mainClips(doc).some((c) => isVideo(c) && c.box && !E.follows(c) && (c.box.w < doc.stage.w - 2 || c.box.h < doc.stage.h - 2));
  if (doc.stage.w > doc.stage.h || small || doc.tracks.some((t) => t.attrs?.['data-kind'] === 'cam')) F.frame(doc, { layout: 'fill', shape: square ? '1:1' : undefined }, ctx.size);
  for (const c of mainClips(doc).filter((x) => (isVideo(x) || isStill(x)) && x.box)) {
    // Something small laid over the video keeps its place.
    if (!E.follows(c) && c.box.w < doc.stage.w - 2 && c.box.h < doc.stage.h - 2) continue;
    const still = isStill(c) && /freeze-(.+)-(\d+)\.png$/.exec(c.src), keys = a.paths?.[still ? `assets/${still[1]}.mp4` : c.src];
    if (!keys) continue;
    // As close as was asked for, or as close as a zoom already had it.
    if (a.close > 1) { const size = ctx.size(c.src) || {}, sw = size.width || 1920, sh = size.height || 1080, k = Math.max(doc.stage.w / sw, doc.stage.h / sh) * a.close; if (c.box.w < sw * k) c.box = { ...c.box, w: sw * k, h: sh * k }; }
    const s = span(c, length);
    if (still) { const v = E.view(keys, still[2] / 1000); E.follow(doc, c, s, [[s.from, v.x, v.y, v.size, 0], [s.to, v.x, v.y, v.size, 0]], ctx.size(c.src)); } else E.follow(doc, c, s, keys, ctx.size(c.src));
  }
}

// What is left of a stretch once these are taken out of it.
const without = (r, taken) => taken.reduce((left, [a, b]) => left.flatMap(([x, y]) => (b <= x || a >= y ? [[x, y]] : [[x, a], [b, y]].filter(([p, q]) => q - p > 0.03))), r);

// The same stretch, from where the word is really heard. A side that is not at the edge of a word was chosen, and stays.
function wholeWord([x, y], doc, ctx, length) {
  const near = (t) => (ctx.words || []).some((w) => Math.abs(w.t - t) < 0.1 || Math.abs(w.t + w.d - t) < 0.1);
  const look = (t, side) => {
    const c = near(t) && mainClips(doc).filter(isVideo).find((v) => { const s = span(v, length); return t > s.at - (side ? 0.001 : -0.001) && t < s.end + (side ? 0.001 : -0.001); }), s = c && span(c, length), db = ctx.levels?.[c?.src];
    if (!db) return t;
    const f = (v) => E.inFile(c, s, Math.min(s.end, Math.max(s.at, v)) - s.at), got = E.heard(db, 0.01, f(x), f(y))[side];
    return round(s.at + E.onFilm(c, s, Math.min(s.to, Math.max(s.from, got))));
  };
  return [Math.min(x, look(x, 0)), Math.max(y, look(y, 1))];
}

// A beep nearly as loud as the talking round it. The file is a tone of -9 dB.
function beepVolume(x, doc, ctx, length) {
  const c = mainClips(doc).filter(isVideo).find((v) => { const s = span(v, length); return x >= s.at - 0.001 && x < s.end; }), s = c && span(c, length), at = c && E.inFile(c, s, x - s.at), words = c && ctx.wordsOf?.(c.src) || [];
  const db = ctx.levels?.[c?.src], level = db ? E.voice(db, 0.01, words.filter((w) => Math.abs(w.t - at) < 10)) ?? E.voice(db, 0.01, words) : null;
  return round(Math.min(1, Math.max(0.03, 10 ** (((level ?? -21) - 2 + 9) / 20) * (c?.volume ?? 1))));
}

// The loudness a clip's own volume points give at that second of its file.
function volumeAt(keys, t) {
  const n = keys.findIndex(([k]) => k > t);
  if (!keys.length) return 1;
  if (n < 1) return keys.at(n ? -1 : 0)[1];
  const [a, v] = keys[n - 1], [b, w] = keys[n];
  return round(v + (w - v) * (t - a) / (b - a));
}

// Mutes the video there and lays a beep over it, leaving out what is bleeped already. Returns how many clips it touched.
function bleepRanges(doc, r, ctx, length) {
  let done = 0;
  const apart = [...r].sort((a, b) => a[0] - b[0]).reduce((out, [x, y]) => { if (out.length && x < out.at(-1)[1] + 0.02) out.at(-1)[1] = Math.max(out.at(-1)[1], y); else out.push([x, y]); return out; }, []);
  for (const [x, y] of apart.flatMap((one) => without([one], clipsOf(doc).filter(isBeep).map((c) => { const s = span(c, length); return [s.at, s.end]; })))) {
    for (const c of mainClips(doc).filter(isVideo)) {
      const s = span(c, length), lo = Math.max(x, s.at), hi = Math.min(y, s.end);
      if (hi <= lo) continue;
      const p = round(E.inFile(c, s, lo - s.at)), q = round(E.inFile(c, s, hi - s.at)), own = c.overrides?.find((o) => !o.at) || {};
      const was = own.volume || [], keys = [...was.filter(([t]) => t < p - 0.011 || t > q + 0.011), [round(Math.max(0, p - 0.01)), p < 0.01 ? 0 : volumeAt(was, p - 0.01)], [p, 0], [q, 0], [round(q + 0.01), volumeAt(was, q + 0.01)]].sort((m, n) => m[0] - n[0]);
      c.overrides = [...(c.overrides || []).filter((o) => o !== own), { ...own, volume: keys.filter((k, i) => !i || k[0] > keys[i - 1][0]) }];
      done++;
    }
    if (ctx.beep) place(doc, length, 'sound', { id: `beep-${ctx.stamp}-${Math.round(x * 1000)}`, src: ctx.beep, at: x, time: [0, round(y - x)], volume: beepVolume(x, doc, ctx, length), overrides: [{ fade: [0.01, 0.01].map((f) => Math.min(f, round((y - x) / 3))) }] }, true);
  }
  return done;
}

// actions: what Claude (or a button) asked for. ctx: { length(src), size(src), words: [film words], sounds: {name: {src, len}}, beep,
// loud: {src: [file seconds]}, heard: what is heard on the film (cuts.js listenTo), guard: { whole, sounds } when a cut has to land where it can (the assistant's; one with `exact` stays), motions: {slot: {name: preset}}, stickers: {name: folder}, textFrames: {name: keyframes} }
// Returns { changes: [text], notes: [why something was not done], timed, captions: {…}|null, pages: {path: html}, stills: {path: {of, at}}, files: {folder: from} }. `doc` is changed in place.
function apply(doc, actions, ctx) {
  const changes = [], pages = {}, cuts = [], speeds = [], length = ctx.length;
  let captions = null, timed = false;
  const notes = [], stills = {}, files = {}, gaps = [], freezes = [];
  // Zooming or moving one piece of a facecam layout would move its crop, so those say why and leave it.
  const facecam = () => doc.tracks.some((t) => t.attrs?.['data-kind'] === 'cam');
  const NO_MOVE = "Zoom, shake and clip motion don't work with the facecam layouts. Pick Fill or Fit under Layout first.";
  const picture = (c) => isVideo(c) || isStill(c);
  const under = (at) => mainClips(doc).filter(picture).map((c) => ({ c, s: span(c, length) })).find(({ s }) => at >= s.at - 0.001 && at < s.end - 0.02);
  // Returns null with no video there, false when that very move is there already.
  const move = (name, at, amount) => { const u = under(at); if (!u) return null; const t = round(Math.max(0, at - u.s.at)); if (E.again(doc, u.c, name, t, u.s.len, amount)) return false; E.MOVES[name](doc, u.c, t, u.s.len - t, doc.stage, amount); return true; };

  const total = duration(doc, length);
  const stretch = (a) => { const from = within(a.from, 0, total, 0), to = within(a.to, 0, total, total); return to - from > 0.05 ? [from, to] : null; };
  const list = (r) => (Array.isArray(r) ? r : []).map((x) => stretch({ from: x?.[0], to: x?.[1] })).filter(Boolean);
  // The end card is not a quiet part, and is kept with what is kept.
  const talkEnds = Math.min(total, endCard(doc)?.at ?? total);
  let zoomed = 0, pageNo = 0, follow = null, brand;
  const texts = [];
  // The shape of the picture comes first, so everything else in the same request is placed on the picture it ends up as.
  const shaping = (a) => (a.type === 'layout' || a.type === 'frame' ? 0 : 1);
  for (const a of [...(actions || [])].sort((x, y) => shaping(x) - shaping(y))) {
    if (a.type === 'cut') {
      let r = list(a.ranges?.length ? a.ranges : [[a.from, a.to]]);
      if (ctx.guard && ctx.heard && !a.exact) {
        const safe = C.safeCuts(r, ctx.heard, ctx.guard), moved = safe.filter(([x, y], i) => Math.abs(x - r[i][0]) > 0.3 || Math.abs(y - r[i][1]) > 0.3);
        if (moved.length) notes.push(`Moved to where nobody is cut off: ${moved.map(([x, y]) => `${x.toFixed(2)}-${y.toFixed(2)}`).join(', ')}. If the person clearly asked for a cut at that very spot, cut what is left there with "exact": true.`);
        r = safe;
      }
      if (r.length) { cuts.push(...r); changes.push(`Cut ${r.map(([x, y]) => `${clock(x)}–${clock(y)}`).join(', ')}`); }
    } else if (a.type === 'keep') {
      let r = stretch(a);
      if (r && ctx.guard && ctx.heard && !a.exact) r = [C.startAt(ctx.heard, r[0], ctx.guard.whole), C.endAt(ctx.heard, r[1], ctx.guard.whole)].map((t, i) => round(ctx.guard.sounds === false ? t : i ? C.endCue(ctx.heard, t) : C.startCue(ctx.heard, t))).map((t) => Math.min(talkEnds, t));
      if (r) { cuts.push(...[[0, r[0]], [r[1], talkEnds]].filter(([x, y]) => y - x > 0.05)); changes.push(`Kept ${clock(r[0])}–${clock(r[1])} (${Math.round(r[1] - r[0])} s)`); }
    } else if (a.type === 'cut_silence') {
      const r = quietParts(ctx.words, talkEnds, within(a.min_gap, 0.25, 5, ctx.gap || 0.6), ctx.keepSounds === false ? null : ctx.heard);
      if (r.length) { cuts.push(...r); changes.push(`Cut ${r.length} quiet ${r.length === 1 ? 'spot' : 'spots'} (${r.reduce((n, [x, y]) => n + y - x, 0).toFixed(1)} s)`); }
    } else if (a.type === 'split') {
      const at = within(a.at, 0, total, null);
      if (at > 0 && at < total) { retime(doc, length, { splits: [at] }); changes.push(`Split at ${clock(at)}`); }
    } else if (a.type === 'speed') {
      const r = stretch(a), rate = within(a.rate, 0.25, 4, 1);
      if (r && rate !== 1) { speeds.push([...r, rate]); changes.push(`${rate}× speed from ${clock(r[0])} to ${clock(r[1])}`); }
    } else if (a.type === 'zoom') {
      const r = stretch(a), k = within(a.amount, 1.05, 3, 1.3);
      if (!r) continue;
      retime(doc, length, { splits: r });
      for (const c of mainClips(doc).filter(picture)) {
        const s = span(c, length);
        if (s.at < r[0] - 0.03 || s.end > r[1] + 0.03 || !c.box) continue;
        const { x, y, w, h } = c.box, { w: W, h: H } = doc.stage;
        // A clip that follows the person grows about the middle of the screen, where they are.
        if (E.follows(c)) { c.box = { ...c.box, x: Math.round(W / 2 + (x - W / 2) * k), y: Math.round(H / 2 + (y - H / 2) * k), w: Math.round(w * k), h: Math.round(h * k) }; E.scaleMoves(doc, c, k); }
        // Beside a facecam only what shows inside its own part of the screen grows.
        else if (/clip-path: inset\((?!0px 0px 0px 0px)/.test(c.style || '')) {
          const [t, rt, b, l] = /inset\(([^)]*)\)/.exec(c.style)[1].split(' ').map(parseFloat), vx = x + l, vy = y + t, vw = w - l - rt, vh = h - t - b, cx = vx + vw / 2, cy = vy + vh / 2;
          const n = { x: Math.round(cx + (x - cx) * k), y: Math.round(cy + (y - cy) * k), w: Math.round(w * k), h: Math.round(h * k) };
          c.box = { ...c.box, ...n };
          c.style = c.style.replace(/inset\([^)]*\)/, `inset(${[vy - n.y, n.x + n.w - vx - vw, n.y + n.h - vy - vh, vx - n.x].map((q) => `${Math.max(0, Math.round(q))}px`).join(' ')})`);
        } else c.box = { ...c.box, x: Math.round(x - (w * (k - 1)) / 2), y: Math.round(y - (h * (k - 1)) / 2), w: Math.round(w * k), h: Math.round(h * k) };
        zoomed++;
      }
      changes.push(`Punch-in ${round(k)}× from ${clock(r[0])} to ${clock(r[1])}`);
    } else if (a.type === 'text') {
      const words = String(a.text || '').trim().slice(0, a.card ? 200 : 140), from = within(a.from, 0, total, 0), to = within(a.to, from + 0.3, total, Math.min(total, from + 3));
      if (!words) continue;
      let n = ++pageNo;
      const used = new Set(clipsOf(doc).map((c) => c.id));
      const name = words.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '').slice(0, 30) || 'text';
      while (used.has(`${name}-${ctx.stamp}-${n}`)) n++;
      const id = `${name}-${ctx.stamp}-${n}`;
      pages[`scenes/${id}.html`] = a.card ? titlePage(words, a.card, ctx.faces?.(a.card, words)) : textPage(words, a, ctx.textFrames);
      const shown = { id, src: `scenes/${id}.html`, at: from, time: [0, round(to - from)], box: { x: 0, y: 0, w: doc.stage.w, h: doc.stage.h } };
      if (/--clip-length/.test(pages[shown.src])) { shown.attrs = { 'data-props': '[{"name":"Length","type":"var","var":"--clip-length"}]' }; toLength(shown); }
      place(doc, length, 'text', shown);
      texts.push({ at: changes.length, words, from, to });
      changes.push('');
    } else if (a.type === 'sound') {
      const called = String(a.name || '').replace(/^sound\//, ''), sound = ctx.sounds[called], at = within(a.at, 0, total, 0);
      if (!sound) { notes.push(`There is no installed sound called “${called.slice(0, 40)}”, so it was skipped. The installed ones: ${Object.keys(ctx.sounds).join(', ')}`); continue; }
      const used = new Set(clipsOf(doc).map((c) => c.id));
      let id = `sfx-${called}`; for (let n = 2; used.has(id); n++) id = `sfx-${called}-${n}`;
      const clip = { id, src: sound.src, at, time: [0, round(Math.min(sound.len, Math.max(0.1, total - at)))] };
      const volume = within(a.volume, 0.05, 1, 0.8);
      if (volume !== 1) clip.volume = volume;
      place(doc, length, 'sound', clip, true);
      changes.push(`Sound “${called.replace(/-/g, ' ')}” at ${clock(at)}`);
    } else if (a.type === 'bleep') {
      const r = list(a.ranges?.length ? a.ranges : [[a.from, a.to]]).map((one) => wholeWord(one, doc, ctx, length));
      const done = bleepRanges(doc, r, a.silent ? { ...ctx, beep: null } : ctx, length);
      if (done) changes.push(`Bleeped ${r.length} ${r.length === 1 ? 'spot' : 'spots'}`); else if (r.length) notes.push('That is bleeped already.');
    } else if (a.type === 'effect') {
      const at = within(a.at, 0, total, 0), when = clock(at);
      if (['punch', 'shake', 'push'].includes(a.name)) {
        if (facecam()) { notes.push(NO_MOVE); continue; }
        const what = { punch: 'zoom punch', shake: 'shake', push: 'slow push' }[a.name], done = move(a.name, at, a.name === 'punch' ? within(a.amount, 1.05, 2, 1.25) : undefined);
        if (!done) { notes.push(done === false ? `There is already a ${what} there.` : 'Put the playhead on the video first.'); continue; }
        changes.push(`${what[0].toUpperCase()}${what.slice(1)} at ${when}`);
      } else if (a.name === 'loud') {
        if (facecam()) { notes.push(NO_MOVE); continue; }
        const hits = mainClips(doc).filter(isVideo).flatMap((c) => { const s = span(c, length); return (ctx.loud?.[c.src] || []).filter((x) => x >= s.from && x < s.to - 0.1).map((x) => s.at + E.onFilm(c, s, x)); });
        const done = hits.filter((t) => move('punch', t));
        if (done.length) changes.push(`Zoom punch on ${done.length} loud ${done.length === 1 ? 'moment' : 'moments'} (${done.map(clock).join(', ')})`); else notes.push(hits.length ? 'The loud moments already have a zoom punch.' : 'Nothing in this edit is much louder than the rest.');
      } else if (a.name === 'freeze') {
        const secs = within(a.secs, 0.3, 5, 1.2);
        if (!under(at)) { notes.push('Put the playhead on the video first.'); continue; }
        freezes.push({ at, secs, n: changes.length });
        gaps.push([at, secs]);
        changes.push(`Froze the picture for ${secs} s at ${when}`);
      } else if (a.name === 'ramp') {
        const u = [under(at)].find((x) => x && isVideo(x.c)), room = u ? u.s.end - Math.max(at, u.s.at) : 0;
        const busy = u?.c.speedCurve || speeds.some(([x, y]) => at < y && at + Math.min(3, room) > x);
        if (room < 0.8 || busy) { notes.push(busy ? 'The speed already changes there.' : 'Put the playhead on the video, with at least a second of it left.'); continue; }
        const from = Math.max(at, u.s.at), take = Math.min(3, room), a0 = E.inFile(u.c, u.s, from - u.s.at), b0 = E.inFile(u.c, u.s, from + take - u.s.at);
        speeds.push([round(from), round(from + take), 1, { src: u.c.src, a: a0, b: b0, speed: u.s.speed, curve: E.ramp(a0, b0, Math.min(u.s.speed, 5)) }]);
        changes.push(`Speed ramp at ${when}: fast, then slow, then back`);
      } else if (a.name === 'swears') {
        const r = (ctx.words || []).filter((w) => isSwear(w.w)).map((w) => [round(Math.max(0, w.t - 0.03)), round(Math.min(total, w.t + w.d + 0.03))]).map((one) => wholeWord(one, doc, ctx, length));
        if (r.length && bleepRanges(doc, r, ctx, length)) changes.push(`Bleeped ${r.length} swear ${r.length === 1 ? 'word' : 'words'}`); else notes.push(r.length ? 'The swear words are bleeped already.' : 'No swearing was heard in this edit.');
      }
    } else if (a.type === 'motion') {
      const slot = ['in', 'loop', 'out'].includes(a.slot) ? a.slot : null, preset = slot && ctx.motions?.[slot]?.[a.name], u = under(within(a.at, 0, total, 0));
      if (facecam()) { notes.push(NO_MOVE); continue; }
      if (!u || !(preset || a.name === 'none')) { notes.push(`No clip motion called “${String(a.name).slice(0, 40)}”.`); continue; }
      const style = E.preset(u.c.style, slot, preset ? { ...preset, secs: slot === 'loop' ? preset.secs : Math.min(preset.secs, u.s.len / 2) } : null);
      if (style) u.c.style = style; else delete u.c.style;
      if (preset) doc.keyframes = { ...doc.keyframes, [preset.name]: preset.body };
      changes.push(preset ? `Clip motion “${String(a.name).replace(/-/g, ' ')}” on the clip at ${clock(u.s.at)}` : `Clip motion off at ${clock(u.s.at)}`);
    } else if (a.type === 'sticker') {
      const sticker = ctx.stickers?.[a.name], at = within(a.at, 0, Math.max(0, total - 0.3), 0), secs = Math.min(total - at, within(a.secs, 0.3, 30, 2));
      if (!sticker) { notes.push(`No sticker called “${String(a.name).slice(0, 40)}”.`); continue; }
      const used = new Set(clipsOf(doc).map((c) => c.id));
      let id = `sticker-${a.name}`; for (let n = 2; used.has(id); n++) id = `sticker-${a.name}-${n}`;
      const side = Math.round(Math.min(doc.stage.w, doc.stage.h) * 0.3), x = within(a.x, 0, 1, 0.75), y = within(a.y, 0, 1, 0.28);
      files[`scenes/${a.name}`] = sticker;
      place(doc, length, 'sticker', { id, src: `scenes/${a.name}/sticker.html`, at: round(at), time: [0, round(secs)], box: { x: Math.round(doc.stage.w * x - side / 2), y: Math.round(doc.stage.h * y - side / 2), w: side, h: side } });
      changes.push(`Sticker “${a.name.replace(/^bt-/, '')}” at ${clock(at)}`);
    } else if (a.type === 'graphic') {
      // Drawn already, by editor-graphics.js. One of the same name is swapped where it is.
      const old = clipsOf(doc).find((c) => graphicName(c) === a.name), label = String(a.name).replace(/-/g, ' ');
      if (a.remove) {
        if (!old) { notes.push(`There is no motion graphic called “${label}” on the timeline.`); continue; }
        for (const t of doc.tracks) if (!t.captions) t.clips = t.clips.filter((c) => c !== old);
        doc.tracks = doc.tracks.filter((t) => t.captions || t.clips.length);
        changes.push(`Motion graphic “${label}” taken off`); continue;
      }
      if (!isGraphic(a) || !(a.secs > 0)) continue;
      // With only graphics on the timeline there is no video to end before: they make the length themselves.
      const end = clipsOf(doc).some((c) => !isGraphic(c)) ? total : Infinity;
      const at = round(within(a.at, 0, Math.max(0, Math.min(end, 3600) - 0.3), old ? old.at || 0 : 0)), secs = round(Math.min(a.secs, end - at));
      if (secs < a.secs - 0.05) notes.push(`The video ends ${round(a.secs - secs)} s before the graphic does, so its exit isn't seen. Make it shorter or start it earlier.`);
      if (old) for (const t of doc.tracks) if (!t.captions) t.clips = t.clips.filter((c) => c !== old);
      doc.tracks = doc.tracks.filter((t) => t.captions || t.clips.length);
      const used = new Set(clipsOf(doc).map((c) => c.id)); let id = old?.id || `graphic-${a.name}`; for (let n = 2; used.has(id); n++) id = `graphic-${a.name}-${n}`;
      place(doc, length, 'graphic', { id, src: a.src, ...(at ? { at } : {}), time: [0, secs], volume: 0, attrs: { 'data-bt-graphic': a.name } });
      changes.push(`Motion graphic “${label}” ${old ? 'changed' : 'added'} at ${clock(at)}`);
    } else if (a.type === 'layout') {
      const shape = { vertical: [1080, 1920], wide: [1920, 1080], square: [1080, 1080] }[a.shape];
      if (!shape) continue;
      const before = doc.stage, fit = a.fit === 'crop' ? 'crop' : 'blur';
      require('./editor-frame').clear(doc);
      doc.stage = { w: shape[0], h: shape[1] };
      for (const c of clipsOf(doc)) {
        if (isVideo(c) || isStill(c)) fitBox(c, doc.stage, ctx.size(c.src), fit);
        else refit(c, before, doc.stage);
      }
      changes.push(a.shape === 'vertical' ? `Made it vertical 9:16 (${fit === 'crop' ? 'cropped to fill' : 'blurred background'})` : a.shape === 'square' ? 'Made it square' : 'Made it wide 16:9');
    } else if (a.type === 'frame') {
      const moved = () => clipsOf(doc).filter((c) => /animation/.test(c.style || '')).length, had = moved();
      const used = require('./editor-frame').frame(doc, { layout: a.layout, cam: a.cam, game: a.game, camTop: a.camTop, camShare: a.camShare, pip: a.pip, shape: a.shape, frame: a.frame }, ctx.size, a.edge ? { pages, length, id: `edge-${ctx.stamp}` } : null);
      changes.push(`${{ '1:1': 'Square 1:1', '16:9': 'Wide 16:9' }[a.shape] || 'Vertical 9:16'}: ${require('./short-model').LAYOUTS[used]}${used !== a.layout && a.layout ? ' (mark the facecam for that layout)' : ''}`);
      if (moved() < had) notes.push('Zooms and clip motion came off, as they would move the facecam crop.');
    } else if (a.type === 'follow') {
      if (a.on === false) {
        const held = clipsOf(doc).filter(E.follows);
        // Only the person's moves go: each piece lies in the middle again, as zoomed in as it was, with its effects.
        for (const c of held) {
          const { w: W, h: H } = doc.stage, size = ctx.size(c.src) || ctx.size(`assets/${/freeze-(.+)-\d+\.png$/.exec(c.src)?.[1]}.mp4`), sw = size?.width || 1920, sh = size?.height || 1080, fill = Math.max(W / sw, H / sh);
          const zoom = c.box?.w ? Math.min(3, Math.max(1, c.box.w / (sw * fill))) : 1, w = sw * fill * zoom, h = sh * fill * zoom;
          E.unfollow(doc, c);
          c.box = { x: Math.round((W - w) / 2), y: Math.round((H - h) / 2), w: Math.round(w), h: Math.round(h) };
          const style = (c.style || '').replace(/--of-fill:[^;]*;?\s*/g, '').trim();
          if (style) c.style = style; else delete c.style;
        }
        if (held.length) changes.push('Stopped following the person: the crop stays in the middle'); else notes.push('This edit is not following anyone.');
      } else { follow = a; changes.push('Follows the person'); }
    } else if (a.type === 'brand') {
      // a.brand: the stamp of brand.js, or null to take off what one put here. Its captions are done by the caller.
      const had = clipsOf(doc).filter(branded).length;
      for (const t of doc.tracks) if (!t.captions) t.clips = t.clips.filter((c) => !branded(c));
      doc.tracks = doc.tracks.filter((t) => t.captions || t.clips.length);
      const b = brand = a.brand || null, len = duration(doc, length), used = new Set(clipsOf(doc).map((c) => c.id)), fresh = (name) => { let id = name; for (let n = 2; used.has(id); n++) id = `${name}-${n}`; return id; };
      if (!b) { changes.push(a.name ? `Took the brand “${a.name}” off` : 'Took the brand off'); if (!had && !a.name) notes.push('There is no brand on this edit.'); continue; }
      const secs = endSecs(b), pic = b.logo && `assets/logo-${b.logo.file.slice(0, 12)}.png`, mark = (kind) => ({ attrs: { 'data-bt-brand': `${kind} ${b.id}` } });
      if (pic) {
        files[pic] = ctx.brandFile(b.logo.file);
        place(doc, length, 'brand', { id: fresh('logo'), src: pic, time: [0, len], box: logoBox(b.logo, [doc.stage.w, doc.stage.h]), ...(b.logo.opacity < 1 ? { style: `opacity: ${b.logo.opacity};` } : {}), ...mark('logo') });
      }
      if (secs) {
        const id = `end-card-${ctx.stamp}`, look = endLook(b), src = `scenes/${id}.html`;
        pages[src] = endPage(look, pic && `../${pic}`, ctx.faces?.({ font: look.font }, look.text));
        place(doc, length, 'brand', { id, src, at: len, time: [0, secs], box: { x: 0, y: 0, w: doc.stage.w, h: doc.stage.h }, ...mark('end') });
      }
      changes.push(`Brand “${b.name}”: ${[pic && 'logo', secs && 'end card', 'caption look'].filter(Boolean).join(', ')}`);
    } else if (a.type === 'captions') {
      captions = { on: a.on !== false };
      // Made for some stretches only (a piece of the timeline), or made again there: [[from, to]] in seconds.
      if (a.fill) captions.fill = { ...(Array.isArray(a.fill.ranges) ? { ranges: a.fill.ranges.slice(0, 200).map((r) => r.map(Number)).filter(([x, y]) => y > x) } : {}), again: !!a.fill.again };
      if (STYLES.includes(a.style)) captions.style = a.style;
      for (const k of ['color', 'highlight']) if (color(a[k])) captions[k] = a[k];
      if (['small', 'medium', 'large'].includes(a.size)) captions.size = a.size;
      if (['top', 'middle', 'bottom'].includes(a.position)) captions.position = a.position;
      if (Number.isFinite(a.y)) captions.y = within(a.y, 8, 98, 94);
      if (a.words) captions.words = Math.round(within(a.words, 1, 8, 3));
      if (typeof a.uppercase === 'boolean') captions.uppercase = a.uppercase;
      changes.push(captions.on ? `Captions ${['position', 'size'].map((k) => captions[k]).filter(Boolean).join(', ') || 'on'}${captions.words ? `, ${captions.words} words at a time` : ''}${captions.highlight ? ', words light up as said' : ''}${captions.style ? `, ${captions.style} style` : ''}` : 'Captions off');
    }
  }
  // A frozen frame is the picture as it stands there once all else is done: its place, its crop, how far it is zoomed. The
  // facecam's copy of the picture freezes with it.
  const shots = freezes.flatMap(({ at, secs, n }) => clipsOf(doc).filter(picture).map((c) => ({ c, s: span(c, length) })).filter(({ s }) => at >= s.at - 0.001 && at < s.end - 0.02).map(({ c, s }, i) => {
    const t = Math.max(0, at - s.at), sec = Math.max(0, round(E.inFile(c, s, t))), src = isStill(c) ? c.src : `assets/freeze-${c.src.replace(/^.*\/|\.\w+$/g, '')}-${Math.round(sec * 1000)}.png`;
    if (!isStill(c)) stills[src] = { of: c.src, at: sec };
    const shot = { id: `freeze-${ctx.stamp}-${n}${i || ''}`, src, at, time: [0, secs], ...(c.box ? { box: { ...c.box } } : {}), ...(c.class ? { class: c.class } : {}), ...(c.style ? { style: c.style } : {}) };
    E.hold(doc, c, shot, round(t), s.len, secs);
    return { shot, at, track: doc.tracks.find((x) => x.clips?.includes(c)) };
  }));
  let map = (t) => t;
  if (cuts.length || speeds.length || gaps.length) { map = retime(doc, length, { cuts, speeds, gaps }); timed = true; }
  // Said last and done here, on the pieces as they end up.
  if (follow) followed(doc, length, ctx, follow);
  // Frozen frames go in the room made for them.
  for (const { shot, track, at } of shots) if (!cuts.some(([a, b]) => at > a && at < b)) { shot.at = map(at); if (!shot.at) delete shot.at; track.clips.push(shot); track.clips.sort((m, n) => (m.at || 0) - (n.at || 0)); if (!doc.tracks.includes(track)) doc.tracks.push(track); }
  // Said in the times of the video as it ends up.
  for (const t of texts) changes[t.at] = `Text “${t.words}” from ${clock(map(t.from))} to ${clock(map(t.to))}`;
  return { changes, notes, timed, captions, brand, pages, stills, files };
}

// Changes on a captions file only what is asked for: how its words come, its font and the rest stay as they are.
// `own`: the size (cqmin) of the style it has, which small, medium and large go by; the plain captions have their three.
function styleCaptions(vtt, s = {}, own = null) {
  let out = vtt;
  const size = own ? round(own * { small: 0.7, medium: 1, large: 1.25 }[s.size]) : { small: 3.5, medium: 5, large: 7 }[s.size];
  // One of the shared styles lies around its line, the plain look stands on it.
  const mid = /--bt-preset:/.test(vtt), at = mid ? (s.y ? s.y - 6 : { top: 16, middle: 50, bottom: 84 }[s.position]) : s.y || { top: 24, middle: 60, bottom: 94 }[s.position];
  if (at) {
    out = out.replace(/viewportanchor:[^\n]*/, `viewportanchor:50%,${at}%`);
    // Captions moved by hand have a line of their own.
    out = out.replace(/^(.*-->.*\bline:)[\d.]+%/gm, `$1${mid ? at : s.y || { top: 12, middle: 55, bottom: 90 }[s.position]}%`);
  }
  out = out.replace(/::cue \{([^}]*)\}/, (m, body) => {
    let css = body;
    if (s.size) css = css.replace(/(font:[^;]*?|--size:\s*)[\d.]+cqmin/, `$1${size}cqmin`);
    if (s.color) css = /--color:/.test(css) ? css.replace(/--color:[^;]*/, `--color: ${s.color}`) : css.replace(/(^|;)(\s*)color:[^;]*/, `$1$2color: ${s.color}`);
    if ('uppercase' in s) css = css.replace(/\s*text-transform:[^;]*;/, '') + (s.uppercase ? 'text-transform: uppercase; ' : '');
    return `::cue {${css}}`;
  });
  if (s.highlight) {
    const past = /(::cue\(:past\) \{)([^}]*)\}/, own = /((?:^|;)\s*)color:[^;]*/;
    if (/--wfx-color:/.test(out)) out = out.replace(/--wfx-color:[^;}]*/g, `--wfx-color: ${s.highlight}`);
    else if (past.test(out)) out = out.replace(past, (m, head, css) => `${head}${own.test(css) ? css.replace(own, `$1color: ${s.highlight}`) : `${css.trimEnd().replace(/([^;])$/, '$1;')} color: ${s.highlight}; `}}`);
    else out = out.replace(/(::cue \{[^}]*\})/, `$1\n::cue(:past) { color: ${s.highlight}; }`);
  }
  return out;
}

module.exports = { branded, endCard, followSpans, mainClips, apply, retime, silences, quietParts, filmSound, filmEvents, cutProblems, spoken, duration, span, styleCaptions, isVideo, isGraphic, graphicName, isStill, clipsOf, refit, STYLES, TEXT_MOVES };
