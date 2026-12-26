// Opens the packaged app and checks that its window draws and its bundled tools run.
//   node scripts/launch-check.js "<path to the app's executable>"
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');
const { _electron } = require('playwright-core');

(async () => {
  const exe = path.resolve(process.argv[2]);
  const resources = process.platform === 'darwin' ? path.join(exe, '../../Resources') : path.join(path.dirname(exe), 'resources');
  const tool = (name) => path.join(resources, 'bin', process.platform === 'win32' ? `${name}.exe` : name);
  console.log('yt-dlp', execFileSync(tool('yt-dlp'), ['--version']).toString().trim());
  const ff = execFileSync(tool('ffmpeg'), ['-version'], { stdio: ['ignore', 'pipe', 'ignore'] }).toString();
  console.log(ff.split('\n')[0]);
  if (ff.includes('--enable-nonfree')) throw new Error('This ffmpeg build may not be redistributed.');

  // The bundled ffmpeg has to do what the app asks of it: encode, read a filter graph from a file, and use https.
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'bt-ff-')), clip = path.join(tmp, 'clip.mp4'), graph = path.join(tmp, 'graph.txt');
  const run = (args) => execFileSync(tool('ffmpeg'), ['-hide_banner', '-loglevel', 'error', '-y', ...args], { cwd: tmp });
  run(['-f', 'lavfi', '-i', 'testsrc2=size=640x360:rate=30:duration=2', '-f', 'lavfi', '-i', 'sine=duration=2', '-c:v', 'libx264', '-c:a', 'aac', '-pix_fmt', 'yuv420p', clip]);
  fs.writeFileSync(graph, '[0:v]split[a][b];[a]scale=360:640,gblur=sigma=20[bg];[b]scale=360:-2[fg];[bg][fg]overlay=0:(H-h)/2,format=yuv420p[v];[0:a]loudnorm=I=-14,aresample=48000[s]');
  const fromFile = Number(/version n?(\d+)/.exec(ff)?.[1]) >= 7 ? '-/filter_complex' : '-filter_complex_script';
  run(['-i', clip, fromFile, graph, '-map', '[v]', '-map', '[s]', '-c:v', 'libx264', '-c:a', 'aac', path.join(tmp, 'vertical.mp4')]);
  if (!/\bhttps\b/.test(execFileSync(tool('ffmpeg'), ['-hide_banner', '-protocols']).toString())) throw new Error('This ffmpeg cannot use https.');
  console.log('ffmpeg can encode');

  const data = fs.mkdtempSync(path.join(os.tmpdir(), 'bt-launch-'));
  const app = await _electron.launch({ executablePath: exe, env: { ...process.env, BT_DATA: data } });
  const page = await app.firstWindow();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.getByText('How do you want to watch?').waitFor({ timeout: 60000 });
  if (errors.length) throw new Error(errors.join('\n'));
  console.log('window opened');
  await app.close();
})().catch((e) => { console.error(e); process.exit(1); });
