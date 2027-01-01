// How loud a file is over time, for cuts.js: { step, db }, or null for one without sound. Read once per file while the app is open.
const fs = require('fs');
const { spawn } = require('child_process');
const { tools } = require('./tools');
const RATE = 16000, STEP = 0.02, SIZE = RATE * STEP;

const known = new Map();
function hearing(file, { signal } = {}) {
  let key; try { const at = fs.statSync(file); key = `${file} ${at.size} ${at.mtimeMs}`; } catch { return Promise.resolve(null); }
  if (!known.has(key)) {
    if (known.size > 20) known.delete(known.keys().next().value);
    known.set(key, measure(file, signal).catch((e) => { known.delete(key); if (signal?.aborted) throw e; console.error('hearing', e.message); return null; }));
  }
  return known.get(key);
}

function measure(file, signal) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(new Error('Stopped.'));
    const p = spawn(tools.ffmpeg, ['-hide_banner', '-loglevel', 'error', '-nostdin', '-i', file, '-map', '0:a:0', '-vn', '-ac', '1', '-ar', String(RATE), '-af', 'aresample=async=1:first_pts=0', '-f', 's16le', 'pipe:1'], { windowsHide: true });
    const db = [], stop = () => p.kill();
    let sum = 0, n = 0, odd = null;
    signal?.addEventListener('abort', stop, { once: true });
    p.stdout.on('data', (d) => {
      if (odd) d = Buffer.concat([odd, d]);
      odd = d.length % 2 ? d.subarray(-1) : null;
      for (let i = 0; i + 1 < d.length; i += 2) { const v = d.readInt16LE(i) / 32768; sum += v * v; if (++n === SIZE) { db.push(Math.round(100 * Math.log10(sum / n + 1e-9)) / 10); sum = n = 0; } }
    });
    p.stderr.resume(); p.on('error', reject);
    p.on('close', () => { signal?.removeEventListener('abort', stop); if (signal?.aborted) reject(new Error('Stopped.')); else resolve(db.length ? { step: STEP, db } : null); });
  });
}

module.exports = { hearing, STEP };
