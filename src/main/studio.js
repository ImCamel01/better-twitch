// What the watch screen needs beyond cutting: the sound under the trimmer, stills, and re-cutting a clip that's already saved.
const fsp = require('fs').promises;
const path = require('path');
const { spawn } = require('child_process');
const { tools } = require('./tools');
const { Vod } = require('./vod');
const { fileFor } = require('./saves');

const RATE = 4000, STEP = 50; // loudness is read every STEP ms

// Loudest sample in each step, 0 to 1. Files are pieces of one unbroken recording, fed to ffmpeg back to back.
function loudness(files) {
  return new Promise((resolve, reject) => {
    const p = spawn(tools.ffmpeg, ['-hide_banner', '-loglevel', 'error', '-i', 'pipe:0', '-vn', '-ac', '1', '-ar', String(RATE), '-f', 's16le', 'pipe:1'], { windowsHide: true });
    const per = (RATE * STEP) / 1000, out = [];
    let n = 0, top = 0, odd = null;
    p.stdout.on('data', (d) => {
      if (odd) d = Buffer.concat([odd, d]);
      odd = d.length % 2 ? d.subarray(-1) : null;
      for (let i = 0; i + 1 < d.length; i += 2) {
        top = Math.max(top, Math.abs(d.readInt16LE(i)));
        if (++n === per) { out.push(top / 32768); n = top = 0; }
      }
    });
    p.stderr.resume(); p.stdin.on('error', () => {}); p.on('error', reject);
    p.on('close', () => (out.length ? resolve(out) : reject(new Error('No sound could be read here.'))));
    (async () => { for (const f of files) if (!p.stdin.write(await fsp.readFile(f))) await new Promise((r) => { p.stdin.once('drain', r); p.once('close', r); }); p.stdin.end(); })().catch(() => p.stdin.end());
  });
}

// One list of loudness for [start, end] out of several recorded runs. Stretches nothing was recorded for stay at null.
async function wave(runs, start, end) {
  const levels = Array(Math.max(1, Math.ceil((end - start) / STEP))).fill(null);
  await Promise.all(runs.map(async (r) => {
    const list = await loudness(r.init ? [r.init, ...r.files] : r.files).catch(() => []);
    list.forEach((v, i) => { const k = Math.round((r.start + i * STEP - start) / STEP); if (k >= 0 && k < levels.length) levels[k] = Math.round(v * 1000) / 1000; });
  }));
  return { start, step: STEP, levels };
}

const studioApi = (core) => ({
  // start and end in ms: clock time for live, time into the video for a past stream.
  wave: async ({ channel, vod, start, end }) => {
    end = Math.min(end, start + 15 * 60000);
    if (channel) { const rec = core.recorders.get(channel); return rec ? wave(rec.runs(start, end), start, end) : null; }
    const v = core.vods.get(vod);
    if (!v) return null;
    // The smallest copy of the video has the same sound and downloads in a moment.
    if (!v.small) { const s = new Vod({ id: v.id, ytdlp: v.ytdlp }); Object.assign(s, { formats: v.formats, meta: v.meta, format: v.formats.reduce((a, b) => (b.height < a.height ? b : a)) }); v.small = s; }
    await v.small.refresh();
    return core.withTmp(async (dir) => wave(await v.small.runs(start / 1000, end / 1000, dir), start, end));
  },

  // png: the frame on screen, as the player drew it.
  saveStill: async ({ channel, title, png }) => {
    const data = Buffer.from(png);
    if (data.length < 100 || data.readUInt32BE(0) !== 0x89504e47) throw new Error('The picture came out empty.');
    const file = await fileFor(core, 'screenshot', { channel, title: title || 'Still', ext: '.png' });
    await fsp.writeFile(file, data);
    return file;
  },

  // Cuts a saved clip again with a new start and end. The new cut takes over everything written on the old one, and the old file goes to the trash.
  recut: async (id, { start, end, exact, title, hook, tags }) => {
    const old = core.library.get(id);
    if (!old) throw new Error('That clip is no longer in the library.');
    if (!['live', 'vod'].includes(old.source)) throw new Error("This clip didn't come from a stream, so there's nothing to cut it from again.");
    const mine = { title: title || old.title, hook: hook ?? old.hook, tags: tags || old.tags, exact };
    const made = old.source === 'vod'
      ? await core.api.clipVod({ id: old.source_ref, start: start / 1000, end: end / 1000, ...mine })
      : await core.api.clipLive({ channel: old.source_ref, start, end, ...mine });
    const { rating, status, notes, clipper, posts, link } = old;
    core.library.update([made.id], { rating, status, notes, clipper, posts, link });
    for (const c of old.collections) core.library.collect([made.id], c, true);
    // Vertical exports of the old cut are left alone on disk.
    await fsp.access(old.file).then(() => core.trash(old.file), () => {});
    for (const s of ['', '-strip']) await fsp.rm(path.join(core.thumbDir, `${id}${s}.jpg`), { force: true });
    core.library.remove(id);
    core.send('library', {});
    return core.library.get(made.id);
  },
});

module.exports = { studioApi, wave };
