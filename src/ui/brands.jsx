// Settings, Brands: the one place a brand is made and changed. What it does to a video is drawn by the same code as the video.
import { useEffect, useRef, useState } from 'react';
import { ImagePlus, Plus, Trash2 } from 'lucide-react';
import { call, useApp } from './lib.jsx';
import { drawEnd, drawText, loadFonts, loadLogo } from './short-draw.js';
import { CAPTION_STYLES } from '../main/caption-presets.js';
import { logoAt, logoBox } from '../main/brand.js';
import { SHAPES } from '../main/short-model.js';
import { CaptionPicker } from './caption-picker.jsx';
import '@fontsource-variable/montserrat/wght.css';
import './shorts.css';
import './brands.css';

const CORNERS = [['Top left', 0, 0], ['Top right', 1, 0], ['Bottom left', 0, 1], ['Bottom right', 1, 1]];
const LINE = ['this', 'is', 'wild'];

function Preview({ shape, brand, end, beat, back, ready, onMove }) {
  const canvas = useRef(), grab = useRef(null), [W, H] = SHAPES[shape], logo = !end && brand.logo;
  useEffect(() => {
    const c = canvas.current.getContext('2d'), k = canvas.current.width / W, e = { shape, brand, captions: { size: 1, y: 0.72, ...brand.captions }, tag: { on: false } };
    c.setTransform(k, 0, 0, k, 0, 0);
    if (end) return drawEnd(c, e);
    c.fillStyle = '#1f1f22'; c.fillRect(0, 0, W, H);
    if (back) { const z = Math.max(W / back.width, H / back.height); c.drawImage(back, (W - back.width * z) / 2, (H - back.height * z) / 2, back.width * z, back.height * z); }
    drawText(c, e, { page: { words: LINE.map((text) => ({ text })) }, word: beat % LINE.length, pop: 5 });
  }, [shape, brand, end, beat, back, ready]);
  const at = (e) => { const r = canvas.current.getBoundingClientRect(); return [((e.clientX - r.left) / r.width) * W, ((e.clientY - r.top) / r.height) * H]; };
  const down = (e) => {
    if (!logo) return;
    const [x, y] = at(e), b = logoBox(logo, [W, H]);
    if (x < b.x - 30 || y < b.y - 30 || x > b.x + b.w + 30 || y > b.y + b.h + 30) return;
    grab.current = [x - b.x, y - b.y]; e.currentTarget.setPointerCapture(e.pointerId);
  };
  const move = (e) => { if (!grab.current) return; const [x, y] = at(e); onMove(logoAt(logo, [W, H], x - grab.current[0], y - grab.current[1])); };
  return <figure><canvas ref={canvas} width={W / 2} height={H / 2} style={{ aspectRatio: `${W} / ${H}`, cursor: logo ? 'grab' : 'default' }} aria-label={`Preview in ${shape}`} onPointerDown={down} onPointerMove={move} onPointerUp={() => { grab.current = null; }} onPointerCancel={() => { grab.current = null; }} /><figcaption className="dim">{shape}</figcaption></figure>;
}

const Row = ({ name, help, children }) => <div className="setting"><div><h3>{name}</h3>{help && <p className="dim">{help}</p>}</div>{children}</div>;
const Slide = ({ name, value, min, max, onChange }) => <span className="row"><input type="range" aria-label={name} min={min} max={max} value={Math.round(value * 100)} onChange={(e) => onChange(Number(e.target.value) / 100)} /><span className="num dim brand-pct">{Math.round(value * 100)}%</span></span>;
const Color = ({ name, value, onChange }) => <label className="brand-color"><input type="color" aria-label={name} value={value} onChange={(e) => onChange(e.target.value)} />{name}</label>;

// A picked style's place and number of words count for the brand only when they are part of the look; else each video keeps its own.
const own = (look) => { const s = CAPTION_STYLES[look.style], { y, words, ...rest } = look; return { ...rest, y: y === 0.66 ? undefined : y, words: words === 3 && s.words === 3 ? undefined : words }; };

