// The Clip Editor: clips from the library on a timeline, with cutting, joining, text, captions and sound.
import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, Captions, Check, ExternalLink, Copy, Film, Music, Pause, Play, Plus, Scissors, Search, Smartphone, Sparkles, Trash2, Type, Undo2, Redo2, Volume2, X } from 'lucide-react';
import { call, clamp, date, time, useApp, useEvent, useKeys } from './lib.jsx';
import { MIN, crop, frame, piece, state, pages, timing, uid, untouched } from '../main/editor-model.js';
import { retype, toOut, toSource } from '../main/short-model.js';
import { COLORS, HOOK_STYLES, loadFonts } from './short-draw.js';
import { drawText } from './editor-draw.js';
import { exportEdit, stopExport, useExport } from './editor-export.js';
import { EditCaptions } from './edit-captions.jsx';
import { InBar } from './titlebar.jsx';
import './editor.css';
import './projects.css';

const secs = (s) => `${time(s)}.${Math.floor((s % 1) * 10)}`;
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
const fail = (toast) => (e) => toast({ text: e.message, bad: true });
const mac = window.app.platform === 'darwin';

function Slider({ label, value, min, max, step = 0.01, onChange, show = (v) => `${Math.round(v * 100)}%` }) {
  return <label className="slide"><span>{label}</span><input type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} /><span className="num dim">{show(value)}</span></label>;
}

// Pick clips from the library. Click in the order you want them.
export function PickClips({ title, action, hint = 'Click the clips you want, in the order they should play.', onPick, onClose }) {
  const { base, toast, go } = useApp(), [clips, setClips] = useState(null), [q, setQ] = useState(''), [sel, setSel] = useState([]), ref = useRef();
  useEffect(() => { ref.current.showModal(); }, []);
  useEffect(() => { const t = setTimeout(() => call('clipList', { q, status: 'active' }).then(setClips, fail(toast)), q ? 150 : 0); return () => clearTimeout(t); }, [q]);
  return <dialog ref={ref} className="ed-pick" aria-label={title} onClose={onClose} onKeyDown={(e) => e.stopPropagation()}>
    <header><div className="grow"><h2>{title}</h2><p className="dim">{hint}</p></div><label className="search"><Search size={16} /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search your clips" aria-label="Search your clips" /></label><button className="icon ghost" onClick={onClose} aria-label="Close"><X size={18} /></button></header>
    <div className="scroll">{clips && !clips.length ? <div className="empty"><h3>{q ? 'No clips match' : 'No saved clips yet'}</h3><p>{q ? 'Try a different word.' : 'Clip something from a stream first. It shows up here right away.'}</p>{!q && <button className="primary" onClick={() => go({ view: 'home' })}>Find a stream</button>}</div>
      : <div className="grid">{clips?.slice(0, 200).map((c) => { const n = sel.indexOf(c.id); return <button key={c.id} className="ed-choice" data-id={c.id} aria-pressed={n >= 0} onDoubleClick={() => onPick([c.id])} onClick={() => setSel(n >= 0 ? sel.filter((x) => x !== c.id) : [...sel, c.id])}><span className="shot" style={{ backgroundImage: `url(${base}/thumb/${c.id})` }}><span className="num dur">{time(c.duration)}</span>{n >= 0 && <b className="num">{n + 1}</b>}</span><strong>{c.title}</strong><span className="dim">{[c.channel, date(c.created_at)].filter(Boolean).join(', ')}</span></button>; })}</div>}</div>
    <footer><span className="grow dim">{sel.length ? plural(sel.length, 'clip') + ' picked' : 'Nothing picked yet'}</span><button onClick={onClose}>Cancel</button><button className="primary" disabled={!sel.length} onClick={() => onPick(sel)}>{action}<ArrowRight size={16} /></button></footer>
  </dialog>;
}

// An edit from before 0.9, in the screen it was made in.
export function Editor({ id }) { return <Desk key={id} id={id} />; }

