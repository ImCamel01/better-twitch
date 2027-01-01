import { useEffect, useRef, useState } from 'react';
import Hls from 'hls.js';
import { ArrowDownToLine, Check, FolderOpen, Play, RotateCcw, Heart, CircleDot, X } from 'lucide-react';
import { Avatar, Empty, More, call, count, date, size, time, useApp, useLoad, usePages } from './lib.jsx';
import { Place } from './place.jsx';
import { AccountHome, IncognitoHome, leadCount, useFollows, useWide } from './account.jsx';
import { useTint } from './ambient.jsx';
import './home.css';

const bg = (url) => (url ? { backgroundImage: `url("${url}")` } : undefined);
const long = (s) => { const m = Math.max(1, Math.round(s / 60)); return m >= 60 ? `${Math.floor(m / 60)}h ${m % 60}m` : `${m}m`; };
export const ago = (t) => {
  const m = Math.max(0, Math.floor((Date.now() - new Date(t)) / 60000));
  return m < 1 ? 'just now' : m < 60 ? `${m}m ago` : m < 1440 ? `${Math.floor(m / 60)}h ago` : m < 2880 ? 'yesterday' : m < 43200 ? `${Math.floor(m / 1440)} days ago` : date(new Date(t).getTime());
};
const seconds = (text) => {
  const s = text.trim();
  return /^\d+(:[0-5]?\d){0,2}$/.test(s) ? s.split(':').reduce((n, p) => n * 60 + Number(p), 0) : null;
};
export const vodUrl = (id) => (String(id).startsWith('kick~') ? `https://kick.com/${id.split('~')[1]}/videos/${id.split('~')[2]}` : `https://www.twitch.tv/videos/${id}`);

export const onYoutube = (text) => /^\s*(https?:\/\/)?([a-z-]+\.)*(youtube(-nocookie)?\.com|youtu\.be)\//i.test(text || '');
export const YoutubeNote = ({ link }) => onYoutube(link) && <p className="dim yt-note" role="note">Only use videos that are yours or that you have permission to use. YouTube's rules don't allow downloading other people's videos without it.</p>;
// A YouTube video of up to three minutes comes in whole. Anything longer asks which part first. Answers with what to ask about, or null once it is on its way.
export async function startYoutube(r, onJob) {
  const item = await call('linkInfo', r.url);
  if (item.duration > 180 || !item.duration) return item;
  onJob(await call('download', { url: item.url, title: item.title, name: item.name }));
  return null;
}

