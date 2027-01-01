// A newer yt-dlp for YouTube, which changes often enough that the copy inside the app grows too old between versions of Harvest.
// It comes from yt-dlp's own releases, is checked against the checksum published there, and is only used once it has started.
// Twitch keeps using the copy inside the app.
const fs = require('fs');
const path = require('path');
const { createHash } = require('crypto');
const { tools, run } = require('./tools');

const home = () => process.env.BT_YTDLP_RELEASES || 'https://github.com/yt-dlp/yt-dlp/releases';
const ASSET = { darwin: 'yt-dlp_macos', win32: 'yt-dlp.exe', linux: process.arch === 'arm64' ? 'yt-dlp_linux_aarch64' : 'yt-dlp_linux' }[process.platform];
const NAME = /^yt-dlp-(\d{4}\.\d{2}\.\d{2}(?:\.\d+)?)(?:\.exe)?$/, DAY = 86400000, HOUR = 3600000;
const place = (data) => path.join(data, 'tools');
const num = (v) => String(v).split('.').map(Number);
const newer = (a, b) => { const x = num(a), y = num(b); for (let i = 0; i < 4; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0); return false; };

let inside = null; // the version of the copy inside the app, asked once
const had = (data) => { try { return fs.readdirSync(place(data)).map((f) => ({ f: path.join(place(data), f), v: NAME.exec(f)?.[1] })).filter((x) => x.v).sort((a, b) => (newer(a.v, b.v) ? -1 : 1)); } catch { return []; } };

function newest(data) {
  const [x] = had(data);
  return x && !(inside && !newer(x.v, inside)) ? x.f : tools.ytdlp;
}

const get = async (url, ms = 20000) => { const r = await fetch(url, { signal: AbortSignal.timeout(ms) }); if (!r.ok) throw new Error(`${r.status} for ${url}`); return r; };

async function look(data) {
  inside ||= (await run(tools.ytdlp, ['--version'])).stdout.trim();
  const now = had(data)[0]?.v, mine = now && newer(now, inside) ? now : inside;
  const r = await get(`${home()}/latest`), tag = /\/tag\/(\d{4}\.\d{2}\.\d{2}(?:\.\d+)?)$/.exec(r.url)?.[1];
  await r.body?.cancel();
  if (!tag || !newer(tag, mine)) return false;
  const from = `${home()}/download/${tag}`, sums = await (await get(`${from}/SHA2-256SUMS`)).text();
  const want = sums.split('\n').map((l) => l.trim().split(/\s+/)).find((l) => l[1] === ASSET)?.[0];
  const bin = Buffer.from(await (await get(`${from}/${ASSET}`, 5 * 60000)).arrayBuffer());
  if (!want || createHash('sha256').update(bin).digest('hex') !== want) throw new Error('The new yt-dlp did not match its published checksum.');
  fs.mkdirSync(place(data), { recursive: true });
  const ext = process.platform === 'win32' ? '.exe' : '', trial = path.join(place(data), `trying${ext}`), file = path.join(place(data), `yt-dlp-${tag}${ext}`);
  try {
    fs.writeFileSync(trial, bin, { mode: 0o755 });
    if ((await run(trial, ['--version'])).stdout.trim() !== tag) throw new Error('The new yt-dlp did not start.');
    fs.renameSync(trial, file);
  } finally { fs.rmSync(trial, { force: true }); }
  for (const x of had(data)) if (x.f !== file) try { fs.rmSync(x.f, { force: true }); } catch {} // still running on Windows: next time
  return true;
}

// Looks for a newer copy, at most once a day, or once an hour when a video just failed. True when one was put in place.
const last = new Map(); let busy = null;
function renew(data, failed = false) {
  if (busy) return busy;
  if (Date.now() - (last.get(data) || 0) < (failed ? HOUR : DAY)) return Promise.resolve(false);
  const before = last.get(data);
  last.set(data, Date.now());
  busy = look(data).catch((e) => { console.error('yt-dlp update', e.message); if (!failed) last.set(data, before || 0); throw e; }).finally(() => { busy = null; });
  return busy;
}

module.exports = { newest, renew, newer, ASSET };
