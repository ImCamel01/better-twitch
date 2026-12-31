// Kick's past streams (beta). Unofficial addresses on web.kick.com, checked on real Kick 2026-12-28; Kick can change them any day.
// A past stream is called "kick~<slug>~<video id>" everywhere inside the app.
const { Vod } = require('./vod');
const { VodChat } = require('./vod-chat');
const { parseMaster } = require('./hls');
const { YtDlp } = require('./ytdlp');
const { PREFIX, SLUG, loginOf, readText, nameOf, when, webBase } = require('./kick');
const { run, tools } = require('./tools');

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const isKickVod = (id) => String(id).startsWith(PREFIX) && UUID.test(String(id).split('~')[2] || '');
function partsOf(id) {
  const [, slug, video] = String(id).split('~');
  if (!SLUG.test(slug || '') || !UUID.test(video || '')) throw new Error('That is not a Kick past stream.');
  return { slug, video };
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function channelOf(kick, slug) {
  const c = await kick.raw(slug);
  if (!c?.id) throw new Error('That channel does not exist on Kick.');
  return { id: c.id, name: nameOf(c.user?.username, slug) };
}

const shape = (slug, v) => ({ id: `${PREFIX}${slug}~${v.id}`, title: v.title || '', duration: v.duration || (v.is_live ? Math.max(0, (Date.now() - Date.parse(v.start_time)) / 1000) : 0), publishedAt: when(v.start_time), views: v.viewer_count || 0,
  recording: !!v.is_live, game: v.category?.name || '', preview: v.thumbnail?.src || '', chapters: [] });

async function videos(kick, login) {
  const slug = login.slice(PREFIX.length), c = await channelOf(kick, slug);
  const d = await kick.web(`/api/v1/channels/${c.id}/videos`);
  return (d?.data || []).filter((v) => UUID.test(v.id)).map((v) => shape(slug, v));
}

// Whether the stream that's on now can already be played from its start. Kick may only put the video up once it's over.
async function past(kick, login) {
  const now = (await videos(kick, login)).find((v) => v.recording);
  if (!now) return { state: 'off' };
  try { const v = await video(kick, now.id); await formatsOf(kick, v.master); return { state: 'open', id: now.id }; } catch { return { state: 'later' }; }
}

// One past stream, with the address of its video.
async function video(kick, id) {
  const { slug, video: uuid } = partsOf(id), c = await channelOf(kick, slug);
  const v = (await kick.web(`/api/v1/channels/${c.id}/videos/${uuid}`))?.data;
  if (!v) throw new Error('That past stream is gone from Kick. Kick deletes them after about 30 days.');
  if (!/^https?:\/\//.test(v.recording_url || '')) throw new Error("Kick hasn't made the video of this stream available yet.");
  return { ...shape(slug, v), channelId: c.id, slug, name: c.name, login: loginOf(slug), master: v.recording_url };
}

async function formatsOf(kick, master) {
  const res = await kick.videoFetch(master, { signal: AbortSignal.timeout(20000) });
  if (!res.ok) throw new Error(`Kick's video server answered ${res.status}.`);
  const list = parseMaster(await res.text(), master);
  if (!list.length) throw new Error("Kick's video list was empty.");
  return list;
}

class KickVod extends Vod {
  constructor({ id, kick, quality }) { super({ id, quality }); this.kick = kick; }

  async open() {
    const v = await video(this.kick, this.id);
    this.formats = await formatsOf(this.kick, v.master);
    this.format = YtDlp.pick(this.formats, this.quality);
    // There's no sound-only copy, so loudness is read from the smallest picture.
    const small = this.formats.reduce((a, b) => (b.height < a.height ? b : a));
    this.audio = { url: small.url, http_headers: small.headers };
    this.channelId = v.channelId; this.slug = v.slug;
    this.meta = { id: this.id, title: v.title, name: v.name, login: v.login, startedAt: Date.parse(v.publishedAt), duration: v.duration, site: 'kick',
      chapters: v.game ? [{ start: 0, end: v.duration, title: v.game }] : [] };
    await this.refresh();
    return this.describe();
  }
}

// Kick hands chat out five seconds at a time, at most 25 lines a call, so a busy stretch takes a few calls.
class KickVodChat extends VodChat {
  constructor({ id, duration, kick, channelId, startedAt }) { super({ id, duration }); Object.assign(this, { kick, channelId, startedAt, span: 5, maxScan: 240 }); }

  async ask(query) {
    try { return await this.kick.web(`/api/v1/chat/${this.channelId}/history?${query}`); }
    catch (e) {
      if (++this.refused >= 3) { this.none = true; throw new Error('Kick is not sharing chat replay right now.'); }
      await sleep(this.pause ?? 5000);
      return this.ask(query);
    }
  }

  async load(offset) {
    const from = Math.floor((this.startedAt / 1000 + offset) / 5) * 5, to = from + 5;
    let d = await this.ask(`start_time=${new Date(from * 1000).toISOString()}`);
    let list = d?.data?.messages || [];
    if (list.length >= 25) {
      // Read the same five seconds again from the far end, newest first, until it reaches back past the start.
      let cursor = to * 1e6;
      for (let i = 0; i < 8 && cursor > from * 1e6; i++) {
        d = await this.ask(`cursor=${cursor}`);
        const page = d?.data?.messages || [];
        list = [...list, ...page];
        const next = Number(d?.data?.cursor);
        if (!page.length || !(next < cursor)) break;
        cursor = next;
      }
    }
    this.refused = 0;
    const fresh = [];
    for (const m of list) {
      const at = Date.parse(m.created_at) / 1000;
      if (!m.sender || this.ids.has(m.id) || at < from || at >= to) continue;
      this.ids.add(m.id);
      fresh.push({ n: ++this.n, t: Math.max(0, at - this.startedAt / 1000), login: m.sender.slug, name: m.sender.username, color: /^#[0-9a-f]{6}$/i.test(m.sender.identity?.color || '') ? m.sender.identity.color : null,
        badges: (m.sender.identity?.badges || []).map((b) => b.type), ...readText(m.content) });
    }
    if (fresh.length) this.messages = [...this.messages, ...fresh].sort((a, b) => a.t - b.t || a.n - b.n);
    const a = from - this.startedAt / 1000;
    this.cover(Math.max(0, Math.min(a, offset)), Math.min(this.duration, Math.max(a + 5, offset + 0.5)));
  }
}

// Clips viewers made of this stream. Only the single-clip address says where in the stream one is, so the likely ones are looked up.
async function madeClips(kick, id, most = 40) {
  const { slug, video: uuid } = partsOf(id), v = await video(kick, id), start = Date.parse(v.publishedAt), end = start + v.duration * 1000;
  const all = new Map();
  for (const period of ['LAST_WEEK', 'ALL_TIME']) for (const c of await kick.clips(loginOf(slug), period).catch(() => [])) all.set(c.slug, c);
  const near = [...all.values()].filter((c) => { const at = Date.parse(c.createdAt); return at >= start - 60000 && at <= end + 7 * 86400e3; })
    .sort((a, b) => (Date.parse(a.createdAt) <= end + 3600e3 ? 0 : 1) - (Date.parse(b.createdAt) <= end + 3600e3 ? 0 : 1) || b.views - a.views).slice(0, most);
  const out = [];
  for (let i = 0; i < near.length; i += 4) {
    await Promise.all(near.slice(i, i + 4).map(async (c) => {
      const full = await kick.clip(c.slug).catch(() => null);
      if (full?.vodId === uuid && full.offset != null) out.push({ title: full.title, views: full.views, duration: full.duration, offset: full.offset, preview: full.preview, by: full.by, url: full.url });
    }));
  }
  return out.sort((a, b) => a.offset - b.offset);
}

// The whole video, or part of it, copied as it is.
async function download({ kick, id, quality, start, end, out, signal, onPercent }) {
  const v = await video(kick, id), format = YtDlp.pick(await formatsOf(kick, v.master), quality), from = start || 0, len = (end ?? v.duration) - from;
  await run(tools.ffmpeg, ['-hide_banner', '-nostdin', '-y', '-progress', 'pipe:1', '-nostats', ...(from ? ['-ss', String(from)] : []), '-i', format.url, '-t', String(len), '-c', 'copy', '-bsf:a', 'aac_adtstoasc', '-movflags', '+faststart', out],
    { signal, onLine: (l) => { const m = /^out_time_us=(\d+)/.exec(l); if (m) onPercent(Math.min(99, Math.round((m[1] / 1e6 / len) * 100))); } });
}

module.exports = { KickVod, KickVodChat, isKickVod, partsOf, videos, past, video, formatsOf, madeClips, download };
