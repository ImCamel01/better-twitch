// The Editor's own home: carry on with the last project, start a new one, and every project, folder, exported video and
// look there is. What is inside an open project is clip-editor.jsx.
import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowRight, ArrowUp, BadgeCheck, Captions, CircleCheck, Copy, Ellipsis, Folder, FolderOpen, House, Library, LibraryBig, PenLine, Play, Plus, Scissors, Search, Share, Sparkles, Trash2, Upload } from 'lucide-react';
import { ago } from './home.jsx';
import { call, date, time, useApp, useEvent, useStored } from './lib.jsx';
import { useTint } from './ambient.jsx';
import { Brands } from './brands.jsx';
import { UsualCaptions } from './settings.jsx';
import { PickClips } from './editor.jsx';
import { ExportPanel } from './export-panel.jsx';
import { InRail } from './titlebar.jsx';
import './editor.css';
import './projects.css';

const mac = window.app.platform === 'darwin';
export const TRASH = mac ? 'Trash' : 'Recycle Bin';
const SHOW = mac ? 'Show in Finder' : 'Show in Explorer';
const SHAPES = { wide: 'Wide 16:9', square: 'Square 1:1', vertical: 'Tall 9:16' };
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
const COMPUTER = window.app.platform === 'win32' ? 'PC' : mac ? 'Mac' : 'computer';

// A small drawing of the project's timeline.
const Strip = ({ rows, big }) => (rows?.length ? <span className={big ? 'pj-strip pj-long' : 'pj-strip'} aria-hidden="true">{rows.map((r) => <i key={r.kind} className={r.kind}>{r.parts.map(([a, b], i) => <b key={i} style={{ left: `${a * 100}%`, width: `max(2px, calc(${(b - a) * 100}% - 2px))` }} />)}</i>)}</span> : null);
// Its picture in the shape the video has, on a blurred one of itself.
const Still = ({ p, url, children }) => <span className={`shot pj-still ${p.shape || 'wide'}`}>{url && <><i style={{ backgroundImage: `url("${url}")` }} /><img src={url} alt="" draggable={false} /></>}{children}</span>;

function Menu({ name, items }) {
  const [open, setOpen] = useState(false), ref = useRef();
  useEffect(() => {
    if (!open) return;
    ref.current.querySelector('[role=menuitem]')?.focus();
    const away = (e) => { if (!ref.current?.contains(e.target)) setOpen(false); };
    const key = (e) => {
      if (e.key === 'Escape') { e.stopPropagation(); setOpen(false); ref.current.querySelector('button').focus(); }
      const all = [...ref.current.querySelectorAll('[role=menuitem]')], step = { ArrowDown: 1, ArrowUp: -1 }[e.key];
      if (step) { e.preventDefault(); all[(all.indexOf(document.activeElement) + step + all.length) % all.length].focus(); }
    };
    document.addEventListener('pointerdown', away); document.addEventListener('keydown', key, true);
    return () => { document.removeEventListener('pointerdown', away); document.removeEventListener('keydown', key, true); };
  }, [open]);
  return <div className="pj-menu" ref={ref}>
    <button className="icon ghost" aria-label={`More for ${name}`} title="More" aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen(!open)}><Ellipsis size={17} /></button>
    {open && <div role="menu">{items.map(([label, Icon, act]) => !act ? <h4 key={label}>{label}</h4> : <button key={label} role="menuitem" onClick={() => { setOpen(false); act(); }}><Icon size={15} />{label}</button>)}</div>}
  </div>;
}

