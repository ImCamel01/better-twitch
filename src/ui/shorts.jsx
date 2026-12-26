import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowRight, ChevronLeft, Clapperboard, Ear, EarOff, ExternalLink, FolderOpen, GripVertical, Pause, Pencil, Play, Plus, Scissors, Search, Smartphone, Trash2, Undo2, X } from 'lucide-react';
import { call, clamp, date, size as bytes, time, useApp, useEvent, useKeys } from './lib.jsx';
import { H, LAYOUTS, MIN, NEEDS_CAM, W, bleeped, boxes, isSwear, layoutOf, lookOf, pages, retype, setSwears, split, state, tidy, tighten, timing, toOut } from '../main/short-model.js';
import { CAPTION_STYLES, COLORS, HOOK_STYLES, drawPicture, drawText, loadFonts } from './short-draw.js';
import { active, addShorts, stopShort, useJobs } from './short-queue.js';
import '@fontsource-variable/montserrat/wght.css';
import { Place } from './place.jsx';
import './shorts.css';

const pct = (n) => `${n * 100}%`;
const secs = (s) => `${time(s)}.${Math.floor((s % 1) * 10)}`;
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
const fail = (toast) => (e) => toast({ text: e.message, bad: true });

function Slider({ label, value, min, max, step = 0.01, onChange, show = (v) => `${Math.round(v * 100)}%` }) {
  return <label className="slide"><span>{label}</span><input type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} /><span className="num dim">{show(value)}</span></label>;
}
const Pick = ({ label, value, options, onChange }) => <div className="seg" role="group" aria-label={label}>{options.map(([k, l]) => <button key={k} aria-pressed={value === k} onClick={() => onChange(k)}>{l}</button>)}</div>;
const Check = ({ on, onChange, children }) => <label className="check"><input type="checkbox" checked={on} onChange={(e) => onChange(e.target.checked)} />{children}</label>;

// A small drawing of each layout, so it can be picked by eye.
function LayoutIcon({ k }) {
  const face = <circle r="3.4" />;
  return <svg viewBox="0 0 27 48" aria-hidden="true"><rect className="scr" width="27" height="48" rx="3" />
    {k === 'split' && <><rect className="cam" width="27" height="17" rx="3" /><g transform="translate(13.5 9)">{face}</g></>}
    {k === 'fill' && <path d="M5 38l6-9 5 6 3-4 4 7z" />}
    {k === 'fit' && <><rect className="game" y="16" width="27" height="15" /><path d="M7 28l5-7 4 5 2-3 3 5z" /></>}
    {k === 'pip' && <><path d="M5 40l6-9 5 6 3-4 4 7z" /><rect className="cam" x="13" y="5" width="11" height="9" rx="1.5" /><g transform="translate(18.5 9.5) scale(.7)">{face}</g></>}
    {k === 'cam' && <><rect className="cam" width="27" height="48" rx="3" /><g transform="translate(13.5 22) scale(2)">{face}</g></>}</svg>;
}

// The original picture, with the facecam box (yellow) and the part of the gameplay in use (white).
function Source({ edit, part, size, change, children, drawing, setDrawing }) {
  const ref = useRef(), drag = useRef(), [draft, setDraft] = useState(null);
  const at = (e) => { const r = ref.current.getBoundingClientRect(); return [clamp((e.clientX - r.left) / r.width, 0, 1), clamp((e.clientY - r.top) / r.height, 0, 1)]; };
  const layout = layoutOf(edit, part), show = boxes(edit, part, size.width, size.height), main = show.items.find((i) => !i.cam);
  const frac = (r) => ({ left: pct(r.x / size.width), top: pct(r.y / size.height), width: pct(r.w / size.width), height: pct(r.h / size.height) });
  const c = edit.cam;
  const down = (kind) => (e) => { if (e.button) return; e.preventDefault(); e.stopPropagation(); ref.current.setPointerCapture(e.pointerId); drag.current = { kind, from: at(e), cam: c, game: edit.game, moved: false }; };
  const move = (e) => {
    const d = drag.current; if (!d) return;
    const [x, y] = at(e), dx = x - d.from[0], dy = y - d.from[1];
    d.moved ||= Math.abs(dx) + Math.abs(dy) > 0.004;
    if (!d.moved) return;
    if (d.kind === 'draw') setDraft({ x: Math.min(x, d.from[0]), y: Math.min(y, d.from[1]), w: Math.abs(dx), h: Math.abs(dy) });
    if (d.kind === 'cam') change({ cam: { ...d.cam, x: clamp(d.cam.x + dx, 0, 1 - d.cam.w), y: clamp(d.cam.y + dy, 0, 1 - d.cam.h) } }, 'cam');
    if (d.kind === 'game') { const w = main.src.w / size.width / 2, h = main.src.h / size.height / 2; change({ game: { ...d.game, x: clamp(clamp(d.game.x, w, 1 - w) + dx, w, 1 - w), y: clamp(clamp(d.game.y, h, 1 - h) + dy, h, 1 - h) } }, 'game'); }
    if (/^[nesw]{2}$/.test(d.kind)) {
      let { x: l, y: t } = d.cam, r = l + d.cam.w, b = t + d.cam.h;
      if (d.kind.includes('w')) l = Math.min(x, r - 0.03); else r = Math.max(x, l + 0.03);
      if (d.kind.includes('n')) t = Math.min(y, b - 0.03); else b = Math.max(y, t + 0.03);
      change({ cam: { x: l, y: t, w: r - l, h: b - t } }, 'cam');
    }
  };
  const up = () => {
    const d = drag.current; drag.current = null;
    if (d?.kind === 'draw') { if (draft && draft.w > 0.03 && draft.h > 0.03) { change({ cam: draft }); setDrawing(false); } setDraft(null); }
  };
  return <div className="source" ref={ref} style={{ aspectRatio: `${size.width} / ${size.height}` }} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
    {children}
    {main && layout !== 'fit' && <div className="crop" style={frac(main.src)} onPointerDown={down('game')} title="Drag to choose which part of the gameplay shows" />}
    {c && !drawing && <div className={`cam ${NEEDS_CAM.includes(layout) ? '' : 'idle'}`} style={{ left: pct(c.x), top: pct(c.y), width: pct(c.w), height: pct(c.h) }} onPointerDown={down('cam')}><span>Facecam</span>{['nw', 'ne', 'sw', 'se'].map((k) => <i key={k} className={k} onPointerDown={down(k)} />)}</div>}
    {drawing && <div className="draw" onPointerDown={down('draw')}>{draft ? <i style={{ left: pct(draft.x), top: pct(draft.y), width: pct(draft.w), height: pct(draft.h) }} /> : <span>Drag a box around the facecam</span>}</div>}
  </div>;
}

