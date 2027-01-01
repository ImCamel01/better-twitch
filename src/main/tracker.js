// Runs the moment finder on every channel being recorded, saves what it finds, and answers the interface's questions about it.
const fsp = require('fs').promises;
const path = require('path');
const crypto = require('crypto');
const cutter = require('./cutter');
const { Finder, Levels, LEVELS } = require('./finder');
const { read } = require('./signals');
const { loudness } = require('./loudness');
const { SourceTail } = require('./tail');
const { Finds } = require('./finds');
const { VodFinder } = require('./vod-finder');
const { Series, row, inOrder, loudRow, viewerRow, ranked } = require('./series');
const { fileFor } = require('./saves');
const { isKickVod, madeClips: kickClips } = require('./kick-vod');
const { clean } = require('./names');
const { isKick, slugOf, SLUG } = require('./kick');
const { streamClips } = require('./stream-clips');

const LIGHT_WINDOW = 10 * 60000;
// The streamers being followed. Everything a person can set is in prefs-moments.js.
const DEFAULTS = { scouts: [], ...Object.fromEntries(require('./prefs-moments').map((p) => [p.id, p.default])) };

class Tracker {
  constructor(core) {
    this.core = core; this.on = new Map(); this.vods = new Map(); this.clips = new Map(); this.waiting = new Set();
    this.finds = new Finds(path.join(core.dataDir, 'moments.db'), path.join(core.dataDir, 'moments'));
    this.timer = setInterval(() => this.tick(), 1000);
  }

  // Settings in the shape the finder wants. Rebuilt only when one of them changes.
  prefs() {
    const s = this.core.settings, key = JSON.stringify([s.momentWords, s.momentIgnore, s.momentPeople, s.momentReactions, s.momentAsks, s.momentLoud, s.momentLead, s.momentEnding, s.momentMin, s.momentMax]);
    if (this.prefKey !== key) {
      const list = (t) => String(t).toLowerCase().split(',').map((x) => x.trim()).filter(Boolean);
      this.prefKey = key;
      this.prefList = { words: list(s.momentWords), ignore: new Set(list(s.momentIgnore)), weigh: { people: s.momentPeople, reactions: s.momentReactions, clip: s.momentAsks, loud: s.momentLoud },
        cut: { before: s.momentLead, after: s.momentEnding, min: s.momentMin, max: Math.max(s.momentMin, s.momentMax) } };
    }
    return this.prefList;
  }
  // Moment finder only works for streamers it was turned on for.
  finding(name) { const s = this.core.settings; return s.momentEveryone || s.scouts.includes(name); }
  wanted(m) { return !this.core.settings.momentHide.includes(m.type); }

  // Called with every new recorder and chat feed.
  attach(name, rec, chat) {
    this.detach(name);
    const levels = new Levels(), series = new Series();
    const t = { name, rec, chat, levels, series, moments: [], queue: [], since: 0, now: 0 };
    t.finder = new Finder({ start: Date.now(), levels, level: () => this.core.settings.momentLevel, prefs: () => this.prefs(), emotes: () => chat.emotes, onMoment: (m) => this.moment(t, m) });
    t.finder.onScore = (at, v) => { series.score(at - 4000, v); t.now = v; };
    chat.on('message', (m) => {
      t.finder.add(m);
      series.chat(m.ts, m.login, read(m, this.prefs()));
      if (m.notice) this.finds.event(name, { at: m.ts, ...m.notice });
    });
    rec.on('segment', (s) => this.hear(t, s));
    if (rec.light) t.tail = new SourceTail(rec, () => this.core.settings.momentQuality);
    this.on.set(name, t);
  }

  detach(name) { const t = this.on.get(name); if (!t) return; t.gone = true; t.tail?.close(); this.on.delete(name); }

  tick() {
    const now = Date.now();
    for (const t of this.on.values()) {
      t.finder.to(now - 1500); // a little late, so slow messages are counted
      if (Math.floor(now / 1000) % 30 === 0) t.series.trim(now - Math.max(t.rec.windowMs, 3600e3), now);
      else if (Math.floor(now / 1000) % 5 === 0) t.series.trim(0, now);
    }
  }

