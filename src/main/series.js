// Chat and scores in 10 second steps, for the rows of the activity timeline.
const STEP = 10000;
const KEYS = ['messages', 'funny', 'hype', 'shock', 'spikes', 'chatters'];

class Series {
  constructor() { this.at = new Map(); }
  bucket(t) { const k = Math.floor(t / STEP); let b = this.at.get(k); if (!b) this.at.set(k, b = { messages: 0, funny: 0, hype: 0, shock: 0, spikes: 0, who: new Set(), chatters: 0 }); return b; }
  chat(t, login, s) {
    const b = this.bucket(t);
    b.messages++;
    if (b.who) b.chatters = b.who.add(login).size;
    if (s) for (const k of ['funny', 'hype', 'shock']) if (s.kinds.has(k)) b[k]++;
  }
  score(t, v) { const b = this.bucket(t); b.spikes = Math.max(b.spikes, v); }
  // Names are only needed while a step is still filling up.
  trim(before, now) { for (const [k, b] of this.at) { if (k * STEP < before) this.at.delete(k); else if (b.who && (k + 7) * STEP < now) b.who = null; } }
  row(key, from, to) {
    const a = Math.floor(from / STEP), n = Math.max(0, Math.ceil(to / STEP) - a), counts = Array.from({ length: n }, (_, i) => this.at.get(a + i)?.[key] || 0);
    return { start: a * STEP, step: STEP, counts, top: Math.max(1, ...counts) };
  }
}

// The rows of the timeline, in the order they're drawn. Only rows with something real behind them are listed.
const ROWS = {
  spikes: { label: 'Activity spikes', draw: 'spikes', help: 'How clip-worthy each part looks, from chat, reactions and loudness. The numbers rank the best moments.' },
  clips: { label: 'Clips made', draw: 'dots', help: 'Clips other people already made on Twitch. A bigger dot has more views.' },
  messages: { label: 'Chat messages', draw: 'bars', unit: 'messages', help: 'How many messages were sent every 10 seconds.' },
  chatters: { label: 'People chatting', draw: 'area', unit: 'people', help: 'How many different people were typing, so one spammer counts once.' },
  funny: { label: 'Laughing', draw: 'bars', unit: 'laughs', help: 'Messages with laughs: KEKW, LUL, lmao, 😂, 💀 and similar.' },
  hype: { label: 'Hype', draw: 'bars', unit: 'hype messages', help: 'Messages cheering: W, POG, LETSGO and similar.' },
  shock: { label: 'Shock', draw: 'bars', unit: 'shocked messages', help: 'Messages like WTF, OMG, no way and similar.' },
  loudness: { label: 'Loudness', draw: 'area', unit: 'dB above silence', help: 'How loud the stream is. Shouting and big reactions stand out.' },
  viewers: { label: 'Viewers', draw: 'area', unit: 'viewers', help: 'How many people were watching.' },
  subs: { label: 'Subs and gifts', draw: 'bars', unit: 'subs', help: 'New subs, resubs and gifted subs announced in chat.' },
  raids: { label: 'Raids', draw: 'dots', help: 'Another streamer sending their viewers over.' },
  category: { label: 'Category', draw: 'spans', help: 'What was being played.' },
  ads: { label: 'Ads', draw: 'spans', help: 'Ad breaks. They are left out of clips.' },
  muted: { label: 'Muted', draw: 'spans', help: 'Parts Twitch muted, usually for music.' },
};
const row = (id, data) => ({ id, ...ROWS[id], ...data });
const inOrder = (rows) => rows.filter(Boolean).sort((a, b) => Object.keys(ROWS).indexOf(a.id) - Object.keys(ROWS).indexOf(b.id));

// Half-second dB values as 10 second averages of the louder half, shown as height above silence.
function loudRow(levels, from, to, read) {
  const a = Math.floor(from / STEP), n = Math.max(0, Math.ceil(to / STEP) - a), counts = [], known = [];
  for (let i = 0; i < n; i++) { const l = levels.between((a + i) * STEP, (a + i + 1) * STEP).map((x) => x[1]).sort((x, y) => y - x).slice(0, 10); known.push(l.length > 0); counts.push(l.length ? Math.max(0, Math.round(60 + l.reduce((x, y) => x + y, 0) / l.length)) : 0); }
  return known.some(Boolean) ? row('loudness', { start: a * STEP, step: STEP, counts, read: known, top: Math.max(1, ...counts) }) : null;
}
function viewerRow(list, from, to) {
  if (!list.length) return null;
  const step = 60000, a = Math.floor(from / step), n = Math.max(1, Math.ceil(to / step) - a), counts = Array(n).fill(0), read = Array(n).fill(false);
  for (const v of list) { const i = Math.floor((v.at - 0) / step) - a; if (i >= 0 && i < n) { counts[i] = v.n; read[i] = true; } }
  // A poll can slip into the next minute.
  for (let i = 1; i < n - 1; i++) if (!read[i] && read[i - 1] && read[i + 1]) { counts[i] = Math.round((counts[i - 1] + counts[i + 1]) / 2); read[i] = true; }
  if (n > 1 && !read[n - 1] && read[n - 2]) { counts[n - 1] = counts[n - 2]; read[n - 1] = true; }
  return row('viewers', { start: a * step, step, counts, read, top: Math.max(1, ...counts) });
}
const ranked = (moments) => moments.filter((m) => m.kind === 'heat').sort((a, b) => b.score - a.score).map((m, i) => ({ ...m, rank: i + 1 }));

module.exports = { Series, STEP, KEYS, row, inOrder, loudRow, viewerRow, ranked };