function Timeline({ clip, edit, words, base, video, change, sel }) {
  const ref = useRef(), head = useRef(), drag = useRef(), D = clip.duration;
  useEffect(() => { let id; const f = () => { if (head.current && video.current) head.current.style.left = pct(video.current.currentTime / D); id = requestAnimationFrame(f); }; f(); return () => cancelAnimationFrame(id); }, [D]);
  const at = (e) => { const r = ref.current.getBoundingClientRect(); return clamp((e.clientX - r.left) / r.width, 0, 1) * D; };
  const down = (i, side) => (e) => { e.stopPropagation(); ref.current.setPointerCapture(e.pointerId); drag.current = { i, side }; video.current.pause(); };
  const move = (e) => {
    const d = drag.current; if (!d) return;
    const t = at(e); let to = t;
    if (d.i != null) {
      const p = edit.parts[d.i], before = edit.parts[d.i - 1]?.b ?? 0, after = edit.parts[d.i + 1]?.a ?? D;
      to = d.side === 'a' ? clamp(t, before, p.b - MIN * 2) : clamp(t, p.a + MIN * 2, after);
      change({ parts: edit.parts.map((x, k) => (k === d.i ? { ...x, [d.side]: to } : x)) }, `edge${d.i}${d.side}`);
      if (d.side === 'b') to -= 0.02;
    }
    video.current.currentTime = to;
  };
  return <div className="vstrip" ref={ref} onPointerDown={(e) => { if (e.button) return; ref.current.setPointerCapture(e.pointerId); drag.current = {}; video.current.currentTime = at(e); }} onPointerMove={move} onPointerUp={() => { drag.current = null; }} onPointerCancel={() => { drag.current = null; }}
    style={{ backgroundImage: `url(${base}/thumb/${clip.id}-strip)` }}>
    <div className="shade" />
    {edit.parts.map((p, i) => <div key={i} className={`vpart ${i === sel ? 'on' : ''}`} style={{ left: pct(p.a / D), width: pct((p.b - p.a) / D), backgroundImage: `url(${base}/thumb/${clip.id}-strip)`, backgroundSize: `${(D / (p.b - p.a)) * 100}% 100%`, backgroundPosition: `${D - (p.b - p.a) > 0.01 ? (p.a / (D - (p.b - p.a))) * 100 : 0}% 0` }}>
      <i className="a" onPointerDown={down(i, 'a')} /><i className="b" onPointerDown={down(i, 'b')} />{(p.zoom > 1 || p.speed !== 1 || p.layout) && <span className="num">{[p.layout && LAYOUTS[p.layout], p.zoom > 1 && `${p.zoom.toFixed(1)}x zoom`, p.speed !== 1 && `${p.speed}x speed`].filter(Boolean).join(', ')}</span>}</div>)}
    {(words || []).map((w, i) => <b key={i} className={bleeped(w) ? 'bad' : ''} style={{ left: pct(w.t / D), width: pct(w.d / D) }} />)}
    <u ref={head} />
  </div>;
}

function Words({ edit, words, setWords, seek, now, tm, marks }) {
  const list = useMemo(() => pages({ ...edit, audio: { ...edit.audio, mask: false } }, words, tm), [edit, words, tm]), [open, setOpen] = useState(null), box = useRef();
  const on = list.findIndex((p, i) => now >= p.from && now < (list[i + 1]?.from ?? Infinity));
  useEffect(() => { if (open == null) box.current?.children[on]?.scrollIntoView({ block: 'nearest' }); }, [on]);
  if (!list.length) return <p className="dim">Nobody talks in the part you kept.</p>;
  return <div className="words" ref={box}>{list.map((p, i) => { const text = words.slice(p.first, p.last + 1).map((w) => w.w).join(' '); return (
    <div key={`${p.first}-${text}`} className={i === on ? 'on' : ''}>
      <button className="plain num dim" onClick={() => seek(p.words[0].i)}>{secs(p.from)}</button>
      <input defaultValue={text} aria-label={`Caption at ${secs(p.from)}`} onFocus={() => { setOpen(p.first); seek(p.words[0].i); }} onKeyDown={(e) => { if (e.key === 'Enter') { e.stopPropagation(); const next = e.target.closest('.words > div').nextElementSibling?.querySelector('input'); e.target.blur(); next?.focus(); } if (e.key === 'Escape') { e.stopPropagation(); e.target.value = text; e.target.blur(); } }}
        onBlur={(e) => { if (e.target.value.trim() !== text) setWords(retype(words, p.first, p.last, e.target.value)); }} />
      {marks && open === p.first && <div className="chips">{words.slice(p.first, p.last + 1).map((w, k) => w.w && <button key={k} className={bleeped(w) ? 'on' : ''} aria-pressed={bleeped(w)} title={bleeped(w) ? 'Bleeped. Click to let it through' : 'Click to bleep this word'} onPointerDown={(e) => e.preventDefault()}
        onClick={() => { const v = !bleeped(w), { bleep, ...rest } = w; setWords(words.map((x, n) => (n === p.first + k ? (v === isSwear(w.w) ? rest : { ...rest, bleep: v }) : x))); }}>{bleeped(w) ? <EarOff size={12} /> : <Ear size={12} />}{w.w}</button>)}</div>}
    </div>); })}</div>;
}

const STEPS = {
  layout: ['Layout', 'Choose how the video fills a phone screen.'],
  captions: ['Captions', 'The words people say, on screen as they say them. Click a line to fix a word.'],
  hook: ['Hook', 'The line at the start that makes people stop scrolling.'],
  sound: ['Sound', 'Set the volume, and choose what happens to swearing.'],
};
const KEYS = Object.keys(STEPS);

