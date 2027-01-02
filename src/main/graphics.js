// Motion graphics: pages made by the AI, drawn to see-through videos by HyperFrames (heygen-com/hyperframes, Apache-2.0).
// HyperFrames isn't in the app. Its packages come straight from npm the first time a graphic is made, each checked against the
// sum in graphics-lock.json, and no install script of theirs is run. It uses the browser and the ffmpeg this app has already.
// GSAP, which comes inside it, is thrown away: its license doesn't allow use in an app like this one. So is its own editor.
const fs = require('fs');
const fsp = fs.promises;
const path = require('path');
const crypto = require('crypto');
const { Readable } = require('stream');
const { tools, run } = require('./tools');
const { Model } = require('./model');
const { flashes } = require('./graphics-flash');

const VERSION = '0.10.85';
const NPM = process.env.BT_NPM || 'https://registry.npmjs.org/';
const ROOT = path.join(__dirname, '../..');
const DROP = ['dist/vendor/npm', 'dist/studio', 'dist/skills', 'dist/catalog-artifact'];
const FONT_DIR = 'node_modules/openfilm/library/text/text/files/fonts';
const QUIET = new Set(['nested_structure_needs_subcomposition', 'timeline_track_too_dense']); // about HyperFrames' own editor, which isn't used
const SMALL = 96; // how wide the picture is that the flash check looks at

const fits = (list, mine) => !list || (list.some((x) => x[0] !== '!') ? list.includes(mine) : !list.includes(`!${mine}`));
const packages = (os = process.platform, cpu = process.arch) => require('./graphics-lock.json').filter((p) => fits(p.os, os) && fits(p.cpu, cpu));
const sizeOf = () => packages().reduce((sum, p) => sum + p.size, 0);

