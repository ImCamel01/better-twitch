import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Clapperboard, FolderOpen, Play, Plus, Search, Smartphone, Star, Trash2, X } from 'lucide-react';
import { Avatar, call, clamp, date, size, time, useApp, useEvent, useKeys } from './lib.jsx';
import { Message } from './chat.jsx';
import { STATUS, findMoments, platformOf, startedAt } from '../main/library-query.js';
import { Place } from './place.jsx';
import { MakeVerticals } from './shorts.jsx';
import './library.css';

const KEYS = { k: 'todo', e: 'editing', r: 'ready', p: 'posted', x: 'passed' };
const some = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;

const hasCapCut = window.app.platform === 'darwin'; // the project format is only known for Macs
function useCapCut() {
  const { toast } = useApp(), [sending, setSending] = useState(false), busy = useRef(false);
  const send = async (ids) => {
    if (busy.current) return;
    busy.current = true; setSending(true);
    try { const name = await call('sendToCapCut', ids); toast({ text: `Made the CapCut project "${name}". Click it on CapCut's home screen.` }); } catch (e) { toast({ text: e.message, bad: true }); }
    busy.current = false; setSending(false);
  };
  return [send, sending];
}

function Stars({ value, onChange }) {
  return <span className="stars" role="group" aria-label="Rating">{[1, 2, 3, 4, 5].map((n) => (
    <button key={n} className={`plain ${n <= value ? 'lit' : ''}`} aria-label={`${n} star${n > 1 ? 's' : ''}`} onClick={(e) => { e.stopPropagation(); onChange(n === value ? 0 : n); }}><Star size={16} fill={n <= value ? 'currentColor' : 'none'} /></button>))}</span>;
}

// What is being dragged, so dropping on the sidebar can sort clips instead of leaving the app.
let dragging = null;
const startDrag = (e, ids) => { e.preventDefault(); dragging = ids; window.app.drag(ids); };

function Curve({ data, className }) {
  if (!data || data.length < 2) return null;
  const top = Math.max(1, ...data);
  return <svg className={className} viewBox="0 0 100 20" preserveAspectRatio="none" aria-hidden="true"><path d={`M0,20 L${data.map((v, i) => `${((i / (data.length - 1)) * 100).toFixed(2)},${(20 - (v / top) * 19).toFixed(2)}`).join(' L')} L100,20 Z`} /></svg>;
}
function Lit({ text, word }) {
  const i = word ? text.toLowerCase().indexOf(word) : -1;
  return i < 0 ? text : <>{text.slice(0, i)}<mark>{text.slice(i, i + word.length)}</mark>{text.slice(i + word.length)}</>;
}

export const Card = memo(function Card({ clip: c, onOpen, selected, onSelect, dragIds, cuts, sub, hit }) {
  const { base, frames } = useApp();
  const [f, setF] = useState(null);
  return (
    <article className={`card ${selected ? 'selected' : ''} ${c.status}`} data-id={c.id} draggable onDragStart={(e) => startDrag(e, dragIds || [c.id])}>
      <button className="thumb" onClick={(e) => (onSelect && (e.metaKey || e.ctrlKey || e.shiftKey) ? onSelect(c.id, e.shiftKey) : onOpen(c.id))} aria-label={`Open ${c.title}`}
        onMouseMove={(e) => { const r = e.currentTarget.getBoundingClientRect(); setF(clamp(Math.floor(((e.clientX - r.left) / r.width) * frames), 0, frames - 1)); }} onMouseLeave={() => setF(null)}
        style={f == null ? { backgroundImage: `url(${base}/thumb/${c.id})` } : { backgroundImage: `url(${base}/thumb/${c.id}-strip)`, backgroundSize: `${frames * 100}% 100%`, backgroundPosition: `${(f / (frames - 1)) * 100}% 0` }}>
        <Curve data={c.curve} className="curve" />
        <span className="num dur">{time(c.duration)}</span>
        {cuts > 1 && <span className="cuts" title="This moment has been clipped more than once">{cuts} cuts</span>}
        {f != null && <i style={{ width: `${((f + 1) / frames) * 100}%` }} />}
      </button>
      {onSelect && <input type="checkbox" checked={!!selected} onChange={() => onSelect(c.id, false)} aria-label={`Select ${c.title}`} />}
      <h4 title={c.title}>{c.title}</h4>
      <p><span className="st" data-status={c.status}>{STATUS[c.status]}</span>{c.rating > 0 && <span className="lit" aria-label={`${c.rating} stars`}>{'★'.repeat(c.rating)}</span>}</p>
      {(sub || c.tags.length > 0) && <p>{sub && <span>{sub}</span>}<span className="cut">{c.tags.map((t) => `#${t}`).join(' ')}</span></p>}
      {hit && <p className="hit"><b>{hit.name}</b> <Lit text={hit.text} word={hit.word} /></p>}
    </article>
  );
}, (a, b) => a.clip === b.clip && a.selected === b.selected && a.cuts === b.cuts && a.sub === b.sub && a.hit?.text === b.hit?.text && a.hit?.word === b.hit?.word && a.dragIds === b.dragIds && a.onSelect === b.onSelect && !!a.onSelect);

