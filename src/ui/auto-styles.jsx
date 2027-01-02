// Auto Clipper styles: the row to pick one from, making one from example clips, and changing what it learned.
import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, Check, CircleAlert, Copy, FolderOpen, Info, Lock, LockOpen, Pencil, Plus, RotateCcw, Save, Trash2, WandSparkles, X } from 'lucide-react';
import { call, time, useApp, useEvent } from './lib.jsx';
import { PRESETS } from '../main/caption-presets.js';
import { READY, WORDS, about, find as styleOf, listOf, rhythm, shots, tidyGuide } from '../main/styles.js';

const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
const fail = (toast) => (e) => toast({ text: e.message, bad: true });
// Stays while the app is open. page: 'new' or a style's id. before: length and captions as they were with no style.
export const kept = { page: null, name: '', before: null };

export const Beat = ({ list }) => <span className="sty-beat" aria-hidden="true">{list.map((x, i) => <i key={i} style={{ flexGrow: x }} />)}</span>;
const LOOK = ['autoLength', 'autoCaptionStyle', 'autoCaptionTweak'], CLEAR = { autoLength: 'auto', autoCaptionStyle: 'auto', autoCaptionTweak: '' };

// Picking a style: its own length and captions take over, and so do the choices saved with it. "No style" puts back what was there.
function usePickStyle(setFind) {
  const { settings, setSettings } = useApp();
  return (s) => {
    if (!settings.autoStyle && s) kept.before = Object.fromEntries(LOOK.map((k) => [k, settings[k]]));
    if (!s) { setSettings({ ...(settings.autoStyle ? kept.before || {} : {}), autoStyle: '' }); return; }
    setSettings({ ...(s.guide ? CLEAR : {}), autoCaptionTweak: '', ...s.set, autoStyle: s.id });
    if (s.find) setFind(s.find);
  };
}

function useTaste(id) {
  const { toast } = useApp(), [taste, setTaste] = useState(null);
  useEffect(() => { let here = true; setTaste(null); if (id) call('styleTaste', id).then((t) => here && setTaste(t), () => {}); return () => { here = false; }; }, [id]);
  return [taste, (...a) => call(...a).then(setTaste, fail(toast))];
}
const useDraft = () => { const [d, setD] = useState(undefined); useEffect(() => { call('styleDraft').then(setD, () => setD(null)); }, []); useEvent('style', setD); return d; };

export function Styles({ style, open, setFind }) {
  const { settings } = useApp(), pick = usePickStyle(setFind), [taste, tell] = useTaste(style?.id), draft = useDraft();
  const from = style && !style.ready && (style.from?.length ? `Learned from ${plural(style.from.length, 'clip')} you picked` : style.guide ? 'Made by you' : 'The choices you saved');
  const line = style && [style.ready ? 'Ready-made' : from, taste?.locked ? 'locked, so it stays as it is' : taste?.clips ? `tuned by ${plural(taste.clips, 'clip')} you saved, skipped or fixed` : settings.styleLearn !== false && 'gets better as you save, skip and fix clips'].filter(Boolean).join(', ');
  const Card = ({ s }) => <button className="sty-card" aria-pressed={style?.id === s.id} onClick={() => pick(s)}>{s.guide && <Beat list={rhythm(s)} />}<strong title={s.name}><span className="cut">{s.name}</span></strong><span className="dim">{about(s)}</span></button>;
  const busy = draft?.state === 'studying', done = draft?.state === 'learned';
  return <section className="sty" aria-label="Style"><p className="dim sty-key">The bar shows the pace. Each gold line is a cut.</p><div className="sty-row">
    <button className="sty-card" aria-pressed={!style} onClick={() => pick(null)}><strong>No style</strong><span className="dim">Harvest decides for each clip</span></button>
    {listOf(settings).map((s) => <Card key={s.id} s={s} />)}
    <button className="sty-card new" onClick={() => open('new')}>{busy ? <i className="auto-spin" /> : done ? <Check size={20} /> : <Plus size={20} />}{busy ? 'Studying your clips' : done ? 'New style is ready' : 'New style'}</button></div>
    {style && <div className="sty-now"><p className="dim">{line}.</p><button className="ghost" onClick={() => open(style.id)}><Pencil size={15} />Edit style</button>
      {taste && <button className="ghost" title={taste.locked ? 'It learns from your choices again' : 'It stops learning and stays exactly as it is now'} onClick={() => tell('styleLock', style.id, !taste.locked)}>{taste.locked ? <LockOpen size={15} /> : <Lock size={15} />}{taste.locked ? 'Unlock it' : 'Lock it'}</button>}</div>}
  </section>;
}

