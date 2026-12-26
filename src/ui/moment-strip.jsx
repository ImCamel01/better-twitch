// The moments worth clipping, with a picture each. Numbers match the spikes on the activity view.
import { useEffect, useRef } from 'react';
import { Play, Scissors, X } from 'lucide-react';
import { clamp, useStored } from './lib.jsx';
import { Still } from './clip-panel.jsx';

export function MomentStrip({ moments, ranks, picked, label, frames, live, pending, onWatch, onTrim, onSave, onDismiss }) {
  const [sort, setSort] = useStored(`moments.sort.${live ? 'live' : 'past'}`, live ? 'newest' : 'best'), [least, setLeast] = useStored('moments.least', 0);
  const box = useRef();
  const scored = moments.some((m) => m.score != null);
  const shown = moments.filter((m) => m.kind === 'mark' || !scored || (m.score ?? 0) >= least)
    .sort((a, b) => (sort === 'best' ? (b.score ?? b.strength) - (a.score ?? a.strength) : sort === 'newest' ? b.at - a.at : a.at - b.at)).slice(0, 60);
  useEffect(() => { if (picked) box.current?.querySelector(`[data-id="${CSS.escape(picked)}"]`)?.scrollIntoView({ block: 'nearest', inline: 'nearest' }); }, [picked]);
  return (
    <section className="moments" ref={box}>
      <header><p>The app watches chat and picks out the parts worth clipping.</p><span className="grow" />
        <label>Order <select value={sort} onChange={(e) => { setSort(e.target.value); e.target.blur(); }}><option value="best">Best first</option><option value="newest">Newest first</option><option value="oldest">Oldest first</option></select></label>
        {scored && <label>Score <select value={least} onChange={(e) => { setLeast(Number(e.target.value)); e.target.blur(); }}><option value={0}>Any</option><option value={40}>40 and up</option><option value={60}>60 and up</option><option value={80}>80 and up</option></select></label>}
      </header>
      {!shown.length && <p className="dim">{pending || (moments.length ? 'Nothing scored that high yet. Pick a lower score to see more.' : 'When chat goes off, or you mark a moment, it lands here ready to clip.')}</p>}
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
