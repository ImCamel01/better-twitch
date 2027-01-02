// The editing screen's own panels: what is said (cut the video by its words) and the vertical layout.
import { useEffect, useRef, useState } from 'react';
import { FastForward, Megaphone, MicOff, Move3d, Pause, Trash2, Vibrate, ZoomIn } from 'lucide-react';
import { call, useApp, useEvent } from './lib.jsx';
import { LayoutIcon, Source } from './shorts.jsx';
import { drawPicture } from './short-draw.js';
import { inkOf } from '../main/caption-presets.js';
import { H, LAYOUTS, LOOK, W, boxes } from '../main/short-model.js';

const clock = (s) => `${Math.floor(s / 60)}:${(s % 60).toFixed(1).padStart(4, '0')}`;
// Breaks the words into sentences, or at a pause.
function sentences(words) {
  const out = [];
  words.forEach((w, n) => {
    const last = out.at(-1), before = words[n - 1];
    if (last && (before.who || 0) === (w.who || 0) && !/[.!?]$/.test(before.w) && w.t - (before.t + before.d) < 0.9 && last.length < 30) last.push(n); else out.push([n]);
  });
  return out;
}

// Pick words and delete them: the video is cut with them.
export function Words({ project, version, busy, change, quietAsked }) {
  const [words, setWords] = useState(null), [people, setPeople] = useState(0), [sel, setSel] = useState(null), [edit, setEdit] = useState(null), [quiet, setQuiet] = useState(null), [fail, setFail] = useState(null), [working, setWorking] = useState(false);
  const load = () => call('clipEditorWords', project).then((r) => { setWords(r.words); setPeople(r.people && r.words.some((w) => w.who !== undefined) ? Math.min(5, Math.max(...r.words.map((w) => w.who || 0)) + 2) : 0); setFail(null); }, (e) => setFail(e.message));
  useEffect(() => { setSel(null); setQuiet(null); load(); }, [project, version]);
  const find = () => { setQuiet('looking'); call('clipEditorQuiet', project).then((r) => setQuiet(r.map((range) => ({ range, on: true }))), (e) => { setQuiet(null); setFail(e.message); }); };
  // After the reset above, so asking from the timeline's button still shows the list.
  useEffect(() => { if (quietAsked) find(); }, [quietAsked]);
  useEvent('short-listen', (d) => { if (!words) setFail(d.model ? 'Downloading the caption model, one time only' : null); });
  const [a, b] = sel || [1, 0];
  const remove = async () => {
    if (!sel || busy) return;
    // Cut from just before the first word to just before the next one kept, so no half word or gap is left.
    const first = words[a], last = words[b], before = words[a - 1], after = words[b + 1];
    const from = Math.max(before ? before.t + before.d : 0, first.t - 0.08), to = Math.max(last.t + last.d, Math.min(after ? after.t : last.t + last.d + 0.15, last.t + last.d + 0.6));
    setSel(null);
    await change('Cutting those words', [{ type: 'cut', ranges: [[from, to]] }]);
  };
  const pick = (n, e) => setSel(e.shiftKey && sel ? [Math.min(sel[0], n), Math.max(sel[1], n)] : [n, n]);
  const fix = async (n, text) => {
    setEdit(null);
    const w = words[n];
    if (!text.trim() || text.trim() === w.w) return;
    setWorking(true);
    try { await call('clipEditorFixWord', project, w.src, w.i, text); await load(); } catch (e) { setFail(e.message); }
    setWorking(false);
  };
  const fixWho = async (list, who) => {
    setWorking(true);
    try { await call('clipEditorFixWho', project, list.map((n) => ({ src: words[n].src, i: words[n].i })), who); await load(); } catch (e) { setFail(e.message); }
    setWorking(false);
  };
  const applyQuiet = async () => { const ranges = quiet.filter((q) => q.on).map((q) => q.range); setQuiet(null); if (ranges.length) await change('Cutting the quiet parts', [{ type: 'cut', ranges }]); };
  return <div className="ce-words" tabIndex={-1} onKeyDown={(e) => { if (!edit && (e.key === 'Delete' || e.key === 'Backspace')) { e.preventDefault(); remove(); } }}>
    <div className="ce-words-bar">
      <button disabled={!sel || busy} onClick={remove}><Trash2 size={15} />Delete {sel ? `${b - a + 1} word${b > a ? 's' : ''}` : 'words'}</button>
      <button disabled={busy || !words?.length || quiet === 'looking'} onClick={find}>{quiet === 'looking' ? 'Looking…' : 'Find dead air'}</button>
    </div>
    {Array.isArray(quiet) && <div className="ce-card">
      <strong>{quiet.length ? `Dead air: ${quiet.length}` : 'No dead air found'}</strong>
      {quiet.map((q, n) => <label key={n}><input type="checkbox" checked={q.on} onChange={() => setQuiet(quiet.map((x, i) => (i === n ? { ...x, on: !x.on } : x)))} />{clock(q.range[0])} to {clock(q.range[1])} <span>{(q.range[1] - q.range[0]).toFixed(1)} s</span></label>)}
      <div className="ce-card-buttons">{quiet.length > 0 && <button className="ce-save" disabled={busy} onClick={applyQuiet}>Cut them</button>}<button onClick={() => setQuiet(null)}>Close</button></div>
    </div>}
    <p className="ce-hint">{fail || (!words ? 'Listening to your clip…' : !words.length ? 'Nobody talks in this edit.' : 'Click a word, Shift-click another, press Delete. Double-click fixes a typo.' + (people ? ' Wrong person? Pick another one beside the time.' : ''))}{working ? ' Saving…' : ''}</p>
    <div className="ce-script">{words && sentences(words).map((s) => <p key={s[0]}>
      <button className="ce-time" title="Pick this sentence" onClick={() => setSel([s[0], s.at(-1)])}>{clock(words[s[0]].t)}</button>
      {people > 0 && <select className="ce-who" style={{ color: inkOf(words[s[0]].who, 'inherit') }} disabled={busy || working} aria-label="Who says this" title="Who says this. Changes the caption color" value={words[s[0]].who || 0} onChange={(e) => fixWho(s, Number(e.target.value))}>{Array.from({ length: people }, (_, k) => <option key={k} value={k}>Person {k + 1}</option>)}</select>}
      {s.map((n) => (edit === n ? <input key={n} autoFocus defaultValue={words[n].w} aria-label="Fix this word" onBlur={(e) => fix(n, e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); if (e.key === 'Escape') setEdit(null); }} />
        : <span key={n} role="button" aria-pressed={n >= a && n <= b} onClick={(e) => pick(n, e)} onDoubleClick={() => setEdit(n)}>{words[n].w} </span>))}
    </p>)}</div>
  </div>;
}

