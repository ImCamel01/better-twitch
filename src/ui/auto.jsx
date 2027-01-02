// The Auto Clipper page: import clips, say what you want, and the AI picked in Settings cuts them into videos. You save, edit or skip each one.
import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, Check, Clapperboard, Copy, History, Layers, Pause, Play, Plus, RotateCcw, Save, SlidersHorizontal, Square, X } from 'lucide-react';
import { call, clamp, clockTime, date, time, useApp, useEvent } from './lib.jsx';
import { LAYOUTS, dims, hushes, pages, setSwears, state, timing, toOut } from '../main/short-model.js';
import { Pick } from './auto-pick.jsx';
import { Options } from './auto-options.jsx';
import { drawEnd, drawPicture, drawText, loadFonts, loadLogo } from './short-draw.js';
import { stale } from '../main/brand.js';
import { active, addShorts, useJobs } from './short-queue.js';
import { InBar } from './titlebar.jsx';
import { ownSound } from './own-sound.js';
import { useTint } from './ambient.jsx';
import { Connect, ManageUsage, Welcome, useAi } from './ai.jsx';
import '@fontsource-variable/montserrat/wght.css';
import './auto.css';
import './auto-styles.css';

export { StyleList } from './auto-styles.jsx';

const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
const fail = (toast) => (e) => toast({ text: e.message, bad: true });