function Detail({ id, ids, all, moments, onGo, onClose, onStatus, facets }) {
  const { base, toast, settings, go, channels, recording } = useApp();
  const [c, setC] = useState(null), [t, setT] = useState(0), [cut, setCut] = useState(null), [busy, setBusy] = useState(null), [title, setTitle] = useState(''), [tag, setTag] = useState('');
  const [toCapCut, sending] = useCapCut();
  const video = useRef(), chat = useRef();
  const load = () => call('clipGet', id).then((x) => { if (!x) return onClose(); setC(x); setTitle(x.title); });
  useEffect(() => { setCut(null); load(); }, [id]);
  useEvent('library', load);
  const i = ids.indexOf(id);
  const next = (d) => { const n = ids[i + d]; if (n) onGo(n); };
  const set = (patch) => call('clipUpdate', [id], patch).catch((e) => toast({ text: e.message, bad: true }));
  const decide = (status) => { onStatus([id], status); next(1); };
  const v = () => video.current;

  useKeys((e, typing) => {
    if (typing) { if (e.key === 'Escape' || (e.key === 'Enter' && e.target.tagName === 'INPUT')) e.target.blur(); return; }
    if (e.target.closest?.('button') && e.key === ' ') return;
    const k = e.key.toLowerCase();
    const map = { ' ': () => (v().paused ? v().play() : v().pause()), arrowleft: () => { v().currentTime -= e.shiftKey ? 1 : 3; }, arrowright: () => { v().currentTime += e.shiftKey ? 1 : 3; },
      arrowup: () => next(-1), arrowdown: () => next(1), v: () => go({ view: 'short', clip: id }), ...(hasCapCut && { c: () => toCapCut([id]) }), ...Object.fromEntries(Object.entries(KEYS).map(([key, st]) => [key, () => decide(st)])), escape: onClose,
      i: () => setCut(([, b] = [0, c.duration]) => [Math.min(v().currentTime, b - 0.3), b]), o: () => setCut(([a] = [0]) => [a, Math.max(v().currentTime, a + 0.3)]) };
    if (k >= '1' && k <= '5') map[k] = () => set({ rating: Number(k) });
    if (map[k]) { e.preventDefault(); map[k](); }
  });

  if (!c) return null;
  const work = async (what, fn) => { setBusy(what); try { await fn(); } catch (e) { toast({ text: e.message, bad: true }); } setBusy(null); };
  const lines = c.chat.filter((m) => m.t <= t).slice(-60);
  const others = (moments.get(id) || []).filter((x) => x !== id).map((x) => all.find((y) => y.id === x)).filter(Boolean);
  const onAir = c.source === 'live' && recording.includes(c.login) && channels.find((x) => x.login === c.login)?.live?.id === c.stream_key;
  const jump = c.source === 'vod' && c.source_ref ? () => go({ view: 'vod', id: c.source_ref, at: (c.start_ms || 0) / 1000 }) : onAir ? () => go({ view: 'watch', login: c.login, at: c.start_ms }) : null;
  const addPost = (e) => {
    const raw = e.target.value.trim(), url = `https://${raw.replace(/^https?:\/\//i, '')}`;
    if (!raw) return;
    if (!/^https?:\/\/[^\s/]+\.[^\s]+$/i.test(url)) return toast({ text: "That doesn't look like a link", bad: true });
    e.target.value = '';
    set({ posts: [...c.posts, { url, platform: platformOf(url), at: Date.now() }], status: 'posted' });
  };
  return (
    <div className="detail" role="dialog" aria-label={c.title}>
      <div className="big">
        <div className="bar"><button className="ghost" onClick={onClose}><ChevronLeft size={18} />Library</button><span className="grow" /><button className="icon ghost" disabled={i <= 0} onClick={() => next(-1)} aria-label="Previous clip"><ChevronLeft size={18} /></button><span className="num dim">{i + 1} of {ids.length}</span><button className="icon ghost" disabled={i >= ids.length - 1} onClick={() => next(1)} aria-label="Next clip"><ChevronRight size={18} /></button></div>
        <div className="frame">
          <div className="fit" style={{ aspectRatio: `${c.width || 16} / ${c.height || 9}` }}>
            <video ref={video} key={c.id} src={`${base}/clip/${c.id}`} controls autoPlay={settings.autoplayClips} onLoadedMetadata={(e) => { e.target.volume = settings.volume; e.target.muted = settings.muted; }}
              onTimeUpdate={(e) => { const x = e.target.currentTime; setT(x); if (cut && !e.target.paused && x >= cut[1]) e.target.currentTime = cut[0]; }} />
          </div>
        </div>
        <div className="verdict">
          {['passed', 'todo', 'editing', 'ready', 'posted'].map((k) => <button key={k} data-status={k} onClick={() => decide(k)} aria-pressed={c.status === k}>{k === 'passed' ? 'Pass' : STATUS[k]} <kbd>{Object.keys(KEYS).find((x) => KEYS[x] === k).toUpperCase()}</kbd></button>)}
          <Stars value={c.rating} onChange={(rating) => set({ rating })} />
        </div>
      </div>
      <aside>
        <input className="title" value={title} aria-label="Clip name" onChange={(e) => setTitle(e.target.value)} onBlur={() => title.trim() && title !== c.title && set({ title })} />
        <p className="dim">{c.channel}{c.stream_title && `, ${c.stream_title}`}<br />{date(c.stream_at || c.created_at)}{c.game && `, ${c.game}`}<br /><span className="num">{time(c.duration)}, {c.width}x{c.height}, {size(c.size)}</span></p>
        <Place file={c.file} />
        <div className="row wrap"><button className="primary" onClick={() => go({ view: 'short', clip: c.id })}><Smartphone size={16} />Make vertical <kbd>V</kbd></button>{hasCapCut && <button disabled={sending} onClick={() => toCapCut([c.id])} title="Makes a new CapCut project with this clip on the timeline"><Clapperboard size={16} />Send to CapCut <kbd>C</kbd></button>}<button draggable onDragStart={(e) => { e.preventDefault(); window.app.drag([c.id]); }} onClick={() => call('reveal', c.id)}><FolderOpen size={16} />Drag it out, or click to show it</button>{jump && <button onClick={jump}><Play size={16} />Open in stream</button>}</div>
        {others.length > 0 && <div className={`repeat ${others.some((x) => x.status === 'posted') ? 'warn' : ''}`}><p>{others.some((x) => x.status === 'posted') ? 'Another cut of this moment is already posted.' : `This moment has ${some(others.length, 'other cut')}.`}</p>
          {others.map((x) => <button key={x.id} className="plain" onClick={() => onGo(x.id)}>{x.title} <span className="dim num">{time(x.duration)}, {STATUS[x.status]}</span></button>)}</div>}

        <h3>Hook</h3>
        <input key={`h${c.id}`} defaultValue={c.hook} placeholder="First line people read" aria-label="Hook" onBlur={(e) => e.target.value !== c.hook && set({ hook: e.target.value.trim() })} />
        <h3>Clipper</h3>
        <input key={`c${c.id}`} defaultValue={c.clipper} list="clippers" placeholder="Nobody yet" aria-label="Clipper" onBlur={(e) => e.target.value !== c.clipper && set({ clipper: e.target.value.trim() })} />
        <datalist id="clippers">{[...new Set(all.map((x) => x.clipper).filter(Boolean))].sort().map((x) => <option key={x} value={x} />)}</datalist>

        <h3>Tags</h3>
        <div className="chips">{c.tags.map((x) => <button key={x} onClick={() => call('clipTag', [c.id], x, false)} aria-label={`Remove tag ${x}`}>#{x}<X size={12} /></button>)}
          <input list="tags" value={tag} placeholder="Add a tag" aria-label="Add a tag" onChange={(e) => setTag(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && tag.trim()) { e.stopPropagation(); call('clipTag', [c.id], tag, true); setTag(''); } }} />
          <datalist id="tags">{facets?.tags.map((x) => <option key={x.tag} value={x.tag} />)}</datalist></div>

        {facets?.collections.length > 0 && <><h3>Collections</h3><div className="chips">{facets.collections.map((x) => { const on = c.collections.includes(x.id); return <button key={x.id} className={on ? 'on' : ''} aria-pressed={on} onClick={() => call('collect', [c.id], x.id, !on)}>{x.name}</button>; })}</div></>}

        <h3>Trim</h3>
        {cut ? <div className="row wrap"><span className="num">{cut[0].toFixed(1)}s to {cut[1].toFixed(1)}s</span><button disabled={!!busy} onClick={() => work('trim', async () => { const n = await call('clipTrim', c.id, ...cut); toast({ text: `Saved "${n.title}"`, clip: n.id }); setCut(null); })}>{busy === 'trim' ? 'Saving' : 'Save trimmed copy'}</button><button className="ghost" onClick={() => setCut(null)}>Clear</button></div>
          : <p className="dim">Press <kbd>I</kbd> and <kbd>O</kbd> while it plays to set the start and end.</p>}

        {c.exports.length > 0 && <button className="ghost file" onClick={() => go({ view: 'verticals' })}><Smartphone size={14} />{some(c.exports.length, 'vertical clip')} made from this</button>}

        <h3>Posted at</h3>
        {c.posts.map((p) => <div className="row post" key={p.url}><button className="plain grow" title={p.url} onClick={() => call('openExternal', p.url).catch((e) => toast({ text: e.message, bad: true }))}>{p.platform || p.url}{p.at && <span className="dim"> {date(p.at)}</span>}</button><button className="icon ghost" aria-label={`Remove ${p.platform || 'link'}`} onClick={() => set({ posts: c.posts.filter((x) => x !== p) })}><X size={14} /></button></div>)}
        <input key={`l${c.id}`} placeholder="Paste a link, it marks the clip posted" aria-label="Posted link" onKeyDown={(e) => { if (e.key === 'Enter') { e.stopPropagation(); addPost(e); } }} onBlur={addPost} />

        <h3>Notes</h3>
        <textarea key={`n${c.id}`} defaultValue={c.notes} placeholder="Caption ideas, what to fix, who it's for" aria-label="Notes" onBlur={(e) => e.target.value !== c.notes && set({ notes: e.target.value })} />

        {c.chat.length > 0 && <><h3>Chat during this clip</h3><button className="plain seek" aria-label="Jump to a point in the chat curve" onClick={(e) => { const r = e.currentTarget.getBoundingClientRect(); v().currentTime = ((e.clientX - r.left) / r.width) * c.duration; }}><Curve data={c.curve} className="curve" /><i style={{ left: `${clamp(t / c.duration, 0, 1) * 100}%` }} /></button><div className="msgs replay" ref={chat}>{lines.map((m, k) => <Message key={`${m.t}-${k}`} m={m} />).reverse()}</div></>}
        <button className="ghost danger" onClick={() => { if (i < ids.length - 1) next(1); else onClose(); call('clipDelete', [c.id]).then(() => toast({ text: 'Clip moved to the trash' })); }}><Trash2 size={16} />Delete clip</button>
      </aside>
    </div>
  );
}

const PREFS = 'library';
const readPrefs = () => { try { return JSON.parse(localStorage.getItem(PREFS)) || {}; } catch { return {}; } };
const SORTS = { newest: 'Newest', oldest: 'Oldest', heat: 'Loudest chat', rating: 'Best rated', longest: 'Longest', shortest: 'Shortest' };
const GROUPS = { stream: 'By stream', streamer: 'By streamer', game: 'By game', status: 'By status', none: 'Not grouped' };
const NONE = { status: null, login: null, game: null, tag: null, collection: null, rating: null, repeats: false };
const PAGE = 120;
const by = { newest: (a, b) => b.created_at - a.created_at, oldest: (a, b) => a.created_at - b.created_at, heat: (a, b) => b.heat - a.heat, rating: (a, b) => b.rating - a.rating, longest: (a, b) => b.duration - a.duration, shortest: (a, b) => a.duration - b.duration };

function groupUp(clips, group) {
  if (group === 'none') return [{ key: 'all', clips }];
  const m = new Map();
  for (const c of clips) {
    const key = { stream: c.stream_key, streamer: c.login, game: c.game, status: c.status }[group] || '';
    if (!m.has(key)) m.set(key, { key, first: c, title: { stream: c.stream_title || 'Untitled stream', streamer: c.channel, game: c.game || 'No game', status: STATUS[c.status] }[group], clips: [] });
    m.get(key).clips.push(c);
  }
  const out = [...m.values()];
  return group === 'status' ? Object.keys(STATUS).flatMap((k) => out.filter((g) => g.key === k)) : out;
}

// The whole stream as one strip: chat heat, with a mark where each clip came from.
function Ribbon({ stream, clips, onOpen }) {
  const span = stream.end - stream.at;
  const marks = clips.filter((c) => startedAt(c) != null);
  if (!(span > 0)) return null;
  return <div className="ribbon" role="group" aria-label={`Where these clips sit in the ${time(span / 1000)} stream`}><small className="ribbon-name">Chat speed, with your clips marked</small><Curve data={stream.heat} className="curve" />
    {marks.map((c) => { const at = startedAt(c) - stream.at; return <button key={c.id} className="plain" data-status={c.status} tabIndex={-1} title={`${time(at / 1000)}  ${c.title}`} aria-label={`${c.title} at ${time(at / 1000)}`} style={{ left: `${clamp(at / span, 0, 1) * 100}%`, width: `${(c.duration * 100000) / span}%` }} onClick={() => onOpen(c.id)} />; })}</div>;
}

function Facet({ on, n, onClick, onDropClips, status, children }) {
  const [over, setOver] = useState(false);
  const drop = onDropClips && { onDragOver: (e) => { if (dragging) { e.preventDefault(); setOver(true); } }, onDragLeave: () => setOver(false), onDrop: (e) => { e.preventDefault(); setOver(false); const ids = dragging; dragging = null; if (ids) onDropClips(ids); } };
  return <button className={`facet ${over ? 'over' : ''}`} aria-pressed={!!on} onClick={onClick} data-status={status} {...drop}><span>{children}</span><span className="num dim">{n}</span></button>;
}

export function Library({ clip: openId }) {
  const { go, toast, settings } = useApp();
  const [prefs, setPrefs] = useState(() => ({ group: 'stream', sort: 'newest', saved: [], ...readPrefs() }));
  const pref = (p) => setPrefs((x) => { const n = { ...x, ...p }; try { localStorage.setItem(PREFS, JSON.stringify(n)); } catch {} return n; });
  const [f, setF] = useState(NONE), [q, setQ] = useState(''), [all, setAll] = useState(null), [found, setFound] = useState(null), [facets, setFacets] = useState(null), [streams, setStreams] = useState(new Map());
  const [sel, setSel] = useState(new Set()), [adding, setAdding] = useState(false), [naming, setNaming] = useState(false), [bulkTag, setBulkTag] = useState(''), [room, setRoom] = useState(PAGE), [undo, setUndo] = useState(null), [more, setMore] = useState({}), [making, setMaking] = useState(false);
  const [toCapCut, sending] = useCapCut();
  const last = useRef(null), run = useRef(0), box = useRef(), shelf = useRef();
  const load = () => {
    const id = ++run.current;
    Promise.all([call('clipList', {}), call('facets'), call('streams'), q.trim() ? call('clipList', { q }) : null]).then(([l, x, s, hits]) => {
      if (id !== run.current) return;
      setAll(l); setFacets(x); setStreams(new Map(s.map((y) => [y.key, y]))); setFound(hits && new Map(hits.map((h) => [h.id, h.hit || null])));
    }).catch((e) => toast({ text: e.message, bad: true }));
  };
  useEffect(() => { const t = setTimeout(load, q ? 120 : 0); return () => clearTimeout(t); }, [q]);
  useEvent('library', load);
  useEffect(() => { setRoom(PAGE); }, [f, q, prefs.group, prefs.sort]);

  const moments = useMemo(() => findMoments(all || [], settings.sameMoment), [all, settings.sameMoment]);
  const show = (c, x = f, hits = found) => (x.status ? c.status === x.status : settings.showPassed || c.status !== 'passed' || (hits && /\b(is|status):"?pass/i.test(q))) && (!x.login || c.login === x.login) && (!x.game || c.game === x.game) && (!x.tag || c.tags.includes(x.tag))
    && (!x.collection || c.collections.includes(x.collection)) && (!x.rating || c.rating >= x.rating) && (!x.repeats || moments.get(c.id).length > 1) && (!hits || hits.has(c.id));
  const clips = useMemo(() => (all || []).filter((c) => show(c)).sort((a, b) => by[prefs.sort](a, b) || b.created_at - a.created_at), [all, f, found, prefs.sort, settings.showPassed]);
  const groups = useMemo(() => groupUp(clips, prefs.group), [clips, prefs.group]);
  const order = useMemo(() => groups.flatMap((g) => g.clips.map((c) => c.id)), [groups]);
  const n = useMemo(() => {
    const o = { total: 0, repeats: 0, status: {}, login: new Map(), game: new Map(), tag: new Map() };
    const add = (m, k, label = k) => { if (k) m.set(k, { k, label, n: (m.get(k)?.n || 0) + 1 }); };
    for (const c of all || []) {
      o.status[c.status] = (o.status[c.status] || 0) + 1;
      if (c.status === 'passed' && !settings.showPassed) continue;
      o.total++; if (moments.get(c.id).length > 1) o.repeats++;
      add(o.login, c.login, c.channel); add(o.game, c.game); c.tags.forEach((t) => add(o.tag, t));
    }
    for (const k of ['login', 'game', 'tag']) o[k] = [...o[k].values()].sort((a, b) => b.n - a.n || a.label.localeCompare(b.label));
    return o;
  }, [all, moments, settings.showPassed]);

  // While reviewing, keep the list steady even as clips change status.
  const [frozen, setFrozen] = useState(null);
  useEffect(() => { if (openId) setFrozen((x) => (x?.includes(openId) ? x : order.includes(openId) ? order : [openId])); else setFrozen(null); }, [openId, order]);
  const wasOpen = useRef(null);
  const focusCard = (id) => { const el = id && box.current?.querySelector(`.card[data-id="${CSS.escape(id)}"] .thumb`); if (el) { el.focus({ preventScroll: true }); el.scrollIntoView({ block: 'nearest' }); } };
  useEffect(() => { if (openId) wasOpen.current = openId; else if (wasOpen.current) { focusCard(wasOpen.current); wasOpen.current = null; } }, [openId]);

  const live = useRef(); live.current = { order };
  const pick = useCallback((id, shift) => setSel((s) => {
    const next = new Set(s), l = live.current.order;
    if (shift && last.current) { const [a, b] = [l.indexOf(last.current), l.indexOf(id)].sort((x, y) => x - y); l.slice(Math.max(a, 0), b + 1).forEach((x) => next.add(x)); } else next.has(id) ? next.delete(id) : next.add(id);
    last.current = id;
    return next;
  }), []);
  const open = useCallback((id) => go({ view: 'library', clip: id }), [go]);
  const chosen = useMemo(() => order.filter((id) => sel.has(id)), [order, sel]);

  // Shows the change at once, saves it, and remembers how to take it back.
  const setMany = (ids, patch, text) => {
    const rows = (all || []).filter((c) => ids.includes(c.id)).map((c) => ({ id: c.id, ...Object.fromEntries(Object.keys(patch).map((k) => [k, c[k]])) }));
    if (!rows.length) return;
    const put = (list, m) => list.map((c) => (m.has(c.id) ? { ...c, ...m.get(c.id) } : c));
    setAll((l) => put(l, new Map(ids.map((id) => [id, patch]))));
    call('clipUpdate', ids, patch).then(() => text && setUndo({ text, rows }), (e) => { setAll((l) => put(l, new Map(rows.map((r) => [r.id, r])))); toast({ text: `That didn't save. ${e.message}`, bad: true }); });
  };
  const setStatus = (ids, status) => setMany(ids, { status }, `${ids.length === 1 ? 'Clip' : some(ids.length, 'clip')} moved to ${STATUS[status]}`);
  const takeBack = () => { if (!undo) return; setUndo(null); call('clipRestore', undo.rows).catch((e) => toast({ text: e.message, bad: true })); };
  useEffect(() => { if (!undo) return; const t = setTimeout(() => setUndo(null), 8000); return () => clearTimeout(t); }, [undo]);
  const back = useRef(); back.current = takeBack;
  useEffect(() => {
    const h = (e) => { if ((e.metaKey || e.ctrlKey) && !e.shiftKey && e.key.toLowerCase() === 'z' && !e.target.closest?.('input:not([type=checkbox]), textarea')) { e.preventDefault(); back.current(); } };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, []);
  const tagAll = (ids, tag) => call('clipTag', ids, tag, true).catch((e) => toast({ text: e.message, bad: true }));

  const here = () => document.activeElement?.closest?.('.card')?.dataset.id;
  useKeys((e, typing) => {
    if (typing) { if (e.key === 'Escape') e.target.blur(); return; }
    const k = e.key.toLowerCase(), id = here(), ids = chosen.length ? chosen : id ? [id] : [];
    if (k === 'escape' && sel.size) return setSel(new Set());
    if (k.startsWith('arrow')) {
      const cards = [...box.current.querySelectorAll('.card')], i = cards.findIndex((c) => c.dataset.id === id);
      let to = cards[0];
      if (i >= 0) {
        const a = cards[i].getBoundingClientRect(), dir = k === 'arrowdown' ? 1 : -1;
        to = k === 'arrowright' ? cards[i + 1] : k === 'arrowleft' ? cards[i - 1]
          : cards.map((c) => ({ c, r: c.getBoundingClientRect() })).filter(({ r }) => (r.top - a.top) * dir > 4).sort((x, y) => (x.r.top - y.r.top) * dir || Math.abs(x.r.left - a.left) - Math.abs(y.r.left - a.left))[0]?.c;
      }
      if (to) { e.preventDefault(); focusCard(to.dataset.id); if (e.shiftKey && id) { if (!sel.has(id)) pick(id); pick(to.dataset.id, true); } }
      return;
    }
    if (!ids.length) return;
    if (KEYS[k]) {
      e.preventDefault();
      const status = KEYS[k];
      // If these clips leave the view, carry on from the next one.
      const gone = !chosen.length && !(f.status ? f.status === status : settings.showPassed || status !== 'passed'), at = order.indexOf(id);
      setStatus(ids, status); if (chosen.length) setSel(new Set());
      if (gone) requestAnimationFrame(() => focusCard(order[at + 1] || order[at - 1]));
    } else if (k >= '0' && k <= '5') { e.preventDefault(); setMany(ids, { rating: Number(k) }, ids.length > 1 ? `Rated ${some(ids.length, 'clip')}` : null); }
    else if (k === 'v') { e.preventDefault(); if (ids.length === 1) go({ view: 'short', clip: ids[0] }); else setMaking(true); }
    else if (k === 'c' && hasCapCut) { e.preventDefault(); toCapCut(ids); }
  }, !openId && !making);

  const only = (k, v) => setF((x) => ({ ...x, [k]: x[k] === v ? NONE[k] : v }));
  const clear = () => { setQ(''); setF(NONE); };
  const filtered = !!q.trim() || Object.values(f).some(Boolean);
  const label = [f.login && n.login.find((x) => x.k === f.login)?.label, f.status && STATUS[f.status], f.game, f.tag && `#${f.tag}`, f.collection && facets?.collections.find((c) => c.id === f.collection)?.name, f.rating && `${f.rating}+ stars`, f.repeats && 'Repeat moments', q.trim()].filter(Boolean).join(', ');
  const Section = (title, key, rows, limit, extra) => rows.length > 0 && <><h3>{title}</h3>{rows.filter((x, i) => more[key] || i < limit || f[key] === x.k).map((x) => <Facet key={x.k} on={f[key] === x.k} n={x.n} onClick={() => only(key, x.k)} {...extra?.(x)}>{key === 'tag' ? `#${x.label}` : x.label}</Facet>)}
    {rows.length > limit && <button className="plain dim small" onClick={() => setMore((m) => ({ ...m, [key]: !m[key] }))}>{more[key] ? 'Show fewer' : `Show all ${rows.length}`}</button>}</>;

  let left = room;
  return (
    <div className="library" ref={box} onMouseMove={(e) => { if (dragging && !e.buttons) dragging = null; }}>
      <nav className="facets" aria-label="Filters">
        <Facet on={!filtered} n={n.total} onClick={clear}>All clips</Facet>
        {Object.entries(STATUS).map(([k, l]) => <Facet key={k} status={k} on={f.status === k} n={n.status[k] || 0} onClick={() => only('status', k)} onDropClips={(ids) => setStatus(ids, k)}>{l}</Facet>)}
        {n.repeats > 0 && <Facet on={f.repeats} n={n.repeats} onClick={() => only('repeats', true)}>Repeat moments</Facet>}
        {prefs.saved.length > 0 && <><h3>Saved searches</h3>{prefs.saved.map((s, i) => <div className="row saved" key={`${s.name}${i}`}><button className="facet grow" onClick={() => { setF({ ...NONE, ...s.f }); setQ(s.q); pref({ group: s.group, sort: s.sort }); }}><span>{s.name}</span></button><button className="icon ghost" aria-label={`Remove ${s.name}`} onClick={() => pref({ saved: prefs.saved.filter((x) => x !== s) })}><X size={14} /></button></div>)}</>}
        {Section('Streamers', 'login', n.login, 10)}
        <div className="head"><h3>Collections</h3><button className="icon ghost" onClick={() => setAdding(true)} aria-label="New collection"><Plus size={16} /></button></div>
        {adding && <input autoFocus placeholder="Collection name" aria-label="Collection name" onBlur={() => setAdding(false)} onKeyDown={(e) => { if (e.key === 'Enter' && e.target.value.trim()) { call('collectionCreate', e.target.value); setAdding(false); } if (e.key === 'Escape') setAdding(false); }} />}
        {facets?.collections.map((c) => <div className="row saved" key={c.id}><Facet on={f.collection === c.id} n={c.n} onClick={() => only('collection', c.id)} onDropClips={(ids) => call('collect', ids, c.id, true)}>{c.name}</Facet>{f.collection === c.id && <button className="icon ghost" aria-label={`Delete collection ${c.name}`} title="Delete this collection. Its clips stay." onClick={() => { only('collection', c.id); call('collectionDelete', c.id); }}><X size={14} /></button>}</div>)}
        {facets?.collections.length === 0 && !adding && <p className="dim small">Group clips for a montage or a client.</p>}
        {Section('Games', 'game', n.game, 8)}
        {Section('Tags', 'tag', n.tag, 14, (x) => ({ onDropClips: (ids) => tagAll(ids, x.k) }))}
      </nav>
      <div className={`shelf cards-${settings.cardSize}`} ref={shelf} onScroll={(e) => { const t = e.currentTarget; if (room < order.length && t.scrollTop + t.clientHeight > t.scrollHeight - 1200) setRoom((r) => r + PAGE); }}>
        <header className="intro"><h1>Library</h1><p className="dim">Every clip you save. Give each one a status, like To edit or Posted, so you always know what's left to do.</p></header>
        <div className="bar">
          <label className="search"><Search size={16} /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search names, tags, notes or what chat said" title={'Narrow it down: chat:"no way"  game:valorant  tag:rage  from:name  clipper:name  rating:4+  longer:30  after:2026-12-01  -word'} aria-label="Search clips" /></label>
          <select value={prefs.group} onChange={(e) => pref({ group: e.target.value })} aria-label="Group">{Object.entries(GROUPS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
          <select value={prefs.sort} onChange={(e) => pref({ sort: e.target.value })} aria-label="Sort">{Object.entries(SORTS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
          <select value={f.rating || ''} onChange={(e) => setF((x) => ({ ...x, rating: Number(e.target.value) || null }))} aria-label="Minimum rating"><option value="">Any rating</option>{[3, 4, 5].map((x) => <option key={x} value={x}>{x === 5 ? '5 stars' : `${x} stars and up`}</option>)}</select>
          <button onClick={() => call('openClipsFolder')}><FolderOpen size={16} />Open clips folder</button>
          {filtered && all && <div className="found">{naming ? <input autoFocus defaultValue={label} aria-label="Name this search" onFocus={(e) => e.target.select()} onBlur={() => setNaming(false)} onKeyDown={(e) => { if (e.key === 'Enter' && e.target.value.trim()) { pref({ saved: [...prefs.saved, { name: e.target.value.trim(), f, q, group: prefs.group, sort: prefs.sort }] }); setNaming(false); } }} />
            : <><span>{some(clips.length, 'clip')} <span className="dim">{label}</span></span><button className="ghost" onClick={() => setNaming(true)}>Save search</button><button className="ghost" onClick={clear}>Clear</button></>}</div>}
        </div>
        {all && !clips.length && (f.status === 'inbox' && !q.trim() && all.length ? <Emptyish title="Inbox is empty" action={<button onClick={clear}>Show all clips</button>}>Every clip here has been looked at.</Emptyish>
          : filtered ? <Emptyish title="No clips match" action={<button onClick={clear}>Clear filters</button>}>Try fewer filters or a different word.</Emptyish>
          : <Emptyish title="Your clips will live here" action={<button className="primary" onClick={() => go({ view: 'home' })}>Find a stream</button>}>Open a stream and press C. Clips sort themselves by streamer, stream and game.</Emptyish>)}
        {clips.length > 0 && groups.map((g) => {
          if (left <= 0) return null;
          const part = g.clips.slice(0, left); left -= part.length;
          const s = prefs.group === 'stream' && streams.get(g.key);
          return <section key={g.key} className="group">
            {g.first && <header>{prefs.group === 'stream' && <Avatar c={{ name: g.first.channel }} s={32} />}<div><h2 title={g.title}>{g.title}</h2><p>{prefs.group === 'stream' ? `${g.first.channel}, ${date(g.first.stream_at || g.first.created_at)}, ` : ''}{some(g.clips.length, 'clip')}</p></div>{s && <Ribbon stream={s} clips={g.clips} onOpen={open} />}</header>}
            <div className="grid">{part.map((c) => <Card key={c.id} clip={c} selected={sel.has(c.id)} onSelect={pick} dragIds={sel.has(c.id) ? chosen : undefined} onOpen={open} cuts={moments.get(c.id).length} hit={found?.get(c.id)}
              sub={{ stream: c.game, streamer: c.game, game: c.channel, status: c.channel, none: c.channel }[prefs.group]} />)}</div>
          </section>; })}
      </div>
      {chosen.length > 0 && !openId && <div className="bulk">
        <strong>{chosen.length} selected</strong>
        <select value="" onChange={(e) => { setStatus(chosen, e.target.value); setSel(new Set()); }} aria-label="Move to status"><option value="" disabled>Move to</option>{Object.entries(STATUS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
        <Stars value={0} onChange={(rating) => setMany(chosen, { rating }, `Rated ${some(chosen.length, 'clip')}`)} />
        <input value={bulkTag} list="alltags" onChange={(e) => setBulkTag(e.target.value)} placeholder="Add a tag" aria-label="Tag selected clips" onKeyDown={(e) => { if (e.key === 'Enter' && bulkTag.trim()) { tagAll(chosen, bulkTag); setBulkTag(''); } }} />
        <datalist id="alltags">{n.tag.map((x) => <option key={x.k} value={x.k} />)}</datalist>
        {facets?.collections.length > 0 && <select value="" onChange={(e) => call('collect', chosen, e.target.value, true)} aria-label="Add to collection"><option value="" disabled>Add to collection</option>{facets.collections.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>}
        <button onClick={() => (chosen.length === 1 ? go({ view: 'short', clip: chosen[0] }) : setMaking(true))}><Smartphone size={16} />Make vertical</button>
        {hasCapCut && <button disabled={sending} onClick={() => toCapCut(chosen)} title="Makes one new CapCut project with these clips in a row"><Clapperboard size={16} />Send to CapCut</button>}
        <button draggable onDragStart={(e) => startDrag(e, chosen)} title="Drag this into your editor">Drag out {chosen.length}</button>
        <button className="danger" onClick={() => { call('clipDelete', chosen).then(() => toast({ text: `${some(chosen.length, 'clip')} moved to the trash` }), (e) => toast({ text: e.message, bad: true })); setSel(new Set()); }}><Trash2 size={16} />Delete</button>
        <button className="icon ghost" onClick={() => setSel(new Set())} aria-label="Clear selection"><X size={16} /></button>
      </div>}
      {openId && frozen && all && <Detail id={openId} ids={frozen} all={all} moments={moments} facets={facets} onStatus={setStatus} onGo={(id) => go({ view: 'library', clip: id }, true)} onClose={() => go({ view: 'library' }, true)} />}
      {making && <MakeVerticals clips={all.filter((c) => chosen.includes(c.id))} onClose={(went) => { setMaking(false); if (went) setSel(new Set()); }} />}
      {undo && <div className="undo" role="status"><span>{undo.text}</span><button className="plain" onClick={takeBack}>Undo</button></div>}
    </div>
  );
}

function Emptyish({ title, children, action }) { return <div className="empty"><h3>{title}</h3><p>{children}</p>{action}</div>; }
