// YouTube: which links are videos, how one is saved, and what to say when it can't be.
// Nobody is signed in here, and nothing gets around a sign-in or a robot check: a video YouTube won't hand out is explained and left alone.
const path = require('path');
const { tools, run } = require('./tools');
const { newest, renew } = require('./youtube-tool');

const PREFIX = 'youtube~';
const ID = /^[\w-]{11}$/;
const KEEP = 10 * 60000;

// { kind: 'video', site, id, url, at, short }, or null when it isn't a YouTube link. A YouTube link to anything but a video throws.
function parseYoutubeLink(text) {
  const s = String(text || '').trim();
  let u;
  try { u = new URL(/^[a-z]+:\/\//i.test(s) ? s : `https://${s}`); } catch { return null; }
  const host = u.hostname.toLowerCase().replace(/^(www|m|music)\./, ''), parts = u.pathname.split('/').filter(Boolean);
  if (!['http:', 'https:'].includes(u.protocol) || !['youtube.com', 'youtube-nocookie.com', 'youtu.be'].includes(host)) return null;
  const id = host === 'youtu.be' ? parts[0] : ['shorts', 'live', 'embed', 'v'].includes(parts[0]) ? parts[1] : parts[0] === 'watch' ? u.searchParams.get('v') : null;
  if (!ID.test(id || '')) throw new Error('That YouTube link is not one video. Open the video you want on YouTube, copy its link and paste it here.');
  const short = parts[0] === 'shorts', t = /^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s?)?$/.exec(u.searchParams.get('t') || u.searchParams.get('start') || '');
  return { kind: 'video', site: 'youtube', id, short, url: short ? `https://www.youtube.com/shorts/${id}` : `https://www.youtube.com/watch?v=${id}`, at: t ? (+t[1] || 0) * 3600 + (+t[2] || 0) * 60 + (+t[3] || 0) : 0 };
}
const isYoutube = (text) => { try { return !!parseYoutubeLink(text); } catch { return false; } };

// What yt-dlp said, in plain words. The first match wins, so the exact ones come first.
const SAYS = [
  [/not a bot|unusual traffic|captcha/i, 'YouTube is checking for robots and wants a sign-in, which Harvest does not do. Wait an hour or so and try again. If you own the video, you can also download it in YouTube Studio and drop the file in.'],
  [/confirm your age|age.?restricted|inappropriate for some users/i, 'YouTube only shows this video to adults who are signed in, so Harvest can\'t download it.'],
  [/members.?only|join this channel|available to this channel's members/i, 'This video is only for members of the channel, so Harvest can\'t download it.'],
  [/private video|video is private/i, 'This video is private, so Harvest can\'t download it. If it is yours, set it to Unlisted on YouTube and try again.'],
  [/requires payment|\brent(al)?\b|purchase|music premium/i, 'This video has to be paid for on YouTube, so Harvest can\'t download it.'],
  [/\bdrm\b/i, 'This video is copy protected, so Harvest can\'t download it.'],
  [/live event will begin|premieres? (in|will)|will begin (in|shortly)|offline/i, 'This video has not started yet. Try again once it is over.'],
  [/recording is not available/i, 'YouTube has no recording of this live stream.'],
  [/(your|this) country|your location|geo.?restrict/i, 'This video is blocked in your country, so Harvest can\'t download it.'],
  [/copyright|blocked it/i, 'YouTube has blocked this video because of a copyright claim.'],
  [/removed|terminated|no longer available|deleted|closed/i, 'This video was taken off YouTube.'],
  [/429|too many requests|rate.?limit/i, 'YouTube wants a break from this computer. Wait an hour or so and try again.'],
  [/no space left|ENOSPC|not enough space/i, 'There is not enough free space on your drive for this video.'],
  [/getaddrinfo|name resolution|resolve host|timed? ?out|connection|network|unreachable|urlopen/i, 'Harvest couldn\'t reach YouTube. Check your internet and try again.'],
  [/unavailable|not available|does not exist|incomplete youtube id/i, 'YouTube says this video is not available. Check that the link still opens in your browser.'],
];
// YouTube changed something, which a newer yt-dlp usually fixes.
const STALE = /403|forbidden|requested format|unable to (extract|download)|nsig|signature|player response|page needs to be reloaded|challenge|only images/i;
function explain(e) {
  const t = `${e?.message || ''}`, found = SAYS.find(([re]) => re.test(t)), stale = STALE.test(t) && (!found || found === SAYS.at(-1));
  const text = stale ? 'YouTube changed something and this video didn\'t come through. Try again later. Harvest gets the fix by itself when "Keep YouTube downloads working" is on in Settings, Downloads.'
    : found ? found[1] : 'YouTube didn\'t give Harvest this video. Try again in a few minutes.';
  return Object.assign(new Error(text), { plain: true, stale, said: t });
}

const CODEC = { h264: 'avc1', vp9: 'vp0?9', av1: 'av01' };
const codecOf = (v) => (/^avc1/.test(v) ? 'h264' : /^vp0?9/.test(v) ? 'vp9' : /^av01/.test(v) ? 'av1' : null);
const SOUND = 'ba[acodec^=mp4a][audio_channels<=2]';
// h264 plays and edits everywhere, so it is asked for first; YouTube has it up to 1080p. wanted: null, '<=720', or an id from qualities().
// part: pieces of a video come as a playlist, which is many times faster than reaching into the one big file.
function selector(wanted, part) {
  const m = /^(h264|vp9|av1)-(\d+)-(\d+)$/.exec(wanted || ''), one = m && `bv*[vcodec~='^${CODEC[m[1]]}'][height=${m[2]}][fps=${m[3]}]`, best = 'bv*[vcodec^=avc1]';
  const video = [one, best].filter(Boolean).flatMap((v) => (part ? [`${v}[protocol^=m3u8]`, v] : [`${v}[protocol^=http]`, v]));
  return [...video.map((v) => `${v}+${SOUND}`), ...video.map((v) => `${v}+ba`), 'bv*+ba', 'b', 'bv*'].join('/');
}

// One line for each size, best first. Sizes above 1080p only come in newer formats.
function qualities(info) {
  const all = (info.formats || []).filter((f) => f.vcodec && f.vcodec !== 'none' && f.height && f.width && Math.min(f.height, f.width) >= 240 && (!f.dynamic_range || f.dynamic_range === 'SDR'))
    .map((f) => ({ codec: codecOf(f.vcodec), tall: f.height, height: Math.min(f.height, f.width), fps: Math.round(f.fps || 30), size: f.filesize || f.filesize_approx || 0, http: /^http/.test(f.protocol || '') })).filter((f) => CODEC[f.codec]);
  const rank = (f) => Object.keys(CODEC).indexOf(f.codec) * 2 + (f.http ? 0 : 1), by = new Map();
  for (const f of all.sort((a, b) => rank(a) - rank(b))) { const k = `${f.height}-${f.fps > 30}`; if (!by.has(k)) by.set(k, f); }
  const sound = Math.max(0, ...(info.formats || []).filter((f) => /^mp4a/.test(f.acodec || '') && f.vcodec === 'none' && (f.audio_channels || 2) <= 2).map((f) => f.filesize || 0));
  return [...by.values()].sort((a, b) => b.height - a.height || b.fps - a.fps).map((f) => ({ id: `${f.codec}-${f.tall}-${f.fps}`, height: f.height, fps: f.fps, codec: f.codec, size: f.size ? f.size + sound : 0 }));
}
// The one selector() ends up with, to say how big the file will be.
const chosen = (list, wanted) => {
  const most = Number(/^<=(\d+)$/.exec(wanted || '')?.[1]) || Infinity, h264 = list.filter((q) => q.codec === 'h264');
  return list.find((q) => q.id === wanted) || h264.find((q) => q.height <= most) || h264.at(-1) || list[0] || null;
};

class YouTube {
  constructor(core) { this.core = core; this.seen = new Map(); }

  // YouTube's player needs a JavaScript engine to answer its questions. The app carries one already: itself, started as plain Node.
  start(args, opts) {
    return run(newest(this.core.dataDir), ['--ignore-config', '--no-warnings', '--no-playlist', '--encoding', 'utf-8', '--no-js-runtimes', '--js-runtimes', `node:${process.execPath}`, ...args],
      { ...opts, env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' } });
  }

  // Tries once more when YouTube changed something and a newer yt-dlp is out.
  async ask(args, opts = {}) {
    if (this.core.settings.youtubeUpdates) renew(this.core.dataDir).catch(() => {});
    try { return await this.start(args, opts); } catch (e) {
      if (opts.signal?.aborted) throw e;
      const said = explain(e);
      console.error('youtube', said.said);
      if (!said.stale || !this.core.settings.youtubeUpdates || !await renew(this.core.dataDir, true).catch(() => false)) throw said;
      try { return await this.start(args, opts); } catch (again) { throw opts.signal?.aborted ? again : explain(again); }
    }
  }

  async video(id, { signal } = {}) {
    const had = this.seen.get(id);
    if (had && Date.now() - had.at < KEEP) return had.info;
    const { stdout } = await this.ask(['-J', '--', `https://www.youtube.com/watch?v=${id}`], { signal });
    const info = JSON.parse(stdout) || {};
    if (info.is_live || info.live_status === 'is_live') throw new Error('This is live right now. Try again once the stream is over.');
    if (info.live_status === 'is_upcoming') throw new Error('This video has not started yet. Try again once it is over.');
    if (info.live_status === 'post_live') throw new Error('This live stream just ended and YouTube is still getting it ready. Try again in a few hours.');
    if (!info.formats?.some((f) => f.vcodec && f.vcodec !== 'none')) throw new Error('YouTube gave no video for this link.');
    const handle = String(info.uploader_id || info.channel_id || '').replace(/^@/, '').toLowerCase();
    const lean = { id, title: info.title || 'YouTube video', name: info.channel || info.uploader || 'YouTube', login: PREFIX + (handle || 'unknown'), duration: info.duration || 0, at: (info.timestamp || Date.parse(String(info.upload_date || '').replace(/^(\d{4})(\d\d)(\d\d)$/, '$1-$2-$3T12:00')) / 1000 || Date.now() / 1000) * 1000,
      chapters: (info.chapters || []).filter((c) => c.end_time > c.start_time).map((c) => ({ start: c.start_time, end: c.end_time, title: c.title })), qualities: qualities(info) };
    this.seen.set(id, { at: Date.now(), info: lean });
    if (this.seen.size > 50) this.seen.delete(this.seen.keys().next().value);
    return lean;
  }

  // out is a path the app picked. Everything unfinished stays in tmp, so stopping leaves nothing behind.
  async download({ id, out, tmp, quality, start, end, pieces = 8, limit = 0, signal, onProgress }) {
    let file = null;
    const most = /^<=(\d+)$/.exec(quality || '')?.[1], part = start != null, name = path.basename(out).replace(/\.mp4$/, '').replace(/%/g, '%%');
    await this.ask(['--newline', '--progress', '--ffmpeg-location', tools.ffmpeg || 'ffmpeg', '-f', selector(most ? null : quality, part), ...(most ? ['-S', `res:${most}`] : []),
      '--merge-output-format', 'mp4', '--remux-video', 'mp4', '--no-mtime', '-N', String(pieces), ...(limit ? ['-r', String(Math.max(1024, Math.round((limit * 1048576) / pieces)))] : []),
      ...(part ? ['--download-sections', `*${start}-${end}`] : []),
      '--progress-template', 'download:BTP %(info.vcodec)s|%(progress._percent_str)s|%(progress._speed_str)s|%(progress._eta_str)s', '--print', 'after_move:BTF %(filepath)s',
      '-P', `home:${path.dirname(out)}`, '-P', `temp:${tmp}`, '-o', `${name}.%(ext)s`, '--', `https://www.youtube.com/watch?v=${id}`], {
      signal,
      onLine: (l) => {
        if (l.startsWith('BTF ')) file = l.slice(4).trim();
        const m = l.match(/^BTP (.*?)\|\s*([\d.]+)%\|(.*)\|(.*)$/);
        // The picture comes first and is nearly all of it, then the sound.
        if (m) onProgress?.(m[1] === 'none' ? { percent: 95 + Number(m[2]) * 0.04, speed: null, eta: null } : { percent: Number(m[2]) * 0.95, speed: m[3].trim(), eta: m[4].trim() });
      },
    });
    if (!file) throw new Error('The video was downloaded, but its file could not be found.');
    return file;
  }
}

module.exports = { YouTube, parseYoutubeLink, isYoutube, explain, selector, qualities, chosen, PREFIX };
