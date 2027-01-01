// The clip library: a SQLite file next to the app's settings. Videos stay as plain files in the clips folder.
const { DatabaseSync } = require('node:sqlite');
const crypto = require('crypto');

const { STATUSES, statusId, parseQuery, matches, chatReason, platformOf, squeeze, curveOf } = require('./library-query');

const FIELDS = ['title', 'file', 'login', 'channel', 'stream_key', 'stream_title', 'stream_at', 'game', 'source', 'source_ref',
  'start_ms', 'duration', 'width', 'height', 'fps', 'size', 'created_at', 'rating', 'status', 'notes', 'link', 'heat', 'chat', 'chat_text', 'exports', 'hook', 'clipper', 'posts', 'curve', 'clipped_by'];
// Lists leave the chat out; it is most of the bytes.
const LISTED = FIELDS.filter((f) => !['chat', 'chat_text'].includes(f));

class Library {
  constructor(file) {
    this.db = new DatabaseSync(file);
    this.db.exec(`PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;
      CREATE TABLE IF NOT EXISTS clips (id TEXT PRIMARY KEY, title TEXT NOT NULL, file TEXT NOT NULL, login TEXT, channel TEXT,
        stream_key TEXT, stream_title TEXT, stream_at INTEGER, game TEXT, source TEXT, source_ref TEXT, start_ms INTEGER, duration REAL,
        width INTEGER, height INTEGER, fps INTEGER, size INTEGER, created_at INTEGER NOT NULL, rating INTEGER DEFAULT 0,
        status TEXT DEFAULT 'inbox', notes TEXT DEFAULT '', link TEXT DEFAULT '', heat REAL DEFAULT 0,
        chat TEXT DEFAULT '[]', chat_text TEXT DEFAULT '', exports TEXT DEFAULT '[]');
      CREATE TABLE IF NOT EXISTS tags (clip_id TEXT REFERENCES clips(id) ON DELETE CASCADE, tag TEXT, PRIMARY KEY (clip_id, tag));
      CREATE TABLE IF NOT EXISTS collections (id TEXT PRIMARY KEY, name TEXT NOT NULL, created_at INTEGER);
      CREATE TABLE IF NOT EXISTS collection_clips (collection_id TEXT REFERENCES collections(id) ON DELETE CASCADE,
        clip_id TEXT REFERENCES clips(id) ON DELETE CASCADE, PRIMARY KEY (collection_id, clip_id));
      CREATE TABLE IF NOT EXISTS streams (key TEXT PRIMARY KEY, login TEXT, channel TEXT, title TEXT, at INTEGER, end INTEGER, heat TEXT DEFAULT '{}');
      CREATE INDEX IF NOT EXISTS clips_created ON clips(created_at);`);
    this.migrate();
  }

  migrate() {
    // Who made a clip on Twitch or Kick. `clipper` is someone on your own team.
    if (!this.db.prepare('PRAGMA table_info(clips)').all().some((c) => c.name === 'clipped_by')) this.db.exec("ALTER TABLE clips ADD COLUMN clipped_by TEXT DEFAULT ''");
    if (this.db.prepare('PRAGMA user_version').get().user_version >= 1) return;
    this.all(() => {
      const have = new Set(this.db.prepare('PRAGMA table_info(clips)').all().map((c) => c.name));
      for (const [name, def] of [['hook', "''"], ['clipper', "''"], ['posts', "'[]'"], ['curve', "'[]'"]]) if (!have.has(name)) this.db.exec(`ALTER TABLE clips ADD COLUMN ${name} TEXT DEFAULT ${def}`);
      this.db.exec("UPDATE clips SET status = 'todo' WHERE status = 'keep'; UPDATE clips SET status = 'ready' WHERE status = 'edited'");
      const st = this.db.prepare('UPDATE clips SET posts = ?, curve = ? WHERE id = ?');
      for (const c of this.db.prepare('SELECT id, link, chat, duration FROM clips').all()) {
        st.run(JSON.stringify(c.link ? [{ url: c.link, platform: platformOf(c.link), at: null }] : []), JSON.stringify(curveOf(JSON.parse(c.chat || '[]'), c.duration)), c.id);
      }
      this.db.exec('PRAGMA user_version = 1');
    });
  }

  // Everything in fn is saved, or none of it is.
  all(fn) {
    this.db.exec('BEGIN');
    try { const r = fn(); this.db.exec('COMMIT'); return r; } catch (e) { this.db.exec('ROLLBACK'); throw e; }
  }

