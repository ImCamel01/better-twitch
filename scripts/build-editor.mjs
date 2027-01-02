// Builds the Clip Editor (editor/) into editor/runtime/, which the packaged app carries in Resources/editor.
//   node scripts/build-editor.mjs        (needs: cd editor && npx pnpm@9.15.9 install --ignore-scripts)
import { cpSync, mkdirSync, rmSync, readFileSync, writeFileSync, existsSync, readdirSync } from 'node:fs';
import { execFile, execSync } from 'node:child_process';
import { promisify } from 'node:util';
import { createRequire } from 'node:module';
import path from 'node:path';
// The plugins import the package by name, so it sits in runtime/node_modules like any installed package.
const pkg = 'editor/packages/openfilm', runtime = 'editor/runtime', out = `${runtime}/node_modules/openfilm`;
if (!existsSync('editor/node_modules')) execSync('npx -y pnpm@9.15.9 install --ignore-scripts --frozen-lockfile', { cwd: 'editor', stdio: 'inherit' });
// The caption styles are the app's own, put into the editor.
execSync('node scripts/build-captions.mjs');
execSync('npx -y pnpm@9.15.9 build:ui', { cwd: pkg, stdio: ['ignore', 'ignore', 'inherit'], env: { ...process.env, NODE_OPTIONS: '--max-old-space-size=6144' } });
const full = JSON.parse(readFileSync(`${pkg}/package.json`));
const deps = JSON.stringify({ private: true, dependencies: full.dependencies });
if (!existsSync(`${runtime}/node_modules/playwright-core`) || !existsSync(`${runtime}/node_modules/onnxruntime-web`) || readFileSync(`${runtime}/package.json`, 'utf8') !== deps) {
  mkdirSync(runtime, { recursive: true }); writeFileSync(`${runtime}/package.json`, deps);
  execSync('npm install --omit=dev --ignore-scripts --no-audit --no-fund', { cwd: runtime, stdio: 'inherit' });
}
// The picture models' engine comes in many builds; the editor serves only the ones named in vision-assets.mjs.
const ort = `${runtime}/node_modules/onnxruntime-web`, main = JSON.parse(readFileSync(`${ort}/package.json`)), used = readFileSync(`${pkg}/src/vision-assets.mjs`, 'utf8');
const resolved = createRequire(path.resolve(ort, '../x.js')).resolve('onnxruntime-web');
for (const f of readdirSync(`${ort}/dist`)) if (!used.includes(`'${f}'`) && f !== path.basename(resolved) && f !== path.basename(main.main)) rmSync(`${ort}/dist/${f}`);
rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
const flat = (f) => f.replaceAll('\\', '/'); // Windows
const skip = (f, from = flat(f)) => !/(^|\/)(node_modules|test|scripts|fixtures|skills)$|\.test\.[cm]?[jt]sx?$|\.tsx?$|\.(exe|mp4|jpg)$/.test(from) || /\/library\/|\/src\/[^/]+\.ts$/.test(from);
for (const d of ['bin', 'src', 'studio/server', 'studio/client.mjs', 'studio/plugin-command.mjs', 'studio/ui/dist', 'library', 'product.json', 'openfilm.schema.json', 'SYSTEM_PROMPT.md']) {
  if (existsSync(`${pkg}/${d}`)) cpSync(`${pkg}/${d}`, `${out}/${d}`, { recursive: true, filter: d.includes('dist') || d === 'library' ? undefined : skip });
}
// Every editor and every service a person can add their own key for. The rest only give openfilm's own chat more tools.
const editors = ['cut', 'film', 'media', 'canvas', 'avatar', 'screening', 'sound'];
const service = (p) => { try { return !!JSON.parse(readFileSync(`editor/plugins/${p}/plugin.json`)).extensions['dev.openfilm'].service; } catch { return false; } };
for (const p of [...editors, ...readdirSync('editor/plugins').filter(service)]) cpSync(`editor/plugins/${p}`, `${out}/plugins/${p}`, { recursive: true, filter: (f) => !/(^|\/)(node_modules|test|scripts)$|\.test\.[cm]?[jt]sx?$/.test(flat(f)) });
cpSync('editor/LICENSE', `${out}/LICENSE`);
cpSync(`${pkg}/THIRD_PARTY_NOTICES.md`, `${out}/THIRD_PARTY_NOTICES.md`); cpSync(`${pkg}/licenses`, `${out}/licenses`, { recursive: true });
// The Mac's own helpers (the one that puts a video together on the graphics chip) are made here: a Mac without Apple's developer
// tools cannot make them itself, and would export the slow way.
if (process.platform === 'darwin') {
  const { swiftHelpers } = await import('../editor/packages/openfilm/src/macos-helpers.mjs'), run = promisify(execFile);
  await Promise.all(['arm64', 'x64'].filter((arch) => existsSync(`bin/mac-${arch}`)).flatMap((arch) => swiftHelpers(arch).map(async (h) => {
    const dir = path.resolve(out, 'src/helpers', arch); mkdirSync(dir, { recursive: true });
    await run('/usr/bin/xcrun', h.args(path.join(dir, h.name)));
  })));
}
const keep = { name: full.name, version: full.version, license: full.license, type: 'module', bin: full.bin, exports: full.exports };
writeFileSync(`${out}/package.json`, JSON.stringify(keep, null, 1));
// Free (CC0) effects, transitions, filters, stickers, sounds, music and templates, served to the editor from this computer.
const mirrored = 'editor/library-mirror/community/v1/catalog.json';
if (!existsSync(mirrored) || !JSON.parse(readFileSync(mirrored)).packs.some((p) => p.id === 'footage')) execSync('node scripts/fetch-editor-assets.mjs && node scripts/brighten-posters.mjs', { stdio: 'inherit' });
execSync('node scripts/own-filters.mjs', { stdio: 'inherit' });
rmSync(`${runtime}/library-mirror`, { recursive: true, force: true });
cpSync('editor/library-mirror', `${runtime}/library-mirror`, { recursive: true });
// Sample recordings of paid voice-over services: not ours to hand out.
for (const f of ['library/pairs', 'library/voices']) rmSync(`${out}/${f}`, { recursive: true, force: true });
