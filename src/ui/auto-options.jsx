// Auto Clipper, step 2: how the clips should come out. Every choice is remembered for next time.
import { EditedBy } from './ai.jsx';
import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, Pencil, RotateCcw, Save, SlidersHorizontal, Trash2, WandSparkles, X } from 'lucide-react';
import { call, time, useApp } from './lib.jsx';
import prefs from '../main/prefs.js';
import { dims } from '../main/short-model.js';
import { PRESETS, captionLook } from '../main/caption-presets.js';
import { drawCaptionLook, loadCaptionFonts, stateOf } from './caption-draw.js';
import { AutoCaptions, useAutoCaptions } from './auto-captions.jsx';
import { sampleWords } from './caption-picker.jsx';

const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
const fail = (toast) => (e) => toast({ text: e.message, bad: true });
const CHOICES = ['autoLength', 'autoCount', 'autoFormat', 'autoCaptionStyle', 'autoStream', 'autoBrand', 'autoCaptionTweak'];
const pref = (id) => prefs.byId.get(id);
const least = (v) => Number(/^(\d+)-/.exec(v)?.[1] || 0);
const setOf = (settings) => Object.fromEntries(CHOICES.map((k) => [k, settings[k]]));


// The choices as they are now, with what no longer fits left out.
export function useChoices(picked) {
  const { settings } = useApp(), brand = (settings.brands || []).find((b) => b.id === settings.autoBrand), now = { ...setOf(settings), autoBrand: brand ? brand.id : '' };
  const longest = Math.max(0, ...picked.map((c) => c.duration)), tooLong = (v) => (picked.length && least(v) > longest ? `your clip is only ${time(longest)}` : null);
  // A remembered length this clip can't have counts as Auto, without forgetting it.
  return { now, tooLong, length: tooLong(now.autoLength) ? 'auto' : now.autoLength };
}

const SHAPE = { '9:16': 'Tall 9:16', '1:1': 'Square 1:1', '16:9': 'Wide 16:9' };
function Seg({ id, value, onChange, off = () => null, names = {} }) {
  const p = pref(id), listed = p.options.some(([o]) => o === value);
  return <div className="seg" role="group" aria-label={p.name}>{p.options.map(([o, l]) => { const why = off(o); return <button key={o} aria-pressed={o === value} disabled={!!why} title={why ? `Not possible: ${why}` : undefined} onClick={() => onChange(o)}>{names[o] || l}</button>; })}{!listed && <button aria-pressed="true">Up to {value}</button>}</div>;
}
function Shapes({ value, onChange }) {
  return <div className="auto-shapes" role="group" aria-label={pref('autoFormat').name}>{pref('autoFormat').options.map(([o, l]) => <button key={o} aria-pressed={o === value} onClick={() => onChange(o)}>{SHAPE[o] && <i style={{ aspectRatio: o.replace(':', ' / ') }} />}{SHAPE[o] || l}</button>)}</div>;
}
const Row = ({ name, hint, children }) => <div className="auto-row"><div><h3>{name}</h3>{hint && <p className="dim">{hint}</p>}</div><div>{children}</div></div>;

