// Everything about cutting, beside the video: one-press clips, marking a cut by hand, the details of the cut being trimmed, and every cut from this stream.
import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowRightFromLine, ArrowRightToLine, Bookmark, Camera, Clapperboard, ExternalLink, ListPlus, RotateCcw, Scissors, Smartphone, Trash2, X } from 'lucide-react';
import { STATUS } from '../main/library-query.js';
import { call, time, useApp, useEvent, useStored } from './lib.jsx';
import { Key } from './keys.jsx';

export const hasCapCut = window.app.platform === 'darwin'; // the project format is only known for Macs
export const secs = (n) => (n < 60 || n % 60 ? `${n}s` : `${n / 60}m`);

// The cuts of one stream: clips already saved, and drafts waiting in the queue.
export function useCuts(key) {
  const [saved, setSaved] = useState([]), [drafts, setDrafts] = useStored(`cuts.${key || 'none'}`, []);
  const load = () => (key ? call('clipList', { stream: key }).then(setSaved, () => {}) : setSaved([]));
  useEffect(() => { load(); }, [key]);
  useEvent('library', load);
  return { saved, drafts, setDrafts };
}
export const spanOf = (c) => [c.start_ms ?? 0, (c.start_ms ?? 0) + c.duration * 1000];
// Same moment = same clip: sharing half of the shorter one makes it another cut of the same thing.
export const sameMoment = (a, b) => Math.min(a[1], b[1]) - Math.max(a[0], b[0]) >= Math.min(a[1] - a[0], b[1] - b[0]) / 2;

function Quick({ marking, now, onClipLast, onSaveLast, onIn, onOut, onUnmark, onReplay, onMark, onStill, ready, live }) {
  const { settings } = useApp();
  return <>
    <button className="primary grand" disabled={!ready} onClick={onClipLast} data-tour="clip"><Scissors size={17} />Clip last {settings.quickSeconds < 60 ? `${settings.quickSeconds} seconds` : secs(settings.quickSeconds)}<Key id="clip" /></button>{settings.showHints && <p className="dim under">Opens trim, so you can fix the start and end.</p>}
    <section data-tour="lengths"><h3>Save without trimming</h3>
      <div className="lengths">{settings.clipLengths.slice(0, 6).map((n, i) => <button key={i} disabled={!ready} onClick={() => onSaveLast(n)} title={`Save the last ${n} seconds`}><b>{secs(n)}</b><Key id={`len${i}`} /></button>)}</div></section>
    <section data-tour="hand"><h3>{marking == null ? 'Pick it yourself' : 'Your cut is running'}</h3>
      {marking == null ? <div className="pair"><button disabled={!ready} onClick={onIn}><ArrowRightFromLine size={15} />Start here<Key id="in" /></button><button disabled={!ready} onClick={onOut}><ArrowRightToLine size={15} />End here<Key id="out" /></button></div>
        : <div className="pair running"><span className="num">{time(Math.max(0, now - marking) / 1000)}</span><button className="primary" onClick={onOut}>End cut here<Key id="out" /></button><button className="icon ghost" onClick={onUnmark} aria-label="Forget this start" title="Forget this start"><X size={16} /></button></div>}</section>
    <section data-tour="trio"><div className="trio">
      <button disabled={!ready} onClick={onReplay} title={`Watch the last ${settings.replaySeconds} seconds again${live ? ' while the stream carries on' : ''}`}><RotateCcw size={16} />Instant replay<Key id="replay" /></button>
      <button disabled={!ready} onClick={onMark} title="Drops a mark to come back to"><Bookmark size={16} />Mark this moment<Key id="mark" /></button>
      <button disabled={!ready} onClick={onStill} title="Saves the frame on screen as a picture, for thumbnails"><Camera size={16} />Save a picture<Key id="still" /></button>
    </div></section>
  </>;
}

function Edge({ name, value, onNudge }) {
  const n = useApp().settings.nudgeSeconds, unit = n === 1 ? '1 second' : `${n} seconds`;
  return <div className="edgerow"><h4>{name}</h4><div>
    <button onClick={() => onNudge(-n * 1000)} aria-label={`${name} ${unit} earlier`}>-{n}s</button><button onClick={() => onNudge('back')} aria-label={`${name} 1 frame earlier`}>-1 frame</button>
    <b className="num">{value}</b>
    <button onClick={() => onNudge('ahead')} aria-label={`${name} 1 frame later`}>+1 frame</button><button onClick={() => onNudge(n * 1000)} aria-label={`${name} ${unit} later`}>+{n}s</button></div></div>;
}

