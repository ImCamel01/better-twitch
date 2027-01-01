// What a style learns from the person using it: which of its clips they save or skip, and what they change by hand before exporting.
// Worked out here by counting, so it costs nothing of anyone's plan. Kept for each style, and each streamer in it, in library.db.
// Every line it comes to can be seen, reworded, taken out or started over, and a locked style learns nothing more.
const { line } = require('./styles');

const LEAST = 3; // choices before anything is made of them
const median = (l) => { const s = [...l].sort((a, b) => a - b), n = s.length >> 1; return s.length % 2 ? s[n] : (s[n - 1] + s[n]) / 2; };
const secs = (x) => { const n = Math.round(Math.abs(x) * 2) / 2; return `${n} second${n === 1 ? '' : 's'}`; };
const many = (n, w) => `${n} ${w}${n === 1 ? '' : w === 'fix' ? 'es' : 's'}`;

// The seconds something was moved by hand, when most of the times it went the same way.
function habit(list) {
  if (list.length < LEAST) return null;
  const m = median(list), same = list.filter((x) => Math.sign(x) === Math.sign(m) && Math.abs(x) >= 0.25).length;
  return Math.abs(m) >= 0.4 && same >= list.length * 0.6 ? m : null;
}

// rows: [{ state: 'saved' | 'skipped', length, title, fix: { start, end, inside, length } | null }], newest first.
function lessons(rows) {
  const saved = rows.filter((r) => r.state === 'saved'), skipped = rows.filter((r) => r.state === 'skipped'), fixes = rows.filter((r) => r.fix).map((r) => r.fix), out = [], add = (key, text, n, what) => out.push({ key, text, from: many(n, what) });
  if (saved.length >= LEAST) {
    const l = saved.map((r) => r.fix?.length || r.length).sort((a, b) => a - b), cut = l.length >= 8 ? 1 : 0, lo = Math.round(l[cut]), hi = Math.round(l.at(-1 - cut)), mid = skipped.length >= LEAST ? median(skipped.map((r) => r.length)) : null;
    // Lengths all over the place say nothing.
    if (hi - lo <= Math.max(12, lo)) add('length', `Keeps clips of ${lo} to ${Math.max(hi, lo + 1)} seconds${mid !== null && mid > hi ? ' and skips the longer ones' : mid !== null && mid < lo ? ' and skips the shorter ones' : ''}`, saved.length + (mid === null ? 0 : skipped.length), 'clip');
  }
  const start = habit(fixes.map((f) => f.start)), end = habit(fixes.map((f) => f.end)), inside = habit(fixes.map((f) => f.inside));
  if (start !== null) add('start', `Starts about ${secs(start)} ${start > 0 ? 'later' : 'earlier'} than the AI did`, fixes.length, 'fix');
  if (end !== null) add('end', end > 0 ? `Lets the ending play out about ${secs(end)} longer` : `Stops about ${secs(end)} sooner`, fixes.length, 'fix');
  if (inside !== null) add('inside', inside > 0 ? `Takes about ${secs(inside)} more out of the middle` : `Leaves about ${secs(inside)} more in the middle`, fixes.length, 'fix');
  const names = (l) => l.slice(0, 5).map((r) => `"${line(r.title, 60)}"`).join(', ');
  if (saved.length >= LEAST) add('saves', `Saves moments like ${names(saved)}`, saved.length, 'clip');
  if (skipped.length >= LEAST) add('skips', `Skips moments like ${names(skipped)}`, skipped.length, 'clip');
  return out;
}

// made and now: the stretches of the clip that were kept, [[from, to]], as the AI cut them and as they are after the hand work.
function fixOf(made, now) {
  if (!made.length || !now.length) return null;
  const by = (l) => [...l].sort((a, b) => a[0] - b[0]), a = by(made), b = by(now), sum = (l) => l.reduce((n, [x, y]) => n + y - x, 0), inner = (l) => l.at(-1)[1] - l[0][0] - sum(l), r = (x) => Math.round(x * 100) / 100;
  const fix = { start: r(b[0][0] - a[0][0]), end: r(b.at(-1)[1] - a.at(-1)[1]), inside: r(inner(b) - inner(a)), length: r(sum(b)) };
  // Rounding to whole pictures isn't a change.
  return [fix.start, fix.end, fix.inside].some((x) => Math.abs(x) >= 0.15) ? fix : null;
}

