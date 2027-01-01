// The Layout screen's eyes: what kind of picture a project's clip is, and a short stretch of auto reframe to look at first.
const path = require('path');
const A = require('./editor-actions');
const { judge } = require('./follow-path');
const { SHAPES, tidyCam } = require('./short-model');

const seen = new Map(); // glances by file, while the app is open
const viewOf = (stage) => (stage.w > stage.h ? 9 / 16 : stage.w / stage.h);
const spansIn = (doc, length, c) => A.followSpans(doc, length)[`assets/${c.name}.mp4`] || [[0, c.duration]];

// kind, x, y: see judge() in follow-path.js.
async function look(editor, { id, meta, dir, doc, length }, cam) {
  const c = meta.clips[0];
  if (!c || !editor.core.glance || editor.core.settings.layoutPick === false) return { kind: 'unknown' };
  const spans = spansIn(doc, length, c), total = spans.reduce((n, [a, b]) => n + b - a, 0), key = `${id} ${c.id} ${JSON.stringify(spans)}`;
  // Evenly through what is on the timeline.
  const times = Array.from({ length: 8 }, (_, i) => { let left = (total * (i + 0.5)) / 8; for (const [a, b] of spans) { if (left < b - a) return a + left; left -= b - a; } return spans[0][0]; });
  if (!seen.has(key)) { seen.set(key, await editor.core.glance({ file: path.join(dir, `assets/${c.name}.mp4`), times, width: c.width, height: c.height })); while (seen.size > 40) seen.delete(seen.keys().next().value); }
  return judge(seen.get(key), tidyCam(cam));
}

// The first seconds on the timeline as auto reframe would frame them: { from, to, keys }.
async function preview(editor, { meta, dir, doc, length }, { pace, close, both, shape } = {}) {
  const c = meta.clips[0], spans = spansIn(doc, length, c), [a, b] = spans.find(([x, y]) => y - x >= 6) || spans[0], to = Math.min(b, a + 10), [w, h] = SHAPES[shape] || SHAPES['9:16'];
  const keys = await editor.core.follow({ file: path.join(dir, `assets/${c.name}.mp4`), id: c.id, spans: [[a, to]], width: c.width, height: c.height, pace, both, close, view: viewOf({ w, h }) });
  return { from: a, to, keys };
}

module.exports = { look, preview, viewOf };
