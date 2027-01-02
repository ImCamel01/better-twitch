import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { ArrowUpCircle, Clapperboard, Compass, Download, Flame, Search, Settings as Gear, Smartphone } from 'lucide-react';
import '@fontsource-variable/mona-sans/wdth.css';
import '@fontsource-variable/archivo/wdth.css'; // one of the caption fonts
import './app.css';
import './library-shell.css';
import { LibraryShell } from './library-shell.jsx';
import { Editor } from './editor.jsx';
import { Projects } from './projects.jsx';
import { ClipEditor } from './clip-editor.jsx';
import { AutoClipper } from './auto.jsx';
import { AppCtx, Avatar, Empty, call, count, useApp, useEvent, useKeys, useStored } from './lib.jsx';
import { Channel, Downloads, Home, SearchPage } from './home.jsx';
import { VodView, Watch } from './player.jsx';
import { Library } from './library.jsx';
import { ShortsQueue, Verticals } from './shorts.jsx';
import { Radar } from './radar.jsx';
import { Place } from './place.jsx';
import { SettingsPage } from './settings.jsx';
import { Tour } from './tour.jsx';
import { ModeChoice, ModeSwitch, useFollows } from './account.jsx';
import { KickHome, KickSearch, StartScreen } from './spaces.jsx';
import { TitleBar } from './titlebar.jsx';
import { Ambient } from './ambient.jsx';
import './watch-draw.js';

function Rail({ route, slim, setWide }) {
  const { go, settings, recording, toast, downloads, space, account } = useApp();
  const kick = space === 'kick', online = kick || space === 'twitch', library = space === 'library';
  const [q, setQ] = useState('');
  const input = useRef();
  useKeys((e, typing) => { if (!typing && e.key === '/') { e.preventDefault(); if (slim) { setWide(true); setTimeout(() => input.current?.focus(), 0); } else input.current?.focus(); } });
  const [finds, setFinds] = useState(0), countFinds = () => call('finds', { state: 'new' }).then((l) => setFinds(l.filter((f) => f.login.startsWith('kick~') === kick).length), () => {});
  useEffect(() => { countFinds(); }, [route.view, kick]);
  useEvent('find', countFinds);
  const submit = async (e) => {
    e.preventDefault();
    if (!q.trim()) return;
    try {
      const r = await call('open', q, space);
      if (r.kind === 'channel') go({ view: kick ? 'channel' : 'watch', login: r.login });
      if (r.kind === 'vod') go({ view: 'vod', id: r.id, at: r.at });
      if (r.kind === 'search') go({ view: 'search', q: r.q });
      if (r.kind === 'clip') { await call('download', { url: r.url }); toast({ text: 'Saving that clip to your library' }); }
      if (r.kind === 'video') go({ view: 'downloads', link: q });
      setQ(''); input.current.blur();
    } catch (err) { toast({ text: err.message, bad: true }); }
  };
  const [update, setUpdate] = useState(null);
  useEffect(() => { call('updateState').then(setUpdate, () => {}); }, []);
  useEvent('update', setUpdate);
  const mine = useFollows().rail;
  const live = mine.filter((c) => c.live).sort((a, b) => b.live.viewers - a.live.viewers), off = mine.filter((c) => !c.live).sort((a, b) => a.name.localeCompare(b.name));
  const active = downloads.filter((d) => ['queued', 'running'].includes(d.state)).length;
  const [has, setHas] = useState({}), countClips = () => library && Promise.all([call('facets'), call('verticals')]).then(([f, v]) => setHas({ clips: f.total.n, finished: v.length }), () => {});
  useEffect(() => { countClips(); }, [library]);
  useEvent('library', countClips);
  const Nav = ({ to, icon: I, children, on, tab }) => <button className="nav" data-tab={tab ? to : undefined} data-tour={`nav-${to}`} aria-current={on ? 'page' : undefined} onClick={() => go({ view: to, ...(to === 'settings' && space === 'editor' ? { section: 'Editor' } : {}) })}><I size={18} />{children}</button>;
  return (
    <nav className={`rail ${window.app.platform} ${slim ? 'slim' : ''}`} aria-label="Main">
      {online && <form className="search" onSubmit={submit}><Search size={16} /><input ref={input} value={q} onChange={(e) => setQ(e.target.value)} placeholder={kick ? 'Search Kick or paste a link' : 'Search or paste a link'} aria-label={`Search channels or paste a ${kick ? 'Kick' : 'Twitch'} link`} /></form>}
      {space === 'twitch' && <ModeSwitch slim={slim} />}
      {online && <>
        <Nav to="home" icon={Compass} on={route.view === 'home'}>{kick ? 'Browse Kick' : 'Browse'}</Nav>
        <Nav to="radar" icon={Flame} on={route.view === 'radar'}>Moment finder{finds > 0 && <span className="num dim">{finds}</span>}</Nav>
      </>}
      {library && <>
        <Nav to="library" tab icon={Clapperboard} on={route.view === 'library'}>Clips{has.clips > 0 && <span className="num dim">{has.clips}</span>}</Nav>
        <Nav to="verticals" tab icon={Smartphone} on={route.view === 'verticals'}>Finished videos{has.finished > 0 && <span className="num dim">{has.finished}</span>}</Nav>
        <Nav to="downloads" tab icon={Download} on={route.view === 'downloads'}>Downloads{active > 0 && <span className="num dim" title="Downloading">{active}</span>}</Nav>
      </>}
      {!online && <div className="list" id="rail-page" />}
      {online && <div className="list">
          {mine.length > 0 && <h6>Following</h6>}
          {live.map((c) => <button key={c.login} className="chan" title={`${c.name}, ${count(c.live.viewers)} watching`} aria-current={route.login === c.login ? 'page' : undefined} onClick={() => go({ view: 'watch', login: c.login })}><Avatar c={c} /><span className="grow"><strong>{c.name}</strong><span className="dim">{c.live.game || 'Live'}</span></span>{recording.includes(c.login) ? <i className="rec" title="Recording" /> : null}<span className="num dim">{count(c.live.viewers)}</span></button>)}
          {off.map((c) => <button key={c.login} className="chan off" aria-current={route.login === c.login ? 'page' : undefined} onClick={() => go({ view: 'channel', login: c.login })}><Avatar c={c} /><span className="grow"><strong>{c.name}</strong></span></button>)}
          {!mine.length && <p className="dim small">{kick ? 'Kick streamers you follow in the app show up here.' : `Streamers you follow show up here when they go live.${account.on ? '' : ' Log in above to bring yours over.'}`}</p>}
      </div>}
      {update?.found && (update.ready || !update.installs) && <button className="nav update" title={`Version ${update.found} is out`} onClick={() => call('updateGet')}><ArrowUpCircle size={18} />{update.ready ? 'Restart to update' : 'Download update'}</button>}
      <Nav to="settings" icon={Gear} on={route.view === 'settings'}>{space === 'editor' ? 'Editor settings' : 'Settings'}</Nav>
    </nav>
  );
}

