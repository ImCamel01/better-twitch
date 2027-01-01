// The rules for what files and folders are called. No files are touched here, so the window uses it too, to show an example.
const { clean } = require('./names');

const KINDS = { clip: 'folderClip', vertical: 'folderVertical', twitchClip: 'folderTwitchClip', screenshot: 'folderScreenshot', stream: 'folderStream', part: 'folderPart', kickClip: 'folderKickClip', youtube: 'folderYoutube', project: 'folderProject' };
const pad = (n) => String(n).padStart(2, '0');
const DATES = {
  ymd: (y, m, d) => `${y}-${m}-${d}`,
  dmy: (y, m, d) => `${d}-${m}-${y}`,
  mdy: (y, m, d) => `${m}-${d}-${y}`,
};
const dateText = (ms, style) => { const d = new Date(ms); return (DATES[style] || DATES.ymd)(d.getFullYear(), pad(d.getMonth() + 1), pad(d.getDate())); };

const PARTS = { title: 'title', streamer: 'streamer', stream: 'stream title', game: 'game', date: 'date', time: 'start time' };

// facts: { title, streamer, stream, game, at }. A part that isn't known leaves no gap behind.
function fill(pattern, facts, dateStyle) {
  const d = new Date(facts.at || Date.now());
  const have = { ...facts, date: dateText(d, dateStyle), time: `${pad(d.getHours())}.${pad(d.getMinutes())}` };
  const out = String(pattern).replace(/\{(\w+)\}/g, (all, k) => (Object.hasOwn(PARTS, k) ? String(have[k] || '').trim() : all));
  return out.replace(/\(\s*\)|\[\s*\]/g, '').replace(/\s+/g, ' ').replace(/^[\s\-_,]+|[\s\-_,]+$/g, '').replace(/( - )(?:- )+/g, '$1');
}

// A name every system accepts: no lone halves of an emoji, no hidden files, none of the names Windows keeps for itself.
function safe(s, max) {
  const n = clean(String(s || ''), max).toWellFormed().replace(/\ufffd/g, '').replace(/^[. ]+/, '').trim();
  return /^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(n) ? `_${n}` : n;
}

const streamerFolder = (channel) => safe(channel, 60) || 'Unknown streamer';

// The folders below Harvest for one kind of save.
function folders(kind, { channel, at, stream }, s) {
  if (!Object.hasOwn(KINDS, kind)) throw new Error(`Unknown kind of save: ${kind}`);
  if (kind === 'project') return [safe(s.folderProject, 40) || 'Projects'];
  const who = streamerFolder(channel), what = safe(s[KINDS[kind]], 40) || kind, out = s.folderOrder === 'kind' ? [what, who] : [who, what];
  if (kind === 'clip' && s.clipFolders !== 'none') {
    const date = dateText(at || Date.now(), s.dateStyle), d = new Date(at || Date.now());
    out.push(s.clipFolders === 'day' ? date : s.clipFolders === 'month' ? `${d.getFullYear()}-${pad(d.getMonth() + 1)}` : safe(`${date} ${stream || ''}`, 60));
  }
  return out;
}

// The file's name, without its ending. suffix is always kept, however long the rest is.
function fileName(kind, { channel, at, stream, game, title, suffix = '' }, s) {
  if (kind === 'project') return safe(title, 60) || 'Untitled';
  const pattern = kind === 'stream' || kind === 'part' ? s.streamName : kind === 'screenshot' ? '{title}' : s.clipName;
  const base = safe(fill(pattern, { title, streamer: channel, stream, game, at }, s.dateStyle), 110 - suffix.length) || safe(title, 80) || 'Untitled';
  return suffix ? `${base} ${suffix}` : base;
}

const EXAMPLE = { title: 'he said it', streamer: 'Aurora', stream: 'heist night', game: 'Grand Theft Auto V', at: new Date(2026, 11, 25, 20, 30).getTime() };

module.exports = { KINDS, safe, streamerFolder, folders, fileName, PARTS, fill, dateText, EXAMPLE };
