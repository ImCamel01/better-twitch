import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, CircleHelp, Scissors, MessageSquare, Pause, Play, Plus, Radar as Dish, RotateCcw, SlidersHorizontal, X } from 'lucide-react';
import { useTint } from './ambient.jsx';
import './radar.css';
import { MomentSettings } from './moment-settings.jsx';
import { TYPE } from './moment-types.js';
import { Avatar, Empty, More, call, clamp, count, heatColor, size, time, useApp, useEvent, useKeys, usePages } from './lib.jsx';

const since = (ms) => { const m = Math.round((Date.now() - ms) / 60000); return m < 1 ? 'just now' : m < 60 ? `${m} min ago` : m < 1440 ? `${Math.floor(m / 60)} hr ago` : `${Math.floor(m / 1440)} days ago`; };
const into = (f) => (f.streamAt ? `${time((f.at - f.streamAt) / 1000)} into the stream` : '');

export function Score({ n }) { return <span className="mscore num" style={{ '--c': heatColor(n / 100) }} title={`Moment score ${n} out of 100`}>{n}</span>; }

function Spark({ list }) {
  const top = Math.max(4, ...list);
  return <span className="spark" role="img" aria-label="Chat speed over the last 10 minutes" title="Chat speed over the last 10 minutes">{list.map((v, i) => <i key={i} style={{ height: `${Math.max(6, (v / top) * 100)}%`, background: heatColor(v / top) }} />)}</span>;
}

function Scout({ s, onOpen, onRemove }) {
  const state = !s.live ? 'Offline. Starts by itself when they go live.' : !s.on ? 'Tuning in' : s.status === 'error' ? "Can't open this stream" : !s.ready ? 'Learning what normal chat looks like' : null;
  return (
    <article className={`scout ${s.live ? '' : 'off'}`}>
      <header><button className="plain open" onClick={onOpen} title={`Watch ${s.name}`}><Avatar c={s} s={28} /><span className="name"><strong>{s.name}</strong><span className="dim">{s.live ? `${count(s.live.viewers)} watching, ${s.live.game || 'live'}` : 'Offline'}</span></span></button>
        {s.scouting && <button className="icon ghost" onClick={onRemove} aria-label={`Turn off Moment finder for ${s.name}`} title="Turn off for this streamer"><X size={14} /></button>}</header>
      {state ? <p className="dim state">{state}</p> : <>
        <Spark list={s.chat} />
        <footer><span className="dim" title="How strong the reaction is right this second. A moment is saved when it gets high enough.">Reaction now</span><span className="meter"><i style={{ width: `${s.score}%`, background: heatColor(s.score / 100) }} /></span><span className="num">{s.score}</span></footer></>}
    </article>
  );
}