export function Shorts({ clip: id, onClose }) {
  const { base, toast, settings, go } = useApp();
  const [s, setS] = useState(null), [missing, setMissing] = useState(null), [doc, setDoc] = useState(null), [tab, setTab] = useState('layout'), [sent, setSent] = useState(null), [sel, setSel] = useState(0), [now, setNow] = useState(0), [playing, setPlaying] = useState(false);
  const [listening, setListening] = useState(null), [safe, setSafe] = useState(!!settings.verticalSafe), [drawing, setDrawing] = useState(false), [prefs, setPrefs] = useState(null), [naming, setNaming] = useState(false);
  const video = useRef(), canvas = useRef(), past = useRef([]), lastKey = useRef(null), live = useRef({}), dirty = useRef({}), here = useRef(true), prefsRef = useRef(null), beep = useRef(null);
  const jobs = useJobs(), job = jobs.find((j) => j.id === sent) || jobs.findLast((j) => j.clip === id && active(j));

  // New captions; on a clip nobody has edited yet, silence is cut too when the settings ask for it. Undo brings it back.
  const arrive = (words) => { const p = live.current.prefs, cut = p?.fresh && p.autoCut && words.length; if (cut) { push((d) => ({ words, edit: { ...d.edit, parts: tighten(d.edit.parts, words, p.gap) } })); toast({ text: 'Cut out the silence. Undo brings it back.' }); p.fresh = false; } else setDoc((d) => ({ ...d, words })); };
  const listen = () => {
    setListening({ percent: 0 });
    call('shortListen', id).then((words) => { if (here.current) { arrive(words); if (!words.length) toast({ text: "Didn't hear anyone talking in this clip." }); } }, (e) => here.current && fail(toast)(e)).finally(() => here.current && setListening(null));
  };
  useEffect(() => {
    here.current = true;
    loadFonts();
    Promise.all([call('shortGet', id), call('shortPrefs')]).then(([x, p]) => {
      if (!here.current) return;
      setSwears(x.prefs); prefsRef.current = { ...x.prefs, fresh: x.fresh }; live.current.prefs = prefsRef.current;
      setS(x); setDoc({ edit: x.edit, words: x.words }); setPrefs(p);
      if (NEEDS_CAM.includes(x.edit.layout) && !x.edit.cam) setDrawing(true);
      if (!x.words && x.ready && x.edit.captions.on && x.prefs.autoCaptions) listen(); // it's quick and stays on this computer
    }, (e) => here.current && setMissing(e.message));
    return () => { here.current = false; flush(); };
  }, [id]);
  useEvent('short-listen', (d) => { if (d.id === id && listening) setListening({ percent: d.percent }); });
  useEvent('speech', (d) => { if (listening && ['download', 'unpack'].includes(d.state)) setListening({ percent: d.percent || 0, model: true, total: d.total }); });

  // Saves shortly after a change, and straight away when leaving.
  const flush = () => {
    clearTimeout(dirty.current.timer);
    const { edit, words } = dirty.current; dirty.current = {};
    if (edit) { call('shortSave', id, edit).catch(fail(toast)); }
    if (words) call('shortWords', id, words).catch(fail(toast));
  };
  const save = (p) => { Object.assign(dirty.current, p); clearTimeout(dirty.current.timer); dirty.current.timer = setTimeout(flush, 500); };
  // Changes with the same key in a row (a drag, a slider) undo as one.
  const push = (next, key) => {
    setDoc((d) => { const n = { ...d, ...next(d) }; if (!key || key !== lastKey.current) past.current = [...past.current.slice(-60), d]; lastKey.current = key || null; save({ edit: n.edit, ...(n.words !== d.words ? { words: n.words } : {}) }); return n; });
  };
  const change = (patch, key) => push((d) => ({ edit: { ...d.edit, ...patch } }), key);
  const inside = (k) => (patch, key) => push((d) => ({ edit: { ...d.edit, [k]: { ...d.edit[k], ...patch } } }), key && `${k}.${key}`);
  const undo = () => { const d = past.current.pop(); if (!d) return; lastKey.current = null; setDoc((x) => ({ edit: d.edit, words: d.words || x.words })); save({ edit: d.edit, ...(d.words ? { words: d.words } : {}) }); };

  const edit = doc?.edit, words = doc?.words, fps = s?.fps || 60;
  const tm = useMemo(() => edit && timing(edit, fps), [edit?.parts, fps]);
  const pgs = useMemo(() => (edit?.captions.on && words ? pages(edit, words, tm) : []), [edit, words, tm]);
  live.current = { edit, words, tm, pgs, prefs: prefsRef.current };
  const on = Math.min(sel, (edit?.parts.length || 1) - 1), part = edit?.parts[on];
  // The remembered facecam box follows this streamer to the next clip.
  useEffect(() => { if (!edit?.cam || !s) return; const t = setTimeout(() => { if (JSON.stringify(settings.cams[s.clip.login]) !== JSON.stringify(edit.cam)) call('shortCam', s.clip.login, edit.cam); }, 800); return () => clearTimeout(t); }, [edit?.cam]);

  // The preview: jumps over the cuts while playing, and paints every frame.
  useEffect(() => {
    if (!s) return;
    let raf, shown = -1;
    const c = canvas.current.getContext('2d');
    const paint = () => {
      raf = requestAnimationFrame(paint);
      const v = video.current, { edit: e, words: ws, tm: t, pgs: pg } = live.current;
      if (!v || !e || !v.videoWidth) return;
      let x = v.currentTime, i = t.parts.findIndex((p) => x >= p.a - 0.02 && x < p.b - 0.01);
      if (!v.paused && !v.seeking) {
        if (i < 0) { const next = t.parts.find((p) => p.a > x - 0.02); if (next) v.currentTime = x = next.a; else { v.pause(); v.currentTime = x = t.parts[0].a; } i = Math.max(0, t.parts.findIndex((p) => p.a === x)); }
        if (v.playbackRate !== t.parts[i].speed) v.playbackRate = t.parts[i].speed;
      }
      const p = t.parts[i], out = p ? toOut(t, p, clamp(x, p.a, p.b)) : null;
      const hush = !!p && e.audio.bleep !== 'off' && !!ws?.some((w) => x >= w.t && x < w.t + w.d && bleeped(w));
      if (v.muted !== hush) v.muted = hush;
      tone(beep, hush && e.audio.bleep === 'bleep' && !v.paused, v.volume);
      c.setTransform(canvas.current.width / W, 0, 0, canvas.current.height / H, 0, 0);
      const edge = drawPicture(c, e, p || { zoom: 1 }, v);
      if (p) drawText(c, e, state(e, t, pg, out), edge); else { c.fillStyle = 'rgb(14 20 25 / .72)'; c.fillRect(0, 0, W, H); }
      if (i >= 0) setSel(i);
      if (Math.abs((out ?? -1) - shown) > 0.08) { shown = out ?? -1; setNow(shown); }
    };
    paint();
    return () => { cancelAnimationFrame(raf); tone(beep, false); };
  }, [s]);

  const seekTo = (t) => { video.current.pause(); video.current.currentTime = clamp(t, 0, s.clip.duration); };
  const setParts = (parts) => { if (parts.length) change({ parts }); };
  const setPart = (patch, key) => change({ parts: edit.parts.map((p, i) => (i === on ? { ...p, ...patch } : p)) }, key && `part${on}.${key}`);
  const play = () => { const v = video.current; if (v.paused) v.play().catch(() => {}); else v.pause(); };
  const cutHere = () => { const n = split(edit.parts, video.current.currentTime); if (n.length > edit.parts.length) { setParts(n); setSel(on + 1); } };
  const drop = () => { if (edit.parts.length > 1) { setParts(edit.parts.filter((_, i) => i !== on)); setSel(Math.max(0, on - 1)); } else toast({ text: "That's the only piece left. Split it first." }); };
  const step = (d) => { const v = video.current; v.pause(); v.currentTime = clamp(v.currentTime + d, 0, s.clip.duration - 0.01); };
  useKeys((e, typing) => {
    if (!s || typing) { if (typing && e.key === 'Escape') e.target.blur(); return; }
    if (e.target.closest?.('button, input') && [' ', 'Enter'].includes(e.key)) return;
    const slider = e.target.type === 'range' && e.key.startsWith('Arrow');
    const f = { ' ': play, arrowleft: () => step(e.shiftKey ? -1 : -1 / fps), arrowright: () => step(e.shiftKey ? 1 : 1 / fps), s: cutHere, delete: drop, backspace: drop, escape: onClose,
      i: () => setPart({ a: Math.min(video.current.currentTime, part.b - MIN * 2) }), o: () => setPart({ b: Math.max(video.current.currentTime, part.a + MIN * 2) }) }[e.key.toLowerCase()];
    if (f && !slider) { e.preventDefault(); f(); }
  });
  const un = useRef(); un.current = undo;
  useEffect(() => { const h = (e) => { if ((e.metaKey || e.ctrlKey) && !e.shiftKey && e.key.toLowerCase() === 'z' && !e.target.closest?.('input:not([type=checkbox]):not([type=range]), textarea')) { e.preventDefault(); un.current(); } }; window.addEventListener('keydown', h); return () => window.removeEventListener('keydown', h); }, []);

  // Text can be dragged up and down right on the preview.
  const grab = useRef();
  const yAt = (e) => clamp((e.clientY - canvas.current.getBoundingClientRect().top) / canvas.current.clientHeight, 0.03, 0.97);
  const startGrab = (e) => {
    if (e.button) return;
    const y = yAt(e), r = canvas.current.getBoundingClientRect(), x = (e.clientX - r.left) / r.width, d = boxes(edit, part, s.clip.width, s.clip.height).items.find((i) => i.edge)?.dst;
    const near = [edit.hook.on && edit.title.trim() && ['hook', edit.hook.y], edit.captions.on && words?.length && ['captions', edit.captions.y], edit.tag.on && ['tag', edit.tag.y]].filter(Boolean).map(([k, at]) => ({ k, off: y - at })).sort((a, b) => Math.abs(a.off) - Math.abs(b.off))[0];
    if (d && x * W > d.x && x * W < d.x + d.w && y * H > d.y && y * H < d.y + d.h) grab.current = { k: 'pip', x, y, d, pip: edit.pip };
    else if (near && Math.abs(near.off) < 0.08) grab.current = near;
    if (grab.current) e.currentTarget.setPointerCapture(e.pointerId); else play();
  };
  const moveGrab = (e) => {
    const g = grab.current; if (!g) return;
    if (g.k === 'pip') { const r = canvas.current.getBoundingClientRect(), dx = ((e.clientX - r.left) / r.width - g.x) * W, dy = (yAt(e) - g.y) * H; inside('pip')({ x: clamp(g.pip.x + dx / (W - g.d.w), 0, 1), y: clamp(g.pip.y + dy / Math.max(1, H - g.d.h), 0, 1) }, 'at'); } else inside(g.k)({ y: clamp(yAt(e) - g.off, 0.03, 0.97) }, 'y');
  };

  if (missing) return <div className="shorts gone"><h2>This clip can't be edited</h2><p className="dim">{missing}</p><button onClick={onClose}>Back</button></div>;
  if (!s || !edit) return <div className="shorts" />;
  if (job && (active(job) || job.state === 'done')) return <Making job={job} onBack={() => { if (active(job)) stopShort(job.id); setSent(null); }} />;
  const { clip } = s, cap = inside('captions'), hook = inside('hook'), tag = inside('tag'), audio = inside('audio'), layout = layoutOf(edit, part), wants = NEEDS_CAM.includes(edit.layout) || edit.parts.some((p) => NEEDS_CAM.includes(p.layout));
  const choose = (k) => { change({ layout: k }); if (NEEDS_CAM.includes(k) && !edit.cam) setDrawing(true); else setDrawing(false); };
  const useLook = (l) => push((d) => ({ edit: tidy({ ...d.edit, ...l, tag: { ...l.tag, text: l.tag.text || d.edit.tag.text } }, clip.duration) }));
  const send = () => { flush(); video.current.pause(); setSent(addShorts([{ clip: id, title: clip.title, edit, words }])[0]); };
  const kept = tm.total, bleeps = (words || []).filter((w) => bleeped(w) && edit.parts.some((p) => w.t < p.b && w.t + w.d > p.a)).length;
  const audioMarks = edit.audio.bleep !== 'off' || edit.audio.mask;
  const at = KEYS.indexOf(tab), waiting = !!listening && edit.captions.on;
  const seekWord = (i) => seekTo(words[i].t + 0.01);
  return (
    <div className="shorts" role="region" aria-label="Vertical editor">
      <header>
        <button className="ghost" onClick={onClose}><ChevronLeft size={18} />Back</button>
        <h2 className="grow" title={clip.title}>{clip.title}</h2>
        <button className="ghost" disabled={!past.current.length} onClick={undo}><Undo2 size={16} />Undo</button>
        {naming ? <input autoFocus placeholder="Name this look" aria-label="Name this look" onBlur={() => setNaming(false)} onKeyDown={(e) => { if (e.key === 'Enter' && e.target.value.trim()) { const name = e.target.value.trim(); call('shortLook', name, lookOf(edit)).then((p) => { setPrefs(p); toast({ text: `Saved the look "${name}"` }); }, fail(toast)); setNaming(false); } if (e.key === 'Escape') { e.stopPropagation(); setNaming(false); } }} />
          : <select value="" aria-label="Looks" onChange={(e) => { const v = e.target.value; if (v === '+') setNaming(true); else if (v[0] === '-') call('shortLook', v.slice(1), null).then(setPrefs); else useLook(prefs.saved.find((x) => x.name === v.slice(1)).look); }}>
            <option value="" disabled>Looks</option><option value="+">Save this look</option>{prefs.saved.length > 0 && <><optgroup label="Use">{prefs.saved.map((x) => <option key={x.name} value={`=${x.name}`}>{x.name}</option>)}</optgroup><optgroup label="Delete">{prefs.saved.map((x) => <option key={x.name} value={`-${x.name}`}>{x.name}</option>)}</optgroup></>}</select>}
        <button className={at === KEYS.length - 1 ? 'primary' : ''} disabled={waiting} title={waiting ? 'Captions are still being made' : undefined} onClick={send}>Make the video</button>
      </header>
      <div className="desk">
        <div className="left">
          <Source edit={edit} part={part} size={clip} change={change} drawing={drawing} setDrawing={setDrawing}>
            <video ref={video} src={`${base}/clip/${id}`} crossOrigin="anonymous" playsInline preload="auto" onLoadedMetadata={(e) => { e.target.volume = settings.volume; e.target.currentTime = edit.parts[0].a; }} onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)} onError={() => setMissing("The clip's video wouldn't load.")} />
          </Source>
          <p className="dim hint">{drawing ? <>Draw around the facecam once. It's remembered for {clip.channel || 'this streamer'}. <button className="plain strong" onClick={() => setDrawing(false)}>Skip</button></>
            : <>{layout !== 'fit' && layout !== 'cam' && 'Drag the white box to pick the gameplay. '}<button className="plain strong" onClick={() => setDrawing(true)}>{edit.cam ? 'Redraw the facecam box' : 'Mark the facecam'}</button></>}</p>
        </div>
        <div className="phone">
          <div className="screen"><canvas ref={canvas} width={720} height={1280} onPointerDown={startGrab} onPointerMove={moveGrab} onPointerUp={() => { grab.current = null; }} onPointerCancel={() => { grab.current = null; }} aria-label="Preview of the vertical video" />
            {safe && <div className="safe" aria-hidden="true"><i className="t" /><i className="b" /><i className="r" /></div>}</div>
        </div>
        <aside>
          <nav className="steps" aria-label="Steps">{KEYS.map((k, i) => <button key={k} aria-current={k === tab ? 'step' : undefined} onClick={() => setTab(k)}><b className="num">{i + 1}</b>{STEPS[k][0]}</button>)}</nav>
          <div className="settings-pane"><p className="lead">{STEPS[tab][1]}</p>
          {tab === 'layout' && <>
            <div className="layouts">{Object.entries(LAYOUTS).map(([k, l]) => <button key={k} aria-pressed={edit.layout === k} onClick={() => choose(k)}><LayoutIcon k={k} /><span>{l}</span></button>)}</div>
            {wants && !edit.cam && !drawing && <p className="note">This layout needs the facecam box. <button className="plain strong" onClick={() => setDrawing(true)}>Draw it</button></p>}
            {edit.layout === 'split' && <><Pick label="Facecam position" value={edit.camTop} options={[[true, 'Facecam on top'], [false, 'Facecam below']]} onChange={(camTop) => change({ camTop })} />
              {edit.cam && <Slider label="Facecam height" min={0.2} max={0.7} value={edit.camShare ?? boxes(edit, null, clip.width, clip.height).items.find((i) => i.cam).dst.h / H} onChange={(camShare) => change({ camShare }, 'share')} />}</>}
            {['split', 'fill', 'pip'].includes(edit.layout) && <Slider label="Gameplay zoom" min={1} max={3} step={0.05} value={edit.game.zoom} show={(v) => `${v.toFixed(1)}x`} onChange={(zoom) => inside('game')({ zoom }, 'zoom')} />}
            {edit.layout === 'fit' && <><Slider label="Zoom" min={1} max={3} step={0.05} value={edit.frame.zoom} show={(v) => `${v.toFixed(1)}x`} onChange={(zoom) => inside('frame')({ zoom }, 'zoom')} /><Slider label="Height on screen" min={0} max={1} value={1 - edit.frame.y} onChange={(y) => inside('frame')({ y: 1 - y }, 'y')} /></>}
            {edit.layout === 'pip' && <Slider label="Facecam size" min={0.2} max={0.9} value={edit.pip.size} onChange={(size) => inside('pip')({ size }, 'size')} />}
            <h3>Name on screen</h3>
            <Check on={edit.tag.on} onChange={(v) => tag({ on: v })}>Show the streamer's name</Check>
            {edit.tag.on && <input value={edit.tag.text} aria-label="Name on screen" onChange={(e) => tag({ text: e.target.value }, 'text')} />}
          </>}
          {tab === 'captions' && <>
            <Check on={edit.captions.on} onChange={(v) => cap({ on: v })}>Show captions</Check>
            {edit.captions.on && <>
              <div className="styles">{Object.entries(CAPTION_STYLES).map(([k, c]) => <button key={k} aria-pressed={edit.captions.style === k} style={{ fontFamily: c.font, fontWeight: c.weight, textTransform: c.upper ? 'uppercase' : 'none' }} onClick={() => cap({ style: k })}>{c.name}</button>)}</div>
              {CAPTION_STYLES[edit.captions.style]?.mark !== 'none' && <div className="row colors" role="group" aria-label="Color of the spoken word">{COLORS.map((c) => <button key={c} aria-label={c} aria-pressed={edit.captions.color === c} style={{ background: c }} onClick={() => cap({ color: c })} />)}</div>}
              <Slider label="Size" min={0.6} max={1.6} value={edit.captions.size} onChange={(size) => cap({ size }, 'size')} />
              <Slider label="Words at once" min={1} max={8} step={1} value={edit.captions.words} show={String} onChange={(n) => cap({ words: n }, 'words')} />
              <h3>Words</h3>
              {listening ? <div className="wait"><p>{listening.model ? (listening.percent >= 100 ? 'Unpacking the caption model' : 'Downloading the caption model, one time only') : 'Listening to the clip'}</p><progress max="100" value={listening.percent} /></div>
                : words ? <><Words edit={edit} words={words} tm={tm} now={now} marks={audioMarks} seek={seekWord} setWords={(w) => push(() => ({ words: w }))} /><button className="ghost" onClick={listen}>Start over from the sound</button></>
                  : <><p className="dim">Captions are made on this computer. Nothing is uploaded.{!s.ready && ' The first time downloads a 490 MB speech model.'}</p><button onClick={listen}>Make captions</button></>}
            </>}
          </>}
          {tab === 'hook' && <>
            <Check on={edit.hook.on} onChange={(v) => hook({ on: v })}>Show a hook</Check>
            {edit.hook.on && <>
              <textarea value={edit.title} placeholder="First line people read" aria-label="Hook text" onChange={(e) => change({ title: e.target.value }, 'title')} />
              <div className="styles two">{Object.entries(HOOK_STYLES).map(([k, h]) => <button key={k} aria-pressed={edit.hook.style === k} onClick={() => hook({ style: k })}>{h.name}</button>)}</div>
              <Slider label="Size" min={0.6} max={1.6} value={edit.hook.size} onChange={(size) => hook({ size }, 'size')} />
              <label className="field"><span>Stays for</span><select value={edit.hook.secs} onChange={(e) => hook({ secs: Number(e.target.value) })}>{[...new Set([2, 3, 4, 5, 8, 0, edit.hook.secs])].map((n) => <option key={n} value={n}>{n ? `${n} seconds` : 'The whole video'}</option>)}</select></label>
              <p className="dim">Drag text up or down on the preview to move it.</p></>}
          </>}
          {tab === 'sound' && <>
            <Check on={edit.audio.level} onChange={(v) => audio({ level: v })}>Even out the volume</Check>
            <p className="dim">Brings every clip to the loudness TikTok, Shorts and Reels play at. You'll hear it in the exported file.</p>
            <h3>Swearing</h3>
            <Pick label="Swearing" value={edit.audio.bleep} options={[['off', 'Leave it'], ['mute', 'Mute'], ['bleep', 'Bleep']]} onChange={(bleep) => audio({ bleep })} />
            <Check on={edit.audio.mask} onChange={(v) => audio({ mask: v })}>Star it out in captions</Check>
            <p className="dim">{!words ? 'Make captions first, so it knows where the words are.' : bleeps ? `${plural(bleeps, 'word')} in this video. Pick others from the caption list.` : 'No swearing found in this video. Pick words from the caption list to add your own.'}</p>
          </>}
          </div>
          <div className="next">{at < KEYS.length - 1 ? <button className="primary" onClick={() => setTab(KEYS[at + 1])}>Next: {STEPS[KEYS[at + 1]][0].toLowerCase()}<ArrowRight size={16} /></button> : <button className="primary" disabled={waiting} onClick={send}>{waiting ? 'Waiting for captions' : 'Make the video'}</button>}</div>
        </aside>
      </div>
      <footer>
        <div className="row">
          <button className="icon" onClick={play} aria-label={playing ? 'Pause' : 'Play'}>{playing ? <Pause size={18} /> : <Play size={18} />}</button>
          <span className="num">{secs(Math.max(0, now))} <span className="dim">of {secs(kept)}</span></span>{s.prefs.goal > 0 && kept > s.prefs.goal + 0.05 && <span className="over">{(kept - s.prefs.goal).toFixed(1)}s over your {time(s.prefs.goal)} goal</span>}
          <button onClick={cutHere} title="Split at the playhead"><Scissors size={16} />Split <kbd>S</kbd></button>
          <button disabled={edit.parts.length < 2} onClick={drop} title="Remove this piece"><Trash2 size={16} />Remove piece</button>
          <button disabled={!words?.length} title={words ? 'Removes the stretches where nobody talks' : 'Needs captions first'} onClick={() => { const n = tighten(edit.parts, words, s.prefs.gap), was = edit.parts.reduce((t, p) => t + p.b - p.a, 0), is = n.reduce((t, p) => t + p.b - p.a, 0); if (was - is > 0.2) { setParts(n); toast({ text: `Cut ${(was - is).toFixed(1)} seconds of silence` }); } else toast({ text: 'No gaps to cut' }); }}>Cut out silence</button>
          <span className="grow" />
          <label className="row"><span className="dim">This piece</span><select value={part.layout || ''} aria-label="Layout of this piece" onChange={(e) => { const k = e.target.value; setPart({ layout: k || undefined }); if (NEEDS_CAM.includes(k) && !edit.cam) setDrawing(true); }}><option value="">Same layout</option>{Object.entries(LAYOUTS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
          <select value={part.zoom} aria-label="Zoom of this piece" onChange={(e) => setPart({ zoom: Number(e.target.value) })}>{[1, 1.2, 1.4, 1.7, 2, 2.5].map((n) => <option key={n} value={n}>{n === 1 ? 'No punch-in' : `${n}x punch-in`}</option>)}</select>
          <select value={part.speed} aria-label="Speed of this piece" onChange={(e) => setPart({ speed: Number(e.target.value) })}>{[0.25, 0.5, 0.75, 1, 1.25, 1.5, 2].map((n) => <option key={n} value={n}>{n === 1 ? 'Normal speed' : `${n}x speed`}</option>)}</select>
          <Check on={safe} onChange={setSafe}>Show what TikTok covers</Check>
        </div>
        <p className="dim">Drag the yellow ends to make it shorter. To cut something out of the middle, split before and after it, then remove that piece.</p>
        <Timeline clip={clip} edit={edit} words={words} base={base} video={video} change={change} sel={on} />
      </footer>
    </div>
  );
}

