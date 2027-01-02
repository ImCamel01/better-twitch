// @ts-check
/**
 * AI enhance (a clip's `--of-enhance: better | faster`): its picture drawn sharper by a small neural net (Real-ESRGAN's
 * realesr-general-x4v3), on this computer alone. A part of a video is made once into a file of its own, 1080 lines at
 * most, each frame on when it was; the copy a clip plays is then made of that (seekable.mjs), so its colors, its
 * steadying and its speed change without the net running again.
 *
 * A Mac runs it on its AI chip and graphics chip together (macos-enhance.swift); any other computer, and a Mac where
 * that fails, on the graphics chip in a browser out of sight (enhance-page.mjs). Frames that repeat the one before them
 * are not worked out again: a 60-a-second recording of a 24-a-second stream costs what the stream does.
 */
import { execFile, spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { createReadStream, existsSync, mkdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import { createServer } from 'node:http';
import { release, tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { launch, waitForHeadlessInstallation } from './browser.mjs';
import { parseFfprobeJson } from './ffprobe-json.mjs';
import { listenLocal } from './listen-local.mjs';
import { studioHomeDir } from './locations.mjs';
import { macExecutable } from './macos-helpers.mjs';
import { filterScriptOption, kill } from './media-tools.mjs';
import { ticksOf, timesFilter } from './treat.mjs';
import { serveVision } from './vision-assets.mjs';

/** Changed when a clip enhanced the same way would come out otherwise. */
export const ENHANCE_VERSION = 1;
/** How many lines the net sees of a picture, each way: the more, the finer and the slower. */
const LINES = { better: 432, faster: 360 };
/** @typedef {keyof typeof LINES} Enhance */
/** @param {unknown} v @returns {Enhance | null} */
export const enhanceWay = (v) => (v === 'better' || v === 'faster' ? v : null);
const W = 1920, H = 1080, SIZE = W * H * 4;
const here = (/** @type {string} */ name) => fileURLToPath(new URL(name, import.meta.url));

/** What this computer measured of itself, kept beside the editor's other caches. */
const speedFile = () => join(studioHomeDir(), 'cache', 'enhance-speed.json');
/**
 * For each way: the seconds a different frame takes (`frame`), on a Mac once both its chips work; `alone`, by its graphics
 * chip only, which works by itself for the first minute or so (PREPARING) until macOS has `prepared` the net for the AI
 * chip (which one: a new app or system prepares it again).
 * @typedef {{ frame?: number, alone?: number, prepared?: string }} Speed
 * @returns {Partial<Record<Enhance, Speed>>}
 */
const speeds = () => { try { const kept = JSON.parse(readFileSync(speedFile(), 'utf8')); return kept.version === ENHANCE_VERSION ? kept.ways : {}; } catch { return {}; } };
/** How long macOS prepares a net for its AI chip (s, measured on an M4), and how much faster both chips are than one, until this computer has told. */
const PREPARING = 75, TOGETHER = 0.45;
/** Which system and which copy of the net. @param {Enhance} way */
const netOf = (way) => { try { return [release(), here(`enhance/mac-${LINES[way]}.mlmodelc`), statSync(here(`enhance/mac-${LINES[way]}.mlmodelc`)).mtimeMs].join(' '); } catch { return ''; } };
/** @param {Enhance} way @param {Speed} speed */
function learned(way, speed) {
  const all = speeds(), ways = { ...all, [way]: { ...all[way], ...speed } }, part = `${speedFile()}.${process.pid}-${randomBytes(4).toString('hex')}`;
  try { mkdirSync(dirname(part), { recursive: true }); writeFileSync(part, JSON.stringify({ version: ENHANCE_VERSION, ways })); renameSync(part, speedFile()); } catch { rmSync(part, { force: true }); }
}

/* ── what can be enhanced ── */

/**
 * A video as it is shown, and why it can't be enhanced, if it can't: `big` (past 1080 lines already), `hdr`, `alpha`
 * (see-through), or `unreadable`.
 * @param {string} file @param {AbortSignal} [signal]
 * @returns {Promise<{ problem?: 'big' | 'hdr' | 'alpha' | 'unreadable', w: number, h: number, seconds: number, turned: boolean, matrix: string | null, codes: (number | string | null)[] }>}
 */
export async function enhanceFacts(file, signal) {
  const none = { problem: /** @type {const} */ ('unreadable'), w: 0, h: 0, seconds: 0, turned: false, matrix: null, codes: [] };
  /** @type {any} */
  let info;
  try {
    info = parseFfprobeJson(await new Promise((done, fail) => execFile('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-show_entries',
      'stream=width,height,sample_aspect_ratio,pix_fmt,color_space,color_transfer,color_primaries,duration:stream_tags=alpha_mode:stream_side_data=rotation:format=duration', '-of', 'json', file],
    { maxBuffer: 1 << 24, windowsHide: true, timeout: 20_000, ...(signal ? { signal } : {}) }, (error, out) => (error ? fail(error) : done(out)))));
  } catch { return none; }
  const s = info.streams?.[0];
  if (!(s?.width > 0 && s?.height > 0)) return none;
  const [a, b] = String(s.sample_aspect_ratio ?? '1:1').split(':').map(Number);
  const across = Math.round(s.width * (a > 0 && b > 0 ? a / b : 1)), onSide = Math.abs(Number(s.side_data_list?.find((/** @type {any} */ d) => d.rotation != null)?.rotation ?? 0)) % 180 === 90;
  const [w, h] = onSide ? [s.height, across] : [across, s.height];
  const grow = Math.min(W / Math.max(w, h), H / Math.min(w, h)), even = (/** @type {number} */ v) => Math.max(2, Math.round((v * Math.max(1, grow)) / 2) * 2);
  const known = (/** @type {unknown} */ v) => (v && v !== 'unknown' && v !== 'reserved' ? String(v) : null);
  const facts = { w: even(w), h: even(h), seconds: Number(s.duration) || Number(info.format?.duration) || 0, turned: h > w, matrix: known(s.color_space), codes: [known(s.color_primaries), known(s.color_transfer)] };
  if (/^(smpte2084|arib-std-b67)$/.test(String(s.color_transfer))) return { ...facts, problem: 'hdr' };
  if (/^(yuva|rgba|bgra|argb|abgr|gbrap|ya)/.test(String(s.pix_fmt)) || s.tags?.alpha_mode === '1' || s.tags?.ALPHA_MODE === '1') return { ...facts, problem: 'alpha' };
  if (grow < 0.99) return { ...facts, problem: 'big' };
  return facts;
}

/** @typedef {{ from: number, to: number } | null} Part */
const input = (/** @type {string} */ file, /** @type {Part} */ part) => [...(part ? ['-ss', String(part.from), '-t', String(part.to - part.from)] : []), '-i', file, '-map', '0:v:0', '-an', '-sn', '-dn', '-fps_mode', 'passthrough'];

/** What a process says on standard error, and its end. @param {import('node:child_process').ChildProcess} proc @param {(line: string) => void} [heard] */
function ended(proc, heard) {
  let said = '', rest = '';
  proc.stderr?.on('data', (d) => {
    const lines = (rest + d).split(/\r?\n/);
    rest = lines.pop() ?? '';
    for (const line of lines) { heard?.(line); if (line.trim()) said = line.trim().slice(0, 400); }
  });
  const done = new Promise((yes, no) => {
    proc.on('error', no);
    proc.on('close', (code) => (code === 0 ? yes(undefined) : no(Object.assign(new Error(said || rest || 'it ended before its time'), { code }))));
  });
  done.catch(() => {});
  return done;
}

/**
 * When each frame of a part is on (seconds from the part's start) and how many of them differ from the one before, by
 * the frames made small: quick, next to the net.
 * @param {string} file @param {Part} part @param {AbortSignal} [signal]
 */
async function clockOf(file, part, signal) {
  const proc = spawn('ffmpeg', ['-hide_banner', '-nostdin', '-loglevel', 'info', '-nostats', ...input(file, part), '-vf', 'scale=160:90:flags=area,format=gray,showinfo=checksum=0', '-f', 'rawvideo', 'pipe:1'],
    { stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
  const stop = () => kill(proc);
  signal?.addEventListener('abort', stop, { once: true });
  if (signal?.aborted) stop();
  /** @type {number[]} */
  const times = [];
  let num = 1, den = 90000, different = 0;
  const done = ended(proc, (line) => {
    const clock = /Parsed_showinfo.*\bconfig in time_base:\s*(\d+)\/(\d+)/.exec(line);
    if (clock) { num = Number(clock[1]); den = Number(clock[2]); }
    const shown = /Parsed_showinfo.*\bpts:\s*(-?\d+)/.exec(line);
    if (shown) times.push((Number(shown[1]) * num) / den);
  });
  const size = 160 * 90;
  let now = Buffer.alloc(size), last = Buffer.alloc(size), at = 0;
  try {
    for await (const chunk of /** @type {import('node:stream').Readable} */ (proc.stdout)) {
      for (let o = 0; o < chunk.length;) {
        const n = chunk.copy(now, at, o, o + size - at);
        at += n; o += n;
        if (at < size) continue;
        at = 0;
        let sum = 0;
        for (let i = 0; i < size; i++) { const d = now[i] - last[i]; sum += d * d; }
        if (!different || sum / size > 0.25) { different++; [now, last] = [last, now]; }
      }
    }
    await done;
  } finally { signal?.removeEventListener('abort', stop); }
  if (!times.length) throw new Error('no frames in the part');
  return { times, ticks: ticksOf(den), different };
}

/* ── the two engines ── */

/**
 * Frames from one ffmpeg (`reading`, all but its output) through the net into another (`writing`, its options after the
 * frames): BGRA, 1920x1080.
 * @typedef {{ way: Enhance, reading: string[], writing: string[], signal: AbortSignal, ready: () => void, both?: () => void, done: (frames: number, different: number) => void }} Work
 */
const FRAMES = ['-f', 'rawvideo', '-pix_fmt', 'bgra', '-s', `${W}x${H}`, '-r', '60'];
const quiet = ['-hide_banner', '-nostdin', '-loglevel', 'error', '-y'];

/** On a Mac's own chips. @param {Work} work */
async function onMac({ way, reading, writing, signal, ready, both, done }) {
  const exe = await macExecutable('openfilm-enhance');
  const dir = await mkdtemp(join(tmpdir(), 'openfilm-enhance-'));
  /** @type {import('node:child_process').ChildProcess[]} */
  const procs = [];
  const stop = () => { for (const p of procs) kill(p); };
  signal.addEventListener('abort', stop, { once: true });
  try {
    const [a, b] = [join(dir, 'in'), join(dir, 'out')];
    await new Promise((yes, no) => execFile('/usr/bin/mkfifo', [a, b], (error) => (error ? no(error) : yes(undefined))));
    signal.throwIfAborted();
    const run = (/** @type {string} */ name, /** @type {string[]} */ args, /** @type {(line: string) => void} */ heard = () => {}) => {
      const p = spawn(name, args, { stdio: ['ignore', 'ignore', 'pipe'] });
      procs.push(p);
      return ended(p, heard);
    };
    const prepared = process.arch !== 'arm64' || speeds()[way]?.prepared === netOf(way);
    let joined = false, worked = 0;
    const net = run(exe, [here(`enhance/mac-${LINES[way]}.mlmodelc`), a, b, ...(prepared ? [] : ['later'])], (line) => {
      if (line === 'ready') { ready(); worked = Date.now(); }
      if (line === 'both') { joined = true; both?.(); }
      const n = /^done (\d+) (\d+)$/.exec(line);
      if (n) done(Number(n[1]), Number(n[2]));
    });
    const helper = procs[0];
    if (!prepared) void prepareEnhance(way).then((yes) => { if (yes && helper.exitCode === null && helper.signalCode === null) helper.kill('SIGUSR1'); });
    /* said to be prepared, and not: macOS has dropped it (it does as its disk fills) */
    void net.then(() => { if (prepared && !joined && Date.now() - worked > 15_000) learned(way, { prepared: '' }); }, () => {});
    const all = [
      net,
      run('ffmpeg', [...quiet, ...reading, '-f', 'rawvideo', a]),
      run('ffmpeg', [...quiet, ...FRAMES, '-i', b, ...writing]),
    ];
    await Promise.all(all);
  } finally {
    stop();
    signal.removeEventListener('abort', stop);
    await rm(dir, { recursive: true, force: true }).catch(() => {});
  }
}

/** On the graphics chip, in a browser out of sight. @param {Work} work */
async function inBrowser({ way, reading, writing, signal, ready, done }) {
  const from = spawn('ffmpeg', [...quiet, ...reading, '-f', 'rawvideo', 'pipe:1'], { stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
  const to = spawn('ffmpeg', [...quiet, ...FRAMES, '-i', 'pipe:0', ...writing], { stdio: ['pipe', 'ignore', 'pipe'], windowsHide: true });
  const read = ended(from), written = ended(to);
  to.stdin.on('error', () => {});
  const own = new AbortController(), ending = AbortSignal.any([signal, own.signal]);
  const gone = new Promise((_, fail) => ending.addEventListener('abort', () => fail(new Error('cancelled')), { once: true }));
  gone.catch(() => {});
  /** @type {(() => void)[]} */
  let waiting = [];
  const changed = () => { const all = waiting; waiting = []; for (const f of all) f(); };
  const change = () => Promise.race([new Promise((ok) => waiting.push(() => ok(undefined))), gone]);

  /** @type {Buffer[]} the different frames waiting for the page */
  const queue = [];
  /** @type {Map<number, Buffer>} those it has drawn */
  const drawn = new Map();
  /** @type {number[]} which of the different ones each frame is */
  const order = [];
  let over = false, different = 0, came = 0;
  const reader = (async () => {
    let now = Buffer.allocUnsafe(SIZE), at = 0;
    /** @type {Buffer | null} */
    let last = null;
    for await (const chunk of from.stdout) {
      for (let o = 0; o < chunk.length;) {
        const n = chunk.copy(now, at, o, o + SIZE - at);
        at += n; o += n;
        if (at < SIZE) continue;
        at = 0;
        let fresh = !last;
        if (last) {
          let sum = 0, count = 0;
          for (let k = 1; k < SIZE; k += 28) { const d = now[k] - last[k]; sum += d * d; count++; }
          fresh = sum / count > 0.9;
        }
        if (fresh) { queue.push(now); last = now; different++; now = Buffer.allocUnsafe(SIZE); }
        order.push(different - 1);
        changed();
        while (queue.length + drawn.size > 6) await change();
      }
    }
    await read;
    over = true;
    changed();
  })();
  const writer = (async () => {
    for (let i = 0, shown = -1; ; i++) {
      while (i >= order.length && !over) await change();
      if (i >= order.length) break;
      while (!drawn.has(order[i])) await change();
      if (order[i] !== shown) { drawn.delete(shown); shown = order[i]; changed(); }
      if (!to.stdin.write(/** @type {Buffer} */ (drawn.get(shown)))) await Promise.race([new Promise((ok) => to.stdin.once('drain', ok)), gone, written]);
      done(i + 1, shown + 1);
    }
    to.stdin.end();
    await written;
  })();

  const server = createServer(async (req, res) => {
    const path = new URL(req.url ?? '/', 'http://x').pathname;
    const send = (/** @type {string} */ name, /** @type {string} */ type) => { res.writeHead(200, { 'content-type': type }); createReadStream(here(name)).pipe(res); };
    try {
      if (path === '/') res.writeHead(200, { 'content-type': 'text/html' }).end('<!doctype html><title>enhance</title>');
      else if (path === '/page.mjs') send('enhance-page.mjs', 'text/javascript');
      else if (path === '/enhance-model.mjs') send('enhance-model.mjs', 'text/javascript');
      else if (path === '/weights.bin') send('enhance/weights.bin', 'application/octet-stream');
      else if (path === '/ready') { ready(); res.end(); }
      else if (path === '/in') {
        while (!queue.length && !over) await change();
        const frame = queue.shift();
        if (frame) res.writeHead(200, { 'content-type': 'application/octet-stream', 'content-length': SIZE }).end(frame);
        else res.writeHead(204).end();
        changed();
      } else if (path === '/out' && req.method === 'POST') {
        const frame = Buffer.allocUnsafe(SIZE);
        let at = 0;
        for await (const chunk of req) { if (at + chunk.length > SIZE) throw new Error('a frame of another size'); at += chunk.copy(frame, at); }
        if (at !== SIZE) throw new Error('a frame of another size');
        drawn.set(came++, frame);
        res.end();
        changed();
      } else if (!serveVision(req, res, path)) res.writeHead(404).end();
    } catch { if (!res.headersSent) res.writeHead(500); res.end(); }
  });
  /** @type {Awaited<ReturnType<typeof launch>> | undefined} */
  let browser;
  try {
    const port = await listenLocal(server);
    await waitForHeadlessInstallation(signal);
    browser = await launch();
    const page = await browser.newPage();
    await page.goto(`http://127.0.0.1:${port}/`);
    const drawing = page.evaluate(async (/** @type {number} */ lines) => (await import(/** @type {any} */ ('/page.mjs'))).enhanceAll(lines), LINES[way]).then((how) => {
      if (how === 'no-chip') throw Object.assign(new Error('This computer has no graphics chip AI enhance can use.'), { noChip: true });
    });
    await Promise.race([Promise.all([drawing, reader, writer]), gone]);
  } finally {
    own.abort();
    reader.catch(() => {}); writer.catch(() => {});
    kill(from); kill(to);
    await browser?.close().catch(() => {});
    server.closeAllConnections();
    server.close();
  }
}

const claimOf = (/** @type {Enhance} */ way) => `${speedFile()}.preparing-${way}`;
/** Whether this thread is the one to prepare a net: else another does (Studio's, its pages', an export's), and it is waited for. @param {Enhance} way */
async function first(way) {
  const claim = claimOf(way);
  mkdirSync(dirname(claim), { recursive: true });
  for (;;) {
    if (speeds()[way]?.prepared === netOf(way)) return false;
    try { writeFileSync(claim, String(process.pid), { flag: 'wx' }); return true; } catch { /* another has it */ }
    let gone = true;
    try { process.kill(Number(readFileSync(claim, 'utf8')) || -1, 0); gone = Date.now() - statSync(claim).mtimeMs > 10 * 60_000; } catch { /* it has ended */ }
    if (gone) rmSync(claim, { force: true });
    else await delay(1000, undefined, { ref: false });
  }
}
/** @type {Promise<void> | null} */
let preparing = null;
/** The way waited for first, and who waits for which. @type {Enhance | null} */
let wanted = null;
/** @type {{ way: Enhance, done: (prepared: boolean) => void }[]} */
let waiters = [];
/**
 * The nets prepared for a Mac's AI chip ahead of their first use, one after the other, in the background, `way`'s first:
 * whether it is, once that is known. Once for all that wait, as macOS would do it again for each that asked.
 * @param {Enhance} [way] @returns {Promise<boolean>}
 */
export function prepareEnhance(way) {
  const has = (/** @type {Enhance} */ one) => speeds()[one]?.prepared === netOf(one);
  if (macFailed || process.arch !== 'arm64') return Promise.resolve(false);
  if (way && has(way)) return Promise.resolve(true);
  const told = way ? new Promise((done) => { wanted = way; waiters.push({ way, done }); }) : Promise.resolve(false);
  preparing ??= (async () => {
    const exe = await macExecutable('openfilm-enhance'), left = new Set(/** @type {Enhance[]} */ (['better', 'faster']));
    while (left.size) {
      const one = wanted && left.has(wanted) ? wanted : /** @type {Enhance} */ (left.values().next().value);
      left.delete(one);
      if (!has(one) && await first(one)) {
        const p = spawn(exe, [here(`enhance/mac-${LINES[one]}.mlmodelc`)], { stdio: ['ignore', 'ignore', 'pipe'] });
        p.unref();
        /** @type {any} */ (p.stderr)?.unref?.();
        /* the graphics chip does it alone where that fails */
        if (await ended(p).then(() => true, () => false)) learned(one, { prepared: netOf(one) });
        rmSync(claimOf(one), { force: true });
      }
      waiters = waiters.filter((w) => { if (w.way === one) w.done(has(one)); return w.way !== one; });
    }
  })().catch(() => {}).finally(() => { preparing = null; for (const w of waiters.splice(0)) w.done(has(w.way)); });
  return /** @type {Promise<boolean>} */ (told);
}
/** Whether a Mac's own way failed in this process: the browser's is taken from then on. */
let macFailed = process.platform !== 'darwin' || process.env.OPENFILM_ENHANCE_BROWSER === '1';
/** @param {Work} work */
async function sharpen(work) {
  if (!macFailed) {
    try { return await onMac(work); } catch (error) {
      if (work.signal.aborted || /no space left on device|\bENOSPC\b/i.test(String(error))) throw error;
      macFailed = true;
      process.stderr.write(`AI enhance: this Mac's own way failed (${/** @type {Error} */ (error).message}), trying the other\n`);
    }
  }
  return inBrowser(work);
}

/* ── a part of a video ── */

/**
 * The part `part` of `file` enhanced into `out` (an .mp4, its picture only, starting at the part's start).
 * @param {string} file @param {string} out @param {Enhance} way @param {Part} part
 * @param {{ signal?: AbortSignal, onProgress?: (v: number) => void }} [how] how far along it is, 0–1
 */
export async function enhancePart(file, out, way, part, { signal = new AbortController().signal, onProgress } = {}) {
  const facts = await enhanceFacts(file, signal);
  if (facts.problem) throw new Error(`cannot be enhanced: ${facts.problem}`);
  const { times, ticks, different } = await clockOf(file, part, signal);
  const { w, h, turned } = facts, [cw, ch] = turned ? [h, w] : [w, h];
  const fills = cw < W || ch < H;
  const before = [...(facts.matrix ? [] : ['setparams=colorspace=bt709']), `scale=${w}:${h}:flags=lanczos+accurate_rnd+full_chroma_int`, 'setsar=1', ...(turned ? ['transpose=clock'] : []),
    /* what is left of the net's picture is the clip's own edge drawn out, which leaves no line along it */
    ...(fills ? ['format=yuv420p', `pad=${W}:${H}:0:0`, `fillborders=right=${W - cw}:bottom=${H - ch}:mode=smear`] : []), 'scale=flags=accurate_rnd+full_chroma_int+full_chroma_inp', 'format=bgra'];
  const [primaries, transfer] = facts.codes;
  const after = [...(fills ? [`crop=${cw}:${ch}:0:0`] : []), ...(turned ? ['transpose=cclock'] : []), 'scale=out_color_matrix=bt709:out_range=tv:flags=accurate_rnd+full_chroma_int', 'format=yuv420p',
    `setparams=range=tv:colorspace=bt709${primaries ? `:color_primaries=${primaries}` : ''}${transfer ? `:color_trc=${transfer}` : ''}`, timesFilter(times, ticks)];
  const script = `${out}.filter`;
  writeFileSync(script, `[0:v]${after.join(',')}[v]`);
  let frames = 0;
  const pace = paced(way);
  try {
    await sharpen({ way, signal, reading: [...input(file, part), '-vf', before.join(',')],
      writing: [await filterScriptOption(), script, '-map', '[v]', '-fps_mode', 'passthrough', '-enc_time_base', `1:${ticks}`, '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '12', '-bf', '0', '-g', '30', '-video_track_timescale', String(ticks), out],
      ready: pace.ready, both: pace.both, done: (n, d) => { frames = n; pace.done(d); onProgress?.(Math.min(1, n / times.length)); } });
  } finally { rmSync(script, { force: true }); }
  if (frames !== times.length) throw new Error(`${frames} frames of ${times.length} were made`);
  pace.keep(24);
  return { different, frames };
}

/** How fast a run goes, kept for the next estimate: with both of a Mac's chips, or before the second came. @param {Enhance} way */
function paced(way) {
  let at = 0, drawn = 0, from = 0, last = 0;
  /** @type {number | null} */
  let joined = null;
  /** @type {number | null} */
  let alone = null;
  const own = process.platform === 'darwin' && !macFailed;
  const rate = () => (last - at) / 1000 / (drawn - from);
  return {
    ready: () => { at = Date.now(); },
    both: () => { if (drawn >= 12) alone = rate(); joined = drawn; at = Date.now(); from = drawn; },
    done: (/** @type {number} */ d) => { drawn = d; last = Date.now(); },
    /** @param {number} least too few frames say little */
    keep(least) {
      if (drawn - from >= least) { if (own && joined === null) alone = rate(); else learned(way, { frame: rate() }); }
      if (alone) learned(way, { alone });
    },
  };
}

/** @type {Promise<void> | null} */
let measuring = null;
/** Each way tried for a moment on moving noise, once on a computer. @param {AbortSignal} signal */
function measure(signal) {
  measuring ??= (async () => {
    const dir = await mkdtemp(join(tmpdir(), 'openfilm-enhance-try-'));
    try {
      for (const way of /** @type {Enhance[]} */ (['better', 'faster'])) {
        if (speeds()[way]?.frame || speeds()[way]?.alone) continue;
        const pace = paced(way);
        await sharpen({ way, signal, reading: ['-f', 'lavfi', '-i', `testsrc2=s=${W}x${H}:r=16:d=1`, '-vf', 'format=bgra'], writing: ['-c:v', 'libx264', '-preset', 'veryfast', '-crf', '12', '-pix_fmt', 'yuv420p', join(dir, `${way}.mp4`)],
          ready: pace.ready, both: pace.both, done: (_, d) => pace.done(d) });
        pace.keep(8);
      }
    } finally { await rm(dir, { recursive: true, force: true }).catch(() => {}); }
  })().finally(() => { measuring = null; });
  return measuring;
}

/**
 * About how long the part `part` of `file` takes each way here (seconds), or why it can't be enhanced (enhanceFacts'
 * `problem`, or `no-chip`). Of a long part, three moments are looked at.
 * @param {string} file @param {Part} part @param {AbortSignal} [signal]
 */
export async function enhanceEstimate(file, part, signal = new AbortController().signal) {
  const facts = await enhanceFacts(file, signal);
  if (facts.problem) return { problem: facts.problem };
  const from = part?.from ?? 0, to = Math.min(part?.to ?? Infinity, facts.seconds || Infinity), long = Math.max(0.1, Number.isFinite(to) ? to - from : 0.1), look = 3;
  const looks = long <= 12 ? [{ from, to: from + long }] : [0.1, 0.5, 0.9].map((k) => { const at = from + (long - look) * k; return { from: at, to: at + look }; });
  let different = 0, read = 0;
  const t = Date.now();
  for (const one of looks) { const c = await clockOf(file, one, signal).catch(() => null); if (c) { different += c.different; read += one.to - one.from; } }
  if (!read) return { problem: /** @type {const} */ ('unreadable') };
  const reading = (((Date.now() - t) / 1000) * long) / read, frames = (different * long) / read;
  const told = (/** @type {Enhance} */ way) => { const s = speeds()[way]; return Boolean(s?.frame || s?.alone); };
  if (!told('better') || !told('faster')) {
    try { await measure(signal); } catch (error) {
      if (/** @type {any} */ (error)?.noChip) return { problem: /** @type {const} */ ('no-chip') };
      throw error;
    }
  }
  void prepareEnhance();
  const takes = (/** @type {Enhance} */ way) => {
    const s = speeds()[way];
    const frame = s?.frame ?? (s?.alone ? s.alone * TOGETHER : null);
    if (!frame) return null;
    const ready = macFailed || s?.prepared === netOf(way), alone = s?.alone ?? frame / TOGETHER;
    const first = ready ? 0 : Math.min(frames, PREPARING / alone);
    return Math.max(1, Math.round(1 + reading + first * alone + (frames - first) * frame));
  };
  return { seconds: { better: takes('better'), faster: takes('faster') } };
}
