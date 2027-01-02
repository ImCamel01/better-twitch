// The app without its window: everything the interface can ask for is a method in `api`.
const fs = require('fs');
const fsp = fs.promises;
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { EventEmitter } = require('events');
const { Recorder } = require('./recorder');
const { ChatFeed } = require('./chat');
const { Vod } = require('./vod');
const { VodChat } = require('./vod-chat');
const { pastAccess } = require('./past-access');
const { YtDlp } = require('./ytdlp');
const { YouTube, parseYoutubeLink } = require('./youtube');
const { Twitch } = require('./gql');
const { Library } = require('./library');
const { loadEmotes } = require('./emotes');
const { startServer } = require('./server');
const { tools } = require('./tools');
const cutter = require('./cutter');
const { setChip } = require('./encoder');
const { setCheck } = require('./finished');
const { libraryApi } = require('./library-api');
const { downloadsApi } = require('./downloads-api');
const { fixStreamers } = require('./clip-streamers');
const { studioApi } = require('./studio');
const prefs = require('./prefs');
const { Tracker, momentsApi, LIGHT_WINDOW } = require('./tracker');
const { fileFor, release } = require('./saves');
const { shortsApi } = require('./shorts');
const { autoApi } = require('./auto');
const { stylesApi } = require('./style-study');
const { agentFor, aiApi, gptFor, setupFor } = require('./ai');
const { importsApi } = require('./imports');
const { editorApi } = require('./editor');
const { brandsApi } = require('./brands');
const { captionsApi } = require('./captions-api');
const { Account, accountApi } = require('./account');
const { Projects } = require('./projects');
const { clean, day, parseLink } = require('./names');
const kickVod = require('./kick-vod');
const { Kick, KickChat, kickApi, parseKickLink, isKick, SLUG, slugOf, clipHost } = require('./kick');

// What the app remembers by itself. Everything people choose on the Settings page is listed in prefs.js.
const REMEMBERED = { keys: {}, globalClip: '', toured: [], follows: [], pinned: [], scouts: [], mode: null, cams: {}, autoPresets: [], styleMind: {}, brands: [], captionPresets: [], captionFavs: [], projectsDir: '', projectPlaces: [], projectFolders: [], projectIn: {}, tallDone: [], volume: 0.7, muted: false };
const FROM_SCREENS = ['keys', 'toured', 'cams', 'volume', 'muted']; // the rest have their own calls

const pad = (n) => String(n).padStart(2, '0');
const clock = (s) => { s = Math.max(0, Math.floor(s)); return `${Math.floor(s / 3600)}h${pad(Math.floor(s / 60) % 60)}m${pad(s % 60)}s`; };
const login = (s) => {
  const l = String(s).toLowerCase();
  if (isKick(l) ? !SLUG.test(slugOf(l)) : !/^[a-z0-9_]{2,25}$/.test(l)) throw new Error(`That is not a ${isKick(l) ? 'Kick' : 'Twitch'} channel name.`);
  return l;
};

class Core extends EventEmitter {
  constructor({ dataDir, clipsDir, trash, kickFetch, keys }) {
    super();
    this.setMaxListeners(50);
    fs.mkdirSync(dataDir, { recursive: true });
    this.dataDir = dataDir;
    this.trash = trash || ((f) => fsp.rm(f, { force: true }));
    this.thumbDir = path.join(dataDir, 'thumbs');
    this.bufferDir = path.join(dataDir, 'buffer');
    fs.rmSync(this.bufferDir, { recursive: true, force: true });
    this.settingsFile = path.join(dataDir, 'settings.json');
    let saved = {};
    try { saved = JSON.parse(fs.readFileSync(this.settingsFile, 'utf8')); } catch {}
    if (saved.autoCaptionsOn === false) { saved.autoCaptionStyle ??= 'off'; delete saved.autoCaptionsOn; } // was a switch before 0.14
    delete saved.momentWatched; // before 0.22 every stream that was opened had its moments saved, unasked. Now it is momentEveryone, off at first
    // Library, Editor and Auto Clipper were one part of the app before 0.18, with a setting for which came first.
    if (saved.openEditorOn) { if (saved.startApp === 'editor') saved.startApp = saved.openEditorOn; delete saved.openEditorOn; }
    this.settings = { ...REMEMBERED, clipsDir, ...saved, ...prefs.defaults(), ...prefs.valid(saved) };
    cutter.setQuality(this.settings.encodeQuality);
    setChip(this.settings.chipExport);
    setCheck(this.settings.checkExports);
    this.library = new Library(path.join(dataDir, 'library.db'));
    this.ytdlp = new YtDlp(dataDir);
    this.youtube = new YouTube(this);
    this.twitch = new Twitch();
    this.kick = new Kick(kickFetch);
    this.recorders = new Map(); this.chats = new Map(); this.vods = new Map();
    this.info = new Map(); this.past = new Map(); this.lingers = new Map(); this.downloads = new Map();
    this.watching = null;
    this.tracker = new Tracker(this);
    this.account = new Account(this); // which mode the app is in, and everything a Twitch account adds
    this.projects = new Projects(this);
    this.gpt = keys ? gptFor(this, keys) : null; // needs Electron's safe storage
    this.gptAgent = this.gpt && agentFor(this);
    this.claudeSetup = keys ? setupFor(this, keys.openFile) : null;
    Object.assign(this.api, libraryApi(this), importsApi(this), downloadsApi(this), shortsApi(this), aiApi(this), autoApi(this), stylesApi(this), brandsApi(this), captionsApi(this), editorApi(this), studioApi(this), momentsApi(this), accountApi(this), kickApi(this));
  }