// The beep in the preview, matching the one ffmpeg makes.
function tone(ref, on, volume = 1) {
  if (!on && !ref.current) return;
  if (!ref.current) { const ctx = new AudioContext(), osc = ctx.createOscillator(), gain = ctx.createGain(); osc.frequency.value = 1000; gain.gain.value = 0; osc.connect(gain).connect(ctx.destination); osc.start(); ref.current = { ctx, gain }; }
  const v = on ? 0.35 * volume : 0;
  if (ref.current.gain.gain.value !== v) ref.current.gain.gain.value = v;
}

const SAYS = { waiting: 'Waiting', model: 'Downloading the caption model', listening: 'Making captions', drawing: 'Drawing the text', rendering: 'Making the video', done: 'Ready', failed: "Didn't work", stopped: 'Stopped' };

// Progress of every export, on any screen. Shows nothing when none is running; finished ones are announced.
let inView = null; // the export whose result is already on screen
export function ShortsQueue() {
  const jobs = useJobs(), { toast, go } = useApp(), [open, setOpen] = useState(true), was = useRef(new Map());
  useEffect(() => { for (const j of jobs) { if (j.state === 'failed' && was.current.get(j.id) !== 'failed') toast({ text: `"${j.title}" didn't export. ${j.error}`, bad: true }); if (j.state === 'done' && was.current.get(j.id) !== 'done' && inView !== j.id) toast({ text: 'Vertical clip saved', go: { view: 'verticals', id: j.vertical } }); was.current.set(j.id, j.state); } }, [jobs]);
  const left = jobs.filter(active);
  if (!left.length) return null;
  return <section className="shortq" aria-label="Vertical clips being made">
    <header><button className="plain grow" aria-expanded={open} onClick={() => setOpen(!open)}><strong>Making {plural(left.length, 'vertical clip')}</strong></button><button className="ghost" onClick={() => go({ view: 'verticals' })}>See all</button></header>
    {open && <ul>{left.map((j) => <li key={j.id}><div className="grow"><p>{j.title}</p>{j.state !== 'waiting' && <progress max="100" value={j.percent} aria-label={SAYS[j.state]} />}<p className="dim">{SAYS[j.state]}</p></div><button className="icon ghost" onClick={() => stopShort(j.id)} aria-label={`Stop ${j.title}`}><X size={16} /></button></li>)}</ul>}
  </section>;
}

