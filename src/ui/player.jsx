import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Hls from 'hls.js';
import { ChevronsLeft, ChevronsRight, CircleDot, Download, Heart, Keyboard, Link, Maximize, MessageSquare, Minimize, Pause, Play, Repeat, Scissors, SkipBack, SkipForward, Volume2, VolumeX, ZoomOut } from 'lucide-react';
import { Avatar, call, clamp, count, time, useApp, useEvent, useKeys, useLoad, useStored } from './lib.jsx';
import { InBar } from './titlebar.jsx';
import { vodUrl } from './home.jsx';
import { useFollows } from './account.jsx';
import { Trimmer, ago } from './timeline.jsx';
import { Activity, useActivity } from './activity.jsx';
import { ClipPanel, secs, spanOf, useCuts } from './clip-panel.jsx';
import { ClipStrip, FinderStrip } from './moment-strip.jsx';
import { InstantReplay } from './replay.jsx';
import { Chat, Replay } from './chat.jsx';
import { Frames, placeOf, posOf } from './frames.js';
import { Key, KeyHelp, actionFor } from './keys.jsx';
import { Tour } from './tour.jsx';
import { PastStream, StillLive } from './past-stream.jsx';
import { LastFilm } from './last-film.jsx';
import { useTint } from './ambient.jsx';
import './watch.css';

const LIVE = 4500; // closer than this counts as live
const BLANK = { title: '', hook: '', tags: [], recut: null, draft: null };
const qLabel = (q) => `${q.height}p${q.fps > 30 ? q.fps : ''}${q.codec !== 'h264' ? ` ${q.codec === 'av1' ? 'AV1' : 'HEVC'}` : ''}`;

// Drag to resize. size counts up when the pointer moves by `sign`.
function Splitter({ dir, size, sign, min, max, onSize, label }) {
  const d = useRef(null), vert = dir === 'row';
  return <div className={`split ${dir}`} role="separator" aria-orientation={vert ? 'horizontal' : 'vertical'} aria-label={label} title={label} tabIndex={0}
    onPointerDown={(e) => { e.preventDefault(); e.currentTarget.setPointerCapture(e.pointerId); d.current = { p: vert ? e.clientY : e.clientX, size }; }}
    onPointerMove={(e) => d.current && onSize(Math.round(clamp(d.current.size + sign * ((vert ? e.clientY : e.clientX) - d.current.p), min, max())))}
    onPointerUp={() => { d.current = null; }} onPointerCancel={() => { d.current = null; }}
    onKeyDown={(e) => { const s = { ArrowUp: -1, ArrowLeft: -1, ArrowDown: 1, ArrowRight: 1 }[e.key]; if (s) { e.stopPropagation(); e.preventDefault(); onSize(clamp(size + sign * s * 20, min, max())); } }} />;
}

