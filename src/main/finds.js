// Remembers moments after their stream is gone: what happened, why it was picked, and a source-quality video with room to trim.
// Also keeps viewer counts and channel events seen while the app was open, which Twitch only shows to the streamer.
const fs = require('fs');
const fsp = fs.promises;
const path = require('path');
const { DatabaseSync } = require('node:sqlite');

class Finds {
  constructor(file, dir) {
    this.dir = dir; fs.mkdirSync(dir, { recursive: true });
    this.db = new DatabaseSync(file);
    this.db.exec(`PRAGMA journal_mode = WAL;
      CREATE TABLE IF NOT EXISTS finds (id TEXT PRIMARY KEY, login TEXT, name TEXT, stream_key TEXT, stream_title TEXT, stream_at INTEGER, game TEXT,
        at INTEGER, score INTEGER, type TEXT, state TEXT DEFAULT 'new', clip_id TEXT, file TEXT, file_start REAL, duration REAL, size INTEGER DEFAULT 0, moment TEXT, chat TEXT DEFAULT '[]', created_at INTEGER);
      CREATE INDEX IF NOT EXISTS finds_at ON finds(at);
      CREATE TABLE IF NOT EXISTS viewers (login TEXT, at INTEGER, n INTEGER, game TEXT, PRIMARY KEY (login, at));
      CREATE TABLE IF NOT EXISTS events (login TEXT, at INTEGER, kind TEXT, n INTEGER, label TEXT);
      CREATE INDEX IF NOT EXISTS events_at ON events(login, at);`);
    const old = Date.now() - 60 * 86400e3;
    this.db.prepare('DELETE FROM viewers WHERE at < ?').run(old); this.db.prepare('DELETE FROM events WHERE at < ?').run(old);
  }

  add(f) {
    const row = { state: 'new', created_at: Date.now(), ...f, moment: JSON.stringify(f.moment), chat: JSON.stringify(f.chat || []) }, cols = Object.keys(row);
    this.db.prepare(`INSERT OR REPLACE INTO finds (${cols.join(', ')}) VALUES (${cols.map(() => '?').join(', ')})`).run(...cols.map((c) => row[c] ?? null));
    return this.get(f.id);
  }

  shape(r) {
    if (!r) return null;
    const { moment, chat, file, file_start: fs0, stream_title, stream_key, stream_at, clip_id, created_at, ...x } = r, m = JSON.parse(moment);
    return { ...m, ...x, streamTitle: stream_title, streamAt: stream_at, clipId: clip_id, hasVideo: !!file, videoStart: fs0 };
  }
  raw(id) { return this.db.prepare('SELECT * FROM finds WHERE id = ?').get(id); }
  get(id) { return this.shape(this.raw(id)); }

  list({ login, type, min = 0, state = 'new', sort = 'newest', limit = 200 } = {}) {
    const where = ['score >= ?'], args = [min];
    if (login) { where.push('login = ?'); args.push(login); }
    if (type) { where.push('type = ?'); args.push(type); }
    if (state !== 'all') { where.push('state = ?'); args.push(state); }
    return this.db.prepare(`SELECT * FROM finds WHERE ${where.join(' AND ')} ORDER BY ${sort === 'best' ? 'score DESC, at DESC' : 'at DESC'} LIMIT ?`).all(...args, limit).map((r) => this.shape(r));
  }
  counts() {
    const all = (sql) => this.db.prepare(sql).all().map((r) => ({ ...r }));
    return { unseen: all("SELECT count(*) n FROM finds WHERE state = 'new'")[0].n, size: all('SELECT coalesce(sum(size), 0) n FROM finds WHERE file IS NOT NULL')[0].n,
      channels: all('SELECT login, max(name) name, count(*) n FROM finds WHERE state = \'new\' GROUP BY login ORDER BY n DESC') };
  }
  set(id, patch) { const k = Object.keys(patch); this.db.prepare(`UPDATE finds SET ${k.map((c) => `${c} = ?`).join(', ')} WHERE id = ?`).run(...k.map((c) => patch[c]), id); }

  // Keeps saved videos under the limit. Passed ones go first, then ones already clipped, then the weakest and oldest.
  // days: how long ones that were never saved as a clip are kept, 0 for no limit.
  async tidy(limit, days = 0) {
    const rows = this.db.prepare('SELECT id, file, size, state, score, at FROM finds WHERE file IS NOT NULL').all(), gone = [];
    let total = rows.reduce((n, r) => n + r.size, 0);
    const worth = (r) => ({ passed: 0, clipped: 1000 }[r.state] ?? 2000) + r.score - (Date.now() - r.at) / 3600e3;
    for (const r of rows.sort((a, b) => worth(a) - worth(b))) {
      if (total <= limit && !(days && r.state !== 'clipped' && Date.now() - r.at > days * 86400e3)) continue;
      await fsp.rm(r.file, { force: true }).catch(() => {});
      this.set(r.id, { file: null, size: 0 }); total -= r.size; gone.push(r.id);
    }
    return gone;
  }

  seen(login, at, n, game) { this.db.prepare('INSERT OR REPLACE INTO viewers VALUES (?, ?, ?, ?)').run(login, at, n, game || ''); }
  viewers(login, a, b) { return this.db.prepare('SELECT at, n, game FROM viewers WHERE login = ? AND at BETWEEN ? AND ? ORDER BY at').all(login, a, b); }
  event(login, e) { this.db.prepare('INSERT INTO events VALUES (?, ?, ?, ?, ?)').run(login, e.at, e.kind, e.n, e.label); }
  events(login, a, b) { return this.db.prepare('SELECT at, kind, n, label FROM events WHERE login = ? AND at BETWEEN ? AND ? ORDER BY at').all(login, a, b); }
  close() { this.db.close(); }
}

module.exports = { Finds };
