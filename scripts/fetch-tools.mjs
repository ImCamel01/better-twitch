// Puts yt-dlp and ffmpeg in bin/ so the app carries its own copies.
import { mkdirSync, writeFileSync, chmodSync, existsSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { createHash } from 'node:crypto';
import path from 'node:path';

const os = { darwin: 'mac', win32: 'win', linux: 'linux' }[process.platform];
const dir = path.join('bin', `${os}-${process.arch}`);
const exe = os === 'win' ? '.exe' : '';
mkdirSync(dir, { recursive: true });

async function get(url) {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`${r.status} for ${url}`);
  return Buffer.from(await r.arrayBuffer());
}

const yt = path.join(dir, `yt-dlp${exe}`);
const asset = { mac: 'yt-dlp_macos', win: 'yt-dlp.exe', linux: process.arch === 'arm64' ? 'yt-dlp_linux_aarch64' : 'yt-dlp_linux' }[os];
if (!existsSync(yt)) {
  const rel = 'https://github.com/yt-dlp/yt-dlp/releases/latest/download';
  const [bin, sums] = await Promise.all([get(`${rel}/${asset}`), get(`${rel}/SHA2-256SUMS`)]);
  const want = sums.toString().split('\n').find((l) => l.trim().endsWith(` ${asset}`))?.split(/\s+/)[0];
  if (createHash('sha256').update(bin).digest('hex') !== want) throw new Error('yt-dlp download did not match its published checksum.');
  writeFileSync(yt, bin); chmodSync(yt, 0o755);
  console.log('yt-dlp ready');
}
const ff = path.join(dir, `ffmpeg${exe}`);
// On Linux the system ffmpeg is used.
if (os !== 'linux' && !existsSync(ff)) {
  // ffmpeg-static's build for M-chip Macs may not be redistributed, so that one comes from a GPL build.
  const arm = os === 'mac' && process.arch === 'arm64';
  const from = arm ? 'https://github.com/joeyparrish/static-ffmpeg-binaries/releases/download/n8.0.1-2' : 'https://github.com/eugeneware/ffmpeg-static/releases/download/b6.1.1';
  const bin = arm ? await get(`${from}/ffmpeg-osx-arm64`) : gunzipSync(await get(`${from}/ffmpeg-${process.platform}-${process.arch}.gz`));
  writeFileSync(ff, bin); chmodSync(ff, 0o755);
  // ffmpeg is GPL: its license and where its source is travel with it.
  writeFileSync(path.join(dir, 'ffmpeg.LICENSE.txt'), await get(arm ? 'https://github.com/eugeneware/ffmpeg-static/releases/download/b6.1.1/win32-x64.LICENSE' : `${from}/${process.platform}-${process.arch}.LICENSE`));
  writeFileSync(path.join(dir, 'ffmpeg.README.txt'), arm ? `GPL build of FFmpeg from ${from}\nSource and build scripts: https://github.com/joeyparrish/static-ffmpeg-binaries and https://github.com/FFmpeg/FFmpeg\n` : await get(`${from}/${process.platform}-${process.arch}.README`));
  console.log('ffmpeg ready');
}