// Many clips at once, from the library's selection bar.
export function MakeVerticals({ clips, onClose }) {
  const { settings } = useApp(), [prefs, setPrefs] = useState(null), [look, setLook] = useState('last'), [captions, setCaptions] = useState(true), [hook, setHook] = useState(true), ref = useRef();
  useEffect(() => { ref.current.showModal(); call('shortPrefs').then(setPrefs); }, []);
  const chosen = look === 'last' ? null : prefs?.saved[Number(look)]?.look;
  const noCam = clips.filter((c) => !settings.cams[c.login] && NEEDS_CAM.includes((chosen || prefs?.streamers[c.login] || prefs?.last || { layout: 'split' }).layout));
  const noHook = clips.filter((c) => !c.hook).length;
  const go = () => { addShorts(clips.map((c) => ({ clip: c.id, title: c.title, look: chosen, captions, hook }))); onClose(true); };
  return <dialog ref={ref} className="many" onClose={() => onClose()} onKeyDown={(e) => e.stopPropagation()} aria-label="Make vertical clips">
    <h2>Make {plural(clips.length, 'vertical clip')}</h2>
    <label className="field"><span>Look</span><select value={look} onChange={(e) => setLook(e.target.value)}><option value="last">What each streamer had last</option>{prefs?.saved.map((x, i) => <option key={x.name} value={i}>{x.name}</option>)}</select></label>
    <Check on={captions} onChange={setCaptions}>Add captions</Check>
    <Check on={hook} onChange={setHook}>Show each clip's hook</Check>
    {hook && noHook > 0 && <p className="dim">{noHook === clips.length ? 'None of these have' : `${plural(noHook, 'clip')} without`} a hook, so no hook shows there.</p>}
    {noCam.length > 0 && <p className="note">No facecam box yet for {[...new Set(noCam.map((c) => c.channel || 'some clips'))].join(', ')}. Those come out as the full frame on a blurred background. Open one clip and draw the box to fix that.</p>}
    <p className="dim">Clips you already edited keep their edit.</p>
    <div className="row"><button className="primary" onClick={go}>Make them</button><button onClick={() => onClose()}>Cancel</button></div>
  </dialog>;
}