// The clipping workspace, for both live channels and past streams.
// Positions are ms: wall-clock time when live, time into the video otherwise.
export function Player({ live, src, bounds, heat, ads, moments = [], activity, startAt, qualities, quality, onQuality, onClip, onMark, onDismiss, onPosition, streamStart, header, notice, overlay, theater, onTheater, jump, inAd, over, ctl, board, streamKey, channel, vod, pending, clips, clipsError, clipsNote, onClipsRetry, pastId, finder, info = {} }) {
  const { settings, setSettings, toast, go } = useApp();
  const video = useRef(), hls = useRef(), stage = useRef(), started = useRef(false);
  const [pos, setPos] = useState(null), [playing, setPlaying] = useState(false), [waiting, setWaiting] = useState(true);
  const [range, setRange] = useState(null), [cut, setCutAll] = useState(BLANK), [loop, setLoop] = useState(false), [saving, setSaving] = useState(0), [marking, setMarking] = useState(null);
  const [view, setView] = useState(null), [speed, setSpeed] = useState(1), [note, setNote] = useState(null), [idle, setIdle] = useState(false), [lag, setLag] = useState(0), [tuned, setTuned] = useState(false);
  const [again, setAgain] = useState(null), [picked, setPicked] = useState(null), [help, setHelp] = useState(false), [tab, setTab] = useState(settings.benchFirst), [big, setBig] = useState(false);
  const [bench, setBench] = useStored('size.bench', 350), [side, setSide] = useStored('size.clips', 310);
  const cuts = useCuts(streamKey), setCut = (p) => setCutAll((c) => ({ ...c, ...p }));
  const place = useRef(null), jumped = useRef(null), noted = useRef(), tuning = useRef(0), chase = useRef(false);
  const frames = useMemo(() => (src ? new Frames(src, live, board) : null), [src, live, !!board]);
  useEffect(() => () => frames?.close(), [frames]);
  // App messages sit outside the full screen area, so repeat them over the video there.
  const tell = (t) => { toast(t); if (document.fullscreenElement) { setNote(t.text); clearTimeout(noted.current); noted.current = setTimeout(() => setNote(null), 4000); } };
  useEffect(() => { const h = () => setBig(!!document.fullscreenElement); document.addEventListener('fullscreenchange', h); return () => document.removeEventListener('fullscreenchange', h); }, []);

  useEffect(() => {
    if (live) setTuned(false);
    if (!src) return;
    const h = hls.current = new Hls(live
      ? { liveSyncDuration: settings.liveDelay, liveMaxLatencyDuration: Infinity, lowLatencyMode: true, backBufferLength: 60, maxBufferLength: 20 }
      : { backBufferLength: 60, maxBufferLength: 40, startPosition: startAt || 0 });
    h.on(Hls.Events.ERROR, (_e, d) => {
      if (!d.fatal) return;
      if (d.type === Hls.ErrorTypes.MEDIA_ERROR) h.recoverMediaError(); else setTimeout(() => hls.current === h && h.startLoad(), 1500);
    });
    tuning.current = live && jump == null ? Date.now() : 0;
    h.loadSource(src); h.attachMedia(video.current);
    play();
    return () => { hls.current = null; h.destroy(); };
  }, [src]);

  useEffect(() => { const v = video.current; v.volume = settings.volume; v.muted = settings.muted; }, [settings.volume, settings.muted]);

  const read = useCallback(() => (video.current ? posOf(hls.current, video.current, live) : null), [live]);

  const seek = useCallback((ms) => {
    const v = video.current, h = hls.current;
    tuning.current = 0; chase.current = false;
    let to = placeOf(h, ms, live);
    if (to == null) return;
    if (live) { const d = h.latestLevelDetails; to = Math.min(to, Math.max(d.live ? h.liveSyncPosition ?? d.edge - settings.liveDelay : d.edge - 0.1, d.fragments[0].start)); }
    v.currentTime = to;
    setPos(ms);
    if (live && h.liveSyncPosition) setLag(Math.max(0, h.liveSyncPosition - to) * 1000);
  }, [live]);

  // Pausing before playback has begun rejects play(), which is fine.
  const play = () => video.current?.play().catch(() => {});
  const goLive = () => { const h = hls.current; if (live && !over && h?.liveSyncPosition) { setSpeed(1); video.current.currentTime = h.liveSyncPosition; play(); } };

  useEffect(() => { if (video.current) video.current.playbackRate = speed; }, [speed, src]);

  useEffect(() => {
    let id, last = 0;
    const tick = (t) => {
      id = requestAnimationFrame(tick);
      if (t - last < 100) return;
      last = t;
      const p = read();
      if (p == null) return;
      // How far behind the newest playable moment, in ms.
      const front = live ? hls.current?.liveSyncPosition : null, late = front ? Math.max(0, front - video.current.currentTime) * 1000 : 0;
      setPos(p); setLag(late); onPosition?.(p, late);
      // The first half minute can arrive after playback starts, so keep up with it until you touch something.
      if (tuning.current) {
        const v = video.current;
        if (Date.now() - tuning.current > 20000 || v.paused && v.readyState > 2) tuning.current = 0;
        else if (front - v.currentTime > 3 && !v.seeking) { v.currentTime = front; return; }
      }
      // A stall while live (an ad break, a slow network) leaves you behind, so play a touch faster until that's made up.
      const v = video.current, rate = chase.current && late > 2500 ? (late > 6000 ? 1.25 : 1.1) : speed;
      if (live && (v.paused || range || speed !== 1 || late <= 2500 && v.readyState > 2)) chase.current = false;
      if (live && v.playbackRate !== rate) v.playbackRate = rate;
      // Asked to open at a moment, or playing something the recording has since let go of.
      if (jump != null && jumped.current !== jump && bounds) { jumped.current = jump; seek(clamp(jump, bounds[0], bounds[1])); return; }
      if (live && bounds && p < bounds[0] - 500 && !video.current.paused && !video.current.seeking) seek(bounds[0] + 2000);
      if (loop && range && (p >= range[1] - 40 || p < range[0] - 600) && !video.current.seeking) seek(range[0]);
    };
    id = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(id);
  }, [read, seek, loop, range, onPosition, jump, bounds, live, speed]);

  const site = String(vod || channel).startsWith('kick~') ? 'Kick' : 'Twitch';
  const [from, to] = bounds || [0, 1], ready = pos != null && !!bounds;
  const atEdge = live && !over && lag < LIVE, gone = live && pos != null && bounds && pos < from - 1000;
  const frame = 1000 / (qualities?.find((q) => q.id === quality)?.fps || 30);
  const label = (v) => (live ? (streamStart ? time((v - streamStart) / 1000) : ago(to - v)) : time(v / 1000));
  if (ctl) ctl.current = { seek, label, pos: () => pos };

  useEffect(() => { if (atEdge && speed > 1) setSpeed(1); }, [atEdge, speed]);

  const remember = () => { place.current ??= { pos, edge: atEdge, paused: video.current.paused }; };
  const openRange = (a, b, as = {}) => {
    a = clamp(a, from, to); b = clamp(b, from, to);
    if (b - a < 500) { tell({ text: 'Nothing recorded there yet. Give it a few seconds.' }); return false; }
    remember();
    setCutAll({ ...BLANK, ...as }); setRange([a, b]); setLoop(false); setMarking(null); setAgain(null);
    const pad = Math.max(settings.trimMargin * 1000, (b - a) * 0.6);
    setView([Math.max(from, a - pad), Math.min(to, b + pad)]);
    return true;
  };
  const last = (n) => [Math.max(from, pos - n * 1000), pos];
  const quick = () => pos && openRange(...last(settings.quickSeconds));
  // A moment brings its own start and end when the finder worked them out. Chat reacts late, so otherwise lead in well before it.
  const spanFor = (m) => (m.start != null && m.end > m.start ? [m.start, m.end] : [m.at - (settings.quickSeconds - 8) * 1000, m.at + 8000]).map((v) => clamp(v, from, to));
  const trimMoment = (m) => { const [a, b] = spanFor(m); setPicked(m.id); if (openRange(a, b, { title: m.kind === 'mark' || m.kind === 'clip' ? m.title || '' : '' })) seek(a); };
  const watchMoment = (m) => { setPicked(m.id); if (range) close(true); seek(clamp(spanFor(m)[0], from, to)); play(); };
  // A clip from before this recording opens in the past stream, or on the site when there is none. Saving takes the clip as it is.
  const here = (c) => !live || (c.at != null && !!bounds && c.start >= from - 500 && c.end <= to + 500);
  const watchClip = (c) => (here(c) ? watchMoment(c) : pastId && c.offset != null ? go({ view: 'vod', id: pastId, at: c.offset }) : call('openExternal', c.url).catch((e) => tell({ text: e.message, bad: true })));
  const saveClip = (c) => (here(c) ? store(spanFor(c), { ...BLANK, title: c.title }) : call('download', { url: c.url, title: c.title }).then(() => tell({ text: 'Saving to your Library', go: { view: 'downloads' } }), (e) => tell({ text: e.message, bad: true })));
  const close = (stay, saved) => {
    setRange(null); setView(null); setLoop(false); setCutAll(BLANK);
    // Trimming moves the video around, so go back to where you were watching.
    const p = place.current;
    place.current = null;
    if (!p || stay === true || (saved && settings.afterSave === 'stay')) return;
    if (p.edge) { if (!atEdge || video.current.paused) goLive(); } else if (Math.abs(pos - p.pos) > 1500) seek(p.pos);
    if (!p.paused) play();
  };

  // then: 'capcut' or 'vertical', what to do with the clip once it's saved.
  const store = async (r, as = BLANK, then) => {
    setSaving((n) => n + 1);
    try {
      const what = { start: r[0], end: r[1], title: as.title, hook: as.hook, tags: as.tags };
      const c = as.recut ? await call('recut', as.recut, what) : await onClip(what);
      tell({ text: `Saved "${c.title}" to your Library`, clip: c.id });
      if (then === 'vertical') { if (document.fullscreenElement) await document.exitFullscreen(); go({ view: 'short', clip: c.id }); }
      if (then === 'capcut') { const n = await call('sendToCapCut', [c.id]); tell({ text: `Made the CapCut project "${n}". Click it on CapCut's home screen.` }); }
      return c;
    } catch (e) { tell({ text: `That didn't work. ${e.message}`, bad: true }); return null; } finally { setSaving((n) => n - 1); }
  };
  const drop = (id) => cuts.setDrafts((l) => l.filter((d) => d.id !== id));
  const save = async (then) => {
    if (!range) return;
    const r = range, as = cut;
    close(false, true);
    const c = await store(r, as, then);
    if (c && as.draft) drop(as.draft);
  };
  const saveLast = (n) => pos && store(last(n));
  const queue = () => {
    if (!range || cut.recut) return;
    const d = { id: cut.draft || crypto.randomUUID(), start: range[0], end: range[1], title: cut.title, hook: cut.hook, tags: cut.tags };
    cuts.setDrafts((l) => [d, ...l.filter((x) => x.id !== d.id)]);
    close(); tell({ text: 'Kept for later. Find it under "My clips", then save them all at once.' });
  };
  const storing = useRef(false);
  const saveDrafts = async (list) => {
    if (storing.current) return;
    storing.current = true;
    for (const d of list) { const c = await store([d.start, d.end], { ...BLANK, title: d.title, hook: d.hook, tags: d.tags }); if (c) drop(d.id); }
    storing.current = false;
  };
  // A live recording only goes back so far. Save queued cuts before the part they need is gone.
  const leaving = live && bounds ? cuts.drafts.filter((d) => d.id !== cut.draft && d.end > from && d.start < from + 60000 && to - from > 180000) : [], lost = live && bounds ? cuts.drafts.filter((d) => d.end <= from) : [];
  useEffect(() => { if (leaving.length) saveDrafts(leaving); }, [leaving.length > 0]);
  useEffect(() => { if (lost.length) cuts.setDrafts((l) => l.filter((d) => d.end > from)); }, [lost.length > 0]);

  const changeRange = (r, kind) => {
    setRange(r);
    // Show the frame being cut on while a handle moves.
    if (kind === 'in' || kind === 'out') { setLoop(false); video.current.pause(); seek(kind === 'in' ? r[0] : r[1]); }
  };
  const fit = (r) => { setRange(r); setView(([a, b]) => [Math.max(from, Math.min(a, r[0] - 3000)), Math.min(to, Math.max(b, r[1] + 3000))]); };
  const nudge = (i, ms) => { const r = [...range]; r[i] = clamp(r[i] + ms, from, to); if (r[1] - r[0] < 500) return; fit(r); setLoop(false); video.current.pause(); seek(r[i]); };
  const setLength = (n) => { const b = Math.min(to, range[0] + n * 1000); fit([Math.max(from, Math.min(range[0], b - n * 1000)), b]); };
  const setEdge = (i) => {
    if (!pos) return;
    if (!range) {
      if (!i) { setMarking(pos); return; }
      return marking != null && marking < pos ? openRange(marking, pos) : quick();
    }
    const r = [...range]; r[i] = pos;
    if (r[1] - r[0] >= 500) fit(r);
  };
  const widen = () => setView(([a, b]) => [Math.max(from, a - 60000), Math.min(to, b + 60000)]);

  const toggle = () => (video.current.paused ? play() : video.current.pause());
  const full = () => (document.fullscreenElement ? document.exitFullscreen() : stage.current.closest('.watch').requestFullscreen());
  const step = (n) => { video.current.pause(); setLoop(false); seek(pos + n * frame); };
  const spike = (dir) => {
    const list = [...moments].sort((a, b) => a.at - b.at).map((m) => [spanFor(m)[0], m]).filter(([, m]) => m.at >= from && m.at <= to);
    const hit = dir > 0 ? list.find(([t]) => t > pos + 1500) : list.findLast(([t]) => t < pos - 3000);
    hit ? watchMoment(hit[1]) : tell({ text: dir > 0 ? 'No more moments after this' : 'No moments before this' });
  };
  const replay = () => (again ? setAgain(null) : pos - from < 2000 ? tell({ text: 'Not enough recorded yet for a replay.' }) : setAgain([Math.max(from, pos - settings.replaySeconds * 1000), pos]));
  const still = async () => {
    const v = video.current;
    if (!v?.videoWidth) return;
    const c = document.createElement('canvas'), at = pos;
    c.width = v.videoWidth; c.height = v.videoHeight;
    c.getContext('2d').drawImage(v, 0, 0);
    try {
      const png = new Uint8Array(await (await new Promise((ok) => c.toBlob(ok, 'image/png'))).arrayBuffer());
      const file = await call('saveStill', { channel: info.name, title: `${info.name} at ${label(at).replace(/:/g, '.')}`, png });
      tell({ text: 'Saved the picture', file });
    } catch (e) { tell({ text: `Couldn't save the frame. ${e.message}`, bad: true }); }
  };
  const mark = () => { if (!pos) return; onMark(pos); tell({ text: 'Marked. Find it under "Moment finder clips".' }); };
  const quiet = useRef();
  const wake = () => { setIdle(false); clearTimeout(quiet.current); quiet.current = setTimeout(() => setIdle(true), 2500); };
  useEffect(() => () => clearTimeout(quiet.current), []);
  const volume = (p) => setSettings(p);
  const playRange = () => { if (loop) return setLoop(false); seek(range[0]); setLoop(true); play(); };
  const skip = (s) => pos && seek(clamp(pos + s * 1000, from, to));

  useKeys((e, typing) => {
    if (help) return;
    if (typing) { if (e.key === 'Enter' && range && e.target.closest('.details')) save(); if (e.key === 'Escape') e.target.blur(); return; }
    wake();
    if (e.target.type === 'range' && e.key.startsWith('Arrow')) return;
    if (e.target.closest?.('button') && (e.key === ' ' || e.key === 'Enter')) return;
    const id = actionFor(e, settings.keys) || (e.key.toLowerCase() === 'k' && 'play');
    if (!id) return;
    const lens = Object.fromEntries(settings.clipLengths.slice(0, 6).map((n, i) => [`len${i}`, () => (range ? setLength(n) : saveLast(n))]));
    const map = {
      ...lens, play: toggle, back5: () => skip(-settings.seekShort), ahead5: () => skip(settings.seekShort), back1: () => skip(-1), ahead1: () => skip(1), back10: () => skip(-settings.seekLong), ahead10: () => skip(settings.seekLong),
      clip: quick, clipNow: () => saveLast(settings.quickSeconds), in: () => setEdge(0), out: () => setEdge(1), mark, still, replay,
      full, chat: onTheater, live: goLive, frameBack: () => pos && step(-1), frameAhead: () => pos && step(1), prev: () => pos && spike(-1), next: () => pos && spike(1),
      preview: () => range && playRange(), save: () => range && save(), queue, capcut: () => range && window.app.platform === 'darwin' && save('capcut'), vertical: () => range && save('vertical'),
      cancel: () => (range ? close() : again ? setAgain(null) : setMarking(null)),
      louder: () => volume({ volume: clamp(settings.volume + 0.05, 0, 1), muted: false }), quieter: () => volume({ volume: clamp(settings.volume - 0.05, 0, 1) }),
      rows: () => stage.current.querySelector('[data-rows]')?.click(), help: () => setHelp(true),
    };
    if (map[id]) { e.preventDefault(); map[id](); }
  });
  // The clip key that works while another program is in front.
  useEvent('global-clip', () => pos && store(last(settings.quickSeconds)).then((c) => call('tellOutside', c ? 'Clip saved' : "The clip didn't save", c?.title).catch(() => {})));

  // Rows for the activity view: what the engine found, plus your own cuts and marks.
  const mine = [...cuts.saved.filter((c) => c.start_ms != null).map((c) => ({ id: c.id, at: spanOf(c)[0], end: spanOf(c)[1], label: `Saved: ${c.title}` })),
    ...cuts.drafts.map((d) => ({ id: d.id, at: d.start, end: d.end, label: `Kept for later: ${d.title || `cut at ${label(d.start)}`}`, draft: true })),
    ...moments.filter((m) => m.kind === 'mark').map((m) => ({ id: m.id, at: m.at, mark: true, label: 'Your mark' }))];
  const mineKey = JSON.stringify(mine);
  const rows = useMemo(() => {
    const l = activity?.rows || [], own = { id: 'cuts', label: 'Your clips and marks', help: 'Clips you saved from this stream, cuts you kept for later, and moments you marked.', draw: 'cuts', items: mine };
    const i = l.findIndex((r) => r.draw === 'spikes');
    return [...l.slice(0, i + 1), own, ...l.slice(i + 1)];
  }, [activity, mineKey]);
  const ranks = useMemo(() => new Map((activity?.rows.find((r) => r.draw === 'spikes')?.items || []).map((m) => [m.id, m.rank])), [activity]);
  const doing = range || (marking != null && ready ? [marking, Math.max(pos, marking)] : null) || again;

  const lanes = <Activity rows={rows} from={from} to={to} now={pos ?? to} zero={live ? streamStart ?? from : 0} range={doing} label={label} frames={frames} live={live} mini={big} picked={picked} pending={finder?.on === false ? 'Turn on Moment finder under "Moment finder clips" to have the biggest moments numbered here.' : pending}
    onSeek={(v) => { seek(v); }} onSelect={(r) => { if (openRange(...r)) seek(r[0]); }} onPick={watchMoment} onClip={trimMoment} />;
  const trimmer = range && view && <section className="trim" data-tour="trim">
    <header><h3>Trim your clip</h3><button className={loop ? 'on' : ''} onClick={playRange}><Repeat size={15} />{loop ? 'Stop preview' : 'Play the cut'}<Key id="preview" /></button><button onClick={widen}><ZoomOut size={15} />Show more around it</button>{settings.showHints && <span className="hint">Drag the gold ends, or press <Key id="in" /> and <Key id="out" /> while it plays.</span>}</header>
    <Trimmer frames={frames} from={view[0]} to={view[1]} now={pos ?? from} zero={live ? streamStart ?? from : 0} heat={heat} ads={ads} moments={moments} cuts={mine.filter((c) => !c.mark && c.id !== cut.recut && c.id !== cut.draft)} range={range} onRange={changeRange} onSeek={seek} label={label} source={live ? { channel } : { vod }} />
  </section>;

  return (
    <div className={`player ${idle && playing && !range ? 'idle' : ''} ${range ? 'trimming' : ''} clips-${settings.clipSide}`} ref={stage} onPointerMove={wake} style={{ '--bench': `${range ? 226 : bench}px`, '--clips': `${side}px` }}>
      {header}
      <div className="stage">
        <div className="screen">
          <video ref={video} onClick={toggle} onDoubleClick={full} onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)} onWaiting={() => { setWaiting(true); if (live && atEdge && started.current && !video.current.seeking) chase.current = true; }} onPlaying={() => { setWaiting(false); setTuned(true); started.current = true; }} />
          {overlay || (gone ? <div className="veil"><h3>This part has left the recording</h3><p>Press play to carry on from the oldest part still kept.</p></div>
            : waiting && !range && <div className="veil busy">{live && inAd && atEdge ? <><h3>Ad break</h3><p>The stream picks up here when it ends. You can rewind and clip in the meantime.</p></> : started.current ? 'Catching up' : live ? 'Tuning in' : 'Opening the video'}</div>)}
          {note && <div className="said" role="status">{note}</div>}
          {again && src && <InstantReplay key={again[1]} src={src} live={live} from={again[0]} to={again[1]} onClip={(r) => { if (openRange(...r)) seek(r[0]); }} onClose={() => setAgain(null)} />}
        </div>
        <Splitter dir="col" size={side} sign={settings.clipSide === 'left' ? 1 : -1} min={250} max={() => Math.min(620, stage.current.clientWidth * 0.5)} onSize={setSide} label="Drag to resize the clip panel" />
        <ClipPanel range={range} cut={cut} setCut={setCut} cuts={cuts} ready={ready} live={live} now={pos} marking={marking} saving={saving} frames={frames} bounds={bounds} label={label} frame={frame}
          onClipLast={quick} onSaveLast={saveLast} onIn={() => setEdge(0)} onOut={() => setEdge(1)} onUnmark={() => setMarking(null)} onReplay={replay} onMark={mark} onStill={still}
          onNudge={nudge} onLength={setLength} onSave={save} onQueue={queue} onClose={() => close()}
          onEdit={(d) => { if (openRange(d.start, d.end, { title: d.title, hook: d.hook, tags: d.tags, draft: d.id })) seek(d.start); }} onDrop={(d) => drop(d.id)} onSaveAll={() => saveDrafts(cuts.drafts)}
          onRename={(d, title) => cuts.setDrafts((l) => l.map((x) => (x.id === d.id ? { ...x, title } : x)))}
          onRecut={(c) => { const [a, b] = spanOf(c); if (openRange(a, b, { title: c.title, hook: c.hook, tags: c.tags, recut: c.id })) seek(a); }} />
      </div>
      <div className="deck">
        {big && (trimmer || lanes)}
        {settings.lastFilm && !big && !range && ready && <LastFilm frames={frames} now={pos} from={from} to={to} seconds={settings.quickSeconds} label={label} onSeek={(v) => { seek(v); }} onClip={(a, b) => openRange(a, b)} />}
        <div className="controls">
          {big && !range && <button className="primary" onClick={quick}><Scissors size={16} />Clip last {secs(settings.quickSeconds)}<Key id="clip" /></button>}
          <button className="ghost" onClick={toggle}>{playing ? <Pause size={18} /> : <Play size={18} />}<span>{playing ? 'Pause' : 'Play'}</span></button>
          <button className="ghost" onClick={() => skip(-settings.seekLong)} title={`Back ${settings.seekLong} seconds`}><SkipBack size={16} /><span>{settings.seekLong}s</span></button>
          <button className="ghost" onClick={() => skip(settings.seekLong)} title={`Forward ${settings.seekLong} seconds`}><SkipForward size={16} /><span>{settings.seekLong}s</span></button>
          {live && over ? <span className="num dim">{label(pos ?? to)}</span> : live ? tuned && <button className={`edge ${atEdge ? 'live' : ''}`} onClick={goLive} title="Jump to live">{atEdge ? 'Live' : <>Go live <span className="num">{ago(lag)}</span></>}</button>
            : null}
          <span className="clock num">{pos != null && label(pos)}{!live && ` / ${time(to / 1000)}`}</span>
          <span className="grow" />
          <button className="ghost" onClick={() => pos && spike(-1)} disabled={!moments.length} title={finder?.on === false ? 'Turn on Moment finder to jump between moments' : 'Go to the moment before this'}><ChevronsLeft size={17} /><span>Moment</span></button>
          <button className="ghost" onClick={() => pos && spike(1)} disabled={!moments.length} title={finder?.on === false ? 'Turn on Moment finder to jump between moments' : 'Go to the next moment'}><span>Moment</span><ChevronsRight size={17} /></button>
          <span className="grow" />
          <button className="icon ghost" onClick={() => volume({ muted: !settings.muted })} aria-label={settings.muted ? 'Unmute' : 'Mute'} title={settings.muted ? 'Unmute' : 'Mute'}>{settings.muted ? <VolumeX size={17} /> : <Volume2 size={17} />}</button>
          <input className="vol" type="range" min="0" max="1" step="0.01" value={settings.muted ? 0 : settings.volume} aria-label="Volume" title="Volume" onChange={(e) => volume({ volume: Number(e.target.value), muted: false })} />
          <label title="Playback speed"><span>Speed</span><select value={speed} disabled={atEdge} onChange={(e) => { setSpeed(Number(e.target.value)); e.target.blur(); }} aria-label="Speed">{[0.25, 0.5, 1, 1.25, 1.5, 2].map((n) => <option key={n} value={n}>{n}x</option>)}</select></label>
          {qualities?.length > 0 && <label title="Picture quality, used for clips too"><span>Quality</span><select value={quality || ''} onChange={(e) => { onQuality(e.target.value); e.target.blur(); }} aria-label="Quality">{qualities.map((q) => <option key={q.id} value={q.id}>{qLabel(q)}</option>)}</select></label>}
          <button className={`ghost ${theater ? '' : 'on'}`} onClick={onTheater} title="Show or hide chat"><MessageSquare size={16} /><span>{theater ? 'Show chat' : 'Chat'}</span></button>
          <button className="ghost" onClick={() => setHelp(true)} title="Every shortcut"><Keyboard size={16} /><span>Shortcuts</span></button>
          <button className="ghost" onClick={full} title="Full screen">{big ? <Minimize size={16} /> : <Maximize size={16} />}<span>{big ? 'Exit' : 'Full screen'}</span></button>
        </div>
        {!big && notice}
      </div>
      {!big && <>
        <Splitter dir="row" size={bench} sign={-1} min={120} max={() => stage.current.clientHeight - 330} onSize={setBench} label="Drag to give the video or the activity more room" />
        <div className="bench">
          {trimmer || <>
            <nav className="tabs"><button aria-pressed={tab === 'activity'} onClick={() => setTab('activity')} data-tour="activity">Activity timeline</button><button aria-pressed={tab === 'moments'} onClick={() => setTab('moments')} data-tour="moments">Moment finder clips{moments.length > 0 && <b className="badge num">{moments.length}</b>}</button><button aria-pressed={tab === 'clips'} onClick={() => setTab('clips')} data-tour="clips">{site} clips{clips?.length > 0 && <b className="badge num">{clips.length.toLocaleString()}</b>}</button></nav>
            {tab === 'activity' ? lanes : tab === 'clips' ? <ClipStrip key={streamKey} site={site} clips={clips} error={clipsError} note={clipsNote} onRetry={onClipsRetry} picked={picked} label={label} frames={frames} live={live} here={here} past={!!pastId} onWatch={watchClip} onTrim={trimMoment} onSave={saveClip} />
              : <FinderStrip finder={finder} moments={moments} ranks={ranks} picked={picked} label={label} frames={frames} live={live} pending={pending} onWatch={watchMoment} onTrim={trimMoment} onSave={(m) => store(spanFor(m))} onDismiss={onDismiss} />}
          </>}
        </div></>}
      {!big && <><Tour name="watch" ready={ready && !range} /><Tour name="trim" ready={!!range} /></>}
      {help && <KeyHelp onClose={() => setHelp(false)} />}
    </div>
  );
}

