import { build } from 'esbuild';
import { cpSync, mkdirSync, rmSync } from 'node:fs';
rmSync('dist', { recursive: true, force: true });
mkdirSync('dist');
cpSync('src/ui/index.html', 'dist/index.html');
await build({
  entryPoints: { app: 'src/ui/main.jsx' }, bundle: true, outdir: 'dist', jsx: 'automatic', minify: true,
  define: { 'process.env.NODE_ENV': '"production"' }, loader: { '.woff2': 'file', '.ttf': 'file' }, target: 'chrome130', logLevel: 'warning',
});
// Follow the person: the hidden page, MediaPipe's engine and its two models (models/follow, see THIRD_PARTY_NOTICES.md).
await build({ entryPoints: { page: 'src/follow/page.js' }, bundle: true, format: 'iife', outdir: 'dist/follow', minify: true, target: 'chrome130', logLevel: 'warning' });
cpSync('src/follow/index.html', 'dist/follow/index.html');
for (const f of ['vision_wasm_internal.js', 'vision_wasm_internal.wasm']) cpSync(`node_modules/@mediapipe/tasks-vision/wasm/${f}`, `dist/follow/${f}`);
for (const f of ['LICENSE', 'NOTICE']) cpSync(`node_modules/@mediapipe/tasks-vision/${f}`, `dist/follow/MEDIAPIPE-${f}.txt`);
for (const f of ['blaze_face_full_range.tflite', 'efficientdet_lite0.tflite']) cpSync(`models/follow/${f}`, `dist/follow/${f}`);
