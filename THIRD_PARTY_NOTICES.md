# Third-party software in Harvest

## Clip Editor

The timeline editor is built from the source of OpenFilm (https://github.com/openfilm/openfilm, commit 42da084c6139ebec6c27dc2ccce3b62ecc484b1b), changed for this app.

```
MIT License

Copyright (c) 2026 OpenFilm contributors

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
```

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

```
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
```

## Models that come with the app

Used on this computer by Follow the person, unchanged, both Apache License 2.0 (as their model pages at https://huggingface.co/litert-community say):

- BlazeFace full range (c) Google, 1,083,786 bytes, https://storage.googleapis.com/mediapipe-models/face_detector/blaze_face_full_range/float16/latest/blaze_face_full_range.tflite, SHA-256 3698b18f063835bc609069ef052228fbe86d9c9a6dc8dcb7c7c2d69aed2b181b
- EfficientDet-Lite0 int8 (c) Google, 4,602,795 bytes, https://storage.googleapis.com/mediapipe-models/object_detector/efficientdet_lite0/int8/latest/efficientdet_lite0.tflite, SHA-256 0720bf247bd76e6594ea28fa9c6f7c5242be774818997dbbeffc4da460c723bb

Used on this computer by AI enhance, changed: Real-ESRGAN (c) 2021 Xintao Wang, BSD 3-Clause License, https://github.com/xinntao/Real-ESRGAN, release v0.2.5.0. `realesr-general-x4v3` and `realesr-general-wdn-x4v3` mixed 75 to 25 and written for Core ML and WebGPU.

> Redistribution and use in source and binary forms, with or without modification, are permitted provided that the following conditions are met: 1. Redistributions of source code must retain the above copyright notice, this list of conditions and the following disclaimer. 2. Redistributions in binary form must reproduce the above copyright notice, this list of conditions and the following disclaimer in the documentation and/or other materials provided with the distribution. 3. Neither the name of the copyright holder nor the names of its contributors may be used to endorse or promote products derived from this software without specific prior written permission.
>
> THIS SOFTWARE IS PROVIDED BY THE COPYRIGHT HOLDERS AND CONTRIBUTORS "AS IS" AND ANY EXPRESS OR IMPLIED WARRANTIES, INCLUDING, BUT NOT LIMITED TO, THE IMPLIED WARRANTIES OF MERCHANTABILITY AND FITNESS FOR A PARTICULAR PURPOSE ARE DISCLAIMED. IN NO EVENT SHALL THE COPYRIGHT HOLDER OR CONTRIBUTORS BE LIABLE FOR ANY DIRECT, INDIRECT, INCIDENTAL, SPECIAL, EXEMPLARY, OR CONSEQUENTIAL DAMAGES (INCLUDING, BUT NOT LIMITED TO, PROCUREMENT OF SUBSTITUTE GOODS OR SERVICES; LOSS OF USE, DATA, OR PROFITS; OR BUSINESS INTERRUPTION) HOWEVER CAUSED AND ON ANY THEORY OF LIABILITY, WHETHER IN CONTRACT, STRICT LIABILITY, OR TORT (INCLUDING NEGLIGENCE OR OTHERWISE) ARISING IN ANY WAY OUT OF THE USE OF THIS SOFTWARE, EVEN IF ADVISED OF THE POSSIBILITY OF SUCH DAMAGE.

## Libraries

Packages used to build the app and the editor, with their licences. MPL-2.0 packages (BlockNote, lightningcss) are used unchanged; their source is on the npm registry.

- @antfu/install-pkg 2.1.0: MIT
- @babel/code-frame 7.29.7: MIT
- @babel/compat-data 7.29.7: MIT
- @babel/core 7.29.7: MIT
- @babel/generator 7.29.8: MIT
- @babel/helper-compilation-targets 7.29.7: MIT
- @babel/helper-globals 7.29.7: MIT
- @babel/helper-module-imports 7.29.7: MIT
- @babel/helper-module-transforms 7.29.7: MIT
- @babel/helper-plugin-utils 7.29.7: MIT
- @babel/helper-string-parser 7.29.7: MIT
- @babel/helper-validator-identifier 7.29.7: MIT
- @babel/helper-validator-option 7.29.7: MIT
- @babel/helpers 7.29.10: MIT
- @babel/parser 7.29.9: MIT
- @babel/plugin-transform-react-jsx-self 7.29.7: MIT
- @babel/plugin-transform-react-jsx-source 7.29.7: MIT
- @babel/template 7.29.7: MIT
- @babel/traverse 7.29.10: MIT
- @babel/types 7.29.8: MIT
- @blocknote/code-block 0.57.0: MPL-2.0
- @blocknote/core 0.57.0: MPL-2.0
- @blocknote/mantine 0.57.0: MPL-2.0
- @blocknote/react 0.57.0: MPL-2.0
- @braintree/sanitize-url 7.1.2: MIT
- @chevrotain/cst-dts-gen 13.2.0: Apache-2.0
- @chevrotain/gast 13.2.0: Apache-2.0
- @chevrotain/regexp-to-ast 13.2.0: Apache-2.0
- @chevrotain/types 13.2.0: Apache-2.0
- @chevrotain/utils 13.2.0: Apache-2.0
- @electron-internal/extract-zip 1.0.11: MIT
- @electron/asar 3.4.1: MIT
- @electron/fuses 1.8.0: MIT
- @electron/get 5.1.1: MIT
- @electron/notarize 2.5.0: MIT
- @electron/osx-sign 1.3.3: BSD-2-Clause
- @electron/rebuild 4.2.1: MIT
- @electron/universal 2.0.3: MIT
- @electron/windows-sign 1.2.2: BSD-2-Clause
- @esbuild/darwin-arm64 0.28.2: MIT
- @floating-ui/core 1.8.0: MIT
- @floating-ui/dom 1.8.0: MIT
- @floating-ui/react 0.27.20: MIT
- @floating-ui/react-dom 2.1.9: MIT
- @floating-ui/utils 0.2.12: MIT
- @fontsource-variable/archivo 5.3.1: OFL-1.1
- @fontsource-variable/inter 5.3.0: OFL-1.1
- @fontsource-variable/mona-sans 6.0.2: OFL-1.1
- @fontsource-variable/montserrat 6.0.0: OFL-1.1
- @fontsource/anton 6.0.0: OFL-1.1
- @fontsource/bangers 6.0.0: OFL-1.1
- @fontsource/luckiest-guy 6.0.0: Apache-2.0
- @handlewithcare/prosemirror-inputrules 0.1.4: MIT
- @iconify/types 2.0.0: MIT
- @iconify/utils 3.1.8: MIT
- @isaacs/fs-minipass 4.0.1: ISC
- @jridgewell/gen-mapping 0.3.13: MIT
- @jridgewell/remapping 2.3.5: MIT
- @jridgewell/resolve-uri 3.1.2: MIT
- @jridgewell/sourcemap-codec 1.6.0: MIT
- @jridgewell/trace-mapping 0.3.31: MIT
- @malept/cross-spawn-promise 2.0.0: Apache-2.0
- @malept/flatpak-bundler 0.4.0: MIT
- @mantine/core 9.7.5: MIT
- @mantine/hooks 9.7.5: MIT
- @mediapipe/tasks-vision 1.2.2: Apache-2.0
- @mediapipe/tasks-vision 1.5.0: Apache-2.0
- @mermaid-js/parser 2.0.1: MIT
- @noble/hashes 1.8.2: MIT
- @peculiar/asn1-schema 2.11.1: MIT
- @peculiar/json-schema 1.1.12: MIT
- @peculiar/utils 2.0.3: MIT
- @peculiar/webcrypto 1.7.2: MIT
- @protobufjs/aspromise 1.1.2: BSD-3-Clause
- @protobufjs/base64 1.1.2: BSD-3-Clause
- @protobufjs/codegen 2.0.5: BSD-3-Clause
- @protobufjs/eventemitter 1.1.1: BSD-3-Clause
- @protobufjs/fetch 1.1.1: BSD-3-Clause
- @protobufjs/float 1.0.2: BSD-3-Clause
- @protobufjs/path 1.1.2: BSD-3-Clause
- @protobufjs/pool 1.1.0: BSD-3-Clause
- @protobufjs/utf8 1.1.2: BSD-3-Clause
- @rolldown/pluginutils 1.0.0-rc.3: MIT
- @rollup/rollup-darwin-arm64 4.71.1: MIT
- @shiguredo/rnnoise-wasm 2025.1.5: Apache-2.0
- @shikijs/core 4.6.0: MIT
- @shikijs/engine-javascript 4.6.0: MIT
- @shikijs/engine-oniguruma 4.6.0: MIT
- @shikijs/langs 4.6.0: MIT
- @shikijs/langs-precompiled 4.6.0: MIT
- @shikijs/primitive 4.6.0: MIT
- @shikijs/themes 4.6.0: MIT
- @shikijs/types 4.6.0: MIT
- @shikijs/vscode-textmate 10.1.0: MIT
- @sindresorhus/is 4.6.0: MIT
- @szmarczak/http-timer 4.0.6: MIT
- @tailwindcss/node 4.3.3: MIT
- @tailwindcss/oxide 4.3.3: MIT
- @tailwindcss/oxide-darwin-arm64 4.3.3: MIT
- @tailwindcss/vite 4.3.3: MIT
- @tiptap/core 3.32.0: MIT
- @tiptap/extension-blockquote 3.32.0: MIT
- @tiptap/extension-bold 3.32.0: MIT
- @tiptap/extension-bubble-menu 3.32.0: MIT
- @tiptap/extension-bullet-list 3.32.0: MIT
- @tiptap/extension-code 3.32.0: MIT
- @tiptap/extension-code-block 3.32.0: MIT
- @tiptap/extension-document 3.32.0: MIT
- @tiptap/extension-dropcursor 3.32.0: MIT
- @tiptap/extension-floating-menu 3.32.0: MIT
- @tiptap/extension-gapcursor 3.32.0: MIT
- @tiptap/extension-hard-break 3.32.0: MIT
- @tiptap/extension-heading 3.32.0: MIT
- @tiptap/extension-horizontal-rule 3.32.0: MIT
- @tiptap/extension-italic 3.32.0: MIT
- @tiptap/extension-link 3.32.0: MIT
- @tiptap/extension-list 3.32.0: MIT
- @tiptap/extension-list-item 3.32.0: MIT
- @tiptap/extension-list-keymap 3.32.0: MIT
- @tiptap/extension-ordered-list 3.32.0: MIT
- @tiptap/extension-paragraph 3.32.0: MIT
- @tiptap/extension-strike 3.32.0: MIT
- @tiptap/extension-table 3.32.0: MIT
- @tiptap/extension-text 3.32.0: MIT
- @tiptap/extension-text-align 3.32.0: MIT
- @tiptap/extension-underline 3.32.0: MIT
- @tiptap/extensions 3.32.0: MIT
- @tiptap/markdown 3.32.0: MIT
- @tiptap/pm 3.32.0: MIT
- @tiptap/react 3.32.0: MIT
- @tiptap/starter-kit 3.32.0: MIT
- @types/babel__core 7.20.5: MIT
- @types/babel__generator 7.27.0: MIT
- @types/babel__template 7.4.4: MIT
- @types/babel__traverse 7.28.0: MIT
- @types/cacheable-request 6.0.3: MIT
- @types/d3 7.4.3: MIT
- @types/d3-array 3.2.2: MIT
- @types/d3-axis 3.0.6: MIT
- @types/d3-brush 3.0.6: MIT
- @types/d3-chord 3.0.6: MIT
- @types/d3-color 3.1.3: MIT
- @types/d3-contour 3.0.6: MIT
- @types/d3-delaunay 6.0.4: MIT
- @types/d3-dispatch 3.0.7: MIT
- @types/d3-drag 3.0.7: MIT
- @types/d3-dsv 3.0.7: MIT
- @types/d3-ease 3.0.2: MIT
- @types/d3-fetch 3.0.7: MIT
- @types/d3-force 3.0.10: MIT
- @types/d3-format 3.0.4: MIT
- @types/d3-geo 3.1.1: MIT
- @types/d3-hierarchy 3.1.7: MIT
- @types/d3-interpolate 3.0.4: MIT
- @types/d3-path 3.1.1: MIT
- @types/d3-polygon 3.0.2: MIT
- @types/d3-quadtree 3.0.6: MIT
- @types/d3-random 3.0.4: MIT
- @types/d3-scale 4.0.9: MIT
- @types/d3-scale-chromatic 3.1.0: MIT
- @types/d3-selection 3.0.12: MIT
- @types/d3-shape 3.2.0: MIT
- @types/d3-time 3.0.4: MIT
- @types/d3-time-format 4.0.3: MIT
- @types/d3-timer 3.0.2: MIT
- @types/d3-transition 3.0.9: MIT
- @types/d3-zoom 3.0.9: MIT
- @types/debug 4.1.13: MIT
- @types/estree 1.0.11: MIT
- @types/fs-extra 9.0.13: MIT
- @types/geojson 7946.0.16: MIT
- @types/hast 3.0.5: MIT
- @types/http-cache-semantics 4.2.0: MIT
- @types/keyv 3.1.4: MIT
- @types/mdast 4.0.4: MIT
- @types/ms 2.1.0: MIT
- @types/node 22.20.5: MIT
- @types/node 24.19.5: MIT
- @types/node 26.6.12: MIT
- @types/react 19.3.0: MIT
- @types/react-dom 19.3.0: MIT
- @types/responselike 1.0.3: MIT
- @types/trusted-types 2.0.7: MIT
- @types/unist 3.0.3: MIT
- @types/use-sync-external-store 0.0.6: MIT
- @types/use-sync-external-store 1.5.0: MIT
- @ungap/structured-clone 1.4.0: ISC
- @upsetjs/venn.js 2.0.0: MIT
- @vitejs/plugin-react 5.2.0: MIT
- @xmldom/xmldom 0.8.15: MIT
- @xyflow/react 12.12.0: MIT
- @xyflow/system 0.0.83: MIT
- abbrev 4.0.0: ISC
- agent-base 7.1.4: MIT
- ajv 8.20.0: MIT
- ansi-regex 5.0.1: MIT
- ansi-styles 4.3.0: MIT
- app-builder-lib 26.18.0: MIT
- argparse 1.0.10: MIT
- argparse 2.0.1: Python-2.0
- asn1js 3.1.0: BSD-3-Clause
- async 3.2.6: MIT
- async-exit-hook 2.0.1: MIT
- asynckit 0.4.0: MIT
- at-least-node 1.0.0: ISC
- aws4 1.13.2: MIT
- balanced-match 4.0.4: MIT
- base64-js 1.5.1: MIT
- baseline-browser-mapping 2.11.28: Apache-2.0
- bluebird 3.7.2: MIT
- boolean 3.2.0: MIT
- brace-expansion 5.1.6: MIT
- browserslist 4.29.3: MIT
- buffer-from 1.1.2: MIT
- builder-util 26.16.0: MIT
- builder-util-runtime 9.7.0: MIT
- bytestreamjs 2.0.1: BSD-3-Clause
- cacheable-lookup 5.0.4: MIT
- cacheable-request 7.0.4: MIT
- call-bind-apply-helpers 1.0.2: MIT
- caniuse-lite 1.0.30001815: CC-BY-4.0
- ccount 2.0.1: MIT
- chalk 4.1.2: MIT
- character-entities-html4 2.1.0: MIT
- character-entities-legacy 3.0.0: MIT
- chevrotain 13.2.0: Apache-2.0
- chownr 3.0.0: BlueOak-1.0.0
- chromium-pickle-js 0.2.0: MIT
- ci-info 4.5.0: MIT
- classcat 5.0.5: MIT
- cliui 8.0.1: ISC
- clone-response 1.0.3: MIT
- clsx 2.1.1: MIT
- color-convert 2.0.1: MIT
- color-name 1.1.4: MIT
- combined-stream 1.0.8: MIT
- comma-separated-tokens 2.0.3: MIT
- commander 15.1.0: MIT
- commander 5.1.0: MIT
- commander 7.2.0: MIT
- compare-version 0.1.2: MIT
- concat-map 0.0.1: MIT
- convert-source-map 2.0.0: MIT
- core-util-is 1.0.3: MIT
- cose-base 1.0.3: MIT
- cose-base 2.2.0: MIT
- cross-dirname 0.1.0: MIT
- cross-spawn 7.1.2: MIT
- csstype 3.2.3: MIT
- cytoscape 3.35.0: MIT
- cytoscape-cose-bilkent 4.1.0: MIT
- cytoscape-fcose 2.2.0: MIT
- d3 7.9.2: ISC
- d3-array 2.12.1: BSD-3-Clause
- d3-array 3.2.5: ISC
- d3-axis 3.0.1: ISC
- d3-brush 3.0.1: ISC
- d3-chord 3.0.2: ISC
- d3-color 3.1.0: ISC
- d3-color 3.1.1: ISC
- d3-contour 4.0.3: ISC
- d3-delaunay 6.0.6: ISC
- d3-dispatch 3.0.1: ISC
- d3-dispatch 3.0.2: ISC
- d3-drag 3.0.0: ISC
- d3-drag 3.0.1: ISC
- d3-dsv 3.0.2: ISC
- d3-ease 3.0.1: BSD-3-Clause
- d3-ease 3.0.2: BSD-3-Clause
- d3-fetch 3.0.2: ISC
- d3-force 3.0.1: ISC
- d3-format 3.1.3: ISC
- d3-geo 3.1.2: ISC
- d3-hierarchy 3.1.3: ISC
- d3-interpolate 3.0.1: ISC
- d3-interpolate 3.0.2: ISC
- d3-path 1.0.9: BSD-3-Clause
- d3-path 3.1.1: ISC
- d3-polygon 3.0.2: ISC
- d3-quadtree 3.0.2: ISC
- d3-random 3.0.2: ISC
- d3-sankey 0.12.3: BSD-3-Clause
- d3-scale 4.0.3: ISC
- d3-scale-chromatic 3.1.1: ISC
- d3-selection 3.0.0: ISC
- d3-selection 3.0.1: ISC
- d3-shape 1.3.7: BSD-3-Clause
- d3-shape 3.2.1: ISC
- d3-time 3.1.1: ISC
- d3-time-format 4.1.1: ISC
- d3-timer 3.0.1: ISC
- d3-timer 3.0.2: ISC
- d3-transition 3.0.1: ISC
- d3-transition 3.0.2: ISC
- d3-zoom 3.0.0: ISC
- d3-zoom 3.0.1: ISC
- dagre-d3-es 7.0.14: MIT
- dayjs 1.11.23: MIT
- debug 4.4.3: MIT
- decompress-response 6.0.0: MIT
- defer-to-connect 2.0.1: MIT
- define-data-property 1.1.4: MIT
- define-properties 1.2.1: MIT
- delaunator 5.1.0: ISC
- delayed-stream 1.0.0: MIT
- dequal 2.0.3: MIT
- detect-libc 2.1.2: Apache-2.0
- detect-node 2.1.0: MIT
- detect-node-es 1.1.0: MIT
- devlop 1.1.0: MIT
- dingbat-to-unicode 1.0.2: BSD-2-Clause
- dir-compare 4.2.0: MIT
- dmg-builder 26.18.0: MIT
- dompurify 3.5.1: (MPL-2.0 OR Apache-2.0)
- dotenv 16.6.1: BSD-2-Clause
- dotenv-expand 11.0.7: BSD-2-Clause
- duck 0.1.12: BSD
- dunder-proto 1.0.1: MIT
- duplexer2 0.1.4: BSD-3-Clause
- ejs 3.1.10: Apache-2.0
- electron 45.8.2: MIT
- electron-builder 26.18.0: MIT
- electron-builder-squirrel-windows 26.18.0: MIT
- electron-publish 26.18.0: MIT
- electron-to-chromium 1.5.452: ISC
- electron-updater 6.8.11: MIT
- electron-winstaller 5.4.0: MIT
- elkjs 0.12.2: EPL-2.0 OR GPL-3.0-or-later
- emoji-regex 8.0.0: MIT
- end-of-stream 1.4.5: MIT
- enhanced-resolve 5.26.0: MIT
- env-paths 3.0.0: MIT
- err-code 2.0.3: MIT
- es-define-property 1.0.1: MIT
- es-errors 1.3.0: MIT
- es-object-atoms 1.1.2: MIT
- es-set-tostringtag 2.1.0: MIT
- es-toolkit 1.53.2: MIT
- es6-error 4.1.1: MIT
- esbuild 0.28.2: MIT
- escalade 3.2.0: MIT
- escape-string-regexp 4.0.0: MIT
- exponential-backoff 3.1.3: Apache-2.0
- fast-deep-equal 3.1.3: MIT
- fast-equals 5.4.5: MIT
- fast-uri 3.1.9: BSD-3-Clause
- fdir 6.5.0: MIT
- fflate 0.8.3: MIT
- filelist 1.0.6: Apache-2.0
- flatbuffers 25.9.23: Apache-2.0
- form-data 4.0.7: MIT
- frimousse 0.4.0: MIT
- fs-extra 10.1.0: MIT
- fs.realpath 1.0.0: ISC
- fsevents 2.3.3: MIT
- function-bind 1.1.2: MIT
- gemoji 8.1.0: MIT
- gensync 1.0.0-beta.2: MIT
- get-caller-file 2.0.5: ISC
- get-intrinsic 1.3.0: MIT
- get-nonce 1.0.1: MIT
- get-proto 1.0.1: MIT
- get-stream 5.2.0: MIT
- github-slugger 2.0.0: ISC
- glob 7.2.3: ISC
- global-agent 3.0.0: BSD-3-Clause
- globalthis 1.0.4: MIT
- gopd 1.2.0: MIT
- got 11.8.6: MIT
- graceful-fs 4.2.11: ISC
- graceful-fs 4.2.12: BlueOak-1.0.0
- guid-typescript 1.0.9: ISC
- hachure-fill 0.5.2: MIT
- has-flag 4.0.0: MIT
- has-property-descriptors 1.0.2: MIT
- has-symbols 1.1.0: MIT
- has-tostringtag 1.0.2: MIT
- hasown 2.0.4: MIT
- hast-util-to-html 9.0.7: MIT
- hast-util-whitespace 3.0.0: MIT
- highlight.js 11.12.0: BSD-3-Clause
- hls.js 1.7.4: Apache-2.0
- hls.js 1.7.5: Apache-2.0
- hosted-git-info 4.1.0: ISC
- html-void-elements 3.0.0: MIT
- http-cache-semantics 4.3.0: BSD-2-Clause
- http-proxy-agent 7.0.2: MIT
- http2-wrapper 1.0.3: MIT
- https-proxy-agent 7.0.6: MIT
- iconv-lite 0.6.3: MIT
- immediate 3.0.6: MIT
- import-meta-resolve 4.2.0: MIT
- inflight 1.0.6: ISC
- inherits 2.0.4: ISC
- internmap 1.0.1: ISC
- internmap 2.0.3: ISC
- is-fullwidth-code-point 3.0.0: MIT
- isarray 1.0.0: MIT
- isbinaryfile 5.0.7: MIT
- isexe 3.1.5: BlueOak-1.0.0
- isomorphic.js 0.2.5: MIT
- jake 10.9.4: Apache-2.0
- jiti 2.7.0: MIT
- js-tokens 4.0.0: MIT
- js-yaml 4.3.3: MIT
- jsesc 3.1.0: MIT
- json-buffer 3.0.1: MIT
- json-schema-traverse 1.0.0: MIT
- json-stringify-safe 5.0.1: ISC
- json5 2.2.3: MIT
- jsonfile 6.2.1: MIT
- jszip 3.10.2: (MIT OR GPL-3.0-or-later)
- katex 0.18.10: MIT
- keyv 4.5.4: MIT
- khroma 2.1.0: see its package
- layout-base 1.0.2: MIT
- layout-base 2.0.1: MIT
- lazy-val 1.0.5: MIT
- lib0 0.2.121: MIT
- lib0 1.0.0-rc.36: MIT
- lie 3.3.0: MIT
- lightningcss 1.32.0: MPL-2.0
- lightningcss-darwin-arm64 1.32.0: MPL-2.0
- linkifyjs 4.4.0: MIT
- lodash 4.18.1: MIT
- lodash-es 4.18.1: MIT
- lodash.escaperegexp 4.1.2: MIT
- lodash.isequal 4.5.0: MIT
- long 5.3.2: Apache-2.0
- lop 0.4.2: BSD-2-Clause
- lowercase-keys 2.0.0: MIT
- lru-cache 5.1.1: ISC
- lru-cache 6.0.0: ISC
- lucide-react 0.469.0: ISC
- lucide-react 1.96.0: ISC
- magic-string 0.30.21: MIT
- mammoth 1.13.0: BSD-2-Clause
- marked 16.4.2: MIT
- marked 17.0.6: MIT
- marked-alert 2.1.2: MIT
- marked-emoji 3.0.0: MIT
- marked-footnote 1.4.0: MIT
- marked-gfm-heading-id 4.1.5: MIT
- marked-katex-extension 5.1.13: MIT
- matcher 3.0.0: MIT
- math-intrinsics 1.1.0: MIT
- mdast-util-to-hast 13.2.2: MIT
- mermaid 12.4.1: MIT
- micromark-util-character 2.1.1: MIT
- micromark-util-encode 2.0.1: MIT
- micromark-util-sanitize-uri 2.0.1: MIT
- micromark-util-symbol 2.0.1: MIT
- micromark-util-types 2.0.3: MIT
- mime 2.6.0: MIT
- mime-db 1.52.0: MIT
- mime-types 2.1.35: MIT
- mimic-response 1.0.1: MIT
- minimatch 10.2.6: BlueOak-1.0.0
- minimist 1.2.8: MIT
- minipass 7.1.3: BlueOak-1.0.0
- minizlib 3.1.0: MIT
- mkdirp 0.5.6: MIT
- ms 2.1.3: MIT
- nanoid 3.3.20: MIT
- node-abi 4.45.0: MIT
- node-api-version 0.2.1: MIT
- node-gyp 12.4.0: MIT
- node-int64 0.4.0: MIT
- node-releases 2.0.58: MIT
- nopt 9.0.0: ISC
- normalize-url 6.1.0: MIT
- object-keys 1.1.1: MIT
- once 1.4.0: ISC
- oniguruma-parser 0.12.2: MIT
- oniguruma-to-es 4.3.6: MIT
- onnxruntime-common 1.31.1: MIT
- onnxruntime-web 1.31.1: MIT
- openfilm 0.6.3: MIT
- option 0.2.4: BSD-2-Clause
- orderedmap 2.1.1: MIT
- p-cancelable 2.1.1: MIT
- p-limit 3.1.0: MIT
- package-manager-detector 1.10.0: MIT
- pako 1.0.11: (MIT AND Zlib)
- path-data-parser 0.1.0: MIT
- path-is-absolute 1.0.1: MIT
- path-key 3.1.1: MIT
- pe-library 0.4.1: MIT
- picocolors 1.1.1: ISC
- picomatch 4.0.7: MIT
- pkijs 3.4.3: BSD-3-Clause
- platform 1.3.6: MIT
- playwright-core 1.64.1: Apache-2.0
- playwright-core 1.66.1: Apache-2.0
- plist 3.1.0: MIT
- points-on-curve 0.2.0: MIT
- points-on-path 0.2.1: MIT
- postcss 8.5.35: MIT
- postject 1.0.0-alpha.6: MIT
- proc-log 6.1.0: ISC
- process-nextick-args 2.0.1: MIT
- progress 2.0.3: MIT
- promise-retry 2.0.1: MIT
- proper-lockfile 4.1.2: MIT
- property-information 7.2.0: MIT
- prosemirror-changeset 2.4.6: MIT
- prosemirror-commands 1.7.2: MIT
- prosemirror-dropcursor 1.8.4: MIT
- prosemirror-gapcursor 1.4.1: MIT
- prosemirror-highlight 0.15.3: MIT
- prosemirror-history 1.5.1: MIT
- prosemirror-inputrules 1.6.0: MIT
- prosemirror-keymap 1.2.3: MIT
- prosemirror-model 1.25.13: MIT
- prosemirror-schema-list 1.6.0: MIT
- prosemirror-state 1.4.4: MIT
- prosemirror-tables 1.8.5: MIT
- prosemirror-transform 1.12.5: MIT
- prosemirror-view 1.42.9: MIT
- protobufjs 7.6.6: BSD-3-Clause
- pump 3.0.4: MIT
- pvtsutils 1.3.6: MIT
- pvutils 1.2.0: MIT
- quick-lru 5.1.1: MIT
- react 19.3.0: MIT
- react 19.3.1: MIT
- react-dom 19.3.0: MIT
- react-dom 19.3.1: MIT
- react-number-format 5.4.5: MIT
- react-refresh 0.18.0: MIT
- react-remove-scroll 2.7.2: MIT
- react-remove-scroll-bar 2.3.8: MIT
- react-style-singleton 2.2.3: MIT
- read-binary-file-arch 1.0.6: MIT
- readable-stream 2.3.8: MIT
- regex 6.1.0: MIT
- regex-recursion 6.0.2: MIT
- regex-utilities 2.3.0: MIT
- require-directory 2.1.1: MIT
- require-from-string 2.0.2: MIT
- resedit 1.7.2: MIT
- resolve-alpn 1.2.1: MIT
- responselike 2.0.1: MIT
- retry 0.12.0: MIT
- rimraf 2.6.3: ISC
- roarr 2.15.4: BSD-3-Clause
- robust-predicates 3.0.3: Unlicense
- rollup 4.71.1: MIT
- rope-sequence 1.3.4: MIT
- roughjs 4.6.6: MIT
- rw 1.3.3: BSD-3-Clause
- safe-buffer 5.1.2: MIT
- safer-buffer 2.1.2: MIT
- sanitize-filename 1.6.5: WTFPL OR ISC
- sax 1.6.1: BlueOak-1.0.0
- sax 1.8.1: BlueOak-1.0.0
- scheduler 0.28.0: MIT
- semver 6.3.2: ISC
- semver 7.8.6: ISC
- semver-compare 1.0.0: MIT
- serialize-error 7.0.1: MIT
- setimmediate 1.0.5: MIT
- shebang-command 2.0.0: MIT
- shebang-regex 3.0.0: MIT
- sherpa-onnx-darwin-arm64 2.0.4: Apache-2.0
- sherpa-onnx-node 2.0.4: Apache-2.0
- shiki 4.6.0: MIT
- signal-exit 3.0.7: ISC
- simple-update-notifier 2.0.0: MIT
- source-map 0.6.1: BSD-3-Clause
- source-map-js 1.2.2: BSD-3-Clause
- source-map-js 1.3.0: BSD-3-Clause
- source-map-support 0.5.21: MIT
- space-separated-tokens 2.0.2: MIT
- sprintf-js 1.0.3: BSD-3-Clause
- sprintf-js 1.1.3: BSD-3-Clause
- stat-mode 1.0.0: MIT
- string-width 4.2.3: MIT
- string_decoder 1.1.1: MIT
- stringify-entities 4.0.5: MIT
- strip-ansi 6.0.1: MIT
- stylis 4.4.0: MIT
- sumchecker 3.0.1: Apache-2.0
- supports-color 7.2.0: MIT
- tabbable 6.5.0: MIT
- tagged-tag 1.0.0: MIT
- tailwindcss 4.3.3: MIT
- tapable 2.3.3: MIT
- tar 7.5.24: BlueOak-1.0.0
- temp 0.9.4: MIT
- temp-file 3.4.0: MIT
- tiny-async-pool 1.3.0: MIT
- tiny-typed-emitter 2.1.0: MIT
- tinyexec 1.5.1: MIT
- tinyglobby 0.2.17: MIT
- tmp 0.2.7: MIT
- tmp-promise 3.0.3: MIT
- trim-lines 3.0.1: MIT
- truncate-utf8-bytes 1.0.2: WTFPL
- ts-dedent 2.3.0: MIT
- tslib 2.8.1: 0BSD
- tslib 2.9.1: 0BSD
- tsx 4.23.15: MIT
- type-fest 0.13.1: (MIT OR CC0-1.0)
- type-fest 5.10.0: (MIT OR CC0-1.0)
- typescript 5.9.3: Apache-2.0
- underscore 1.13.8: MIT
- undici 7.30.5: MIT
- undici-types 6.21.0: MIT
- undici-types 7.24.6: MIT
- undici-types 8.9.0: MIT
- unist-util-is 6.0.1: MIT
- unist-util-position 5.0.0: MIT
- unist-util-stringify-position 4.0.0: MIT
- unist-util-visit 5.2.0: MIT
- unist-util-visit-parents 6.1.0: MIT
- universalify 2.0.1: MIT
- unzipper 0.12.5: MIT
- update-browserslist-db 1.3.4: MIT
- use-callback-ref 1.3.3: MIT
- use-sidecar 1.1.3: MIT
- use-sync-external-store 1.6.0: MIT
- use-sync-external-store 1.7.0: MIT
- utf8-byte-length 1.0.5: (WTFPL OR MIT)
- util-deprecate 1.0.2: MIT
- vfile 6.0.3: MIT
- vfile-message 4.0.4: MIT
- vite 7.3.8: MIT
- w3c-keyname 2.2.8: MIT
- webcrypto-core 1.9.2: MIT
- which 5.0.0: ISC
- wrap-ansi 7.0.0: MIT
- wrappy 1.0.2: ISC
- xmlbuilder 10.1.1: MIT
- xmlbuilder 15.1.1: MIT
- y18n 5.0.8: ISC
- yallist 3.1.1: ISC
- yallist 4.0.0: ISC
- yaml 2.9.0: ISC
- yargs 17.7.3: MIT
- yargs-parser 21.1.1: ISC
- yjs 13.6.33: MIT
- yocto-queue 0.1.0: MIT
- zod 4.6.6: MIT
- zustand 4.5.7: MIT
- zwitch 2.0.4: MIT
