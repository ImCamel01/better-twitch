// The two lists under the video: what Moment finder picked, and what viewers clipped on the site. A picture each.
import { useEffect, useRef, useState } from 'react';
import { Flame, Play, Scissors, X } from 'lucide-react';
import { clamp, clockTime, useStored } from './lib.jsx';
import { Still } from './clip-panel.jsx';

function useShow(picked) {
  const box = useRef();
  useEffect(() => { if (picked) box.current?.querySelector(`[data-id="${CSS.escape(picked)}"]`)?.scrollIntoView({ block: 'nearest', inline: 'nearest' }); }, [picked]);
  return box;
}

const PAGE = 60;
// here(clip): whether that part is in the video that's open. past: whether the past stream can be opened for the rest.
export function ClipStrip({ site, clips, error, note, onRetry, picked, label, frames, live, here, past, onWatch, onTrim, onSave }) {
  const [order, setOrder] = useStored('moments.clips.sort', 'views'), [most, setMost] = useState(PAGE), box = useShow(picked);
  const when = (c) => c.at ?? c.made ?? 0, sorted = [...(clips || [])].sort((a, b) => (order === 'views' ? b.views - a.views : order === 'late' ? when(b) - when(a) : when(a) - when(b)));
  return (
    <section className="moments" ref={box}>
      <header><p>What viewers clipped from this stream on {site}.</p><span className="grow" />
        {clips?.length > 0 && <label>Order <select value={order} onChange={(e) => { setOrder(e.target.value); setMost(PAGE); e.target.blur(); }}><option value="views">Most views first</option><option value="time">Start of stream first</option><option value="late">Latest first</option></select></label>}</header>
      {error ? <p className="dim">Couldn't get the {site} clips. {error} <button onClick={onRetry}>Try again</button></p> : !clips ? <p className="dim">Getting this stream's {site} clips.</p> : note && <p className="dim">{note}</p>}
      <div className="strip">{sorted.slice(0, most).map((c, i) => { const inside = here(c); return (
        <article key={c.id} data-id={c.id} className={`clip ${picked === c.id ? 'on' : ''}`}>
          <button className="pic" onClick={() => onWatch(c)} aria-label={`Watch ${c.title}`}>{c.preview ? <img src={c.preview} alt="" loading="lazy" /> : c.at != null && <Still frames={frames} at={c.at} />}{order === 'views' && <span className="rank">{i + 1}</span>}<span className="score num">{c.views.toLocaleString()} {c.views === 1 ? 'view' : 'views'}</span></button>
          <h4 title={c.title}>{c.title || 'Untitled clip'}</h4>
          <p className="num" title={c.by ? `Clipped by ${c.by}` : ''}>{c.at != null ? label(c.at) : c.made ? clockTime(c.made) : ''}, {Math.round(c.duration)}s{c.by ? `, by ${c.by}` : ''}</p>
          <div><button onClick={() => onWatch(c)} title={inside ? 'Go to this part' : past ? 'Opens this part in the past stream' : `Opens the clip on ${site}`}><Play size={13} />Watch</button>{inside && <button onClick={() => onTrim(c)}><Scissors size={13} />Trim</button>}<button onClick={() => onSave(c)} title={inside ? undefined : `Saves the clip as it is on ${site}`}>Save now</button></div>
        </article>); })}
        {sorted.length > most && <button className="rest" onClick={() => setMost(most + PAGE)}>Show more<span className="dim num">{(sorted.length - most).toLocaleString()} left</span></button>}</div>
    </section>
  );
}

