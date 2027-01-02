// The Clip Editor. The editor itself is a separate view with its own library, tools and timeline; the app lays it over the
// space here, and keeps its own extras in the strip above it and the panel beside it.
import { useEffect, useRef, useState } from 'react';
import { AudioLines, BadgeCheck, Blend, Captions, Check, ChevronDown, Clapperboard, Ellipsis, FolderOpen, House, ExternalLink, LayoutGrid, MonitorPlay, Scissors, UserRound, LayoutPanelTop, LayoutTemplate, Laugh, Mic, Music, PanelRight, Plus, Redo2, Shapes, Share, SlidersHorizontal, Sticker, Type, Undo2, WandSparkles } from 'lucide-react';
import { call, clockTime, useApp, useEvent } from './lib.jsx';
import { PickClips } from './editor.jsx';
import './editor.css';
import './clip-editor.css';
import { InBar } from './titlebar.jsx';
import { LayoutStage, Memes, Words } from './clip-editor-panels.jsx';
import { Assistant } from './editor-assistant.jsx';
import { MotionGraphics } from './motion-graphics.jsx';
import { ExportPanel, exportWord } from './export-panel.jsx';

// Down the left. The first ones open a shelf of the editor's own library; the rest are the app's.
const TOOLS = [['media', 'Media', FolderOpen], ['captions', 'Captions', Captions], ['text', 'Text', Type], ['sound', 'Sound', AudioLines], ['music', 'Music', Music], ['effect', 'Effects', WandSparkles], ['transition', 'Transitions', Blend], ['sticker', 'Stickers', Sticker], ['filter', 'Filters', SlidersHorizontal], ['template', 'Templates', LayoutPanelTop], ['voice', 'Voice', Mic], ['graphics', 'Graphics', Shapes], ['memes', 'Memes', Laugh], ['layout', 'Layout', LayoutTemplate], ['brand', 'Brand', BadgeCheck], ['clips', 'Clips', Clapperboard]];
const TABS = [['claude', 'Assistant'], ['words', 'Words']], MORE = { graphics: 'Motion graphics', memes: 'Memes', brand: 'Brand', clips: 'Clips' };
const MORE_NAMES = { Export: 'Other export formats' };
const BENCHES = { screening: ['Preview', MonitorPlay], cut: ['Edit', Scissors], canvas: ['Board', LayoutGrid], avatar: ['Avatar', UserRound] };
const SIDE = [260, 620]; // how narrow and how wide the panel beside the editor gets
const time = (s) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}`;

// from: 'auto' when it was opened from an Auto Clipper card, so Back goes there again. auto: that card, whose edit is found or
// made here. say: the first message for the assistant. title: what to call it until it is open.
export function ClipEditor({ project: given, auto, title, clips, from, say }) {
  const { go, toast, base, settings, setSettings, hasCapCut = window.app.platform === 'darwin' } = useApp();
  const [project, setProject] = useState(given), [trouble, setTrouble] = useState(null), [tries, setTries] = useState(0);
  const [info, setInfo] = useState(null), [name, setName] = useState(''), [status, setStatus] = useState(null), [adding, setAdding] = useState(false), [working, setBusy] = useState(false);
  const [shape, setShape] = useState('wide'), [dirty, setDirty] = useState(false), [savedAt, setSavedAt] = useState(null);
  const [chat, setChat] = useState([]), [thinking, setThinking] = useState(false), [picked, setPicked] = useState({ shelf: null, bench: null, refs: [] });
  const [side, setSide] = useState('claude'), [version, setVersion] = useState(0), [framing, setFraming] = useState(false), [exporting, setExporting] = useState(null), [panel, setPanel] = useState(false), [quietAsked, setQuietAsked] = useState(0), [ask, setAsk] = useState(null), [loud, setLoud] = useState(null);
  const [wide, setWide] = useState(() => Number(localStorage.getItem('editor-side')) || 340), [shownBeside, setShownBeside] = useState(() => localStorage.getItem('editor-side-open') !== 'no');
  const space = useRef(), turn = useRef(0), put = useRef(null), ready = !!info && info.id === project;
  const mineOut = !!exporting && exporting.id === project && ['starting', 'making', 'finishing'].includes(exporting.state), busy = working || (mineOut && 'export'), held = !!busy || !!thinking;
  const home = from === 'auto' ? 'Auto Clipper' : 'Home', noClip = ready && !info.clips.length, empty = noClip && info.bare;
  const open = shownBeside || panel, widen = (w) => { const n = Math.round(Math.max(SIDE[0], Math.min(SIDE[1], w))); setWide(n); localStorage.setItem('editor-side', n); };
  const showBeside = (on) => { setShownBeside(on); if (!on) setPanel(false); localStorage.setItem('editor-side-open', on ? 'yes' : 'no'); };
  const back = () => go({ view: from === 'auto' ? 'auto' : 'editor' }, true);
  const bad = (e) => { setBusy(false); setStatus({ text: e.message, bad: true }); };
  // What comes back for an edit this page is no longer about is dropped.
  const load = (id = project) => { const mine = turn.current; return call('clipEditorOpen', id, { auto }).then((p) => { if (mine !== turn.current) return null; if (p.stale || p.id !== id) throw new Error('Another project was opened instead.'); setVersion((v) => v + 1); if (p.loud) setLoud({ id: p.id, text: p.loud }); setInfo(p); setName(p.name); setShape(p.shape); setChat(p.chat); return p; }); };

  useEffect(() => {
    const mine = ++turn.current, here = () => mine === turn.current;
    setTrouble(null); setInfo(null); setStatus(null);
    if (clips && !given) {
      call('clipEditorCreate', clips).then((id) => { if (here()) go({ view: 'editor', project: id }, true); }, (e) => { if (here()) setTrouble(e.message); });
      return () => { turn.current++; };
    }
    (auto ? call('clipEditorFromAuto', auto) : Promise.resolve(given)).then((id) => { if (!here()) return null; setProject(id); return load(id); }).then(() => { if (here()) setStatus(null); }, (e) => { if (here()) { setStatus(null); setTrouble(e.message); } });
    return () => { turn.current++; };
  }, [given, auto, tries]);
  const findFile = (name) => call('clipEditorFind', project, name).then((ok) => { if (ok) { setTries((n) => n + 1); } }, bad);
  const cardLook = () => run('change', "Putting on the auto clip's look", async () => { const r = await call('clipEditorCardLook', project); setStatus({ text: r.changes.join(' · ') || 'Nothing of the look was different.', undo: r.changes.length > 0 }); await load(); });

  // Keep the editor view exactly over its space, and out of the way of the clip picker.
  useEffect(() => {
    if (!ready || adding || framing) { call('clipEditorBounds', null); return; }
    const place = () => { const r = space.current?.getBoundingClientRect(); if (r) call('clipEditorBounds', { x: r.x, y: r.y, width: r.width, height: r.height }, project); };
    place(); put.current = place;
    const watch = new ResizeObserver(place);
    watch.observe(space.current);
    window.addEventListener('resize', place);
    return () => { put.current = null; watch.disconnect(); window.removeEventListener('resize', place); call('clipEditorBounds', null); };
  }, [ready, adding, framing, project]);
  useEffect(() => { put.current?.(); }, [version]);
  // What is picked on the timeline and which shelf is open are the editor's to say.
  useEffect(() => {
    if (!ready || adding || framing) return undefined;
    const look = () => { if (document.visibilityState === 'visible') call('clipEditorPicked').then((p) => setPicked((was) => (JSON.stringify(was) === JSON.stringify(p) ? was : p)), () => {}); };
    look(); const t = setInterval(look, 700); return () => clearInterval(t);
  }, [ready, adding, framing, project]);
  useEffect(() => { setThinking(false); }, [project]);
  // The top bar is outside this page's own box, so the whole window is told.
  useEffect(() => { document.documentElement.toggleAttribute('data-held', !!thinking); return () => document.documentElement.removeAttribute('data-held'); }, [thinking]);

  const run = async (kind, note, work) => {
    setBusy(kind); setStatus(note ? { text: note } : null);
    try { await work(); setBusy(false); } catch (e) { bad(e); }
  };
  const change = (note, actions) => run('change', note, async () => { const r = await call('clipEditorDo', project, actions); setStatus(r.changes.length ? { text: r.changes.join(' · '), undo: true } : { text: r.notes?.[0] || 'Nothing to change there.' }); await load(); });

  // The export is the app's, not this page's: one already going when the page opens is shown too, and so is another project's.
  useEffect(() => { if (ready) call('clipEditorExportInfo', project).then((i) => { if (i.now) setExporting(i.now); }, () => {}); }, [ready, project]);
  useEvent('clip-editor', (d) => {
    if (d.export) { if (d.id === project && ['done', 'failed'].includes(d.export.state)) setPanel(true); return setExporting(d.export); }
    if (d.id && d.id !== project) return; // another edit's
    if (d.lost) { setInfo(null); setStatus(null); setTrouble('The Editor moved to a different project by itself, so it was closed.'); }
    else if (d.saved) setSavedAt(d.saved);
    else if (d.found) load().catch(() => {});
    else if (d.setup) setStatus({ text: 'Setting up the editor. This downloads about 200 MB, one time only' });
    else if (d.following != null) { const note = `Finding the person, ${d.following}%`; if (busy === 'change') setStatus({ text: note }); }
    else if (d.turn) { setThinking(true); setFraming(false); }
    else if (d.over) setThinking(false);
    else if (d.ask === 'cut-silence' && !busy) { beside('words'); setQuietAsked((n) => n + 1); }
    else if (d.ask === 'captions' && !busy) caption(d.fill);
  });
  const caption = (fill) => run('captions', 'Listening to your clip', async () => { await call('clipEditorDo', project, [{ type: 'captions', on: true, fill }]); setStatus({ text: fill.ranges ? 'Captions made for that piece.' : 'Captions made for the whole video.', undo: true }); });
  useEvent('short-listen', (d) => { if (!info?.clips.some((c) => c.id === d.id)) return; const note = d.model ? 'Downloading the caption model, one time only' : `Listening to your clip, ${Math.round(d.percent || 0)}%`; if (busy === 'captions' || busy === 'change') setStatus({ text: note }); });

  // How it goes and how it ends comes back as events, so what is thrown here is already on the panel.
  const startExport = (then) => {
    setPanel(true); setStatus(null); setExporting({ id: project, state: 'starting', percent: 0 });
    call('clipEditorExport', project).then((clip) => then === 'capcut' && toCapCut(clip.id), (e) => setExporting((x) => (x?.id === project && ['starting', 'making', 'finishing'].includes(x.state) ? { id: project, state: 'failed', error: e.message } : x)));
  };
  const toCapCut = (id) => call('sendToCapCut', [id]).then((n) => toast({ text: `Made the CapCut project "${n}". Click it on CapCut's home screen.` }), (e) => toast({ text: e.message, bad: true }));
  // One press puts the brand on, or takes it off. Which one is picked beside it.
  const brands = settings?.brands || [], on = info?.brand;
  const brand = (id, note) => run('change', note, async () => { const r = await call('clipEditorBrand', project, id); setStatus({ text: r.changes.join(' · ') || r.notes?.[0], undo: r.changes.length > 0 }); await load(); });
  const pickBrand = (id) => { if (id === 'new') return go({ view: 'settings', section: 'Brands' }); setSettings({ editorBrand: id }); brand(id, 'Putting your brand on'); };
  const pickShape = (s) => { if (s === 'vertical') return setFraming(true); setFraming(false); if (s === shape) return; setShape(s); change(s === 'square' ? 'Making it square' : 'Making it wide', [{ type: 'layout', shape: s, fit: 'blur' }]); };
  const beside = (id) => { setSide(id); setPanel(false); showBeside(true); };
  const pickTool = async (id) => {
    if (id === 'layout') return setFraming(!framing);
    setFraming(false);
    if (MORE[side] && !MORE[id]) setSide('claude');
    if (MORE[id]) return side === id && open && !panel ? setSide('claude') : beside(id);
    if (id === 'captions' ? !await call('clipEditorCaptionSettings') : !await call('clipEditorTool', id)) return setStatus({ text: 'The editor is still opening. Try again in a moment.' });
    if (id !== 'captions') setPicked((p) => ({ ...p, shelf: id }));
  };
  const undoChat = async () => { try { setChat(await call('clipEditorUndoChat', project)); setStatus({ text: 'Undone.' }); load().catch(() => {}); } catch (e) { setStatus({ text: e.message, bad: true }); } };
  const arrow = async (redo) => { try { const r = await call('clipEditorArrow', project, redo); if (r.ours) { setChat(r.chat); setStatus({ text: redo ? 'Redone.' : 'Undone.' }); load().catch(() => {}); } } catch (e) { setStatus({ text: e.message, bad: true }); } };

  const called = title ? `“${title}”` : 'your project';
  const total = info?.clips.reduce((n, c) => n + c.duration, 0) || 0;
  const note = <p className={`ce-status ${status?.bad ? 'bad' : ''}`} role="status">{status?.text}{status?.clip && <button className="tiny" onClick={() => go({ view: 'library', clip: status.clip })}>Open in Library</button>}{status?.undo && !thinking && <button className="tiny" onClick={undoChat}>Undo this</button>}</p>;
  return <div className={`clip-editor ${open ? '' : 'alone'}`} style={{ '--side': `${wide}px` }} data-project={project}>
    <InBar>
      <button className="ce-back" aria-label={home} title={home} onClick={back}><House size={15} />{home}</button>
      <div className="ce-title">
        <input value={name} disabled={!ready || thinking} aria-label="Project name" title="Rename" maxLength={100} onChange={(e) => { setName(e.target.value); setDirty(true); }} onBlur={() => (name.trim() && name !== info?.name ? call('clipEditorRename', project, name).then((n) => { setName(n); setInfo((i) => i && { ...i, name: n }); setSavedAt(Date.now()); }) : Promise.resolve(setName(info?.name || name))).then(() => setDirty(false), bad)} onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }} />
        {info && <span><span className="ce-about">{[info.streamer, info.site, time(info.length ?? total)].filter(Boolean).join(' · ')} · </span><span className="ce-saved" title={savedAt ? `Last saved at ${clockTime(savedAt)}` : 'Every change is saved by itself'}>{dirty || busy === 'change' || busy === 'captions' ? 'Saving' : <><Check size={12} />Saved</>}</span></span>}
      </div>
      {picked.bench?.list.length > 1 && <div className="ce-benches" role="group" aria-label="Editors">{Object.keys(BENCHES).filter((id) => picked.bench.list.some((b) => b.id === id)).map((id) => { const [label, Icon] = BENCHES[id]; return <button key={id} title={label} disabled={thinking} aria-pressed={picked.bench.now === id} onClick={() => { setFraming(false); setPicked((p) => ({ ...p, bench: { ...p.bench, now: id } })); call('clipEditorBench', id); }}><Icon size={15} /><span>{label}</span></button>; })}</div>}
      <label className="ce-shape" title="The shape of the video"><select aria-label="Shape" value={shape} disabled={!ready || held || noClip} onChange={(e) => pickShape(e.target.value)}><option value="vertical">9:16</option><option value="wide">16:9</option><option value="square">1:1</option></select><ChevronDown size={13} /></label>
      <button className="icon" aria-label={open ? 'Hide the side panel' : 'Show the side panel'} title={open ? 'Hide the side panel' : 'Show the side panel'} aria-pressed={open} onClick={() => showBeside(!open)}><PanelRight size={16} /></button>
      <button className="icon ce-hold" aria-label="Undo" title="Undo" disabled={!ready || thinking} onClick={() => arrow(false)}><Undo2 size={16} /></button>
      <button className="icon ce-hold" aria-label="Redo" title="Redo" disabled={!ready || thinking} onClick={() => arrow(true)}><Redo2 size={16} /></button>
      {picked.bench?.more?.length > 0 && <label className="ce-more" title="More"><Ellipsis size={16} /><select aria-label="More" disabled={thinking} value="" onChange={(e) => { setFraming(false); call('clipEditorMore', Number(e.target.value)); }}><option value="" disabled hidden>More</option>{picked.bench.more.map((m, n) => <option key={m} value={n}>{MORE_NAMES[m] || m}</option>)}</select></label>}
      {hasCapCut && <button className="ce-capcut" aria-label="Send to CapCut" title="Send to CapCut" disabled={!ready || empty || held} onClick={() => startExport('capcut')}><ExternalLink size={15} /><span><span className="long">Send to </span>CapCut</span></button>}
      <button className={`ce-export ${panel ? 'on' : framing ? '' : 'primary ce-save'}`} disabled={!ready || empty || !!working || (thinking && !mineOut)} aria-expanded={panel} title={mineOut ? 'See how far it is' : 'Make the finished video'} onClick={() => { if (!panel && !mineOut) setExporting((x) => (x && x.id === project ? null : x)); setPanel(!panel); }}><Share size={15} /><span className="num">{mineOut ? exportWord(exporting) : 'Export'}</span></button>
    </InBar>

    <nav className="ce-grid" aria-label="Tools">{TOOLS.map(([id, label, Icon]) => <button key={id} title={MORE[id]} disabled={!ready || held || (noClip && ['layout', 'captions'].includes(id))} aria-pressed={id === 'layout' ? framing : MORE[id] ? open && !panel && side === id  : picked.shelf === id && !(open && !panel && MORE[side])} onClick={() => pickTool(id)}><Icon size={18} />{label}</button>)}</nav>

    <div className="ce-stage">
      {!open && note}
      {ready && info.oldLook && <p className="ce-old">This project is from before they looked like their auto clip, so its captions and title can look different.<button className="tiny" disabled={held} onClick={cardLook}>Use the auto clip's look</button></p>}
      {ready && loud?.id === project && <p className="ce-old" role="status">{loud.text}<button className="tiny" onClick={() => setLoud(null)}>OK</button></p>}
      {ready && info.missing?.map((m) => <p key={m.name} className="ce-old" role="alert"><span>The video of “{m.title}” is missing.{m.file && ` It was at ${m.file}`}</span><button className="tiny" disabled={held} onClick={() => findFile(m.name)}>Find file</button></p>)}
      {empty && <p className="ce-old">Nothing in this project yet.<button className="tiny" disabled={held} onClick={() => setAdding(true)}>Add from Library</button></p>}
      <div className="ce-space" ref={space}>{!ready && <div className="ce-cover" role="status">{trouble ? <><h2>Couldn't open {called}</h2><p>{trouble}</p><div><button className="primary ce-save" onClick={() => setTries((n) => n + 1)}>Try again</button><button onClick={back}>Back to {home}</button></div></> : <h2>Opening {called}</h2>}</div>}{framing && info?.clips[0] && <LayoutStage project={project} clip={info.clips[0].id} busy={held} follows={!!info.follows} onClose={() => setFraming(false)} onUse={async (actions, cam, login) => { if (cam && login) await call('shortCam', login, cam); setFraming(false); setShape('vertical'); change(actions.length > 1 ? 'Finding the person' : 'Making it vertical', actions); }} />}</div>
    </div>

    {open && <div className="ce-divide" role="separator" aria-orientation="vertical" aria-label="Panel width" aria-valuenow={wide} aria-valuemin={SIDE[0]} aria-valuemax={SIDE[1]} tabIndex={0} title="Drag to resize"
      onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); }} onPointerMove={(e) => { if (e.currentTarget.hasPointerCapture(e.pointerId)) widen(window.innerWidth - e.clientX - 12); }}
      onKeyDown={(e) => { const by = { ArrowLeft: 20, ArrowRight: -20 }[e.key]; if (by) { e.preventDefault(); widen(wide + by); } }} />}
    {open && <aside className="ce-chat">
      {panel && ready && <ExportPanel project={project} exporting={exporting} thinking={!!thinking || !!working} onStart={() => startExport()} onAgain={() => setExporting(null)} onCapCut={hasCapCut ? toCapCut : null} onClose={() => setPanel(false)} />}
      <div className="ce-tabs" role="tablist">{[...TABS, ...(MORE[side] ? [[side, MORE[side]]] : [])].map(([k, l]) => <button key={k} role="tab" aria-selected={side === k} onClick={() => setSide(k)}>{l}</button>)}</div>
      {side === 'words' && ready && <Words project={project} version={version} busy={held} change={change} quietAsked={quietAsked} />}
      {side === 'graphics' && ready && <MotionGraphics project={project} version={version} busy={held} noClip={noClip} change={change} onAsk={(text) => { setAsk({ text, project }); setSide('claude'); }} />}
      {side === 'memes' && ready && <Memes busy={held} change={change} />}
      {side === 'clips' && <div className="ce-clips">
        <ul>{info?.clips.map((c, i) => <li key={`${c.id}-${i}`} title={c.title}><img src={`${base}/thumb/${c.id}`} alt="" onError={(e) => { e.currentTarget.style.visibility = 'hidden'; }} /><span>{c.title}</span><em>{time(c.duration)}</em></li>)}</ul>
        <button disabled={!ready || held} onClick={() => setAdding(true)}><Plus size={15} />Add from Library</button>
      </div>}
      {side === 'brand' && <div className="ce-clips">
        <p>Your logo, caption look and end card, put on with one press.</p>
        {brands.map((b) => <button key={b.id} className="ce-brand" disabled={!ready || held} aria-pressed={on?.id === b.id} onClick={() => (on?.id === b.id ? brand(null, 'Taking your brand off') : pickBrand(b.id))}><BadgeCheck size={16} /><span>{b.name}</span><em>{on?.id === b.id ? 'On' : 'Off'}</em></button>)}
        {on?.stale && <button disabled={!ready || held} onClick={() => brand(on.id, 'Updating to the latest brand')}>Update to latest brand</button>}
        <button disabled={thinking} onClick={() => pickBrand('new')}>{brands.length ? 'Edit or add brands' : 'Make your first brand'}</button>
      </div>}
      {side === 'claude' && <Assistant project={project} say={say} ask={ask && ask.project === project ? ask.text : null} onAsked={() => setAsk(null)} chat={chat} setChat={(c) => { setChat(c); setThinking(false); }} ready={ready} empty={noClip} busy={!!busy} picked={picked.refs} onStatus={setStatus} onBusy={() => { setThinking(true); setFraming(false); }} onChanged={() => { setThinking(false); load().catch(() => {}); }} />}
      {open && note}
    </aside>}

    {adding && <PickClips title="Add clips" action="Add to this project" onClose={() => setAdding(false)} onPick={(ids) => { setAdding(false); const first = empty; call('clipEditorAdd', project, ids).then(async (n) => { await load(); if (!first) call('clipEditorTool', 'media').catch(() => {}); setStatus({ text: first ? `Added ${n === 1 ? 'the clip' : `${n} clips`} to the timeline.` : `Added ${n === 1 ? 'the clip' : `${n} clips`}. Drag ${n === 1 ? 'it' : 'them'} from Media onto the timeline.` }); }, bad); }} />}
  </div>;
}