// The saved video with the suggested cut on it. Drag either end to change it.
function Preview({ f, cut, setCut, video }) {
  const { base } = useApp(), bar = useRef(), drag = useRef(null), [now, setNow] = useState(0), [playing, setPlaying] = useState(false);
  const len = f.duration * 1000, a = cut[0] - f.videoStart, b = cut[1] - f.videoStart, at = (e) => { const r = bar.current.getBoundingClientRect(); return clamp((e.clientX - r.left) / r.width, 0, 1) * len; };
  useEffect(() => {
    let on = true;
    const step = () => { const v = video.current; if (!on) return; if (v) { setNow(v.currentTime * 1000); if (!v.paused && v.currentTime * 1000 >= b) v.currentTime = a / 1000; } requestAnimationFrame(step); };
    step(); return () => { on = false; };
  }, [a, b]);
  const seek = (ms) => { if (video.current) video.current.currentTime = ms / 1000; };
  const move = (e) => {
    const d = drag.current, v = at(e);
    if (!d) return;
    if (d === 'seek') return seek(v);
    const next = d === 'in' ? [f.videoStart + Math.min(v, b - 1000), cut[1]] : [cut[0], f.videoStart + Math.max(v, a + 1000)];
    setCut(next); seek(d === 'in' ? next[0] - f.videoStart : Math.max(0, next[1] - f.videoStart - 50));
  };
  const down = (k) => (e) => { e.stopPropagation(); e.preventDefault(); drag.current = k; bar.current.setPointerCapture(e.pointerId); if (k === 'seek') seek(at(e)); };
  const nudge = (i) => (e) => { const s = { ArrowLeft: -1, ArrowRight: 1 }[e.key]; if (!s) return; e.preventDefault(); e.stopPropagation(); const n = [...cut]; n[i] = clamp(n[i] + s * (e.shiftKey ? 1000 : 250), f.videoStart, f.videoStart + len); if (n[1] - n[0] >= 1000) setCut(n); };
  const pct = (v) => `${clamp(v / len, 0, 1) * 100}%`;
  return (
    <div className="preview">
      <video ref={video} src={`${base}/find/${f.id}`} poster={`${base}/thumb/m-${f.id}`} playsInline autoPlay onLoadedMetadata={() => seek(a)} onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)} onClick={(e) => (e.target.paused ? e.target.play() : e.target.pause())} />
      <div className="cutbar" ref={bar} onPointerDown={down('seek')} onPointerMove={move} onPointerUp={() => { drag.current = null; }} onPointerCancel={() => { drag.current = null; }} style={{ backgroundImage: `url("${base}/thumb/m-${f.id}-strip")` }}>
        <i className="shade" style={{ left: 0, width: pct(a) }} /><i className="shade" style={{ left: pct(b), right: 0 }} />
        <div className="cutrange" style={{ left: pct(a), width: `calc(${pct(b)} - ${pct(a)})` }}><b tabIndex={0} role="slider" aria-label="Clip start" aria-valuenow={Math.round(a / 1000)} aria-valuetext={time(a / 1000)} onPointerDown={down('in')} onKeyDown={nudge(0)} /><b tabIndex={0} role="slider" aria-label="Clip end" aria-valuenow={Math.round(b / 1000)} aria-valuetext={time(b / 1000)} onPointerDown={down('out')} onKeyDown={nudge(1)} /></div>
        <i className="peak" style={{ left: pct(f.at - f.videoStart) }} title="Where it happened" /><i className="playhead" style={{ left: pct(now) }} />
      </div>
      <div className="row cutinfo"><button className="icon ghost" onClick={() => (playing ? video.current.pause() : video.current.play())} aria-label={playing ? 'Pause' : 'Play'}>{playing ? <Pause size={17} /> : <Play size={17} />}</button>
        <span className="num"><strong>{((b - a) / 1000).toFixed(1)} s</strong> clip</span><span className="dim grow">Drag the gold ends to change the cut. The red mark is where it happened.</span>
        {(cut[0] !== f.start || cut[1] !== f.end) && <button className="ghost" onClick={() => setCut([f.start, f.end])}><RotateCcw size={15} />Suggested cut</button>}</div>
    </div>
  );
}

const Row = ({ f, on, onClick }) => {
  const { base } = useApp(), ref = useRef(), I = TYPE[f.type]?.[1] || MessageSquare;
  useEffect(() => { if (on) ref.current?.scrollIntoView({ block: 'nearest' }); }, [on]);
  return (
    <button ref={ref} className="find" aria-current={on || undefined} onClick={onClick}>
      <span className="still" style={{ backgroundImage: `url("${base}/thumb/m-${f.id}")` }}><Score n={f.score} /></span>
      <span className="grow"><strong>{f.title}</strong><span className="dim">{f.name}, {since(f.at)}</span><span className="dim why"><I size={13} />{f.reasons[0]?.label}</span></span>
    </button>
  );
};

function Steps() {
  return <ol className="steps">
    <li><strong>Add streamers</strong><span>Pick who you want it for. Nothing is watched or saved until you do. It can watch many at once and carries on when you leave this page.</span></li>
    <li><strong>Let it listen</strong><span>It watches chat and sound. When people laugh, freak out, spam an emote or ask for a clip, it saves a full-quality video of that part. A higher score means a stronger reaction.</span></li>
    <li><strong>Save or skip</strong><span>Watch each moment, drag the gold ends if you want a different cut, then press Save clip. It goes to your Library. Not good? Press Skip.</span></li>
  </ol>;
}

