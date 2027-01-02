// Serves buffers, past streams and saved clips to the app's own window.
// Only listens on this computer, and every path starts with a secret made at launch.
const http = require('http');
const fs = require('fs');
const path = require('path');
const cutter = require('./cutter');
const crypto = require('crypto');
const { clipHost } = require('./kick');

const TYPES = { '.ts': 'video/mp2t', '.m4s': 'video/mp4', '.mp4': 'video/mp4', '.mov': 'video/mp4', '.m4v': 'video/mp4', '.webm': 'video/webm', '.jpg': 'image/jpeg', '.mkv': 'video/x-matroska', '.mp3': 'audio/mpeg', '.m4a': 'audio/mp4', '.wav': 'audio/wav' };

function sendFile(req, res, file) {
  fs.stat(file, (err, st) => {
    if (err) { res.writeHead(404); return res.end(); }
    const type = TYPES[path.extname(file).toLowerCase()] || 'application/octet-stream';
    const m = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range || '');
    let start = 0, end = st.size - 1;
    if (m && (m[1] || m[2])) {
      if (m[1]) { start = Number(m[1]); if (m[2]) end = Math.min(end, Number(m[2])); } else start = Math.max(0, st.size - Number(m[2]));
      if (start > end) { res.writeHead(416, { 'Content-Range': `bytes */${st.size}` }); return res.end(); }
      res.writeHead(206, { 'Content-Type': type, 'Content-Length': end - start + 1, 'Content-Range': `bytes ${start}-${end}/${st.size}`, 'Accept-Ranges': 'bytes' });
    } else res.writeHead(200, { 'Content-Type': type, 'Content-Length': st.size, 'Accept-Ranges': 'bytes' });
    const s = fs.createReadStream(file, { start, end });
    s.on('error', () => res.destroy());
    res.on('close', () => s.destroy());
    s.pipe(res);
  });
}

function startServer(core) {
  const secret = crypto.randomBytes(16).toString('hex');
  const server = http.createServer(async (req, res) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Cache-Control', 'no-store');
    try {
      const url = new URL(req.url, 'http://x');
      const [key, kind, id, what, item] = url.pathname.slice(1).split('/').map(decodeURIComponent);
      const nope = () => { res.writeHead(404); res.end(); };
      if (key !== secret) return nope();
      const m3u8 = (t) => { res.writeHead(200, { 'Content-Type': 'application/vnd.apple.mpegurl' }); res.end(t); };
      if (kind === 'live') {
        const rec = core.recorders.get(id);
        if (!rec) return nope();
        if (what === 'index.m3u8') {
          await rec.waitFor(Number(url.searchParams.get('_HLS_msn') || 0));
          return rec.segments.length ? m3u8(rec.playlist()) : nope();
        }
        if (what === 'init' && /^init-\d+\.mp4$/.test(item)) return sendFile(req, res, path.join(rec.dir, item));
        const seg = rec.segment(parseInt(item, 10));
        return seg ? sendFile(req, res, seg.file) : nope();
      }
      // Kick's clip server won't answer the window directly, so a clip being previewed comes through here.
      if (kind === 'kc') {
        const rest = url.pathname.split('/').slice(3).join('/');
        if (!/^clips\/[\w\-/]+\.(m3u8|ts)$/.test(rest)) return nope();
        const r = await core.kick.fetcher(`${clipHost()}/${rest}`, { signal: AbortSignal.timeout(20000) });
        if (!r.ok) return nope();
        const body = Buffer.from(await r.arrayBuffer());
        res.writeHead(200, { 'Content-Type': rest.endsWith('.ts') ? 'video/mp2t' : 'application/vnd.apple.mpegurl', 'Content-Length': body.length });
        return res.end(body);
      }
      if (kind === 'vod') {
        const vod = core.vods.get(id);
        if (!vod) return nope();
        if (what === 'index.m3u8') return m3u8(await vod.playlist());
        const i = parseInt(item, 10);
        if (!vod.pl.segments[i]) return nope();
        const body = what === 'init' ? await vod.init(i) : await vod.body(i);
        res.writeHead(200, { 'Content-Type': TYPES[path.extname(item)] || 'video/mp4', 'Content-Length': body.length });
        return res.end(body);
      }
      const file = kind === 'clip' ? core.library.get(id)?.file : kind === 'vertical' ? core.vertical?.(id)?.file
        : kind === 'find' ? core.tracker.finds.raw(id)?.file
        : kind === 'voice' && /^[\da-f]{20}-\d{1,3}$/.test(id) ? path.join(core.voices.cache, `${id}.wav`)
        : kind === 'music' ? core.editMusic?.(id)
        : kind === 'graphic' && /^[\w-]+$/.test(id) ? path.join(core.dataDir, 'auto-graphics', `${id}.webm`)
        : kind === 'thumb' && /^[\w-]+$/.test(id) ? path.join(core.thumbDir, `${id}.jpg`) : null;
      // A clip whose picture was never made gets one the first time it is asked for.
      if (kind === 'thumb' && file && !fs.existsSync(file)) {
        const clip = core.library.get(id);
        if (clip?.file && fs.existsSync(clip.file)) await cutter.previews(clip.file, clip.duration, path.join(core.thumbDir, id)).catch(() => {});
      }
      return file ? sendFile(req, res, file) : nope();
    } catch (e) {
      if (!res.headersSent) res.writeHead(502);
      res.end(e.message);
    }
  });
  return new Promise((resolve, reject) => {
    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => resolve({ server, base: `http://127.0.0.1:${server.address().port}/${secret}` }));
  });
}

module.exports = { startServer };
