// Public channel info: who is live, search, past streams, top clips.
const BASE = process.env.BT_GQL || 'https://gql.twitch.tv/gql';
const CLIENT_ID = 'ue6666qo983tsx6so1t0vnawi233wa'; // the id yt-dlp uses

const USER = `id login displayName profileImageURL(width: 70)
  stream { id title type viewersCount createdAt game { displayName } previewImageURL(width: 440, height: 248) }`;

// Twitch's own chapter list for a past stream. Same saved query yt-dlp sends.
const CHAPTERS = '71835d5ef425e154bf282453a926d99b328cdc5e32f36d3a209d0f4778b41203';
const LAST_STREAM_MS = 10 * 60000;
const CLIP = 'slug title viewCount createdAt durationSeconds thumbnailURL curator { displayName }';
const DAY = 86400000, PERIODS = { LAST_DAY: DAY, LAST_WEEK: 7 * DAY, LAST_MONTH: 30 * DAY }, CLIPS_BEGAN = Date.parse('2016-05-01');
const mapClip = (c) => ({
  slug: c.slug, title: c.title, views: c.viewCount, createdAt: c.createdAt, duration: c.durationSeconds,
  preview: c.thumbnailURL, by: c.curator?.displayName || '', url: `https://clips.twitch.tv/${c.slug}`,
});
// Where the next page starts, or null after the last one.
const nextOf = (c) => (c?.pageInfo?.hasNextPage && c.edges?.at(-1)?.cursor) || null;

const mapUser = (u) => u && ({
  id: u.id, login: u.login, name: u.displayName, avatar: u.profileImageURL,
  live: u.stream ? {
    id: u.stream.id, title: u.stream.title || '', viewers: u.stream.viewersCount || 0,
    startedAt: u.stream.createdAt, game: u.stream.game?.displayName || '', preview: u.stream.previewImageURL,
  } : null,
});

class Twitch {
  token = null;
  lastStreams = new Map(); // login -> { at, checked }
  chapterCache = new Map(); // finished video id -> chapters

  async query(query, variables = {}) {
    const body = await this.post({ query, variables });
    if (body.errors?.length && !body.data) throw new Error(body.errors[0].message);
    return body.data || {};
  }

  async post(payload, clientId = CLIENT_ID) {
    const res = await fetch(BASE, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Client-ID': clientId, ...(this.token ? { Authorization: `OAuth ${this.token}` } : {}) },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(12000),
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) throw Object.assign(new Error(body.message || `Twitch answered ${res.status}.`), { status: res.status });
    return body;
  }

  async channels(logins) {
    const out = [];
    for (let i = 0; i < logins.length; i += 50) {
      const d = await this.query(`query($l: [String!]) { users(logins: $l) { ${USER} } }`, { l: logins.slice(i, i + 50) });
      out.push(...(d.users || []).filter(Boolean).map(mapUser));
    }
    await this.addLastStreams(out);
    return out;
  }

  // Fills in lastStreamAt for offline channels. It's a nicety, so a failure here never hides who is live.
  async addLastStreams(list) {
    const now = Date.now();
    const old = list.filter((c) => !c.live && !(now - this.lastStreams.get(c.login)?.checked < LAST_STREAM_MS)).map((c) => c.login);
    for (const c of list) if (c.live) this.lastStreams.delete(c.login);
    for (let i = 0; i < old.length; i += 50) {
      const some = old.slice(i, i + 50);
      const d = await this.query('query($l: [String!]) { users(logins: $l) { login lastBroadcast { startedAt } } }', { l: some }).catch(() => ({}));
      for (const l of some) this.lastStreams.set(l, { at: d.users?.find((u) => u?.login === l)?.lastBroadcast?.startedAt || null, checked: now });
    }
    for (const c of list) c.lastStreamAt = c.live ? null : this.lastStreams.get(c.login)?.at || null;
  }

  async channel(login) { return (await this.channels([login]))[0] || null; }

  async top(game) { return (await this.topPage(game)).list; }

  async topPage(game, after = null) {
    const node = `edges { cursor node { broadcaster { ${USER} } } } pageInfo { hasNextPage }`;
    const d = game
      ? await this.query(`query($g: String!, $a: Cursor) { game(name: $g) { streams(first: 30, after: $a) { ${node} } } }`, { g: game, a: after })
      : await this.query(`query($a: Cursor) { streams(first: 30, after: $a) { ${node} } }`, { a: after });
    const s = game ? d.game?.streams : d.streams;
    return { list: (s?.edges || []).map((e) => mapUser(e.node?.broadcaster)).filter((c) => c?.live), next: nextOf(s) };
  }

