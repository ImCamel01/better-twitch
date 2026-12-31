// Videos from anywhere on this computer, listed in the library where they are. The file is the person's own: the app only ever
// reads it. It is never moved, renamed, changed, copied or deleted (see isOwn in library-query.js and where that is asked).
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const cutter = require('./cutter');
const { tools, run } = require('./tools');
const { OWN, isOwn } = require('./library-query');

const norm = (f) => { const p = path.resolve(f).normalize('NFC'); return process.platform === 'linux' ? p : p.toLowerCase(); };

// How the video looks when it plays. Phones store tall videos lying down, with a note to turn them.
async function look(file) {
  const { stdout } = await run(tools.ffprobe, ['-v', 'error', '-show_entries', 'format=duration:stream=codec_type,width,height,avg_frame_rate,r_frame_rate:stream_disposition=attached_pic:stream_side_data=rotation:stream_tags=rotate', '-of', 'json', file]);
  const out = JSON.parse(stdout), v = (out.streams || []).find((s) => s.codec_type === 'video' && !s.disposition?.attached_pic);
  if (!v?.width) return null;
  const turn = Number(v.side_data_list?.find((d) => d.rotation !== undefined)?.rotation ?? v.tags?.rotate ?? 0), lying = Math.abs(turn) % 180 === 90;
  const rate = (r) => { const [a, b] = String(r || '').split('/').map(Number); return a > 0 && b > 0 ? a / b : 0; }, fps = rate(v.avg_frame_rate) || rate(v.r_frame_rate);
  let duration = Number(out.format?.duration) || 0;
  // Some recorders don't write the length down, so the file is read through once to find it.
  if (!duration) { const { stderr } = await run(tools.ffmpeg, ['-hide_banner', '-nostdin', '-i', file, '-map', '0:v:0', '-c', 'copy', '-f', 'null', '-']); const t = [...stderr.matchAll(/time=(\d+):(\d+):([\d.]+)/g)].at(-1); if (t) duration = t[1] * 3600 + t[2] * 60 + Number(t[3]); }
  return { duration, width: lying ? v.height : v.width, height: lying ? v.width : v.height, fps: Math.round(fps > 0 && fps <= 240 ? fps : 0) };
}

function importsApi(core) {
  let line = Promise.resolve();
  const db = core.library.db;

  async function one(file) {
    const name = path.basename(String(file || ''));
    if (!file || !path.isAbsolute(String(file))) throw new Error('Something you dropped is not a file on this computer. Save it to your computer first, then drop it here.');
    file = path.resolve(file);
    const st = await fs.promises.stat(file).catch(() => null);
    if (!st) throw new Error(`"${name}" could not be opened. Check that it is still there and that its drive is plugged in.`);
    if (st.isDirectory()) throw new Error(`"${name}" is a folder. Drop the videos inside it instead.`);
    const rows = db.prepare('SELECT id, file, size, source FROM clips').all(), had = rows.find((r) => norm(r.file) === norm(file));
    if (had) return core.library.get(had.id);
    const v = await look(file).catch(() => null);
    if (!v) throw new Error(`"${name}" is not a video the app can read. It may be damaged, or a different kind of file.`);
    if (!(v.duration >= 0.5)) throw new Error(`"${name}" is too short to make clips from.`);
    // The same video in a new place: its entry follows it, with everything made from it.
    const lost = rows.find((r) => isOwn(r) && r.size === st.size && path.basename(r.file) === name && !fs.existsSync(r.file));
    if (lost) { core.library.update([lost.id], { file }); return core.library.get(lost.id); }
    const id = crypto.randomUUID();
    try { await cutter.previews(file, v.duration, path.join(core.thumbDir, id)); } catch {
      if (!fs.existsSync(path.join(core.thumbDir, `${id}.jpg`))) throw new Error(`"${name}" can't be played. The file looks damaged or is not finished.`);
    }
    return core.library.add({ id, file, title: path.parse(file).name.slice(0, 100), ...v, size: st.size, source: OWN, login: '', channel: 'From your computer', stream_key: 'own-videos', stream_title: 'Your own videos' });
  }

  return {
    // Resolves with { clips, bad }: what is in the library now, and one plain sentence for each file that isn't.
    clipImport: (files) => {
      const job = line.then(async () => {
        const clips = [], bad = [];
        for (const f of [].concat(files || [])) try { const { chat, ...c } = await one(f); if (!clips.some((x) => x.id === c.id)) clips.push(c); } catch (e) { bad.push(e.message); }
        if (clips.length) core.send('library', {});
        return { clips, bad };
      });
      line = job.catch(() => {});
      return job;
    },
  };
}

// Files that may be dragged out of the app. Finder and Explorer can move what is dropped on them, so the person's own files never are.
const dragFiles = (core, ids, ours) => {
  const own = new Set(core.library.db.prepare('SELECT file FROM clips WHERE source = ?').all(OWN).map((r) => path.resolve(r.file)));
  return ids.map((id) => core.library.get(id)?.file || core.vertical?.(id)?.file || (ours(id) && path.resolve(id))).filter((f) => f && !own.has(path.resolve(f)) && fs.existsSync(f));
};

module.exports = { importsApi, look, dragFiles };
