// The trimmer: frames, sound and chat over the same few seconds, with handles on both ends of the cut.
import { useEffect, useRef, useState } from 'react';
import { call, clamp, heatColor, time } from './lib.jsx';
import { ticks, useWidth } from './activity.jsx';

export const ago = (ms) => (ms < 1500 ? 'live' : `-${time(ms / 1000)}`);

// Loudness for the part in view, asked for once the view settles.
function useWave(source, from, to) {
  const [wave, setWave] = useState(null), key = JSON.stringify(source);
  useEffect(() => {
    let on = true;
    const t = setTimeout(() => call('wave', { ...source, start: Math.round(from), end: Math.round(to) }).then((w) => on && setWave(w || { none: true }), () => on && setWave({ none: true })), 250);
    return () => { on = false; clearTimeout(t); };
  }, [key, from, to]);
  return wave;
}

export function Trimmer({ from, to, now, zero, heat, ads = [], moments = [], cuts = [], range, onSeek, onRange, label, frames, source }) {
  const [box, width] = useWidth(), film = useRef(), sound = useRef(), chat = useRef(), drag = useRef(null);
  const [hover, setHover] = useState(null);
  const wave = useWave(source, from, to), span = Math.max(1, to - from);
  const x = (v) => ((v - from) / span) * 100;
  const at = (e) => { const r = box.current.getBoundingClientRect(); return from + clamp((e.clientX - r.left) / r.width, 0, 1) * span; };
  const paint = (c, fn) => { if (!c || !width) return; const h = c.clientHeight, dpr = devicePixelRatio || 1; c.width = width * dpr; c.height = h * dpr; const g = c.getContext('2d'); g.scale(dpr, dpr); fn(g, h); };

  useEffect(() => {
    if (!width || !frames) return;
    let on = true;
    paint(film.current, (g, h) => {
      const n = Math.max(3, Math.round(width / (h * 1.5))), w = width / n;
      frames.clear();
      for (let i = n - 1; i >= 0; i--) frames.get(from + ((i + 0.5) / n) * span).then((f) => {
        if (!on || !f) return;
        const k = Math.max(w / f.width, h / f.height);
        g.drawImage(f, (f.width - w / k) / 2, (f.height - h / k) / 2, w / k, h / k, i * w, 0, w, h);
      });
    });
    return () => { on = false; frames.clear(); };
  }, [frames, width, from, to]);

  useEffect(() => paint(sound.current, (g, h) => {
    if (!wave?.levels) return;
    const top = Math.max(0.05, ...wave.levels.map((v) => v || 0));
    g.fillStyle = '#8f8e97';
    for (let px = 0; px < width; px += 2) {
      const a = from + (px / width) * span, i0 = Math.floor((a - wave.start) / wave.step), i1 = Math.max(i0 + 1, Math.floor((a + (2 / width) * span - wave.start) / wave.step));
      let v = 0; for (let i = i0; i < i1; i++) v = Math.max(v, wave.levels[i] || 0);
      const bh = Math.max(1, (v / top) * (h - 6)); g.fillRect(px, (h - bh) / 2, 1.4, bh);
    }
  }), [wave, width, from, to]);

  useEffect(() => paint(chat.current, (g, h) => {
    if (!heat) return;
    const top = Math.max(6, ...heat.counts.filter((n) => n != null)), px = (heat.step / span) * width;
    heat.counts.forEach((v, i) => { const l = ((heat.start + i * heat.step - from) / span) * width; if (!v || l + px < 0 || l > width) return; const bh = Math.max(2, (v / top) * (h - 4)); g.fillStyle = heatColor(v / top); g.fillRect(l, h - bh, Math.max(1, px - 2), bh); });
  }), [heat, width, from, to]);

  const start = (e, kind) => { e.stopPropagation(); e.preventDefault(); box.current.setPointerCapture(e.pointerId); drag.current = { kind, grab: at(e), range }; if (kind === 'seek') onSeek(at(e)); };
  const move = (e) => {
    const v = at(e), d = drag.current;
    setHover(v);
    if (!d) return;
    if (d.kind === 'seek') return onSeek(v);
    let [a, b] = d.range;
    if (d.kind === 'in') a = Math.min(v, b - 500);
    else if (d.kind === 'out') b = Math.max(v, a + 500);
    else { const s = clamp(v - d.grab, from - a, to - b); a += s; b += s; }
    onRange([clamp(a, from, to), clamp(b, from, to)], d.kind);
  };
  const end = () => { drag.current = null; };
  const nudge = (e, i) => {
    const s = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
    if (!s) return;
    e.preventDefault(); e.stopPropagation();
    const r = [...range];
    r[i] += s * (e.shiftKey ? 1000 : 100);
    if (r[1] - r[0] >= 500) onRange([clamp(r[0], from, to), clamp(r[1], from, to)], i ? 'out' : 'in');
  };
  const [L, R] = [clamp(x(range[0]), 0, 100), clamp(x(range[1]), 0, 100)];

  return (
    <div className="lanes trimmer">
      <div className="names"><div>Stream time</div><div>Picture</div><div>Sound</div><div>Chat speed</div></div>
      <div className="plot" ref={box} onPointerDown={(e) => start(e, 'seek')} onPointerMove={move} onPointerUp={end} onPointerCancel={end} onPointerLeave={() => setHover(null)}>
        <canvas className="film" ref={film} /><canvas className="sound" ref={sound} /><canvas className="talk" ref={chat} />
        {(!wave || wave.none) && <p className="nothing sound">{wave ? 'No sound to show here' : 'Reading the sound'}</p>}
        {width > 0 && ticks(from, to, width, zero).map((t) => <i key={t} className="tk" style={{ left: `${x(t)}%` }}><span className="num">{time((t - zero) / 1000)}</span></i>)}
        {ads.map(([a, b]) => b > from && a < to && <i key={a} className="ad" style={{ left: `${clamp(x(a), 0, 100)}%`, right: `${100 - clamp(x(b), 0, 100)}%` }} title="Ad break, left out of clips" />)}
        {cuts.map((c) => c.end > from && c.at < to && <i key={c.id} className="had" style={{ left: `${clamp(x(c.at), 0, 100)}%`, right: `${100 - clamp(x(c.end), 0, 100)}%` }} title={`Already cut: ${c.label}`} />)}
        {moments.map((m) => m.at >= from && m.at <= to && <i key={m.id} className={`pin ${m.kind}`} style={{ left: `${x(m.at)}%` }} title={m.title || 'Moment'} />)}
        <i className="shade" style={{ left: 0, right: `${100 - L}%` }} /><i className="shade" style={{ left: `${R}%`, right: 0 }} />
        <div className="grip" style={{ left: `${L}%`, right: `${100 - R}%` }} onPointerDown={(e) => start(e, 'move')}>
          <b tabIndex={0} role="slider" aria-label="Clip start" aria-valuetext={label(range[0])} aria-valuenow={range[0]} onKeyDown={(e) => nudge(e, 0)} onPointerDown={(e) => start(e, 'in')}>Start</b>
          <b tabIndex={0} role="slider" aria-label="Clip end" aria-valuetext={label(range[1])} aria-valuenow={range[1]} onKeyDown={(e) => nudge(e, 1)} onPointerDown={(e) => start(e, 'out')}>End</b>
        </div>
        {now >= from && now <= to && <i className="head" style={{ left: `${x(now)}%` }} />}
        {hover != null && <span className="tip small" style={{ left: `${clamp(x(hover), 4, 96)}%` }}><b className="num">{label(hover)}</b></span>}
      </div>
    </div>
  );
}