// A key press right after a click should not light up the thing that was clicked.
window.addEventListener('pointerup', (e) => { const b = e.target.closest?.('button'); if (b) setTimeout(() => document.activeElement === b && b.blur(), 0); });

// Which part of the app a page belongs to. Each keeps its own place, so switching back returns you to where you were.
function spaceOf(r, now) {
  if (['library', 'verticals', 'downloads'].includes(r.view)) return 'library';
  if (['editor', 'auto'].includes(r.view)) return r.view;
  if (['watch', 'vod', 'channel'].includes(r.view)) return String(r.login || r.id).startsWith('kick~') ? 'kick' : 'twitch';
  if (r.view === 'radar' && r.find) return r.find.startsWith('kick~') ? 'kick' : 'twitch';
  if (r.view === 'settings') return now;
  return now === 'kick' ? 'kick' : 'twitch';
}

function App() {
  const [boot, setBoot] = useState(null), [fail, setFail] = useState(null);
  const [nav, setNav] = useState({ space: null, stacks: {} }); // space: 'twitch' | 'kick' | 'library' | 'editor' | 'auto', or null while the start screen is up
  const [channels, setChannels] = useState([]), [settings, setS] = useState(null), [recording, setRecording] = useState([]), [downloads, setDownloads] = useState([]), [toasts, setToasts] = useState([]), [signedIn, setSignedIn] = useState(false), [account, setAccount] = useState(null);
  const settingsNow = useRef(null);
  // Where each part of the app begins.
  const homeOf = (id, s) => ({ view: ['library', 'editor', 'auto'].includes(id) ? id : id === 'twitch' && s.toured.includes('app') ? s.openOn : 'home' });
  const space = nav.space, stack = nav.stacks[space] || [{ view: 'home' }], route = stack.at(-1);
  const openSpace = useCallback((id) => setNav((n) => {
    if (!id) return { ...n, space: null };
    // Pressing the part you're already in goes back to its first page.
    const kept = n.space !== id && n.stacks[id];
    return { space: id, stacks: { ...n.stacks, [id]: kept || [homeOf(id, settingsNow.current)] } };
  }), []);
  const navNow = useRef(nav); navNow.current = nav;
  const go = useCallback((r, replace) => {
    // A clip made vertical opens on the timeline like everything else.
    // Gone somewhere else meanwhile, you are left there.
    if (r.view === 'short') { const from = navNow.current; return void call('clipEditorFromShort', r.clip, r.video).then((id) => { if (navNow.current === from) go({ view: 'editor', project: id }); }, (e) => toast({ text: e.message, bad: true })); }
    setNav((n) => {
      const to = spaceOf(r, n.space), was = n.stacks[to] || [homeOf(to, settingsNow.current)];
      return { space: to, stacks: { ...n.stacks, [to]: replace && to === n.space ? [...was.slice(0, -1), r] : [...was.slice(-20), r] } };
    });
  }, []);
  // How much of the sidebar shows, kept apart for the kinds of page: all of it while browsing, a narrow strip while watching.
  // An open project and the Auto Clipper have the whole window to themselves.
  const kind = route.view === 'editor' && (route.project || route.clips || route.auto) ? 'edit' : ['watch', 'vod'].includes(route.view) ? 'wide' : 'browse';
  const bare = kind === 'edit' || space === 'auto';
  const [wide, setWide] = useStored(`rail.${kind}`, kind === 'browse');
  const back = () => setNav((n) => ({ ...n, stacks: { ...n.stacks, [n.space]: n.stacks[n.space].slice(0, -1) } }));
  const toast = useCallback((t) => {
    const id = Math.random();
    setToasts((l) => [...l.slice(-2), { ...t, id }]);
    setTimeout(() => setToasts((l) => l.filter((x) => x.id !== id)), t.bad ? 9000 : 5000);
  }, []);
  const setSettings = useCallback((p) => { setS((s) => ({ ...s, ...p })); call('settings', p).catch((e) => toast({ text: e.message, bad: true })); }, []);

  useEffect(() => {
    call('boot').then((b) => { setBoot(b); setS(b.settings); settingsNow.current = b.settings; if (b.settings.startApp !== 'ask') openSpace(b.settings.startApp); setChannels(b.channels); setRecording(b.recording); setSignedIn(b.signedIn); setAccount(b.account); }).catch((e) => setFail(e.message));
    call('downloads').then(setDownloads);
  }, []);
  useEvent('channels', setChannels);
  useEvent('settings', setS);
  settingsNow.current = settings;
  useEvent('account', (a) => { setAccount(a); setSignedIn(a.on); });
  useEvent('recording', setRecording);
  useEvent('download', (d) => setDownloads((l) => (d.state === 'removed' ? l.filter((x) => x.id !== d.id) : l.some((x) => x.id === d.id) ? l.map((x) => (x.id === d.id ? d : x)) : [...l, d])));
  useEffect(() => { if (settings) call('zoom', settings.textSize).catch(() => {}); }, [settings?.textSize]);
  useEffect(() => { if (settings) document.documentElement.dataset.chat = settings.chatSize; }, [settings?.chatSize]);
  useEvent('open', (r) => go(r));
  // A notification or the clip key can arrive from the other half of the app, so follow it there.
  // The Auto Clipper works on while you are somewhere else, and says so when it is done.
  const cuts = useRef(new Map());
  useEvent('auto', ({ jobs }) => {
    for (const j of jobs) {
      if (cuts.current.get(j.id) !== j.state && route.view !== 'auto' && ['done', 'failed'].includes(j.state)) toast(j.state === 'done' ? { text: j.made ? `Auto Clipper made ${j.made} clip${j.made === 1 ? '' : 's'} from "${j.title}"` : `Auto Clipper found nothing worth posting in "${j.title}"`, go: { view: 'auto' } } : { text: `Auto Clipper stopped on "${j.title}". ${j.error}`, bad: true, go: { view: 'auto' } });
      cuts.current.set(j.id, j.state);
    }
  });
  // So does an export. The project's own page shows it by itself.
  useEvent('clip-editor', ({ export: x }) => {
    if (!x || !['done', 'failed'].includes(x.state)) return;
    const done = x.state === 'done';
    call('tellOutside', done ? 'Your video is exported' : "Your video couldn't be exported", x.name).catch(() => {});
    if (document.querySelector('.clip-editor')?.dataset.project === x.id) return;
    toast(done ? { text: `Exported "${x.clip.title}"`, file: x.clip.file, go: { view: 'library', clip: x.clip.id }, goText: 'Open in Library' } : { text: `"${x.name}" couldn't be exported. ${x.error}`, bad: true, go: { view: 'editor', project: x.id } });
  });
  useEvent('go', (login) => go({ view: 'watch', login }));
  useEvent('toast', (t) => toast(t));
  const watching = route.view === 'watch' && !!space;
  useEffect(() => { if (!watching && boot) call('unwatch'); }, [watching, boot]);

  const ctx = useMemo(() => ({ go, toast, channels, settings, setSettings, recording, downloads, signedIn, setSignedIn, account, setAccount, route, space, openSpace, base: boot?.base, frames: boot?.frames }), [channels, settings, recording, downloads, signedIn, account, route, space, boot]);
  if (fail) return <Empty title="Harvest couldn't start">{fail}</Empty>;
  if (!boot || !settings || !account) return null;
  const missing = !boot.tools.ytdlp || !boot.tools.ffmpeg;
  return (
    <AppCtx.Provider value={ctx}>
      {settings.softColor && <Ambient />}
      {!space ? <StartScreen /> : <>
      <TitleBar wide={wide} setWide={setWide} bare={bare} tight={kind === 'edit'} back={stack.length > 1 && ['home', 'channel', 'search', 'watch', 'vod', 'settings'].includes(route.view) && back} />
      {!bare && <Rail route={route} slim={!wide} setWide={setWide} />}
      <main>
        {missing && <div className="warn">{!boot.tools.ytdlp ? 'yt-dlp' : 'ffmpeg'} is missing, so {!boot.tools.ytdlp ? 'streams' : 'clips'} won't work. Run "npm run setup" in the app folder and reopen.</div>}
        {route.view === 'home' && (space === 'kick' ? <KickHome /> : <Home />)}
        {route.view === 'watch' && <Watch channel={route.login} at={route.at} />}
        {route.view === 'vod' && <VodView key={route.id} id={route.id} at={route.at} />}
        {route.view === 'channel' && <Channel key={route.login} login={route.login} />}
        {route.view === 'search' && (space === 'kick' ? <KickSearch q={route.q} /> : <SearchPage q={route.q} />)}
        {route.view === 'radar' && <Radar key={space} find={route.find} />}
        {['library', 'verticals', 'downloads'].includes(route.view) && <LibraryShell tab={route.view}>
          {route.view === 'library' && <Library clip={route.clip} />}
          {route.view === 'verticals' && <Verticals id={route.id} />}
          {route.view === 'downloads' && <Downloads link={route.link} />}
        </LibraryShell>}
        {route.view === 'editor' && (route.project || route.clips || route.auto ? <ClipEditor key={route.project || (route.auto ? `auto-${route.auto}` : 'new')} project={route.project} auto={route.auto} title={route.title} clips={route.clips} from={route.from} say={route.say} /> : route.id ? <Editor id={route.id} /> : <Projects page={route.page} />)}
        {route.view === 'auto' && <AutoClipper clips={route.clips} />}
        {route.view === 'settings' && <SettingsPage key={route.section} section={route.section} />}
      </main>
      </>}
      <ShortsQueue />
      <div className="toasts" role="status">{toasts.map((t) => <div key={t.id} className={`toast ${t.bad ? 'bad' : ''}`}>{t.clip && <img src={`${boot.base}/thumb/${t.clip}`} alt="" />}<span>{t.text}{t.file && <Place file={t.file} />}</span>{t.clip && <button onClick={() => go({ view: 'editor', clips: [t.clip] })}>Edit</button>}{t.clip && <button onClick={() => go({ view: 'library', clip: t.clip })}>Open</button>}{t.go && <button onClick={() => { setToasts((l) => l.filter((x) => x.id !== t.id)); go(t.go); }}>{t.goText || 'Open'}</button>}{t.act && <button onClick={() => { setToasts((l) => l.filter((x) => x.id !== t.id)); t.act[1](); }}>{t.act[0]}</button>}{t.file && <button onClick={() => call('revealFile', t.file).catch((e) => toast({ text: e.message, bad: true }))}>Show file</button>}</div>)}</div>
      {space === 'twitch' && (account.mode ? <Tour name="app" ready={route.view === 'home'} /> : <ModeChoice />)}
    </AppCtx.Provider>
  );
}

createRoot(document.getElementById('root')).render(<App />);
