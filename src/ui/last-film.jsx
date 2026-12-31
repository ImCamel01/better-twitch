// The last two minutes as small pictures, right under the video. Gold is what "Clip last" would take.
import { useMemo, useRef } from 'react';
import { Still } from './clip-panel.jsx';
import { clamp, time } from './lib.jsx';

const LONG = 120000, TILE = 8000;

export function LastFilm({ frames, now, from, to, seconds, onSeek, onClip, label }) {
  const box = useRef(), drag = useRef(null), mark = useRef();
  // A little of what comes after shows too once you have gone back.
  const end = Math.min(to, Math.max(now + 15000, 0)), long = clamp(end - from, 45000, LONG), start = end - long, x = (t) => ((t - start) / long) * 100;
  const first = Math.floor(start / TILE), tiles = useMemo(() => Array.from({ length: LONG / TILE + 2 }, (_, i) => (first + i) * TILE), [first]);
  const at = (e) => { const r = box.current.getBoundingClientRect(); return clamp(start + ((e.clientX - r.left) / r.width) * long, from, end); };
  const a = Math.max(from, now - seconds * 1000);
  const down = (e) => { e.stopPropagation(); e.preventDefault(); drag.current = now; e.currentTarget.setPointerCapture(e.pointerId); };
  const move = (e) => { if (drag.current == null) return; const v = Math.min(at(e), drag.current - 1000); mark.current.style.left = `${x(v)}%`; mark.current.querySelector('span').textContent = `${Math.round((drag.current - v) / 1000)}s`; };
  const up = (e) => { if (drag.current == null) return; const n = drag.current, v = Math.min(at(e), n - 1000); drag.current = null; mark.current.style.left = ''; onClip(v, n); };
  return <div className="lastfilm" ref={box} aria-label="The last two minutes" onClick={(e) => onSeek(at(e))} title="Click to go back to that moment">
    {tiles.map((t) => (t + TILE > from && t < to && t < end ? <i key={t} style={{ left: `${x(t)}%`, width: `${(TILE / long) * 100}%` }}><Still frames={frames} at={Math.max(from, Math.min(t + TILE / 2, to))} /></i> : null))}
    {now - a >= 1000 && <button ref={mark} className="lastcut" style={{ '--a': `${x(a)}%`, right: `${100 - x(now)}%` }} onClick={(e) => { e.stopPropagation(); onClip(a, now); }} title={`Clip this part, ${label(a)} to ${label(now)}`}><b onPointerDown={down} onPointerMove={move} onPointerUp={up} onClick={(e) => e.stopPropagation()} title="Drag to choose how far back" /><span className="num">{time((now - a) / 1000).replace(/^0:0?/, '')}{now - a < 60000 && 's'}</span></button>}
  </div>;
}
