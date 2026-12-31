// All ffmpeg work: cutting clips, thumbnails, hover previews and vertical exports.
const fsp = require('fs').promises;
const path = require('path');
const { tools, run } = require('./tools');

const ff = (args, opts) => run(tools.ffmpeg, ['-hide_banner', '-nostdin', '-y', ...args], opts);
const LEVELS = { small: ['50', '23'], high: ['68', '17'], max: ['85', '12'] }; // the Mac encoder's scale goes up, x264's goes down
let level = LEVELS.high;
const setQuality = (name) => { level = LEVELS[name] || LEVELS.high; };
const TAIL = ['-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '192k', '-movflags', '+faststart'];

// Uses the Mac's hardware encoder when there is one, otherwise x264.
async function encode(before, out) {
  if (process.platform === 'darwin') {
    try { return await ff([...before, '-c:v', 'h264_videotoolbox', '-q:v', level[0], '-allow_sw', '1', ...TAIL, out]); } catch {}
  }
  return ff([...before, '-c:v', 'libx264', '-preset', 'veryfast', '-crf', level[1], ...TAIL, out]);
}

async function join(files, out) {
  await fsp.writeFile(out, '');
  for (const f of files) await fsp.appendFile(out, await fsp.readFile(f));
}

async function probe(file) {
  const { stderr } = await ff(['-i', file], { okCodes: [0, 1] });
  const d = stderr.match(/Duration: (\d+):(\d+):([\d.]+)/);
  const v = stderr.match(/Video: (\w+).*?, (\d{2,5})x(\d{2,5})/);
  const fps = stderr.match(/([\d.]+) fps/);
  return {
    duration: d ? d[1] * 3600 + d[2] * 60 + Number(d[3]) : 0,
    codec: v?.[1] || '', width: Number(v?.[2] || 0), height: Number(v?.[3] || 0), fps: Math.round(fps?.[1] || 0),
    size: (await fsp.stat(file)).size,
  };
}

async function keyframeBefore(file, t) {
  if (t < 0.05) return 0;
  const { stderr } = await ff(['-skip_frame', 'nokey', '-t', String(t + 0.05), '-i', file, '-an', '-vf', 'showinfo', '-fps_mode', 'passthrough', '-f', 'null', '-']);
  const keys = [...stderr.matchAll(/pts_time:([\d.]+)/g)].map((m) => Number(m[1])).filter((k) => k <= t + 0.02);
  return keys.length ? Math.max(...keys) : 0;
}

// Pieces from different connections to a stream can number their tracks differently, which ffmpeg can't join as is.
// Gives them all the same layout. False when the video itself is set up differently, so it has to be re-encoded.
async function align(inputs, dir) {
  const setups = [], ext = inputs.every((f) => path.extname(f) === '.mp4') ? '.mp4' : '.ts';
  for (const [i, f] of inputs.entries()) {
    const out = path.join(dir, `same${i}${ext}`), raw = path.join(dir, `first${i}.h264`);
    await ff(['-i', f, '-map', '0:v:0', '-map', '0:a:0?', '-c', 'copy', out]);
    await ff(['-i', out, '-map', '0:v:0', '-c', 'copy', '-frames:v', '1', raw]);
    const b = await fsp.readFile(raw), nals = [];
    for (let at = b.indexOf('\0\0\x01'); at >= 0;) { const next = b.indexOf('\0\0\x01', at + 3); nals.push(b.subarray(at + 3, next < 0 ? b.length : next)); at = next; }
    setups.push(nals.filter((n) => [7, 8].includes(n[0] & 31)).map((n) => n.toString('hex').replace(/(00)+$/, '')).join());
    inputs[i] = out;
  }
  return !!setups[0] && setups.every((s) => s === setups[0]);
}

// runs: unbroken stretches of stream. start/end share the clock of run.start (ms).
// exact=false copies the original video and starts on the keyframe at or just before the in point.
async function cut({ runs, start, end, exact, out, dir }) {
  if (!runs.length) throw new Error('Nothing recorded in that range yet.');
  const inputs = [];
  for (const [i, r] of runs.entries()) {
    const f = path.join(dir, `run${i}.${r.init ? 'mp4' : 'ts'}`);
    await join(r.init ? [r.init, ...r.files] : r.files, f);
    inputs.push(f);
  }
  const first = runs[0];
  const offset = Math.max(0, (start - first.start) / 1000);
  const lastRun = runs.at(-1);
  const cover = runs.slice(0, -1).reduce((n, r) => n + r.dur, 0) + Math.min(lastRun.dur, (end - lastRun.start) / 1000);
  const mixed = runs.some((r) => r.look !== first.look)
    || (runs.some((r) => r.gen !== first.gen) && !(await align(inputs, dir).catch(() => false)));

  if (mixed) {
    // The quality changed mid-clip, so bring every piece to the first one's size.
    const { width, height } = await probe(inputs[0]);
    const pre = inputs.map((_, i) => `[${i}:v]scale=${width}:${height}:force_original_aspect_ratio=decrease,pad=${width}:${height}:-1:-1,setsar=1,fps=60[v${i}];[${i}:a]aresample=48000[a${i}]`).join(';');
    const joined = `${pre};${inputs.map((_, i) => `[v${i}][a${i}]`).join('')}concat=n=${inputs.length}:v=1:a=1[v][a]`;
    await encode([...inputs.flatMap((f) => ['-i', f]), '-filter_complex', joined, '-map', '[v]', '-map', '[a]', '-ss', String(offset), '-t', String(cover - offset)], out);
    return { start: first.start + offset * 1000 };
  }

  let input = ['-i', inputs[0]];
  if (inputs.length > 1) {
    const list = path.join(dir, 'list.txt');
    await fsp.writeFile(list, inputs.map((f) => `file '${f.replace(/'/g, "'\\''")}'`).join('\n'));
    input = ['-f', 'concat', '-safe', '0', '-i', list];
  }
  if (exact) {
    // Skipping before the input can land on the keyframe after the in point, up to a couple of seconds late. After it, it's exact.
    await encode([...input, '-ss', String(offset), '-t', String(cover - offset), '-map', '0:v:0', '-map', '0:a:0?'], out);
    return { start: first.start + offset * 1000 };
  }
  const key = await keyframeBefore(inputs[0], offset);
  const codec = (await probe(inputs[0])).codec;
  await ff([...(key > 0 ? ['-ss', (key + 0.005).toFixed(3)] : []), ...input, '-t', String(cover - key), '-map', '0:v:0', '-map', '0:a:0?',
    '-c', 'copy', ...(codec === 'hevc' ? ['-tag:v', 'hvc1'] : []), '-avoid_negative_ts', 'make_zero', '-movflags', '+faststart', out]);
  return { start: first.start + key * 1000 };
}

const FRAMES = 12;
async function previews(file, duration, base) {
  await fsp.mkdir(path.dirname(base), { recursive: true });
  await ff(['-ss', String(duration * 0.4), '-i', file, '-frames:v', '1', '-vf', 'scale=640:-2', '-q:v', '4', `${base}.jpg`]);
  // Twelve frames in a strip, so hovering a clip scrubs through it.
  if (duration > 600) {
    // Reading a whole long video for twelve pictures takes minutes, so it jumps to each one.
    const at = Array.from({ length: FRAMES }, (_, i) => ['-ss', String((duration * (i + 0.5)) / FRAMES), '-i', file]).flat();
    return void await ff([...at, '-filter_complex', `${Array.from({ length: FRAMES }, (_, i) => `[${i}:v:0]trim=end_frame=1,scale=320:180:force_original_aspect_ratio=decrease,pad=320:180:-1:-1,setsar=1,format=yuv420p[p${i}]`).join(';')};${Array.from({ length: FRAMES }, (_, i) => `[p${i}]`).join('')}hstack=inputs=${FRAMES}[v]`, '-map', '[v]', '-frames:v', '1', '-q:v', '5', `${base}-strip.jpg`]);
  }
  await ff(['-i', file, '-an', '-vf', `fps=${FRAMES / Math.max(duration, 1)}:round=up,scale=320:180:force_original_aspect_ratio=decrease,pad=320:180:-1:-1,tile=${FRAMES}x1`, '-frames:v', '1', '-q:v', '5', `${base}-strip.jpg`]);
}

const trim = (file, start, end, out) => encode(['-ss', String(start), '-i', file, '-t', String(end - start), '-map', '0:v:0', '-map', '0:a:0?'], out);

// 1080x1920. fit: whole frame over a blurred fill. crop: centre. cam: facecam on top, gameplay below.
function verticalFilter(layout, cam) {
  if (layout === 'crop') return '[0:v]crop=trunc(ih*9/16/2)*2:ih,scale=1080:1920,setsar=1[v]';
  if (layout === 'cam' && cam) {
    const n = (x) => Math.min(1, Math.max(0, Number(x))).toFixed(4);
    const camH = Math.min(960, Math.max(400, Math.round((1080 * cam.h * 9) / (cam.w * 16) / 2) * 2));
    return `[0:v]split[a][b];[a]crop=iw*${n(cam.w)}:ih*${n(cam.h)}:iw*${n(cam.x)}:ih*${n(cam.y)},scale=1080:${camH}:force_original_aspect_ratio=increase,crop=1080:${camH},setsar=1[c];`
      + `[b]scale=1080:${1920 - camH}:force_original_aspect_ratio=increase,crop=1080:${1920 - camH},setsar=1[g];[c][g]vstack[v]`;
  }
  return '[0:v]split[a][b];[a]scale=270:480:force_original_aspect_ratio=increase,crop=270:480,gblur=sigma=12,eq=brightness=-0.12,scale=1080:1920,setsar=1[bg];[b]scale=1080:-2,setsar=1[fg];[bg][fg]overlay=0:(H-h)/2[v]';
}

const vertical = (file, out, { layout, cam }) =>
  encode(['-i', file, '-filter_complex', verticalFilter(layout, cam), '-map', '[v]', '-map', '0:a:0?'], out);

module.exports = { setQuality, cut, probe, previews, trim, vertical, verticalFilter, FRAMES };
