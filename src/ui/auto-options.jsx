// Auto Clipper, step 2: how the clips should come out. Every choice is remembered for next time.
import { EditedBy } from './ai.jsx';
import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, SlidersHorizontal, WandSparkles, X } from 'lucide-react';
import { call, time, useApp } from './lib.jsx';
import prefs from '../main/prefs.js';
import { find as styleOf } from '../main/styles.js';
import { Styles, StylePage, kept } from './auto-styles.jsx';
import { dims } from '../main/short-model.js';
import { PRESETS, captionLook } from '../main/caption-presets.js';
import { drawCaptionLook, loadCaptionFonts, stateOf } from './caption-draw.js';
import { AutoCaptions, SPOT_NAMES, useAutoCaptions } from './auto-captions.jsx';
import { sampleWords } from './caption-picker.jsx';

const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
const fail = (toast) => (e) => toast({ text: e.message, bad: true });
const CHOICES = ['autoLength', 'autoCount', 'autoFormat', 'autoCaptionStyle', 'autoStream', 'autoBrand', 'autoCaptionTweak'];
const pref = (id) => prefs.byId.get(id);
const least = (v) => Number(/^(\d+)-/.exec(v)?.[1] || 0);
export const setOf = (settings) => Object.fromEntries(CHOICES.map((k) => [k, settings[k]]));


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

// The user's brands. "New brand" goes to where they are made.
function BrandPick({ value, onChange }) {
  const { settings, go } = useApp(), list = settings.brands || [];
  return <label className="auto-brand"><span>Brand</span><select aria-label="Brand" value={value} title="How it looks: logo, captions and end card" onChange={(e) => (e.target.value === 'new' ? go({ view: 'settings', section: 'Brands' }) : onChange(e.target.value))}>
    <option value="">None</option>{list.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}<option value="new">{list.length ? 'Edit or add brands' : 'New brand'}</option></select></label>;
}


// How loud everything but the voices is. Kept when the slider is let go.
function GameSound({ value, onChange }) {
  const [now, setNow] = useState(value), done = () => now !== value && onChange(now);
  useEffect(() => setNow(value), [value]);
  return <label className="auto-game" title={pref('gameSound').help}><input type="range" aria-label={pref('gameSound').name} min={0} max={100} step={5} value={now} onChange={(e) => setNow(Number(e.target.value))} onPointerUp={done} onKeyUp={done} onBlur={done} /><span className="num">{now === 100 ? 'As it is' : now ? `${now}%` : 'Voices only'}</span></label>;
}

