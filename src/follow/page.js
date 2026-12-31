// Runs in the hidden window follow.js opens: finds faces and people in the frames it is handed.
import { FaceDetector, ObjectDetector } from '@mediapipe/tasks-vision';

let face, person, small;
async function start({ wasm, face: f, person: p }) {
  const set = () => ({ wasmLoaderPath: 'vision_wasm_internal.js', wasmBinaryPath: URL.createObjectURL(new Blob([wasm], { type: 'application/wasm' })) });
  face = await FaceDetector.createFromOptions(set(), { baseOptions: { modelAssetBuffer: new Uint8Array(f), delegate: 'CPU' }, runningMode: 'IMAGE', minDetectionConfidence: 0.5 });
  person = await ObjectDetector.createFromOptions(set(), { baseOptions: { modelAssetBuffer: new Uint8Array(p), delegate: 'CPU' }, runningMode: 'IMAGE', scoreThreshold: 0.4, maxResults: 5, categoryAllowlist: ['person'] });
  small = new OffscreenCanvas(256, 256);
}
const box = (d, w, h, x = 0, y = 0, k = 1) => ({ x: (x + d.boundingBox.originX * k) / w, y: (y + d.boundingBox.originY * k) / h, w: (d.boundingBox.width * k) / w, h: (d.boundingBox.height * k) / h, p: d.categories[0]?.score || 0 });
const has = (b, f) => f.x + f.w / 2 > b.x && f.x + f.w / 2 < b.x + b.w && f.y + f.h / 2 > b.y && f.y + f.h / 2 < b.y + b.h;
async function look({ px, w, h }) {
  const img = new ImageData(new Uint8ClampedArray(px), w, h), people = person.detect(img).detections.map((d) => box(d, w, h)), faces = face.detect(img).detections.map((d) => box(d, w, h));
  // A face that is far away or turned is easier to find up close, at the top of its body.
  const missing = people.filter((b) => b.h > 0.2 && !faces.some((f) => has(b, f))).slice(0, 2);
  if (missing.length) {
    const bmp = await createImageBitmap(img), g = small.getContext('2d', { willReadFrequently: true });
    for (const b of missing) {
      const side = Math.min(h, Math.max(b.w * w, b.h * h * 0.6)), x = Math.min(w - side, Math.max(0, (b.x + b.w / 2) * w - side / 2)), y = Math.min(h - side, Math.max(0, b.y * h - side * 0.1));
      g.clearRect(0, 0, 256, 256); g.drawImage(bmp, x, y, side, side, 0, 0, 256, 256);
      const best = face.detect(g.getImageData(0, 0, 256, 256)).detections.sort((p, q) => q.categories[0].score - p.categories[0].score)[0];
      if (best) { const f = box(best, w, h, x, y, side / 256); if (!faces.some((o) => has(o, f))) faces.push(f); }
    }
    bmp.close();
  }
  return { faces, people };
}
let turn = Promise.resolve();
window.looker.on((m) => { turn = turn.then(async () => { try { window.looker.send(m.wasm ? (await start(m), {}) : await look(m)); } catch (e) { window.looker.send({ error: e.message || String(e) }); } }); });