// Off for this streamer: says so, and what turning it on does.
function Off({ finder, live }) {
  const [busy, setBusy] = useState(false), press = (fn) => async () => { setBusy(true); try { await fn(); } finally { setBusy(false); } };
  return <div className="finder-off"><Flame size={20} /><div><h4>Moment finder is off for {finder.name || 'this streamer'}</h4>
    <p>{live ? `Turn it on and it saves a video of the best parts whenever they are live and Harvest is open. Each video is usually 50 to 80 MB. All of them together stop at ${finder.gb} GB, which you can change in Settings.`
      : 'Look through this stream once to mark the best parts, without saving any videos. Or turn it on to watch their live streams from now on and save the best parts.'}</p>
    <div className="row">{!live && <button className="yes" disabled={busy} onClick={press(finder.look)}>Look through this stream</button>}<button className={live ? 'yes' : ''} disabled={busy} onClick={press(() => finder.set(true))}>Turn on for {finder.name || 'this streamer'}</button></div></div></div>;
}

export function FinderStrip({ finder, moments, ranks, picked, label, frames, live, pending, onWatch, onTrim, onSave, onDismiss }) {
  const [sort, setSort] = useStored(`moments.sort.${live ? 'live' : 'past'}`, live ? 'newest' : 'best'), [least, setLeast] = useStored('moments.least', 0), box = useShow(picked);
  const off = !finder.on, scored = moments.some((m) => m.score > 0);
  const shown = moments.filter((m) => m.kind === 'mark' || !scored || (m.score ?? 0) >= least)
    .sort((a, b) => (sort === 'best' ? (b.score ?? b.strength) - (a.score ?? a.strength) : sort === 'newest' ? b.at - a.at : a.at - b.at)).slice(0, 60);
  return (
    <section className="moments" ref={box}>
      {off ? <Off finder={finder} live={live} /> : <header><p>{finder.all ? 'Moment finder is on for every stream you open.' : finder.once ? 'Looking through this stream only.' : `Moment finder is on for ${finder.name}.`}</p>{!finder.all && !finder.once && <button className="tiny" onClick={() => finder.set(false)} title="Stops watching this streamer. Moments already saved stay.">Turn off</button>}<span className="grow" />
        {moments.length > 0 && <label>Order <select value={sort} onChange={(e) => { setSort(e.target.value); e.target.blur(); }}><option value="best">Best first</option><option value="newest">Newest first</option><option value="oldest">Oldest first</option></select></label>}
        {scored && <label>Score <select value={least} onChange={(e) => { setLeast(Number(e.target.value)); e.target.blur(); }}><option value={0}>Any</option><option value={40}>40 and up</option><option value={60}>60 and up</option><option value={80}>80 and up</option></select></label>}
      </header>}
      {!off && !shown.length && <p className="dim">{pending || (moments.length ? 'Nothing scored that high yet. Pick a lower score to see more.' : live ? 'Nothing yet. When chat reacts or the stream gets loud, that part lands here. It needs a minute or two to learn what is normal for this chat.' : 'Nothing in this stream stood out.')}</p>}
      <div className="strip">{shown.map((m) => (
        <article key={m.id} data-id={m.id} className={`${m.kind} ${picked === m.id ? 'on' : ''}`}>
          <button className="pic" onClick={() => onWatch(m)} aria-label={`Watch ${m.title || 'this moment'}`}><Still frames={frames} at={m.at} />{ranks.has(m.id) && <span className="rank">{ranks.get(m.id)}</span>}{m.score > 0 && <span className="score num">Score {Math.round(clamp(m.score, 0, 100))}</span>}{m.live && <span className="now">Happening now</span>}</button>
          <h4 title={m.title}>{m.kind === 'mark' ? 'Your mark' : m.title || (m.word ? `Chat spammed ${m.word}` : 'Chat went off')}</h4>
          <p className="num">{label(m.at)}{m.reasons?.length ? `, ${m.reasons.slice(0, 2).map((r) => r.label || r).join(', ')}` : m.strength > 1 ? `, chat ${m.strength.toFixed(1)}x faster` : ''}</p>
          <div><button onClick={() => onWatch(m)}><Play size={13} />Watch</button><button onClick={() => onTrim(m)}><Scissors size={13} />Trim</button><button onClick={() => onSave(m)}>Save now</button>{onDismiss && <button className="icon" onClick={() => onDismiss(m)} aria-label="Dismiss" title="Not worth a clip"><X size={13} /></button>}</div>
        </article>))}</div>
    </section>
  );
}
