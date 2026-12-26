// Turns stream audio into loudness numbers: one dB value per half second.
const { spawn } = require('child_process');
const { tools } = require('./tools');
const RATE = 8000, STEP = 0.5;

// parts: file contents that play back to back (an init piece first for fragmented mp4).
function loudness(parts) {
  return new Promise((resolve, reject) => {
    if (!tools.ffmpeg) return reject(new Error('ffmpeg is missing.'));
    const p = spawn(tools.ffmpeg, ['-hide_banner', '-loglevel', 'error', '-i', 'pipe:0', '-map', '0:a:0', '-vn', '-ac', '1', '-ar', String(RATE), '-f', 's16le', 'pipe:1'], { windowsHide: true });
    const out = [];
    p.stdout.on('data', (d) => out.push(d)); p.stderr.resume(); p.stdin.on('error', () => {});
    p.on('error', reject);
    p.on('close', () => {
      const b = Buffer.concat(out), size = RATE * STEP, n = Math.round(b.length / 2 / size), list = [];
      for (let i = 0; i < n; i++) {
        let sum = 0, k = 0;
        for (let j = i * size; j < (i + 1) * size && j * 2 + 1 < b.length; j++, k++) { const v = b.readInt16LE(j * 2) / 32768; sum += v * v; }
        list.push(k ? Math.max(-90, Math.round(100 * Math.log10(sum / k + 1e-9)) / 10) : -90);
      }
      resolve(list);
    });
    for (const x of parts) p.stdin.write(x);
    p.stdin.end();
  });
}

module.exports = { loudness, STEP };
