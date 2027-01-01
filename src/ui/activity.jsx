// The labeled activity view under the player: one named row per signal, all on the same clock.
// Rows come from the engine's `activity` call and are drawn by their `draw` kind, so a new signal shows up here by itself.
import { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, ChevronUp, Info, ZoomIn, ZoomOut, SlidersHorizontal } from 'lucide-react';
import { call, clamp, count, heatColor, time, useApp, useStored } from './lib.jsx';

// Checked for colour blindness on the row background. Every row is also named, so colour never has to carry it alone.
const COLORS = { funny: '#ff9f5a', hype: '#ff6f9c', shock: '#5cc8f2', viewers: '#d3d2d8', chatters: '#46c7a8', messages: '#a58bff', loudness: '#8fce6a', subs: '#d0a27c', clips: '#e6e4e1', raids: '#e6e4e1', spikes: '#ff5b4d', cuts: '#ffc53d' };
const SPARE = ['#7a86f0', '#2aa37f', '#a06ee0', '#d18a1e', '#2f9bd0', '#d65d8c'];
const colorOf = (r, i) => COLORS[r.id] || (r.draw === 'spans' ? '#8596a2' : SPARE[i % SPARE.length]);
const TALL = { spikes: 62, area: 28, bars: 28, dots: 22, spans: 22, cuts: 22 };
const RULER = 24;

// again: asks anew when this changes, for a past stream that was already read to the end.
export function useActivity(target, on, again) {
  const [data, setData] = useState(null), key = JSON.stringify(target);
  useEffect(() => {
    setData(null);
    if (!on) return;
    let live = true, t;
    const load = async () => {
      const r = await call('activity', target).catch(() => null);
      if (!live) return;
      if (r) setData(r);
      if (!(r?.done && target.vod)) t = setTimeout(load, 2000);
    };
    load();
    return () => { live = false; clearTimeout(t); };
  }, [key, on, again]);
  return data;
}

// The largest value in [a, b). null: not read yet.
function peek(r, a, b) {
  const i0 = Math.max(0, Math.floor((a - r.start) / r.step)), i1 = Math.max(i0, Math.ceil((b - r.start) / r.step) - 1);
  let v = null;
  for (let i = i0; i <= i1 && i < r.counts.length; i++) if (r.counts[i] != null && r.read?.[i] !== false) v = Math.max(v ?? 0, r.counts[i]);
  return v;
}

