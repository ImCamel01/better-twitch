// Finds the person in a video, on this computer: ffmpeg hands small frames to MediaPipe in a window nobody sees, which has no
// way to the network. follow-path.js turns what it finds into camera positions.
const { BrowserWindow, session } = require('electron');
const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');
const { tools } = require('./tools');
const { camera } = require('./follow-path');

const FPS = 5, W = 640, DIST = path.join(__dirname, '../../dist/follow');
const known = new Map(); // what was seen, by file and stretch, while the app is open
let line = Promise.resolve();

// Small frames of one stretch, one after another.
async function* frames(file, [a, b], h, signal) {
  const child = spawn(tools.ffmpeg, ['-hide_banner', '-v', 'error', '-nostdin', '-ss', a.toFixed(3), '-t', (b - a).toFixed(3), '-i', file, '-an', '-vf', `fps=${FPS},scale=${W}:${h}`, '-pix_fmt', 'rgba', '-f', 'rawvideo', 'pipe:1'], { signal, windowsHide: true });
  let bad = null, said = '';
  child.on('error', (e) => { bad = e; }); child.stderr.on('data', (d) => { said = (said + d).slice(-300); });
  const size = W * h * 4;
  let parts = [], have = 0;
  try {
    for await (const d of child.stdout) {
      parts.push(d); have += d.length;
      if (have < size) continue;
      let all = Buffer.concat(parts);
      while (all.length >= size) { yield all.subarray(0, size); all = all.subarray(size); }
      parts = [all]; have = all.length;
    }
  } finally { child.kill(); }
  if (bad) throw bad;
  if (said) console.error('follow', said);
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
  const total = spans.reduce((n, [a, b]) => n + b - a, 0) * FPS, out = [];
  let done = 0;
  try {
    await win.loadFile(path.join(DIST, 'index.html'));
    const read = (f) => fs.promises.readFile(path.join(DIST, f));
    await ask({ wasm: await read('vision_wasm_internal.wasm'), face: await read('blaze_face_full_range.tflite'), person: await read('efficientdet_lite0.tflite') });
    for (const span of spans) {
      const list = [];
      let was = null, i = 0;
      for await (const px of frames(file, span, h, signal)) {
        if (signal?.aborted) throw new Error('Stopped.');
        const now = grid(px, h), m = was && moved(now, was), { faces, people } = await ask({ px, w: W, h });
        const lively = (f) => { if (!m) return 0; let s = 0, n = 0; m.d.forEach((v, k) => { const x = ((k % GX) + 0.5) / GX, y = (Math.floor(k / GX) + 0.5) / GY; if (x > f.x - f.w && x < f.x + f.w * 2 && y > f.y && y < f.y + f.h * 2.5) { s += v; n++; } }); return n ? s / n : 0; };
        list.push({ t: Math.round((span[0] + i / FPS) * 1000) / 1000, cut: !was || m.changed > 0.6, faces: faces.map((f) => ({ ...f, lively: lively(f) })), people, move: m ? { x: m.x, y: m.y, much: m.much } : null });
        was = now; i++;
        onPercent?.(Math.min(99, Math.round((100 * ++done) / total)));
      }
      // The last reading stands until the stretch ends.
      if (list.length && span[1] > list.at(-1).t + 0.01) list.push({ ...list.at(-1), t: span[1], cut: false });
      out.push(list);
    }
    return out;
  } finally { if (!win.isDestroyed()) win.destroy(); }
}

// The camera's keys for these stretches of a file. skip: a box whose faces don't count (a facecam in the corner). view: the screen's width over its height. One at a time.
function follow({ file, id, spans, width, height, pace, skip, view, onPercent, signal }) {
  const work = async () => {
    const name = (s) => `${id || file} ${s[0].toFixed(2)} ${s[1].toFixed(2)}`, fresh = spans.filter((s) => !known.has(name(s)));
    if (fresh.length) (await look(file, fresh, { width, height, onPercent, signal })).forEach((list, i) => known.set(name(fresh[i]), list));
    while (known.size > 300) known.delete(known.keys().next().value);
    const hid = (b) => skip && b.x + b.w / 2 > skip.x && b.x + b.w / 2 < skip.x + skip.w && b.y + b.h / 2 > skip.y && b.y + b.h / 2 < skip.y + skip.h;
    const seen = spans.flatMap((s) => known.get(name(s)) || []).map((s) => (skip ? { ...s, faces: s.faces.filter((b) => !hid(b)), people: s.people.filter((b) => !hid(b)) } : s));
    return seen.length ? camera(seen, { aspect: width / height, view, pace }) : null;
  };
  const mine = line.then(work);
  line = mine.catch(() => {});
  return mine;
}

module.exports = { follow };
