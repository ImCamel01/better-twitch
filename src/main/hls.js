// Small HLS parser that understands Twitch's extras: prefetch segments and stitched ads.
const attrs = (s) => {
  const out = {};
  for (const m of s.matchAll(/([A-Z0-9-]+)=("([^"]*)"|[^,]*)/g)) out[m[1]] = m[3] ?? m[2];
  return out;
};

function parseMedia(text, baseUrl) {
  const abs = (u) => new URL(u, baseUrl).href;
  const pl = { targetDuration: 2, mediaSeq: 0, segments: [], ended: false };
  const ads = [];
  let dur = null, title = '', pdt = null, disc = false, map = null;

  const inAd = (t) => t != null && ads.some((a) => t >= a.start - 50 && t < a.end - 50);

  for (const raw of text.split('\n')) {
    const line = raw.trim();
    if (!line) continue;
    if (!line.startsWith('#')) {
      pl.segments.push({
        seq: pl.mediaSeq + pl.segments.length, url: abs(line), dur: dur ?? pl.targetDuration,
        title, pdt, disc, map, prefetch: false,
      });
      if (pdt != null) pdt += (dur ?? pl.targetDuration) * 1000;
      dur = null; title = ''; disc = false;
      continue;
    }
    const i = line.indexOf(':');
    const tag = i < 0 ? line : line.slice(0, i);
    const val = i < 0 ? '' : line.slice(i + 1);
    switch (tag) {
      case '#EXT-X-TARGETDURATION': pl.targetDuration = Number(val); break;
      case '#EXT-X-MEDIA-SEQUENCE': pl.mediaSeq = Number(val); break;
      case '#EXTINF': {
        const c = val.indexOf(',');
        dur = parseFloat(val); title = c < 0 ? '' : val.slice(c + 1); break;
      }
      case '#EXT-X-PROGRAM-DATE-TIME': pdt = Date.parse(val); break;
      case '#EXT-X-DISCONTINUITY': disc = true; break;
      case '#EXT-X-MAP': map = abs(attrs(val).URI); break;
      case '#EXT-X-TWITCH-ELAPSED-SECS': pl.elapsed = Number(val); break; // how far into the stream this playlist starts
      case '#EXT-X-ENDLIST': pl.ended = true; break;
      case '#EXT-X-DATERANGE': {
        const a = attrs(val);
        if (a.CLASS === 'twitch-stitched-ad' || (a.ID || '').startsWith('stitched-ad-')) {
          const start = Date.parse(a['START-DATE']);
          const d = parseFloat(a.DURATION ?? a['PLANNED-DURATION'] ?? '0');
          const end = a['END-DATE'] ? Date.parse(a['END-DATE']) : start + d * 1000;
          ads.push({ start, end });
        }
        break;
      }
      case '#EXT-X-TWITCH-PREFETCH': {
        const last = pl.segments.at(-1);
        if (!last) break;
        const real = pl.segments.filter((s) => !s.prefetch);
        const avg = real.reduce((n, s) => n + s.dur, 0) / real.length;
        // A discontinuity right before a prefetch segment means an ad is starting.
        const adStart = disc;
        pl.segments.push({
          seq: last.seq + 1, url: abs(val), dur: avg, title: adStart ? 'Amazon' : '',
          pdt: last.pdt == null ? null : last.pdt + last.dur * 1000,
          disc, map: last.map, prefetch: true,
        });
        break;
      }
    }
  }
  for (const s of pl.segments) s.ad = /Amazon/.test(s.title) || inAd(s.pdt);
  return pl;
}

const sortFormats = (list) => list.sort((a, b) => a.portrait - b.portrait || b.height - a.height || b.fps - a.fps || b.bitrate - a.bitrate);
const codecOf = (c) => (/^(hvc|hev)/.test(c) ? 'h265' : /^av01/.test(c) ? 'av1' : 'h264');

// The list of qualities, in the same shape and with the same ids as yt-dlp's.
function parseMaster(text, baseUrl) {
  const names = {}, out = [];
  let inf = null;
  for (const raw of text.split('\n')) {
    const line = raw.trim();
    if (line.startsWith('#EXT-X-MEDIA:')) { const a = attrs(line.slice(13)); if (a['GROUP-ID']) names[a['GROUP-ID']] = a.NAME; }
    else if (line.startsWith('#EXT-X-STREAM-INF:')) inf = attrs(line.slice(18));
    else if (line && !line.startsWith('#') && inf) {
      const [w, h] = (inf.RESOLUTION || '').split('x').map(Number);
      const video = (inf.CODECS || '').split(',').map((c) => c.trim()).find((c) => /^(avc|hvc|hev|av01)/.test(c)) || '';
      if (h) out.push({
        id: String(names[inf.VIDEO] || inf['STABLE-VARIANT-ID'] || inf.VIDEO || `${h}p`).replace(/[\s,/+[\]()]/g, '_'), url: new URL(line, baseUrl).href,
        height: h, fps: Math.round(Number(inf['FRAME-RATE']) || 30), codec: codecOf(video), portrait: w < h, bitrate: Number(inf.BANDWIDTH || 0) / 1000,
      });
      inf = null;
    }
  }
  return sortFormats(out);
}

module.exports = { parseMedia, parseMaster, sortFormats, codecOf };