  // Measures loudness about every eight seconds of stream, all pieces in one go.
  hear(t, seg) {
    t.queue.push(seg);
    const split = t.queue.length > 1 && (t.queue[0].gen !== seg.gen || t.queue[0].initFile !== seg.initFile);
    if (!split && t.queue.reduce((n, s) => n + s.dur, 0) < 8) return;
    const part = split ? t.queue.splice(0, t.queue.length - 1) : t.queue.splice(0);
    t.work = (t.work || Promise.resolve()).then(async () => {
      const files = [part[0].initFile, ...part.map((s) => s.file)].filter(Boolean);
      const list = await loudness(await Promise.all(files.map((f) => fsp.readFile(f))));
      if (!part[0].ad) t.levels.add(part[0].pdt, list);
    }).catch(() => {});
  }

  moment(t, m) {
    m.id = `${t.name}-${m.id}`;
    if (t.dismissed?.has(m.id) || (!this.wanted(m) && !t.moments.some((x) => x.id === m.id))) return;
    t.moments = [...t.moments.filter((x) => x.id !== m.id), m];
    // The timeline's score needs chat judged either way. Without Moment finder nothing is shown, told or saved.
    if (!this.finding(t.name)) return;
    this.core.send('moment', { channel: t.name, moment: m });
    t.tail?.hold(m.start - this.spare, m.end + this.spare);
    if (!m.live) this.save(t, m).catch((e) => console.error('moment', t.name, e.message));
  }

  get spare() { return Math.max(0, this.core.settings.momentSpare) * 1000; }

  async save(t, m) {
    const { core } = this, from = m.start - this.spare, to = m.end + this.spare, done = () => t.gone || t.rec.status === 'ended' || (t.rec.segments.at(-1)?.pdt ?? 0) >= to;
    this.waiting.add(m.id);
    try {
      for (let i = 0; i < 90 && !done(); i++) { t.tail?.hold(from, to); await new Promise((r) => setTimeout(r, 1000)); }
      if (t.gone || t.dismissed?.has(m.id) || !this.finding(t.name)) return;
      if (t.tail) await new Promise((r) => setTimeout(r, 5000)); // its list is read every few seconds
      const info = core.info.get(t.name), live = info?.live, file = path.join(this.finds.dir, `${m.id}.mp4`);
      const r = await core.withTmp(async (dir) => {
        const source = t.tail && await t.tail.runs(from, to, dir).catch(() => null), runs = source || t.rec.runs(from, to);
        const at = Math.max(from, runs[0]?.start ?? from), last = runs.at(-1);
        return { ...await cutter.cut({ runs, start: at, end: Math.min(to, last ? last.start + last.dur * 1000 : to), exact: false, out: file, dir }), backup: !!t.tail && !source };
      });
      const p = await cutter.probe(file);
      await cutter.previews(file, p.duration, path.join(core.thumbDir, `m-${m.id}`)).catch(() => {});
      const chat = t.chat.between(from, to + 8000).slice(0, 4000).map((x) => ({ t: x.ts, name: x.name, color: x.color, text: x.text, emotes: x.emotes }));
      const find = this.finds.add({ id: m.id, login: t.name, name: info?.name || t.name, stream_key: live?.id || null, stream_title: live?.title || '', stream_at: live?.startedAt ? Date.parse(live.startedAt) : null,
        game: live?.game || '', at: Math.round(m.at), score: m.score, type: m.type, file, file_start: r.start, duration: p.duration, size: p.size, moment: { ...m, height: p.height, backup: r.backup }, chat });
      core.send('find', find);
      const s = core.settings;
      if (s.momentAutoClip && m.score >= s.momentAutoClip) await this.clip(m.id).catch((e) => console.error('auto clip', e.message));
      if (s.momentAlerts && m.score >= s.momentAlertScore) core.send('alert', { title: `${find.name}: ${m.title}`, body: [`Score ${m.score}`, ...m.reasons.slice(0, 2).map((x) => x.label)].join(', '), route: { view: 'radar', find: m.id } });
      for (const id of await this.finds.tidy(s.momentGB * 1e9, s.momentDays)) core.send('find', this.finds.get(id));
    } finally { this.waiting.delete(m.id); }
  }