const FILES = window.app.platform === 'darwin' ? 'Finder' : 'its folder';
const POST = [['TikTok', 'https://www.tiktok.com/tiktokstudio/upload'], ['YouTube', 'https://studio.youtube.com'], ['Instagram', 'https://www.instagram.com']];

// The finished video, where it is, and what to do with it.
function Finished({ v, fresh, onDelete }) {
  const { base, toast, go } = useApp(), [busy, setBusy] = useState(false);
  const capcut = async () => { setBusy(true); try { const name = await call('sendToCapCut', [v.id]); toast({ text: `Made the CapCut project "${name}". Click it on CapCut's home screen.` }); } catch (e) { fail(toast)(e); } setBusy(false); };
  const Act = ({ icon: I, title, children, ...p }) => <button className="act" {...p}><I size={20} /><span><strong>{title}</strong><span className="dim">{children}</span></span></button>;
  return <div className="finished">
    <div className="screen">{v.missing ? <p className="dim">The file was moved or deleted.</p> : <video src={`${base}/vertical/${v.id}`} controls autoPlay loop playsInline />}</div>
    <div className="about-it">
      {fresh && <p className="ok">Your vertical clip is ready</p>}
      <h1>{v.title}</h1>
      <p className="dim">{[v.channel, date(v.at), time(v.duration), bytes(v.size)].filter(Boolean).join(', ')}</p>
      <div className="where"><p className="dim">Saved here</p><Place file={v.file} /><p className="dim path">{v.file.split(/[\\/]/).at(-1)}</p></div>
      {!v.missing && <>
        <Act icon={FolderOpen} title={`Show in ${FILES}`} onClick={() => call('revealFile', v.file).catch(fail(toast))}>Opens the folder with this video selected.</Act>
        <Act icon={GripVertical} title="Drag it out" draggable onDragStart={(e) => { e.preventDefault(); window.app.drag([v.file]); }} onClick={() => toast({ text: 'Hold and drag this onto the app or page you want the video in.' })}>Hold this and drop it on an editor, Discord or an upload page.</Act>
        {window.app.platform === 'darwin' && <Act icon={Clapperboard} title="Send to CapCut" disabled={busy} onClick={capcut}>Makes a CapCut project with this video in it.</Act>}
        <div className="post-it"><strong>Post it</strong><span className="dim">Opens the site in your browser. Drag the video in.</span><div className="row">{POST.map(([n, url]) => <button key={n} onClick={() => call('openExternal', url).catch(fail(toast))}>{n}<ExternalLink size={14} /></button>)}</div></div></>}
      <div className="row wrap">{v.source && <button className="ghost" onClick={() => go({ view: 'short', clip: v.source })}><Pencil size={16} />Change it and make a new one</button>}{onDelete && <button className="ghost danger" onClick={onDelete}><Trash2 size={16} />Delete</button>}</div>
    </div>
  </div>;
}

