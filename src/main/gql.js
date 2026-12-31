// Public channel info: who is live, search, past streams, top clips.
const BASE = process.env.BT_GQL || 'https://gql.twitch.tv/gql';
const CLIENT_ID = 'ue6666qo983tsx6so1t0vnawi233wa'; // the id yt-dlp uses

const USER = `id login displayName profileImageURL(width: 70)
  stream { id title type viewersCount createdAt game { displayName } previewImageURL(width: 440, height: 248) }`;

// Twitch's own chapter list for a past stream. Same saved query yt-dlp sends.
const CHAPTERS = '71835d5ef425e154bf282453a926d99b328cdc5e32f36d3a209d0f4778b41203';
const LAST_STREAM_MS = 10 * 60000;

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

  async top(game) {
    const node = `edges { node { broadcaster { ${USER} } } }`;
    const d = game
      ? await this.query(`query($g: String!) { game(name: $g) { streams(first: 30) { ${node} } } }`, { g: game })
      : await this.query(`query { streams(first: 30) { ${node} } }`);
    return ((game ? d.game?.streams : d.streams)?.edges || []).map((e) => mapUser(e.node?.broadcaster)).filter((c) => c?.live);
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

  async videos(login) {
    const d = await this.query(`query($l: String!) { user(login: $l) { videos(first: 30, sort: TIME, type: ARCHIVE) { edges { node {
      id title lengthSeconds publishedAt viewCount status game { displayName } previewThumbnailURL(width: 440, height: 248) } } } } }`, { l: login });
    const list = (d.user?.videos?.edges || []).map(({ node: v }) => ({
      id: v.id, title: v.title || '', duration: v.lengthSeconds, publishedAt: v.publishedAt, views: v.viewCount,
      recording: v.status === 'RECORDING', game: v.game?.displayName || '', preview: v.previewThumbnailURL,
    }));
    await this.addChapters(list).catch(() => {});
    return list.map((v) => ({ ...v, chapters: this.chapterCache.get(v.id) || v.chapters || [] }));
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

  async clips(login, period = 'LAST_WEEK') {
    const d = await this.query(`query($l: String!, $p: ClipsPeriod) { user(login: $l) { clips(first: 30, criteria: { period: $p, sort: VIEWS_DESC }) { edges { node {
      slug title viewCount createdAt durationSeconds thumbnailURL curator { displayName } } } } } }`, { l: login, p: period });
    return (d.user?.clips?.edges || []).map(({ node: c }) => ({
      slug: c.slug, title: c.title, views: c.viewCount, createdAt: c.createdAt, duration: c.durationSeconds,
      preview: c.thumbnailURL, by: c.curator?.displayName || '', url: `https://clips.twitch.tv/${c.slug}`,
    }));
  }

  // Clips other people made from a stream, with their spot in it. Works while the stream is still going.
  async madeClips(video, pages = 10) {
    const out = new Map();
    for (let i = 0, after = null; i < pages; i++) {
      const d = await this.query(`query($v: ID!, $a: Cursor) { video(id: $v) { clips(first: 100, after: $a) { edges { cursor node {
        slug title viewCount durationSeconds videoOffsetSeconds thumbnailURL curator { displayName } } } pageInfo { hasNextPage } } } }`, { v: video, a: after });
      const c = d.video?.clips, edges = c?.edges || [];
      for (const { node: n } of edges) if (n?.videoOffsetSeconds != null) out.set(n.slug, { title: n.title, views: n.viewCount, duration: n.durationSeconds, offset: n.videoOffsetSeconds, preview: n.thumbnailURL, by: n.curator?.displayName || '', url: `https://clips.twitch.tv/${n.slug}` });
      if (!c?.pageInfo?.hasNextPage || !edges.at(-1)?.cursor) break;
      after = edges.at(-1).cursor;
    }
    return [...out.values()].sort((a, b) => a.offset - b.offset);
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