  add(clip) {
    const row = { created_at: Date.now(), status: 'inbox', rating: 0, ...clip };
    const id = clip.id || crypto.randomUUID();
    row.status = statusId(row.status);
    row.curve = JSON.stringify(curveOf(JSON.parse(row.chat || '[]'), row.duration));
    const cols = FIELDS.filter((f) => row[f] !== undefined);
    this.db.prepare(`INSERT INTO clips (id, ${cols.join(', ')}) VALUES (?, ${cols.map(() => '?').join(', ')})`).run(id, ...cols.map((c) => row[c]));
    (clip.tags || []).forEach((t) => this.tag([id], t, true));
    return this.get(id);
  }

  shape(row, full) {
    if (!row) return null;
    const { chat, chat_text, exports: ex, posts, curve, tags, colls, ...r } = row;
    return { ...r, exports: JSON.parse(ex || '[]'), posts: JSON.parse(posts || '[]'), curve: JSON.parse(curve || '[]'), tags: tags ? tags.split('\u001f') : [], collections: colls ? colls.split('\u001f') : [],
      ...(full ? { chat: JSON.parse(chat || '[]') } : {}) };
  }

  static select = (cols) => `SELECT ${cols}, (SELECT group_concat(tag, char(31)) FROM tags WHERE clip_id = c.id) tags,
    (SELECT group_concat(collection_id, char(31)) FROM collection_clips WHERE clip_id = c.id) colls FROM clips c`;

  get(id) { return this.shape(this.db.prepare(`${Library.select('c.*')} WHERE c.id = ?`).get(id), true); }

  list({ q, status, login, game, tag, collection, rating, stream, sort = 'newest' } = {}) {
    const where = [], args = [];
    const add = (sql, ...a) => { where.push(sql); args.push(...a); };
    if (status === 'active') add(`c.status != 'passed'`); else if (status) add('c.status = ?', statusId(status));
    if (login) add('c.login = ?', login);
    if (game) add('c.game = ?', game);
    if (stream) add('c.stream_key = ?', stream);
    if (rating) add('c.rating >= ?', rating);
    if (tag) add('EXISTS (SELECT 1 FROM tags t WHERE t.clip_id = c.id AND t.tag = ?)', tag);
    if (collection) add('EXISTS (SELECT 1 FROM collection_clips x WHERE x.clip_id = c.id AND x.collection_id = ?)', collection);
    const order = { newest: 'c.created_at DESC', oldest: 'c.created_at', heat: 'c.heat DESC, c.created_at DESC', rating: 'c.rating DESC, c.created_at DESC', longest: 'c.duration DESC', shortest: 'c.duration' }[sort] || 'c.created_at DESC';
    const rows = this.db.prepare(`${Library.select(`c.id, ${LISTED.map((f) => `c.${f}`).join(', ')}`)} ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY ${order}`).all(...args).map((r) => this.shape(r));
    return q?.trim() ? this.search(rows, q) : rows;
  }

  // Plain words look everywhere, chat included; game:, tag:, chat:, rating: and friends look in one place.
  // A clip found through chat gets `hit`: the first line that matched.
  search(rows, q) {
    const terms = parseQuery(q), said = new Map();
    for (const { field, value } of terms) if ((field === 'any' || field === 'chat') && !said.has(value)) {
      said.set(value, new Set(this.db.prepare(`SELECT id FROM clips WHERE chat_text LIKE ? ESCAPE '\\'`).all(`%${value.replace(/[\\%_]/g, '\\$&')}%`).map((r) => r.id)));
    }
    const chat = this.db.prepare('SELECT chat FROM clips WHERE id = ?');
    let looked = 0;
    return rows.filter((c) => matches(c, terms, (x, v) => said.get(v).has(x.id))).map((c) => {
      const words = chatReason(c, terms);
      if (!words.length || looked++ >= 400) return c;
      const lines = JSON.parse(chat.get(c.id).chat || '[]');
      for (const word of words) { const m = lines.find((l) => l.text.toLowerCase().includes(word)); if (m) return { ...c, hit: { t: m.t, name: m.name, text: m.text, word } }; }
      return c;
    });
  }