function useVerticals() {
  const { toast } = useApp(), [list, setList] = useState(null);
  const load = () => call('verticals').then(setList, fail(toast));
  useEffect(() => { load(); }, []);
  useEvent('library', load);
  return [list, load];
}

// Takes over the editor once the video is being made, then shows the result.
function Making({ job, onBack }) {
  const { go } = useApp(), [list, load] = useVerticals(), v = list?.find((x) => x.id === job.vertical);
  useEffect(() => { if (job.vertical) load(); }, [job.vertical]);
  useEffect(() => { inView = job.id; return () => { inView = null; }; }, [job.id]);
  if (job.state === 'done') return <div className="shorts verticals"><header><button className="ghost" onClick={onBack}><ChevronLeft size={18} />Back to editing</button><span className="grow" /><button onClick={() => go({ view: 'verticals' })}><Smartphone size={16} />All vertical clips</button><button className="primary" onClick={() => go({ view: 'verticals', id: 'new' })}><Plus size={16} />Make another</button></header>{v && <Finished v={v} fresh />}</div>;
  const stages = ['listening', 'drawing', 'rendering'], n = stages.indexOf(job.state === 'model' ? 'listening' : job.state), done = job.state === 'waiting' ? 0 : n === 2 ? 25 + job.percent * 0.75 : n === 1 ? job.percent * 0.25 : 0;
  return <div className="shorts gone"><h1>Making your vertical clip</h1><progress max="100" value={done} aria-label="Progress" /><p className="dim">{job.state === 'waiting' ? 'Waiting for the one before it' : SAYS[job.state]}. You can leave this page, it keeps going.</p><div className="row"><button onClick={() => go({ view: 'verticals' })}>Go to vertical clips</button><button className="ghost" onClick={onBack}>Stop and go back</button></div></div>;
}