function Card({ p, url, rows, sent, open, naming, setNaming, rename, items }) {
  const done = useRef(false);
  useEffect(() => { done.current = false; }, [naming]);
  const end = (e, keep) => { if (done.current) return; done.current = true; setNaming(null); if (keep && e.target.value.trim() && e.target.value.trim() !== p.name) rename(e.target.value); };
  return <article className="pj" data-project={p.id}>
    <button className="stream" onClick={open} aria-label={`Open ${p.name}`}><Still p={p} url={url}>{p.length > 0 && <span className="num dur">{time(p.length)}</span>}</Still><Strip rows={rows} /></button>
    <div className="pj-about"><div className="grow">
      {naming ? <input autoFocus defaultValue={p.name} maxLength={100} aria-label="Project name" onFocus={(e) => e.target.select()} onBlur={(e) => end(e, true)} onKeyDown={(e) => { e.stopPropagation(); if (e.key === 'Enter') end(e, true); if (e.key === 'Escape') end(e, false); }} />
        : <strong title={p.name}>{p.name}</strong>}
      <span className="dim">{[p.updated ? ago(p.updated) : null, SHAPES[p.shape], p.older && 'Older version'].filter(Boolean).join(', ')}</span>
      {sent && <span className="dim pj-mark pj-sent"><CircleCheck size={13} />Exported {date(sent.at)}</span>}
      {p.auto && <span className="dim pj-mark"><Scissors size={12} />From Auto Clipper</span>}
      {p.missing && <span className="pj-mark pj-lost">A video is missing</span>}
    </div>{items && <Menu name={p.name} items={items} />}</div>
  </article>;
}

// Several clips picked: one after another in one project, or a project for each.
function HowMany({ n, onPick, onClose }) {
  const ref = useRef();
  useEffect(() => { ref.current.showModal(); }, []);
  return <dialog ref={ref} className="pj-ask" aria-label="How many projects" onClose={onClose}>
    <h2>{n} clips picked</h2><p className="dim">Put them after each other in one project, or make a project for each?</p>
    <div className="row"><button onClick={onClose}>Cancel</button><span className="grow" /><button onClick={() => onPick(false)}>One each</button><button className="primary" onClick={() => onPick(true)}>One project</button></div>
  </dialog>;
}

function Start({ busy, fresh, files, say, importing }) {
  const [over, setOver] = useState(false), [words, setWords] = useState(''), pick = useRef();
  const has = (e) => [...(e.dataTransfer?.types || [])].includes('Files');
  return <section className="ed-start"><h2>Start something new</h2>
    <div className="ed-shapes" role="group" aria-label="New project in this shape">{[['vertical', 'Tall', 'TikTok, Shorts'], ['wide', 'Wide', 'YouTube'], ['square', 'Square', 'Feeds']].map(([k, name, what]) => <button key={k} disabled={busy} onClick={() => fresh(k)}><i className={k} /><strong>{name}</strong><span className="dim">{what}</span></button>)}</div>
    <button className="ed-drop" data-over={over} disabled={busy} onClick={() => pick.current.click()} onDragOver={(e) => { if (has(e)) { e.preventDefault(); setOver(true); } }} onDragLeave={() => setOver(false)} onDrop={(e) => { e.preventDefault(); setOver(false); files([...e.dataTransfer.files]); }}><Upload size={18} /><span><strong>{over ? 'Drop to start' : 'Drop videos here'}</strong><span className="dim">or choose files from your {COMPUTER}</span></span></button>
    <input ref={pick} type="file" hidden multiple accept="video/*,.mkv" onChange={(e) => { files([...e.target.files]); e.target.value = ''; }} />
    <button className="ed-lib" disabled={busy} onClick={importing}><Library size={16} />Import from Library</button>
    <form className="ed-say" onSubmit={(e) => { e.preventDefault(); if (words.trim()) say(words.trim()); }}><Sparkles size={16} /><input value={words} onChange={(e) => setWords(e.target.value)} placeholder="Or say what to make" aria-label="Say what to make" /><button className="primary icon" disabled={busy || !words.trim()} aria-label="Start" title="Starts a project and asks the assistant"><ArrowUp size={16} /></button></form>
  </section>;
}