  // What was noticed before it was turned on is there at once, as long as it's still in the recording.
  list(name) { const on = this.finding(name); return (this.on.get(name)?.moments || []).filter((m) => on || m.kind === 'mark').sort((a, b) => a.at - b.at); }
  mark(name, at) {
    const t = this.on.get(name), end = t?.rec.segments.at(-1), m = { id: crypto.randomUUID(), kind: 'mark', type: 'mark', at, start: at - 25000, end: Math.min(at + 10000, end ? end.pdt + end.dur * 1000 : at), score: 0, strength: 0, word: '', title: 'You marked this', reasons: [], live: false };
    if (t) t.moments = [...t.moments, m];
    this.core.send('moment', { channel: name, moment: m });
    return m;
  }
  dismiss(name, id) {
    const t = this.on.get(name);
    if (t) { t.moments = t.moments.filter((m) => m.id !== id); (t.dismissed ??= new Set()).add(id); }
    if (this.finds.get(id)) this.finds.set(id, { state: 'passed' });
    this.core.send('moment-gone', { channel: name, id });
  }

  // Every minute, with everyone we keep an eye on.
  polled(list) {
    const at = Math.floor(Date.now() / 60000) * 60000, { settings } = this.core;
    for (const c of list) {
      if (!c.live) continue;
      this.finds.seen(c.login, at, c.live.viewers, c.live.game);
      if (settings.scouts.includes(c.login) && !this.core.recorders.has(c.login)) this.core.record(c.login, true);
    }
  }

  // Clips other people made of one stream. Asked again at most once a minute.
  // Fails quietly for the timeline; `say` passes the reason on when there is nothing to show instead.
  madeBy(video, fresh = 60000, say = false) {
    const c = this.clips.get(video);
    if (c && Date.now() - c.at < (c.many ? Math.max(fresh, 300000) : fresh)) return c.list; // a stream with over 500 clips takes many calls
    const last = c?.list || Promise.resolve([]), asked = (isKickVod(video) ? kickClips(this.core.kick, video) : this.core.twitch.madeClips(video));
    const kept = asked.catch(() => last);
    const now = { at: Date.now(), list: kept };
    this.clips.set(video, now);
    asked.then((l) => { now.many = l.length > 500; }, () => {});
    asked.catch(() => { if (this.clips.get(video)?.list === kept) this.clips.set(video, { at: 0, list: last }); }); // so the next one asks again
    return say ? asked.catch(async (e) => { const l = await last; if (l.length) return l; throw e; }) : kept;
  }
  async madeLive(t) {
    if (isKick(t.name)) return [];
    if (!t.archive || Date.now() - t.archiveAt > 10 * 60000) { t.archiveAt = Date.now(); t.archive = this.core.twitch.archiveOf(t.name).catch(() => null); }
    const a = await t.archive;
    // Past streams start about 3 s after the time Twitch gives for the stream, and the recorder knows the real one.
    return a ? (await this.madeBy(a.id)).map((c) => ({ ...c, at: (t.rec.epoch ?? a.startedAt) + c.offset * 1000 })) : [];
  }

