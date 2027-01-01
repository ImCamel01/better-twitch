// Writes THIRD_PARTY_NOTICES.md, which ships inside the app.
//   node scripts/notices.mjs
import { readFileSync, writeFileSync, readdirSync, existsSync, lstatSync } from 'node:fs';
const seen = new Map();
const scan = (dir) => {
  if (!existsSync(dir)) return;
  for (const n of readdirSync(dir)) {
    const at = `${dir}/${n}`;
    if (n.startsWith('@')) { scan(at); continue; }
    if (n.startsWith('.') || lstatSync(at).isSymbolicLink() || !existsSync(`${at}/package.json`)) continue;
    const j = JSON.parse(readFileSync(`${at}/package.json`));
    // Only in the editor's package list, never built into the app.
    if (j.name !== 'gsap') seen.set(`${j.name} ${j.version}`, typeof j.license === 'string' ? j.license : 'see its package');
  }
};
for (const d of readdirSync('editor/node_modules/.pnpm')) scan(`editor/node_modules/.pnpm/${d}/node_modules`);
scan('editor/runtime/node_modules'); scan('node_modules/sherpa-onnx-node/..');
writeFileSync('THIRD_PARTY_NOTICES.md', `# Third-party software in Harvest

## Clip Editor

The timeline editor is built from the source of OpenFilm (https://github.com/openfilm/openfilm, commit ${readFileSync('editor/UPSTREAM_COMMIT', 'utf8').trim()}), changed for this app.

\`\`\`
${readFileSync('editor/LICENSE', 'utf8').trim()}
\`\`\`

The effects, filters, transitions, stickers, sounds, music, templates, footage and text styles that come with it or are fetched for it are public domain (CC0 1.0).
The models for cutouts, erasing and retouching are not in the app: each is downloaded from its publisher the first time it is used, under its own license (Apache 2.0 or MIT).
Typefaces: Smiley Sans (c) atelierAnchor, ZCOOL KuaiLe (c) The ZCOOL KuaiLe Project Authors and Inter (c) The Inter Project Authors, under the SIL Open Font License 1.1; KaTeX fonts under the MIT License.
Caption typefaces: Bowlby One (c) Vernon Adams, Courier Prime (c) The Courier Prime Project Authors, Fredoka (c) The Fredoka Project Authors, Poppins (c) The Poppins Project Authors, Russo One (c) Jovanny Lemonad and Tilt Neon (c) The Tilt Project Authors, unchanged, under the SIL Open Font License 1.1; the licenses are beside the fonts (editor/packages/openfilm/library/text/text/files/fonts).

The pictures, icons and marks inside the editor, and their owners and licenses, are listed in editor/packages/openfilm/THIRD_PARTY_NOTICES.md. A copy with the full license texts is in the app, in editor/node_modules/openfilm. Product marks belong to their owners and only name the services they stand for.

## Programs that come with the app

- FFmpeg and ffprobe (https://ffmpeg.org), GNU GPL version 3. On Windows and Intel Macs, builds from https://github.com/eugeneware/ffmpeg-static release b6.1.1; on M-chip Macs, from https://github.com/joeyparrish/static-ffmpeg-binaries release n8.0.1-2. Source: https://git.ffmpeg.org/ffmpeg.git
- electron-updater (https://github.com/electron-userland/electron-builder), MIT License
- yt-dlp (https://github.com/yt-dlp/yt-dlp), The Unlicense
- For the assistant, the app runs the Claude Code or Codex already on the computer. Neither is part of the app.
- sherpa-onnx (https://github.com/k2-fsa/sherpa-onnx), Apache License 2.0
- CED-tiny sound model by Heinrich Dinkel and others, Xiaomi (https://zenodo.org/records/8275347), CC BY 4.0, converted by sherpa-onnx. Not in the app: downloaded the first time it is used.
- Playwright (c) Microsoft Corporation, Apache License 2.0
- MediaPipe Tasks Vision 1.5.0 (c) The MediaPipe Authors (https://www.npmjs.com/package/@mediapipe/tasks-vision), Apache License 2.0. Its licence and notices are in the app beside it (dist/follow). It runs in a window without network access.

## Models that come with the app

Used on this computer by Follow the person, unchanged, both Apache License 2.0 (as their model pages at https://huggingface.co/litert-community say):

- BlazeFace full range (c) Google, 1,083,786 bytes, https://storage.googleapis.com/mediapipe-models/face_detector/blaze_face_full_range/float16/latest/blaze_face_full_range.tflite, SHA-256 3698b18f063835bc609069ef052228fbe86d9c9a6dc8dcb7c7c2d69aed2b181b
- EfficientDet-Lite0 int8 (c) Google, 4,602,795 bytes, https://storage.googleapis.com/mediapipe-models/object_detector/efficientdet_lite0/int8/latest/efficientdet_lite0.tflite, SHA-256 0720bf247bd76e6594ea28fa9c6f7c5242be774818997dbbeffc4da460c723bb

## Libraries

Packages used to build the app and the editor, with their licences. MPL-2.0 packages (BlockNote, lightningcss) are used unchanged; their source is on the npm registry.

${[...seen].sort().map(([n, l]) => `- ${n}: ${l}`).join('\n')}
`);
console.log(seen.size, 'packages listed');
