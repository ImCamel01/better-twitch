// "Moments you missed" on the Browse pages: the best three the moment finder caught and nobody has looked at yet.
import { useEffect, useState } from 'react';
import { Play } from 'lucide-react';
import { ago } from './home.jsx';
import { call, useApp, useEvent } from './lib.jsx';

export function useMissed() {
  const { space, settings } = useApp(), kick = space === 'kick', [got, setGot] = useState({ list: [], all: 0, curves: {} });
  const load = () => (settings.homeMissed ? call('finds', { state: 'new', sort: 'best' }).then(async (l) => {
    const mine = l.filter((f) => f.login.startsWith('kick~') === kick && f.hasVideo), list = mine.slice(0, 3).sort((a, b) => b.at - a.at);
    setGot({ list, all: mine.length, curves: await call('findCurves', list.map((f) => f.id)).catch(() => ({})) });
  }, () => {}) : setGot({ list: [], all: 0, curves: {} }));
  useEffect(() => { load(); }, [kick, settings.homeMissed]);
  useEvent('find', load);
  return got;
}

export function Missed({ got }) {
  const { base, go } = useApp();
  return <section className="missed"><header><h2 className="grow">Moments you missed</h2><button className="ghost dim" onClick={() => go({ view: 'radar' })}>See all {got.all}</button></header>
    {got.list.map((f) => { const bars = got.curves[f.id] || [], top = Math.max(1, ...bars), len = f.duration * 1000, pct = (t) => Math.min(100, Math.max(0, ((t - f.videoStart) / len) * 100)), a = pct(f.start), b = pct(f.end);
      return <button key={f.id} className="miss" onClick={() => go({ view: 'radar', find: f.id })}><span className="shot" style={{ backgroundImage: `url("${base}/thumb/m-${f.id}")` }}><i><Play size={14} fill="currentColor" /></i></span>
        <span className="grow"><strong>{f.title}</strong><span className="dim">{f.name}, {ago(f.at)}</span><span className="miss-bars" title="Chat in this video. Gold is the part worth clipping.">{bars.map((n, i) => <b key={i} style={{ height: `${Math.max(12, (n / top) * 100)}%` }} />)}<u style={{ left: `${a}%`, width: `${Math.max(4, b - a)}%` }} /></span></span></button>; })}
  </section>;
}
