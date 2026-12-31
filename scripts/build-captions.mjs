// Puts the caption styles, their drawing and their picker into the Editor, as one file it can load in Node and in its pages.
//   node scripts/build-captions.mjs         (build-editor.mjs runs it; test/caption-styles.test.js fails when it was forgotten)
import { build } from 'esbuild';
import { writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
const at = (p) => fileURLToPath(new URL(`../${p}`, import.meta.url));
export const OUT = 'editor/plugins/film/lib/bt-captions.mjs';
export async function captionsFile() {
  const names = Object.keys(createRequire(import.meta.url)('../src/main/caption-presets.js'));
  const r = await build({ stdin: { contents: `import P from './src/main/caption-presets.js';\nexport const { ${names.join(', ')} } = P;\nexport * from './src/ui/caption-draw.js';\nexport * from './src/ui/caption-grid.js';`, resolveDir: at('.') }, bundle: true, write: false, format: 'esm', target: 'chrome130', legalComments: 'none', charset: 'utf8' });
  return `// Made by scripts/build-captions.mjs from src/main/caption-presets.js, src/ui/caption-draw.js and src/ui/caption-grid.js. Change those.\n${r.outputFiles[0].text}`;
}
if (process.argv[1] === fileURLToPath(import.meta.url)) writeFileSync(at(OUT), await captionsFile());