  async games() {
    const d = await this.query('query { games(first: 24) { edges { node { displayName name viewersCount boxArtURL(width: 144, height: 192) } } } }');
    return (d.games?.edges || []).map((e) => ({ name: e.node.name, title: e.node.displayName, viewers: e.node.viewersCount, art: e.node.boxArtURL }));
  }

  async search(q) {
    const d = await this.query(`query($q: String!) { searchFor(userQuery: $q, platform: "web", options: { targets: [{ index: CHANNEL }] }) {
      channels { edges { item { ... on User { ${USER} } } } } } }`, { q });
    const list = (d.searchFor?.channels?.edges || []).map((e) => mapUser(e.item)).filter((c) => c?.login);
    await this.addLastStreams(list);
    return list;
  }

  async videos(login) { return (await this.videoPage(login)).list; }

  async videoPage(login, after = null) {
    const d = await this.query(`query($l: String!, $a: Cursor) { user(login: $l) { videos(first: 30, after: $a, sort: TIME, type: ARCHIVE) { pageInfo { hasNextPage } edges { cursor node {
      id title lengthSeconds publishedAt viewCount status game { displayName } previewThumbnailURL(width: 440, height: 248) } } } } }`, { l: login, a: after });
    const list = (d.user?.videos?.edges || []).map(({ node: v }) => ({
      id: v.id, title: v.title || '', duration: v.lengthSeconds, publishedAt: v.publishedAt, views: v.viewCount,
      recording: v.status === 'RECORDING', game: v.game?.displayName || '', preview: v.previewThumbnailURL,
    }));
    await this.addChapters(list).catch(() => {});
    return { list: list.map((v) => ({ ...v, chapters: this.chapterCache.get(v.id) || v.chapters || [] })), next: nextOf(d.user?.videos) };
  }

  // Which game was played when: [{ start, end, title }] in seconds. Streams with one game have none.
  async addChapters(list) {
    const need = list.filter((v) => !this.chapterCache.has(v.id));
    if (!need.length) return;
    const answers = await this.post(need.map((v) => ({
      operationName: 'VideoPlayer_ChapterSelectButtonVideo', variables: { includePrivate: false, videoID: v.id },
      extensions: { persistedQuery: { version: 1, sha256Hash: CHAPTERS } },
    })));
    need.forEach((v, i) => {
      const video = answers[i]?.data?.video;
      if (!video) return;
      v.chapters = (video.moments?.edges || []).map(({ node: m }) => ({
        start: m.positionMilliseconds / 1000, end: (m.positionMilliseconds + m.durationMilliseconds) / 1000, title: m.description || '',
      })).filter((c) => c.end > c.start).sort((a, b) => a.start - b.start);
      if (!v.recording) this.chapterCache.set(v.id, v.chapters);
    });
  }

  // One page of a channel's clips, most viewed first: { list, next, rest }. Pass `next` back for the page after it.
  // Twitch ends that list after about 1,100 clips and drops some on the way (clips with equal views swap places between
  // pages). So after it comes the rest, newest first, read by when they were made.
  async clipPage(login, period = 'LAST_WEEK', after = null) {
    if (after?.to) return this.restOfClips(login, after);
    const c = await this.clipList(login, `period: ${PERIODS[period] ? period : 'ALL_TIME'}`, after?.cursor), cursor = nextOf(c), now = Date.now();
    return { list: c.list, rest: false, next: cursor ? { cursor } : after ? { to: now, from: PERIODS[period] ? now - PERIODS[period] : CLIPS_BEGAN, span: 3600000 } : null };
  }

  // Twitch leaves clips out of every answer, more of them the longer the answer is, and not the same ones each time. Measured on a
  // busy channel: one long read has about 80% of the clips, short stretches 90%, short stretches read twice nearly all.
  async restOfClips(login, { to, from, span }) {
    for (let i = 0; i < 12 && to > from; i++) {
      const parts = [0, 1, 2, 3].map((n) => [Math.max(from, to - (n + 1) * span), to - n * span]).filter(([a, b]) => b > a);
      const first = await Promise.all(parts.map(([a, b]) => this.clipsBetween(login, a, b)));
      if (span > 120000 && first.some(nextOf)) { span = Math.max(120000, span / 4); continue; }
      const got = await Promise.all(parts.flatMap(([a, b], n) => [this.clipsIn(login, a, b, first[n]), this.clipsIn(login, a - 7000, b + 7000)]));
      const list = [...new Map(got.flat().map((c) => [c.slug, c])).values()].sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
      to = parts.at(-1)[0];
      if (list.length > 80) span /= 2; else if (list.length < 25) span *= list.length ? 2 : 4;
      if (list.length || to <= from) return { list, rest: true, next: to > from ? { to, from, span } : null };
    }
    return { list: [], rest: true, next: to > from ? { to, from, span } : null };
  }

