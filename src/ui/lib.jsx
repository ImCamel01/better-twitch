import { createContext, useContext, useEffect, useRef, useState } from 'react';

export const call = window.app.call;
export const AppCtx = createContext(null);
export const useApp = () => useContext(AppCtx);

// Subscribes to one kind of event from the engine.
export function useEvent(type, fn) {
  const ref = useRef(fn);
  ref.current = fn;
  useEffect(() => window.app.on((m) => { if (m.type === type) ref.current(m.data); }), [type]);
}

export function useKeys(fn, on = true) {
  const ref = useRef(fn);
  ref.current = fn;
  useEffect(() => {
    if (!on) return;
    const h = (e) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const typing = e.target.closest?.('input:not([type=checkbox]):not([type=range]), textarea, select, [contenteditable]');
      ref.current(e, !!typing);
    };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, [on]);
}

export function useLoad(fn, deps) {
  const [s, set] = useState({ loading: true });
  const run = useRef(0);
  const load = () => {
    const id = ++run.current;
    set((p) => ({ ...p, loading: true, error: null }));
    fn().then((data) => id === run.current && set({ data }), (e) => id === run.current && set({ error: e.message }));
  };
  useEffect(() => { load(); return () => { run.current++; }; }, deps);
  return { ...s, reload: load };
}

export const time = (s) => {
  s = Math.max(0, s);
  const h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60, x = Math.floor(s) % 60;
  return `${h ? `${h}:${String(m).padStart(2, '0')}` : m}:${String(x).padStart(2, '0')}`;
};
export const count = (n) => (n >= 1e6 ? `${(n / 1e6).toFixed(1)}M` : n >= 1000 ? `${(n / 1000).toFixed(n >= 1e4 ? 0 : 1)}K` : String(n ?? 0));
export const size = (b) => (b >= 1e9 ? `${(b / 1e9).toFixed(1)} GB` : `${Math.max(1, Math.round(b / 1e6))} MB`);
export const date = (ms) => new Date(ms).toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric', ...(new Date(ms).getFullYear() !== new Date().getFullYear() ? { year: 'numeric' } : {}) });
export const clockTime = (ms) => new Date(ms).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
export const clamp = (x, a, b) => Math.min(b, Math.max(a, x));

// Slate when chat is quiet, amber when it picks up, hot coral when it goes off.
const RAMP = [[78, 106, 128], [96, 148, 158], [240, 178, 74], [255, 106, 77]];
export function heatColor(x) {
  const t = clamp(x, 0, 1) * (RAMP.length - 1), i = Math.min(Math.floor(t), RAMP.length - 2), f = t - i;
  return `rgb(${RAMP[i].map((a, k) => Math.round(a + (RAMP[i + 1][k] - a) * f)).join(' ')})`;
}

export function Avatar({ c, s = 30 }) {
  const [bad, setBad] = useState(false);
  return c?.avatar && !bad ? <img className="avatar" src={c.avatar} width={s} height={s} alt="" onError={() => setBad(true)} />
    : <span className="avatar" style={{ width: s, height: s, fontSize: s * 0.45 }}>{(c?.name || '?')[0].toUpperCase()}</span>;
}

export function Empty({ title, children }) { return <div className="empty"><h3>{title}</h3><p>{children}</p></div>; }

// State that is still there next time, kept on this computer.
export function useStored(key, first) {
  const k = `bt.${key}`;
  const read = () => { try { return JSON.parse(localStorage.getItem(k)) ?? first; } catch { return first; } };
  const [s, set] = useState(read), was = useRef(k);
  if (was.current !== k) { was.current = k; const v = read(); set(v); }
  return [s, (v) => set((old) => { const next = typeof v === 'function' ? v(old) : v; localStorage.setItem(k, JSON.stringify(next)); return next; })];
}