function Desk({ id }) {
  const { base, toast, settings, go } = useApp();
  const [open, setOpen] = useState(null), [doc, setDoc] = useState(null), [sel, setSel] = useState(null), [tab, setTab] = useState('clip'), [now, setNow] = useState(0), [playing, setPlaying] = useState(false), [adding, setAdding] = useState(false), [listening, setListening] = useState(null), [lost, setLost] = useState([]), [tries, setTries] = useState(0);
  const videos = useRef({}), canvas = useRef(), music = useRef(), past = useRef([]), future = useRef([]), lastKey = useRef(null), dirty = useRef({}), t = useRef(0), live = useRef({}), spots = useRef({}), made = useRef(null);
  const saving = useExport();

  useEffect(() => {
    loadFonts();
    call('editOpen', id).then((x) => {
      setOpen({ clips: x.clips, words: x.words }); setDoc(x.doc); setSel(x.doc.pieces[0]?.id || null);
      setLost(x.missing ? x.lost : []);
    }, (e) => { fail(toast)(e); go({ view: 'editor' }, true); });
    return () => flush();
  }, [id, tries]);
  useEvent('short-listen', (d) => { if (listening) setListening({ percent: d.percent }); });
  useEvent('speech', (d) => { if (listening && ['download', 'unpack'].includes(d.state)) setListening({ percent: d.percent || 0, model: true }); });

  const flush = () => { clearTimeout(dirty.current.timer); const d = dirty.current.doc; dirty.current = {}; return d ? call('editSave', id, d).catch(fail(toast)) : Promise.resolve(); };
  const save = (d) => { dirty.current.doc = d; clearTimeout(dirty.current.timer); dirty.current.timer = setTimeout(flush, 400); };
  // Changes with the same key in a row (a drag, a slider) undo as one.
  const change = (patch, key) => setDoc((d) => {
    const n = { ...d, ...(typeof patch === 'function' ? patch(d) : patch) };
    if (!key || key !== lastKey.current) { past.current = [...past.current.slice(-80), d]; future.current = []; }
    lastKey.current = key || null; made.current = null; save(n); return n;
  });
  const step = (from, to) => { const d = from.current.pop(); if (!d) return; lastKey.current = null; made.current = null; setDoc((x) => { to.current.push(x); save(d); return d; }); };
  const undo = () => step(past, future), redo = () => step(future, past);

  const clips = open?.clips, words = open?.words;
  const first = doc && clips?.[doc.pieces[0]?.clip];
  const out = useMemo(() => first && frame(first, settings), [first, settings.editorSize, settings.editorFps]);
  const tm = useMemo(() => doc && out && timing(doc, out.fps), [doc?.pieces, out?.fps]);
  const pgs = useMemo(() => (tm && words ? pages(doc, words, tm) : []), [doc, words, tm]);
  const current = doc?.pieces.find((p) => p.id === sel) || doc?.pieces[0];
  live.current = { doc, tm, pgs, out, clips, playing };

  const partAt = (at) => live.current.tm?.parts.find((p) => at < p.at + p.len - 1e-6) || live.current.tm?.parts.at(-1);
  const seek = (at) => {
    const { tm: m } = live.current;
    if (!m) return;
    t.current = clamp(at, 0, Math.max(0, m.total - 0.001));
    const p = partAt(t.current), v = videos.current[p.clip];
    if (v && v.readyState) v.currentTime = toSource({ parts: [p] }, t.current);
    if (music.current) music.current.currentTime = music.current.duration ? t.current % music.current.duration : 0;
    setNow(t.current);
  };
  const pause = () => { setPlaying(false); for (const v of Object.values(videos.current)) v?.pause(); music.current?.pause(); };
  const play = () => {
    const { tm: m } = live.current;
    if (!m) return;
    if (t.current > m.total - 0.05) t.current = 0;
    seek(t.current); setPlaying(true);
  };
  const toggle = () => (live.current.playing ? pause() : play());

  // Draws the picture for the playhead, and moves it along while playing, from one piece to the next.
  useEffect(() => {
    let raf, on = true, part = null, shown = -1;
    const paint = () => {
      if (!on) return;
      raf = requestAnimationFrame(paint);
      const { doc: d, tm: m, pgs: pg, out: o, clips: cs, playing: going } = live.current, c = canvas.current;
      if (!d || !m || !c) return;
      if (!m.parts.length) return;
      let p = going && part != null ? m.parts.find((x) => x.id === part) : null;
      if (!p || (!going)) p = partAt(t.current);
      const v = videos.current[p.clip];
      if (!v || v.readyState < 2) return;
      const want = toSource({ parts: [p] }, t.current);
      if (going) {
        if (part !== p.id) { part = p.id; if (Math.abs(v.currentTime - want) > 0.08) v.currentTime = want; }
        if (v.paused && !v.seeking) v.play().catch(() => {});
        for (const x of Object.values(videos.current)) if (x && x !== v && !x.paused) x.pause();
        v.playbackRate = p.speed; v.volume = clamp(p.volume * settings.volume, 0, 1); v.muted = p.volume === 0;
        if (!v.seeking) {
          t.current = toOut(m, p, clamp(v.currentTime, p.a, p.b));
          if (v.currentTime >= p.b - 0.02 || v.ended) {
            const next = m.parts[p.i + 1];
            v.pause();
            if (next) { t.current = next.at; part = next.id; const w = videos.current[next.clip]; if (w) w.currentTime = next.a; }
            else { t.current = m.total; setPlaying(false); music.current?.pause(); }
          }
        }
        const s = music.current;
        if (s && d.music) { s.volume = clamp(d.music.volume * settings.volume, 0, 1); if (s.paused && live.current.playing) s.play().catch(() => {}); }
      } else {
        part = null;
        if (!v.seeking && Math.abs(v.currentTime - want) > 0.04) v.currentTime = want;
      }
      const ctx = c.getContext('2d'), k = c.width / o.width, r = crop(p, v.videoWidth, v.videoHeight), fit = Math.min(o.width / r.w, o.height / r.h);
      ctx.setTransform(k, 0, 0, k, 0, 0);
      ctx.fillStyle = '#000'; ctx.fillRect(0, 0, o.width, o.height);
      const src = p.zoom > 1 ? r : { x: 0, y: 0, w: v.videoWidth, h: v.videoHeight };
      ctx.drawImage(v, src.x, src.y, src.w, src.h, (o.width - r.w * fit) / 2, (o.height - r.h * fit) / 2, r.w * fit, r.h * fit);
      const fade = Math.min(d.fade, m.total / 2), dark = fade ? 1 - clamp(Math.min(t.current, m.total - t.current) / fade, 0, 1) : 0;
      spots.current = drawText(ctx, o.width, o.height, d, state(d, pg, Math.min(t.current, m.total - 0.001)));
      if (dark > 0 && going) { ctx.fillStyle = `rgb(0 0 0 / ${dark})`; ctx.fillRect(0, 0, o.width, o.height); }
      if (Math.abs(t.current - shown) > 0.05) { shown = t.current; setNow(t.current); }
    };
    paint();
    return () => { on = false; cancelAnimationFrame(raf); };
  }, []);
  useEffect(() => { if (tm && t.current > tm.total) seek(tm.total); }, [tm]);

  const split = () => {
    if (!tm) return;
    const p = partAt(t.current), at = toSource({ parts: [p] }, t.current), i = doc.pieces.findIndex((x) => x.id === p.id), x = doc.pieces[i];
    if (!(at > x.a + MIN && at < x.b - MIN)) return toast({ text: 'Move the playhead inside a piece, away from its edges, then split.' });
    const right = { ...x, id: uid(), a: at };
    change({ pieces: [...doc.pieces.slice(0, i), { ...x, b: at }, right, ...doc.pieces.slice(i + 1)] });
    setSel(right.id);
  };
  const remove = () => {
    if (tab === 'text' && doc.texts.some((x) => x.id === sel)) return change({ texts: doc.texts.filter((x) => x.id !== sel) });
    if (!current) return;
    if (doc.pieces.length < 2) return toast({ text: "That's the only piece left. Add another clip or split it first." });
    const i = doc.pieces.findIndex((x) => x.id === current.id), rest = doc.pieces.filter((x) => x.id !== current.id);
    change({ pieces: rest }); setSel(rest[Math.max(0, i - 1)].id);
  };
  const setPiece = (patch, key) => change({ pieces: doc.pieces.map((p) => (p.id === current.id ? { ...p, ...patch } : p)) }, key && `p${current.id}.${key}`);
  const move = (by) => { const i = doc.pieces.findIndex((x) => x.id === current.id), j = i + by; if (j < 0 || j >= doc.pieces.length) return; const list = [...doc.pieces]; [list[i], list[j]] = [list[j], list[i]]; change({ pieces: list }); };
  const duplicate = () => { const i = doc.pieces.findIndex((x) => x.id === current.id), copy = { ...current, id: uid() }; change({ pieces: [...doc.pieces.slice(0, i + 1), copy, ...doc.pieces.slice(i + 1)] }); setSel(copy.id); };
  const add = async (ids) => {
    setAdding(false);
    const x = await call('editClips', ids);
    setOpen((o) => ({ clips: { ...o.clips, ...x.clips }, words: { ...o.words, ...x.words } }));
    const list = ids.map((i) => x.clips[i]).filter(Boolean).map((c) => piece(c));
    if (list.length) { change((d) => ({ pieces: [...d.pieces, ...list] })); setSel(list[0].id); setTab('clip'); }
  };
  const setText = (tid, patch, key) => change({ texts: doc.texts.map((x) => (x.id === tid ? { ...x, ...patch } : x)) }, key && `t${tid}.${key}`);
  const addText = () => { const from = Math.min(t.current, Math.max(0, tm.total - 1)), x = { id: uid(), text: 'Your text', from, to: Math.min(tm.total, from + 4), x: 0.5, y: 0.14, size: 1, style: 'white', color: '#ffe14a' }; pause(); change({ texts: [...doc.texts, x] }); setSel(x.id); setTab('text'); };

  // Captions are listened for once per clip, on this computer, the same as for vertical clips.
  const need = () => [...new Set(doc.pieces.map((p) => p.clip))].filter((c) => !words[c]);
  const listen = async () => {
    try {
      for (const c of need()) { setListening({ percent: 0 }); const list = await call('shortListen', c).catch((e) => { if (/no sound/.test(e.message)) return []; throw e; }); setOpen((o) => ({ ...o, words: { ...o.words, [c]: list } })); }
    } catch (e) { fail(toast)(e); }
    setListening(null);
  };
  const captionsOn = (on) => { change({ captions: { ...doc.captions, on } }); if (on && need().length) listen(); };

  const pickMusic = async () => {
    const m = await call('editPickMusic').catch(fail(toast));
    if (!m) return;
    change({ music: { ...m, volume: settings.editorMusicVolume / 100 } });
    await flush();
  };

  const run = async (clean) => {
    pause(); await flush();
    return exportEdit({ id, doc, words, first, settings, clean });
  };
  const saveClip = () => run(false).then((c) => { made.current = c.id; toast({ text: `Saved "${c.title}" to your Library`, clip: c.id }); }, (e) => e.message !== 'Stopped.' && fail(toast)(e));
  const vertical = async () => {
    pause();
    const durations = Object.fromEntries(Object.values(clips).map((c) => [c.id, c.duration]));
    if (untouched(doc, durations)) return go({ view: 'short', clip: doc.pieces[0].clip });
    try { const c = await run(true); go({ view: 'short', clip: c.id }); } catch (e) { if (e.message !== 'Stopped.') fail(toast)(e); }
  };
  const capcut = async () => {
    try {
      let clip = made.current;
      if (!clip) { clip = (await run(false)).id; made.current = clip; }
      const name = await call('sendToCapCut', [clip]);
      toast({ text: `Made the CapCut project "${name}". Click it on CapCut's home screen.` });
    } catch (e) { if (e.message !== 'Stopped.') fail(toast)(e); }
  };

  useKeys((e, typing) => {
    if (typing) { if (e.key === 'Escape') e.target.blur(); return; }
    if (document.querySelector('dialog[open]')) return;
    if (e.target.closest?.('button, input') && [' ', 'Enter'].includes(e.key)) return;
    if (e.target.type === 'range' && e.key.startsWith('Arrow')) return;
    const f = { ' ': toggle, s: split, delete: remove, backspace: remove, arrowleft: () => { pause(); seek(t.current - (e.shiftKey ? 1 : 1 / out.fps)); }, arrowright: () => { pause(); seek(t.current + (e.shiftKey ? 1 : 1 / out.fps)); }, home: () => seek(0), end: () => seek(tm.total),
      i: () => { const p = partAt(t.current), at = toSource({ parts: [p] }, t.current); if (at < p.b - MIN * 2) { change({ pieces: doc.pieces.map((x) => (x.id === p.id ? { ...x, a: at } : x)) }); seek(p.at); } },
      o: () => { const p = partAt(t.current), at = toSource({ parts: [p] }, t.current); if (at > p.a + MIN * 2) change({ pieces: doc.pieces.map((x) => (x.id === p.id ? { ...x, b: at } : x)) }); } }[e.key.toLowerCase()];
    if (f && tm) { e.preventDefault(); f(); }
  });
  const un = useRef(); un.current = { undo, redo };
  useEffect(() => { const h = (e) => { if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z' && !e.target.closest?.('input:not([type=checkbox]):not([type=range]), textarea')) { e.preventDefault(); e.shiftKey ? un.current.redo() : un.current.undo(); } }; window.addEventListener('keydown', h); return () => window.removeEventListener('keydown', h); }, []);

  // Text can be dragged right on the picture.
  const grab = useRef();
  const at = (e) => { const r = canvas.current.getBoundingClientRect(); return [(e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height]; };
  const down = (e) => {
    if (e.button) return;
    const [x, y] = at(e), px = x * out.width, py = y * out.height;
    const hit = Object.entries(spots.current).reverse().find(([, r]) => px >= r.x && px <= r.x + r.w && py >= r.y && py <= r.y + r.h);
    if (!hit) return toggle();
    const [key, r] = hit;
    if (key === 'captions') { setTab('captions'); grab.current = { key, off: y - doc.captions.y }; }
    else { const text = doc.texts.find((v) => v.id === key); setSel(key); setTab('text'); grab.current = { key, off: y - text.y, offX: x - text.x }; }
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const drag = (e) => {
    const g = grab.current; if (!g) return;
    const [x, y] = at(e);
    if (g.key === 'captions') change({ captions: { ...doc.captions, y: clamp(y - g.off, 0.05, 0.95) } }, 'cy'); else setText(g.key, { x: clamp(x - g.offX, 0.05, 0.95), y: clamp(y - g.off, 0.05, 0.95) }, 'at');
  };

  if (!doc) return <div className="ed" />;
  // Shown before anything can be changed, so pieces of a missing clip are not saved away.
  if (lost.length) return <div className="ed gone"><h2>{lost.length > 1 ? 'Some videos are missing' : 'A video is missing'}</h2><div className="lost">{lost.map((c) => <div key={c.id}><span><strong>{c.title}</strong><br /><span className="dim">{c.file ? `It was at ${c.file}` : 'It is no longer in your Library.'}</span></span>{c.file && <button onClick={() => call('clipEditorFind', id, c.id).then((ok) => ok && setTries((n) => n + 1), fail(toast))}>Find file</button>}</div>)}</div>
    <div className="row"><button onClick={() => go({ view: 'editor' }, true)}>Back to Projects</button>{doc.pieces.length > 0 && <button onClick={() => setLost([])}>Go on without {lost.length > 1 ? 'them' : 'it'}</button>}</div></div>;
  if (!doc.pieces.length) return <div className="ed gone"><h2>Nothing left in this project</h2><p className="dim">Its clips are no longer in the library.</p><button onClick={() => go({ view: 'editor' }, true)}>Back to Projects</button></div>;
  const text = doc.texts.find((x) => x.id === sel), busy = saving && saving.id === id;
  const k = Math.min(1, 1280 / out.width);
  return (
    <div className="ed" role="region" aria-label="Clip editor">
      <header>
        <button className="ghost" onClick={() => go({ view: 'editor' }, true)}><ArrowLeft size={17} />Projects</button>
        <input className="ed-name grow" value={doc.name} aria-label="Name of this project" onChange={(e) => change({ name: e.target.value }, 'name')} />
        <button className="icon ghost" disabled={!past.current.length} onClick={undo} aria-label="Undo" title="Undo"><Undo2 size={17} /></button>
        <button className="icon ghost" disabled={!future.current.length} onClick={redo} aria-label="Redo" title="Redo"><Redo2 size={17} /></button>
        {mac && <button disabled={!!saving} onClick={capcut}><ExternalLink size={16} />Send to CapCut</button>}
        <button className="ed-vertical" disabled={!!saving} onClick={vertical} title="Opens in its own window, so you can keep editing here"><Smartphone size={16} />Make vertical</button>
        <button className="primary" disabled={!!saving} onClick={saveClip}><Check size={16} />Save to Library</button>
      </header>
      <div className="ed-mid">
        <div className="ed-view">
          <div className="ed-screen"><canvas ref={canvas} width={Math.round(out.width * k)} height={Math.round(out.height * k)} style={{ aspectRatio: `${out.width} / ${out.height}` }} onPointerDown={down} onPointerMove={drag} onPointerUp={() => { grab.current = null; }} onPointerCancel={() => { grab.current = null; }} aria-label="Preview of the edit" /></div>
          <div className="row ed-transport"><button className="icon" onClick={toggle} aria-label={playing ? 'Pause' : 'Play'}>{playing ? <Pause size={18} /> : <Play size={18} />}</button><span className="num">{secs(now)} <span className="dim">of {secs(tm.total)}</span></span><span className="grow" /><span className="dim small">Space plays, S splits, Delete removes</span></div>
          {Object.values(clips).map((c) => <video key={c.id} ref={(v) => { videos.current[c.id] = v; }} src={`${base}/clip/${c.id}`} crossOrigin="anonymous" preload="auto" playsInline className="ed-hidden" />)}
          {doc.music && <audio key={doc.music.file} ref={music} src={`${base}/music/${id}?f=${encodeURIComponent(doc.music.name)}`} loop />}
        </div>
        <aside>
          <nav className="ed-tabs">{[['clip', 'Clip', Film], ['text', 'Text', Type], ['captions', 'Captions', Captions], ['sound', 'Sound', Volume2]].map(([key, name, I]) => <button key={key} aria-pressed={tab === key} onClick={() => { setTab(key); if (key !== 'text' && !doc.pieces.some((p) => p.id === sel)) setSel(doc.pieces[0].id); }}><I size={17} />{name}</button>)}</nav>
          <div className="ed-pane">
            {tab === 'clip' && current && <>
              <h3>Selected piece</h3><p className="ed-of" title={clips[current.clip].title}>{clips[current.clip].title}</p>
              <label className="field"><span>Speed</span><select value={current.speed} onChange={(e) => setPiece({ speed: Number(e.target.value) })}>{[0.25, 0.5, 0.75, 1, 1.25, 1.5, 2, 3].map((n) => <option key={n} value={n}>{n === 1 ? 'Normal' : `${n}x`}</option>)}</select></label>
              <Slider label="Zoom in" min={1} max={3} step={0.05} value={current.zoom} show={(v) => `${v.toFixed(2)}x`} onChange={(zoom) => setPiece({ zoom }, 'zoom')} />
              {current.zoom > 1 && <><Slider label="Left to right" min={0} max={1} value={current.x} onChange={(x) => setPiece({ x }, 'x')} /><Slider label="Top to bottom" min={0} max={1} value={current.y} onChange={(y) => setPiece({ y }, 'y')} /></>}
              <Slider label="Volume" min={0} max={2} step={0.05} value={current.volume} onChange={(volume) => setPiece({ volume }, 'volume')} />
              <div className="row wrap"><button onClick={() => move(-1)} disabled={doc.pieces[0].id === current.id}><ArrowLeft size={15} />Move earlier</button><button onClick={() => move(1)} disabled={doc.pieces.at(-1).id === current.id}>Move later<ArrowRight size={15} /></button><button onClick={duplicate}><Copy size={15} />Duplicate</button><button className="danger" onClick={remove}><Trash2 size={15} />Remove</button></div>
              <h3>Whole video</h3>
              <label className="field"><span>Fade in and out</span><select value={doc.fade} onChange={(e) => change({ fade: Number(e.target.value) })}>{[...new Set([0, 0.5, 1, 2, doc.fade])].sort().map((n) => <option key={n} value={n}>{n ? `${n} seconds` : 'No fade'}</option>)}</select></label>
            </>}
            {tab === 'text' && <>
              <button className="primary" onClick={addText}><Plus size={16} />Add text</button>
              {!doc.texts.length && <p className="dim">Titles, names, jokes. It starts at the playhead, and you can drag it around on the picture.</p>}
              <div className="ed-texts">{doc.texts.map((x) => <button key={x.id} aria-pressed={x.id === sel} onClick={() => { setSel(x.id); pause(); seek(x.from + 0.01); }}><span className="grow">{x.text || 'Empty'}</span><span className="num dim">{secs(x.from)}</span></button>)}</div>
              {text && <>
                <textarea value={text.text} aria-label="Text" onChange={(e) => setText(text.id, { text: e.target.value }, 'text')} />
                <div className="ed-styles">{Object.entries(HOOK_STYLES).map(([key, h]) => <button key={key} aria-pressed={text.style === key} onClick={() => setText(text.id, { style: key })}>{h.name}</button>)}</div>
                {text.style === 'color' && <div className="row colors" role="group" aria-label="Box color">{COLORS.map((c) => <button key={c} aria-label={c} aria-pressed={text.color === c} style={{ background: c }} onClick={() => setText(text.id, { color: c })} />)}</div>}
                <Slider label="Size" min={0.5} max={2.5} value={text.size} onChange={(size) => setText(text.id, { size }, 'size')} />
                <div className="row wrap"><button onClick={() => setText(text.id, { from: Math.min(t.current, text.to - 0.2) })}>Start here</button><button onClick={() => setText(text.id, { to: Math.max(t.current, text.from + 0.2) })}>End here</button><button onClick={() => setText(text.id, { from: 0, to: tm.total })}>Whole video</button></div>
                <p className="dim num">On screen {secs(text.from)} to {secs(Math.min(text.to, tm.total))}</p>
                <button className="danger" onClick={() => change({ texts: doc.texts.filter((x) => x.id !== text.id) })}><Trash2 size={15} />Remove this text</button>
              </>}
            </>}
            {tab === 'captions' && <>
              <label className="check"><input type="checkbox" checked={doc.captions.on} onChange={(e) => captionsOn(e.target.checked)} />Show captions</label>
              <p className="dim">The words people say, on screen as they say them. Made on this computer, nothing is uploaded.</p>
              {listening && <div className="wait"><p>{listening.model ? 'Downloading the caption model, one time only' : 'Listening to your clips'}</p><progress max="100" value={listening.percent} /></div>}
              {doc.captions.on && !listening && <>
                {need().length > 0 && <button onClick={listen}><Sparkles size={15} />Make captions for {plural(need().length, 'clip')}</button>}
                <EditCaptions doc={doc} change={change} words={words} page={pgs.find((p) => now >= p.from && now < p.to) || pgs[0]} partAt={partAt} />
                <h3>Fix a word</h3>
                <div className="ed-lines">{pgs.map((p) => { const part = partAt(p.from + 0.001), list = doc.words[part.clip] || words[part.clip] || [], line = list.slice(p.first, p.last + 1).map((w) => w.w).join(' '); return <div key={`${part.id}-${p.first}-${line}`} className={now >= p.from && now < p.to ? 'on' : ''}><button className="plain num dim" onClick={() => { pause(); seek(p.from + 0.01); }}>{secs(p.from)}</button>
                  <input defaultValue={line} aria-label={`Caption at ${secs(p.from)}`} onKeyDown={(e) => { if (e.key === 'Enter') { e.stopPropagation(); e.target.blur(); } }} onBlur={(e) => { if (e.target.value.trim() !== line) change({ words: { ...doc.words, [part.clip]: retype(list, p.first, p.last, e.target.value) } }); }} /></div>; })}</div>
              </>}
            </>}
            {tab === 'sound' && <>
              <label className="check"><input type="checkbox" checked={doc.level} onChange={(e) => change({ level: e.target.checked })} />Even out the volume</label>
              <p className="dim">Brings the video to the loudness TikTok, Shorts and Reels play at. You hear it in the saved video.</p>
              <h3>Music</h3>
              {doc.music ? <><p className="ed-of"><Music size={14} /> {doc.music.name}</p><Slider label="Music volume" min={0} max={1} step={0.05} value={doc.music.volume} onChange={(volume) => change({ music: { ...doc.music, volume } }, 'mv')} /><div className="row wrap"><button onClick={pickMusic}>Change song</button><button className="ghost" onClick={() => change({ music: null })}><X size={15} />Remove music</button></div></>
                : <button onClick={pickMusic}><Music size={15} />Add a song from your computer</button>}
              {current && <><h3>Selected piece</h3><Slider label="Volume" min={0} max={2} step={0.05} value={current.volume} onChange={(volume) => setPiece({ volume }, 'volume')} /><button onClick={() => setPiece({ volume: current.volume ? 0 : 1 })}>{current.volume ? 'Mute this piece' : 'Turn sound back on'}</button></>}
            </>}
          </div>
        </aside>
      </div>
      <footer>
        <div className="row">
          <button onClick={split} title="Cut the piece in two at the playhead"><Scissors size={16} />Split <kbd>S</kbd></button>
          <button disabled={doc.pieces.length < 2} onClick={remove}><Trash2 size={16} />Remove piece</button>
          <button onClick={() => setAdding(true)}><Plus size={16} />Add clips</button>
          <button onClick={addText}><Type size={16} />Add text</button>
          <span className="grow" /><span className="dim small">Drag a piece's ends to trim it, or drag the piece to move it.</span>
        </div>
        <Timeline doc={doc} tm={tm} clips={clips} base={base} now={now} sel={sel} onSeek={(x) => { pause(); seek(x); }} onPick={(pid, kind) => { setSel(pid); setTab(kind); }} change={change} />
      </footer>
      {busy && <div className="ed-busy" role="status"><strong>{saving.state === 'drawing' ? 'Drawing the text' : 'Making your video'}</strong><progress max="100" value={saving.percent} /><button onClick={stopExport}>Stop</button></div>}
      {adding && <PickClips title="Add clips" action="Add to the end" onPick={add} onClose={() => setAdding(false)} />}
    </div>
  );
}

// The pieces in order, each as wide as it is long, with the text underneath.
function Timeline({ doc, tm, clips, base, now, sel, onSeek, onPick, change }) {
  const ref = useRef(), drag = useRef(), [hold, setHold] = useState(null);
  // While an end is being dragged, the scale stays put so the edge follows the pointer.
  const total = hold || tm.total, pct = (s) => `${(s / total) * 100}%`;
  const seconds = (e) => { const r = ref.current.getBoundingClientRect(); return clamp((e.clientX - r.left) / r.width, 0, 1) * total; };
  const start = (d) => (e) => { if (e.button) return; e.preventDefault(); e.stopPropagation(); ref.current.setPointerCapture(e.pointerId); drag.current = { ...d, x: e.clientX, at: seconds(e), moved: false }; };
  const move = (e) => {
    const d = drag.current; if (!d) return;
    if (!d.moved && Math.abs(e.clientX - d.x) < 4 && d.kind !== 'seek') return;
    d.moved = true;
    const s = seconds(e), delta = s - d.at;
    if (d.kind === 'seek') return onSeek(Math.min(s, tm.total));
    if (d.kind === 'trim') {
      const { piece: p, side } = d, max = clips[p.clip].duration, v = side === 'a' ? clamp(p.a + delta * p.speed, 0, p.b - MIN * 2) : clamp(p.b + delta * p.speed, p.a + MIN * 2, max);
      change((x) => ({ pieces: x.pieces.map((q) => (q.id === p.id ? { ...q, [side]: v } : q)) }), `trim${p.id}${side}`);
    }
    if (d.kind === 'piece') {
      const over = tm.parts.find((p) => s >= p.at && s < p.at + p.len);
      if (over && over.id !== d.id) {
        const from = doc.pieces.findIndex((p) => p.id === d.id), to = doc.pieces.findIndex((p) => p.id === over.id), middle = over.at + over.len / 2;
        if ((to > from && s > middle) || (to < from && s < middle)) change((x) => { const list = [...x.pieces], [one] = list.splice(from, 1); list.splice(to, 0, one); return { pieces: list }; }, `move${d.id}`);
      }
    }
    if (d.kind === 'text') {
      const t = d.text, len = Math.min(t.to, tm.total) - t.from;
      const next = d.side === 'a' ? { from: clamp(t.from + delta, 0, t.to - 0.2) } : d.side === 'b' ? { to: clamp(Math.min(t.to, tm.total) + delta, t.from + 0.2, tm.total) } : (() => { const from = clamp(t.from + delta, 0, tm.total - len); return { from, to: from + len }; })();
      change((x) => ({ texts: x.texts.map((q) => (q.id === t.id ? { ...q, ...next } : q)) }), `tl${t.id}${d.side || ''}`);
    }
  };
  const up = () => { const d = drag.current; drag.current = null; setHold(null); if (d && !d.moved && d.kind !== 'seek') onSeek(Math.min(d.at, tm.total)); };
  const every = [1, 2, 5, 10, 15, 30, 60, 120, 300].find((n) => total / n <= 12) || 600;
  return (
    <div className="ed-time" ref={ref} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
      <div className="ed-ruler" onPointerDown={(e) => { start({ kind: 'seek' })(e); onSeek(Math.min(seconds(e), tm.total)); }}>{Array.from({ length: Math.floor(total / every) + 1 }, (_, i) => <span key={i} className="num" style={{ left: pct(i * every) }}>{time(i * every)}</span>)}</div>
      <div className="ed-track">{tm.parts.map((p) => <div key={p.id} className={`ed-piece ${p.id === sel ? 'on' : ''}`} data-piece={p.id} style={{ left: pct(p.at), width: pct(p.len), backgroundImage: `url(${base}/thumb/${p.clip}-strip)` }}
        onPointerDown={(e) => { onPick(p.id, 'clip'); start({ kind: 'piece', id: p.id })(e); }}>
        <i className="a" aria-label="Trim the start" onPointerDown={(e) => { setHold(tm.total); onPick(p.id, 'clip'); start({ kind: 'trim', side: 'a', piece: doc.pieces.find((q) => q.id === p.id) })(e); }} />
        <span>{clips[p.clip].title}{p.speed !== 1 && `, ${p.speed}x`}{p.volume === 0 && ', muted'}</span>
        <i className="b" aria-label="Trim the end" onPointerDown={(e) => { setHold(tm.total); onPick(p.id, 'clip'); start({ kind: 'trim', side: 'b', piece: doc.pieces.find((q) => q.id === p.id) })(e); }} />
      </div>)}</div>
      {doc.texts.map((t) => <div className="ed-textrow" key={t.id}><div className={`ed-textbar ${t.id === sel ? 'on' : ''}`} style={{ left: pct(Math.min(t.from, total)), width: pct(Math.max(0.2, Math.min(t.to, total) - t.from)) }} onPointerDown={(e) => { onPick(t.id, 'text'); start({ kind: 'text', text: t })(e); }}>
        <i className="a" onPointerDown={(e) => { onPick(t.id, 'text'); start({ kind: 'text', side: 'a', text: t })(e); }} /><span><Type size={12} />{t.text}</span><i className="b" onPointerDown={(e) => { onPick(t.id, 'text'); start({ kind: 'text', side: 'b', text: t })(e); }} /></div></div>)}
      {doc.music && <div className="ed-textrow"><div className="ed-textbar music" style={{ left: 0, width: pct(tm.total) }}><span><Music size={12} />{doc.music.name}</span></div></div>}
      <u style={{ left: pct(Math.min(now, total)) }} />
    </div>
  );
}
