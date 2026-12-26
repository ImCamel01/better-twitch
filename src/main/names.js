// File names, dates and Twitch links.
const clean = (s, max = 80) => (s || '').replace(/[\\/:*?"<>|\x00-\x1f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max).replace(/[. ]+$/, '');
const pad = (n) => String(n).padStart(2, '0');
const day = (ms) => { const d = new Date(ms); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };

function parseLink(text) {
  const s = text.trim();
  let m;
  if ((m = s.match(/twitch\.tv\/videos\/(\d+)/)) || (m = s.match(/twitch\.tv\/[^/]+\/v(?:ideo)?\/(\d+)/))) {
    const t = s.match(/[?&]t=(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s)?/);
    return { kind: 'vod', id: m[1], at: t ? (+t[1] || 0) * 3600 + (+t[2] || 0) * 60 + (+t[3] || 0) : 0 };
  }
  if ((m = s.match(/clips\.twitch\.tv\/([\w-]+)/)) || (m = s.match(/twitch\.tv\/\w+\/clip\/([\w-]+)/))) return { kind: 'clip', url: `https://clips.twitch.tv/${m[1]}` };
  if ((m = s.match(/twitch\.tv\/([a-zA-Z0-9_]{2,25})\/?(?:[?#].*)?$/))) return { kind: 'channel', login: m[1].toLowerCase() };
  return null;
}

module.exports = { clean, day, parseLink };