// Quick effects, each put where the playhead is with one press. Stickers have their own tool on the left.
const EFFECTS = [['punch', 'Zoom punch', 'A quick hit in and out', ZoomIn], ['shake', 'Shake', 'Half a second of shaking', Vibrate], ['push', 'Slow push', 'Creeps in over 3 seconds', Move3d], ['freeze', 'Freeze frame', 'Stops the picture for a moment', Pause], ['ramp', 'Speed ramp', 'Fast, then slow, then back', FastForward]];
const WHOLE = [['loud', 'Punch on loud moments', 'Zooms on the loudest spots, up to 5 a clip', Megaphone], ['swears', 'Bleep swears', 'Beeps over every swear word', MicOff]];
export function Memes({ busy, change }) {
  const row = ([name, label, about, Icon], note) => <button key={name} disabled={busy} onClick={() => change(note, [{ type: 'effect', name, at: 'playhead' }])}><Icon size={16} /><span><strong>{label}</strong><em>{about}</em></span></button>;
  return <div className="ce-memes">
    <h3>At the playhead</h3>
    <div className="ce-memes-list">{EFFECTS.map((e) => row(e, `Adding ${e[1].toLowerCase()}`))}</div>
    <h3>Whole edit</h3>
    <div className="ce-memes-list">{WHOLE.map((e) => row(e, 'Listening to your clip'))}</div>
  </div>;
}