// The video as it will come out: the same drawing code the export uses, jumping over the cuts.
let playing = null; // only one card plays at a time
function Preview({ short, isNew }) {
  const { base } = useApp(), video = useRef(), canvas = useRef(), over = useRef(), live = useRef({}), [on, setOn] = useState(false), [words, setWords] = useState(null), [bad, setBad] = useState('');
  const edit = short.edit, [W, H] = dims(edit);
  useEffect(() => {
    let here = true;
    loadFonts(); loadLogo(edit.brand).then(() => here && paint(), () => {});
    call('shortGet', short.clip_id).then((s) => { if (here) { setSwears(s.prefs); setWords(s.words || []); } }, (e) => here && setBad(e.message));
    return () => { here = false; };
  }, [short.clip_id, edit.brand?.key]);
  const tm = useMemo(() => timing(edit, 30), [edit]);
  const pgs = useMemo(() => (edit.captions.on && words ? pages(edit, words, tm) : []), [edit, words, tm]);
  live.current = { edit, tm, pgs };
  // The sound as it will be saved: swearing silent, and with the game turned down its own sound file plays in place of the clip's.
  const sounds = JSON.stringify([edit.parts, edit.audio.game]), own = useRef(null), [making, setMaking] = useState(false), quiet = useMemo(() => (edit.audio.bleep === 'off' ? [] : hushes(words)), [words, edit.audio.bleep]), lower = edit.audio.game < 1;
  const mix = (v) => {
    const hush = quiet.some(([x, y]) => v.currentTime >= x && v.currentTime < y);
    v.muted = hush || !!own.current;
    own.current?.follow(v, hush);
    v.ownSound = own.current;
  };
  // Made the first time the card plays, and again when its cuts or the volume change.
  useEffect(() => () => { own.current?.stop(); own.current = null; }, [sounds]);
  const getSound = () => {
    if (!lower || own.current || making) return;
    setMaking(true);
    call('shortVoice', short.clip_id, edit.parts, edit.audio.game).then((x) => ownSound(`${base}/voice/${x.key}`, x.from)).then((x) => { if (video.current && live.current.sounds === sounds) own.current = x; }, (e) => console.warn('own sound', e.message)).finally(() => setMaking(false));
  };
  live.current.mix = mix; live.current.sounds = sounds;
  const card = useRef(0); // when the end card came on, while it plays

  const paint = () => {
    const v = video.current, c = canvas.current?.getContext('2d'), { edit: e, tm: t, pgs: pg } = live.current, [w, h] = dims(e);
    if (!v || !c || !v.videoWidth) return;
    live.current.mix(v);
    c.setTransform(canvas.current.width / w, 0, 0, canvas.current.height / h, 0, 0);
    if (card.current) {
      if (performance.now() - card.current < (t.tail / t.fps) * 1000) return drawEnd(c, e);
      card.current = 0; v.currentTime = t.parts[0].a; setOn(false); return;
    }
    let x = v.currentTime, p = t.parts.find((q) => x >= q.a - 0.05 && x < q.b - 0.01);
    if (!v.paused && !v.seeking) {
      if (!p) { p = t.parts.find((q) => q.a > x - 0.05); if (p) v.currentTime = x = p.a; else { v.pause(); if (t.tail) { card.current = performance.now(); setOn(true); return drawEnd(c, e); } p = t.parts[0]; v.currentTime = x = p.a; } }
      if (v.playbackRate !== p.speed) v.playbackRate = p.speed;
    }
    p ||= t.parts[0];
    const edge = drawPicture(c, e, p, v), out = toOut(t, p, clamp(x, p.a, p.b)), g = over.current, s = g ? out - e.graphic.at : -1;
    // The motion graphic keeps time with the clip, and is drawn under the captions like in the finished video.
    if (s >= 0 && s < e.graphic.secs) {
      if (Math.abs(g.currentTime - s) > (v.paused ? 0.02 : 0.15) && !g.seeking) g.currentTime = s;
      if (v.paused === !g.paused) { if (v.paused) g.pause(); else g.play().catch(() => {}); }
      if (g.readyState >= 2) c.drawImage(g, 0, 0, w, h);
    } else if (g && !g.paused) g.pause();
    drawText(c, e, state(e, t, pg, out), edge);
  };
  useEffect(() => {
    if (!on) { paint(); return; }
    let raf;
    const loop = () => { paint(); raf = requestAnimationFrame(loop); };
    loop();
    return () => cancelAnimationFrame(raf);
  }, [on, edit, pgs]);

  // A seek can end before its picture is there. Drawn again when it is, or the card would stay black.
  const again = useRef(); again.current = paint;
  useEffect(() => {
    const v = video.current; let id;
    const next = () => { id = v.requestVideoFrameCallback(() => { if (v.paused) again.current(); next(); }); };
    next();
    return () => v.cancelVideoFrameCallback(id);
  }, []);

  const toggle = () => {
    const v = video.current;
    if (card.current) { card.current = 0; v.currentTime = tm.parts[0].a; return setOn(false); }
    if (!v.paused) return v.pause();
    if (playing && playing !== v) playing.pause();
    playing = v;
    getSound();
    v.play().catch(() => {});
  };
  return <button className="auto-preview" disabled={!!bad} style={{ '--shape': W / H, ...(bad ? { backgroundImage: `url(${base}/thumb/${short.clip_id})` } : {}) }} onClick={toggle} aria-label={`${on ? 'Pause' : 'Play'} ${short.title}`}>
    <canvas ref={canvas} width={W / 3} height={H / 3} />
    <video ref={video} src={`${base}/clip/${short.clip_id}`} preload="metadata" playsInline onLoadedMetadata={() => { video.current.currentTime = tm.parts[0].a; }} onError={() => setBad((b) => b || "This kind of file can't play here. Press Save and you get a video that does.")} onSeeked={paint} onPlay={() => setOn(true)} onPause={() => { if (!card.current) setOn(false); }} onEnded={() => { if (tm.tail && !card.current) { card.current = performance.now(); setOn(true); } }} />
    {making && on && <em className="auto-voice">Turning the game down</em>}
    {edit.graphic && <video ref={over} src={`${base}/graphic/${edit.graphic.id}`} muted playsInline preload="auto" onSeeked={() => { if (video.current?.paused) again.current(); }} />}
    {bad ? <span className="auto-noplay">{bad}</span> : <i>{on ? <Pause size={22} fill="currentColor" /> : <Play size={22} fill="currentColor" />}</i>}<span className="num dur">{time(short.length)}</span>{isNew && <em className="auto-new">NEW</em>}
  </button>;
}

// ---------- the page ----------

const WORKING = ['waiting', 'listening', 'looking', 'thinking', 'cutting', 'following', 'checking', 'drawing'];
const working = (j) => WORKING.includes(j.state);
const day = (ms) => new Date(ms).toDateString();
const when = (ms) => `${day(ms) === day(Date.now()) ? 'today' : day(ms) === day(Date.now() - 864e5) ? 'yesterday' : date(ms)} at ${clockTime(ms)}`;
const runOf = (s) => `${s.clip_id}|${s.at}`;
const saveShort = (s) => ({ clip: s.clip_id, title: s.title, edit: s.edit, auto: s.id });