function draw(g, rows, w, from, to) {
  const span = to - from, x = (v) => ((v - from) / span) * w;
  let y = RULER;
  for (const r of rows) {
    const h = r.h, pad = 4, base = y + h - pad, room = h - pad * 2 - (r.draw === 'spikes' ? 18 : 0);
    g.strokeStyle = '#2f2f34'; g.lineWidth = 1; g.beginPath(); g.moveTo(0, y + 0.5); g.lineTo(w, y + 0.5); g.stroke();
    if (r.counts?.length) {
      const top = r.top || Math.max(1, ...r.counts.filter((n) => n != null)), px = (r.step / span) * w, size = r.draw === 'bars' ? Math.max(3, px) : Math.max(2, Math.min(px, 6));
      const bins = [];
      // Bins stay put on the clock, so a live view slides instead of shimmering.
      const ms = (size / w) * span;
      for (let t = Math.floor(from / ms) * ms; t < to; t += ms) bins.push([x(t), peek(r, t, t + ms)]);
      const yOf = (v) => base - Math.min(1, v / top) * room;
      if (r.draw === 'bars') {
        g.fillStyle = r.color;
        for (const [bx, v] of bins) if (v) { const bh = Math.max(2, base - yOf(v)); g.fillRect(bx, base - bh, Math.max(1, size - 1), bh); }
      } else {
        const parts = []; let part = null;
        for (const [bx, v] of bins) { if (v == null) { part = null; continue; } if (!part) parts.push(part = []); part.push([bx + size / 2, yOf(v), v]); }
        for (const p of parts) {
          if (r.draw === 'spikes') for (let i = 0; i < p.length; i++) {
            const over = p[i][2] >= (r.line ?? Infinity);
            g.fillStyle = over ? heatColor(0.45 + 0.55 * Math.min(1, p[i][2] / top)) : '#3a3a40';
            g.fillRect(p[i][0] - size / 2, p[i][1], size + 0.5, base - p[i][1]);
          } else { g.fillStyle = r.color; g.globalAlpha = 0.22; g.beginPath(); g.moveTo(p[0][0], base); p.forEach(([a, b]) => g.lineTo(a, b)); g.lineTo(p.at(-1)[0], base); g.fill(); g.globalAlpha = 1; }
          g.strokeStyle = r.draw === 'spikes' ? '#e8edf0' : r.color; g.lineWidth = r.draw === 'spikes' ? 1.25 : 1.75; g.lineJoin = 'round';
          g.beginPath(); p.forEach(([a, b], i) => (i ? g.lineTo(a, b) : g.moveTo(a, b))); g.stroke();
        }
        if (r.draw === 'spikes' && r.line) { g.strokeStyle = '#8d8c94'; g.lineWidth = 1; g.setLineDash([4, 4]); g.beginPath(); g.moveTo(0, yOf(r.line)); g.lineTo(w, yOf(r.line)); g.stroke(); g.setLineDash([]); }
      }
    } else if (r.draw === 'dots') {
      for (const d of r.items) { const cx = x(d.at); if (cx < -8 || cx > w + 8) continue; g.fillStyle = r.color; g.globalAlpha = 0.5 + 0.5 * (d.size ?? 1); g.beginPath(); g.arc(cx, y + h / 2, 2.5 + 3 * (d.size ?? 0.5), 0, 7); g.fill(); g.globalAlpha = 1; }
    } else if (r.draw === 'spans' || r.draw === 'cuts') {
      g.font = '12px "Mona Sans Variable", sans-serif'; g.textBaseline = 'middle';
      for (const s of r.items) {
        if (s.mark) { const cx = x(s.at); g.fillStyle = r.color; g.beginPath(); g.moveTo(cx, y + 5); g.lineTo(cx + 5, y + h / 2); g.lineTo(cx, y + h - 5); g.lineTo(cx - 5, y + h / 2); g.fill(); continue; }
        const a = Math.max(0, x(s.at)), b = Math.min(w, x(s.end ?? to)), bw = Math.max(3, b - a - 1);
        if (b < 0 || a > w) continue;
        const text = r.id === 'category';
        if (s.draft) { g.strokeStyle = r.color; g.lineWidth = 1.5; g.setLineDash([3, 2]); g.strokeRect(a + 1, y + 5, Math.max(3, bw - 2), h - 10); g.setLineDash([]); }
        else { g.fillStyle = r.draw === 'cuts' ? r.color : text ? '#3a3a40' : r.id === 'muted' ? '#b3432f' : '#66656d'; g.fillRect(a, y + 4, bw, h - 8); }
        if (text && bw > 34) { g.save(); g.beginPath(); g.rect(a, y, bw - 4, h); g.clip(); g.fillStyle = '#e8edf0'; g.fillText(s.label, a + 7, y + h / 2 + 0.5); g.restore(); }
      }
    }
    y += h;
  }
}

const STEPS = [5, 10, 15, 30, 60, 120, 300, 600, 900, 1800, 3600, 7200].map((s) => s * 1000);
export function ticks(from, to, width, zero, gap = 90) {
  const step = STEPS.find((s) => (s / (to - from)) * width >= gap) || STEPS.at(-1), out = [];
  for (let t = zero + Math.ceil((from - zero) / step) * step; t < to; t += step) out.push(t);
  return out;
}

export function useWidth() {
  const box = useRef(), [width, setWidth] = useState(0);
  useEffect(() => { const o = new ResizeObserver(([e]) => setWidth(Math.round(e.contentRect.width))); o.observe(box.current); return () => o.disconnect(); }, []);
  return [box, width];
}