function Edit({ start, onGone }) {
  const { toast } = useApp(), [brand, setBrand] = useState(start), [end, setEnd] = useState(false), [beat, setBeat] = useState(0), [back, setBack] = useState(null), [ready, setReady] = useState(0), wait = useRef(null);
  const { base } = useApp(), { logo, captions, end: card } = brand, bad = (e) => toast({ text: e.message, bad: true });
  // Kept as you go, a moment after the last change.
  const flush = () => { const w = wait.current; if (!w) return Promise.resolve(); clearTimeout(w.timer); wait.current = null; return call('brandSave', start.id, w.next).catch(bad); };
  const set = (patch) => setBrand((b) => { const next = { ...b, ...patch }; clearTimeout(wait.current?.timer); wait.current = { next, timer: setTimeout(flush, 300) }; return next; });
  const cap = (p) => { setEnd(false); set({ captions: { ...captions, ...p } }); }, last = (p) => { setEnd(true); set({ end: { ...card, ...p } }); }, mark = (p) => { setEnd(false); set({ logo: { ...logo, ...p } }); };
  useEffect(() => {
    const t = setInterval(() => setBeat((n) => n + 1), 700);
    loadFonts().then(() => setReady((n) => n + 1));
    // A picture of the newest clip behind it, where there is one.
    call('clipList').then((l) => { if (!l[0]) return; const i = new Image(); i.onload = () => setBack(i); i.src = `${base}/thumb/${l[0].id}`; }, () => {});
    return () => { clearInterval(t); flush(); };
  }, []);
  useEffect(() => { loadLogo(brand).then(() => setReady((n) => n + 1), bad); }, [logo?.file]);
  const pick = async () => {
    await flush();
    const r = await call('brandPickLogo', start.id).catch(bad);
    if (!r) return;
    setBrand(r.brand); setEnd(false);
    if (!r.clear) toast({ text: 'This PNG has no see-through parts, so its background shows too' });
  };
  const gone = () => { if (!window.confirm(`Delete the brand "${brand.name}"? Videos and edits made with it stay as they are.`)) return; clearTimeout(wait.current?.timer); wait.current = null; call('brandDelete', start.id).then(onGone, bad); };

  return <div className="brand">
    <div className="brand-show">
      <div className="row"><h3 className="grow">Preview</h3><div className="seg" role="group" aria-label="Preview"><button aria-pressed={!end} onClick={() => setEnd(false)}>Video</button><button aria-pressed={end} disabled={!card.on} onClick={() => setEnd(true)}>End card</button></div></div>
      <div className="brand-shapes">{Object.keys(SHAPES).map((s) => <Preview key={s} shape={s} brand={brand} end={end && card.on} beat={beat} back={back} ready={ready} onMove={mark} />)}</div>
    </div>
    <Row name="Name"><input value={brand.name} maxLength={40} aria-label="Name of the brand" onChange={(e) => set({ name: e.target.value })} /></Row>
    <Row name="Logo" help="A PNG with a see-through background looks best. The app keeps its own copy."><span className="row"><button onClick={pick}><ImagePlus size={15} />{logo ? 'Replace' : 'Choose a PNG'}</button>{logo && <button className="ghost" onClick={() => set({ logo: null })}>Remove</button>}</span></Row>
    {logo && <>
      <Row name="Logo position" help="Or drag it in the preview."><div className="brand-corners" role="group" aria-label="Logo position">{CORNERS.map(([n, x, y]) => <button key={n} aria-label={n} title={n} aria-pressed={logo.x === x && logo.y === y} onClick={() => mark({ x, y })}><i style={{ [x ? 'right' : 'left']: 4, [y ? 'bottom' : 'top']: 4 }} /></button>)}</div></Row>
      <Row name="Logo size"><Slide name="Logo size" min={5} max={60} value={logo.size} onChange={(size) => mark({ size })} /></Row>
      <Row name="Logo opacity"><Slide name="Logo opacity" min={10} max={100} value={logo.opacity} onChange={(opacity) => mark({ opacity })} /></Row>
    </>}
    <div className="setting stacked"><div><h3>Captions</h3></div><CaptionPicker value={captions} pick={(_, look) => cap(own(look))} change={cap} /></div>
    <Row name="End card" help="Shown after the video, with your logo and one line of text."><input type="checkbox" role="switch" className="switch" aria-label="End card" checked={card.on} onChange={(e) => { const on = e.target.checked; set({ end: { ...card, on } }); setEnd(on); }} /></Row>
    {card.on && <>
      <Row name="End card text"><input value={card.text} maxLength={80} placeholder="Follow for more" aria-label="End card text" onChange={(e) => last({ text: e.target.value })} /></Row>
      <Row name="End card background"><Color name="Color" value={card.color} onChange={(color) => last({ color })} /></Row>
      <Row name="End card length"><div className="seg" role="group" aria-label="End card length">{[1, 1.5, 2, 2.5, 3].map((secs) => <button key={secs} aria-pressed={card.secs === secs} onClick={() => last({ secs })}>{secs} s</button>)}</div></Row>
    </>}
    <button className="danger brand-gone" onClick={gone}><Trash2 size={15} />Delete this brand</button>
  </div>;
}

export function Brands() {
  const { settings, toast } = useApp(), list = settings.brands || [], [at, setAt] = useState(list[0]?.id), on = list.find((b) => b.id === at) || list[0];
  const make = () => call('brandNew').then((b) => setAt(b.id), (e) => toast({ text: e.message, bad: true }));
  if (!on) return <div className="empty"><h3>No brands yet</h3><p>A brand is how your videos look: your logo, your captions and an end card. Make one and put it on any video in one press.</p><button className="primary" onClick={make}><Plus size={16} />New brand</button></div>;
  return <>
    <p className="dim">How your videos look. Pick one under "Brand" in the Auto Clipper or the Editor. Videos you already made stay as they are.</p>
    <div className="brand-list" role="group" aria-label="Your brands">{list.map((b) => <button key={b.id} aria-pressed={b === on} onClick={() => setAt(b.id)}>{b.name}</button>)}<button className="ghost" onClick={make}><Plus size={15} />New brand</button></div>
    <Edit key={on.id} start={on} onGone={() => setAt(null)} />
  </>;
}
