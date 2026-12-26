// 7TV, BTTV and FFZ emotes for a channel. A provider being down never breaks chat.
const get = async (url) => {
  const r = await fetch(url, { signal: AbortSignal.timeout(8000) });
  return r.ok ? r.json() : null;
};
const cache = new Map();

async function loadEmotes(roomId) {
  if (cache.has(roomId)) return cache.get(roomId);
  const map = {};
  const seven = (set) => (set?.emotes || []).forEach((e) => { map[e.name] = `https://cdn.7tv.app/emote/${e.id}/2x.webp`; });
  const bttv = (list) => (list || []).forEach((e) => { map[e.code] = `https://cdn.betterttv.net/emote/${e.id}/2x`; });
  const ffz = (sets) => Object.values(sets || {}).forEach((s) => s.emoticons.forEach((e) => { map[e.name] = e.urls['2'] || e.urls['1']; }));
  const jobs = [
    ['https://api.frankerfacez.com/v1/set/global', (d) => ffz(d.sets)],
    ['https://api.betterttv.net/3/cached/emotes/global', bttv],
    ['https://7tv.io/v3/emote-sets/global', seven],
    [`https://api.frankerfacez.com/v1/room/id/${roomId}`, (d) => ffz(d.sets)],
    [`https://api.betterttv.net/3/cached/users/twitch/${roomId}`, (d) => { bttv(d.sharedEmotes); bttv(d.channelEmotes); }],
    [`https://7tv.io/v3/users/twitch/${roomId}`, (d) => seven(d.emote_set)],
  ];
  const results = await Promise.allSettled(jobs.map(([u]) => get(u)));
  results.forEach((r, i) => { if (r.status === 'fulfilled' && r.value) try { jobs[i][1](r.value); } catch {} });
  if (Object.keys(map).length) cache.set(roomId, map);
  return map;
}
module.exports = { loadEmotes };
