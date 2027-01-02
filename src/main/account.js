// The two modes. Incognito: nothing the app asks Twitch for carries an account, even when one is saved. Logged in: it does.
// The saved sign-in lives in Electron's own store (index.js). This file decides when it may be used, and reads what the account brings.
const fs = require('fs');
const path = require('path');

const FRESH = 20 * 60000; // follows, subs and Turbo are read again after this long
const WEB_CLIENT = 'kimne78kx3ncx6brgo4mv6wki5h1ko'; // the id twitch.tv itself uses
const SOON = 5 * 60000; // and after this long when the follows didn't come
const RECENT = 12;
// Two ways to ask who someone follows, the second for when Twitch fails on the first. On a real account (2027-01-02) Twitch
// answered the first with "service error", with an order or without, and the second with the whole list.
const FOLLOWS = [
  (after) => ({ query: 'query($a: Cursor) { currentUser { follows(first: 100, after: $a, order: DESC) { edges { cursor node { login } } pageInfo { hasNextPage } } } }', variables: after ? { a: after } : {} }),
  (after) => ({ operationName: 'ChannelFollows', variables: { limit: 100, order: 'DESC', ...(after ? { cursor: after } : {}) }, // a question twitch.tv saved there itself
    extensions: { persistedQuery: { version: 1, sha256Hash: 'eecf815273d3d949e5cf0085cc5084cd8a1b5b7b6f7990cf43cb0beadf546907' } } }),
];
const followsIn = (d) => (d?.currentUser || d?.user)?.follows;

class Account {
  constructor(core) {
    this.core = core;
    this.token = null; this.turn = 0;
    this.file = path.join(core.dataDir, 'account.json');
    this.saved = {};
    try { this.saved = JSON.parse(fs.readFileSync(this.file, 'utf8')); } catch {}
    this.clear();
    const { settings } = core;
    if (settings.startMode === 'ask') settings.mode = null;
    if (['incognito', 'account'].includes(settings.startMode)) settings.mode = settings.startMode;
  }

  clear() { this.profile = null; this.turbo = null; this.follows = []; this.subs = []; this.loading = false; this.readAt = 0; this.problems = []; }

  // Until a mode is picked, nothing uses the account.
  get on() { return this.core.settings.mode === 'account' && !!this.token; }

  view() {
    return { mode: this.core.settings.mode, hasLogin: !!this.token, on: this.on, expired: !!this.expired, loading: this.loading, profile: this.profile, turbo: this.turbo,
      follows: this.follows, subs: this.subs, recent: this.recent(), problems: this.problems };
  }
  send() { this.core.send('account', this.view()); }
  store() { try { fs.writeFileSync(this.file, JSON.stringify(this.saved), { mode: 0o600 }); } catch (e) { console.error('account', e.message); } }

  // The saved sign-in, as read when the app opens, or null.
  found(token) { this.token = token || null; this.expired = false; this.apply(); }

  // Someone just signed in on Twitch's page.
  signedIn(token) { this.core.settings.mode = 'account'; this.core.save(); this.found(token); }

  signedOut() {
    this.token = null; this.expired = false; this.saved = {};
    fs.rmSync(this.file, { force: true });
    if (this.core.settings.mode === 'account') { this.core.settings.mode = 'incognito'; this.core.save(); }
    this.apply();
  }

  setMode(mode) {
    if (!['incognito', 'account'].includes(mode)) throw new Error('No such mode.');
    if (mode === 'account' && !this.token) return this.view(); // the window opens sign-in first
    if (this.core.settings.mode !== mode) { this.core.settings.mode = mode; this.core.save(); this.apply(); }
    return this.view();
  }

