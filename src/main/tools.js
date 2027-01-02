// Finds yt-dlp and ffmpeg: bundled copies first, then the usual install locations.
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');

const win = process.platform === 'win32';

function find(name, override) {
  const file = win ? `${name}.exe` : name;
  const dirs = [
    process.resourcesPath && path.join(process.resourcesPath, 'bin'),
    path.join(__dirname, '../../bin', `${{ darwin: 'mac', win32: 'win' }[process.platform] || 'linux'}-${process.arch}`),
    ...(process.env.PATH || '').split(path.delimiter),
    '/opt/homebrew/bin', '/usr/local/bin',
  ].filter(Boolean);
  for (const f of [override, ...dirs.map((d) => path.join(d, file))]) {
    if (f && fs.existsSync(f)) return f;
  }
  return null;
}

const tools = {
  get ytdlp() { return find('yt-dlp', process.env.BT_YTDLP); },
  get ffmpeg() { return find('ffmpeg', process.env.BT_FFMPEG); },
  get ffprobe() { return find('ffprobe', process.env.BT_FFPROBE); },
};

// Runs a program and resolves with its output. onLine sees each output line as it arrives.
function run(bin, args, { onLine, signal, okCodes = [0], env, cwd } = {}) {
  return new Promise((resolve, reject) => {
    if (!bin) return reject(new Error('A required tool (yt-dlp or ffmpeg) is missing. Run "npm run setup" in the app folder.'));
    const p = spawn(bin, args, { windowsHide: true, signal, ...(env && { env }), ...(cwd && { cwd }) });
    const out = [], err = [];
    let tail = '';
    const feed = (list) => (d) => {
      list.push(d);
      if (!onLine) return;
      const lines = (tail + d).split(/\r?\n|\r/);
      tail = lines.pop();
      lines.forEach(onLine);
    };
    p.stdout.on('data', feed(out));
    p.stderr.on('data', feed(err));
    p.on('error', reject);
    p.on('close', (code) => {
      const stdout = Buffer.concat(out).toString(), stderr = Buffer.concat(err).toString();
      if (okCodes.includes(code)) return resolve({ stdout, stderr });
      const line = stderr.split('\n').filter((l) => /error/i.test(l)).at(-1) || stderr.trim().split('\n').at(-1) || `exit code ${code}`;
      reject(Object.assign(new Error(line.replace(/^ERROR:\s*(\[[^\]]+\]\s*)?/, '')), { stderr, code }));
    });
  });
}

// ffmpeg 7 changed how a filter graph is read from a file, and 8 dropped the old way.
async function graphFromFile() {
  const { stdout } = await run(tools.ffmpeg, ['-version']);
  return Number(/version n?(\d+)/.exec(stdout)?.[1]) >= 7 ? '-/filter_complex' : '-filter_complex_script';
}

module.exports = { tools, run, graphFromFile };