const Side = ({ size, onSize, left, children }) => <><Splitter dir="col" size={size} sign={left ? 1 : -1} min={240} max={() => 560} onSize={onSize} label="Drag to resize chat" />{children}</>;

// Whether Moment finder works for this streamer, and the switch for it.
function useFinder(login, name) {
  const { settings, toast } = useApp(), all = settings.momentEveryone, on = !!login && (all || settings.scouts.includes(login));
  return { on, all, name, gb: settings.momentGB, set: (x) => call('scout', login, x).catch((e) => toast({ text: e.message, bad: true })) };
}
const clipRow = (c, at) => ({ id: `clip-${c.url}`, url: c.url, kind: 'clip', at, start: at, end: at == null ? null : at + c.duration * 1000, offset: c.offset, made: c.createdAt ? Date.parse(c.createdAt) : null, strength: 0, title: c.title, views: c.views, by: c.by, duration: c.duration, preview: c.preview });

export function Watch({ channel, at }) {
  const { settings, setSettings, go, channels, toast } = useApp();
  const [session, setSession] = useState(null), [error, setError] = useState(null), [status, setStatus] = useState(null);
  const [tl, setTl] = useState(null), [moments, setMoments] = useState([]), [theater, setTheater] = useStored('chat.hidden', false), [chatSize, setChatSize] = useStored('size.chat', 312), [cutoff, setCutoff] = useState(null);
  const [extra, setExtra] = useState(null), ctl = useRef(null);
  const info = channels.find((c) => c.login === channel) || extra;

  useEffect(() => {
    let on = true;
    setSession(null); setError(null); setStatus(null); setTl(null); setMoments([]);
    call('channel', channel).then((c) => on && setExtra(c)).catch(() => {});
    call('watch', channel).then((s) => { if (on) { setSession(s); setStatus(s.status); setMoments(s.moments); } }, (e) => on && setError(e.message));
    return () => { on = false; };
  }, [channel]);

  useEvent('recorder', (s) => { if (s.channel === channel) setStatus(s); });
  useEvent('moment', (d) => { if (d.channel === channel) setMoments((l) => [...l.filter((m) => m.id !== d.moment.id), d.moment].sort((a, b) => a.at - b.at)); });
  useEvent('moment-gone', (d) => { if (d.channel === channel) setMoments((l) => l.filter((m) => m.id !== d.id)); });
  useEffect(() => {
    if (!session) return;
    const load = () => call('timeline', channel).then((t) => t && setTl(t)).catch(() => {});
    load();
    const t = setInterval(load, 1000);
    return () => clearInterval(t);
  }, [session, channel]);

  const end = useRef(0);
  end.current = tl?.end || 0;
  const position = useCallback((p, late) => { setCutoff(end.current && late >= LIVE ? Math.floor((Date.now() - (end.current - p)) / 1000) * 1000 : null); }, []);

  const state = status?.status;
  const has = !!tl?.start;
  const { app: inApp, twitch: onTwitch } = useFollows(), followed = inApp.has(channel), theirs = !followed && onTwitch.has(channel), pinned = settings.pinned.includes(channel);
  const overlay = error || state === 'error' ? <div className="veil"><h3>Couldn't open {info?.name || channel}</h3><p>{error || status.error}</p><button onClick={() => call('watch', channel).then((s) => { setError(null); setSession(s); setStatus(s.status); }).catch((e) => setError(e.message))}>Try again</button></div>
    : state === 'ended' && !has ? <div className="veil"><h3>{info?.name || channel} is offline</h3><p>{channel.startsWith('kick~') ? 'Their clips are still here.' : 'Past streams are still here to watch and clip.'}</p><button onClick={() => go({ view: 'channel', login: channel })}>{channel.startsWith('kick~') ? 'See their clips' : 'See past streams'}</button></div>
    : !has ? <div className="veil">{tl?.inAd ? <><h3>Ad break</h3><p>The stream starts when it ends.</p></> : `Tuning in to ${info?.name || channel}`}</div> : null;
  const activity = useActivity({ login: channel }, !!session && has);
  const finder = useFinder(channel, info?.name || channel), kick = channel.startsWith('kick~');
  useEffect(() => { if (session) call('moments', channel).then(setMoments).catch(() => {}); }, [finder.on, session, channel]);
  // What viewers clipped so far, asked again every minute.
  const [made, setMade] = useState({}), loadClips = useRef();
  useEffect(() => {
    setMade({});
    if (!info?.live) return;
    let on = true;
    const load = loadClips.current = () => call('streamClips', channel).then((r) => on && setMade(r), (e) => on && setMade((m) => (m.list ? m : { error: e.message })));
    load();
    const t = setInterval(load, 60000);
    return () => { on = false; clearInterval(t); };
  }, [channel, info?.live?.id, has]);
  const clips = useMemo(() => (made.list ? made.list.map((c) => clipRow(c, c.at)) : info && !info.live ? [] : null), [made, !info?.live]);
  const who = info?.name || channel, few = kick ? `Kick has no clips of this stream to show yet. ${made.state === 'open' ? 'It often holds new clips back for up to two weeks.' : "It doesn't say where a clip belongs until the past stream is up."}` : `Nobody has clipped this stream on Twitch yet. New clips show up here within a minute or two.`;
  const clipsNote = !clips?.length ? few : made.state === 'open' ? null : made.state === 'off' ? `${who} doesn't keep past streams, so these clips can be saved, but not opened at their spot in the stream.`
    : `${made.state === 'subs' ? 'The past stream is for subscribers only' : "The past stream can't be opened right now"}, so clips from before your recording started can be saved, but not trimmed here.`;
  const kept = has ? moments.filter((m) => m.at >= tl.start) : moments;

  useTint(info?.live?.preview);
  return (
    <div className={`watch chat-${settings.chatSide} ${theater ? 'theater' : ''}`} style={{ '--chat': `${chatSize}px` }}>
      <div className="main">
        <Player live src={session && has ? session.url : null} bounds={has ? [tl.start, tl.end] : null} heat={tl?.heat} ads={tl?.ads} moments={kept} activity={activity} finder={finder} clips={clips} clipsError={made.error} clipsNote={clipsNote} onClipsRetry={() => { setMade({}); loadClips.current?.(); }} pastId={made.state === 'open' ? made.id : null} channel={channel} streamKey={info?.live?.id} info={{ name: info?.name || channel, title: info?.live?.title || '' }}
          streamStart={info?.live ? Date.parse(info.live.startedAt) : null} qualities={status?.qualities} quality={status?.quality} onQuality={(q) => { call('liveQuality', channel, q); toast({ text: 'Switching quality. New video uses it in a few seconds.' }); }}
          onClip={(r) => call('clipLive', { channel, ...r })} onMark={(p) => call('mark', channel, p)} onDismiss={(m) => call('dismissMoment', channel, m.id)} onPosition={position} overlay={overlay} theater={theater} onTheater={() => setTheater((t) => !t)} jump={at} inAd={tl?.inAd} over={state === 'ended'} ctl={ctl}
          notice={<PastStream key={channel} channel={channel} live={!!info?.live && state !== 'ended'} start={tl?.start} from={info?.live ? Date.parse(info.live.startedAt) : null} pinned={pinned} />}
          header={<InBar><div className="top">
            <button className="plain" onClick={() => go({ view: 'channel', login: channel })} aria-label={`Open ${info?.name || channel}'s page`}><Avatar c={info || { name: channel }} s={24} /></button>
            <div className="grow">
              <h2>{info?.live?.title || info?.name || channel}</h2>
              <p><button className="plain strong" onClick={() => go({ view: 'channel', login: channel })}>{info?.name || channel}</button>{info?.live && <span className="extra"> playing {info.live.game || 'nothing listed'}, {count(info.live.viewers)} watching</span>}{state === 'ended' && ' (stream ended, the recording is still here)'}{state === 'reconnecting' && ' (reconnecting)'}</p>
            </div>
            {has && <span className="kept" title={`You can rewind and clip anything in this stretch. It holds up to ${settings.bufferMinutes / 60 >= 1 ? `${settings.bufferMinutes / 60} hours` : `${settings.bufferMinutes} minutes`}, which you can change in Settings.`}><i className="rec" /><span>Recorded so far</span> <b className="num">{time((tl.end - tl.start) / 1000)}</b></span>}
            <button className={followed || theirs ? 'on' : ''} disabled={theirs} title={theirs ? 'You follow them on Twitch. To stop, unfollow them there.' : undefined} onClick={() => call('follow', channel, !followed)}><Heart size={15} fill={followed || theirs ? 'currentColor' : 'none'} />{followed || theirs ? 'Following' : 'Follow'}</button>
            <button className={pinned ? 'on' : ''} onClick={() => call('pin', channel, !pinned)} title="Keeps this channel recording whenever it's live and the app is open"><CircleDot size={15} />Always record</button>
          </div></InBar>} />
      </div>
      {!theater && session && <Side left={settings.chatSide === 'left'} size={chatSize} onSize={setChatSize}><Chat key={channel} channel={channel} initial={session} cutoff={cutoff} label={(m) => ctl.current?.label(end.current - (Date.now() - m.ts)) || 'this moment'}
        onPick={(m) => ctl.current?.seek(end.current - (Date.now() - m.ts) - 4000)} /></Side>}
    </div>
  );
}

