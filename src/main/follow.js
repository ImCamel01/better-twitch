// Finds the person in a video, on this computer: ffmpeg hands small frames to MediaPipe in a window nobody sees, which has no
// way to the network. follow-path.js turns what it finds into camera positions.
const { BrowserWindow, session } = require('electron');
const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');
const { tools } = require('./tools');
const { camera } = require('./follow-path');

const FPS = 5, LIPS = 15, W = 640, DIST = path.join(__dirname, '../../dist/follow');
const known = new Map(); // what was seen, by file and stretch, while the app is open
let line = Promise.resolve();

// Every frame of one stretch, small, with its own time: { px, t }. A cut is only on the right picture when no frame is skipped.
async function* frames(file, [a, b], h, signal) {
  const child = spawn(tools.ffmpeg, ['-hide_banner', '-v', 'info', '-nostats', '-nostdin', '-ss', a.toFixed(3), '-t', (b - a).toFixed(3), '-i', file, '-an', '-vf', `scale=${W}:${h}:flags=fast_bilinear,showinfo=checksum=0`, '-fps_mode', 'passthrough', '-pix_fmt', 'rgba', '-f', 'rawvideo', 'pipe:1'], { signal, windowsHide: true });
  let bad = null, said = '', wake = null;
  const times = [];
  child.on('error', (e) => { bad = e; wake?.(); });
  child.stderr.on('data', (d) => {
    said += d;
    const lines = said.split('\n'); said = lines.pop();
    for (const l of lines) { const m = /Parsed_showinfo.* pts_time:\s*(-?[\d.]+)/.exec(l); if (m) times.push(Number(m[1])); else if (/^\[.*error|^Error/i.test(l)) console.error('follow', l.slice(0, 300)); }
    wake?.();
  });
  child.stderr.on('end', () => { times.over = true; wake?.(); });
  const size = W * h * 4;
  let held = Buffer.alloc(size), have = 0, n = 0;
  try {
    for await (const d of child.stdout) {
      for (let at = 0; at < d.length;) {
        const k = Math.min(size - have, d.length - at);
        d.copy(held, have, at, at + k); have += k; at += k;
        if (have < size) continue;
        while (times.length <= n && !times.over && !bad) await new Promise((ok) => { wake = ok; });
        yield { px: held, t: a + Math.max(0, times[n] ?? n / 30) }; n++;
        held = Buffer.alloc(size); have = 0;
      }
    }
  } finally { child.kill(); }
  if (bad) throw bad;
}

// How bright the picture is on a coarse grid, to tell movement and real cuts.
const GX = 32, GY = 18;
function grid(px, h) {
  const out = new Float32Array(GX * GY), n = new Float32Array(GX * GY);
  for (let y = 0; y < h; y += 4) for (let x = 0; x < W; x += 4) { const i = (y * W + x) * 4, k = Math.floor((y * GY) / h) * GX + Math.floor((x * GX) / W); out[k] += (px[i] * 0.3 + px[i + 1] * 0.59 + px[i + 2] * 0.11) / 255; n[k]++; }
  return out.map((v, k) => v / n[k]);
}
function moved(now, was) {
  let sum = 0, x = 0, y = 0;
  const d = now.map((v, k) => Math.abs(v - was[k]));
  d.forEach((v, k) => { if (v < 0.04) return; sum += v; x += v * ((k % GX) + 0.5) / GX; y += v * (Math.floor(k / GX) + 0.5) / GY; });
  return { d, much: sum / d.length, x: sum ? x / sum : 0.5, y: sum ? y / sum : 0.5, changed: d.filter((v) => v > 0.12).length / d.length };
}

// How different two frames are, pixel by pixel. A cut is a jump in this that wasn't there a frame before (as ffmpeg's scdet has it).
function light(px, h) { const out = new Uint8Array((W / 4) * Math.ceil(h / 4)); for (let y = 0, n = 0; y < h; y += 4) for (let x = 0; x < W; x += 4) { const i = (y * W + x) * 4; out[n++] = (px[i] * 77 + px[i + 1] * 151 + px[i + 2] * 28) >> 8; } return out; }
const apart = (a, b) => { let s = 0; for (let i = 0; i < a.length; i++) s += Math.abs(a[i] - b[i]); return s / a.length / 2.55; };
const CUT = 8;

async function look(file, spans, { width, height, onPercent, signal }) {
  const h = Math.max(2, Math.round((W * height) / width / 2) * 2), ses = session.fromPartition('follow');
  // Everything it needs is handed over; whatever it asks the network for is refused.
  ses.webRequest.onBeforeRequest((d, done) => done({ cancel: !/^(file|blob|data|devtools):/.test(d.url) }));
  const win = new BrowserWindow({ show: false, width: 300, height: 200, skipTaskbar: true, webPreferences: { session: ses, preload: path.join(__dirname, 'follow-preload.js'), sandbox: true, contextIsolation: true, backgroundThrottling: false } });
  const ipc = win.webContents.ipc, waits = [];
  const answer = new Promise((_, no) => { win.webContents.on('render-process-gone', () => no(new Error('Finding the person stopped.'))); win.on('closed', () => no(new Error('Stopped.'))); });
  answer.catch(() => {});
  ipc.on('found', (_e, r) => waits.shift()?.(r));
  const ask = (msg) => Promise.race([answer, new Promise((ok) => { waits.push(ok); win.webContents.send('look', msg); })]).then((r) => { if (r.error) throw new Error(`Couldn't look for the person: ${r.error}`); return r; });
  const total = spans.reduce((n, [a, b]) => n + b - a, 0) || 1, out = [];
  let done = 0;
  try {
    await win.loadFile(path.join(DIST, 'index.html'));
    const read = (f) => fs.promises.readFile(path.join(DIST, f));
    await ask({ wasm: await read('vision_wasm_internal.wasm'), face: await read('blaze_face_full_range.tflite'), person: await read('efficientdet_lite0.tflite') });
    for (const span of spans) {
      const list = [];
      let was = null, before = null, jump = 0, seen = -1, lips = -1;
      // How much the mouths moved since the last reading belongs to that reading.
      const talked = (r) => r.lips?.forEach((v, i) => { const f = list.at(-1)?.faces[i]; if (f) { f.lips = (f.lips || 0) + v; f.looks = (f.looks || 0) + 1; } });
      for await (const { px, t } of frames(file, span, h, signal)) {
        if (signal?.aborted) throw new Error('Stopped.');
        const now = light(px, h), much = before ? apart(now, before) : 0, cut = !before || Math.min(much, Math.abs(much - jump)) > CUT;
        before = now; jump = cut ? 0 : much;
        if (!cut && t < seen + 1 / FPS - 0.004) { if (t >= lips + 1 / LIPS - 0.004) { lips = t; talked(await ask({ px, w: W, h, only: true })); } continue; }
        const g = grid(px, h), m = was && moved(g, was), r = await ask({ px, w: W, h, cut });
        if (!cut) talked(r);
        const lively = (f) => { if (!m || cut) return 0; let s = 0, n = 0; m.d.forEach((v, k) => { const x = ((k % GX) + 0.5) / GX, y = (Math.floor(k / GX) + 0.5) / GY; if (x > f.x - f.w && x < f.x + f.w * 2 && y > f.y && y < f.y + f.h * 2.5) { s += v; n++; } }); return n ? s / n : 0; };
        list.push({ t: Math.round(t * 1000) / 1000, cut, faces: r.faces.map((f) => ({ ...f, lively: lively(f) })), people: r.people, text: r.text, light: g.reduce((a, b) => a + b, 0) / g.length, move: m && !cut ? { x: m.x, y: m.y, much: m.much } : null });
        was = g; seen = lips = t;
        done = spans.slice(0, out.length).reduce((n, [a, b]) => n + b - a, 0) + t - span[0];
        onPercent?.(Math.min(99, Math.round((100 * done) / total)));
      }
      // The last reading stands until the stretch ends.
      if (list.length && span[1] > list.at(-1).t + 0.01) list.push({ ...list.at(-1), t: span[1], cut: false });
      out.push(list);
    }
    return out;
  } finally { if (!win.isDestroyed()) win.destroy(); }
}

// What is seen in these stretches, a few times a second and at every cut: one list for each. One at a time.
function see({ file, id, spans, width, height, onPercent, signal }) {
  return next(async () => {
    const name = (s) => `${id || file} ${s[0].toFixed(2)} ${s[1].toFixed(2)}`, fresh = spans.filter((s) => !known.has(name(s)));
    if (fresh.length) (await look(file, fresh, { width, height, onPercent, signal })).forEach((list, i) => known.set(name(fresh[i]), list));
    const got = spans.map((s) => known.get(name(s)) || []);
    while (known.size > 300) known.delete(known.keys().next().value);
    return got;
  });
}
// The camera's keys for them. skip, talk, pace, both, close, whole, view: see camera() in follow-path.js.
async function follow({ file, id, spans, width, height, onPercent, signal, ...how }) {
  const seen = (await see({ file, id, spans, width, height, onPercent, signal })).flat();
  return seen.length ? camera(seen, { aspect: width / height, ...how }) : null;
}
function next(work) { const mine = line.then(work); line = mine.catch(() => {}); return mine; }
// Single frames at these seconds, to tell what kind of picture it is.
const glance = ({ file, times, width, height }) => next(async () => (await look(file, times.map((t) => [t, t + 0.3]), { width, height })).flatMap((list) => list.slice(0, 1)));

module.exports = { follow, glance, see };