class Taste {
  constructor(core) {
    this.core = core; this.db = core.library.db;
    this.db.exec('CREATE TABLE IF NOT EXISTS style_taste (id TEXT PRIMARY KEY, style TEXT NOT NULL, login TEXT, name TEXT, state TEXT, at INTEGER, data TEXT)');
  }
  mind(style) { return { locked: false, off: {}, own: {}, ...(this.core.settings.styleMind || {})[style] }; }
  think(style, patch) { this.core.settings.styleMind = { ...this.core.settings.styleMind, [style]: { ...this.mind(style), ...patch } }; this.core.save(); }
  learns(style) { return !!style && this.core.settings.styleLearn !== false && !this.mind(style).locked; }

  // An auto clip was saved, skipped, or put back under New (state null). card: its row, with the style it was made in.
  note(card, state) {
    if (!card?.style) return;
    if (!this.learns(card.style)) return;
    if (!state) { this.db.prepare('DELETE FROM style_taste WHERE id = ?').run(card.id); return; }
    const had = this.db.prepare('SELECT data FROM style_taste WHERE id = ?').get(card.id), fix = had ? JSON.parse(had.data).fix : null;
    this.db.prepare('INSERT OR REPLACE INTO style_taste VALUES (?, ?, ?, ?, ?, ?, ?)').run(card.id, card.style, card.login || '', card.channel || '', state, Date.now(), JSON.stringify({ length: card.length, title: card.title, fix: state === 'saved' ? fix : null }));
  }
  // It was changed in the Editor and exported: that is a save, and the changes say what was off.
  fixed(card, now) {
    if (!card?.style || !this.learns(card.style)) return;
    this.note(card, 'saved');
    const row = this.db.prepare('SELECT data FROM style_taste WHERE id = ?').get(card.id), data = JSON.parse(row.data);
    data.fix = fixOf(card.edit.parts.map((p) => [p.a, p.b]), now);
    this.db.prepare('UPDATE style_taste SET data = ? WHERE id = ?').run(JSON.stringify(data), card.id);
  }

  rows(style, login) { return this.db.prepare(`SELECT * FROM style_taste WHERE style = ? ${login ? 'AND login = ?' : ''} ORDER BY at DESC LIMIT 60`).all(...(login ? [style, login] : [style])).map(({ data, ...r }) => ({ ...r, ...JSON.parse(data) })); }
  // The lines for one streamer, or for everyone (login ''), with the person's own rewording.
  lines(style, login = '') {
    const { off, own } = this.mind(style), gone = off[login] || [], mine = own[login] || {};
    return lessons(this.rows(style, login)).filter((l) => !gone.includes(l.key)).map((l) => (mine[l.key] ? { ...l, text: mine[l.key], yours: true } : l));
  }
  // What the AI is told for a clip of this streamer: their own lines first, the rest from everyone. One taken out for a streamer doesn't come back that way.
  tell(style, login) {
    const own = login ? this.lines(style, login) : [], gone = this.mind(style).off[login] || [], have = new Set([...own.map((l) => l.key), ...gone]);
    return [...own, ...this.lines(style).filter((l) => !have.has(l.key))].map((l) => l.text);
  }
  // Everything the page shows.
  about(style) {
    const count = this.db.prepare("SELECT count(*) n, sum(json_extract(data, '$.fix') IS NOT NULL) f FROM style_taste WHERE style = ?").get(style), who = this.db.prepare("SELECT login, max(name) name, count(*) n FROM style_taste WHERE style = ? AND login <> '' GROUP BY login ORDER BY n DESC").all(style);
    return { locked: this.mind(style).locked, clips: count.n, fixes: count.f || 0, need: Math.max(0, LEAST - count.n), scopes: [{ login: '', name: 'Everyone', lines: this.lines(style) }, ...who.map((w) => ({ login: w.login, name: w.name || w.login, lines: this.lines(style, w.login) })).filter((w) => w.lines.length)] };
  }
  // text: new words for a line, or null to take it out.
  line(style, login, key, text) {
    const m = this.mind(style), said = line(text, 300);
    if (said) this.think(style, { own: { ...m.own, [login]: { ...m.own[login], [key]: said } } });
    else this.think(style, { off: { ...m.off, [login]: [...new Set([...(m.off[login] || []), key])] } });
  }
  reset(style) { this.db.prepare('DELETE FROM style_taste WHERE style = ?').run(style); this.think(style, { off: {}, own: {} }); }
  // A copy starts with nothing learned; one that is deleted leaves nothing behind.
  forget(style) { this.db.prepare('DELETE FROM style_taste WHERE style = ?').run(style); const { [style]: _, ...rest } = this.core.settings.styleMind || {}; this.core.settings.styleMind = rest; }
}

module.exports = { Taste, lessons, fixOf };
