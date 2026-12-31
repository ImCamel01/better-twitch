// A few transitions cover the whole picture halfway through, so their still preview is a black square. Each gets a
// still from its own moving preview instead, taken where both pictures can be seen. Run after fetch-editor-assets.mjs.
import { readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
const to = 'editor/library-mirror/community/v1';
const AT = { blinds: 0.667, 'diagonal-slash': 0.667, 'dip-to-black': 0.667, 'ink-reveal': 1.167, 'panel-swipe': 0.5, 'shape-stack': 0.5 };
const ffmpeg = process.env.FFMPEG || `bin/${{ darwin: 'mac', win32: 'win' }[process.platform]}-${process.arch}/ffmpeg${process.platform === 'win32' ? '.exe' : ''}`;
const catalog = JSON.parse(readFileSync(`${to}/catalog.json`));
for (const item of Object.values(catalog.items)) {
  const at = AT[item.id.replace('transition/', '')];
  if (!item.id.startsWith('transition/') || at == null) continue;
  const poster = execFileSync(ffmpeg, ['-v', 'error', '-ss', String(at), '-i', `${to}/blobs/${item.files['preview.mp4'].sha256}`, '-frames:v', '1', '-q:v', '4', '-f', 'image2', '-c:v', 'mjpeg', '-'], { maxBuffer: 1 << 24 });
  const sha256 = createHash('sha256').update(poster).digest('hex');
  writeFileSync(`${to}/blobs/${sha256}`, poster);
  item.files['poster.jpg'] = { ...item.files['poster.jpg'], sha256, bytes: poster.length };
}
writeFileSync(`${to}/catalog.json`, JSON.stringify(catalog));