  async activity({ login, vod }) {
    if (vod) return this.vod(vod)?.activity() ?? null;
    const t = this.on.get(login), s = t?.rec.summary();
    if (!s?.start) return null;
    const from = s.start, to = s.end, seen = this.finds.viewers(login, from - 60000, to), events = this.finds.events(login, from, to);
    const made = (await this.madeLive(t)).filter((c) => c.at >= from && c.at <= to);
    const series = (k) => t.series.row(k, from, to), any = (k) => { const r = series(k); return r.counts.some(Boolean) ? row(k, r) : null; };
    return { from, to, done: false, rows: inOrder([
      row('spikes', { ...series('spikes'), top: 100, line: LEVELS[this.core.settings.momentLevel] || LEVELS.normal, items: ranked(this.list(login).filter((m) => m.at >= from)) }),
      made.length ? row('clips', { items: dots(made) }) : null,
      row('messages', series('messages')), row('chatters', series('chatters')), any('funny'), any('hype'), any('shock'),
      loudRow(t.levels, from, to), viewerRow(seen, from, to),
      ...eventRows(events, from, to), categoryRow(seen, from, to, this.core.info.get(login)?.live?.game),
      s.ads.length ? row('ads', { items: s.ads.map(([a, b]) => ({ at: a, end: b, label: 'Ad break' })) }) : null,
    ]) };
  }

  vod(id) {
    const v = this.core.vods.get(id);
    if (!v) return null;
    if (this.vods.get(id)?.v !== v) { this.vods.get(id)?.close(); this.vods.set(id, new VodFinder(this, v)); }
    return this.vods.get(id);
  }

  async clip(id, { start, end, title } = {}) {
    const { core } = this, f = this.finds.raw(id);
    if (!f) throw new Error('That moment is gone.');
    if (!f.file) throw new Error('The video for this moment was cleared to save space.');
    const m = JSON.parse(f.moment), a = Math.max(start ?? m.start, f.file_start), b = Math.min(end ?? m.end, f.file_start + f.duration * 1000);
    if (!(b - a >= 500)) throw new Error('That clip is too short.');
    title = clean(title, 100) || `${f.name}: ${m.title}`;
    const clip = await core.withTmp(async (dir) => {
      const file = await fileFor(core, 'clip', { channel: f.name, at: f.stream_at || f.at, stream: f.stream_title, game: f.game, title });
      const r = await cutter.cut({ runs: [{ gen: 0, look: '', init: null, files: [f.file], start: f.file_start, dur: f.duration }], start: a, end: b, exact: core.settings.exact, out: file, dir });
      const lines = JSON.parse(f.chat).filter((x) => x.t >= r.start && x.t <= b + 8000).map((x) => ({ ...x, t: (x.t - r.start) / 1000 }));
      const per = {}; for (const l of lines) { const k = Math.floor(l.t / 5); per[k] = (per[k] || 0) + 1; }
      return core.finishClip(file, { title, login: f.login, channel: f.name, stream_key: f.stream_key || `${f.login}-${f.at}`, stream_title: f.stream_title, stream_at: f.stream_at || f.at, game: f.game, source: 'live', source_ref: f.login,
        start_ms: Math.round(r.start), heat: Math.max(0, ...Object.values(per)) * 12, chat: JSON.stringify(lines), chat_text: lines.map((l) => l.text).join(' ').slice(0, 60000) });
    });
    this.finds.set(id, { state: 'clipped', clip_id: clip.id });
    core.send('find', this.finds.get(id));
    return clip;
  }

  radar() {
    const { core } = this, now = Date.now();
    return {
      scouts: [...new Set([...core.settings.scouts, ...[...this.on.keys()].filter((n) => this.finding(n))])].map((login) => {
        const t = this.on.get(login), c = core.info.get(login), s = t?.series.row('messages', now - 10 * 60000, now - 5000);
        return { login, name: c?.name || login, avatar: c?.avatar, live: c?.live || null, scouting: core.settings.scouts.includes(login), on: !!t, light: !!t?.rec.light, watching: core.watching === login, status: t?.rec.status || null,
          ready: t ? now - t.finder.began > 70000 : false, chat: s ? s.counts : [], score: t?.now || 0, found: t?.moments.length || 0 };
      }),
      ...this.finds.counts(), limit: core.settings.momentGB * 1e9,
    };
  }

  stop() { clearInterval(this.timer); for (const n of [...this.on.keys()]) this.detach(n); for (const v of this.vods.values()) v.close(); this.finds.close(); }
}