// Naming a folder, in place.
function FolderName({ name = '', onDone }) {
  const done = useRef(false), end = (e, keep) => { if (done.current) return; done.current = true; onDone(keep ? e.target.value.trim() : ''); };
  return <input className="ed-name" autoFocus defaultValue={name} maxLength={60} placeholder="Folder name" aria-label="Folder name" onFocus={(e) => e.target.select()} onBlur={(e) => end(e, true)} onKeyDown={(e) => { e.stopPropagation(); if (e.key === 'Enter') end(e, true); if (e.key === 'Escape') end(e, false); }} />;
}

// page: 'home', 'all', 'exported', 'brands', 'captions' or a folder's id
export function Projects({ page = 'home' }) {
  const { go, toast, base, settings } = useApp(), [mine, setMine] = useState(null), [trouble, setTrouble] = useState(null), [picking, setPicking] = useState(false), [several, setSeveral] = useState(null);
  const [more, setMore] = useState({ strips: {}, exports: [] }), [waiting, setWaiting] = useState([]), [out, setOut] = useState(null), [exporting, setExporting] = useState(null), [making, setMaking] = useState(false), [renaming, setRenaming] = useState(null);
  const [q, setQ] = useState(''), [sort, setSort] = useStored('projects.sort', 'edited'), [naming, setNaming] = useState(null), [busy, setBusy] = useState(null);
  const bad = (e) => toast({ text: e.message, bad: true });
  const folders = settings.projectFolders || [], inside = settings.projectIn || {}, folder = folders.find((f) => f.id === page), at = folder || ['all', 'exported', 'brands', 'captions'].includes(page) ? page : 'home';
  const load = () => Promise.all([call('clipEditorList'), call('editLeft'), call('shortDrafts')]).then(([now, left, tall]) => {
    setTrouble(null);
    setMine([...now, ...left.map((e) => ({ ...e, older: true, fixed: true })),
      // Vertical clips from older versions become a project when they are opened.
      ...tall.filter((c) => !now.some((e) => e.short === c.id) && !settings.tallDone?.includes(c.id)).map((c) => ({ id: `tall-${c.id}`, name: c.title, thumb: c.id, length: c.duration, shape: 'vertical', older: true, fixed: true, updated: 0, tall: c.id }))]);
    call('editorHome').then(setMore, () => {});
  }, (e) => setTrouble(e.message));
  const clips = () => call('clipList', { status: 'todo' }).then((l) => setWaiting(l.filter((c) => !c.gone).slice(0, 12)), () => {});
  useEffect(() => { load(); clips(); }, []);
  useEvent('library', () => { clips(); call('editorHome').then(setMore, () => {}); });
  useEvent('clip-editor', ({ export: x }) => { if (x) setExporting(x); });
  useEffect(() => { document.querySelector('main').scrollTop = 0; setQ(''); }, [at]);

  const list = useMemo(() => [...(mine || [])].sort((a, b) => b.updated - a.updated), [mine]), last = list.find((p) => !p.older && p.length > 0) || list.find((p) => !p.older);
  const shown = useMemo(() => {
    const want = q.trim().toLowerCase(), some = list.filter((p) => (!want || p.name.toLowerCase().includes(want)) && (!folder || inside[p.id] === folder.id) && (at !== 'home' || want || p !== last));
    return sort === 'name' ? some.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' })) : some;
  }, [list, q, sort, at, inside]);
  const url = (p) => (p?.thumb ? `${base}/thumb/${p.thumb}` : null), sent = useMemo(() => { const m = new Map(); for (const x of more.exports) if (!m.has(x.project)) m.set(x.project, x); return m; }, [more]);
  useTint(at === 'home' || at === 'all' || folder ? url(last) : null);

  const work = async (note, fn) => { if (busy) return; setBusy(note); try { await fn(); } catch (e) { bad(e); } setBusy(null); };
  const open = (p) => go(p.tall ? { view: 'short', clip: p.tall } : p.older ? { view: 'editor', id: p.id } : { view: 'editor', project: p.id, title: p.name });
  const start = async (shape, extra) => { const id = await call('editorStart', shape); if (folder) await call('projectPut', id, folder.id); go({ view: 'editor', project: id, title: 'New project', ...extra }); };
  const fresh = (shape) => work('Making a project', () => start(typeof shape === 'string' ? shape : settings.editorShape === 'vertical' ? 'vertical' : 'wide'));
  const say = (words) => work('Making a project', () => start(settings.editorShape === 'wide' ? 'wide' : 'vertical', { say: words }));
  const bring = (ids, together) => {
    setPicking(false); setSeveral(null);
    if (together) return go({ view: 'editor', clips: ids });
    work(`Making ${ids.length} projects`, async () => { for (const id of ids) await call('clipEditorCreate', [id]); await load(); toast({ text: `${ids.length} projects are ready` }); });
  };
  const picked = (ids) => { if (ids.length > 1) { setPicking(false); setSeveral(ids); } else bring(ids, true); };
  const files = (l) => { if (l.length) work(l.length > 1 ? 'Adding your videos' : 'Adding your video', async () => { const r = await call('clipImport', l.map((f) => window.app.pathOf(f))); if (r.bad.length) toast({ text: r.bad[0], bad: true }); if (r.clips.length) picked(r.clips.map((c) => c.id)); }); };
  const rename = (p, name) => call('clipEditorRename', p.id, name).then(load, bad);
  const items = (p) => [
    ['Open', Play, () => open(p)],
    ['Export', Share, () => setOut(p.id)],
    ['Rename', PenLine, () => setNaming(p.id)],
    ['Duplicate', Copy, () => work('Copying the project', async () => { const id = await call('clipEditorDuplicate', p.id); if (inside[p.id] && id) await call('projectPut', id, inside[p.id]); await load(); })],
    [SHOW, FolderOpen, () => call('clipEditorReveal', p.id).catch(bad)],
    ['Delete', Trash2, () => {
      if (!window.confirm(`Move "${p.name}" to the ${TRASH}?\n\nYour clips and saved videos stay.${p.linked ? ' Its clip in the Auto Clipper goes back to "Open in Editor".' : ''}`)) return;
      work('Deleting', async () => { await call('clipEditorDelete', p.id); await load(); toast({ text: `Moved "${p.name}" to the ${TRASH}` }); });
    }],
    ...(folders.length ? [['Move to folder'], ...folders.filter((f) => f.id !== inside[p.id]).map((f) => [f.name, Folder, () => call('projectPut', p.id, f.id).catch(bad)]), ...(inside[p.id] ? [['Take out of its folder', FolderOpen, () => call('projectPut', p.id, null).catch(bad)]] : [])] : []),
  ];
  const addFolder = (name) => { setMaking(false); if (name) call('projectFolder', null, name).then((id) => go({ view: 'editor', page: id }, true), bad); };
  const dropFolder = (f) => { if (window.confirm(`Delete the folder "${f.name}"?\n\nThe projects in it stay, under All projects.`)) call('projectFolderDelete', f.id).then(() => go({ view: 'editor' }, true), bad); };

  const n = mine?.length || 0, Nav = ({ to, icon: I, children, c }) => <button className="nav" data-page={to} aria-current={at === to ? 'page' : undefined} onClick={() => go({ view: 'editor', page: to }, true)}><I size={18} /><span className="nav-name">{children}</span>{c > 0 && <span className="num dim">{c}</span>}</button>;
  const cards = (some) => <div className="grid pj-grid">{some.map((p) => <Card key={p.id} p={p} url={url(p)} rows={more.strips[p.id]} sent={sent.get(p.id)} open={() => open(p)} naming={naming === p.id} setNaming={setNaming} rename={(name) => rename(p, name)} items={p.fixed ? null : items(p)} />)}</div>;
  const tools = n > 0 && <><label className="search"><Search size={16} /><input value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => e.key === 'Escape' && setQ('')} placeholder="Search projects" aria-label="Search projects" /></label>
    <select className="quiet" value={sort} onChange={(e) => setSort(e.target.value)} aria-label="Sort by"><option value="edited">Last edited</option><option value="name">Name</option></select></>;
  const none = <div className="empty">{q ? <><h3>No project called "{q}"</h3><p>Try a different word.</p></> : folder ? <><h3>Nothing in this folder yet</h3><p>Press the three dots on a project and pick this folder, or start a new project here.</p></> : <><h3>No projects yet</h3><p>Start with an empty one, drop in a video, or bring in a clip from your Library.</p></>}</div>;
  const all = trouble ? <div className="empty"><h3>Your projects can't be shown</h3><p>{trouble}</p><button onClick={load}>Try again</button></div> : !mine ? <p className="dim" role="status">Getting your projects</p> : null;

  return <div className="page ed-home" data-at={folder ? 'folder' : at}>
    <InRail>
      <button className="primary ed-new" disabled={!!busy} onClick={() => fresh()}><Plus size={17} /><span className="nav-name">New project</span></button>
      <Nav to="home" icon={House}>Home</Nav><Nav to="all" icon={Folder} c={n}>All projects</Nav><Nav to="exported" icon={Share} c={more.exports.length}>Exported videos</Nav>
      <h6>Your kit</h6>
      <Nav to="brands" icon={BadgeCheck} c={(settings.brands || []).length}>Brands</Nav><Nav to="captions" icon={Captions}>Caption styles</Nav>
      <h6>Folders<button className="icon ghost" aria-label="New folder" title="New folder" onClick={() => setMaking(true)}><Plus size={15} /></button></h6>
      {folders.map((f) => (renaming === f.id ? <FolderName key={f.id} name={f.name} onDone={(name) => { setRenaming(null); if (name) call('projectFolder', f.id, name).catch(bad); }} /> : <Nav key={f.id} to={f.id} icon={Folder} c={list.filter((p) => inside[p.id] === f.id).length}>{f.name}</Nav>))}
      {making ? <FolderName onDone={addFolder} /> : !folders.length && <p className="dim small">Keep projects that belong together in a folder.</p>}
    </InRail>
    {busy && <p className="ed-busy" role="status"><i className="auto-spin" />{busy}</p>}

    {at === 'home' && <>
      <div className="ed-top">
        {last ? <section className="ed-last"><button className="stream" aria-label={`Open ${last.name}`} onClick={() => open(last)}><Still p={last} url={url(last)} /></button>
          <div><span className="dim">Pick up where you left off</span><h1 title={last.name}>{last.name}</h1><p className="dim">{[SHAPES[last.shape], last.length > 0 && time(last.length), last.updated && `edited ${ago(last.updated)}`].filter(Boolean).join(', ')}</p>
            <Strip rows={more.strips[last.id]} big />
            {last.missing && <p className="pj-lost">A video is missing. Open it to find the file.</p>}
            <div className="row"><button className="primary large" onClick={() => open(last)}><Play size={16} />Keep editing</button><button className="ghost large" onClick={() => setOut(last.id)}><Share size={16} />Export</button></div></div></section>
          : <section className="ed-last none"><div><h1>{mine ? 'No projects yet' : 'Getting your projects'}</h1><p className="dim">Start with an empty one, drop in a video, or bring in a clip from your Library. Projects save by themselves, and the last one you worked on waits for you in this spot.</p></div></section>}
        <Start busy={!!busy} fresh={fresh} files={files} say={say} importing={() => setPicking(true)} />
      </div>
      {(n > 0 || trouble) && <section><header className="ed-head"><h2>Recent projects</h2><span className="grow" />{tools}</header>{all || (shown.length ? cards(q ? shown : shown.slice(0, 10)) : q ? none : <p className="dim">Other projects show up here.</p>)}{!q && shown.length > 10 && <button className="ed-all" onClick={() => go({ view: 'editor', page: 'all' }, true)}>See all {n} projects</button>}</section>}
      {waiting.length > 0 && !q && <section><header className="ed-head"><h2>Clips waiting in your Library</h2><span className="grow" /><button className="ghost" onClick={() => go({ view: 'library' })}>Open Library<ArrowRight size={15} /></button></header>
        <div className="grid ed-waiting">{waiting.map((c) => <button key={c.id} className="stream" title={`Edit "${c.title}"`} onClick={() => go({ view: 'editor', clips: [c.id] })}><span className="shot" style={{ backgroundImage: `url(${base}/thumb/${c.id})` }}><span className="num dur">{time(c.duration)}</span><span className="ed-go"><Scissors size={15} />Edit</span></span><strong>{c.title}</strong><span className="dim">To edit</span></button>)}</div></section>}
    </>}

    {(at === 'all' || folder) && <section><header className="ed-head">{folder ? <h1>{folder.name}</h1> : <h1>All projects</h1>}{folder && <Menu name={folder.name} items={[['Rename', PenLine, () => setRenaming(folder.id)], ['Delete folder', Trash2, () => dropFolder(folder)]]} />}<span className="grow" />{!folder && <button disabled={!!busy} onClick={() => setPicking(true)}><Library size={16} />Import from Library</button>}{tools}</header>
      {all || (shown.length ? cards(shown) : none)}</section>}
    {at === 'exported' && <section><header className="ed-head"><h1>Exported videos</h1><span className="grow" /><button className="ghost" onClick={() => go({ view: 'library' })}>Open Library<ArrowRight size={15} /></button></header>
      {more.exports.length ? <div className="grid pj-grid">{more.exports.map((x) => <article key={x.id} className="pj"><button className="stream" aria-label={`Open ${x.title}`} onClick={() => go({ view: 'library', clip: x.id })}><Still p={{ shape: x.height > x.width ? 'vertical' : x.width === x.height ? 'square' : 'wide' }} url={`${base}/thumb/${x.id}`}><span className="num dur">{time(x.duration)}</span></Still></button>
        <div className="pj-about"><div className="grow"><strong title={x.title}>{x.title}</strong><span className="dim">Exported {date(x.at)}</span>{x.gone && <span className="pj-mark pj-lost">File not found</span>}</div><Menu name={x.title} items={[['Open in Library', LibraryBig, () => go({ view: 'library', clip: x.id })], [SHOW, FolderOpen, () => call('reveal', x.id).catch(bad)], ...(mine?.some((p) => p.id === x.project) ? [['Open its project', Play, () => open(mine.find((p) => p.id === x.project))]] : [])]} /></div></article>)}</div>
        : <div className="empty"><h3>Nothing exported yet</h3><p>Videos you export from a project show up here and in your Library.</p></div>}</section>}
    {at === 'brands' && <section className="ed-kit"><header className="ed-head"><h1>Brands</h1></header><Brands /></section>}
    {at === 'captions' && <section className="ed-kit"><header className="ed-head"><h1>Caption styles</h1></header><p className="dim">Every look your captions can have, in the Editor and in the Auto Clipper. New videos start with the one you pick here. Star the ones you use, or save your own.</p><UsualCaptions /></section>}

    {picking && <PickClips title="Import from Library" action="Continue" onClose={() => setPicking(false)} onPick={picked} />}
    {several && <HowMany n={several.length} onClose={() => setSeveral(null)} onPick={(together) => bring(several, together)} />}
    {out && <div className="ed-out" onPointerDown={(e) => e.target === e.currentTarget && setOut(null)}><ExportPanel key={out} project={out} exporting={exporting} onStart={() => call('clipEditorExport', out).catch(bad)} onAgain={() => setExporting(null)} onClose={() => setOut(null)} /></div>}
  </div>;
}
