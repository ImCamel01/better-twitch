// Past broadcasts: yt-dlp finds the video, the player and the clipper both read its segments through here.
const fsp = require('fs').promises;
const path = require('path');
const { parseMedia } = require('./hls');
const { YtDlp } = require('./ytdlp');

class Vod {
  constructor({ id, ytdlp, quality }) { Object.assign(this, { id, ytdlp, quality }); }

  async open() {
    const { info, formats } = await this.ytdlp.resolve(`https://www.twitch.tv/videos/${this.id}`);
    this.formats = formats;
    this.format = YtDlp.pick(formats, this.quality);
    this.audio = (info.formats || []).find((f) => f.vcodec === 'none' && f.acodec !== 'none' && f.protocol !== 'mhtml' && /^http/.test(f.url)) || null;
    this.meta = {
      id: this.id, title: info.title || '', name: info.uploader || '', login: info.uploader_id || '',
      startedAt: (info.timestamp || 0) * 1000, duration: info.duration || 0,
      chapters: (info.chapters || []).map((c) => ({ start: c.start_time, end: c.end_time, title: c.title })),
    };
    // Twitch's sheet of small pictures, for quick looks along the timeline.
    const sb = (info.formats || []).filter((f) => f.protocol === 'mhtml' && f.fragments?.length && f.fps > 0 && f.width >= 160).sort((a, b) => a.width - b.width)[0];
    if (sb) this.meta.board = { width: sb.width, height: sb.height, cols: sb.columns, rows: sb.rows, each: 1 / sb.fps, count: Math.ceil(info.duration * sb.fps), images: sb.fragments.map((f) => f.url) };
    await this.refresh();
    return this.describe();
  }

  describe() {
    return { ...this.meta, quality: this.format.id, duration: this.duration, recording: !this.pl.ended,
      qualities: this.formats.map(({ id, height, fps, codec }) => ({ id, height, fps, codec })) };
  }

  async setQuality(id) { this.format = YtDlp.pick(this.formats, id); this.pl = null; await this.refresh(); }

  async refresh() {
    if (this.pl?.ended) return;
    const r = await fetch(this.format.url, { headers: this.format.headers, signal: AbortSignal.timeout(15000) });
    if (!r.ok) throw new Error(`Twitch answered ${r.status} for this video.`);
    const pl = parseMedia(await r.text(), this.format.url);
    let t = 0;
    for (const s of pl.segments) { s.t = t; t += s.dur; }
    this.pl = pl; this.duration = t;
  }

  async playlist() {
    await this.refresh().catch(() => {});
    const out = ['#EXTM3U', '#EXT-X-VERSION:7', `#EXT-X-TARGETDURATION:${Math.ceil(Math.max(...this.pl.segments.map((s) => s.dur)))}`,
      '#EXT-X-MEDIA-SEQUENCE:0', '#EXT-X-PLAYLIST-TYPE:' + (this.pl.ended ? 'VOD' : 'EVENT')];
    let map = null;
    this.pl.segments.forEach((s, i) => {
      if (s.disc && i) out.push('#EXT-X-DISCONTINUITY');
      if (s.map && s.map !== map) { map = s.map; out.push(`#EXT-X-MAP:URI="init/${i}?f=${this.format.id}"`); }
      out.push(`#EXTINF:${s.dur.toFixed(3)},`, `seg/${i}.${s.map ? 'm4s' : 'ts'}?f=${this.format.id}`);
    });
    if (this.pl.ended) out.push('#EXT-X-ENDLIST');
    return out.join('\n') + '\n';
  }

  async fetch(url) {
    for (let i = 0; ; i++) {
      try {
        const r = await fetch(url, { headers: this.format.headers, signal: AbortSignal.timeout(30000) });
        if (!r.ok) throw new Error(`Twitch answered ${r.status} for part of this video.`);
        return Buffer.from(await r.arrayBuffer());
      } catch (e) { if (i >= 2) throw e; }
    }
  }

  body(i) { return this.fetch(this.pl.segments[i].url); }
  init(i) { return this.fetch(this.pl.segments[i].map); }

  // Downloads just the segments a clip needs. start/end are seconds into the video.
  async runs(start, end, dir, atOnce = 6) {
    const need = this.pl.segments.filter((s) => s.t + s.dur > start + 0.02 && s.t < end - 0.02);
    if (!need.length) throw new Error('That range is outside the video.');
    const runs = [];
    const inits = new Map();
    const queue = need.map((s) => ({ s, file: path.join(dir, `v${s.seq}.${s.map ? 'm4s' : 'ts'}`) }));
    let next = 0;
    await Promise.all(Array.from({ length: atOnce }, async () => {
      while (next < queue.length) { const q = queue[next++]; await fsp.writeFile(q.file, await this.fetch(q.s.url)); }
    }));
    let prev = null;
    for (const { s, file } of queue) {
      let init = null;
      if (s.map) {
        if (!inits.has(s.map)) { const f = path.join(dir, `vi${inits.size}.mp4`); await fsp.writeFile(f, await this.fetch(s.map)); inits.set(s.map, f); }
        init = inits.get(s.map);
      }
      if (!prev || s.disc || s.map !== prev.map) runs.push({ gen: 0, init, files: [], start: s.t * 1000, dur: 0 });
      runs.at(-1).files.push(file); runs.at(-1).dur += s.dur;
      prev = s;
    }
    return runs;
  }
}

module.exports = { Vod };