function Details({ range, cut, setCut, label, repeat, onNudge, onLength, onSave, onQueue, onClose, frame }) {
  const { settings, setSettings } = useApp();
  const [known, setKnown] = useState([]), [tag, setTag] = useState('');
  useEffect(() => { call('facets').then((f) => setKnown(f.tags.map((t) => t.tag).slice(0, 8)), () => {}); }, []);
  const length = (range[1] - range[0]) / 1000, fine = (v) => `${label(v)}.${Math.floor((v % 1000) / 100)}`;
  const add = (t) => { t = t.trim().replace(/^#/, '').toLowerCase(); if (t && !cut.tags.includes(t)) setCut({ tags: [...cut.tags, t] }); setTag(''); };
  return <div className="details">
    <header><h3>{cut.recut ? 'Trim a saved clip' : 'New clip'}</h3><b className="len num">{length.toFixed(1)}s</b><span className="grow" /><button className="ghost" onClick={onClose}><X size={16} />Close</button></header>
    {repeat && settings.warnRepeat ? <p className="say">You already have a cut of this moment: "{repeat}". Campaigns count both as the same clip.</p> : length < settings.warnShort ? <p className="say dim">Under {settings.warnShort} seconds. Some campaigns only take longer clips.</p> : null}
    <h3>1. Pick the start and end</h3>
    <div className="lengths five" role="group" aria-label="Length, counted from the start">{settings.clipLengths.slice(0, 5).map((n) => <button key={n} aria-pressed={Math.abs(length - n) < 0.05} onClick={() => onLength(n)} title={`Make it ${n} seconds long, counted from the start`}>{secs(n)}</button>)}</div>
    <Edge name="Start" value={fine(range[0])} onNudge={(d) => onNudge(0, d === 'back' ? -frame : d === 'ahead' ? frame : d)} />
    <Edge name="End" value={fine(range[1])} onNudge={(d) => onNudge(1, d === 'back' ? -frame : d === 'ahead' ? frame : d)} />
    <h3>2. Name it <span className="dim">(optional)</span></h3>
    <label className="line"><h4>Name</h4><input value={cut.title} onChange={(e) => setCut({ title: e.target.value })} placeholder="Named by time if left empty" aria-label="Clip name" maxLength={100} /></label>
    <label className="line"><h4>Hook</h4><input value={cut.hook} onChange={(e) => setCut({ hook: e.target.value })} placeholder="First words people see" aria-label="Hook" maxLength={200} /></label>
    <div className="line"><h4>Tags</h4><div className="tagbox">{cut.tags.map((t) => <button key={t} className="on" onClick={() => setCut({ tags: cut.tags.filter((x) => x !== t) })} aria-label={`Remove tag ${t}`}>#{t}<X size={12} /></button>)}
      <input value={tag} onChange={(e) => setTag(e.target.value)} onKeyDown={(e) => { if (e.key === ',' || (e.key === 'Enter' && tag.trim())) { e.preventDefault(); e.stopPropagation(); add(tag); } }} onBlur={() => add(tag)} placeholder="Add a tag" aria-label="Add a tag" />
      {known.filter((t) => !cut.tags.includes(t)).slice(0, 5).map((t) => <button key={t} onClick={() => add(t)} aria-label={`Add tag ${t}`}>{t}</button>)}</div></div>
    <label className="check" title="On: starts and ends on the exact frames you picked, re-encoded. Off: original quality, can start up to a second or two early."><input type="checkbox" checked={settings.exact} onChange={(e) => setSettings({ exact: e.target.checked })} />Cut on exact frames (slower)</label>
    <div className="saves"><button className="primary grand" onClick={() => onSave()}><Scissors size={17} />{cut.recut ? 'Save over the old clip' : 'Save clip'}<Key id="save" /></button></div>
    <h3>Or save it and carry on</h3>
    <div className="also">
      {hasCapCut && <button onClick={() => onSave('capcut')}><ExternalLink size={16} />Save and open in CapCut<Key id="capcut" /></button>}
      <button onClick={() => onSave('vertical')}><Smartphone size={16} />Save and make it vertical<Key id="vertical" /></button>
      {!cut.recut && <button onClick={onQueue}><ListPlus size={16} />Keep it for later<Key id="queue" /></button>}
    </div>
  </div>;
}

function Name({ value, onChange }) {
  const [text, setText] = useState(null);
  return text == null ? <button className="plain name" title="Click to rename" onClick={() => setText(value)}>{value}</button>
    : <input autoFocus value={text} aria-label="Clip name" onFocus={(e) => e.target.select()} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === 'Escape') { if (e.key === 'Escape') e.target.value = value; e.stopPropagation(); e.target.blur(); } }} onBlur={(e) => { const v = e.target.value.trim(); if (v && v !== value) onChange(v); setText(null); }} />;
}

export function Still({ frames, at, className }) {
  const c = useRef();
  useEffect(() => {
    let on = true, tries = 0, t;
    const draw = () => frames?.near(at).then((f) => { if (!on) return; if (f && c.current) c.current.getContext('2d').drawImage(f, 0, 0, 192, 108); else if (++tries < 6) t = setTimeout(draw, 1500 * tries); });
    t = setTimeout(draw, 100);
    return () => { on = false; clearTimeout(t); };
  }, [frames, Math.round(at / 2000)]);
  return <canvas ref={c} width="192" height="108" className={className} />;
}

function Cuts({ saved, drafts, saving, frames, label, bounds, onEdit, onDrop, onSaveAll, onRename, onRecut }) {
  const { base, go, toast } = useApp(), [sure, setSure] = useState(null);
  const capcut = (id) => call('sendToCapCut', [id]).then((n) => toast({ text: `Made the CapCut project "${n}". Click it on CapCut's home screen.` }), (e) => toast({ text: e.message, bad: true }));
  const total = drafts.length + saved.length;
  return <section className="mycuts">
    <header><h3>From this stream</h3>{drafts.length > 0 && <button className="tiny lit" disabled={!!saving} onClick={onSaveAll}>Save {drafts.length === 1 ? 'the one' : `all ${drafts.length}`} kept for later</button>}</header>
    {!total && !saving && <p className="dim">Nothing clipped from this stream yet. Press "Make a clip" above, then use one of the buttons there. Every clip lands here and in your Library.</p>}
    <ul>
      {saving > 0 && <li className="busy"><div className="pic" /><div><b>Saving {saving === 1 ? 'a clip' : `${saving} clips`}</b><small>This takes a few seconds</small></div></li>}
      {drafts.map((d) => <li key={d.id} className="draft"><Still frames={frames} at={(d.start + d.end) / 2} className="pic" /><div>
        <Name value={d.title || `Cut at ${label(d.start)}`} onChange={(title) => onRename(d, title)} />
        <small className="num">Kept for later, not saved yet, {((d.end - d.start) / 1000).toFixed(0)}s</small>
        <p><button onClick={() => onEdit(d)}>Trim</button><button onClick={() => onDrop(d)}>Remove</button></p></div></li>)}
      {saved.map((c) => <li key={c.id} draggable onDragStart={(e) => { e.preventDefault(); window.app.drag([c.id]); }} title="Drag this into your editor">
        <button className="pic" style={{ backgroundImage: `url(${base}/thumb/${c.id})` }} onClick={() => go({ view: 'library', clip: c.id })} aria-label={`Open ${c.title} in the library`}><span className="dur num">{time(c.duration)}</span></button>
        <div><Name value={c.title} onChange={(title) => call('clipUpdate', [c.id], { title }).catch((e) => toast({ text: e.message, bad: true }))} />
          <small>{STATUS[c.status]}{c.tags.length > 0 && `, ${c.tags.map((t) => `#${t}`).join(' ')}`}</small>
          {sure === c.id ? <p>Move it to the trash?<button className="danger" onClick={() => { setSure(null); call('clipDelete', [c.id]).catch((e) => toast({ text: e.message, bad: true })); }}>Delete</button><button onClick={() => setSure(null)}>Keep</button></p>
            : <p>{c.start_ms != null && c.start_ms + c.duration * 1000 > (bounds?.[0] ?? Infinity) && <button onClick={() => onRecut(c)} title="Change where it starts and ends, or make it longer">Trim</button>}
              {hasCapCut && <button onClick={() => capcut(c.id)} title="Makes a CapCut project with this clip">CapCut</button>}
              <button onClick={() => go({ view: 'editor', clips: [c.id] })}>Edit</button>
              <button onClick={() => go({ view: 'short', clip: c.id })} title="For TikTok, Reels and Shorts">Make vertical</button>
              <button className="icon" onClick={() => go({ view: 'library', clip: c.id })} aria-label="Open in the library" title="Open in the library"><ExternalLink size={13} /></button>
              <button className="icon" onClick={() => setSure(c.id)} aria-label="Delete" title="Delete"><Trash2 size={13} /></button></p>}</div></li>)}
    </ul>
  </section>;
}

export function ClipPanel({ range, cuts, cut, ...p }) {
  const [tab, setTab] = useState('make'), n = cuts.saved.length + cuts.drafts.length;
  const repeat = useMemo(() => range && cuts.saved.find((c) => c.id !== cut.recut && c.start_ms != null && sameMoment(range, spanOf(c)))?.title, [range, cuts.saved, cut.recut]);
  if (range) return <aside className="clips" aria-label="Clipping"><Details {...p} range={range} cut={cut} repeat={repeat} /></aside>;
  return <aside className="clips" aria-label="Clipping">
    <nav className="tabs"><button aria-pressed={tab === 'make'} onClick={() => setTab('make')}><Scissors size={16} />Make a clip</button><button aria-pressed={tab === 'mine'} onClick={() => setTab('mine')} data-tour="mine"><Clapperboard size={16} />My clips{n + p.saving > 0 && <b key={n} className="badge num">{n + p.saving}</b>}</button></nav>
    {tab === 'make' ? <div className="quick"><Quick {...p} /></div> : <Cuts {...p} saved={cuts.saved} drafts={cuts.drafts} />}
  </aside>;
}