// Kick's past streams and the clips viewers already made, for one streamer at a time.
function KickPast({ channels }) {
  const { go, toast, base } = useApp(), [login, setLogin] = useState(''), [typed, setTyped] = useState(''), [period, setPeriod] = useState('LAST_WEEK'), [tab, setTab] = useState('streams');
  const who = login || channels[0] || '';
  const list = usePages(who ? (after) => (tab === 'streams' ? call('videoPage', who, after) : call('clipPage', who, period, after)) : null, [who, tab, period]);
  const save = (x) => call('download', { url: x.url, title: x.title }).then(() => toast({ text: 'Saving to your Library', go: { view: 'downloads' } }), (e) => toast({ text: e.message, bad: true }));
  return (
    <section className="kickpast" aria-label="Past streams and top clips">
      <div className="row wrap"><h2>Past streams and top clips</h2>
        <select aria-label="Kick streamer" value={who} onChange={(e) => setLogin(e.target.value)}>{!who && <option value="">No streamer yet</option>}{[...new Set([who, ...channels].filter(Boolean))].map((c) => <option key={c} value={c}>{c.slice(5)}</option>)}</select>
        <form className="row" onSubmit={(e) => { e.preventDefault(); const s = typed.trim().replace(/^.*kick\.com\//, '').replace(/[/?].*$/, '').toLowerCase(); if (s) { setLogin(`kick~${s}`); setTyped(''); } }}><input value={typed} onChange={(e) => setTyped(e.target.value)} placeholder="Any Kick channel" aria-label="Any Kick channel" /><button disabled={!typed.trim()}>Show</button></form>
        <div className="seg">{[['streams', 'Past streams'], ['clips', 'Top clips']].map(([k, l]) => <button key={k} aria-pressed={tab === k} onClick={() => setTab(k)}>{l}</button>)}</div>
        {tab === 'clips' && <select value={period} onChange={(e) => setPeriod(e.target.value)} aria-label="Period"><option value="LAST_DAY">Today</option><option value="LAST_WEEK">This week</option><option value="LAST_MONTH">This month</option><option value="ALL_TIME">All time</option></select>}</div>
      {tab === 'streams' && <p className="dim">Open one to watch and clip it. Moment finder can look through it for the best parts.</p>}
      {list.error && !list.list && <p className="dim">{list.error} <button onClick={list.reload}>Try again</button></p>}
      {list.busy && !list.list?.length && who && <p className="dim">Loading</p>}
      {!list.busy && !list.error && who && !list.next && !list.list?.length && <p className="dim">{tab === 'streams' ? 'Kick has no past streams for this channel. It keeps them for about 30 days.' : 'No clips in this period. Kick often holds back clips from the last two weeks or so.'}</p>}
      <div className="kickrow">{list.list?.map((x) => <article key={x.id || x.slug}>
        <button className="stream" aria-label={`${tab === 'streams' ? 'Open' : 'Save'} ${x.title}`} onClick={() => (tab === 'streams' ? go({ view: 'vod', id: x.id }) : save(x))}><span className="shot" style={{ backgroundImage: x.preview ? `url("${x.preview}")` : undefined }}><span className="num dur">{time(x.duration)}</span></span></button>
        <strong title={x.title}>{x.title || 'Untitled stream'}</strong><span className="dim">{tab === 'streams' ? `${count(x.views)} viewers, ${new Date(x.publishedAt).toLocaleDateString([], { month: 'short', day: 'numeric' })}` : `${count(x.views)} views. Click to save.`}</span></article>)}{list.list?.length > 0 && <More key={who + tab + period} of={list} />}</div>
    </section>
  );
}

export function Radar({ find }) {
  const { base, go, toast, channels, settings, space } = useApp();
  const kick = space === 'kick', ours = (login) => String(login).startsWith('kick~') === kick;
  const [radar, setRadar] = useState(null), [list, setList] = useState(null), [f, setF] = useState({ state: 'new', sort: 'newest', login: '', type: '', min: 0 });
  const [sel, setSel] = useState(find || null), [cut, setCut] = useState([0, 0]), [busy, setBusy] = useState(false), [tune, setTune] = useState(false), [how, setHow] = useState(false), [name, setName] = useState(''), video = useRef();
  const load = () => call('finds', { ...f, login: f.login || undefined, type: f.type || undefined }).then((l) => setList(l.filter((x) => ours(x.login)))).catch((e) => toast({ text: e.message, bad: true }));
  useEffect(() => { load(); }, [f]);
  useEffect(() => { if (find) { setF((x) => ({ ...x, state: 'all', login: '', type: '', min: 0 })); setSel(find); } }, [find]);
  useEvent('find', load);
  useEffect(() => { let on = true; const get = () => call('radar').then((r) => on && setRadar(r)).catch(() => {}); get(); const t = setInterval(get, 2000); return () => { on = false; clearInterval(t); }; }, []);

  const cur = useMemo(() => list?.find((x) => x.id === sel) || list?.[0] || null, [list, sel]);
  useEffect(() => { if (cur) { setSel(cur.id); setCut([Math.max(cur.start, cur.videoStart ?? cur.start), Math.min(cur.end, cur.videoStart != null ? cur.videoStart + cur.duration * 1000 : cur.end)]); } }, [cur?.id]);
  useTint(cur ? `${base}/thumb/m-${cur.id}` : null);
  const step = (d) => { const i = list?.findIndex((x) => x.id === cur?.id); const n = list?.[i + d]; if (n) setSel(n.id); return n; };
  const leave = () => { const i = list.findIndex((x) => x.id === cur.id); setSel((list[i + 1] || list[i - 1])?.id || null); };
  const clip = async () => { if (!cur?.hasVideo || busy) return; setBusy(true); const id = cur.id; try { const c = await call('findClip', id, { start: cut[0], end: cut[1] }); toast({ text: 'Clip saved to your library', clip: c.id }); if (f.state === 'new') leave(); } catch (e) { toast({ text: e.message, bad: true }); } setBusy(false); };
  const pass = (state = 'passed') => { if (!cur) return; call('findState', [cur.id], state).catch((e) => toast({ text: e.message, bad: true })); if (f.state !== 'all') leave(); };
  const add = async (login) => { try { await call('scout', kick && !login.startsWith('kick~') ? `kick~${login.toLowerCase()}` : login, true); setName(''); } catch (e) { toast({ text: e.message, bad: true }); } };
  useKeys((e, typing) => {
    if (typing || e.target.closest?.('[role=slider]')) return;
    const k = e.key.toLowerCase(), act = { arrowdown: () => step(1), arrowup: () => step(-1), enter: clip, x: () => pass(), ' ': () => video.current && (video.current.paused ? video.current.play() : video.current.pause()) }[k];
    if (act && !(e.target.closest?.('button') && ['enter', ' '].includes(k))) { e.preventDefault(); act(); }
  });

  const scouts = (radar?.scouts || []).filter((s) => ours(s.login)), follow = channels.filter((c) => c.live && ours(c.login) && !settings.scouts.includes(c.login)).slice(0, 6), I = cur && (TYPE[cur.type]?.[1] || MessageSquare);
  return (
    <div className="radar">
      <header className="mf-top"><div className="grow"><h1>Moment finder{kick && <span className="beta">Beta</span>}</h1><p className="dim">Watches the streamers you add here and saves a video every time something clip-worthy happens. It is off for everyone else.</p></div>
        <button aria-expanded={how} className={how ? 'on' : ''} onClick={() => setHow(!how)}><CircleHelp size={16} />How it works</button>
        <button className={tune ? 'on' : ''} aria-expanded={tune} onClick={() => setTune(!tune)}><SlidersHorizontal size={16} />Settings</button></header>
      {(how || (radar && !scouts.length && !list?.length)) && <Steps />}
      {tune && <MomentSettings />}
      <section className="scouts" aria-label="Streamers being watched">
        {[...scouts].sort((a, b) => !!b.live - !!a.live || b.score - a.score).map((s) => <Scout key={s.login} s={s} onOpen={() => go({ view: s.live ? 'watch' : 'channel', login: s.login })} onRemove={() => call('scout', s.login, false)} />)}
        <form className="scout add" onSubmit={(e) => { e.preventDefault(); if (name.trim()) add(name.trim().replace(/^.*(twitch\.tv|kick\.com)\//, '').replace(/[/?].*$/, '')); }}>
          <label htmlFor="scout-name"><strong>Add a streamer</strong></label>
          <div className="row"><input id="scout-name" className="grow" value={name} onChange={(e) => setName(e.target.value)} placeholder="Channel name" /><button className="icon" aria-label="Add" disabled={!name.trim()}><Plus size={16} /></button></div>
          {follow.length > 0 && <div className="chips">{follow.map((c) => <button type="button" key={c.login} onClick={() => add(c.login)}><Plus size={13} />{c.name}</button>)}</div>}
        </form>
      </section>
      {kick && <KickPast channels={[...new Set([...settings.scouts, ...settings.follows, ...channels.map((c) => c.login)].filter(ours))]} />}
      {(list?.length > 0 || f.state !== 'new' || f.login || f.type || f.min > 0 || radar?.size > 0) && <div className="filters">
        <div className="seg" role="group" aria-label="Which moments">{[['new', 'To review'], ['clipped', 'Saved as clips'], ['passed', 'Skipped'], ['all', 'All']].map(([k, l]) => <button key={k} aria-pressed={f.state === k} onClick={() => setF({ ...f, state: k })}>{l}{k === 'new' && radar?.unseen ? <span className="num">{radar.unseen}</span> : null}</button>)}</div>
        <select aria-label="Streamer" value={f.login} onChange={(e) => setF({ ...f, login: e.target.value })}><option value="">Every streamer</option>{radar?.channels.filter((c) => ours(c.login)).map((c) => <option key={c.login} value={c.login}>{c.name}</option>)}</select>
        <select aria-label="Kind of moment" value={f.type} onChange={(e) => setF({ ...f, type: e.target.value })}><option value="">Every kind</option>{Object.entries(TYPE).map(([k, [l]]) => <option key={k} value={k}>{l}</option>)}</select>
        <select aria-label="Lowest score" value={f.min} onChange={(e) => setF({ ...f, min: Number(e.target.value) })}><option value={0}>Any score</option>{[50, 65, 80].map((n) => <option key={n} value={n}>Score {n} and up</option>)}</select>
        <select aria-label="Order" value={f.sort} onChange={(e) => setF({ ...f, sort: e.target.value })}><option value="newest">Newest first</option><option value="best">Best first</option></select>
        {radar?.size > 0 && <span className="dim room" title="Oldest and weakest moments are cleared first when this fills up. Saved clips are never touched.">{size(radar.size)} of {size(radar.limit)} used by saved moments</span>}
      </div>}
      {list && !list.length ? <Empty title={f.state === 'new' && !f.login && !f.type && !f.min ? (scouts.length ? 'Listening' : 'Not watching anyone yet') : 'Nothing here'}>{f.state === 'new' && !f.login && !f.type && !f.min ? (scouts.length ? 'Moments land here on their own, each with a video, a score and the reason it was picked. The first minute or so on each stream goes to learning what normal chat looks like.' : 'Moment finder is off until you add a streamer above. Each saved moment is a full-quality video, usually 50 to 80 MB, and you set how much space they can take in Settings.' + (radar?.size > 0 ? ` The ${size(radar.size)} in use is from moments saved earlier. They are under All.` : '')) : 'Try other filters.'}</Empty>
        : list && cur && <div className="triage">
          <div className="finds">{list.map((x) => <Row key={x.id} f={x} on={x.id === cur.id} onClick={() => setSel(x.id)} />)}</div>
          <section className="focus" aria-label="Selected moment">
            <div className="headline"><div className="row"><Score n={cur.score} /><h2 className="grow">{cur.title}</h2></div>
              <p className="dim">{[cur.name, cur.game, into(cur), since(cur.at)].filter(Boolean).join(', ')}{cur.backup ? '. Only a small backup picture could be saved.' : ''}</p></div>
            {cur.hasVideo ? <Preview key={cur.id} f={cur} cut={cut} setCut={setCut} video={video} /> : <div className="gone"><p>This video was cleared to save space.</p></div>}
            <div className="row acts"><button className="primary" disabled={!cur.hasVideo || busy} onClick={clip}><Scissors size={16} />{busy ? 'Saving' : 'Save clip'} <kbd>Enter</kbd></button>
              {cur.state === 'new' ? <button onClick={() => pass()}><X size={16} />Skip <kbd>X</kbd></button> : <button onClick={() => pass('new')}><RotateCcw size={15} />Back to review</button>}
              {cur.clipId && <button onClick={() => go({ view: 'library', clip: cur.clipId })}><Check size={16} />Open clip</button>}
              {settings && channels.some((c) => c.login === cur.login && c.live) && <button className="ghost" onClick={() => go({ view: 'watch', login: cur.login, at: cur.at })}><Dish size={16} />Watch {cur.name}</button>}</div>
            <div className="why-box"><h3>Why it was picked</h3><ul className="reasons">{cur.reasons.map((r) => <li key={r.label}><I size={14} />{r.label}</li>)}</ul>
              {cur.lines.length > 0 && <><h3>What chat said</h3><ul className="lines">{cur.lines.map((l, i) => <li key={i}><strong>{l.name}</strong> {l.text}</li>)}</ul></>}</div>
          </section>
        </div>}
    </div>
  );
}
