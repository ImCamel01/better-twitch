// The editing screen's own panels: what is said (cut the video by its words) and the vertical layout.
import { useEffect, useRef, useState } from 'react';
import { FastForward, Megaphone, MicOff, Move3d, Pause, ScanFace, Trash2, Vibrate, ZoomIn } from 'lucide-react';
import { call, useApp, useEvent } from './lib.jsx';
import { Source } from './shorts.jsx';
import { drawPicture } from './short-draw.js';
import { H, LAYOUTS, LOOK, W } from '../main/short-model.js';

const clock = (s) => `${Math.floor(s / 60)}:${(s % 60).toFixed(1).padStart(4, '0')}`;
// Breaks the words into sentences, or at a pause.
function sentences(words) {
  const out = [];
  words.forEach((w, n) => {
    const last = out.at(-1), before = words[n - 1];
    if (last && !/[.!?]$/.test(before.w) && w.t - (before.t + before.d) < 0.9 && last.length < 30) last.push(n); else out.push([n]);
  });
  return out;
}

// Pick words and delete them: the video is cut with them.
export function Words({ project, version, busy, change, quietAsked }) {
  const [words, setWords] = useState(null), [sel, setSel] = useState(null), [edit, setEdit] = useState(null), [quiet, setQuiet] = useState(null), [fail, setFail] = useState(null), [working, setWorking] = useState(false);
  const load = () => call('clipEditorWords', project).then((r) => { setWords(r.words); setFail(null); }, (e) => setFail(e.message));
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
    <p className="ce-hint">{fail || (!words ? 'Listening to your clip…' : !words.length ? 'Nobody talks in this edit.' : 'Click a word, Shift-click another, press Delete. Double-click fixes a typo.')}{working ? ' Saving…' : ''}</p>
    <div className="ce-script">{words && sentences(words).map((s) => <p key={s[0]}>
      <button className="ce-time" title="Pick this sentence" onClick={() => setSel([s[0], s.at(-1)])}>{clock(words[s[0]].t)}</button>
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
// Facecam and gameplay boxes, dragged on the picture, with what the tall video will look like beside it.
export function LayoutStage({ clip, busy, follows, onFollow, onUse, onClose }) {
  const { base } = useApp(), [s, setS] = useState(null), [edit, setEdit] = useState(null), [drawing, setDrawing] = useState(false), [fail, setFail] = useState(null);
  const video = useRef(), canvas = useRef(), live = useRef();
  useEffect(() => { call('shortGet', clip).then((r) => { setS(r); setEdit(r.edit); if (!r.edit.cam && r.edit.layout === 'split') setDrawing(true); }, (e) => setFail(e.message)); }, [clip]);
  live.current = edit;
  useEffect(() => {
    let raf;
    const loop = () => {
      const v = video.current, c = canvas.current?.getContext('2d'), e = live.current;
      if (v?.videoWidth && c && e) { c.setTransform(canvas.current.width / W, 0, 0, canvas.current.height / H, 0, 0); c.fillStyle = '#000'; c.fillRect(0, 0, W, H); drawPicture(c, e, { zoom: 1 }, v); }
      raf = requestAnimationFrame(loop);
    };
    loop();
    return () => cancelAnimationFrame(raf);
  }, [s]);
  if (!s || !edit) return <div className="ce-layout"><p className="ce-hint">{fail || 'Opening the layout…'}</p></div>;
  const change = (patch) => setEdit((e) => ({ ...e, ...patch }));
  // Only the layouts with a facecam wait for its box.
  const needsBox = CAM_LAYOUTS.includes(edit.layout) && !edit.cam, marking = drawing && CAM_LAYOUTS.includes(edit.layout);
  return <div className="ce-layout shorts">
    <div className="ce-layout-kinds">{Object.entries(LAYOUTS).map(([k, l]) => <button key={k} aria-pressed={edit.layout === k} onClick={() => { change({ layout: k }); setDrawing(CAM_LAYOUTS.includes(k) && !edit.cam); }}>{l}</button>)}</div>
    <div className="ce-layout-views">
      <div className="ce-layout-source">
        <Source edit={edit} part={null} size={s.clip} change={change} drawing={marking} setDrawing={setDrawing}>
          <video ref={video} src={`${base}/clip/${clip}`} muted loop autoPlay playsInline />
        </Source>
        <p className="ce-hint">{marking ? 'Drag a box around the facecam.' : CAM_LAYOUTS.includes(edit.layout) ? <>Drag the yellow box onto the facecam and the white box onto the gameplay. <button onClick={() => setDrawing(true)}>Redraw facecam box</button></> : edit.layout === 'fill' ? 'Drag the white box onto the part to show.' : 'The whole picture shows, with a blurred copy behind it.'}</p>
      </div>
      <canvas ref={canvas} width={W / 3} height={H / 3} aria-label="How the tall video will look" />
    </div>
    <div className="ce-card-buttons">
      <button className="primary ce-save" disabled={busy || needsBox || marking} onClick={() => onUse({ type: 'frame', layout: edit.layout, cam: edit.cam, game: edit.game, camTop: edit.camTop, camShare: edit.camShare ?? undefined, pip: edit.pip || LOOK.pip }, edit.cam, s.clip.login)}>Use this layout</button>
      <button className="ce-follow" disabled={busy} aria-pressed={follows} title={follows ? 'Press to stop following' : 'Fills the screen and moves the crop with whoever is in the video. Only the crop changes.'} onClick={onFollow}><ScanFace size={16} />{follows ? 'Following the person' : 'Follow the person'}</button>
      <button onClick={onClose}>Back to the timeline</button>
      <p className="ce-hint">{needsBox || marking ? 'Draw the facecam box first, then use this layout.' : 'Nothing changes in your video until you press Use this layout.'}</p>
    </div>
  </div>;
}