// In Settings, above the choices themselves.
export function StyleList() {
  const { settings, go, toast } = useApp(), list = settings.autoPresets || [];
  return <div className="setting stacked"><div><h3>Your styles</h3><p className="dim">{list.length ? 'Pick or change one on the Auto Clipper page.' : `None of your own yet. Make one from clips you like, on the Auto Clipper page. ${READY.length} ready-made ones are there too.`}</p></div>
    {list.map((s) => <div key={s.id} className="row"><span className="grow"><strong>{s.name}</strong> <span className="dim">{about(s)}</span></span><button className="danger" onClick={() => { if (window.confirm(`Delete the style "${s.name}"?`)) call('styleDelete', s.id).catch(fail(toast)); }}><Trash2 size={15} />Delete</button></div>)}
    {!list.length && <button onClick={() => go({ view: 'auto' })}>Open Auto Clipper</button>}</div>;
}

// ---------- what a style does, as lines to change ----------

const HINT = { opening: 'How a clip starts', zooms: 'When it zooms in', hook: 'How the line on the video is worded', moments: 'What kind of moments to pick', ending: 'What a clip stops on' };
const PLACES = [['', 'where they usually are'], ['0.15', 'at the top'], ['0.5', 'in the middle'], ['0.68', 'below the middle'], ['0.82', 'near the bottom']];
const place = (y) => (y === null ? '' : PLACES.slice(1).reduce((a, b) => (Math.abs(b[0] - y) < Math.abs(a[0] - y) ? b : a))[0]);
function Num({ value, onChange, label, step = 1, min = 0, max }) {
  const [t, setT] = useState(value ?? '');
  useEffect(() => { setT(value ?? ''); }, [value]);
  return <input className="n num" type="number" {...{ step, min, max }} value={t} placeholder="any" aria-label={label} onChange={(e) => { setT(e.target.value); onChange(e.target.value === '' ? null : Number(e.target.value)); }} />;
}
function Guide({ guide: g, set }) {
  const Words = (k) => <input className="words" value={g[k]} maxLength={200} placeholder={`${HINT[k]}. Empty means Harvest decides`} aria-label={WORDS.find(([x]) => x === k)[1]} onChange={(e) => set({ [k]: e.target.value })} />;
  const Line = (name, inside) => <div className="sty-line"><h3>{name}</h3><div>{inside}</div></div>;
  const onOff = (k, name) => <input type="checkbox" role="switch" className="switch" checked={g[k]} aria-label={name} onChange={(e) => set({ [k]: e.target.checked })} />;
  const c = g.captions, cap = (x) => set({ captions: { ...c, ...x } }), len = (i, v) => { const l = [...(g.length || [null, null])]; l[i] = v; set({ length: l.every((x) => x === null) ? null : l }); };
  return <div className="sty-learned">
    {Line('Opening', Words('opening'))}
    {Line('Pace', <>Cuts about every <Num value={g.every} step={0.5} max={30} label="Seconds between cuts" onChange={(v) => set({ every: v })} /> seconds{g.every === 0 && <span className="dim">Hardly any cuts</span>}{g.every === null && <span className="dim">Harvest decides</span>}</>)}
    {Line('Pauses', <>Nobody is quiet for longer than <Num value={g.pause} step={0.1} min={0.2} max={3} label="Longest pause in seconds" onChange={(v) => set({ pause: v })} /> seconds</>)}
    {Line('Length', <>Between <Num value={g.length?.[0] ?? null} min={3} max={175} label="Shortest clip in seconds" onChange={(v) => len(0, v)} /> and <Num value={g.length?.[1] ?? null} min={5} max={180} label="Longest clip in seconds" onChange={(v) => len(1, v)} /> seconds{!g.length && <span className="dim">Harvest decides</span>}</>)}
    {Line('Zooms', <>{onOff('zoom', 'Use zooms')}{g.zoom ? Words('zooms') : <span className="dim">No zooms</span>}</>)}
    {Line('Captions', <><select aria-label="Caption style" value={c.style} onChange={(e) => cap({ style: e.target.value })}><option value="auto">Your usual</option><option value="off">No captions</option>{PRESETS.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select>
      {!['off', 'auto'].includes(c.style) && <>with <Num value={c.words} min={1} max={8} label="Words at a time" onChange={(v) => cap({ words: v })} /> words at a time, <select aria-label="Where the captions are" value={place(c.y)} onChange={(e) => cap({ y: e.target.value === '' ? null : Number(e.target.value) })}>{PLACES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></>}</>)}
    {Line('Text on top', <>{onOff('text', 'Use text on top')}{g.text ? Words('hook') : <span className="dim">No text on top</span>}</>)}
    {Line('Motion graphics', <>{onOff('graphics', 'Add a motion graphic')}<span className="dim">{g.graphics ? 'At most one a clip, where it helps. Takes about a minute more for each, and more of your AI plan' : 'None'}</span></>)}
    {Line('Moments', Words('moments'))}
    {Line('Ending', Words('ending'))}
  </div>;
}
function Examples({ from, cannot }) {
  const { base } = useApp();
  return <aside className="sty-side"><div><h2>From these clips</h2><p className="dim">A gold line is a cut.</p></div>
    {from.map((e, i) => <div key={i} className="sty-ex"><i style={{ backgroundImage: `url(${base}/thumb/${e.thumb})` }} /><div><strong title={e.title}>{e.title}</strong><span className="dim">{e.cuts.length ? plural(e.cuts.length, 'cut') : 'No cuts'} in {Math.round(e.duration)}s</span><Beat list={shots(e)} /></div></div>)}
    {cannot && <div className="sty-box"><strong>What Harvest can't copy</strong><p className="dim">{cannot} You can add those in the Editor after.</p></div>}</aside>;
}
const Bar = ({ back, onBack, sum, children }) => <footer className="auto-bar"><button className="ghost" onClick={onBack}><ArrowLeft size={17} />{back}</button><span className="grow" /><span className="dim auto-sum">{sum}</span>{children}</footer>;
const Body = ({ side, children }) => <div className="auto-two" data-alone={!side || undefined}><div className="auto-scroll"><div className="sty-page">{children}</div></div>{side}</div>;

// ---------- making one ----------

function Making({ draft, name, setName, now, find, onDone, onClose, onSee }) {
  const { toast } = useApp(), [link, setLink] = useState(''), [bad, setBad] = useState(''), [over, setOver] = useState(false), items = draft?.items || [], studying = draft?.state === 'studying', ready = items.filter((i) => i.state === 'ready'), coming = items.some((i) => i.state === 'getting'), room = items.length < 5 && !studying;
  const add = (...a) => { setBad(''); return call(...a).catch((e) => { setBad(e.message); throw e; }); };
  const drop = useRef(); drop.current = (files) => { if (files.length && !studying) add('styleAddFiles', files.map((f) => window.app.pathOf(f))).catch(() => {}); };
  useEffect(() => {
    const has = (e) => [...(e.dataTransfer?.types || [])].includes('Files');
    const on = (e) => { if (has(e)) { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; setOver(true); } }, off = (e) => { if (!e.relatedTarget) setOver(false); }, down = (e) => { if (has(e)) { e.preventDefault(); drop.current([...e.dataTransfer.files]); } setOver(false); };
    const all = [['dragenter', on], ['dragover', on], ['dragleave', off], ['drop', down]];
    all.forEach(([t, f]) => window.addEventListener(t, f));
    return () => all.forEach(([t, f]) => window.removeEventListener(t, f));
  }, []);
  const taken = () => { const n = name.trim().toLowerCase(); return !n ? 'Give it a name first.' : null; };
  const study = () => { const t = taken(); if (t) { setBad(t); return; } add('styleStudy').catch(() => {}); };
  const plain = () => { const t = taken(); if (t) { setBad(t); return; } add('styleSave', null, { name, set: now, find }).then(onDone, () => {}); };
  const doing = studying && (draft.step === 'writing' ? `Harvest is writing down what they have in common. This can take a minute or two.` : `Watching and listening to clip ${draft.n} of ${ready.length}${draft.percent > 0 ? `, ${Math.round(draft.percent)}%` : ''}`);
  return <>
    <Body><div><h1>New style</h1><p className="dim">Show Harvest clips you wish you had edited. It works out how they were made and cuts yours the same way.</p></div>
      <label><h2>Name it</h2><input className="sty-name" value={name} maxLength={40} placeholder="Like &quot;Fast reactions&quot;" onChange={(e) => setName(e.target.value)} /></label>
      <div className="sty-field"><div><h2>Add up to 5 clips</h2><p className="dim">One works. With 3 or more it can tell the style apart from what was just that one video.</p></div>
        {!studying && <form className="sty-add" onSubmit={(e) => { e.preventDefault(); if (link.trim()) add('styleAddLink', link).then(() => setLink(''), () => {}); }}><input value={link} disabled={!room} onChange={(e) => setLink(e.target.value)} placeholder="Paste a link from YouTube, TikTok, Instagram, Twitch or Kick" aria-label="Paste a link" /><button disabled={!room || !link.trim()}>Add</button><button type="button" disabled={!room} onClick={() => add('stylePick').catch(() => {})}><FolderOpen size={16} />Choose files</button></form>}
        {bad && !studying && <p className="sty-bad" role="alert">{bad}</p>}</div>
      <div className="sty-slots" data-over={over || undefined}>{items.map((i) => <Slot key={i.id} i={i} studying={studying} now={studying && draft.step === 'watching' && ready[draft.n - 1]?.id === i.id} add={add} />)}
        {!studying && Array.from({ length: Math.max(0, 5 - items.length) }, (_, n) => <div key={n} className={`sty-slot open${n ? '' : ' next'}`}><div className="pic">{!n && <><Plus size={22} /><span>{over ? 'Let go to add it' : 'Paste a link or drop a file here'}</span></>}</div></div>)}</div>
      {studying && <div className="sty-box sty-doing" role="status"><i className="auto-spin" /><div><strong>{doing}</strong><p className="dim">You can leave this page, it keeps going.</p></div></div>}
      {draft?.state === 'failed' && <div className="sty-box" role="alert"><strong>That did not work</strong><p>{draft.error}</p>{draft.link && <button onClick={() => call('openExternal', draft.link)}>Manage usage</button>}</div>}
      <p className="dim sty-note"><Info size={16} /><span>Harvest studies these clips and then deletes its copies. Only a small picture of each stays with the style. They never go in your Library or in your videos. Only use clips you're allowed to download.</span></p>
      {!items.length && <p className="dim sty-note"><Save size={16} /><span>No clips to show it? <button className="plain sty-link" onClick={plain}>Save the choices you have on the page now</button> as a style.</span></p>}
    </Body>
    <Bar back={studying ? 'Back' : 'Cancel'} onBack={onClose} sum={studying ? '' : coming ? 'Getting your clips' : `Takes a few minutes, one time. Uses your own AI plan.`}>
      {studying ? <button className="danger" onClick={() => call('styleStop').catch(fail(toast))}>Stop studying</button> : draft?.state === 'learned' ? <button className="primary auto-go" onClick={onSee}><Check size={18} />See what it learned</button>
        : <button className="primary auto-go" disabled={!ready.length || coming} onClick={study}><WandSparkles size={18} />{ready.length ? `Study ${plural(ready.length, 'clip')}` : 'Study clips'}</button>}</Bar>
  </>;
}
function Slot({ i, studying, now, add }) {
  const { base } = useApp(), bad = i.state === 'failed';
  return <div className={`sty-slot${bad ? ' bad' : ''}`}><div className="pic" style={i.thumb ? { backgroundImage: `url(${base}/thumb/${i.thumb})` } : undefined}>
    {!studying && <button className="icon out" aria-label={`Take out ${i.title}`} title="Take it out" onClick={() => add('styleDropExample', i.id).catch(() => {})}><X size={15} /></button>}
    {i.state === 'getting' && <><i className="auto-spin" /><span className="num">{i.own ? 'Opening it' : i.percent > 0 ? `${Math.round(i.percent)}%` : 'Getting it'}</span></>}{now && <i className="auto-spin" />}
    {bad && <><CircleAlert size={22} /><span className="why">{i.error}</span>{i.file ? <button onClick={() => add('stylePick', i.id).catch(() => {})}>Add the file</button> : i.link && <button onClick={() => add('styleAddLink', i.link).catch(() => {})}><RotateCcw size={14} />Try again</button>}</>}
    {i.state === 'ready' && <span className="num dur">{time(i.duration)}</span>}</div><strong title={i.title}>{i.title}</strong><span className="dim">{i.name}</span></div>;
}

// ---------- what it learned from being used ----------

function Tuned({ id, taste, tell }) {
  const { settings } = useApp(), [who, setWho] = useState(''), scope = taste.scopes.find((s) => s.login === who) || taste.scopes[0], off = settings.styleLearn === false;
  return <section className="sty-box sty-taste"><div className="row"><div className="grow"><h2>Learned from your choices</h2><p className="dim">{off ? 'Learning is turned off in Settings, under Auto Clipper.' : taste.clips ? `From ${plural(taste.clips, 'clip')} you saved, skipped or fixed by hand. These lines win over the ones below. Change or remove any you don't agree with.` : 'Nothing yet. Save, skip or fix the clips made in this style, and what you do shows up here.'}</p></div>
    {taste.clips > 0 && <button className="ghost" onClick={() => { if (window.confirm('Forget everything this style learned from your choices? The style itself stays.')) tell('styleTasteReset', id); }}><RotateCcw size={15} />Start over</button>}</div>
    {taste.scopes.length > 1 && <div className="seg" role="group" aria-label="Whose clips">{taste.scopes.map((s) => <button key={s.login} aria-pressed={s === scope} onClick={() => setWho(s.login)}>{s.name}</button>)}</div>}
    {scope.lines.length > 0 ? <div>{scope.lines.map((l) => <div key={`${scope.login}${l.key}${l.text}`} className="sty-tuned"><input className="words" defaultValue={l.text} maxLength={300} aria-label="What it learned" onBlur={(e) => { const t = e.target.value.trim(); if (t && t !== l.text) tell('styleTasteLine', id, scope.login, l.key, t); else e.target.value = l.text; }} onKeyDown={(e) => { if (e.key === 'Enter') e.target.blur(); }} /><span className="from">{l.yours ? 'your words' : `from ${l.from}`}</span><button className="icon ghost" aria-label={`Remove: ${l.text}`} title="Remove it" onClick={() => tell('styleTasteLine', id, scope.login, l.key, null)}><X size={15} /></button></div>)}</div>
      : taste.clips > 0 && <p className="dim">{taste.need ? `${plural(taste.need, 'more clip')} and it starts to see what you like.` : 'No clear habit yet.'}</p>}
    <label className="sty-lock"><input type="checkbox" role="switch" className="switch" checked={taste.locked} onChange={(e) => tell('styleLock', id, e.target.checked)} /><span className="grow"><strong>Lock this style</strong><span className="dim">It stays exactly as it is now and stops learning.</span></span></label></section>;
}

// ---------- the page ----------

export function StylePage({ page, open, now, find, setFind }) {
  const { settings, toast } = useApp(), draft = useDraft(), pick = usePickStyle(setFind), style = page === 'new' ? null : styleOf(settings, page), [taste, tell] = useTaste(style?.id);
  const [name, setNameOnly] = useState(style ? style.name : kept.name), setName = (n) => { if (!style) kept.name = n; setNameOnly(n); }, [guide, setGuide] = useState(() => (style ? tidyGuide(style.guide || {}) : null)), [changed, setChanged] = useState(false), [back, setBack] = useState(false);
  const learned = !style && draft?.state === 'learned' && !back;
  useEffect(() => { if (!style && draft?.state === 'learned') setGuide(draft.guide); if (draft?.state === 'studying') setBack(false); }, [draft?.state]);
  useEffect(() => { if (page !== 'new' && !style) open(null); }, []);
  const set = (x) => { setChanged(true); setGuide((g) => ({ ...g, ...x })); }, leave = () => { if (!changed || window.confirm('Leave without saving your changes?')) open(null); };
  const done = (s) => { kept.name = ''; pick(s); open(null); toast({ text: `Saved. Your next clips are made in "${s.name}"` }); };
  if (page === 'new' && draft === undefined) return null;
  if (!style && !learned) return <Making {...{ draft, name, setName, now, find }} onDone={done} onSee={() => setBack(false)}
    onClose={() => { if (draft?.state === 'studying' || !draft?.items.length) return open(null); if (window.confirm('Throw away this new style and the clips you added?')) call('styleCancel').then(() => { kept.name = ''; open(null); }, fail(toast)); }} />;
  if (!guide) return null;
  // Asked once more here, with both numbers there, or a style would change under your fingers while typing.
  const save = () => call('styleSave', style?.id || null, { name, ...(changed || learned || style?.guide ? { guide } : {}), ...(learned ? { studied: true } : {}) }).then(done, fail(toast));
  const from = learned ? draft.from : style.from || [], cannot = learned ? draft.cannot : style.cannot;
  if (learned) return <><Body side={<Examples {...{ from, cannot }} />}><div><h1>Here's what it learned</h1><p className="dim">Click anything that's off and change it.</p></div><label><h2>Name</h2><input className="sty-name" value={name} maxLength={40} onChange={(e) => setName(e.target.value)} /></label><Guide {...{ guide, set }} /></Body>
    <Bar back="Back" onBack={() => setBack(true)} sum={`${name}, from ${plural(from.length, 'clip')}`}><button className="primary auto-go" disabled={!name.trim()} onClick={save}><Check size={18} />Save style</button></Bar></>;
  const remove = () => { if (window.confirm(`Delete the style "${style.name}"? This can't be undone. Clips you already made stay.`)) call('styleDelete', style.id).then(() => open(null), fail(toast)); };
  return <><Body side={from.length > 0 && <Examples {...{ from, cannot }} />}>
    <div className="row"><h1 className="grow cut">{style.name}</h1><button className="ghost" onClick={() => call('styleSave', style.id, { copy: true }).then((s) => { toast({ text: `Made "${s.name}"` }); pick(s); open(s.id); }, fail(toast))}><Copy size={15} />Copy</button>{!style.ready && <button className="ghost danger" onClick={remove}><Trash2 size={15} />Delete</button>}</div>
    {style.ready ? <p className="dim">This one came with Harvest. Change anything and it's saved as a style of your own.</p> : <label><h2>Name</h2><input className="sty-name" value={name} maxLength={40} onChange={(e) => { setChanged(true); setName(e.target.value); }} /></label>}
    {taste && <Tuned id={style.id} taste={taste} tell={tell} />}
    <div className="sty-field"><h2>What it does</h2>{!style.guide && <p className="dim">For now it brings back the choices you saved with it. Fill in a line and it follows that too.</p>}<Guide {...{ guide, set }} /></div></Body>
    <Bar back="Back" onBack={leave} sum=""><button className="primary auto-go" disabled={!changed || !name.trim()} onClick={save}><Check size={18} />{style.ready ? 'Save as my own' : 'Save changes'}</button></Bar></>;
}