const dots = (list) => { const top = Math.max(...list.map((c) => c.views), 1); return list.map((c) => ({ at: c.at, label: `${c.title || 'Clip'}, ${c.views} views${c.by ? `, by ${c.by}` : ''}`, size: Math.max(0.15, Math.sqrt(c.views / top)), url: c.url })); };
function eventRows(events, from, to) {
  const subs = events.filter((e) => e.kind === 'sub'), raids = events.filter((e) => e.kind === 'raid'), step = 10000, a = Math.floor(from / step), counts = Array(Math.max(1, Math.ceil(to / step) - a)).fill(0);
  for (const e of subs) { const i = Math.floor(e.at / step) - a; if (counts[i] != null) counts[i] += e.n; }
  const top = Math.max(1, ...raids.map((e) => e.n));
  return [subs.length ? row('subs', { start: a * step, step, counts, top: Math.max(...counts) }) : null, raids.length ? row('raids', { items: raids.map((e) => ({ at: e.at, label: e.label, size: Math.max(0.3, e.n / top) })) }) : null];
}
function categoryRow(seen, from, to, now) {
  const items = [];
  for (const v of seen) { if (!v.game) continue; const last = items.at(-1); if (last?.label === v.game) last.end = v.at + 60000; else { if (last) last.end = v.at; items.push({ at: Math.max(from, v.at), end: v.at + 60000, label: v.game }); } }
  if (!items.length && now) items.push({ at: from, end: to, label: now });
  if (items.length) { items[0].at = from; items.at(-1).end = to; }
  return items.length ? row('category', { items }) : null;
}

// Interface calls. `mark` and `dismissMoment` keep their old names.
const momentsApi = (core) => {
  const { tracker } = core;
  return {
    activity: (ref) => tracker.activity(ref),
    vodMoments: (id) => tracker.vod(id)?.result() ?? null,
    // What viewers already clipped from a past stream: ready at once, unlike reading the chat.
    vodClips: async (id) => [...await (isKickVod(id) ? tracker.madeBy(id, 300000) : core.twitch.madeClips(id))].sort((a, b) => b.views - a.views),
    streamClips: (name) => streamClips(core, String(name).toLowerCase()),
    moments: (name) => tracker.list(name),
    findInVod: (id) => tracker.vod(id)?.turnOn(),
    radar: () => tracker.radar(),
    finds: (filter) => tracker.finds.list(filter),
    findClip: (id, cut) => tracker.clip(id, cut),
    // How busy chat was across each saved video, for a small graph.
    findCurves: (ids) => Object.fromEntries((ids || []).slice(0, 20).map((id) => tracker.finds.raw(id)).filter((r) => r?.file_start && r.duration > 0).map((r) => { const n = new Array(44).fill(0); for (const m of JSON.parse(r.chat || '[]')) { const i = Math.floor(((m.t - r.file_start) / (r.duration * 1000)) * 44); if (i >= 0 && i < 44) n[i]++; } return [r.id, n]; })),
    findState: (ids, state) => { if (!['new', 'passed', 'clipped'].includes(state)) throw new Error('Unknown state.'); for (const id of ids) tracker.finds.set(id, { state }); core.send('find', {}); },
    scout: (name, on) => {
      name = String(name).toLowerCase().trim();
      const kick = isKick(name);
      if (kick ? !SLUG.test(slugOf(name)) : !/^[a-z0-9_]{2,25}$/.test(name)) throw new Error(`That is not a ${kick ? 'Kick' : 'Twitch'} channel name.`);
      const set = new Set(core.settings.scouts);
      if (on && !set.has(name) && set.size >= core.settings.momentStreams) throw new Error(`You set Moment finder to follow up to ${core.settings.momentStreams} streamers at once. You can raise that in Settings.`);
      on ? set.add(name) : set.delete(name);
      core.settings.scouts = [...set]; core.save();
      if (!on && core.recorders.get(name)?.light) core.drop(name);
      return core.poll();
    },
    mark: (name, at) => tracker.mark(name, at),
    dismissMoment: (name, id) => tracker.dismiss(name, id),
  };
};

module.exports = { Tracker, momentsApi, MOMENT_DEFAULTS: DEFAULTS, LIGHT_WINDOW, dots };
