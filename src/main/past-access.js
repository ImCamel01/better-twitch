// Whether this viewer can open the past stream Twitch is keeping of a channel that's live now.
const GQL = () => process.env.BT_GQL || 'https://gql.twitch.tv/gql', USHER = () => process.env.BT_USHER || 'https://usher.ttvnw.net';
const CLIENT = 'kimne78kx3ncx6brgo4mv6wki5h1ko'; // the id twitch.tv itself uses

// { state, id }: open, subs (for subscribers only), refused, or off when the channel shows no past stream of it.
async function pastAccess(login, token) {
  const ask = async (query, variables, own) => {
    const res = await fetch(GQL(), { method: 'POST', body: JSON.stringify({ query, variables }), signal: AbortSignal.timeout(6000),
      headers: { 'Content-Type': 'application/json', 'Client-ID': CLIENT, ...(own && token ? { Authorization: `OAuth ${token}` } : {}) } });
    if (!res.ok) throw new Error(`Twitch answered ${res.status}.`);
    return (await res.json()).data || {};
  };
  const d = await ask('query($l: String!) { user(login: $l) { videos(first: 1, sort: TIME, type: ARCHIVE) { edges { node { id status } } } } }', { l: login });
  const v = d.user?.videos?.edges?.[0]?.node;
  if (v?.status !== 'RECORDING') return { state: 'off' };
  const pass = (await ask('query($v: ID!) { videoPlaybackAccessToken(id: $v, params: { platform: "web", playerBackend: "mediaplayer", playerType: "site" }) { value signature } }', { v: v.id }, true)).videoPlaybackAccessToken;
  if (!pass) return { state: 'refused' };
  const res = await fetch(`${USHER()}/vod/${v.id}.m3u8?${new URLSearchParams({ allow_source: 'true', nauthsig: pass.signature, nauth: pass.value })}`, { signal: AbortSignal.timeout(6000) });
  if (res.ok) return { state: 'open', id: v.id };
  if (res.status !== 403) throw new Error(`Twitch answered ${res.status}.`);
  let subs = false;
  try { subs = JSON.parse(pass.value).chansub?.restricted_bitrates?.length > 0; } catch {}
  return { state: subs || /restricted/i.test(await res.text().catch(() => '')) ? 'subs' : 'refused' };
}

module.exports = { pastAccess };
