// Clips viewers made of the stream that's on now, for the watch screen.
// { state, id, list }: list has { url, title, views, by, duration, preview, offset, at }. offset is seconds from the start of the
// stream and at the same spot in clock time, both null when the site doesn't say. state is how the past stream stands (open, subs, off, later, refused, unknown): a spot
// that is no longer in the recording can only be opened when it's open. id is that past stream.
const { isKick } = require('./kick');

async function streamClips(core, name) {
  const past = await core.api.pastStream(name), live = core.info.get(name)?.live || (await core.api.channel(name))?.live;
  if (!live) return { state: 'off', id: null, list: [] };
  // The recorder knows when the video really began; the site's own time is a few seconds early.
  const zero = core.recorders.get(name)?.epoch ?? Date.parse(live.startedAt), placed = async (id) => (await core.tracker.madeBy(id, 60000, true)).map((c) => ({ ...c, at: zero + c.offset * 1000 }));
  if (isKick(name)) return { state: past.state, id: past.id || null, list: past.id ? await placed(past.id) : [] };
  // Twitch lists a stream's clips even when its past stream is for subscribers only.
  const saved = await core.twitch.archiveOf(name);
  if (saved) return { state: past.state === 'off' ? 'unknown' : past.state, id: saved.id, list: await placed(saved.id) };
  // Without a past stream Twitch doesn't tie clips to a spot, so they're the ones made since this stream began.
  const list = await core.twitch.clipsIn(name, Date.parse(live.startedAt), Date.now());
  return { state: 'off', id: null, list: [...new Map(list.map((c) => [c.slug, { ...c, offset: null, at: null }])).values()] };
}

module.exports = { streamClips };