// ---------- what the captions look like ----------
const SAMPLE = ['wait', 'that', 'was', 'insane'], SAY = 0.42;
// people: the sample is said by one person and then by another, each in their color.
function say(ctx, look, words, t, at, people) {
  const s = captionLook(look), said = words?.length > 1 ? words : SAMPLE, list = said.slice(0, Math.min(said.length, Math.max(2, Math.min(4, look.words || s.words)))).map((text) => ({ text })), who = people ? Math.floor(t / (list.length * SAY + 0.9)) % 2 : 0;
  if (who) list.forEach((w) => { w.who = who; });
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
function Sample({ clip, shape, look, words, people }) {
  const { base } = useApp(), ref = useRef(), now = useRef({}), [W, H] = dims({ shape });
  now.current = { look, words, people };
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
      if (ready && now.current.look) say(c, now.current.look, now.current.words, still ? SAY * 1.6 : ms / 1000, { W, H, y: now.current.look.y ?? 0.66 }, now.current.people);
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

export function Options({ picked, find, setFind, onBack, onMake, blocked }) {
  const { settings, setSettings } = useApp(), { now, tooLong, length } = useChoices(picked), [dialog, setDialog] = useState(null), [words, setWords] = useState(null), clip = picked[0];
  const caps = useAutoCaptions(), style = styleOf(settings, settings.autoStyle), [page, setPage] = useState(kept.page), open = (p) => { kept.page = p; setPage(p); };
  // The previews say the clip's own words, once it was listened to.
  useEffect(() => { let here = true; setWords(null); if (clip && !clip.gone) call('shortGet', clip.id).then((s) => here && s.words && setWords(sampleWords(s.words)), () => {}); return () => { here = false; }; }, [clip?.id]);
  const known = useMemo(() => new Map([...caps.extras.map((x) => [x.id, x]), ...(settings.captionPresets || []).map((p) => [p.id, p]), ...PRESETS.map((p) => [p.id, { id: p.id, name: p.name, look: { style: p.id, color: p.color } }])]), [settings.captionPresets, JSON.stringify(caps.extras)]);
  const usual = ['auto', ...(settings.captionFavs || []), ...FIRST_TILES].filter((id, i, all) => known.has(id) && all.indexOf(id) === i).slice(0, 5);
  const tiles = usual.includes(caps.choice) || !known.has(caps.choice) ? usual : [usual[0], caps.choice, ...usual.slice(1, 4)];
  const count = now.autoCount, shape = { '9:16': 'tall', '1:1': 'square', '16:9': 'wide' }[now.autoFormat] || '', one = count === 1;
  if (page) return <StylePage key={page} page={page} open={open} now={now} find={find} setFind={setFind} />;
  return <>
    <div className="auto-two"><div className="auto-scroll">
      <div className="auto-title"><h1>Choose a style</h1><p className="dim grow">Pick one, or make your own from clips you like.</p></div>
      <div className="auto-options">
          <Styles style={style} open={open} setFind={setFind} find={find} />
                    <Row name="Clip length"><Seg id="autoLength" value={length} names={style?.guide?.length ? { auto: `From style, ${style.guide.length.join(' to ')}s` } : {}} off={tooLong} onChange={(v) => setSettings({ autoLength: v })} /></Row>
          <Row name="Number of clips"><Seg id="autoCount" value={count} onChange={(v) => setSettings({ autoCount: v })} /></Row>
          <Row name="Format"><Shapes value={now.autoFormat} onChange={(v) => setSettings({ autoFormat: v })} /></Row>
          <Row name="Edited by" hint="Uses your own plan"><EditedBy /></Row>
          <Row name="Type of stream"><select aria-label="Type of stream" value={now.autoStream} onChange={(e) => setSettings({ autoStream: e.target.value })}>{pref('autoStream').options.map(([o, l]) => <option key={o} value={o}>{l}</option>)}</select>
            {/* A brand brings its own captions, so a style picked before gives way to it. */}
            <BrandPick value={now.autoBrand} onChange={(v) => setSettings({ autoBrand: v, ...(v && now.autoCaptionStyle !== 'off' ? { autoCaptionStyle: 'auto' } : {}) })} /></Row>
          <Row name="Language" hint={settings.captionLanguage === 'other' ? 'More mistakes. 290 MB, once' : 'Spoken in the video'}><select aria-label={pref('captionLanguage').name} title={pref('captionLanguage').help} value={settings.captionLanguage} onChange={(e) => setSettings({ captionLanguage: e.target.value })}>{pref('captionLanguage').options.map(([o, l]) => <option key={o} value={o}>{l}</option>)}</select></Row>
          <Row name="Game sound" hint={settings.gameSound < 100 ? 'Laughs get quieter too' : 'Behind the voices'}><GameSound value={settings.gameSound} onChange={(gameSound) => setSettings({ gameSound })} /></Row>
          <section className="auto-caps"><header><h2>Captions</h2><span className="grow" /><button className="ghost" disabled={!caps.value} title={caps.value ? 'Font, size, colors, position, words shown' : 'Captions are off'} onClick={() => setDialog('adjust')}><SlidersHorizontal size={16} />Adjust captions</button><button className="ghost" onClick={() => setDialog('styles')}>See all {PRESETS.length}</button></header><div className="auto-looks">{tiles.map((id) => { const x = known.get(id), on = caps.choice === id; return <Tile key={id} name={x.name} look={on && caps.value ? caps.value : x.look} words={words} on={on} onPick={() => !on && caps.pick(id)} />; })}<button className="auto-look off" aria-pressed={caps.choice === 'off'} onClick={() => caps.pick('off')}><i><X size={20} /></i><span>Off</span></button></div></section>
          {caps.value && <Row name="Where captions go" hint={caps.spotHint}><div className="seg" role="group" aria-label="Where captions go">{SPOT_NAMES.map(([k, l]) => <button key={k} aria-pressed={k === caps.spot} onClick={() => caps.setSpot(k)}>{l}</button>)}</div></Row>}
          {caps.value && <Row name="Caption colors" hint="When more people talk"><div className="seg" role="group" aria-label={pref('captionSpeakers').name} title={pref('captionSpeakers').help}>{[[false, 'Same for everyone'], [true, 'One for each person']].map(([v, l]) => <button key={l} aria-pressed={v === !!settings.captionSpeakers} onClick={() => setSettings({ captionSpeakers: v })}>{l}</button>)}</div></Row>}
          <Row name="Find moments" hint="Optional"><input value={find} maxLength={500} onChange={(e) => setFind(e.target.value)} placeholder='Like "every time he loses it at chat"' aria-label="Find moments (optional)" /></Row>
      </div>
    </div>
    <aside><Sample clip={clip} shape={now.autoFormat} look={caps.value} words={words} people={settings.captionSpeakers} /><p className="dim">Live preview, from your video</p></aside></div>
    <footer className="auto-bar"><button className="ghost" onClick={onBack}><ArrowLeft size={17} />Back</button><span className="grow" />
      <span className="dim auto-sum">{blocked || `${plural(picked.length, 'video')}, ${count ? `up to ${count} ` : ''}${shape} video${one ? '' : 's'}${picked.length > 1 && count ? ' each' : ''}, ${style ? style.name : caps.value ? `${caps.name} captions` : 'no captions'}`}</span>
      <button className="primary auto-go" disabled={!!blocked} onClick={onMake}><WandSparkles size={18} />Make clips</button></footer>
    {dialog && <StyleDialog part={dialog} caps={caps} words={words} clip={clip} shape={now.autoFormat} onClose={() => setDialog(null)} />}
  </>;
}
