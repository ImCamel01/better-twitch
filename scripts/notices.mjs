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
- Omnilingual ASR 300M CTC v2 speech model (c) Meta Platforms, Inc. and affiliates (https://github.com/facebookresearch/omnilingual-asr), Apache License 2.0, converted by sherpa-onnx. Not in the app: downloaded when a language outside Europe is picked.
- pyannote segmentation 3.0 (c) CNRS (https://huggingface.co/pyannote/segmentation-3.0), MIT License, and 3D-Speaker CAM++ (https://github.com/modelscope/3D-Speaker), Apache License 2.0, converted by sherpa-onnx. Not in the app: downloaded when people get their own caption colors.
- DPDFNet (c) Ceva (https://github.com/ceva-ip/DPDFNet), Apache License 2.0, converted by sherpa-onnx. Not in the app: downloaded when the game is turned down.
- Playwright (c) Microsoft Corporation, Apache License 2.0
- HyperFrames (c) HeyGen and its contributors (https://github.com/heygen-com/hyperframes), Apache License 2.0. Draws the motion graphics. Not in the app: it and the packages it needs are downloaded from the npm registry, unchanged, the first time a motion graphic is made, and each comes with its own licence. Parts of it that Harvest does not use, GreenSock (GSAP) files among them, are removed after the download.
- anime.js (c) Julian Garnier (https://github.com/juliangarnier/anime), MIT License. Not in the app: downloaded together with HyperFrames.
- libvips (https://github.com/libvips/libvips), GNU LGPL version 3, comes with that download as part of sharp, as a library of its own.
- MediaPipe Tasks Vision 1.5.0 (c) The MediaPipe Authors (https://www.npmjs.com/package/@mediapipe/tasks-vision), Apache License 2.0. Its licence and notices are in the app beside it (dist/follow). It runs in a window without network access.

## ffmpeg-skill

The margins around a bleeped word, the change from HDR to usual colors and what a finished video is checked for follow ffmpeg-skill (https://github.com/kajisho5/ffmpeg-skill, commit 79cd9ec0ccdd9c1e87a0280990f2790ac6f7041a), rewritten for this app.

\`\`\`
MIT License

Copyright (c) 2026 kajisho5

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.

The video-editing/takes presets, grading thresholds and editing conventions
are adapted from browser-use/video-use (43cfc566833548093455c9d4a46bd69913b7e552).

MIT License

Copyright (c) 2026 Browser Use

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.

Pinyin (https://github.com/mozillazg/rust-pinyin)
Pinyin data (https://github.com/mozillazg/pinyin-data)

The MIT License (MIT)

Copyright (c) 2016 mozillazg

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
\`\`\`

## Models that come with the app

Used on this computer by Follow the person, unchanged, both Apache License 2.0 (as their model pages at https://huggingface.co/litert-community say):

- BlazeFace full range (c) Google, 1,083,786 bytes, https://storage.googleapis.com/mediapipe-models/face_detector/blaze_face_full_range/float16/latest/blaze_face_full_range.tflite, SHA-256 3698b18f063835bc609069ef052228fbe86d9c9a6dc8dcb7c7c2d69aed2b181b
- EfficientDet-Lite0 int8 (c) Google, 4,602,795 bytes, https://storage.googleapis.com/mediapipe-models/object_detector/efficientdet_lite0/int8/latest/efficientdet_lite0.tflite, SHA-256 0720bf247bd76e6594ea28fa9c6f7c5242be774818997dbbeffc4da460c723bb

Used on this computer by AI enhance, changed: Real-ESRGAN (c) 2021 Xintao Wang, BSD 3-Clause License, https://github.com/xinntao/Real-ESRGAN, release v0.2.5.0. \`realesr-general-x4v3\` and \`realesr-general-wdn-x4v3\` mixed 75 to 25 and written for Core ML and WebGPU.

> Redistribution and use in source and binary forms, with or without modification, are permitted provided that the following conditions are met: 1. Redistributions of source code must retain the above copyright notice, this list of conditions and the following disclaimer. 2. Redistributions in binary form must reproduce the above copyright notice, this list of conditions and the following disclaimer in the documentation and/or other materials provided with the distribution. 3. Neither the name of the copyright holder nor the names of its contributors may be used to endorse or promote products derived from this software without specific prior written permission.
>
> THIS SOFTWARE IS PROVIDED BY THE COPYRIGHT HOLDERS AND CONTRIBUTORS "AS IS" AND ANY EXPRESS OR IMPLIED WARRANTIES, INCLUDING, BUT NOT LIMITED TO, THE IMPLIED WARRANTIES OF MERCHANTABILITY AND FITNESS FOR A PARTICULAR PURPOSE ARE DISCLAIMED. IN NO EVENT SHALL THE COPYRIGHT HOLDER OR CONTRIBUTORS BE LIABLE FOR ANY DIRECT, INDIRECT, INCIDENTAL, SPECIAL, EXEMPLARY, OR CONSEQUENTIAL DAMAGES (INCLUDING, BUT NOT LIMITED TO, PROCUREMENT OF SUBSTITUTE GOODS OR SERVICES; LOSS OF USE, DATA, OR PROFITS; OR BUSINESS INTERRUPTION) HOWEVER CAUSED AND ON ANY THEORY OF LIABILITY, WHETHER IN CONTRACT, STRICT LIABILITY, OR TORT (INCLUDING NEGLIGENCE OR OTHERWISE) ARISING IN ANY WAY OUT OF THE USE OF THIS SOFTWARE, EVEN IF ADVISED OF THE POSSIBILITY OF SUCH DAMAGE.

## Libraries

Packages used to build the app and the editor, with their licences. MPL-2.0 packages (BlockNote, lightningcss) are used unchanged; their source is on the npm registry.

${[...seen].sort().map(([n, l]) => `- ${n}: ${l}`).join('\n')}
`);
console.log(seen.size, 'packages listed');