  async start() {
    const { server, base } = await startServer(this);
    this.server = server; this.base = base;
    this.poll();
    fixStreamers(this).catch((e) => console.error('streamers', e.message));
    this.timer = setInterval(() => this.poll(), 60000);
    return this;
  }

  send(type, data) { this.emit('event', { type, data }); }
  save() { fs.writeFileSync(this.settingsFile, JSON.stringify(this.settings, null, 2)); this.send('settings', this.settings); }

  setToken(token) { this.account.found(token); }

  async poll() {
    const names = [...new Set([...this.settings.follows, ...this.settings.pinned, ...this.settings.scouts, ...this.recorders.keys(), ...this.account.names()])], turn = this.account.turn;
    if (this.account.stale()) this.account.load();
    if (!names.length) return this.send('channels', []);
    try {
      // One site being down or slow must not hide who is live on the other.
      const twitch = names.filter((n) => !isKick(n));
      const [a, b] = await Promise.all([
        twitch.length ? this.twitch.channels(twitch).catch((e) => { this.send('channels-error', e.message); return null; }) : [],
        Promise.all(names.filter(isKick).map((n) => this.kick.channel(n).catch(() => this.info.get(n) || null))),
      ]);
      if (turn !== this.account.turn) return; // the mode changed while Twitch was answering
      const list = [...(a || [...this.info.values()].filter((c) => !isKick(c.login))), ...b.filter(Boolean)];
      for (const c of list) {
        const before = this.info.get(c.login);
        this.info.set(c.login, c);
        if (before && !before.live && c.live && this.settings.notify && (this.settings.accountNotify || !this.account.follows.includes(c.login) || this.settings.follows.includes(c.login))) this.send('went-live', c);
        if (c.live && this.settings.pinned.includes(c.login) && (!this.recorders.has(c.login) || this.recorders.get(c.login).light)) this.record(c.login);
      }
      this.tracker.polled(list);
      this.send('channels', list);
    } catch (e) { this.send('channels-error', e.message); }
  }

  // Starts (or keeps) the buffer and chat feed for a channel. Light ones are for Radar: small picture, short buffer.
  record(name, light = false) {
    clearTimeout(this.lingers.get(name)); this.lingers.delete(name);
    const old = this.recorders.get(name);
    if (old && !['error', 'ended'].includes(old.status)) { if (old.light && !light) this.upgrade(name); return old; }
    if (old) this.drop(name);
    const windowMs = light ? LIGHT_WINDOW : this.settings.bufferMinutes * 60000;
    const kick = isKick(name);
    const rec = new Recorder({ channel: name, dir: this.bufferDir, ytdlp: this.ytdlp, windowMs, quality: this.quality(name), light,
      source: kick ? () => this.kick.formats(name) : null });
    this.recorders.set(name, rec);
    rec.on('status', (s) => this.send('recorder', s));
    const chat = kick ? new KickChat(name, { keepMs: windowMs, kick: this.kick }) : new ChatFeed(name, { keepMs: windowMs });
    this.chats.set(name, chat);
    chat.on('message', (m) => { if (this.watching === name) this.send('chat', { channel: name, message: m }); });
    chat.on('clear', (who) => this.send('chat-clear', { channel: name, login: who }));
    chat.on('room', async (id) => { chat.emotes = await loadEmotes(id); this.send('emotes', { channel: name, emotes: chat.emotes }); });
    this.tracker.attach(name, rec, chat);
    rec.start();
    this.sendRecording();
    return rec;
  }

