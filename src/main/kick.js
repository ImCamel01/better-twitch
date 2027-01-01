// Kick (beta). Reads what kick.com's own website reads: these addresses are not a published API, so Kick can change them any day.
// No account is ever used here. A Kick channel's name inside the app is "kick~<slug>", which no Twitch name can collide with.
const { ChatFeed } = require('./chat');
const { parseMaster } = require('./hls');

const PREFIX = 'kick~';
const isKick = (name) => String(name || '').startsWith(PREFIX);
const slugOf = (name) => String(name).slice(PREFIX.length);
const loginOf = (slug) => PREFIX + String(slug).toLowerCase();
const SLUG = /^[a-z0-9_-]{2,40}$/;
const CLIP_ID = /^clip_[A-Za-z0-9]+$/;
const base = () => process.env.BT_KICK || 'https://kick.com';
const webBase = () => process.env.BT_KICK_WEB || 'https://web.kick.com';
const clipHost = () => process.env.BT_KICK_CLIPS || 'https://clips.kick.com';
// Kick writes times as "2026-12-27 20:27:40", meaning UTC.
const when = (s) => { const t = Date.parse(/[zZ]|[+-]\d\d:?\d\d$/.test(s || '') ? s : `${String(s || '').replace(' ', 'T')}Z`); return Number.isFinite(t) ? new Date(t).toISOString() : new Date().toISOString(); };
// Kick usernames carry "(Kick)" everywhere they're saved, so one streamer's Kick and Twitch clips stay apart.
const nameOf = (username, slug) => `${username || slug} (Kick)`;