// Paste a Twitch link anywhere on a browse screen: channels and streams open, clips preview.
function usePaste(onClip) {
  const { go, toast } = useApp();
  const ref = useRef(onClip);
  ref.current = onClip;
  useEffect(() => {
    const h = async (e) => {
      if (e.target.closest?.('input, textarea, select') || document.querySelector('dialog[open]')) return;
      const text = e.clipboardData.getData('text').trim();
      if (!/(twitch\.tv|kick\.com)\//i.test(text) && !onYoutube(text)) return;
      try {
        const r = await call('open', text);
        if (r.kind === 'channel') go({ view: 'watch', login: r.login });
        if (r.kind === 'vod') go({ view: 'vod', id: r.id, at: r.at });
        if (r.kind === 'clip') ref.current({ url: r.url });
        if (r.kind === 'video') go({ view: 'downloads', link: text });
      } catch (err) { toast({ text: err.message, bad: true }); }
    };
    document.addEventListener('paste', h);
    return () => document.removeEventListener('paste', h);
  }, []);
}

export function Dialog({ label, onClose, className = '', children }) {
  const ref = useRef();
  useEffect(() => { ref.current.showModal(); }, []);
  return <dialog ref={ref} className={`sheet ${className}`} aria-label={label} onClose={onClose} onKeyDown={(e) => e.stopPropagation()} onClick={(e) => e.target === ref.current && ref.current.close()}>{children}</dialog>;
}

// ---------- live channels ----------

const LiveFor = ({ c }) => <span className="num onair">Live {long((Date.now() - Date.parse(c.live.startedAt)) / 1000)}</span>;

// The one stream the page opens with, big, with its name on the picture.
export function LeadCard({ c }) {
  const { go } = useApp(), picture = c.live.preview?.replace(/440x248/, '1280x720');
  useTint(picture);
  return <article className="live-card lead">
    <button className="stream" aria-label={`Watch ${c.name}`} onClick={() => go({ view: 'watch', login: c.login })}><span className="shot" style={bg(picture)}><LiveFor c={c} /></span></button>
    <div className="lead-on"><Avatar c={c} s={46} /><div className="grow"><button className="plain name" title={`${c.name}'s channel`} onClick={() => go({ view: 'channel', login: c.login })}>{c.name}</button><strong title={c.live.title}>{c.live.title}</strong><span>{c.live.game && `${c.live.game}, `}<span className="num">{count(c.live.viewers)}</span> watching</span></div>
      <button className="primary large" onClick={() => go({ view: 'watch', login: c.login })}><Play size={16} />Watch and clip</button></div>
  </article>;
}

export function LiveCard({ c }) {
  const { go, account } = useApp();
  return (
    <article className="live-card">
      <button className="stream" aria-label={`Watch ${c.name}`} onClick={() => go({ view: 'watch', login: c.login })}><span className="shot" style={bg(c.live.preview)}><LiveFor c={c} /></span></button>
      <div className="who"><Avatar c={c} s={36} /><span className="grow"><button className="plain name" onClick={() => go({ view: 'channel', login: c.login })}>{c.name}</button><strong title={c.live.title}>{c.live.title}</strong><span className="dim"><span className="num">{count(c.live.viewers)}</span> watching{c.live.game && `, ${c.live.game}`}</span>{account.subs.includes(c.login) && <span className="sub-tag">Subscribed</span>}</span></div>
    </article>
  );
}

// What you see first depends on the mode: your own streamers when logged in, the biggest ones in incognito. See account.jsx.
export function Home() {
  const { account } = useApp();
  const [game, setGame] = useState(null), [clip, setClip] = useState(null), list = useRef();
  usePaste(setClip);
  const top = usePages((after) => call('topPage', game, after), [game, account.on]), games = useLoad(() => call('games'), []), first = (games.data || []).slice(0, 5);
  // Incognito opens with the biggest streams when nobody you follow is on, so those aren't listed a second time.
  const wide = useWide(), { live } = useFollows(), led = !account.on && !live.length && !game ? leadCount(top.list, wide) : 0, listed = top.list?.slice(led);
  const popular = (
    <section ref={list}>
      <header className="cats-head"><h2>{game ? `Live in ${game}` : 'Biggest on Twitch right now'}</h2>
        <div className="cats" role="group" aria-label="Categories"><button aria-pressed={!game} onClick={() => setGame(null)}>All</button>{game && !first.some((g) => g.name === game) && <button aria-pressed="true" onClick={() => setGame(null)}>{games.data?.find((g) => g.name === game)?.title || game}<X size={12} /></button>}{first.map((g) => <button key={g.name} aria-pressed={g.name === game} onClick={() => setGame(g.name)}>{g.title}</button>)}
          {games.data?.length > 5 && <select className="quiet" aria-label="More categories" value="" onChange={(e) => setGame(e.target.value)}><option value="" disabled>More</option>{games.data.slice(5).map((g) => <option key={g.name} value={g.name}>{g.title}</option>)}</select>}</div></header>
      {top.error && !top.list ? <Empty title="Couldn't load streams">{top.error} <button onClick={top.reload}>Try again</button></Empty>
        : top.list?.length === 0 ? <Empty title="Nobody is live here">Pick another game.</Empty>
        : <div className="grid wide">{listed?.map((c) => <LiveCard key={c.login} c={c} />)}</div>}
      <More of={top} button="Show more streams" />
    </section>
  );
  const openGame = (g) => { setGame(g); setTimeout(() => list.current?.scrollIntoView({ block: 'start', behavior: 'smooth' }), 0); };
  return <div className="page">{account.on ? <AccountHome popular={popular} onGame={openGame} /> : <IncognitoHome popular={popular} top={game ? null : top.list} />}{clip && <ClipDialog clip={clip} onClose={() => setClip(null)} />}</div>;
}

export function SearchPage({ q }) {
  const { go } = useApp();
  const r = useLoad(() => call('search', q), [q]);
  const direct = !r.loading && /^[a-zA-Z0-9_]{2,25}$/.test(q) && !r.data?.some((c) => c.login === q.toLowerCase());
  return (
    <div className="page"><h2>Channels matching "{q}"</h2>
      {r.error && <Empty title="Search didn't work">{r.error} <button onClick={r.reload}>Try again</button></Empty>}
      {r.data?.length === 0 && !direct && <Empty title="No channel by that name">Check the spelling and search again.</Empty>}
      <div className="people">
        {r.data?.map((c) => <div key={c.login}><button onClick={() => go({ view: 'channel', login: c.login })}><Avatar c={c} s={44} /><span className="grow"><strong>{c.name}</strong><span className="dim">{c.live ? `Live, ${count(c.live.viewers)} watching: ${c.live.title}` : c.lastStreamAt ? `Streamed ${ago(c.lastStreamAt)}` : 'Offline'}</span></span></button>
          {c.live && <button onClick={() => go({ view: 'watch', login: c.login })}><Play size={15} />Watch</button>}<Follow login={c.login} name={c.name} /></div>)}
        {direct && <div><button onClick={() => go({ view: 'channel', login: q.toLowerCase() })}><Avatar c={{ name: q }} s={44} /><span className="grow"><strong>{q}</strong><span className="dim">Go to this channel</span></span></button></div>}
      </div></div>
  );
}

function Follow({ login, name }) {
  const { toast } = useApp(), { app, twitch } = useFollows();
  const on = app.has(login);
  if (!on && twitch.has(login)) return <button className="following" disabled title="You follow them on Twitch. To stop, unfollow them there."><Heart size={15} fill="currentColor" />Following on Twitch</button>;
  return <button className={on ? 'following' : ''} title={on ? `Unfollow ${name}` : `Follow ${name}`} onClick={() => call('follow', login, !on).catch((e) => toast({ text: e.message, bad: true }))}><Heart size={15} fill={on ? 'currentColor' : 'none'} />{on ? 'Following' : 'Follow'}</button>;
}

// ---------- one channel ----------

export function Channel({ login }) {
  const { go, settings, toast } = useApp();
  const kick = login.startsWith('kick~');
  const [tab, setTab] = useState('streams'), [period, setPeriod] = useState('LAST_WEEK');
  const [ask, setAsk] = useState(null), [clip, setClip] = useState(null), [picked, setPicked] = useState(() => new Map());
  usePaste(setClip);
  const c = useLoad(() => call('channel', login), [login]);
  const vods = usePages((after) => call('videoPage', login, after), [login]);
  const clips = usePages(tab === 'clips' ? (after) => call('clipPage', login, period, after) : null, [login, tab, period]);
  const pinned = settings.pinned.includes(login), name = c.data?.name || login.replace('kick~', '');
  if (c.data === null && !c.loading) return <div className="page"><Empty title={`No channel called ${login.replace('kick~', '')}`}>Check the spelling and search again.</Empty></div>;
  const v = tab === 'streams' ? vods : clips;
  const pick = (x) => setPicked((old) => { const m = new Map(old); m.has(x.slug) ? m.delete(x.slug) : m.set(x.slug, x); return m; });
  const saveClips = async (list) => {
    const left = new Map(picked);
    let error = null, ok = 0;
    for (const x of list) try { await call('download', { url: x.url, title: x.title, name }); left.delete(x.slug); ok++; } catch (e) { error = e; }
    setPicked(left);
    toast(error ? { text: ok ? `Saving ${ok}, but ${list.length - ok} didn't start. ${error.message}` : error.message, bad: true } : { text: ok === 1 ? 'Saving to your Library' : `Saving ${ok} clips to your Library`, go: { view: 'downloads' } });
  };
  return (
    <div className="page">
      <header className="about chan-head"><Avatar c={c.data || { name: login }} s={64} /><div className="grow"><h1>{name}</h1><p>{c.error || (c.data?.live ? <><span className="live-word">Live</span> {count(c.data.live.viewers)} watching: {c.data.live.title}</> : c.data ? (c.data.lastStreamAt ? `Streamed ${ago(c.data.lastStreamAt)}` : 'Offline') : '')}</p></div>
        <button className={pinned ? 'on' : ''} aria-pressed={pinned} onClick={() => call('pin', login, !pinned).catch((e) => toast({ text: e.message, bad: true }))} title="Keeps this channel recording whenever it's live and the app is open"><CircleDot size={15} />Always record</button>
        {c.data && <button title={`Everything you saved from ${name}`} onClick={() => call('openFolder', { channel: name }).catch((e) => toast({ text: e.message, bad: true }))}><FolderOpen size={15} />Open folder</button>}
        <Follow login={login} name={name} />
        {c.data?.live && <button className="primary" onClick={() => go({ view: 'watch', login })}><Play size={15} fill="currentColor" />Watch live</button>}</header>
      <div className="row"><div className="seg"><button aria-pressed={tab === 'streams'} onClick={() => setTab('streams')}>Past streams{kick && ' (beta)'}</button><button aria-pressed={tab === 'clips'} onClick={() => setTab('clips')}>Top clips</button></div>
        {tab === 'clips' && <select value={period} onChange={(e) => setPeriod(e.target.value)} aria-label="Period"><option value="LAST_DAY">Today</option><option value="LAST_WEEK">This week</option><option value="LAST_MONTH">This month</option><option value="ALL_TIME">All time</option></select>}</div>
      {v.busy && !v.list?.length && <p className="dim">Loading</p>}
      {v.error && !v.list && <Empty title="Couldn't load this">{v.error} <button onClick={v.reload}>Try again</button></Empty>}
      {!v.busy && !v.next && v.list?.length === 0 && <Empty title={tab === 'streams' ? 'No past streams' : 'No clips in this period'}>{tab !== 'streams' ? (kick ? 'Kick often holds back clips from the last two weeks or so. Pick a longer period.' : 'Pick a longer period.') : kick ? 'Kick keeps past streams for about 30 days.' : 'This channel may not save its streams on Twitch, or may keep them for subscribers.'}</Empty>}
      {tab === 'streams' && <Streams list={vods.list} onDownload={(x) => setAsk({ kind: 'vod', id: x.id, url: vodUrl(x.id), title: x.title, name, duration: x.duration, chapters: x.chapters })} />}
      {tab === 'clips' && [false, true].map((rest) => { const some = (clips.list || []).filter((x) => !!x.rest === rest); return some.length > 0 && <section key={String(rest)} aria-label={rest ? undefined : 'Top clips'}>{rest && <h2>All other clips, newest first</h2>}<div className="grid clips">{some.map((x) => (
        <article key={x.slug} className={picked.has(x.slug) ? 'clip picked' : 'clip'}>
          <button className="stream" aria-label={`Play ${x.title}`} onClick={() => setClip(x)}><span className="shot" style={bg(x.preview)}><span className="num dur">{time(x.duration)}</span></span></button>
          <label className="tick"><input type="checkbox" checked={picked.has(x.slug)} onChange={() => pick(x)} aria-label={`Select ${x.title}`} /></label>
          <div className="row top"><div className="grow"><strong title={x.title}>{x.title}</strong><span className="dim">{count(x.views)} {x.views === 1 ? 'view' : 'views'}, {ago(x.createdAt)}{x.by && <><br />Clipped by {x.by}</>}</span></div>
            <button className="icon" title="Save to library" aria-label={`Save ${x.title} to library`} onClick={() => saveClips([x])}><ArrowDownToLine size={16} /></button></div>
        </article>))}</div></section>; })}
      {v.list?.length > 0 && <More key={tab + period} of={v} end={v.list.length > 5 && `${tab === 'clips' ? 'All clips' : 'All past streams'} loaded, ${v.list.length.toLocaleString()} in total`} />}
      {picked.size > 0 && <div className="picks"><span className="num">{picked.size} selected</span><button onClick={() => setPicked(new Map())}>Clear</button><button className="primary" onClick={() => saveClips([...picked.values()])}><ArrowDownToLine size={16} />{picked.size === 1 ? 'Save clip' : `Save ${picked.size} clips`}</button></div>}
      {ask && <DownloadDialog item={ask} onClose={() => setAsk(null)} />}
      {clip && <ClipDialog clip={clip} name={name} onClose={() => setClip(null)} />}
    </div>
  );
}

// Each stream is a bar: as long as the stream was, split by game. Clicking a part starts there.
function Streams({ list, onDownload }) {
  const { go } = useApp();
  if (!list?.length) return null;
  const longest = Math.max(...list.map((v) => v.duration), 1);
  const colors = new Map();
  const color = (g) => { if (!g) return 'x'; if (!colors.has(g)) colors.set(g, colors.size % 5); return colors.get(g); };
  return (
    <div className="vods">{list.map((v) => {
      const parts = v.chapters?.length ? v.chapters : [{ start: 0, end: v.duration, title: v.game }];
      const play = (at) => go({ view: 'vod', id: v.id, at: Math.floor(at) });
      return (
        <article key={v.id}>
          <button className="stream" aria-label={`Watch ${v.title}`} onClick={() => play(0)}><span className="shot" style={bg(v.preview)}>{v.recording && <span className="onair">Live now</span>}</span></button>
          <div className="grow"><button className="plain name" onClick={() => play(0)}>{v.title || 'Untitled stream'}</button>
            <p className="dim num">{date(Date.parse(v.publishedAt))}, {v.recording ? `${long(v.duration)} so far` : long(v.duration)}, {count(v.views)} views</p>
            <div className="parts" style={{ width: `${Math.max(14, (v.duration / longest) * 100)}%` }}>{parts.map((p, i) => <button key={i} className={`part g${color(p.title)}`} style={{ flexGrow: Math.max(1, p.end - p.start) }} title={`${p.title || 'Stream'}, ${long(p.end - p.start)}. Start at ${time(p.start)}`} aria-label={`Watch from ${time(p.start)}, ${p.title || 'start'}`} onClick={() => play(p.start)}><span>{p.title}</span></button>)}</div></div>
          <button onClick={() => onDownload(v)}><ArrowDownToLine size={16} />Download</button>
        </article>);
    })}</div>
  );
}

// ---------- dialogs ----------

export function DownloadDialog({ item, onClose, onJob }) {
  const { toast, settings: { downloadQuality: usual } } = useApp();
  const info = useLoad(() => (item.qualities ? Promise.resolve(item) : call('linkInfo', item.url)), [item.url]);
  const total = item.duration || 0, yt = item.kind === 'video', thing = yt ? 'video' : 'stream';
  const [from, setFrom] = useState(time(item.at || 0)), [to, setTo] = useState(time(total)), [quality, setQuality] = useState(''), [error, setError] = useState(null), [busy, setBusy] = useState(false);
  const a = seconds(from), b = seconds(to), whole = a === 0 && b >= Math.floor(total);
  const h264 = yt ? item.qualities.filter((q) => q.codec === 'h264') : [], took = yt && (item.qualities.find((q) => q.id === quality) || h264.find((q) => usual === 'best' || q.height <= Number(usual)) || h264.at(-1) || item.qualities[0]);
  const bad = a == null || b == null ? 'Write times like 1:02:30.' : b > total + 1 ? `This ${thing} is only ${time(total)} long.` : a >= b ? 'The start has to come before the end.' : null;
  const chapters = item.chapters?.length ? item.chapters : info.data?.chapters || [];
  const submit = async (e) => {
    e.preventDefault();
    if (bad || busy) return;
    setBusy(true);
    try {
      const job = await call('download', { url: item.url, title: item.title, name: item.name, quality: quality || undefined, ...(whole ? {} : { start: a, end: b }) });
      if (onJob) { onJob(job); return onClose(); }
      toast({ text: whole ? `Downloading the whole ${thing}` : `Downloading ${time(b - a)} of the ${thing}`, go: { view: 'downloads' } });
      onClose();
    } catch (err) { setError(err.message); setBusy(false); }
  };
  return (
    <Dialog label={`Download ${item.title}`} onClose={onClose}>
      <form onSubmit={submit}><h2>{item.title}</h2>
        <div className="fields"><label>From<input className="num" value={from} autoFocus onFocus={(e) => e.target.select()} onChange={(e) => setFrom(e.target.value)} /></label><label>To<input className="num" value={to} onChange={(e) => setTo(e.target.value)} /></label>
          <label>Quality<select value={quality} onChange={(e) => setQuality(e.target.value)}><option value="">{usual === 'best' ? 'Best' : `Up to ${usual}p`}</option>{info.data?.qualities.map((q) => <option key={q.id} value={q.id}>{q.height}p{q.fps > 30 ? q.fps : ''}{!yt && q.codec !== 'h264' ? ` ${q.codec}` : ''}{yt && q.size > 0 && `, ${size(q.size)}`}</option>)}</select></label></div>
        {chapters.length > 1 && <div className="chips"><button type="button" onClick={() => { setFrom('0:00'); setTo(time(total)); }}>Whole {thing}</button>{chapters.map((c, i) => <button type="button" key={i} onClick={() => { setFrom(time(c.start)); setTo(time(Math.min(c.end, total))); }}>{c.title || 'Part'} <span className="dim num">{long(c.end - c.start)}</span></button>)}</div>}
        <p role="status" className={bad || error ? 'problem' : 'dim num'}>{error || bad || `${whole ? `The whole ${thing}, ${long(total)}` : `${time(b - a)} of the ${thing}`}${took?.size && total ? `, about ${size(took.size * (whole ? 1 : (b - a) / total))}` : ''}`}</p>
        {yt && !bad && whole && total >= 3 * 3600 && <p className="dim">This is a long one. Downloading only the part you need is much faster.</p>}
        {yt && quality && took.codec !== 'h264' && <p className="dim">This size works in Harvest, but some other video editors can't open it. 1080p works everywhere.</p>}
        <YoutubeNote link={item.url} />
        <div className="row end"><button type="button" onClick={onClose}>Cancel</button><button className="primary" disabled={!!bad || busy}><ArrowDownToLine size={16} />Download</button></div></form>
    </Dialog>
  );
}

function ClipDialog({ clip, name, onClose }) {
  const { toast, settings } = useApp();
  const info = useLoad(() => call('linkInfo', clip.url), [clip.url]);
  const title = clip.title || info.data?.title || 'Clip';
  const video = useRef();
  useEffect(() => {
    const v = video.current, src = info.data?.src;
    if (!v) return;
    v.volume = settings.volume; v.muted = settings.muted;
    if (!src?.endsWith('.m3u8')) return;
    // Kick's clips come as a playlist, which the video element can't read by itself.
    const h = new Hls(); h.loadSource(src); h.attachMedia(v); v.play().catch(() => {});
    return () => h.destroy();
  }, [info.data]);
  const save = () => call('download', { url: clip.url, title, name: name || info.data?.name }).then(() => { toast({ text: 'Saving to your Library', go: { view: 'downloads' } }); onClose(); }, (e) => toast({ text: e.message, bad: true }));
  return (
    <Dialog label={title} onClose={onClose} className="player">
      <div className="screen" style={bg(clip.preview)}>{info.data?.src && <video ref={video} src={info.data.src.endsWith('.m3u8') ? undefined : info.data.src} controls autoPlay />}{info.error && <p>{info.error}</p>}</div>
      <div className="row"><div className="grow"><h2>{title}</h2><p className="dim">{[name || info.data?.name, clip.by && `clipped by ${clip.by}`].filter(Boolean).join(', ')}</p></div><button onClick={onClose}>Close</button><button className="primary" onClick={save}><ArrowDownToLine size={16} />Save to library</button></div>
    </Dialog>
  );
}

// ---------- downloads ----------

const ORDER = { running: 0, queued: 1, failed: 2, done: 3, cancelled: 4 };

export function Downloads({ link }) {
  const { downloads, go, toast } = useApp();
  const [url, setUrl] = useState(link || ''), [ask, setAsk] = useState(null), [busy, setBusy] = useState(false);
  const act = (...a) => call(...a).catch((e) => toast({ text: e.message, bad: true }));
  useEffect(() => { if (link) setUrl(link); }, [link]);
  const saving = () => toast({ text: 'Saving to your Library', go: { view: 'downloads' } });
  const add = async (text) => {
    setBusy(true);
    try {
      const r = await call('open', text);
      if (r.kind === 'vod') { const i = await call('linkInfo', text); setAsk({ ...i, at: r.at }); }
      else if (r.kind === 'clip') { await call('download', { url: r.url }); saving(); }
      else if (r.kind === 'video') setAsk(await startYoutube(r, saving).then((i) => i && { ...i, at: r.at }));
      else throw new Error('Paste a link to a past stream, a clip or a YouTube video.');
      setUrl('');
    } catch (e) { toast({ text: e.message, bad: true }); }
    setBusy(false);
  };
  const list = downloads.filter((d) => d.state !== 'removed').sort((a, b) => ORDER[a.state] - ORDER[b.state] || (a.state === 'queued' ? a.at - b.at : b.at - a.at));
  const finished = list.filter((d) => ['done', 'cancelled'].includes(d.state));
  const says = (d) => {
    const part = d.start != null ? `${time(d.start)} to ${time(d.end)}` : d.kind === 'vod' ? 'Whole stream' : d.kind === 'video' ? 'Whole video' : 'Clip';
    if (d.state === 'running') return d.speed ? `${Math.round(d.percent)}%, ${d.speed.replace('iB', 'B')}${d.eta && !/unknown|na/i.test(d.eta) ? `, ${d.eta} left` : ''}` : 'Getting ready';
    if (d.state === 'failed') return d.error || 'The download stopped.';
    return [d.name, part, d.state === 'queued' ? 'waiting' : d.state === 'cancelled' ? 'cancelled' : d.size && size(d.size)].filter(Boolean).join(', ');
  };
  return (
    <div className="page narrow"><header className="row"><div className="grow"><h1>Downloads</h1><p className="dim">For past streams, clips and YouTube videos, whole or in part. Paste a Twitch, Kick or YouTube link and press Download.</p></div><button onClick={() => act('openFolder')}><FolderOpen size={16} />Open folder</button></header>
      <form className="row" onSubmit={(e) => { e.preventDefault(); add(url); }}><input className="grow" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="Paste a Twitch, Kick or YouTube link" aria-label="Link" /><button className="primary" disabled={!url.trim() || busy}>{busy ? 'Looking it up' : 'Download'}</button></form>
      <YoutubeNote link={url} />
      {!list.length && <Empty title="Nothing downloading">Copy the link of a past stream or clip on Twitch or Kick, or of a YouTube video or Short, and paste it above. Everything goes in your Harvest folder, sorted by streamer or channel. Clips and YouTube videos also show up in your Library.</Empty>}
      {finished.length > 0 && <div className="row end"><button className="ghost dim" onClick={() => finished.forEach((d) => act('removeDownload', d.id))}>Clear finished</button></div>}
      <div className="jobs">{list.map((d) => (
        <article key={d.id} data-state={d.state}><div className="grow"><strong title={d.title}>{d.title}</strong><p className="num">{says(d)}</p>{d.state === 'running' && <progress max="100" value={d.percent} aria-label={d.title} />}{d.state === 'done' && <Place file={d.file} />}</div>
          {d.state === 'done' && d.clipId && <button onClick={() => go({ view: 'library', clip: d.clipId })}>Open clip</button>}
          {['failed', 'cancelled'].includes(d.state) && <button onClick={() => act('retryDownload', d.id)}><RotateCcw size={15} />Try again</button>}
          {['running', 'queued'].includes(d.state) ? <button onClick={() => act('cancelDownload', d.id)}>Cancel</button> : <button className="icon ghost" title="Remove from list" aria-label={`Remove ${d.title} from list`} onClick={() => act('removeDownload', d.id)}><X size={16} /></button>}</article>))}</div>
      {ask && <DownloadDialog item={ask} onClose={() => setAsk(null)} />}
    </div>
  );
}