// What is wrong with a page before it is drawn, or null.
function refused(html) {
  const page = html.replace(/<!--[\s\S]*?-->/g, '');
  if (/\bgsap\b|greensock|TweenMax|ScrollTrigger/i.test(page)) return "GSAP can't be used here, its license doesn't allow it. Set everything from the time in render(t).";
  const far = page.replace(/https?:\/\/www\.w3\.org\/[^\s"'<>)]*/g, '').match(/(?:https?:|wss?:|["'(=]\s*)\/\/[\w.-]+/i);
  if (far) return `Nothing can come from the network (${far[0].replace(/^["'(=]\s*/, '')}). Use the files in lib/ and beside the page.`;
  if (!/data-composition-id=/.test(page)) return 'The page has no root with data-composition-id. Start from the page in the guide.';
  if (!(secsOf(page) >= 0.3)) return "The root's data-duration has to be at least 0.3 seconds.";
  if (secsOf(page) > 60) return 'A graphic can be 60 seconds long at most.';
  return null;
}
const rootTag = (html) => html.match(/<[^>]*\bdata-composition-id=[^>]*>/)?.[0] || '';
const secsOf = (html) => Number(rootTag(html).match(/\bdata-duration=["']?([\d.]+)/)?.[1]);

class Graphics extends Model {
  constructor(core, onState) {
    super({ home: path.join(core.dataDir, 'graphics'), name: `hyperframes-${VERSION}`, url: NPM, needed: ['done.json', 'node_modules/hyperframes/bin/hyperframes.mjs', 'node_modules/animejs/dist/bundles/anime.umd.min.js'], called: 'motion graphics tool' }, onState);
    this.core = core; this.line = Promise.resolve(); this.life = new AbortController();
  }
  // The app is closing.
  close() { this.stop(); this.life.abort(); }
  // Takes the tool off this computer. Graphics made with it stay.
  async remove() { if (this.installing) throw new Error('It is still being downloaded.'); await this.line; await fsp.rm(this.home, { recursive: true, force: true }); this.onState({ state: 'none' }); }
  get size() { return sizeOf(); }
  get runtime() { const built = path.join(process.resourcesPath || '', 'editor'); return process.resourcesPath && fs.existsSync(path.join(built, 'node_modules')) ? built : path.join(ROOT, 'editor/runtime'); }
  state() { return { ready: this.ready, size: this.size, now: this.installing ? this.last : null }; }

  async fetch() {
    const tmp = path.join(this.home, 'new'), list = packages(), total = sizeOf(), { signal } = this.abort = new AbortController();
    const tell = (s) => { this.last = s; this.onState(s); };
    let got = 0, told = 0;
    try {
      await fsp.rm(tmp, { recursive: true, force: true });
      await fsp.mkdir(tmp, { recursive: true });
      tell({ state: 'download', percent: 0, total });
      const todo = [...list], tar = process.platform === 'win32' ? path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'tar.exe') : 'tar';
      const one = async (p, i) => {
        const r = await fetch(NPM + p.url, { signal });
        if (!r.ok) throw new Error(`The ${this.called} couldn't be downloaded (${r.status}).`);
        const parts = [];
        for await (const d of Readable.fromWeb(r.body)) { parts.push(d); got += d.length; if (Date.now() - told > 300) { told = Date.now(); tell({ state: 'download', percent: Math.min(99, (got / total) * 100), total }); } }
        const pack = Buffer.concat(parts);
        if (`sha512-${crypto.createHash('sha512').update(pack).digest('base64')}` !== p.sum) throw new Error(`A part of the ${this.called} isn't the one expected, so it wasn't used.`);
        const file = path.join(tmp, `${i}.tgz`), to = path.join(tmp, 'all/node_modules', p.to);
        await fsp.writeFile(file, pack); await fsp.mkdir(to, { recursive: true });
        await run(tar, ['-xzf', file, '-C', to, '--strip-components', '1'], { signal });
        await fsp.rm(file, { force: true });
      };
      // The first that fails stops the others.
      const work = async () => { while (todo.length) { const p = todo.shift(); await one(p, todo.length); } };
      await Promise.all(Array.from({ length: 8 }, work)).catch((e) => { if (!signal.aborted) { this.broken = e; this.abort.abort(); } throw e; });
      tell({ state: 'unpack', percent: 100 });
      const home = path.join(tmp, 'all/node_modules/hyperframes');
      for (const f of DROP) await fsp.rm(path.join(home, f), { recursive: true, force: true });
      await this.browser(signal);
      await fsp.writeFile(path.join(tmp, 'all/done.json'), JSON.stringify({ version: VERSION }));
      await fsp.rm(this.dir, { recursive: true, force: true });
      await fsp.rename(path.join(tmp, 'all'), this.dir);
      if (!this.ready) throw new Error(`The ${this.called} download wasn't complete. Try again.`);
      for (const old of await fsp.readdir(this.home)) if (/^hyperframes-/.test(old) && old !== this.name) await fsp.rm(path.join(this.home, old), { recursive: true, force: true });
      tell({ state: 'ready' });
    } catch (x) {
      const e = this.broken || x, stopped = signal.aborted && !this.broken; this.broken = null;
      const error = e.message === 'fetch failed' ? new Error(`The ${this.called} couldn't be downloaded. Check your connection.`) : e;
      tell(stopped ? { state: 'none' } : { state: 'failed', error: error.message });
      throw stopped ? new Error('Stopped.') : error;
    } finally { await fsp.rm(tmp, { recursive: true, force: true, maxRetries: 3 }).catch(() => {}); }
  }

  // The browser the Editor draws with. It is there once the Editor was opened; someone who never did gets it here.
  findBrowser() {
    const home = path.join(this.core.dataDir, 'editor-browser');
    const dirs = (d) => { try { return fs.readdirSync(d, { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => path.join(d, e.name)); } catch { return []; } };
    for (const a of dirs(home).filter((d) => /chromium_headless_shell-/.test(d)).sort().reverse()) for (const b of dirs(a)) for (const n of ['chrome-headless-shell', 'chrome-headless-shell.exe', 'headless_shell']) if (fs.existsSync(path.join(b, n))) return path.join(b, n);
    return null;
  }
  async browser(signal) {
    if (this.findBrowser()) return;
    await run(process.execPath, [path.join(this.runtime, 'node_modules/playwright-core/cli.js'), 'install', 'chromium-headless-shell'], { signal, env: { ...process.env, ELECTRON_RUN_AS_NODE: '1', PLAYWRIGHT_BROWSERS_PATH: path.join(this.core.dataDir, 'editor-browser') } });
    if (!this.findBrowser()) throw new Error("The browser that draws graphics couldn't be downloaded. Try again.");
  }

  // One command of HyperFrames: nothing is reported, looked up or updated, and its pages can't reach other computers on the network.
  hyper(args, cwd, signal, okCodes) {
    const env = { ...process.env, ELECTRON_RUN_AS_NODE: '1', DO_NOT_TRACK: '1', HYPERFRAMES_NO_TELEMETRY: '1', HYPERFRAMES_NO_UPDATE_CHECK: '1', HYPERFRAMES_NO_WARM_CHECK: '1', HYPERFRAMES_CONFIG_DIR: path.join(this.home, 'config'),
      HYPERFRAMES_FFMPEG_PATH: tools.ffmpeg, HYPERFRAMES_FFPROBE_PATH: tools.ffprobe, HYPERFRAMES_BROWSER_PATH: this.findBrowser(), PRODUCER_RESTRICT_PAGE_NETWORK: 'true', PATH: [path.dirname(tools.ffmpeg || ''), process.env.PATH].join(path.delimiter) };
    return run(process.execPath, [path.join(this.dir, 'node_modules/hyperframes/bin/hyperframes.mjs'), ...args], { cwd, env, signal: signal ? AbortSignal.any([signal, this.life.signal]) : this.life.signal, okCodes });
  }

  // Draws a page to a see-through video: { secs, notes }. from: its folder. out: the .webm. blink: a flash is meant.
  // What the page's maker has to put right is thrown as { fix: true }.
  draw(o) { const job = this.line.then(() => { o.signal?.throwIfAborted(); return this.drawNow(o); }); this.line = job.catch(() => {}); return job; }
  async drawNow({ from, out, fps = 30, blink = false, signal }) {
    const fix = (m) => Object.assign(new Error(m), { fix: true });
    const html = await fsp.readFile(path.join(from, 'index.html'), 'utf8'), no = refused(html);
    if (no) throw fix(no);
    await this.install();
    return this.core.withTmp(async (tmp) => {
      const dir = path.join(tmp, 'page'), lib = path.join(dir, 'lib');
      await fsp.cp(from, dir, { recursive: true, filter: (f) => !path.basename(f).startsWith('.') });
      await this.fill(lib);
      const part = path.join(tmp, 'out.webm'), rate = Math.min(60, Math.round(fps) || 30), stopped = (e) => { throw signal?.aborted ? new Error('Stopped.') : e; };
      const [checked, drawn] = await Promise.all([
        this.hyper(['check', '--json', '--no-craft', '--no-faces', '--no-contrast', '--safe-zone', 'off'], dir, signal, [0, 1]).catch(stopped),
        this.hyper(['render', '--output', part, '--format', 'webm', '--fps', String(rate), '--quiet'], dir, signal).catch((e) => e),
      ]);
      const { errors, notes } = problems(checked.stdout);
      if (errors.length) throw fix(`The page has mistakes:\n${errors.join('\n')}`);
      if (drawn instanceof Error) stopped(drawn);
      if (!fs.existsSync(part)) throw new Error("The graphic couldn't be drawn.");
      const seen = flashes(await cover(part, signal), rate);
      if (seen.flash.length && !blink) throw fix(seen.flash.join('\n'));
      await fsp.mkdir(path.dirname(out), { recursive: true });
      await fsp.copyFile(part, out);
      return { secs: secsOf(html), notes: [...notes, ...seen.notes] };
    });
  }

  // What every page finds in lib/: anime.js and the app's fonts.
  async fill(lib) {
    const fonts = path.join(this.runtime, FONT_DIR);
    await fsp.rm(lib, { recursive: true, force: true });
    await fsp.mkdir(path.join(lib, 'fonts'), { recursive: true });
    await fsp.copyFile(path.join(this.dir, 'node_modules/animejs/dist/bundles/anime.umd.min.js'), path.join(lib, 'anime.umd.min.js'));
    await fsp.cp(fonts, path.join(lib, 'fonts'), { recursive: true });
    await fsp.copyFile(path.join(fonts, 'bt-fonts.css'), path.join(lib, 'fonts.css'));
  }
}

// What HyperFrames' check found, as lines.
function problems(text) {
  let found; try { found = JSON.parse(text.slice(text.indexOf('{'))); } catch { return { errors: [], notes: [] }; }
  const all = [], dig = (v) => { if (Array.isArray(v)) v.forEach(dig); else if (v && typeof v === 'object') { if (typeof v.severity === 'string' && typeof v.message === 'string') { if (!QUIET.has(v.code)) all.push(v); } else Object.values(v).forEach(dig); } };
  dig(found);
  const line = (x) => `- ${[x.selector, x.message, x.fixHint].filter(Boolean).join(': ')}`.slice(0, 400), of = (s) => [...new Set(all.filter((x) => x.severity === s).map(line))].slice(0, 8);
  return { errors: of('error'), notes: of('warning') };
}

// How much of the picture is covered in each frame. The alpha of a VP9 video is only read by libvpx.
async function cover(file, signal) {
  const raw = `${file}.gray`;
  await run(tools.ffmpeg, ['-hide_banner', '-nostdin', '-y', '-c:v', 'libvpx-vp9', '-i', file, '-vf', `alphaextract,scale=${SMALL}:${SMALL}:flags=area,format=gray`, '-f', 'rawvideo', raw], { signal });
  const b = await fsp.readFile(raw), n = SMALL * SMALL, out = [];
  for (let i = 0; i + n <= b.length; i += n) { let sum = 0; for (let j = 0; j < n; j++) sum += b[i + j]; out.push(sum / n / 255); }
  return out;
}

module.exports = { Graphics, refused, secsOf, packages, problems, cover, VERSION };