  // Remembers a stream's length and chat heat after its recording is gone. Called again as the stream goes on:
  // the recording only holds the last stretch, so what was saved earlier is kept.
  saveStream({ key, login, channel, title, at, end, heat }) {
    if (!key || !heat?.counts?.length) return;
    const row = this.db.prepare('SELECT * FROM streams WHERE key = ?').get(key), old = row && JSON.parse(row.heat);
    let { start, step, counts } = heat;
    if (old?.counts?.length && old.step === step) {
      const from = Math.min(old.start, start), to = Math.max(old.start + old.counts.length * step, start + counts.length * step), n = Math.round((to - from) / step);
      if (n < 50000) {
        const all = Array(n).fill(0);
        for (const h of [old, heat]) { const o = Math.round((h.start - from) / step); h.counts.forEach((v, i) => { all[o + i] = Math.max(all[o + i], v); }); }
        start = from; counts = all;
      }
    }
    this.db.prepare('INSERT OR REPLACE INTO streams (key, login, channel, title, at, end, heat) VALUES (?, ?, ?, ?, ?, ?, ?)')
      .run(key, login || '', channel || '', title || row?.title || '', Math.round(at || start), Math.round(Math.max(end || 0, row?.end || 0)), JSON.stringify({ start, step, counts }));
  }
  // Heat as 240 numbers from the start of the stream to its end.
  streams() {
    return this.db.prepare('SELECT * FROM streams').all().map(({ heat, ...s }) => {
      const h = JSON.parse(heat), n = Math.max(1, Math.ceil((s.end - s.at) / h.step)), all = Array(Math.min(n, 100000)).fill(0);
      h.counts.forEach((v, i) => { const k = Math.floor((h.start + i * h.step - s.at) / h.step); if (k >= 0 && k < all.length) all[k] = v; });
      return { ...s, heat: squeeze(all, 240) };
    });
  }

  facets() {
    const all = (sql) => this.db.prepare(sql).all().map((r) => ({ ...r }));
    return {
      status: Object.fromEntries(all('SELECT status k, count(*) n FROM clips GROUP BY status').map((r) => [r.k, r.n])),
      channels: all(`SELECT login, max(channel) name, count(*) n FROM clips WHERE login IS NOT NULL AND login != '' GROUP BY login ORDER BY n DESC`),
      games: all(`SELECT game, count(*) n FROM clips WHERE game != '' GROUP BY game ORDER BY n DESC`),
      tags: all('SELECT tag, count(*) n FROM tags GROUP BY tag ORDER BY n DESC, tag'),
      collections: all('SELECT id, name, (SELECT count(*) FROM collection_clips WHERE collection_id = id) n FROM collections ORDER BY name'),
      total: all('SELECT count(*) n, coalesce(sum(size), 0) size FROM clips')[0],
    };
  }

  update(ids, patch) {
    if (patch.status) patch = { ...patch, status: statusId(patch.status) };
    const allowed = ['title', 'file', 'rating', 'status', 'notes', 'link', 'exports', 'duration', 'size', 'width', 'height', 'fps', 'hook', 'clipper', 'posts'];
    const cols = Object.keys(patch).filter((k) => allowed.includes(k));
    if (patch.status && !STATUSES.includes(patch.status)) throw new Error('Unknown status.');
    if (!cols.length) return;
    const st = this.db.prepare(`UPDATE clips SET ${cols.map((c) => `${c} = ?`).join(', ')} WHERE id = ?`);
    this.all(() => ids.forEach((id) => st.run(...cols.map((c) => (patch[c] && typeof patch[c] === 'object' ? JSON.stringify(patch[c]) : patch[c])), id)));
  }

  // Puts back earlier values, each clip its own. Used by undo.
  restore(rows) { for (const { id, ...patch } of rows) this.update([id], patch); }

  tag(ids, tag, on) {
    const t = tag.trim().replace(/^#/, '').toLowerCase().slice(0, 40);
    if (!t) return;
    const st = this.db.prepare(on ? 'INSERT OR IGNORE INTO tags (clip_id, tag) VALUES (?, ?)' : 'DELETE FROM tags WHERE clip_id = ? AND tag = ?');
    ids.forEach((id) => st.run(id, t));
  }

  createCollection(name) {
    const id = crypto.randomUUID();
    this.db.prepare('INSERT INTO collections VALUES (?, ?, ?)').run(id, name.trim().slice(0, 80) || 'Untitled', Date.now());
    return id;
  }
  deleteCollection(id) { this.db.prepare('DELETE FROM collections WHERE id = ?').run(id); }
  collect(ids, cid, on) {
    const st = this.db.prepare(on ? 'INSERT OR IGNORE INTO collection_clips (clip_id, collection_id) VALUES (?, ?)' : 'DELETE FROM collection_clips WHERE clip_id = ? AND collection_id = ?');
    ids.forEach((id) => st.run(id, cid));
  }

  remove(id) { this.db.prepare('DELETE FROM clips WHERE id = ?').run(id); }
  close() { this.db.close(); }
}

module.exports = { Library, STATUSES };
