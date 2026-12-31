// Reads a channel's chat anonymously and measures how fast it moves.
const { EventEmitter } = require('events');
const WS_URL = process.env.BT_IRC || 'wss://irc-ws.chat.twitch.tv:443';
const BUCKET = 5000;

const unescapeTag = (v) => v.replace(/\\s/g, ' ').replace(/\\:/g, ';').replace(/\\r|\\n/g, ' ').replace(/\\\\/g, '\\');

function parseLine(line) {
  let tags = {}, rest = line;
  if (rest[0] === '@') {
    const i = rest.indexOf(' ');
    for (const kv of rest.slice(1, i).split(';')) {
      const e = kv.indexOf('=');
      tags[kv.slice(0, e)] = unescapeTag(kv.slice(e + 1));
    }
    rest = rest.slice(i + 1);
  }
  const m = rest.match(/^(?::(\S+) )?(\S+)(?: ([^:]*?))?(?: ?:(.*))?$/);
  return m ? { tags, nick: (m[1] || '').split('!')[0], cmd: m[2], params: (m[3] || '').trim(), text: m[4] || '' } : null;
}

// Twitch emote positions count code points, not UTF-16 units.
function twitchEmotes(tag, text) {
  if (!tag) return [];
  const cp = Array.from(text);
  return tag.split('/').flatMap((e) => {
    const [id, pos] = e.split(':');
    const [a, b] = (pos || '').split(',')[0].split('-').map(Number);
    return Number.isFinite(b) ? [{ id, name: cp.slice(a, b + 1).join('') }] : [];
  });
}

// Subs, gifts and raids that Twitch announces in chat. Gifts from one bundle are counted once, with the bundle.
const bundles = new Set();
function noticeOf(t) {
  const label = t['system-msg'], id = t['msg-id'];
  if (id === 'sub' || id === 'resub') return { notice: { kind: 'sub', n: 1, label } };
  if (id === 'submysterygift') { bundles.add(t['msg-param-community-gift-id']); if (bundles.size > 500) bundles.delete(bundles.values().next().value); }
  if (id === 'submysterygift') return { notice: { kind: 'sub', n: Number(t['msg-param-mass-gift-count']) || 1, label } };
  if (id === 'subgift' && !bundles.has(t['msg-param-community-gift-id'])) return { notice: { kind: 'sub', n: 1, label } };
  if (id === 'raid') return { notice: { kind: 'raid', n: Number(t['msg-param-viewerCount']) || 0, label } };
  return {};
}

class ChatFeed extends EventEmitter {
  constructor(channel, opts = {}) {
    super();
    const { keepMs = 2 * 3600e3 } = opts;
    this.channel = channel; this.keepMs = keepMs; this.opts = opts;
    this.messages = []; this.buckets = new Map();
    this.next = 1; this.retry = 1000; this.startedAt = Date.now();
    this.connect();
  }

  connect() {
    if (this.closed) return;
    const ws = this.ws = new WebSocket(WS_URL);
    ws.onopen = () => {
      this.retry = 1000;
      ws.send('CAP REQ :twitch.tv/tags twitch.tv/commands');
      ws.send(`NICK justinfan${10000 + Math.floor(Math.random() * 80000)}`);
      ws.send(`JOIN #${this.channel}`);
    };
    ws.onmessage = (e) => String(e.data).split('\r\n').filter(Boolean).forEach((l) => this.onLine(l));
    ws.onerror = () => {};
    ws.onclose = () => {
      if (this.closed) return;
      this.timer = setTimeout(() => this.connect(), this.retry);
      this.retry = Math.min(this.retry * 2, 30000);
    };
  }

  onLine(line) {
    const m = parseLine(line);
    if (!m) return;
    if (m.cmd === 'PING') return this.ws.send(`PONG :${m.text}`);
    if (m.cmd === 'RECONNECT') return this.ws.close();
    if (m.cmd === 'ROOMSTATE' && m.tags['room-id']) return this.emit('room', m.tags['room-id']);
    if (m.cmd === 'CLEARCHAT') {
      for (const x of this.messages) if (!m.text || x.login === m.text) x.deleted = true;
      return this.emit('clear', m.text || null);
    }
    if (m.cmd !== 'PRIVMSG' && !(m.cmd === 'USERNOTICE' && m.tags['system-msg'])) return;
    const action = m.text.match(/^\x01ACTION (.*)\x01$/);
    const text = action ? action[1] : m.text;
    this.add({
      ts: Number(m.tags['tmi-sent-ts']) || Date.now(),
      login: m.tags.login || m.nick, name: m.tags['display-name'] || m.nick, color: m.tags.color || null,
      badges: (m.tags.badges || '').split(',').map((b) => b.split('/')[0]).filter(Boolean),
      text, emotes: twitchEmotes(m.tags.emotes, text), system: m.tags['system-msg'] || null, ...noticeOf(m.tags),
    });
  }

  add(msg) {
    msg.n = this.next++;
    this.messages.push(msg);
    const b = Math.floor(msg.ts / BUCKET) * BUCKET;
    this.buckets.set(b, (this.buckets.get(b) || 0) + 1);
    this.emit('message', msg);
    if (this.next % 200 === 0) this.trim();
  }

  trim() {
    const cut = Date.now() - this.keepMs;
    if (this.messages[0]?.ts < cut) this.messages = this.messages.filter((m) => m.ts >= cut);
    for (const k of this.buckets.keys()) { if (k < cut) this.buckets.delete(k); else break; }
  }

  heat(from, to) {
    const out = [];
    for (let t = Math.floor(from / BUCKET) * BUCKET; t <= to; t += BUCKET) out.push(this.buckets.get(t) || 0);
    return { start: Math.floor(from / BUCKET) * BUCKET, step: BUCKET, counts: out };
  }

  between(a, b) { return this.messages.filter((m) => m.ts >= a && m.ts <= b && !m.deleted); }

  close() { this.closed = true; clearTimeout(this.timer); try { this.ws.close(); } catch {} this.removeAllListeners(); }
}

module.exports = { ChatFeed, noticeOf, parseLine, twitchEmotes };