  // Hands the account to everything that talks to Twitch, or takes it away, and lets go of links made the other way.
  apply() {
    const { core } = this, token = this.on ? this.token : null, changed = token !== (core.twitch.token || null);
    this.turn++;
    core.twitch.token = token; core.ytdlp.setToken(token);
    this.clear();
    if (changed) {
      for (const r of core.recorders.values()) r.wantReconnect = true;
      core.vods.clear();
      const keep = new Set([...core.settings.follows, ...core.settings.pinned, ...(core.settings.scouts || []), ...core.recorders.keys()]);
      for (const name of core.info.keys()) if (!keep.has(name)) core.info.delete(name);
    }
    if (this.on) this.load(); else this.send();
    if (core.base) core.poll();
  }

  names() { return this.on ? [...this.follows, ...this.recent()] : []; }
  stale() { return this.on && !this.loading && Date.now() - this.readAt > FRESH; }

  recent() { return this.on && this.core.settings.keepRecent && this.profile && this.saved.id === this.profile.id ? this.saved.recent || [] : []; }
  watched(name) {
    if (!this.on || !this.profile || !this.core.settings.keepRecent) return;
    this.saved.recent = [name, ...this.recent().filter((n) => n !== name)].slice(0, RECENT);
    this.store(); this.send();
  }
  forgetRecent() { this.saved.recent = []; this.store(); this.send(); }

  // Twitch answers some account questions only for its own site's id, so that is the second try.
  // It also puts errors next to a good answer: "service error" for each followed channel that is gone, with everyone else there.
  // part(data) picks what the question was about. When that is there, the errors don't matter.
  // tried, a list, gets a line for each go: what came back, never any names.
  async ask(query, variables, part = () => null, tried = null) {
    let first = null;
    const ask = typeof query === 'string' ? { query, variables: variables || {} } : query;
    for (const id of [undefined, WEB_CLIENT]) {
      try {
        const body = await this.core.twitch.post(ask, id), rows = part(body.data || {});
        tried?.push(`${id ? 'site' : 'app'}: ${rows || 0} rows, ${body.errors?.length || 0} errors${body.errors?.length ? ` (${body.errors[0].message} at ${(body.errors[0].path || []).join('.')})` : ''}`);
        if (!body.errors?.length || rows) return body.data || {};
        first ||= new Error(body.errors[0].message);
      } catch (e) { tried?.push(`${id ? 'site' : 'app'}: ${e.message}`); first ||= e; }
    }
    throw first;
  }