// from, to, now, range: the player's own units (ms). zero: where the clock reads 0:00.
export function Activity({ rows: given, from, to, now, zero, range, label, frames, live, mini, picked, pending, onSeek, onSelect, onPick, onClip }) {
  const { settings, setSettings } = useApp(), hidden = settings.hiddenRows, setHidden = (hiddenRows) => setSettings({ hiddenRows });
  const [small, setSmall] = useStored('activity.small', false), [picking, setPicking] = useState(false);
  useEffect(() => { if (!picking) return; const away = (e) => { if (!e.target.closest?.('.rowpick')) setPicking(false); }; document.addEventListener('pointerdown', away); return () => document.removeEventListener('pointerdown', away); }, [picking]);
  const [box, width] = useWidth(), canvas = useRef(), still = useRef(), drag = useRef(null);
  const [zoom, setZoom] = useState(null), [hover, setHover] = useState(null), [sweep, setSweep] = useState(null), [seen, setSeen] = useState(false);
  const full = [from, to];
  if (zoom) { const size = Math.min(zoom[1] - zoom[0], to - from), a = clamp(zoom[0], from, to - size); from = a; to = a + size; }
  const span = Math.max(1, to - from), x = (v) => ((v - from) / span) * 100;
  const all = useMemo(() => given.map((r, i) => ({ ...r, color: colorOf(r, i), h: TALL[r.draw] || 24 })), [given]);
  const rows = all.filter((r) => (mini || small ? r.draw === 'spikes' : !hidden.includes(r.id)));
  const height = RULER + rows.reduce((n, r) => n + r.h, 0);

  useEffect(() => {
    const c = canvas.current;
    if (!c || !width) return;
    const dpr = devicePixelRatio || 1;
    c.width = width * dpr; c.height = height * dpr;
    const g = c.getContext('2d');
    g.scale(dpr, dpr);
    draw(g, rows, width, from, to);
  }, [given, hidden, small, mini, width, height, from, to]);

  // Keep the playhead in view while it plays past the edge of a zoomed-in view.
  const before = useRef(now);
  useEffect(() => { if (zoom && now > to && before.current <= to) setZoom([now - span * 0.1, now + span * 0.9]); before.current = now; }, [now]);

  const scale = (f, around = clamp(now, from, to)) => {
    const next = Math.max(30000, span * f);
    if (next >= (full[1] - full[0]) * 0.99) return setZoom(null);
    const a = around - ((around - from) / span) * next;
    setZoom([a, a + next]);
  };
  const at = (e) => { const r = box.current.getBoundingClientRect(); return from + clamp((e.clientX - r.left) / r.width, 0, 1) * span; };
  // Pinch or hold Control to zoom, sideways to move along. Plain scrolling still scrolls the page.
  const wheel = useRef();
  wheel.current = (e) => {
    if (e.ctrlKey || e.metaKey) { e.preventDefault(); scale(Math.exp(e.deltaY * 0.01), at(e)); } else if (zoom && (e.shiftKey || Math.abs(e.deltaX) > Math.abs(e.deltaY))) { e.preventDefault(); const s = ((e.deltaX || e.deltaY) / width) * span; setZoom([from + s, to + s]); }
  };
  useEffect(() => { const el = box.current, h = (e) => wheel.current(e); el.addEventListener('wheel', h, { passive: false }); return () => el.removeEventListener('wheel', h); }, []);

  const down = (e) => {
    if (e.button) return;
    box.current.setPointerCapture(e.pointerId);
    const ruler = e.clientY - box.current.getBoundingClientRect().top < RULER;
    drag.current = { x: e.clientX, v: at(e), ruler };
    if (ruler) onSeek(at(e));
  };
  const move = (e) => {
    const v = at(e), top = e.clientY - box.current.getBoundingClientRect().top, d = drag.current;
    setHover({ v, top });
    if (!d) return;
    if (d.ruler) return onSeek(v);
    if (d.on || Math.abs(e.clientX - d.x) > 5) { d.on = true; setSweep([Math.min(d.v, v), Math.max(d.v, v)]); }
  };
  const up = (e) => {
    const d = drag.current;
    drag.current = null; setSweep(null);
    if (!d || d.ruler) return;
    const v = at(e);
    if (d.on) { if (Math.abs(v - d.v) >= 500) onSelect([Math.min(d.v, v), Math.max(d.v, v)]); } else onSeek(v);
  };

  const spot = hover == null ? null : Math.round(hover.v / 2000) * 2000;
  useEffect(() => {
    if (spot == null || !frames) return setSeen(false);
    let on = true;
    const t = setTimeout(() => frames.near(clamp(spot, full[0], full[1]), true).then((f) => { if (on && f && still.current) { still.current.getContext('2d').drawImage(f, 0, 0, 192, 108); setSeen(true); } }), live ? 60 : 180);
    return () => { on = false; clearTimeout(t); };
  }, [spot, frames]);

  // Fixed, so the edge of the scrolling area can't cut it off.
  const tipAt = () => { const r = box.current.getBoundingClientRect(); return { left: clamp(r.left + (x(hover.v) / 100) * r.width, 110, innerWidth - 110), top: r.top - 6 }; };

  // What the pointer is on, in words.
  let on = null, y = RULER;
  if (hover) for (const r of rows) {
    if (hover.top >= y && hover.top < y + r.h) {
      const near = (span / Math.max(1, width)) * 7;
      if (r.items && r.draw !== 'spikes') { const s = r.items.find((s) => (s.end && !s.mark ? hover.v >= s.at - near && hover.v <= s.end + near : Math.abs(s.at - hover.v) <= near)); if (s) on = s.label || r.label; }
      else on = `${r.label}: ${say(r, hover.v)}`;
    }
    y += r.h;
  }
  const spikes = rows.find((r) => r.draw === 'spikes');
  const badges = [];
  for (const m of [...(spikes?.items || [])].sort((a, b) => a.rank - b.rank)) { const px = (x(m.at) / 100) * width; if (px >= 0 && px <= width && !badges.some((b) => Math.abs(b.px - px) < 24)) badges.push({ m, px }); }

  return (
    <section className={`activity ${mini ? 'mini' : ''}`} aria-label="Activity timeline">
      {!mini && <header>
        <span className="grow" />
        {!small && <div className="rowpick"><button className="tiny" aria-expanded={picking} onClick={() => setPicking(!picking)}><SlidersHorizontal size={15} />Rows</button>{picking && <div className="chips" role="group" aria-label="Rows to show">{all.filter((r) => r.draw !== 'spikes').map((r) => (
          <button key={r.id} aria-pressed={!hidden.includes(r.id)} title={r.help} onClick={() => setHidden(hidden.includes(r.id) ? hidden.filter((h) => h !== r.id) : [...hidden, r.id])}><i style={{ background: r.color }} />{r.label}</button>))}</div>}</div>}
        <button className="tiny" onClick={() => scale(1.8)} disabled={!zoom} title="Or pinch, or hold Control and scroll"><ZoomOut size={15} /><span>Zoom out</span></button>
        <button className="tiny" onClick={() => scale(0.5)} title="Or pinch, or hold Control and scroll"><ZoomIn size={15} /><span>Zoom in</span></button>
        {zoom && <button className="tiny" onClick={() => setZoom(null)}>Whole {live ? 'recording' : 'stream'}</button>}
        <button className="tiny" data-rows onClick={() => setSmall(!small)}>{small ? <ChevronDown size={15} /> : <ChevronUp size={15} />}{small ? 'Show all rows' : 'Spikes only'}</button>
      </header>}
      <div className="lanes" style={{ height }}>
        <div className="names">
          <div style={{ height: RULER }}>Stream time</div>
          {rows.map((r) => <div key={r.id} style={{ height: r.h }} title={r.help}><i style={{ background: r.color }} /><span>{r.label}</span>{hover && r.counts ? <b className="num">{say(r, hover.v)}</b> : r.help && <Info size={12} />}</div>)}
        </div>
        <div className="plot" ref={box} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={() => { drag.current = null; setSweep(null); }} onPointerLeave={() => setHover(null)}>
          <canvas ref={canvas} style={{ height }} />
          {width > 0 && ticks(from, to, width, zero).map((t) => <i key={t} className="tk" style={{ left: `${x(t)}%` }}><span className="num">{time((t - zero) / 1000)}</span></i>)}
          {!spikes?.items?.length && spikes && <p className="nothing">{pending || 'No spikes yet. They get numbered here when chat goes off, biggest first.'}</p>}
          <i className="ahead" style={{ left: `${clamp(x(now), 0, 100)}%` }} />
          {[[range, 'range'], [sweep, 'range sweep']].map(([r, c]) => r && r[1] > from && r[0] < to && <i key={c} className={c} style={{ left: `${clamp(x(r[0]), 0, 100)}%`, right: `${100 - clamp(x(r[1]), 0, 100)}%` }}>{c !== 'range' && <span className="num">{((r[1] - r[0]) / 1000).toFixed(1)}s</span>}</i>)}
          {badges.map(({ m, px }) => <button key={m.id} className={`spike ${picked === m.id ? 'on' : ''} ${m.live ? 'live' : ''}`} style={{ left: px, top: RULER + 3 }} onPointerDown={(e) => e.stopPropagation()} onClick={() => onPick(m)} onDoubleClick={() => onClip(m)}
            aria-label={`Spike ${m.rank}, ${m.title || 'chat went off'}`} title={`Spike ${m.rank}: ${m.title || 'Chat went off'}\nClick to watch it, double-click to trim it`}>{m.rank}</button>)}
          {now >= from && now <= to && <i className="head" style={{ left: `${x(now)}%` }} />}
          {hover && <i className="cross" style={{ left: `${x(hover.v)}%` }} />}
          {hover && <div className="tip" style={tipAt()}><canvas ref={still} width="192" height="108" hidden={!seen} /><b className="num">{label(hover.v)}</b>{on && <span>{on}</span>}</div>}
        </div>
      </div>
      {!mini && settings.showHints && <p className="hint"><b>Click</b> anywhere to jump there. <b>Drag</b> across the rows to cut that part.{badges.length > 0 && <> The <span className="num1">numbers</span> are the biggest spikes in chat, 1 is the biggest. Double-click one to clip it.</>}</p>}
    </section>
  );
}

function say(r, v) {
  const n = peek(r, v, v + 1);
  if (n == null) return 'not read yet';
  const round = n >= 1000 ? count(n) : Math.round(n * 10) / 10;
  return `${round}${r.unit ? ` ${r.unit}` : ''}`;
}
