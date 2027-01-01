// Interface calls for downloads: past streams, whole or in part, and clips other people made on Twitch, which also go into the library.
const fs = require('fs');
const crypto = require('crypto');
const { setTimeout: sleep } = require('timers/promises');
const cutter = require('./cutter');
const { Vod } = require('./vod');
const { clean, day, parseLink } = require('./names');
const { fileFor, release } = require('./saves');
const { parseKickLink, clipHost } = require('./kick');
const kickVod = require('./kick-vod');
const { parseYoutubeLink, isYoutube, chosen } = require('./youtube');
const { tools, run } = require('./tools');
const { slugIn } = require('./clip-streamers');

const ACTIVE = ['queued', 'running'];
const stamp = (s) => `${Math.floor(s / 3600)}h${String(Math.floor(s / 60) % 60).padStart(2, '0')}m${String(Math.floor(s % 60)).padStart(2, '0')}s`;
const clock = (s) => (s >= 3600 ? `${Math.floor(s / 3600)}:${String(Math.floor(s / 60) % 60).padStart(2, '0')}` : `${Math.floor(s / 60)}`) + `:${String(Math.floor(s % 60)).padStart(2, '0')}`;

const downloadsApi = (core) => {
  const push = (job) => core.send('download', { ...job });
  const find = (id) => { const d = core.downloads.get(id); if (!d) throw new Error('That download is no longer in the list.'); return d; };

  function next() {
    const all = [...core.downloads.values()];
    let free = core.settings.downloadsAtOnce - all.filter((d) => d.job.state === 'running').length;
    for (const d of all) if (free > 0 && d.job.state === 'queued' && !d.abort.signal.aborted) { free--; work(d); }
  }

  core.on('settings', (s) => { if (s.downloadsAtOnce) next(); });
  const quality = (job) => job.quality || (core.settings.downloadQuality === 'best' ? null : `<=${core.settings.downloadQuality}`);

  async function work(d) {
    const { job, abort } = d;
    job.state = 'running';
    push(job);
    let last = 0;
    const progress = (p) => { Object.assign(job, p); if (Date.now() - last > 400) { last = Date.now(); push(job); } };
    try {
      if (isYoutube(job.url)) await saveYoutube(job, abort.signal, progress);
      else if (parseKickLink(job.url)?.kind === 'vod') await saveKickStream(job, abort.signal, progress);
      else if (parseKickLink(job.url)) await saveKickClip(job, abort.signal, progress);
      else if (job.kind === 'clip') await saveClip(job, abort.signal, progress);
      else if (job.start != null) await savePart(job, abort.signal, progress);
      else await saveStream(job, abort.signal, progress);
      job.size = (await fs.promises.stat(job.file)).size;
      job.percent = 100; job.state = 'done';
    } catch (e) {
      job.state = abort.signal.aborted ? 'cancelled' : 'failed'; job.error = e.message;
    }
    push(job);
    next();
  }

  // A clip's uploader is whoever made the clip; its channel is the streamer.
  const streamerOf = (info, clip) => (clip ? info.channel || info.creator : info.uploader || info.channel || info.creator) || 'Twitch';

  async function about(job) {
    const info = await core.ytdlp.info(job.url);
    job.title = info.title || job.title;
    job.name = streamerOf(info, job.kind === 'clip');
    push(job);
    return { info, at: (info.timestamp || Date.now() / 1000) * 1000, game: info.categories?.[0] || info.chapters?.[0]?.title || '' };
  }
  const fetchFile = async (job, saveAs, facts, signal, onProgress) => {
    signal.throwIfAborted();
    const planned = await fileFor(core, saveAs, { channel: job.name, title: job.title, ...facts });
    const { downloadPieces: pieces, downloadLimit: limit } = core.settings;
    try { return await core.ytdlp.download(job.url, planned.slice(0, -4).replace(/%/g, '%%') + '.%(ext)s', { signal, onProgress, format: quality(job), pieces, limit }); } finally { release(planned); }
  };

  async function saveClip(job, signal, progress) {
    const { info, at, game } = await about(job), slug = slugIn(job.url), who = (await core.twitch.clipOwners([slug]).catch(() => ({})))[slug];
    if (who) { job.name = who.name; push(job); }
    job.file = await fetchFile(job, 'twitchClip', { at, game }, signal, progress);
    const clip = await core.finishClip(job.file, {
      title: job.title, login: who?.login || clean(job.name).toLowerCase(), channel: job.name, clipped_by: who ? who.by : info.uploader || '',
      stream_key: `twitch-${job.name}-${day(at)}`, stream_title: 'Twitch clips', stream_at: at, game, source: 'twitch', source_ref: job.url });
    job.clipId = clip.id;
  }

  async function saveKickClip(job, signal, progress) {
    const c = await core.kick.clip(parseKickLink(job.url).id);
    Object.assign(job, { title: c.title, name: c.name });
    push(job);
    if (!c.media.startsWith(`${clipHost()}/`)) throw new Error('Kick gave no video for this clip.');
    signal.throwIfAborted();
    const at = Date.parse(c.createdAt) || Date.now();
    const file = await fileFor(core, 'kickClip', { channel: c.name, title: c.title, at, game: c.game });
    try {
      progress({ percent: 10 });
      await run(tools.ffmpeg, ['-hide_banner', '-nostdin', '-y', '-i', c.media, '-c', 'copy', '-movflags', '+faststart', file], { signal });
    } catch (e) { await fs.promises.rm(file, { force: true }); throw e; } finally { release(file); }
    job.file = file;
    const clip = await core.finishClip(file, { title: c.title, login: c.login, channel: c.name, stream_key: `kick-${c.name}-${day(at)}`, stream_title: 'Kick clips', stream_at: at, game: c.game, source: 'kick', source_ref: job.url, clipped_by: c.by || '' });
    job.clipId = clip.id;
  }

  // A whole YouTube video or a part of it. Either way it goes into the library, under the channel's name.
  async function saveYoutube(job, signal, progress) {
    const { id } = parseYoutubeLink(job.url), v = await core.youtube.video(id, { signal }), part = job.start != null, end = part ? Math.min(job.end, v.duration || job.end) : null;
    signal.throwIfAborted();
    Object.assign(job, { title: v.title, name: v.name });
    push(job);
    if (part && end - job.start < 0.5) throw new Error('That range is outside the video.');
    // Twice over: the picture and sound come in first and are then joined.
    const size = (chosen(v.qualities, quality(job))?.size || 0) * (part && v.duration ? (end - job.start) / v.duration : 1), root = core.settings.clipsDir;
    const disk = await fs.promises.mkdir(root, { recursive: true }).then(() => fs.promises.statfs(root)).catch(() => null);
    if (disk && size * 2.1 > disk.bavail * disk.bsize) throw new Error(`This needs about ${(size * 2.1 / 1e9).toFixed(1)} GB of free space and your drive has ${(disk.bavail * disk.bsize / 1e9).toFixed(1)} GB. Make some room, or download a part of it.`);
    const { downloadPieces: pieces, downloadLimit: limit } = core.settings;
    const planned = await fileFor(core, 'youtube', { channel: v.name, title: v.title, at: v.at, stream: v.title, ...(part && { suffix: `${stamp(job.start)} to ${stamp(end)}` }) });
    try {
      job.file = await core.withTmp((tmp) => core.youtube.download({ id, out: planned, tmp, quality: quality(job), start: job.start, end, pieces, limit, signal, onProgress: progress }));
    } finally { release(planned); }
    const clip = await core.finishClip(job.file, { title: part ? `${v.title.slice(0, 80)} (${clock(job.start)} to ${clock(end)})` : v.title, login: v.login, channel: v.name, stream_key: `${v.login}-${day(v.at)}`, stream_title: 'YouTube videos', stream_at: v.at, game: '', source: 'youtube', source_ref: job.url });
    job.clipId = clip.id;
  }

  async function saveKickStream(job, signal, progress) {
    const id = parseKickLink(job.url).id, v = await kickVod.video(core.kick, id), at = Date.parse(v.publishedAt), part = job.start != null;
    Object.assign(job, { title: v.title || job.title, name: v.name });
    push(job);
    const end = part ? Math.min(job.end, v.duration) : v.duration;
    if (part && end - job.start < 0.5) throw new Error('That range is outside the stream.');
    const file = await fileFor(core, part ? 'part' : 'stream', { channel: v.name, at, stream: v.title, title: v.title || 'Stream', game: v.game, ...(part && { suffix: `${stamp(job.start)} to ${stamp(end)}` }) });
    try {
      await kickVod.download({ kick: core.kick, id, quality: quality(job), start: part ? job.start : 0, end, out: file, signal, onPercent: (percent) => progress({ percent }) });
    } catch (e) { await fs.promises.rm(file, { force: true }); throw e; } finally { release(file); }
    job.file = file;
  }

  async function saveStream(job, signal, progress) {
    const { at, game } = await about(job);
    job.file = await fetchFile(job, 'stream', { at, game, stream: job.title }, signal, progress);
  }

  // Fetches only the pieces of the stream inside the range, several at a time, then joins them without re-encoding.
  async function savePart(job, signal, progress) {
    const v = new Vod({ id: parseLink(job.url).id, ytdlp: core.ytdlp, quality: quality(job) });
    await v.open();
    signal.throwIfAborted();
    Object.assign(job, { title: v.meta.title || job.title, name: v.meta.name || 'Twitch' });
    const end = Math.min(job.end, v.duration);
    if (end - job.start < 0.5) throw new Error('That range is outside the stream.');
    const total = v.pl.segments.filter((s) => s.t + s.dur > job.start && s.t < end).length || 1;
    const began = Date.now(), fetchPiece = v.fetch.bind(v);
    const limit = () => core.settings.downloadLimit * 1048576;
    let got = 0, bytes = 0;
    v.fetch = async (url) => {
      signal.throwIfAborted();
      const b = await fetchPiece(url);
      signal.throwIfAborted();
      got++; bytes += b.length;
      const early = limit() && (bytes / limit()) * 1000 - (Date.now() - began);
      if (early > 0) await sleep(early, null, { signal });
      const secs = Math.max(0.5, (Date.now() - began) / 1000);
      progress({ percent: Math.min(99, Math.round((got / total) * 100)), speed: `${(bytes / 1048576 / secs).toFixed(1)}MiB/s`, eta: clock(Math.max(0, total - got) * (secs / got)) });
      return b;
    };
    await core.withTmp(async (dir) => {
      const runs = await v.runs(job.start, end, dir, limit() ? Math.min(2, core.settings.downloadPieces) : core.settings.downloadPieces);
      const file = await fileFor(core, 'part', { channel: job.name, at: v.meta.startedAt, stream: job.title, title: job.title, game: v.meta.chapters.find((c) => job.start >= c.start && job.start < c.end)?.title,
        suffix: `${stamp(job.start)} to ${stamp(end)}` });
      try { await cutter.cut({ runs, start: job.start * 1000, end: end * 1000, exact: false, out: file, dir }); } finally { release(file); }
      if (signal.aborted) { await fs.promises.rm(file, { force: true }); signal.throwIfAborted(); }
      job.file = file;
    });
  }

  return {
    // start and end are seconds into a past stream. Leave them out for the whole thing. quality is a format id from linkInfo.
    download: ({ url, title, name, quality, start, end }) => {
      const link = parseYoutubeLink(url) || parseKickLink(url || '') || parseLink(url || '');
      if (!link || link.kind === 'channel') throw new Error('Paste a Twitch or Kick video or clip link, or a YouTube video.');
      const part = link.kind !== 'clip' && start != null && end != null;
      if (part && !(start >= 0 && end - start >= 0.5)) throw new Error('The start has to come before the end.');
      if (quality != null && !/^[\w.+-]+$/.test(quality)) throw new Error('That quality is not available.');
      const job = { id: crypto.randomUUID(), url: link.kind !== 'vod' ? link.url : kickVod.isKickVod(link.id) ? `https://kick.com/${link.id.split('~')[1]}/videos/${link.id.split('~')[2]}` : `https://www.twitch.tv/videos/${link.id}`, kind: link.kind, title: title || url, name: name || '',
        quality: quality || null, start: part ? start : null, end: part ? end : null, percent: 0, state: 'queued', at: Date.now() };
      const same = [...core.downloads.values()].find((d) => ACTIVE.includes(d.job.state) && ['url', 'start', 'end', 'quality'].every((k) => d.job[k] === job[k]));
      if (same) return same.job.id;
      core.downloads.set(job.id, { job, abort: new AbortController() });
      push(job);
      next();
      return job.id;
    },
    downloads: () => [...core.downloads.values()].map((d) => ({ ...d.job })),
    cancelDownload: (id) => {
      const d = core.downloads.get(id);
      if (!d) return;
      d.abort.abort();
      if (d.job.state === 'queued') { d.job.state = 'cancelled'; push(d.job); }
    },
    retryDownload: (id) => {
      const d = find(id);
      if (ACTIVE.includes(d.job.state)) return;
      d.abort = new AbortController();
      Object.assign(d.job, { state: 'queued', percent: 0, speed: null, eta: null, error: null, file: null });
      push(d.job);
      next();
    },
    // Takes it off the list. The file stays. Screens see one last event with state "removed".
    removeDownload: (id) => {
      const d = find(id);
      if (ACTIVE.includes(d.job.state)) throw new Error('Cancel it first.');
      core.downloads.delete(id);
      push({ ...d.job, state: 'removed' });
    },
    // What a video or clip link points at, with the qualities it comes in. src plays a clip directly.
    linkInfo: async (url) => {
      const yt = parseYoutubeLink(url);
      if (yt) { const { title, name, duration, chapters, qualities } = await core.youtube.video(yt.id); return { kind: 'video', site: 'youtube', id: yt.id, at: yt.at, url: yt.url, title, name, duration, chapters, qualities, src: null }; }
      const kick = parseKickLink(url || '');
      if (kick?.kind === 'clip') {
        const c = await core.kick.clip(kick.id);
        return { kind: 'clip', url: kick.url, at: 0, title: c.title, name: c.name, duration: c.duration, chapters: [], qualities: [],
          src: c.media.startsWith(`${clipHost()}/`) ? `${core.base}/kc/${c.media.slice(clipHost().length + 1)}` : null };
      }
      if (kick?.kind === 'vod') {
        const v = await kickVod.video(core.kick, kick.id), formats = await kickVod.formatsOf(core.kick, v.master);
        return { kind: 'vod', id: kick.id, at: kick.at, url, title: v.title, name: v.name, duration: v.duration, chapters: [], qualities: formats.map(({ id, height, fps, codec }) => ({ id, height, fps, codec })), src: null };
      }
      const link = parseLink(url || '');
      if (!link || link.kind === 'channel') throw new Error('Paste a Twitch or Kick video or clip link, or a YouTube video.');
      const { info, formats } = await core.ytdlp.resolve(link.kind === 'clip' ? link.url : `https://www.twitch.tv/videos/${link.id}`);
      return { kind: link.kind, id: link.id || null, at: link.at || 0, url: link.url || `https://www.twitch.tv/videos/${link.id}`, title: info.title || '', name: streamerOf(info, link.kind === 'clip'),
        duration: info.duration || 0, chapters: (info.chapters || []).filter((c) => c.end_time > c.start_time).map((c) => ({ start: c.start_time, end: c.end_time, title: c.title })),
        qualities: formats.map(({ id, height, fps, codec }) => ({ id, height, fps, codec })), src: link.kind === 'clip' ? (formats.find((f) => f.codec === 'h264') || formats[0]).url : null };
    },
  };
};

module.exports = { downloadsApi };