  async load() {
    const turn = this.turn, still = () => turn === this.turn;
    if (this.loading) return;
    this.loading = true; this.send();
    const problems = [];
    const part = async (name, fn) => { try { return await fn(); } catch (e) { problems.push(`${name}: ${e.message}`); return undefined; } };
    try {
      const me = await this.ask('query { currentUser { id login displayName chatColor profileImageURL(width: 150) } }', {}, (d) => d.currentUser?.login).catch((e) => ({ error: e }));
      if (!still()) return;
      if (me.error && !(me.error.status === 401 || /authorization.*invalid/i.test(me.error.message))) { problems.push(`account: ${me.error.message}`); return; } // offline or a hiccup: try again later
      const u = me.currentUser;
      if (!u) return this.expire();
      this.profile = { id: u.id, login: u.login, name: u.displayName || u.login, avatar: u.profileImageURL, color: /^#[0-9a-f]{6}$/i.test(u.chatColor || '') ? u.chatColor : null };
      if (this.saved.id !== u.id) this.saved = { id: u.id, recent: [] };
      this.send();
      const [turbo, follows] = await Promise.all([
        part('turbo', async () => (await this.ask('query { currentUser { hasTurbo } }')).currentUser?.hasTurbo),
        part('follows', () => this.readFollows((some) => { if (still() && !this.follows.length) this.follows = some; })),
      ]);
      if (!still()) return;
      this.turbo = turbo ?? null;
      if (follows) this.follows = follows;
      this.send(); this.core.poll();
      const subs = await part('subs', () => this.readSubs());
      if (!still()) return;
      if (subs) this.subs = subs;
      this.readAt = Date.now() - (follows ? 0 : FRESH - SOON);
    } finally {
      if (still()) {
        this.loading = false; this.problems = problems;
        if (!this.profile) this.readAt = Date.now() - FRESH + 60000;
        // What worked and what didn't, for looking into trouble. No names and no sign-in.
        this.saved.check = { at: new Date().toISOString(), turbo: this.turbo, follows: this.follows.length, subs: this.subs.length, problems, tried: this.tried };
        if (this.token) this.store();
        this.send();
      }
    }
  }

  // Twitch no longer accepts the saved sign-in. Carry on without it, so everything public keeps working.
  expire() {
    this.token = null; this.expired = true;
    this.apply();
  }

  // When it breaks off halfway, keep(list) gets what came until then.
  async readFollows(keep) {
    const out = [], logins = () => [...new Set(out)];
    let way = 0; this.tried = [];
    for (let after = null, page = 0; page < 20; page++) {
      let f = null, wrong = null;
      for (; way < FOLLOWS.length && !f; way++) {
        try { f = followsIn(await this.ask(FOLLOWS[way](after), null, (x) => followsIn(x)?.edges?.length, this.tried)); if (!f?.edges) throw new Error('Twitch sent no list.'); } catch (e) { f = null; wrong ||= e; }
        if (f) break; // the next page is asked for the same way
      }
      if (!f) { keep(logins()); throw wrong; }
      out.push(...f.edges.map((e) => e?.node?.login).filter(Boolean));
      after = f.edges.findLast((e) => e?.cursor)?.cursor;
      if (!f.pageInfo?.hasNextPage || !after) break;
    }
    return logins();
  }

  async readSubs() {
    const out = [];
    for (let i = 0; i < this.follows.length; i += 50) {
      const d = await this.ask('query($l: [String!]) { users(logins: $l) { login self { subscriptionBenefit { id } } } }', { l: this.follows.slice(i, i + 50) }, (x) => x.users?.some(Boolean));
      out.push(...(d.users || []).filter((u) => u?.self?.subscriptionBenefit).map((u) => u.login));
    }
    return out;
  }

  async games() {
    const d = await this.ask('query { currentUser { followedGames(first: 24, type: ALL) { nodes { name displayName viewersCount boxArtURL(width: 144, height: 192) } } } }', {}, (x) => x.currentUser?.followedGames?.nodes?.length);
    return (d.currentUser?.followedGames?.nodes || []).filter(Boolean).map((g) => ({ name: g.name, title: g.displayName, viewers: g.viewersCount || 0, art: g.boxArtURL })).sort((a, b) => b.viewers - a.viewers);
  }

  async videos() {
    const d = await this.ask(`query { currentUser { followedVideos(first: 12, types: [ARCHIVE], sort: TIME) { edges { node {
      id title lengthSeconds publishedAt status game { displayName } previewThumbnailURL(width: 440, height: 248) owner { login displayName } } } } } }`, {}, (x) => x.currentUser?.followedVideos?.edges?.length);
    return (d.currentUser?.followedVideos?.edges || []).map((e) => e?.node).filter((v) => v?.owner && v.status !== 'RECORDING').map((v) => ({
      id: v.id, title: v.title || 'Untitled stream', duration: v.lengthSeconds, publishedAt: v.publishedAt, game: v.game?.displayName || '', preview: v.previewThumbnailURL, login: v.owner.login, name: v.owner.displayName }));
  }
}

const accountApi = (core) => ({
  account: () => core.account.view(),
  setMode: (mode) => core.account.setMode(mode),
  accountRefresh: () => core.account.load(),
  accountGames: () => (core.account.on ? core.account.games() : []),
  accountVideos: () => (core.account.on ? core.account.videos() : []),
  forgetRecent: () => core.account.forgetRecent(),
  // Copies Twitch follows into the app's own list, so incognito has them too.
  importFollows: () => {
    const { settings } = core, before = settings.follows.length;
    if (!core.account.on) throw new Error('Log in to Twitch first.');
    settings.follows = [...new Set([...settings.follows, ...core.account.follows])];
    core.save(); core.poll();
    return settings.follows.length - before;
  },
});

module.exports = { Account, accountApi };