// Step one of making a vertical: which clip?
function PickClip({ onClose }) {
  const { base, go, toast } = useApp(), [clips, setClips] = useState(null), [q, setQ] = useState(''), [sel, setSel] = useState([]), [many, setMany] = useState(false);
  useEffect(() => { const t = setTimeout(() => call('clipList', { q, status: 'active' }).then(setClips, fail(toast)), q ? 150 : 0); return () => clearTimeout(t); }, [q]);
  const known = useRef(new Map()); clips?.forEach((c) => known.current.set(c.id, c));
  const start = () => (sel.length > 1 ? setMany(true) : go({ view: 'short', clip: sel[0] }, true));
  return <div className="verticals pick"><header><button className="ghost" onClick={onClose}><ChevronLeft size={18} />Back</button><div className="grow"><h1>Which clip?</h1><p className="dim">Click the one you want to make vertical. Pick several to make them all at once.</p></div><label className="search"><Search size={16} /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search your clips" aria-label="Search your clips" /></label></header>
    <div className="scroll">{clips && !clips.length ? <div className="empty"><h3>{q ? 'No clips match' : 'No saved clips yet'}</h3><p>{q ? 'Try a different word.' : 'Open a stream and clip something first. It shows up here right away.'}</p>{!q && <button className="primary" onClick={() => go({ view: 'home' })}>Find a stream</button>}</div>
      : <div className="grid">{clips?.slice(0, 200).map((c) => { const n = sel.indexOf(c.id); return <button key={c.id} className="choice" aria-pressed={n >= 0} onDoubleClick={() => go({ view: 'short', clip: c.id }, true)} onClick={() => setSel(n >= 0 ? sel.filter((x) => x !== c.id) : [...sel, c.id])}><span className="shot" style={{ backgroundImage: `url(${base}/thumb/${c.id})` }}><span className="num dur">{time(c.duration)}</span></span><strong>{c.title}</strong><span className="dim">{[c.channel, date(c.created_at)].filter(Boolean).join(', ')}</span></button>; })}</div>}</div>
    {sel.length > 0 && <footer><strong className="grow">{sel.length === 1 ? known.current.get(sel[0])?.title : `${sel.length} clips picked`}</strong><button className="ghost" onClick={() => setSel([])}>Clear</button><button className="primary" onClick={start}>{sel.length === 1 ? 'Edit this clip' : `Make ${sel.length} vertical clips`}<ArrowRight size={16} /></button></footer>}
    {many && <MakeVerticals clips={sel.map((x) => known.current.get(x))} onClose={(went) => { setMany(false); if (went) onClose(); }} />}
  </div>;
}

// The page in the sidebar: everything finished, everything being made, and the way to start.
// id: a finished vertical to open, or 'new' to pick a clip for the next one.
export function Verticals({ id }) {
  const { base, go, toast } = useApp(), [list, load] = useVerticals(), making = useJobs().filter(active), [sure, setSure] = useState(null);
  useEffect(() => { if (id && id !== 'new' && list && !list.some((v) => v.id === id)) load(); }, [id]);
  const home = () => go({ view: 'verticals' }, true), v = id && list?.find((x) => x.id === id);
  const drop = (x) => call('verticalDelete', x.id).then(() => { toast({ text: 'Vertical clip moved to the trash' }); setSure(null); if (id) home(); }, fail(toast));
  if (id === 'new') return <PickClip onClose={home} />;
  const Start = () => <button className="primary big-start" onClick={() => go({ view: 'verticals', id: 'new' })}><Plus size={20} />Make a vertical clip</button>;
  const ask = sure && <Confirm title="Delete this vertical clip?" onYes={() => drop(sure)} onNo={() => setSure(null)}>The video file goes to the trash. The clip it came from stays in your library.</Confirm>;
  if (v) return <div className="verticals one"><header><button className="ghost" onClick={home}><ChevronLeft size={18} />Vertical clips</button><span className="grow" /></header><Finished v={v} onDelete={() => setSure(v)} />{ask}</div>;
  if (!list) return <div className="verticals" />;
  return <div className="verticals"><header><div className="grow"><h1>Vertical clips</h1><p className="dim">Tall videos ready for TikTok, Shorts and Reels. Every one you make lands here.</p></div>{(list.length > 0 || making.length > 0) && <Start />}</header>
    <div className="scroll">
      {making.length > 0 && <section className="making"><h2>Being made now</h2>{making.map((j) => <div key={j.id} className="row"><div className="grow"><p>{j.title}</p><progress max="100" value={j.state === 'waiting' ? 0 : j.percent} aria-label={SAYS[j.state]} /></div><span className="dim">{SAYS[j.state]}</span><button className="ghost" onClick={() => stopShort(j.id)}>Stop</button></div>)}</section>}
      {!list.length && !making.length && <div className="first"><ol>{[['Pick a clip', 'Any clip in your library.'], ['Set it up', 'Facecam, captions and a hook. A preview shows exactly how it will look.'], ['Get your video', 'It lands on this page, ready to post, drag out or send to CapCut.']].map(([t, d], i) => <li key={t}><b className="num">{i + 1}</b><strong>{t}</strong><span className="dim">{d}</span></li>)}</ol><Start /></div>}
      {list.length > 0 && <div className="tall">{list.map((x) => <article key={x.id}>
        <button className="shot916" style={{ backgroundImage: `url(${base}/thumb/${x.id})` }} onClick={() => go({ view: 'verticals', id: x.id })} aria-label={`Watch ${x.title}`}><i><Play size={22} fill="currentColor" /></i><span className="num dur">{x.missing ? 'File missing' : time(x.duration)}</span></button>
        <strong title={x.title}>{x.title}</strong><p className="dim">{[x.channel, date(x.at)].filter(Boolean).join(', ')}</p>
        <div className="row"><button disabled={x.missing} draggable={!x.missing} onDragStart={(e) => { e.preventDefault(); window.app.drag([x.file]); }} onClick={() => call('revealFile', x.file).catch(fail(toast))} title="Click to show the file, or drag this into another app"><FolderOpen size={16} />Show file</button><button className="icon ghost" onClick={() => setSure(x)} aria-label={`Delete ${x.title}`}><Trash2 size={16} /></button></div>
      </article>)}</div>}
    </div>{ask}</div>;
}
function Confirm({ title, children, onYes, onNo }) {
  const ref = useRef(); useEffect(() => { ref.current.showModal(); }, []);
  return <dialog ref={ref} className="many" onClose={onNo} onKeyDown={(e) => e.stopPropagation()}><h2>{title}</h2><p>{children}</p><div className="row"><button className="danger" onClick={onYes}>Delete it</button><button autoFocus onClick={onNo}>Keep it</button></div></dialog>;
}
