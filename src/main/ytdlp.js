// Everything that goes through yt-dlp: turning Twitch links into playable formats, and downloads.
const fs = require('fs');
const path = require('path');
const { tools, run } = require('./tools');
const { sortFormats, codecOf } = require('./hls');

class YtDlp {
  constructor(dataDir) {
    this.cookieFile = path.join(dataDir, 'twitch-cookies.txt');
    this.token = null;
  }

  // Signing in lets yt-dlp use the account's own subs and Turbo.
  setToken(token) {
    this.token = token || null;
    if (!token) { fs.rmSync(this.cookieFile, { force: true }); return; }
    fs.writeFileSync(this.cookieFile,
      `# Netscape HTTP Cookie File\n.twitch.tv\tTRUE\t/\tTRUE\t${Math.floor(Date.now() / 1000) + 86400 * 30}\tauth-token\t${token}\n`,
      { mode: 0o600 });
  }

  base() {
    return ['--no-warnings', '--no-playlist', '--ignore-config', ...(this.token ? ['--cookies', this.cookieFile] : [])];
  }

  async resolve(url) {
    const { stdout } = await run(tools.ytdlp, [...this.base(), '-J', '--', url]);
    const info = JSON.parse(stdout);
    const formats = sortFormats((info.formats || [])
      .filter((f) => f.url && f.vcodec !== 'none' && f.height)
      .map((f) => ({
        id: f.format_id, url: f.url, height: f.height, lines: Math.min(f.height, f.width || f.height), fps: Math.round(f.fps || 30),
        codec: codecOf(f.vcodec || ''),
        portrait: f.aspect_ratio < 1, bitrate: f.tbr || 0, headers: f.http_headers || {},
      })));
    if (!formats.length) throw new Error('yt-dlp found no video in this link.');
    return { info, formats };
  }

  // h264 plays and edits everywhere, so it wins unless the person picks something else.
  // wanted is a format's id, or '<=720' for the best one up to 720p.
  static pick(formats, wanted) {
    const most = Number(/^<=(\d+)$/.exec(wanted || '')?.[1]);
    if (most) { const fit = formats.filter((f) => (f.lines || f.height) <= most); return fit.find((f) => f.codec === 'h264') || fit[0] || formats.at(-1); }
    return formats.find((f) => f.id === wanted) || formats.find((f) => f.codec === 'h264') || formats[0];
  }

  async download(url, outTemplate, { onProgress, signal, format, pieces = 8, limit = 0 } = {}) {
    let file = null;
    const most = /^<=(\d+)$/.exec(format || '')?.[1];
    await run(tools.ytdlp, [
      ...this.base(), '--newline', '--progress', '--ffmpeg-location', tools.ffmpeg || 'ffmpeg',
      '-f', `${format && !most ? `${format}/` : ''}b[vcodec^=avc1]/b/bv*+ba`, '--merge-output-format', 'mp4', '-N', String(pieces), ...(most ? ['-S', `res:${most}`] : []),
      ...(limit ? ['-r', String(Math.max(1024, Math.round((limit * 1048576) / pieces)))] : []), // yt-dlp counts the limit for each piece
      '--progress-template', 'download:BTP %(progress._percent_str)s|%(progress._speed_str)s|%(progress._eta_str)s',
      '--print', 'after_move:BTF %(filepath)s', '-o', outTemplate, '--', url,
    ], {
      signal,
      onLine: (l) => {
        if (l.startsWith('BTF ')) file = l.slice(4).trim();
        const m = l.match(/^BTP\s*([\d.]+)%\|(.*)\|(.*)$/);
        if (m) onProgress?.({ percent: Number(m[1]), speed: m[2].trim(), eta: m[3].trim() });
      },
    });
    if (!file) throw new Error('yt-dlp finished but did not report a file.');
    return file;
  }

  async info(url) {
    const { stdout } = await run(tools.ytdlp, [...this.base(), '-J', '--', url]);
    return JSON.parse(stdout);
  }

  async version() { return (await run(tools.ytdlp, ['--version'])).stdout.trim(); }
}

module.exports = { YtDlp };