// The user's own named sets of choices. Without `use` (in Settings) they can only be renamed and deleted.
function useName() {
  const { toast } = useApp();
  return (id, preset) => call('autoPreset', id, preset).catch((e) => { fail(toast)(e); throw e; });
}
function Named({ value = '', label, onDone, onStop }) {
  const [name, setName] = useState(value);
  return <form className="row" onSubmit={(e) => { e.preventDefault(); if (name.trim()) onDone(name.trim()); }}><input autoFocus value={name} maxLength={40} placeholder="Name this preset" aria-label="Preset name" onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === 'Escape' && onStop()} /><button disabled={!name.trim()}>{label}</button><button type="button" className="ghost" onClick={onStop}>Cancel</button></form>;
}
function Presets({ now, find, use }) {
  const { settings } = useApp(), list = settings.autoPresets || [], save = useName(), [naming, setNaming] = useState(null), [picked, setPicked] = useState('');
  const on = list.find((p) => p.id === picked), same = on && Object.entries(on.set).every(([k, v]) => now[k] === v) && (on.find || '') === find.trim();
  if (naming) return <Named value={naming === 'new' ? '' : on?.name} label={naming === 'new' ? 'Save' : 'Rename'} onStop={() => setNaming(null)} onDone={(name) => save(naming === 'new' ? null : on.id, naming === 'new' ? { name, set: now, find } : { name }).then((l) => { if (naming === 'new') setPicked(l.at(-1).id); setNaming(null); }, () => {})} />;
  return <div className="row">
    {list.length > 0 && <select aria-label="Preset" value={same ? picked : ''} onChange={(e) => { const p = list.find((x) => x.id === e.target.value); setPicked(e.target.value); if (p) use(p); }}><option value="" disabled>Preset: none</option>{list.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select>}
    {same && <><button className="icon ghost" aria-label={`Rename ${on.name}`} title="Rename this preset" onClick={() => setNaming('name')}><Pencil size={15} /></button><button className="icon ghost" aria-label={`Delete ${on.name}`} title="Delete this preset" onClick={() => { if (window.confirm(`Delete the preset "${on.name}"?`)) save(on.id, null).catch(() => {}); }}><Trash2 size={15} /></button></>}
    {!same && <button className="ghost" onClick={() => setNaming('new')}><Save size={15} />Save as preset</button>}
  </div>;
}
// In Settings, above the choices themselves.
export function PresetList() {
  const { settings, go } = useApp(), list = settings.autoPresets || [], save = useName(), [naming, setNaming] = useState(null);
  const say = (p) => [...CHOICES.filter((k) => k !== 'autoBrand' && p.set?.[k] !== undefined && p.set[k] !== pref(k).default).map((k) => pref(k).options.find(([o]) => o === p.set[k])?.[1] ?? p.set[k]), ...(settings.brands || []).filter((b) => b.id === p.set?.autoBrand).map((b) => `brand ${b.name}`)].join(', ') || 'Everything on Auto';
  return <div className="setting stacked"><div><h3>Your presets</h3><p className="dim">{list.length ? 'Pick one on the Auto Clipper page.' : 'None yet. Make your choices on the Auto Clipper page and press "Save as preset".'}</p></div>
    {list.map((p) => <div key={p.id} className="row">{naming === p.id ? <Named value={p.name} label="Rename" onStop={() => setNaming(null)} onDone={(name) => save(p.id, { name }).then(() => setNaming(null), () => {})} />
      : <><span className="grow"><strong>{p.name}</strong> <span className="dim">{say(p)}{p.find ? `, "${p.find}"` : ''}</span></span><button onClick={() => setNaming(p.id)}><Pencil size={15} />Rename</button><button className="danger" onClick={() => { if (window.confirm(`Delete the preset "${p.name}"?`)) save(p.id, null).catch(() => {}); }}><Trash2 size={15} />Delete</button></>}</div>)}
    {!list.length && <button onClick={() => go({ view: 'auto' })}>Open Auto Clipper</button>}</div>;
}

// The user's brands. "New brand" goes to where they are made.
function BrandPick({ value, onChange }) {
  const { settings, go } = useApp(), list = settings.brands || [];
  return <label className="auto-brand"><span>Brand</span><select aria-label="Brand" value={value} title="How it looks: logo, captions and end card" onChange={(e) => (e.target.value === 'new' ? go({ view: 'settings', section: 'Brands' }) : onChange(e.target.value))}>
    <option value="">None</option>{list.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}<option value="new">{list.length ? 'Edit or add brands' : 'New brand'}</option></select></label>;
}


// ---------- what the captions look like ----------
const SAMPLE = ['wait', 'that', 'was', 'insane'], SAY = 0.42;
function say(ctx, look, words, t, at) {
  const s = captionLook(look), said = words?.length > 1 ? words : SAMPLE, list = said.slice(0, Math.min(said.length, Math.max(2, Math.min(4, look.words || s.words)))).map((text) => ({ text }));
  return drawCaptionLook(ctx, s, (look.size || 1) * (at.fit || 1), list, stateOf(s, { from: 0, words: list.map((w, k) => ({ ...w, from: k * SAY })) }, t % (list.length * SAY + 0.9)), at);
}
function Tile({ look, name, words, on, onPick }) {
  const ref = useRef();
  useEffect(() => {
    let here = true;
    loadCaptionFonts().then(() => {
      const c = here && ref.current?.getContext('2d');
      if (!c) return;
      for (let i = 0, fit = 1; i < 5; i++) {
        c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, 256, 144); c.setTransform(0.4, 0, 0, 0.4, 0, 0);
        const at = say(c, { ...look, size: 1 }, words, SAY * 1.6, { W: 640, H: 360, y: 0.5, fit });
        if (!at || at.h <= 310) break;
        fit *= Math.max(0.5, 310 / at.h);
      }
    });
    return () => { here = false; };
  }, [JSON.stringify(look), words]);
  return <button className="auto-look" aria-pressed={on} onClick={onPick} title={name}><canvas ref={ref} width={256} height={144} /><span>{name}</span></button>;
}
// The first picked clip's picture in the shape that was picked, with the captions as they are now.
function Sample({ clip, shape, look, words }) {
  const { base } = useApp(), ref = useRef(), now = useRef({}), [W, H] = dims({ shape });
  now.current = { look, words };
  useEffect(() => {
    const img = new Image(), still = matchMedia('(prefers-reduced-motion: reduce)').matches; let raf, last = 0, ready = false;
    if (clip) img.src = `${base}/thumb/${clip.id}`;
    loadCaptionFonts().then(() => { ready = true; });
    const loop = (ms) => {
      raf = requestAnimationFrame(loop);
      const c = ref.current?.getContext('2d');
      if (!c || ms - last < 50) return;
      last = ms; c.setTransform(ref.current.width / W, 0, 0, ref.current.height / H, 0, 0); c.fillStyle = '#1f1f22'; c.fillRect(0, 0, W, H);
      if (img.naturalWidth) { const k = Math.max(W / img.naturalWidth, H / img.naturalHeight), w = img.naturalWidth * k, h = img.naturalHeight * k; c.drawImage(img, (W - w) / 2, (H - h) / 2, w, h); }
      if (ready && now.current.look) say(c, now.current.look, now.current.words, still ? SAY * 1.6 : ms / 1000, { W, H, y: now.current.look.y ?? 0.66 });
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [clip?.id, W, H]);
  return <canvas ref={ref} className="auto-sample" width={W / 2} height={H / 2} style={{ aspectRatio: `${W} / ${H}` }} role="img" aria-label="Preview of the format and captions" />;
}

function StyleDialog({ part, caps, words, clip, shape, onClose }) {
  const ref = useRef();
  useEffect(() => { ref.current.showModal(); }, []);
  return <dialog ref={ref} className="auto-dialog" data-part={part} aria-label={part === 'styles' ? 'Caption styles' : 'Adjust captions'} onClose={onClose} onKeyDown={(e) => e.stopPropagation()} onClick={(e) => e.target === ref.current && onClose()}>
    <header><div className="grow"><h2>{part === 'styles' ? 'Caption styles' : 'Adjust captions'}</h2><p className="dim">{part === 'styles' ? 'Click one to use it. The star keeps it in your favorites.' : `Changes to ${caps.name}, for your auto clips only.`}</p></div><button className="icon ghost" onClick={onClose} aria-label="Close"><X size={18} /></button></header>
    <div className="auto-dialog-body"><AutoCaptions words={words} caps={caps} /><Sample clip={clip} shape={shape} look={caps.value} words={words} /></div>
    <footer><span className="grow" /><button className="primary" onClick={onClose}>Done</button></footer>
  </dialog>;
}

const FIRST_TILES = ['clean', 'pop', 'key', 'sing', 'gaming'];

export function Options({ picked, find, setFind, onBack, onMake, blocked, ai }) {
  const { settings, setSettings } = useApp(), { now, tooLong, length } = useChoices(picked), [dialog, setDialog] = useState(null), [words, setWords] = useState(null), clip = picked[0];
  const caps = useAutoCaptions();
  // The previews say the clip's own words, once it was listened to.
  useEffect(() => { let here = true; setWords(null); if (clip && !clip.gone) call('shortGet', clip.id).then((s) => here && s.words && setWords(sampleWords(s.words)), () => {}); return () => { here = false; }; }, [clip?.id]);
  const known = useMemo(() => new Map([...caps.extras.map((x) => [x.id, x]), ...(settings.captionPresets || []).map((p) => [p.id, p]), ...PRESETS.map((p) => [p.id, { id: p.id, name: p.name, look: { style: p.id, color: p.color } }])]), [settings.captionPresets, JSON.stringify(caps.extras)]);
  const usual = ['auto', ...(settings.captionFavs || []), ...FIRST_TILES].filter((id, i, all) => known.has(id) && all.indexOf(id) === i).slice(0, 5);
  const tiles = usual.includes(caps.choice) || !known.has(caps.choice) ? usual : [usual[0], caps.choice, ...usual.slice(1, 4)];
  const count = now.autoCount, shape = { '9:16': 'tall', '1:1': 'square', '16:9': 'wide' }[now.autoFormat] || '', one = count === 1;
  return <>
    <div className="auto-two"><div className="auto-scroll">
      <div className="auto-title"><h1>How should they look?</h1><p className="dim grow">Leave anything on Auto and {ai} decides.</p>
        <Presets now={now} find={find} use={(p) => { setSettings({ autoCaptionTweak: '', ...prefs.valid(p.set), ...(p.set.autoBrand === '' ? { autoBrand: '' } : {}) }); setFind(p.find || ''); }} /></div>
      <div className="auto-options">
                    <Row name="Clip length"><Seg id="autoLength" value={length} off={tooLong} onChange={(v) => setSettings({ autoLength: v })} /></Row>
          <Row name="Number of clips"><Seg id="autoCount" value={count} onChange={(v) => setSettings({ autoCount: v })} /></Row>
          <Row name="Format"><Shapes value={now.autoFormat} onChange={(v) => setSettings({ autoFormat: v })} /></Row>
          <Row name="Edited by" hint="Uses your own plan"><EditedBy /></Row>
          <Row name="Type of stream"><select aria-label="Type of stream" value={now.autoStream} onChange={(e) => setSettings({ autoStream: e.target.value })}>{pref('autoStream').options.map(([o, l]) => <option key={o} value={o}>{l}</option>)}</select>
            {/* A brand brings its own captions, so a style picked before gives way to it. */}
            <BrandPick value={now.autoBrand} onChange={(v) => setSettings({ autoBrand: v, ...(v && now.autoCaptionStyle !== 'off' ? { autoCaptionStyle: 'auto' } : {}) })} /></Row>
          <section className="auto-caps"><header><h2>Captions</h2><span className="grow" /><button className="ghost" disabled={!caps.value} title={caps.value ? 'Font, size, colors, position, words shown' : 'Captions are off'} onClick={() => setDialog('adjust')}><SlidersHorizontal size={16} />Adjust captions</button><button className="ghost" onClick={() => setDialog('styles')}>See all {PRESETS.length}</button></header><div className="auto-looks">{tiles.map((id) => { const x = known.get(id), on = caps.choice === id; return <Tile key={id} name={x.name} look={on && caps.value ? caps.value : x.look} words={words} on={on} onPick={() => !on && caps.pick(id)} />; })}<button className="auto-look off" aria-pressed={caps.choice === 'off'} onClick={() => caps.pick('off')}><i><X size={20} /></i><span>Off</span></button></div></section>
          <Row name="Find moments" hint="Optional"><input value={find} maxLength={500} onChange={(e) => setFind(e.target.value)} placeholder='Like "every time he loses it at chat"' aria-label="Find moments (optional)" /></Row>
      </div>
    </div>
    <aside><Sample clip={clip} shape={now.autoFormat} look={caps.value} words={words} /><p className="dim">Live preview, from your video</p></aside></div>
    <footer className="auto-bar"><button className="ghost" onClick={onBack}><ArrowLeft size={17} />Back</button><span className="grow" />
      <span className="dim auto-sum">{blocked || `${plural(picked.length, 'video')}, ${count ? `up to ${count} ` : ''}${shape} video${one ? '' : 's'}${picked.length > 1 && count ? ' each' : ''}, ${caps.value ? `${caps.name} captions` : 'no captions'}`}</span>
      <button className="primary auto-go" disabled={!!blocked} onClick={onMake}><WandSparkles size={18} />Make clips</button></footer>
    {dialog && <StyleDialog part={dialog} caps={caps} words={words} clip={clip} shape={now.autoFormat} onClose={() => setDialog(null)} />}
  </>;
}