  // The one picked for this channel in the player, or the usual one from Settings. '<=720' means the best up to 720p.
  quality(name) { const w = this.settings.watchQuality; return this.settings.quality?.[name] || (w === 'best' ? undefined : `<=${w}`); }

  // Someone opened a channel Radar was following: carry on in full quality.
  upgrade(name) {
    const rec = this.recorders.get(name);
    rec.light = false; rec.quality = this.quality(name); rec.wantReconnect = true;
    rec.windowMs = this.chats.get(name).keepMs = this.settings.bufferMinutes * 60000;
    this.sendRecording();
  }

  // Remembers how chat moved over the stream, so the library can show where each clip sits in it.
  saveStream(name) {
    const info = this.info.get(name), rec = this.recorders.get(name), first = rec?.segments[0], last = rec?.segments.at(-1);
    if (!first || !info?.live) return;
    try {
      this.library.saveStream({ key: info.live.id, login: name, channel: info.name, title: info.live.title, at: Date.parse(info.live.startedAt),
        end: last.pdt + last.dur * 1000, heat: this.chats.get(name).heat(first.pdt, last.pdt) });
    } catch (e) { console.error('saveStream', e); }
  }

  drop(name) {
    this.saveStream(name);
    this.tracker.detach(name);
    this.recorders.get(name)?.stop(); this.recorders.delete(name);
    this.chats.get(name)?.close(); this.chats.delete(name);
    this.sendRecording();
  }

  sendRecording() { this.send('recording', this.fullRecordings()); }
  fullRecordings() { return [...this.recorders].filter(([, r]) => !r.light).map(([n]) => n); }

  leave(name) {
    if (!name || !this.recorders.has(name) || this.settings.pinned.includes(name)) return;
    clearTimeout(this.lingers.get(name));
    this.lingers.set(name, setTimeout(() => { this.lingers.delete(name); if (this.watching === name) return; this.drop(name); if (this.settings.scouts.includes(name) && this.info.get(name)?.live) this.record(name, true); }, this.settings.lingerMinutes * 60000));
  }

  async withTmp(fn) {
    const dir = await fsp.mkdtemp(path.join(os.tmpdir(), 'harvest-'));
    try { return await fn(dir); } finally { await fsp.rm(dir, { recursive: true, force: true }).catch(() => {}); }
  }

  async finishClip(file, fields) {
    const p = await cutter.probe(file);
    const id = crypto.randomUUID();
    await cutter.previews(file, p.duration, path.join(this.thumbDir, id)).catch(() => {});
    const clip = this.library.add({ id, file, duration: p.duration, width: p.width, height: p.height, fps: p.fps, size: p.size, ...fields });
    this.send('library', { added: clip });
    return clip;
  }