  clipsBetween(login, a, b) { return this.clipList(login, `startAt: "${new Date(a).toISOString()}", endAt: "${new Date(b).toISOString()}"`); }

  // Every clip made in a stretch of time, halving it as long as an answer is long or has more behind it.
  async clipsIn(login, a, b, got) {
    got ||= await this.clipsBetween(login, a, b);
    if (b - a < 10000 || (got.list.length <= 15 && !nextOf(got))) return got.list;
    const mid = Math.round((a + b) / 2), halves = await Promise.all([this.clipsIn(login, a, mid), this.clipsIn(login, mid, b)]);
    return [...got.list, ...halves.flat()];
  }

  async clipList(login, which, after = null) {
    const ask = () => this.query(`query($l: String!, $a: Cursor) { user(login: $l) { clips(first: 100, after: $a, criteria: { ${which}, sort: VIEWS_DESC }) { pageInfo { hasNextPage } edges { cursor node { ${CLIP} } } } } }`, { l: login, a: after });
    let d = await ask();
    if (d.user && !d.user.clips) d = await ask(); // Twitch trips over one now and then
    if (d.user && !d.user.clips) throw new Error("Twitch didn't send the clips. Try again in a moment.");
    const c = d.user?.clips;
    return { ...c, list: (c?.edges || []).filter((e) => e.node).map((e) => mapClip(e.node)) };
  }

  // Clips other people made from a stream, with their spot in it. Works while the stream is still going.
  // A page that fails late keeps the ones before it. A busy stream has over 1,300.
  async madeClips(video, pages = 40) {
    const out = new Map();
    for (let i = 0, after = null; i < pages; i++) {
      const d = await this.query(`query($v: ID!, $a: Cursor) { video(id: $v) { clips(first: 100, after: $a) { edges { cursor node {
        slug title viewCount durationSeconds videoOffsetSeconds thumbnailURL curator { displayName } } } pageInfo { hasNextPage } } } }`, { v: video, a: after }).catch((e) => { if (!out.size) throw e; return {}; });
      if (d.video && !d.video.clips && !out.size) throw new Error("Twitch didn't send the clips. Try again in a moment.");
      const c = d.video?.clips, edges = c?.edges || [];
      for (const { node: n } of edges) if (n?.videoOffsetSeconds != null) out.set(n.slug, { title: n.title, views: n.viewCount, duration: n.durationSeconds, offset: n.videoOffsetSeconds, preview: n.thumbnailURL, by: n.curator?.displayName || '', url: `https://clips.twitch.tv/${n.slug}` });
      if (!c?.pageInfo?.hasNextPage || !edges.at(-1)?.cursor) break;
      after = edges.at(-1).cursor;
    }
    return [...out.values()].sort((a, b) => a.offset - b.offset);
  }

  // Whose stream these clips are from, and who made them: { slug: { login, name, by } }. Clips that are gone are left out.
  async clipOwners(slugs) {
    const out = {};
    for (let i = 0; i < slugs.length; i += 25) {
      const some = slugs.slice(i, i + 25);
      const d = await this.query(`query(${some.map((_, n) => `$s${n}: ID!`).join(', ')}) { ${some.map((_, n) => `c${n}: clip(slug: $s${n}) { broadcaster { login displayName } curator { displayName } }`).join(' ')} }`, Object.fromEntries(some.map((s, n) => [`s${n}`, s])));
      some.forEach((s, n) => { const c = d[`c${n}`]; if (c?.broadcaster) out[s] = { login: c.broadcaster.login, name: c.broadcaster.displayName, by: c.curator?.displayName || '' }; });
    }
    return out;
  }

  // The past stream Twitch is making of a live one, or null when the channel doesn't save them.
  async archiveOf(login) {
    const s = (await this.query('query($l: String!) { user(login: $l) { stream { createdAt archiveVideo { id } } } }', { l: login })).user?.stream;
    return s?.archiveVideo ? { id: s.archiveVideo.id, startedAt: Date.parse(s.createdAt) } : null;
  }

  // Stretches of a past stream Twitch has muted, in seconds.
  async muted(id) {
    const d = await this.query('query($v: ID!) { video(id: $v) { muteInfo { mutedSegmentConnection { nodes { offset duration } } } } }', { v: id });
    return (d.video?.muteInfo?.mutedSegmentConnection?.nodes || []).map((n) => ({ start: n.offset, end: n.offset + n.duration }));
  }
}

module.exports = { Twitch };