const CAM_LAYOUTS = ['split', 'pip', 'cam'];
const Seg = ({ label, value, options, onChange }) => <div className="lay-row"><span>{label}</span><div className="seg" role="group" aria-label={label}>{options.map(([k, l]) => <button key={String(k)} aria-pressed={value === k} onClick={() => onChange(k)}>{l}</button>)}</div></div>;
const pct = (n) => `${n * 100}%`;
// Step 1: how the video fills a phone screen. Step 2: auto reframe, which moves a filled screen along with the person. The
// original is on the left with what is used of it, the finished picture on the right.
export function LayoutStage({ project, clip, busy, follows, onUse, onClose }) {
  const { base, settings, setSettings } = useApp(), [s, setS] = useState(null), [edit, setEdit] = useState(null), [drawing, setDrawing] = useState(false), [fail, setFail] = useState(null);
  const [auto, setAuto] = useState(!!follows), [path, setPath] = useState(null), [finding, setFinding] = useState(false), [look, setLook] = useState({ kind: 'looking' });
  const video = useRef(), canvas = useRef(), box = useRef(), live = useRef(), touched = useRef(false), marked = useRef(false);
  const pace = settings.followPace, close = settings.followClose, both = settings.followBoth;
  useEffect(() => {
    let here = true;
    setS(null); setFail(null);
    call('shortGet', clip).then(async (r) => {
      if (!here) return;
      const start = follows ? { ...r.edit, layout: 'fill' } : r.edit, draws = (e) => CAM_LAYOUTS.includes(e.layout) && !e.cam;
      setS(r); setEdit(start);
      const seen = await call('clipEditorLayoutLook', project).catch(() => ({ kind: 'unknown' }));
      if (!here) return;
      setLook(seen);
      // What was chosen in the meantime stays.
      if (touched.current) return;
      const near = seen.x == null ? {} : { game: { x: seen.x, y: seen.y, zoom: 1 } };
      if (seen.kind === 'camera') { setEdit({ ...start, ...near, cam: null, layout: 'fill' }); setAuto(true); }
      else { const next = seen.kind === 'moved' ? { ...start, cam: null } : start; setEdit(next); setDrawing(draws(next)); }
    }, (e) => here && setFail(e.message));
    return () => { here = false; };
  }, [clip, project]);
  const fills = edit?.layout === 'fill', on = auto && fills;
  // The first seconds are framed for real, so what the options do can be seen before anything changes.
  useEffect(() => {
    if (!on || !s) { setFinding(false); return undefined; }
    let here = true;
    setFinding(true); setFail(null);
    call('clipEditorReframe', project, { pace, close, both }).then((p) => { if (here) { setPath(p); setFinding(false); } }, (e) => { if (here) { setPath(null); setFail(e.message); setFinding(false); } });
    return () => { here = false; };
  }, [on, !!s, project, pace, close, both]);
  const shown = on && path?.keys ? path : null;
  live.current = edit && { e: shown ? { ...edit, follow: shown.keys } : edit, zoom: shown ? close : 1, stretch: shown };
  useEffect(() => {
    let raf;
    const loop = () => {
      const v = video.current, c = canvas.current?.getContext('2d'), now = live.current;
      if (v?.videoWidth && c && now) {
        const { e, zoom, stretch } = now;
        if (stretch && !v.seeking && (v.currentTime < stretch.from - 0.3 || v.currentTime >= stretch.to)) v.currentTime = stretch.from;
        c.setTransform(canvas.current.width / W, 0, 0, canvas.current.height / H, 0, 0); c.fillStyle = '#000'; c.fillRect(0, 0, W, H); drawPicture(c, e, { zoom }, v);
        if (stretch && box.current) { const r = boxes(e, { zoom }, v.videoWidth, v.videoHeight, v.currentTime).items[0].src; Object.assign(box.current.style, { left: pct(r.x / v.videoWidth), top: pct(r.y / v.videoHeight), width: pct(r.w / v.videoWidth), height: pct(r.h / v.videoHeight) }); }
      }
      raf = requestAnimationFrame(loop);
    };
    loop();
    return () => cancelAnimationFrame(raf);
  }, [s]);
  if (!s || !edit) return <div className="ce-layout"><p className="ce-hint">{fail || 'Opening the layout'}</p></div>;
  const change = (patch) => { touched.current = true; if (patch.cam) marked.current = true; setEdit((e) => ({ ...e, ...patch })); };
  const pick = (layout) => { change({ layout }); setDrawing(CAM_LAYOUTS.includes(layout) && !edit.cam); };
  // Only the layouts with a facecam wait for its box.
  const cams = CAM_LAYOUTS.includes(edit.layout), needsBox = cams && !edit.cam, marking = drawing && cams;
  const why = look.kind === 'looking' ? 'Looking at your clip to find where you are.'
    : look.kind === 'camera' ? (cams ? <>The camera fills this whole clip, so there is no facecam to mark.<button onClick={() => { pick('fill'); setAuto(true); }}>Use Fill the screen</button></> : fills ? 'The camera fills this whole clip, so Fill the screen fits best.' : '')
      : look.kind === 'moved' && needsBox ? 'The facecam is not where it was in your last clip, so mark it again.' : '';
  const use = () => onUse([{ type: 'frame', layout: edit.layout, cam: cams ? edit.cam : undefined, game: on ? { ...edit.game, zoom: 1 } : edit.game, camTop: edit.camTop, camShare: edit.camShare ?? undefined, pip: edit.pip || LOOK.pip }, ...(on ? [{ type: 'follow', on: true, pace, close, both }] : [])], cams && marked.current ? edit.cam : null, s.clip.login);
  return <div className="ce-layout shorts"><div className="lay" style={{ '--r': s.clip.width / s.clip.height || 16 / 9 }}>
    <div className="lay-views">
      <figure>
        <figcaption>Your clip</figcaption>
        <Source edit={{ ...edit, cam: cams ? edit.cam : null, ...(on ? { layout: 'fit' } : {}) }} part={null} size={s.clip} change={change} drawing={marking} setDrawing={setDrawing}>
          <video ref={video} src={`${base}/clip/${clip}`} muted loop autoPlay playsInline />
          {shown && <div className="crop still" ref={box} />}
        </Source>
      </figure>
      <figure className="lay-phone">
        <figcaption>On a phone</figcaption>
        <div><canvas ref={canvas} width={W / 2} height={H / 2} aria-label="How the tall video will look" />{on && finding ? <p role="status">Finding the person</p> : needsBox && <p>Mark the facecam to see this</p>}</div>
      </figure>
    </div>
    <p className="lay-say" role="status">{fail ? <span className="bad">{fail}</span> : marking ? (look.kind === 'camera' ? 'If there is a facecam after all, drag a box around it on your clip.' : 'Drag a box around the facecam on your clip.') : on ? (shown ? `Playing the first ${Math.round(shown.to - shown.from)} seconds with auto reframe on.` : finding ? 'Finding the person in the first seconds.' : 'Nobody was found in the first seconds, so the picture stays in the middle there.') : cams ? <>Drag the Facecam box onto the facecam{edit.layout !== 'cam' && ', and the other box onto the gameplay'}.<button onClick={() => { touched.current = true; setDrawing(true); }}>Draw the facecam box again</button></> : fills ? 'Drag the box on your clip to choose the part that shows.' : 'The whole picture shows, with a blurred copy behind it.'}</p>
    <div className="lay-steps">
      <section aria-labelledby="lay-1">
        <h3 id="lay-1"><b>1</b>Layout</h3>
        <div className="layouts">{Object.entries(LAYOUTS).map(([k, l]) => <button key={k} aria-pressed={edit.layout === k} onClick={() => pick(k)}><LayoutIcon k={k} /><span>{l}</span></button>)}</div>
        {why && <p className="ce-hint">{why}</p>}
      </section>
      <section aria-labelledby="lay-2">
        <h3 id="lay-2"><b>2</b><label htmlFor="lay-auto">Auto reframe</label><input id="lay-auto" type="checkbox" role="switch" className="switch" checked={on} disabled={!fills} onChange={(e) => { touched.current = true; setAuto(e.target.checked); }} /></h3>
        <p className="ce-hint">{fills ? 'Moves the picture with the person, so they stay in view.' : 'Works with Fill the screen.'}</p>
        {on && <div className="lay-options">
          <Seg label="Movement" value={pace} options={[['calm', 'Slow'], ['normal', 'Normal'], ['tight', 'Fast']]} onChange={(v) => setSettings({ followPace: v })} />
          <Seg label="How close" value={close} options={[[1, 'Wide'], [1.2, 'Closer'], [1.4, 'Closest']]} onChange={(v) => setSettings({ followClose: v })} />
          <Seg label="Two people" value={both} options={[[true, 'Keep both'], [false, 'Just one']]} onChange={(v) => setSettings({ followBoth: v })} />
        </div>}
      </section>
    </div>
    <div className="lay-go">
      <button onClick={onClose}>Back to the timeline</button>
      <p className="ce-hint">{needsBox || marking ? 'Mark the facecam first, then use this layout.' : 'Your video changes only when you press Use this layout.'}</p>
      <button className="primary ce-save" disabled={busy || needsBox || marking} onClick={use}>Use this layout</button>
    </div>
  </div></div>;
}