  api = {
    boot: () => ({ base: this.base, settings: this.settings, recording: this.fullRecordings(), channels: [...this.info.values()],
      tools: { ytdlp: !!tools.ytdlp, ffmpeg: !!tools.ffmpeg }, signedIn: !!this.twitch.token, account: this.account.view(), frames: cutter.FRAMES }),

    settings: async (patch) => {
      const ok = { ...Object.fromEntries(Object.entries(patch).filter(([k]) => FROM_SCREENS.includes(k))), ...prefs.valid(patch) };
      Object.assign(this.settings, ok);
      if (ok.watchQuality) this.settings.quality = {};
      if (ok.encodeQuality) cutter.setQuality(ok.encodeQuality);
      if ('checkExports' in ok) setCheck(ok.checkExports);
      if ('chipExport' in ok) setChip(ok.chipExport);
      if (ok.bufferMinutes) for (const [n, r] of this.recorders) if (!r.light) { r.windowMs = ok.bufferMinutes * 60000; this.chats.get(n).keepMs = r.windowMs; }
      this.save(); this.emit('settings', ok);
      return this.settings;
    },

    // site: which half of the app is asking, so a bare name is searched there.
    open: async (text, site) => {
      const link = parseYoutubeLink(text) || parseKickLink(text) || parseLink(text);
      if (link) return link;
      const q = text.trim();
      if (/^https?:/.test(q)) throw new Error(site === 'kick' ? 'Paste a Kick channel or clip link, or a YouTube video.' : 'Paste a Twitch channel, video or clip link, or a YouTube video.');
      return { kind: 'search', q };
    },
    search: (q) => this.twitch.search(q),
    top: (game) => this.twitch.top(game),
    topPage: (game, after) => this.twitch.topPage(game, after),
    games: () => this.twitch.games(),
    refresh: () => this.poll(),

    channel: async (name) => {
      name = login(name);
      const c = isKick(name) ? await this.kick.channel(name) : await this.twitch.channel(name);
      if (c) this.info.set(name, c);
      return c;
    },
    videos: (name) => (isKick(name) ? kickVod.videos(this.kick, login(name)) : this.twitch.videos(login(name))),
    // Whether you can go back to the start of the stream that's on now: { state, id }. Kept a while, since the watch screen asks again and again.
    pastStream: async (name) => {
      name = login(name);
      const key = [name, this.info.get(name)?.live?.id, this.account.turn].join(), had = this.past.get(key);
      if (had && Date.now() - had.at < (had.state === 'open' ? 10 : 1) * 60000) return had;
      const got = await (isKick(name) ? kickVod.past(this.kick, name) : pastAccess(name, this.twitch.token)).catch(() => ({ state: 'unknown' }));
      const now = { at: Date.now(), ...got };
      this.past.set(key, now);
      return now;
    },
    // A page at a time: { list, next }. `next` goes back in as `after`, and is null once there is no more.
    videoPage: async (name, after) => (isKick(name) ? { list: await kickVod.videos(this.kick, login(name)), next: null } : this.twitch.videoPage(login(name), after)),
    clipPage: (name, period, after) => (isKick(name) ? this.kick : this.twitch).clipPage(login(name), period, after),

    follow: (name, on) => {
      name = login(name);
      const set = new Set(this.settings.follows);
      on ? set.add(name) : set.delete(name);
      this.settings.follows = [...set];
      this.save(); this.poll();
    },
    pin: (name, on) => {
      name = login(name);
      const set = new Set(this.settings.pinned);
      on ? set.add(name) : set.delete(name);
      this.settings.pinned = [...set];
      this.save();
      if (on) { if (this.info.get(name)?.live) this.record(name); } else if (this.watching !== name) this.leave(name);
    },

    watch: async (name) => {
      name = login(name);
      if (this.watching !== name) this.leave(this.watching);
      this.watching = name;
      this.account.watched(name);
      const rec = this.record(name);
      const chat = this.chats.get(name);
      return { url: `${this.base}/live/${name}/index.m3u8`, status: rec.summary(), messages: chat.messages.slice(-300), emotes: chat.emotes || {},
        moments: this.tracker.list(name) };
    },
    unwatch: () => { this.leave(this.watching); this.watching = null; },
    stopRecording: (name) => { if (this.watching !== name) this.drop(name); },
    liveQuality: (name, id) => {
      this.settings.quality = { ...this.settings.quality, [name]: id };
      this.save(); this.recorders.get(name)?.setQuality(id);
    },
    timeline: (name) => {
      const rec = this.recorders.get(name);
      if (!rec) return null;
      const s = rec.summary();
      return { ...s, heat: s.start ? this.chats.get(name).heat(s.start, s.end) : null };
    },
    chatAt: (name, before, count = 150) => {
      const all = this.chats.get(name)?.messages || [];
      return all.filter((m) => m.ts <= before).slice(-count);
    },
    openVod: async (id, quality) => {
      const kick = kickVod.isKickVod(id);
      if (!kick && !/^\d+$/.test(id)) throw new Error('That is not a Twitch video.');
      let v = this.vods.get(id);
      if (!v) {
        v = kick ? new kickVod.KickVod({ id, kick: this.kick }) : new Vod({ id, ytdlp: this.ytdlp });
        await v.open();
        v.chat = kick ? new kickVod.KickVodChat({ id, duration: v.duration, kick: this.kick, channelId: v.channelId, startedAt: v.meta.startedAt }) : new VodChat({ id, duration: v.duration });
        this.vods.set(id, v);
      }
      if (quality) await v.setQuality(quality); else await v.refresh().catch(() => {});
      v.chat.duration = v.duration;
      return { url: `${this.base}/vod/${id}/index.m3u8`, ...v.describe() };
    },

    vodChat: (id, at) => this.vods.get(id)?.chat.view(at) ?? null,
    vodHeat: (id) => this.vods.get(id)?.chat.heat() ?? null,

    clipLive: async ({ channel, start, end, title, hook = '', tags = [], exact = this.settings.exact }) => {
      const rec = this.recorders.get(channel), chat = this.chats.get(channel);
      if (!rec) throw new Error('This channel is no longer being recorded.');
      const last = rec.segments.at(-1);
      if (!last) throw new Error('Nothing is recorded yet. Give it a few seconds.');
      start = Math.max(start, rec.segments[0].pdt); end = Math.min(end, last.pdt + last.dur * 1000);
      if (!(end - start >= 500)) throw new Error('That clip is too short.');
      const info = this.info.get(channel) || await this.api.channel(channel).catch(() => null);
      const live = info?.live, startedAt = live?.startedAt ? Date.parse(live.startedAt) : null;
      const name = info?.name || channel;
      title = clean(title, 100) || (startedAt ? `${name} at ${clock((start - startedAt) / 1000)}` : `${name} ${new Date(start).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}`);
      const heat = chat.heat(start, end + 8000), messages = chat.between(start, end + 8000);
      return this.withTmp(async (dir) => {
        const file = await fileFor(this, 'clip', { channel: name, at: startedAt || start, stream: live?.title, game: live?.game, title });
        const r = await cutter.cut({ runs: rec.runs(start, end), start, end, exact, out: file, dir }).finally(() => release(file));
        const lines = messages.slice(0, 5000).map((m) => ({ t: (m.ts - r.start) / 1000, name: m.name, color: m.color, text: m.text, emotes: m.emotes }));
        this.saveStream(channel);
        return this.finishClip(file, {
          title, hook, tags, login: channel, channel: name, stream_key: live?.id || `${channel}-${day(start)}`, stream_title: live?.title || '', stream_at: startedAt || start,
          game: live?.game || '', source: 'live', source_ref: channel, start_ms: Math.round(r.start),
          heat: Math.max(0, ...heat.counts) * 12, chat: JSON.stringify(lines), chat_text: lines.map((l) => l.text).join(' ').slice(0, 60000),
        });
      });
    },

    clipVod: async ({ id, start, end, title, hook = '', tags = [], exact = this.settings.exact }) => {
      const v = this.vods.get(id);
      if (!v) throw new Error('Open the video again first.');
      if (!(end - start >= 0.5)) throw new Error('That clip is too short.');
      const m = v.meta, game = m.chapters.find((c) => start >= c.start && start < c.end)?.title || '';
      title = clean(title, 100) || `${m.name} at ${clock(start)}`;
      return this.withTmp(async (dir) => {
        const runs = await v.runs(start, end, dir);
        const file = await fileFor(this, 'clip', { channel: m.name, at: m.startedAt, stream: m.title, game, title });
        const r = await cutter.cut({ runs, start: start * 1000, end: end * 1000, exact, out: file, dir }).finally(() => release(file));
        // Chat is a bonus here: a slow or missing replay must not hold the clip up.
        const chat = await Promise.race([v.chat.range(start, end + 8).catch(() => null), new Promise((ok) => setTimeout(ok, 4000))]);
        const lines = (chat?.messages || []).slice(0, 5000).map((x) => ({ t: x.t - r.start / 1000, name: x.name, color: x.color, text: x.text, emotes: x.emotes }));
        const buckets = {}; for (const l of lines) { const b = Math.floor(l.t / 5); buckets[b] = (buckets[b] || 0) + 1; }
        const heat = v.chat.heat();
        this.library.saveStream({ key: `v${id}`, login: m.login, channel: m.name, title: m.title, at: m.startedAt, end: m.startedAt + v.duration * 1000,
          heat: { start: m.startedAt, step: heat.step * 1000, counts: heat.counts } });
        return this.finishClip(file, { title, hook, tags, login: m.login, channel: m.name, stream_key: `v${id}`, stream_title: m.title, stream_at: m.startedAt,
          game, source: 'vod', source_ref: id, start_ms: Math.round(r.start),
          heat: Math.max(0, ...Object.values(buckets)) * 12, chat: JSON.stringify(lines), chat_text: lines.map((l) => l.text).join(' ').slice(0, 60000) });
      });
    },

    ytdlpVersion: () => this.ytdlp.version(),
  };

  async stop() {
    clearInterval(this.timer);
    this.tracker.stop();
    this.lingers.forEach(clearTimeout);
    for (const n of this.recorders.keys()) this.saveStream(n);
    for (const d of this.downloads.values()) d.abort.abort();
    this.speech.stop(); this.sounds.stop(); this.graphics.close();
    for (const c of this.chats.values()) c.close();
    await Promise.all([...this.recorders.values()].map((r) => r.stop()));
    this.server?.closeAllConnections(); this.server?.close();
    this.library.close();
    if (this.ytdlp.token) this.ytdlp.setToken(null);
  }
}

module.exports = { Core, parseLink, clean };