function parseKickLink(text) {
  const s = String(text || '').trim();
  let m;
  if ((m = s.match(/kick\.com\/([\w-]+)\/videos\/([0-9a-f]{8}-[0-9a-f-]{27})/i))) return { kind: 'vod', id: `${loginOf(m[1])}~${m[2].toLowerCase()}`, at: Number(s.match(/[?&]t=(\d+)/)?.[1] || 0) };
  if ((m = s.match(/kick\.com\/([\w-]+)\/clips\/(clip_[A-Za-z0-9]+)/)) || (m = s.match(/kick\.com\/([\w-]+)\/?\?clip=(clip_[A-Za-z0-9]+)/))) return { kind: 'clip', url: `https://kick.com/${m[1].toLowerCase()}/clips/${m[2]}`, id: m[2], slug: m[1].toLowerCase() };
  if ((m = s.match(/kick\.com\/([\w-]{2,40})\/?(?:[?#].*)?$/))) return { kind: 'channel', login: loginOf(m[1]) };
  return null;
}

class Kick {
  constructor(fetcher) { this.fetcher = fetcher || ((u, o) => fetch(u, o)); this.cache = new Map(); }

  // null means Kick has no such thing.
  async get(path, host = base()) {
    let res;
    try { res = await this.fetcher(host + path, { headers: { accept: 'application/json' }, signal: AbortSignal.timeout(15000) }); } catch { throw new Error("Couldn't reach Kick. Check your internet and try again."); }
    if (res.status === 404) return null;
    if (res.status === 429) throw new Error('Kick wants a short break. Try again in a minute.');
    if (!res.ok) throw new Error(res.status === 403 ? 'Kick is turning the app away right now. Try again in a minute.' : `Kick answered ${res.status}.`);
    try { return await res.json(); } catch { throw new Error('Kick sent something the app could not read. Kick is in beta here and they may have changed their site.'); }
  }

  web(path) { return this.get(path, webBase()); }
  videoFetch(url, o) { return this.fetcher(url, o); }

  async raw(slug) {
    if (!SLUG.test(slug)) throw new Error('That is not a Kick channel name.');
    return this.get(`/api/v2/channels/${slug}`);
  }

  async channel(name) {
    const c = await this.raw(slugOf(name));
    if (!c?.slug) return null;
    const l = c.livestream?.is_live ? c.livestream : null;
    this.cache.set(loginOf(c.slug), { chatroom: c.chatroom?.id, channel: c.id });
    return {
      id: `kick-${c.id}`, login: loginOf(c.slug), name: nameOf(c.user?.username, c.slug), avatar: c.user?.profile_pic || null, site: 'kick',
      live: l ? { id: `kick-${l.id}`, title: l.session_title || '', viewers: l.viewer_count || 0, startedAt: when(l.start_time || l.created_at), game: l.categories?.[0]?.name || '', preview: l.thumbnail?.url || l.thumbnail?.src || '' } : null,
    };
  }

  async formats(name) {
    const c = await this.raw(slugOf(name));
    if (!c) throw new Error('That channel does not exist on Kick.');
    if (!c.livestream?.is_live || !c.playback_url) throw new Error('This channel is not currently live.');
    const res = await this.fetcher(c.playback_url, { signal: AbortSignal.timeout(15000) });
    if (res.status === 404) throw new Error('This channel is not currently live.');
    if (!res.ok) throw new Error(`Kick's video server answered ${res.status}.`);
    const formats = parseMaster(await res.text(), c.playback_url);
    if (!formats.length) throw new Error("Kick's video list was empty.");
    return formats;
  }

  async top() { return (await this.topPage()).list; }

  async topPage(page = 1) {
    page = Number(page) || 1;
    const d = await this.get(`/stream/livestreams/en?page=${page}&limit=30&sort=desc`);
    const list = (d?.data || []).filter((s) => s.channel?.slug).map((s) => ({
      id: `kick-${s.channel.id}`, login: loginOf(s.channel.slug), name: nameOf(s.channel.user?.username, s.channel.slug), avatar: s.channel.user?.profilepic || s.channel.user?.profile_pic || null, site: 'kick',
      live: { id: `kick-${s.id}`, title: s.session_title || '', viewers: s.viewer_count ?? s.viewers ?? 0, startedAt: when(s.start_time || s.created_at), game: s.categories?.[0]?.name || '', preview: s.thumbnail?.src || s.thumbnail?.url || '' },
    }));
    return { list, next: d?.next_page_url && list.length ? page + 1 : null };
  }

  async search(q) {
    const d = await this.get(`/api/search?searched_word=${encodeURIComponent(q)}`);
    return (d?.channels || []).filter((c) => c.slug).slice(0, 20).map((c) => ({
      id: `kick-${c.id}`, login: loginOf(c.slug), name: nameOf(c.user?.username, c.slug), avatar: c.user?.profilePic || c.user?.profile_pic || null, site: 'kick', live: null,
      isLive: !!(c.is_live ?? c.isLive), followers: c.followersCount ?? c.followers_count ?? 0,
    }));
  }

  // Twitch's period names, so the channel page needs only one picker.
  async clips(name, period) { return (await this.clipPage(name, period)).list.sort((a, b) => b.views - a.views); }

  // One page: { list, next }. Kick leaves clips from about the last two weeks out of what it shows without a login, so pages can be empty.
  async clipPage(name, period = 'LAST_WEEK', after = null) {
    const time = { LAST_DAY: 'day', LAST_WEEK: 'week', LAST_MONTH: 'month', ALL_TIME: 'all' }[period] || 'week', slug = slugOf(name);
    if (!SLUG.test(slug)) throw new Error('That is not a Kick channel name.');
    const out = new Map();
    let cursor = after || '0';
    // Kick often sends an empty first page with a cursor to the next, so follow a few.
    for (let i = 0; i < 6 && out.size < 30 && cursor; i++) {
      let d;
      try { d = await this.get(`/api/v2/channels/${slug}/clips?cursor=${encodeURIComponent(cursor)}&sort=view&time=${time}`); }
      catch (e) { if (!out.size) throw e; break; } // keep what came, and carry on from here next time
      for (const c of d?.clips || []) out.set(c.id, shapeClip(c, slug));
      cursor = d?.nextCursor || null;
    }
    return { list: [...out.values()], next: out.size ? cursor : null };
  }

  async clip(id) {
    if (!CLIP_ID.test(id)) throw new Error('That is not a Kick clip.');
    const c = (await this.get(`/api/v2/clips/${id}`))?.clip;
    if (!c) throw new Error('That clip is gone from Kick.');
    const slug = c.channel?.slug || '';
    return { ...shapeClip(c, slug), vodId: c.vod?.id || null, offset: c.vod_starts_at ?? null, name: nameOf(c.channel?.username, slug), login: loginOf(slug), game: c.category?.name || '' };
  }

  async messages(channelId) { return (await this.get(`/api/v2/channels/${channelId}/messages`))?.data?.messages || []; }
}

function shapeClip(c, slug) {
  return { slug: c.id, title: c.title || 'Clip', views: c.view_count ?? c.views ?? 0, createdAt: c.created_at, duration: c.duration || 0, preview: c.thumbnail_url || '',
    by: c.creator?.username || '', url: `https://kick.com/${c.channel?.slug || slug}/clips/${c.id}`, media: c.clip_url || c.video_url || '' };
}

// Kick writes emotes into the text as [emote:123:name].
function readText(content) {
  const emotes = [];
  const text = String(content || '').replace(/\[emote:(\d+):([^\]\s]*)\]/g, (_a, id, n) => { const name = n || `emote${id}`; emotes.push({ id, name, url: `https://files.kick.com/emotes/${id}/fullsize` }); return ` ${name} `; }).replace(/\s+/g, ' ').trim();
  return { text, emotes };
}

// The same shape as a Twitch chat feed. Kick's newest messages are asked for every second or so: its live socket has changed keys
// and servers before, this hasn't. A very fast chat (over about 25 a second) is undercounted.
class KickChat extends ChatFeed {
  connect() {
    this.seen ??= new Set();
    const tick = async () => {
      if (this.closed) return;
      let wait = 1200;
      try {
        const { kick } = this.opts, name = this.channel;
        if (!kick.cache.get(name)) await kick.channel(name);
        const id = kick.cache.get(name)?.channel;
        const list = id ? await kick.messages(id) : [];
        if (this.closed) return;
        for (const m of [...list].sort((a, b) => Date.parse(a.created_at) - Date.parse(b.created_at))) {
          if (this.seen.has(m.id) || !m.sender) continue;
          this.seen.add(m.id);
          if (this.seen.size > 2000) this.seen.delete(this.seen.values().next().value);
          this.add({ ts: Date.parse(m.created_at) || Date.now(), login: m.sender.slug, name: m.sender.username, color: /^#[0-9a-f]{6}$/i.test(m.sender.identity?.color || '') ? m.sender.identity.color : null,
            badges: (m.sender.identity?.badges || []).map((b) => b.type), ...readText(m.content), system: null });
        }
      } catch { wait = 6000; }
      if (!this.closed) this.timer = setTimeout(tick, wait);
    };
    tick();
  }
}

// Calls the window makes. Clips are fetched straight from Kick's clip server, with the ffmpeg the app already has.
const kickApi = (core) => ({
  kickTop: (page) => core.kick.topPage(page),
  kickSearch: (q) => core.kick.search(String(q)),
});

module.exports = { Kick, KickChat, kickApi, parseKickLink, isKick, slugOf, loginOf, clipHost, readText, PREFIX, SLUG, nameOf, when, webBase };