// Where in the whole video this clip was cut from.
function Where({ short: s }) {
  const all = s.duration || 0;
  return all > 0 && s.edit.parts.length > 0 && <div className="auto-where" role="img" aria-label={`From ${time(s.edit.parts[0].a)} to ${time(s.edit.parts.at(-1).b)} of the video`} title="The gray line is the whole video. Gold is where this clip came from.">{s.edit.parts.map((p, i) => <i key={i} style={{ left: `${(p.a / all) * 100}%`, width: `${((p.b - p.a) / all) * 100}%` }} />)}</div>;
}

function Card({ short, job, reload, isNew }) {
  const { go, toast, settings } = useApp(), saving = job && active(job);
  const mark = (s) => call('autoMark', short.id, s).then(reload, fail(toast));
  const save = () => addShorts([{ clip: short.clip_id, title: short.title, edit: short.edit, auto: short.id }]);
  const open = () => { call('clipEditorClicked', short.id).catch(() => {}); go({ view: 'editor', auto: short.id, title: short.title, from: 'auto' }); };
  const old = stale(settings.brands, short.edit.brand);
  const update = () => call('autoRebrand', short.id).then(() => { reload(); toast({ text: short.state === 'approved' ? 'Updated, and back under New. Save it again for a new video' : 'Updated to the latest brand' }); }, fail(toast));
  const rename = (title) => { if (title.trim() && title.trim() !== short.title) call('autoRetitle', short.id, { title }).then(reload, fail(toast)); };
  return <article className="auto-card" data-state={short.state} data-id={short.id}>
    <Preview short={short} isNew={isNew && short.state === 'review'} />
    <div className="auto-info">
    <div className="auto-head"><input className="auto-name" key={short.title} defaultValue={short.title} title={short.title} aria-label="Name of this clip" maxLength={100} onBlur={(e) => rename(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') e.target.blur(); }} /><span className="num auto-score" title="The AI's guess at how well it holds viewers, out of 100"><b>{short.score}</b> / 100</span></div>
    {short.dropped ? <p className="auto-why auto-dropped" title={short.dropped}><b>Left out</b> {short.dropped}</p> : <p className="auto-why dim" title={short.fixed ? `${short.why}\n\nFixed after watching it back: ${short.fixed}` : short.why}>{short.fixed && <b>Fixed </b>}{short.why}</p>}
    <Where short={short} />
    <div className="auto-do">      {short.state === 'approved' && short.vertical ? <button onClick={() => go({ view: 'verticals', id: short.vertical })}><Play size={15} />Watch in Library</button>
        : <button className="primary" disabled={saving} title="Makes the finished video and keeps it in your Library" onClick={save}><Save size={15} />{saving ? `Saving${job.state === 'rendering' ? ` ${Math.round(job.percent)}%` : ''}` : 'Save'}</button>}
      {short.state === 'skipped' && <button onClick={() => mark('review')}><RotateCcw size={15} />Bring back</button>}
      <button onClick={open} title={short.project ? 'Opens the edit you already have in the Editor' : 'Opens it in the Editor, as a project of its own'}><Clapperboard size={15} />Edit</button>
      {short.state === 'review' && <button className="ghost" disabled={saving} onClick={() => mark('skipped')}>Skip</button>}
      <span className="grow" />{short.post && <button className="icon ghost" aria-label="Copy the caption to post with it" title={`Copy the caption to post with it: ${short.post}`} onClick={() => call('copy', short.post).then(() => toast({ text: 'Caption copied' }), fail(toast))}><Copy size={14} /></button>}
      {old && <button className="ghost" disabled={saving} title={`${short.edit.brand.name} has changed since this was made`} onClick={update}><RotateCcw size={15} />Update to latest brand</button>}
    </div></div>
  </article>;
}

// What a finished, stopped or failed run has to say.
function says(j) {
  if (j.state === 'failed') return `That did not work. ${j.error}`;
  if (j.state === 'stopped') return j.made ? `Stopped. The ${plural(j.made, 'clip')} made before that ${j.made === 1 ? 'is' : 'are'} below.` : 'Stopped. Nothing new was made.';
  const left = j.short ? ` ${plural(j.short, 'more')} did not fit the length you picked.` : '';
  const one = (n, a, b) => (n ? ` ${n === 1 ? a : b.replace('#', n)}` : ''), gone = j.dropped || [];
  // What watching them back changed.
  const after = `${one(j.fixed, 'One was fixed after watching it back.', '# were fixed after watching them back.')}${one(gone.length, 'One was left out, and Skipped says why.', '# were left out, and Skipped says why.')}${one(j.same, 'One more was the same moment again.', '# more were the same moments again.')}${j.unwatched ? ' They could not be watched back this time, so look at them yourself.' : ''}`;
  if (!j.made && gone.length) return `None of the clips held up when watched back.${after}`;
  if (!j.made) return `Harvest found ${j.had?.length ? 'no more good moments' : 'nothing worth posting'} this time.${left} ${j.note || ''}`;
  return `${j.wanted > j.made ? `You asked for up to ${j.wanted}. ` : ''}Harvest found ${plural(j.made + gone.length, 'good moment')}.${left}${after}`;
}

const STEPS = [['listening', 'Listening to everything said', 'Listened to everything said'], ['looking', 'Looking at the picture', 'Looked at the picture'], ['thinking', 'Finding the best moments', 'Found the best moments'], ['cutting', 'Cutting and adding captions', 'Cut the clips'], ['checking', 'Watching them back', 'Watched them back']];
const DRAWING = ['drawing', 'Making motion graphics', 'Made motion graphics'];
function Making({ job: j, name }) {
  // A fix while it watches back cuts and follows again; that is still the same step.
  const { base, settings } = useApp(), steps = ((j.watch ?? settings.autoWatch !== false) ? STEPS : STEPS.slice(0, 4)).concat(j.graphics ? [DRAWING] : []), again = j.watched !== undefined, at = j.state === 'drawing' ? steps.length - 1 : again ? 4 : STEPS.findIndex(([k]) => k === (j.state === 'following' ? 'cutting' : j.state)), pct = j.percent ? `${Math.round(j.percent)}%` : '';
  const about = { listening: [j.model ? 'getting what it listens with, one time only' : '', pct], looking: j.model ? ['getting the sound model, one time only', pct] : [], thinking: at > 2 ? [plural(j.total, 'good one')] : [j.writing ? 'Writing down its picks' : 'Picking, this can take a minute or two'], checking: [j.state === 'checking' ? `${j.watched || 0} of ${j.total} checked, like somebody who never saw the stream` : 'fixing one of them'], drawing: [`clip ${Math.min((j.drawn || 0) + 1, j.total)} of ${j.total}`, j.percent ? `getting the tool that draws them, one time only, ${pct}` : ''],
    cutting: [`clip ${Math.min((j.cut || j.made || 0) + 1, j.total)} of ${j.total}`, j.state === 'following' && 'framing it on whoever talks', j.state === 'following' && pct] };
  return <section className="auto-making" role="status" data-state={j.state}>
    <span className="shot" style={{ backgroundImage: `url(${base}/thumb/${j.clip})` }}>{j.duration > 0 && <span className="num dur">{time(j.duration)}</span>}</span>
    <div className="grow"><h2>{name ? j.title : 'Making your clips'}</h2><p className="dim">{j.state === 'waiting' ? 'Waiting for the one before it.' : name ? 'Working on this one now.' : `From ${j.title}${j.styled ? `, in your style ${j.styled}` : ''}. You can leave this page, it keeps going.`}</p>
      {j.state !== 'waiting' && <ol>{steps.map(([k, doing, done], i) => <li key={k} data-is={i < at ? 'done' : i === at ? 'now' : 'next'}>{i < at ? <Check size={18} /> : <i className={i === at ? 'auto-spin' : ''} />}<strong>{i < at ? done : doing}</strong><span className="dim num">{i === at || (i < at && k === 'thinking') ? (about[k] || []).filter(Boolean).join(', ') : ''}</span></li>)}</ol>}</div>
    <button className="danger" onClick={() => call('autoStop', j.id)}><Square size={15} />Stop</button>
  </section>;
}

const TABS = [['review', 'New'], ['approved', 'Saved'], ['skipped', 'Skipped']];
function Tabs({ list, tab, setTab }) { return <div className="seg" role="group" aria-label="Show">{TABS.map(([k, l]) => <button key={k} aria-pressed={tab === k} onClick={() => setTab(k)}>{l} <span className="num">{list.filter((s) => s.state === k).length}</span></button>)}</div>; }
const nothing = (tab) => ({ review: 'Nothing new to look at.', approved: 'Nothing saved yet. Press Save on a clip you like.', skipped: 'Nothing skipped.' }[tab]);

// Tall clips stand in narrow columns, wide ones in wide ones.
const wideOnes = (list) => (list.some((s) => { const [w, h] = dims(s.edit); return w >= h; }) ? 'auto-cards wide' : 'auto-cards');

// Step 3: how it is going, and then what came out. Only what was made just now; older clips of the same video stand apart.
function Results({ jobs, shorts, renders, reload, onOther, onChange, onOlder }) {
  const { base, toast, go } = useApp(), [tab, setTab] = useState('review');
  const mine = (j) => shorts.filter((s) => j.run && s.clip_id === j.clip && s.at === j.run), all = jobs.flatMap(mine), left = all.filter((s) => s.state === 'review'), many = jobs.length > 1, busy = jobs.some(working), only = jobs[0];
  const saving = (s) => renders.findLast((x) => x.auto === s.id), open = left.filter((s) => !(saving(s) && active(saving(s))));
  const again = (j) => call('autoRetry', j.id).catch(fail(toast));
  const title = busy ? 'Making your clips' : left.length ? `${plural(left.length, 'new clip')} ${left.length === 1 ? 'is' : 'are'} ready` : all.length ? 'You went through all of them' : jobs.every((j) => j.state === 'failed') ? 'That did not work' : 'No new clips this time';
  const alone = !many && !busy && only.state === 'done';
  const more = (j) => <><button title="Looks for other good moments in the same video" onClick={() => again(j)}><RotateCcw size={16} />Look again</button><button onClick={() => onChange(j)}><SlidersHorizontal size={16} />Change the look</button></>;
  return <>
    <div className="auto-scroll">
      {(many || !busy) && <div className="auto-title"><div className="grow"><h1>{title}</h1><p className="dim">{busy ? `${jobs.filter((j) => !working(j)).length} of ${jobs.length} videos done. You can leave this page, it keeps going.` : `From ${many ? `${jobs.length} videos` : only.title}${only.run ? `, made ${when(Math.max(...jobs.map((j) => j.run || 0)))}` : ''}`}{alone && <>. <span className="auto-says">{says(only)}</span></>}</p></div>
        {busy && <button className="danger" onClick={() => call('autoStop')}><Square size={15} />Stop all</button>}{all.length > 0 && <Tabs list={all} tab={tab} setTab={setTab} />}{alone && more(only)}</div>}
      {jobs.map((j) => {
        const made = mine(j), on = working(j), shown = on && !many ? made : made.filter((s) => s.state === tab), old = on ? [] : shorts.filter((s) => s.clip_id === j.clip && s.at !== j.run), cutting = ['cutting', 'following'].includes(j.state) && made.length < j.total;
        return <section key={j.clip} className="auto-run" data-clip={j.clip}>
          {on ? <Making job={j} name={many} /> : !alone && <div className="auto-said" data-state={j.state}>{many && <span className="shot" style={{ backgroundImage: `url(${base}/thumb/${j.clip})` }} />}<p className="grow">{many && <strong>{j.title}</strong>}{says(j)}</p>
            {j.state === 'done' ? more(j)
              : <>{j.link && <button className="primary" onClick={() => call('openExternal', j.link)}>Manage usage</button>}{j.kind === 'connect' && <button className="primary" onClick={() => go({ view: 'settings', section: 'AI' })}>Connect {j.ai}</button>}<button className={j.link || j.kind === 'connect' ? '' : 'primary'} onClick={() => again(j)}><RotateCcw size={16} />Try again</button><button onClick={() => onChange(j)}><SlidersHorizontal size={16} />Change the look</button>{many && <button className="icon ghost" aria-label="Dismiss" title="Dismiss" onClick={() => call('autoDismiss', j.id)}><X size={16} /></button>}</>}</div>}
          {on && (made.length > 0 || cutting) && <h3>Clips show up here as they finish</h3>}
          <div className="auto-out"><div className={wideOnes(shown)}>{shown.map((s) => <Card key={s.id} short={s} job={saving(s)} reload={reload} isNew />)}{cutting && <div className="auto-ghost"><i className="auto-spin" />Working on this one</div>}{!on && made.length > 0 && !shown.length && <p className="dim">{nothing(tab)}</p>}</div>
            {old.length > 0 && <aside className="auto-older"><h3>Older clips from this video</h3><p className="dim">Kept apart, so you never mix them up.</p>{old.slice(0, 5).map((s) => <button key={s.id} onClick={() => onOlder(s)}><span className="shot" style={{ backgroundImage: `url(${base}/thumb/${s.clip_id})` }} /><span><strong>{s.title}</strong><span className="dim">{when(s.at)}</span><span>{s.state === 'review' ? 'Not saved or skipped yet' : TABS.find(([k]) => k === s.state)?.[1]}</span></span></button>)}{old.length > 5 && <button className="ghost" onClick={() => onOlder(old[0])}>See all {old.length}</button>}</aside>}</div>
        </section>;
      })}
    </div>
    <footer className="auto-bar">{!busy && open.length > 1 && <button onClick={() => addShorts(open.map(saveShort))}><Save size={17} />{open.length === 2 ? 'Save both' : `Save all ${open.length}`}</button>}<span className="grow" /><button className={busy ? 'auto-go' : 'primary auto-go'} onClick={onOther}><Plus size={18} />Cut another video</button></footer>
  </>;
}

// Every auto clip there is, one group for each run, the newest first.
function Everything({ jobs, shorts, renders, reload, tab, setTab, onBack, onJobs }) {
  const { base } = useApp(), groups = new Map(), busy = jobs.filter(working).length;
  for (const s of shorts) if (s.state === tab) { if (!groups.has(runOf(s))) groups.set(runOf(s), []); groups.get(runOf(s)).push(s); }
  return <><div className="auto-scroll">
    <div className="auto-title"><button onClick={onBack}><ArrowLeft size={16} />Back</button><h1 className="grow">All your auto clips</h1>{busy > 0 && <button onClick={onJobs}><i className="auto-spin" />Working on {plural(busy, 'video')}</button>}<Tabs list={shorts} tab={tab} setTab={setTab} /></div>
    {!groups.size && <p className="dim">{shorts.length ? nothing(tab) : 'No auto clips yet. Pick a clip and it gets cut up for you.'}</p>}
    {[...groups.values()].map((g) => <section key={runOf(g[0])} className="auto-run" data-clip={g[0].clip_id}><header><span className="shot" style={{ backgroundImage: `url(${base}/thumb/${g[0].clip_id})` }} /><div className="grow"><h3 title={g[0].clip_title}>{g[0].clip_title}</h3><p className="dim">{[g[0].channel, `made ${when(g[0].at)}`, plural(g.length, 'clip')].filter(Boolean).join(', ')}</p></div></header>
      <div className={wideOnes(g)}>{g.map((s) => <Card key={s.id} short={s} job={renders.findLast((j) => j.auto === s.id)} reload={reload} />)}</div></section>)}
  </div></>;
}

const NAMES = ['Pick a video', 'Choose the look', 'Get your clips'];
const kept = { picked: [], find: '', at: 1, all: false, tab: 'review' }; // stays while the app is open, so leaving the page loses nothing

export function AutoClipper({ clips }) {
  const { go, toast, base } = useApp(), renders = useJobs(), ai = useAi('auto'), { status, check, checking } = ai, plan = ai.id === 'gpt' ? 'ChatGPT' : 'Claude';
  const [list, setList] = useState(null), [picked, setPicked] = useState(kept.picked), [find, setFind] = useState(kept.find), [at, setAt] = useState(kept.at), [all, setAll] = useState(kept.all), [tab, setTab] = useState(kept.tab);
  Object.assign(kept, { picked, find, at, all, tab });
  const reload = () => call('autoList').then(setList, fail(toast)), seen = useRef('');
  useEffect(() => { reload(); }, []);
  useEvent('auto', ({ jobs }) => { setList((l) => l && { ...l, jobs }); const now = jobs.map((j) => `${j.id}${working(j)}${j.made || 0}`).join(); if (now !== seen.current) { seen.current = now; reload(); } });
  useEvent('auto-saved', reload);
  // What was picked can be renamed, moved or removed meanwhile.
  const lean = ({ chat, ...c }) => c, get = (ids) => Promise.all(ids.map((id) => call('clipGet', id))).then((l) => l.filter(Boolean).map(lean));
  useEvent('library', () => { reload(); if (picked.length) get(picked.map((c) => c.id)).then((l) => setPicked((was) => was.map((c) => l.find((x) => x.id === c.id) || (picked.includes(c) ? null : c)).filter(Boolean)), () => {}); });
  // Sent here from the Library: those clips are the ones to work on, so the next thing is how. Taken once, so coming back doesn't add them again.
  useEffect(() => { if (!clips) return; kept.picked = []; setPicked([]); setAll(false); get(clips).then((l) => { setPicked(l); setAt(l.length ? 2 : 1); }, fail(toast)); go({ view: 'auto' }, true); }, [clips]);

  const ready = !!status?.ready, jobs = list?.jobs || [], shorts = list?.shorts || [];
  const step = at === 3 && list && !jobs.length ? 1 : at === 2 && !picked.length ? 1 : at;
  const runs = useMemo(() => { const n = new Map(); for (const k of new Set(shorts.map(runOf))) { const id = k.slice(0, k.lastIndexOf('|')); n.set(id, (n.get(id) || 0) + 1); } return n; }, [shorts]);
  const blocked = !status ? `One moment, looking for your ${plan} plan.` : !ready ? `Connect your ${plan} plan first, at the top.` : '';
  const start = (note) => call('autoStart', picked.map((c) => c.id), { note }).then(() => reload()).then(() => { setPicked([]); setAll(false); setAt(3); }, fail(toast));
  const about = all ? null : step === 3 ? jobs[0]?.clip : picked[0]?.id;
  useTint(about ? `${base}/thumb/${about}` : null);
  const may = [true, picked.length > 0, jobs.length > 0];
  return <div className="auto">
    <InBar><ol className="auto-steps" aria-label="Steps">{NAMES.map((n, i) => { const now = !all && i + 1 === step; return <li key={n} data-is={now ? 'now' : !all && i + 1 < step ? 'done' : 'next'}><button className="plain" aria-current={now ? 'step' : undefined} disabled={now || !may[i]} onClick={() => { setAll(false); setAt(i + 1); }}><b>{!all && i + 1 < step ? <Check size={14} strokeWidth={3} /> : i + 1}</b>{n}</button></li>; })}</ol><span className="grow" />
      {ai.id === 'gpt' && ready && <span className="ai-used"><ManageUsage /></span>}<button aria-pressed={all} onClick={() => { setTab('review'); setAll(true); }}><Layers size={16} />All auto clips <span className="num dim">{list ? shorts.length : ''}</span></button></InBar>
    {status && !ready && !all && step < 3 && <div className="auto-link"><Connect id={ai.id} status={status} check={check} checking={checking} /><button className="ghost" onClick={() => go({ view: 'settings', section: 'AI' })}>Use another AI</button></div>}
    {ai.id === 'gpt' && <Welcome />}
    {all ? <Everything {...{ jobs, shorts, renders, reload, tab, setTab }} onBack={() => setAll(false)} onJobs={() => { setAll(false); setAt(3); }} />
      : step === 1 ? <Pick {...{ picked, setPicked, runs, blocked }} onNext={() => setAt(2)} onSkip={() => start('')} />
        : step === 2 ? <Options {...{ picked, find, setFind, blocked }} onBack={() => setAt(1)} onMake={() => start(find)} />
          : list && <Results {...{ jobs, shorts, renders, reload }} onOther={() => { setPicked([]); setAt(1); }} onChange={(j) => get([j.clip]).then((l) => { if (!l.length) return toast({ text: 'That clip is no longer in the Library.', bad: true }); setPicked(l); setFind(j.extra || ''); setAt(2); }, fail(toast))} onOlder={(s) => { setTab(s.state); setAll(true); }} />}
  </div>;
}
