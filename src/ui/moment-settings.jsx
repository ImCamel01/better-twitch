import { useEffect, useState } from 'react';
import PREFS from '../main/prefs-moments.js';
import { useApp } from './lib.jsx';

// A text box that saves when you leave it.
function Box({ p, value, save }) {
  const [text, setText] = useState(value);
  useEffect(() => setText(value), [value]);
  return <input value={text} type={p.type === 'number' ? 'number' : 'text'} min={p.min} max={p.max} onChange={(e) => setText(e.target.value)} onBlur={() => String(text) !== String(value) && save(p.type === 'number' ? Math.min(p.max, Math.max(p.min, Math.round(Number(text) || 0))) : text)} onKeyDown={(e) => e.key === 'Enter' && e.target.blur()} />;
}

function Pref({ p }) {
  const { settings, setSettings } = useApp(), v = settings[p.id], save = (x) => setSettings({ [p.id]: x });
  if (p.when && !p.when(settings)) return null;
  const options = p.type === 'choice' && !p.options.some(([o]) => o === v) ? [...p.options, [v, `${v} ${p.other?.unit || ''}`]] : p.options;
  return (
    <div className="opt">
      {p.type === 'switch' ? <label className="check"><input type="checkbox" checked={v} onChange={(e) => save(e.target.checked)} />{p.name}</label>
        : p.type === 'rows' ? <><span>{p.name}</span><div className="chips">{p.options.map(([k, l]) => <button key={k} type="button" aria-pressed={!v.includes(k)} className={v.includes(k) ? '' : 'on'} onClick={() => save(v.includes(k) ? v.filter((x) => x !== k) : [...v, k])}>{l}</button>)}</div></>
        : p.type === 'text' ? <label className="words"><span>{p.name}</span><Box p={p} value={v} save={save} /></label>
        : <label className="field"><span>{p.name}{p.zero ? ` (${p.unit}, 0 is ${p.zero.toLowerCase()})` : ''}</span>{p.type === 'number' ? <Box p={p} value={v} save={save} /> : <select value={String(v)} onChange={(e) => save(options.find(([o]) => String(o) === e.target.value)[0])}>{options.map(([o, l]) => <option key={o} value={String(o)}>{l}</option>)}</select>}</label>}
      {p.help && <p className="dim">{p.help}</p>}
    </div>
  );
}

// The same settings as the Moment finder part of the Settings page, right where they're needed.
export function MomentSettings() {
  const [more, setMore] = useState(false);
  return <div className="mf-settings"><div className="opts">{PREFS.filter((p) => more || !p.advanced).map((p) => <Pref key={p.id} p={p} />)}</div><button className="ghost" onClick={() => setMore(!more)}>{more ? 'Fewer options' : 'More options'}</button></div>;
}
