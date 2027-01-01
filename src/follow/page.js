// Runs in the hidden window follow.js opens: finds faces and people in the frames it is handed.
import { FaceDetector, ObjectDetector } from '@mediapipe/tasks-vision';

let face, person, small;
async function start({ wasm, face: f, person: p }) {
  const set = () => ({ wasmLoaderPath: 'vision_wasm_internal.js', wasmBinaryPath: URL.createObjectURL(new Blob([wasm], { type: 'application/wasm' })) });
  face = await FaceDetector.createFromOptions(set(), { baseOptions: { modelAssetBuffer: new Uint8Array(f), delegate: 'CPU' }, runningMode: 'IMAGE', minDetectionConfidence: 0.5 });
  person = await ObjectDetector.createFromOptions(set(), { baseOptions: { modelAssetBuffer: new Uint8Array(p), delegate: 'CPU' }, runningMode: 'IMAGE', scoreThreshold: 0.4, maxResults: 5, categoryAllowlist: ['person'] });
  small = new OffscreenCanvas(256, 256);
}
const box = (d, w, h, x = 0, y = 0, k = 1) => ({ x: (x + d.boundingBox.originX * k) / w, y: (y + d.boundingBox.originY * k) / h, w: (d.boundingBox.width * k) / w, h: (d.boundingBox.height * k) / h, p: d.categories[0]?.score || 0, ...(d.keypoints?.length > 3 ? { eyes: [0, 1].map((i) => at(d.keypoints[i], x / w, y / h, (k * d.size) / w, (k * (d.tall || d.size)) / h)), mouth: at(d.keypoints[3], x / w, y / h, (k * d.size) / w, (k * (d.tall || d.size)) / h) } : {}) });
const at = (q, x, y, kx, ky) => [x + q.x * kx, y + q.y * ky];
const has = (b, f) => f.x + f.w / 2 > b.x && f.x + f.w / 2 < b.x + b.w && f.y + f.h / 2 > b.y && f.y + f.h / 2 < b.y + b.h;

// ---------- who is talking ----------
// A mouth that talks changes shape while the rest of the face only moves. Both are read from small grey patches of the face, held
// still against each other: what is left at the mouth, less what is left around the eyes, is talking.
const N = 20;
let grey = null, faces = [];
function greyOf(px, w, h) { const d = new Uint8Array(px.buffer || px, px.byteOffset || 0), out = new Uint8Array(w * h); for (let i = 0, k = 0; i < out.length; i++, k += 4) out[i] = (d[k] * 77 + d[k + 1] * 151 + d[k + 2] * 28) >> 8; return { d: out, w, h }; }
function patch({ d, w, h }, cx, cy, pw, ph, dx = 0, dy = 0) {
  const out = new Float32Array(N * N);
  for (let j = 0, n = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const x = Math.min(w - 1.01, Math.max(0, cx + ((i + 0.5) / N - 0.5) * pw + dx)), y = Math.min(h - 1.01, Math.max(0, cy + ((j + 0.5) / N - 0.5) * ph + dy)), x0 = x | 0, y0 = y | 0, fx = x - x0, fy = y - y0, o = y0 * w + x0;
    out[n++] = (d[o] * (1 - fx) + d[o + 1] * fx) * (1 - fy) + (d[o + w] * (1 - fx) + d[o + w + 1] * fx) * fy;
  }
  return out;
}
// The least two patches differ when one may slide a little, over how much there is to see in them.
function differ(a, b, cx, cy, pw, ph, step) {
  const p = patch(a, cx, cy, pw, ph), mean = p.reduce((x, y) => x + y, 0) / p.length, seen = Math.sqrt(p.reduce((x, y) => x + (y - mean) ** 2, 0) / p.length) + 6;
  let best = Infinity;
  for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) { const q = patch(b, cx, cy, pw, ph, i * step, j * step); let m = 0, s = 0; for (let k = 0; k < p.length; k++) m += q[k]; m = m / p.length - mean; for (let k = 0; k < p.length; k++) s += Math.abs(q[k] - p[k] - m); best = Math.min(best, s / p.length / seen); }
  return best;
}
function lips(now) {
  if (!grey) return [];
  return faces.map((f) => {
    if (!f.mouth) return 0;
    const { w, h } = now, fw = f.w * w, fh = f.h * h, step = Math.max(0.4, fw / 60), eyes = [(f.eyes[0][0] + f.eyes[1][0]) / 2, (f.eyes[0][1] + f.eyes[1][1]) / 2];
    return Math.max(0, differ(grey, now, f.mouth[0] * w, (f.mouth[1] + f.h * 0.06) * h, fw * 0.55, fh * 0.4, step) - 0.7 * differ(grey, now, eyes[0] * w, eyes[1] * h, fw * 0.7, fh * 0.28, step));
  });
}

// ---------- text that is part of the picture ----------
// Letters laid over a video are bright with hard edges, close together. How full of those each of 32 x 18 places is, those with enough
// as [place, how full].
function letters({ d, w, h }) {
  const n = new Uint16Array(32 * 18), all = (w * h) / n.length;
  for (let y = 0; y < h; y++) { const row = Math.floor((y * 18) / h) * 32; for (let x = 0, o = y * w; x < w - 2; x++, o++) { const a = d[o], b = d[o + 2]; if (Math.abs(a - b) > 105 && Math.max(a, b) > 195) n[row + Math.floor((x * 32) / w)]++; } }
  const out = [];
  n.forEach((v, k) => { if (v / all > 0.09) out.push([k, Math.round((v / all) * 100) / 100]); });
  return out;
}

async function look({ px, w, h, only, cut }) {
  const now = greyOf(px, w, h);
  if (only) { const said = lips(now); grey = now; return { lips: said }; }
  const said = cut ? [] : lips(now), img = new ImageData(new Uint8ClampedArray(px), w, h), people = person.detect(img).detections.map((d) => box(d, w, h));
  grey = now; faces = face.detect(img).detections.map((d) => box({ ...d, size: w, tall: h }, w, h));
  // A face that is far away or turned is easier to find up close, at the top of its body.
  const missing = people.filter((b) => b.h > 0.2 && !faces.some((f) => has(b, f))).slice(0, 2);
  if (missing.length) {
    const bmp = await createImageBitmap(img), g = small.getContext('2d', { willReadFrequently: true });
    for (const b of missing) {
      const side = Math.min(h, Math.max(b.w * w, b.h * h * 0.6)), x = Math.min(w - side, Math.max(0, (b.x + b.w / 2) * w - side / 2)), y = Math.min(h - side, Math.max(0, b.y * h - side * 0.1));
      g.clearRect(0, 0, 256, 256); g.drawImage(bmp, x, y, side, side, 0, 0, 256, 256);
      const best = face.detect(g.getImageData(0, 0, 256, 256)).detections.sort((p, q) => q.categories[0].score - p.categories[0].score)[0];
      if (best) { const f = box({ ...best, size: 256 }, w, h, x, y, side / 256); if (!faces.some((o) => has(o, f))) faces.push(f); }
    }
    bmp.close();
  }
  return { faces, people, lips: said, text: letters(now) };
}
let turn = Promise.resolve();
window.looker.on((m) => { turn = turn.then(async () => { try { window.looker.send(m.wasm ? (await start(m), {}) : await look(m)); } catch (e) { window.looker.send({ error: e.message || String(e) }); } }); });
