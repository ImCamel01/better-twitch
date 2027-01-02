// The Editor's Motion graphics panel. What is asked for here goes to the assistant as a message, so it shows its work and can be
// answered there. What is on the timeline already can be changed by asking, or taken off.
import { useEffect, useRef, useState } from 'react';
import { Trash2 } from 'lucide-react';
import { call, useApp, useEvent } from './lib.jsx';

const IDEAS = [
  ['Name tag', "a name tag with the streamer's name, when they first talk"], ['Intro', 'a short intro title for this clip, over its first seconds'],
  ['Counter', 'a counter that counts up to the number that is talked about, as it is said'], ['Goal bar', 'a goal bar that fills up as the goal is talked about'],
  ['List', 'a list that comes in one by one, as each point is said'], ['End title', 'an end title that asks people to follow'],
];
const MODES = [['ask', 'When I ask'], ['suggest', 'Suggest'], ['auto', 'On its own']];
const ABOUT = { ask: 'The assistant only makes one when you ask.', suggest: 'The assistant tells you when one would help, and makes it after you say yes.', auto: 'The assistant adds them while it edits, and tells you so.' };
const clock = (s) => `${Math.floor(s / 60)}:${(s % 60).toFixed(1).padStart(4, '0')}`;
const mb = (n) => `${Math.round(n / 1e6)} MB`;

export function MotionGraphics({ project, version, busy, noClip, change, onAsk }) {
  const { settings, setSettings } = useApp(), [s, setS] = useState(null), [text, setText] = useState(''), [on, setOn] = useState(null), [tool, setTool] = useState(null), [fail, setFail] = useState(null), box = useRef();
  useEffect(() => { let here = true; call('clipEditorGraphics', project).then((r) => { if (here) { setS(r); setTool(r.tool); setOn((g) => g && r.list.find((x) => x.name === g.name) || null); } }, (e) => here && setFail(e.message)); return () => { here = false; }; }, [project, version]);
  useEvent('graphics', (d) => { setFail(d.state === 'failed' ? d.error : null); if (['ready', 'none', 'failed'].includes(d.state)) call('graphicsState').then(setTool, () => {}); else setTool((t) => t && { ...t, now: d }); });
  const mode = settings?.graphicsMode || 'suggest', off = busy;
  const ask = (words) => { const m = words.trim(); if (!m || off) return; onAsk(on ? `Change the motion graphic “${on.label}” at ${clock(on.at)}: ${m}` : `Make a motion graphic: ${m}`); };
  const pick = (g) => { setOn(g); box.current?.focus(); };
  return <div className="mg">
    <section>
      <h3><label htmlFor="mg-text">{on ? `Change “${on.label}”` : 'Make a motion graphic'}</label></h3>
      <textarea id="mg-text" ref={box} value={text} maxLength={2000} placeholder={on ? 'Say what should be different' : 'Say what it should show, and when'} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); ask(text); } }} />
      <div className="mg-row">{on && <button onClick={() => setOn(null)}>Cancel</button>}<span className="sp" /><button className="as-white" disabled={off || !text.trim()} onClick={() => ask(text)}>{on ? 'Change it' : 'Make it'}</button></div>
      {!on && <div className="mg-ideas" role="group" aria-label="Ideas">{IDEAS.map(([name, about]) => <button key={name} disabled={off} title={`Makes ${about}`} onClick={() => ask(about)}>{name}</button>)}</div>}
      {noClip && <p>No clip needed. Without one, what you make is the whole video.</p>}
      {tool?.now ? <div className="mg-row"><p role="status">{tool.now.state === 'download' ? `Downloading the tool that draws them, ${Math.round(tool.now.percent || 0)}%` : 'Setting it up'}</p><span className="sp" /><button onClick={() => call('graphicsStop')}>Stop</button></div>
        : tool && !tool.ready && <div className="mg-row"><p>The first one downloads the tool that draws them, {mb(tool.size)}, one time only.</p><span className="sp" /><button onClick={() => call('graphicsInstall').catch((e) => setFail(e.message))}>Download now</button></div>}
      {fail && <p className="bad" role="alert">{fail}</p>}
    </section>
    {s?.list.length > 0 && <section>
      <h3>In this video</h3>
      <ul>{s.list.map((g) => <li key={g.name}><span>{g.label}</span><em>{clock(g.at)}</em><button disabled={busy} aria-label={`Change ${g.label}`} onClick={() => pick(g)}>Change</button><button disabled={busy} aria-label={`Take off ${g.label}`} title="Take it off the timeline" onClick={() => change('Taking it off', [{ type: 'graphic', name: g.name, remove: true }])}><Trash2 size={14} /></button></li>)}</ul>
    </section>}
    <section>
      <h3 id="mg-mode">When the assistant makes them</h3>
      <div className="seg" role="group" aria-labelledby="mg-mode">{MODES.map(([k, l]) => <button key={k} aria-pressed={mode === k} onClick={() => setSettings({ graphicsMode: k })}>{l}</button>)}</div>
      <p>{ABOUT[mode]}</p>
    </section>
  </div>;
}
