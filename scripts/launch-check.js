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
  console.log(execFileSync(tool('ffprobe'), ['-v', 'error', '-show_entries', 'format=duration', clip]).toString().split('\n')[1]);

  const data = fs.mkdtempSync(path.join(os.tmpdir(), 'bt-launch-'));
  const app = await _electron.launch({ executablePath: exe, env: { ...process.env, BT_DATA: data } });
  const errors = [], said = [];
  for (const out of [app.process().stdout, app.process().stderr]) out.on('data', (d) => said.push(String(d)));
  const page = await app.firstWindow();
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => said.push(m.text()));
  await page.getByText('How do you want to watch?').waitFor({ timeout: 60000 }).catch(async (e) => {
    console.error('page', page.url(), await page.content().catch(String), '\nerrors', errors, '\nsaid', said.join('\n'));
    throw e;
  });
  if (errors.length) throw new Error(errors.join('\n'));
  console.log('window opened');
  await app.close();

  // A new project: the Editor that comes with the app has to start and draw itself.
  fs.writeFileSync(path.join(data, 'settings.json'), JSON.stringify({ clipsDir: path.join(data, 'clips'), startApp: 'editor', mode: 'incognito', toured: ['app', 'watch', 'trim'] }));
  const again = await _electron.launch({ executablePath: exe, env: { ...process.env, BT_DATA: data } }), home = await again.firstWindow();
  await home.locator('.ed-new').click({ timeout: 60000 });
  let drawn = false;
  for (let i = 0; i < 120 && !drawn; i++) {
    await new Promise((r) => setTimeout(r, 1000));
    drawn = await again.evaluate(async ({ webContents }) => {
      const e = webContents.getAllWebContents().find((c) => c.getURL().includes('/projects/'));
      return !!e && e.executeJavaScript("!!(document.querySelector('[data-timeline]') && document.querySelector('[data-library-tab]'))").catch(() => false);
    });
  }
  if (!drawn) throw new Error(`The Editor never opened: ${await home.locator('body').innerText()}`);
  console.log('editor opened');
  await again.close();
})().catch((e) => { console.error(e); process.exit(1); });