export function VodView({ id, at }) {
  const { go, toast, settings } = useApp();
  const [n, setN] = useState(0);
  const v = useLoad(() => call('openVod', id), [id]);
  const [q, setQ] = useState(null);
  const d = q || v.data;
  useEffect(() => { setQ(null); }, [id]);
  // A stream that is still going keeps growing.
  useEffect(() => { if (!v.data?.recording) return; const t = setInterval(() => call('openVod', id).then(setQ).catch(() => {}), 20000); return () => clearInterval(t); }, [v.data?.recording, id]);
  const pos = useRef(at || 0), ctl = useRef(null);
  const [second, setSecond] = useState(Math.floor(at || 0)), [theater, setTheater] = useStored('chat.hidden', false), [chatSize, setChatSize] = useStored('size.chat', 312);
  const [found, setFound] = useState(null), [marks, setMarks] = useStored(`marks.${id}`, []);
  const always = useFinder(d?.login, d?.name), [once, setOnce] = useState(null), finder = { ...always, on: always.on || once === id, once: once === id && !always.on, look: () => call('findInVod', id).then(() => setOnce(id)) };
  const activity = useActivity({ vod: id }, !!v.data, finder.on);
  // Moments fill in as more of the chat replay is read.
  useEffect(() => {
    setFound(null);
    if (!v.data) return;
    let on = true, t;
    const load = () => call('vodMoments', id).then((r) => { if (!on || !r) return; setFound(r); if (!r.done && !r.off) t = setTimeout(load, 2500); }).catch(() => {});
    load();
    return () => { on = false; clearTimeout(t); };
  }, [id, !!v.data, finder.on]);
  const moments = useMemo(() => [...(found?.moments || []), ...marks].sort((a, b) => a.at - b.at), [found, marks]);
  const heat = useMemo(() => activity?.rows.find((r) => r.id === 'messages') || null, [activity]);
  const pending = !d || (found && found.done) ? null : `Reading the whole stream's chat to find the spikes${found?.progress ? `, ${Math.round(found.progress * 100)}% done` : ''}.`;
  const [made, setMade] = useState({ id: null });
  const loadClips = () => { setMade({ id }); call('vodClips', id).then((list) => setMade({ id, list })).catch((e) => setMade({ id, error: e.message })); };
  useEffect(() => { if (v.data) loadClips(); }, [id, !!v.data]);
  const clips = useMemo(() => (made.id === id && made.list ? made.list.map((c) => clipRow(c, c.offset * 1000)) : null), [made, id]);
  const link = () => { const s = Math.floor(pos.current); call('copy', id.startsWith('kick~') ? `${vodUrl(id)}?t=${s}` : `${vodUrl(id)}?t=${Math.floor(s / 3600)}h${Math.floor(s / 60) % 60}m${s % 60}s`); toast({ text: `Copied a link that opens at ${time(s)}` }); };
  return (
    <div className={`watch chat-${settings.chatSide} ${theater ? 'theater' : ''}`} style={{ '--chat': `${chatSize}px` }}>
      <div className="main">
        <Player src={d ? `${d.url}?n=${n}` : null} startAt={pos.current} bounds={d ? [0, d.duration * 1000] : null} heat={heat} moments={moments} activity={activity} pending={pending} finder={finder} clips={clips} clipsError={made.error} clipsNote={clips?.length ? null : id.startsWith('kick~') ? 'Kick has no clips of this stream to show. It often holds new clips back for up to two weeks.' : 'Nobody has clipped this stream on Twitch.'} onClipsRetry={loadClips} board={d?.board} vod={id} streamKey={`v${id}`} info={{ name: d?.name, title: d?.title }} ctl={ctl} theater={theater} onTheater={() => setTheater((t) => !t)} qualities={d?.qualities} quality={d?.quality}
          onPosition={(p) => { if (p > 500) pos.current = p / 1000; setSecond(Math.floor(p / 1000)); }}
          onQuality={async (x) => { try { setQ(await call('openVod', id, x)); setN((k) => k + 1); } catch (e) { toast({ text: e.message, bad: true }); } }}
          onMark={(p) => setMarks((l) => [...l, { id: crypto.randomUUID(), kind: 'mark', at: p, strength: 0, word: '' }])} onDismiss={(m) => (m.kind === 'mark' ? setMarks((l) => l.filter((x) => x.id !== m.id)) : setFound((f) => ({ ...f, moments: f.moments.filter((x) => x.id !== m.id) })))}
          onClip={({ start, end, ...r }) => call('clipVod', { id, start: start / 1000, end: end / 1000, ...r })}
          overlay={v.error ? <div className="veil"><h3>Couldn't open this stream</h3><p>{v.error}</p><button onClick={v.reload}>Try again</button></div> : null}
          notice={d?.recording && <StillLive login={d.login} />}
          header={<InBar><div className="top">
            <div className="grow"><h2>{d?.title || 'Past stream'}</h2>
              <p>{d && <><button className="plain strong" onClick={() => go({ view: 'channel', login: d.login })}>{d.name}</button>, past stream from {new Date(d.startedAt).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })}{d.recording && ', still live'}</>}</p></div>
            <button onClick={link} title="A link that opens at this exact time"><Link size={15} />Copy link at this time</button>
            <button onClick={() => call('download', { url: vodUrl(id), title: d?.title }).then(() => { toast({ text: 'Downloading the full stream' }); go({ view: 'downloads' }); }).catch((e) => toast({ text: e.message, bad: true }))}><Download size={15} />Download full stream</button>
          </div></InBar>} />
      </div>
      {!theater && d && <Side left={settings.chatSide === 'left'} size={chatSize} onSize={setChatSize}><Replay id={id} at={second} onPick={(t) => ctl.current?.seek(t * 1000 - 4000)} /></Side>}
    </div>
  );
}
