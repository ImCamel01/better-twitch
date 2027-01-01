// How clips are searched and grouped. No database or DOM in here; the library and its screen both use it.
const STATUS = { inbox: 'Inbox', todo: 'To edit', editing: 'Editing', ready: 'Ready', posted: 'Posted', passed: 'Passed' };
const STATUSES = Object.keys(STATUS);
// Names used before the pipeline had these steps.
const OLD_STATUS = { keep: 'todo', edited: 'ready' };
const statusId = (s) => OLD_STATUS[s] || s;

// A video of the person's own, used where it is on their computer. The app must never rename, move or delete that file.
const OWN = 'file';
const isOwn = (c) => c?.source === OWN;
const goneText = (c) => `"${String(c.file).split(/[\\/]/).pop()}" is not where it was. It was moved, renamed or deleted, or its drive is not plugged in.${isOwn(c) ? ' Plug the drive back in, or drop the file into the Auto Clipper again from its new place.' : ''}`;
const siteOf = (c) => (isOwn(c) ? 'own' : c.source === 'youtube' || c.login?.startsWith('youtube~') ? 'youtube' : c.source === 'kick' || c.login?.startsWith('kick~') ? 'kick' : 'twitch');

const lower = (v) => String(v ?? '').toLowerCase();
const FIELDS = { from: 'streamer', streamer: 'streamer', game: 'game', tag: 'tag', is: 'status', status: 'status', chat: 'chat', clipper: 'clipper',
  rating: 'rating', stars: 'rating', longer: 'longer', shorter: 'shorter', after: 'after', before: 'before', stream: 'stream' };

// `game:valorant -tag:intro chat:"no way" clutch` -> [{ field, value, not }]
function parseQuery(text) {
  const out = [];
  for (const m of (text || '').matchAll(/(-)?(?:([a-z]+):)?(?:"([^"]*)"?|(\S+))/gi)) {
    const field = m[2] && Object.hasOwn(FIELDS, m[2].toLowerCase()) ? FIELDS[m[2].toLowerCase()] : null;
    let value = m[3] ?? m[4] ?? '';
    if (m[2] && !field) value = `${m[2]}:${value}`;
    value = lower(value).replace(/\s+/g, ' ').trim();
    if (value) out.push({ field: field || 'any', value, not: !!m[1] });
  }
  return out;
}

const pad = (n) => String(n).padStart(2, '0');
const dayKey = (ms) => { if (!ms) return ''; const d = new Date(ms); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
const named = (v) => STATUSES.find((s) => s === v || lower(STATUS[s]).replace(/ /g, '') === v.replace(/ /g, '')) || statusId(v);

const metaHas = (c, v) => [c.title, c.hook, c.notes, c.channel, c.login, c.stream_title, c.game, c.clipper, c.clipped_by].some((f) => lower(f).includes(v)) || c.tags.some((t) => lower(t).includes(v));

// chatHas(clip, value) says whether chat contained the text.
function termMatches(c, { field, value }, chatHas) {
  const n = parseFloat(value);
  switch (field) {
    case 'any': return metaHas(c, value) || chatHas(c, value);
    case 'chat': return chatHas(c, value);
    case 'tag': return c.tags.some((t) => lower(t) === value.replace(/^#/, ''));
    case 'status': return c.status === named(value);
    case 'streamer': return lower(c.channel).includes(value) || lower(c.login).includes(value);
    case 'game': return lower(c.game).includes(value);
    case 'clipper': return lower(c.clipper).includes(value);
    case 'stream': return lower(c.stream_title).includes(value);
    case 'longer': return c.duration > n;
    case 'shorter': return c.duration < n;
    case 'after': return dayKey(c.stream_at || c.created_at) >= value;
    case 'before': return dayKey(c.stream_at || c.created_at) < value;
    case 'rating': {
      const m = value.match(/^(>=|<=|>|<)?(\d)(\+)?$/);
      if (!m) return false;
      const r = c.rating || 0, x = Number(m[2]);
      return { '>=': r >= x, '<=': r <= x, '>': r > x, '<': r < x, '=': r === x }[m[3] ? '>=' : m[1] || '='];
    }
    default: return true;
  }
}
const matches = (c, terms, chatHas) => terms.every((t) => termMatches(c, t, chatHas) !== t.not);
// The chat words that explain a match when nothing else on the clip does.
const chatReason = (c, terms) => terms.filter((t) => !t.not && (t.field === 'chat' || (t.field === 'any' && !metaHas(c, t.value)))).map((t) => t.value);

// Wall-clock start in ms, whichever way the clip was made. Null when it isn't known.
const startedAt = (c) => (c.start_ms == null ? null : c.source === 'vod' ? (c.stream_at ? c.stream_at + c.start_ms : null) : c.source === 'live' ? c.start_ms : null);

// Same moment = same clip. Clips of one streamer that share at least half of the shorter one are cuts of the same moment,
// including one cut live and one cut later from the past stream. Returns id -> ids in that moment.
function findMoments(clips, share = 50) {
  const parent = new Map(clips.map((c) => [c.id, c.id]));
  const find = (id) => { while (parent.get(id) !== id) { parent.set(id, parent.get(parent.get(id))); id = parent.get(id); } return id; };
  const by = new Map();
  for (const c of clips) {
    const a = startedAt(c);
    if (a == null || !(c.duration > 0)) continue;
    if (!by.has(c.login)) by.set(c.login, []);
    by.get(c.login).push({ id: c.id, a, b: a + c.duration * 1000 });
  }
  for (const l of by.values()) {
    l.sort((x, y) => x.a - y.a);
    for (let i = 0; i < l.length; i++) for (let j = i + 1; j < l.length && l[j].a < l[i].b; j++) {
      if (Math.min(l[i].b, l[j].b) - l[j].a >= Math.min(l[i].b - l[i].a, l[j].b - l[j].a) * (share / 100)) parent.set(find(l[j].id), find(l[i].id));
    }
  }
  const sets = new Map();
  for (const c of clips) { const r = find(c.id); if (!sets.has(r)) sets.set(r, []); sets.get(r).push(c.id); }
  return new Map(clips.map((c) => [c.id, sets.get(find(c.id))]));
}

function platformOf(url) {
  let host;
  try { host = new URL(url).hostname.replace(/^(www|vm|m)\./, ''); } catch { return ''; }
  const is = (d) => host === d || host.endsWith(`.${d}`);
  return is('tiktok.com') ? 'TikTok' : is('instagram.com') ? 'Instagram' : is('youtube.com') || is('youtu.be') ? 'YouTube' : is('x.com') || is('twitter.com') ? 'X' : host;
}

// Squeezes a list of numbers into n, keeping the peaks.
function squeeze(list, n) {
  if (list.length <= n) return list;
  return Array.from({ length: n }, (_, i) => { let m = 0; for (let k = Math.floor((i * list.length) / n); k < Math.floor(((i + 1) * list.length) / n); k++) m = Math.max(m, list[k]); return m; });
}
// Chat lines across a clip, as 24 counts.
function curveOf(chat, duration) {
  if (!chat.length || !(duration > 0)) return [];
  const out = Array(24).fill(0);
  for (const m of chat) if (m.t >= 0 && m.t < duration) out[Math.floor((m.t / duration) * 24)]++;
  return out;
}

module.exports = { OWN, isOwn, goneText, siteOf, STATUS, STATUSES, statusId, parseQuery, matches, chatReason, startedAt, findMoments, platformOf, squeeze, curveOf };
