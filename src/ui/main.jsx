import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { ArrowLeft, Clapperboard, ArrowUpCircle, Compass, Download, Flame, PanelLeftClose, PanelLeftOpen, Search, Smartphone, Settings as Gear } from 'lucide-react';
import '@fontsource-variable/archivo/wdth.css';
import './app.css';
import { AppCtx, Avatar, Empty, call, count, useApp, useEvent, useKeys, useStored } from './lib.jsx';
import { Channel, Downloads, Home, SearchPage } from './home.jsx';
import { VodView, Watch } from './player.jsx';
import { Library } from './library.jsx';
import { Shorts, ShortsQueue, Verticals } from './shorts.jsx';
import { Radar } from './radar.jsx';
import { Place } from './place.jsx';
import { SettingsPage } from './settings.jsx';
import { Tour } from './tour.jsx';
import { ModeChoice, ModeSwitch, useFollows } from './account.jsx';

function Rail({ route }) {
  const { go, channels, settings, recording, toast, downloads } = useApp();
  const [q, setQ] = useState('');
  const input = useRef(), work = ['watch', 'vod'].includes(route.view), [wide, setWide] = useStored('rail.wide', false), slim = work && !wide;
  useKeys((e, typing) => { if (!typing && e.key === '/') { e.preventDefault(); if (slim) setWide(true); setTimeout(() => input.current?.focus(), 0); } });
  const [finds, setFinds] = useState(0), countFinds = () => call('finds', { state: 'new' }).then((l) => setFinds(l.length), () => {});
  useEffect(() => { countFinds(); }, [route.view]);
  useEvent('find', countFinds);
  const submit = async (e) => {
    e.preventDefault();
    if (!q.trim()) return;
    try {
      const r = await call('open', q);
      if (r.kind === 'channel') go({ view: 'watch', login: r.login });
      if (r.kind === 'vod') go({ view: 'vod', id: r.id, at: r.at });
      if (r.kind === 'search') go({ view: 'search', q: r.q });
      if (r.kind === 'clip') { await call('download', { url: r.url }); toast({ text: 'Saving that clip to your library' }); }
      setQ(''); input.current.blur();
    } catch (err) { toast({ text: err.message, bad: true }); }
  };
  const [update, setUpdate] = useState(null);
  useEffect(() => { call('updateState').then(setUpdate, () => {}); }, []);
  useEvent('update', setUpdate);
  const mine = useFollows().rail;
  const live = mine.filter((c) => c.live).sort((a, b) => b.live.viewers - a.live.viewers), off = mine.filter((c) => !c.live).sort((a, b) => a.name.localeCompare(b.name));
  const active = downloads.filter((d) => ['queued', 'running'].includes(d.state)).length;
  const Nav = ({ to, icon: I, children, on }) => <button className="nav" data-tour={`nav-${to}`} aria-current={on ? 'page' : undefined} onClick={() => go({ view: to })}><I size={18} />{children}</button>;
  return (
    <nav className={`rail ${window.app.platform} ${slim ? 'slim' : ''}`} aria-label="Main">
      <form className="search" onSubmit={submit}><Search size={16} /><input ref={input} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search or paste a link" aria-label="Search channels or paste a Twitch link" /></form>
      <ModeSwitch slim={slim} />
      <Nav to="home" icon={Compass} on={route.view === 'home'}>Browse</Nav>
      <Nav to="radar" icon={Flame} on={route.view === 'radar'}>Moment finder{finds > 0 && <span className="num dim">{finds}</span>}</Nav>
      <Nav to="library" icon={Clapperboard} on={route.view === 'library'}>Library</Nav>
      <Nav to="verticals" icon={Smartphone} on={['verticals', 'short'].includes(route.view)}>Vertical clips</Nav>
      <Nav to="downloads" icon={Download} on={route.view === 'downloads'}>Downloads{active > 0 && <span className="num dim">{active}</span>}</Nav>
      <div className="list">
        {live.map((c) => <button key={c.login} className="chan" title={`${c.name}, ${count(c.live.viewers)} watching`} aria-current={route.login === c.login ? 'page' : undefined} onClick={() => go({ view: 'watch', login: c.login })}><Avatar c={c} /><span className="grow"><strong>{c.name}</strong><span className="dim">{c.live.game || 'Live'}</span></span>{recording.includes(c.login) ? <i className="rec" title="Recording" /> : null}<span className="num dim">{count(c.live.viewers)}</span></button>)}
        {off.map((c) => <button key={c.login} className="chan off" aria-current={route.login === c.login ? 'page' : undefined} onClick={() => go({ view: 'channel', login: c.login })}><Avatar c={c} /><span className="grow"><strong>{c.name}</strong></span></button>)}
        {!mine.length && <p className="dim small">Streamers you follow show up here when they go live. Log in above to bring yours over.</p>}
      </div>
      {work && <button className="nav" onClick={() => setWide(!wide)}>{wide ? <PanelLeftClose size={18} /> : <PanelLeftOpen size={18} />}{wide ? 'Make this narrow' : 'Widen'}</button>}
      {update?.found && (update.ready || !update.installs) && <button className="nav update" title={`Version ${update.found} is out`} onClick={() => call('updateGet')}><ArrowUpCircle size={18} />{update.ready ? 'Restart to update' : 'Download update'}</button>}
      <Nav to="settings" icon={Gear} on={route.view === 'settings'}>Settings</Nav>
    </nav>
  );
}

// A key press right after a click should not light up the thing that was clicked.
window.addEventListener('pointerup', (e) => { const b = e.target.closest?.('button'); if (b) setTimeout(() => document.activeElement === b && b.blur(), 0); });

function App() {
  const [boot, setBoot] = useState(null), [fail, setFail] = useState(null);
  const [stack, setStack] = useState([{ view: 'home' }]);
  const [channels, setChannels] = useState([]), [settings, setS] = useState(null), [recording, setRecording] = useState([]), [downloads, setDownloads] = useState([]), [toasts, setToasts] = useState([]), [signedIn, setSignedIn] = useState(false), [account, setAccount] = useState(null);
  const route = stack.at(-1);
  const go = useCallback((r, replace) => setStack((s) => (replace ? [...s.slice(0, -1), r] : [...s.slice(-20), r])), []);
  const toast = useCallback((t) => {
    const id = Math.random();
    setToasts((l) => [...l.slice(-2), { ...t, id }]);
    setTimeout(() => setToasts((l) => l.filter((x) => x.id !== id)), t.bad ? 9000 : 5000);
  }, []);
  const setSettings = useCallback((p) => { setS((s) => ({ ...s, ...p })); call('settings', p).catch((e) => toast({ text: e.message, bad: true })); }, []);

  useEffect(() => {
    call('boot').then((b) => { setBoot(b); setS(b.settings); setStack([{ view: b.settings.toured.includes('app') ? b.settings.openOn : 'home' }]); setChannels(b.channels); setRecording(b.recording); setSignedIn(b.signedIn); setAccount(b.account); }).catch((e) => setFail(e.message));
    call('downloads').then(setDownloads);
  }, []);
  useEvent('channels', setChannels);
  useEvent('settings', setS);
  useEvent('account', (a) => { setAccount(a); setSignedIn(a.on); });
  useEvent('recording', setRecording);
  useEvent('download', (d) => setDownloads((l) => (d.state === 'removed' ? l.filter((x) => x.id !== d.id) : l.some((x) => x.id === d.id) ? l.map((x) => (x.id === d.id ? d : x)) : [...l, d])));
  useEffect(() => { if (settings) call('zoom', settings.textSize).catch(() => {}); }, [settings?.textSize]);
  useEffect(() => { if (settings) document.documentElement.dataset.chat = settings.chatSize; }, [settings?.chatSize]);
  useEvent('open', (r) => go(r));
  useEvent('go', (login) => go({ view: 'watch', login }));
  const watching = route.view === 'watch';
  useEffect(() => { if (!watching && boot) call('unwatch'); }, [watching, boot]);

  const ctx = useMemo(() => ({ go, toast, channels, settings, setSettings, recording, downloads, signedIn, setSignedIn, account, setAccount, route, base: boot?.base, frames: boot?.frames }), [channels, settings, recording, downloads, signedIn, account, route, boot]);
  if (fail) return <Empty title="Better Twitch couldn't start">{fail}</Empty>;
  if (!boot || !settings || !account) return null;
  const missing = !boot.tools.ytdlp || !boot.tools.ffmpeg;
  return (
    <AppCtx.Provider value={ctx}>
      <Rail route={route} />
      <main>
        {missing && <div className="warn">{!boot.tools.ytdlp ? 'yt-dlp' : 'ffmpeg'} is missing, so {!boot.tools.ytdlp ? 'streams' : 'clips'} won't work. Run "npm run setup" in the app folder and reopen.</div>}
        {stack.length > 1 && !['watch', 'library', 'vod', 'radar', 'verticals', 'short', 'settings'].includes(route.view) && <button className="ghost back" onClick={() => setStack((s) => s.slice(0, -1))}><ArrowLeft size={16} />Back</button>}
        {route.view === 'home' && <Home />}
        {route.view === 'watch' && <Watch channel={route.login} at={route.at} />}
        {route.view === 'vod' && <VodView key={route.id} id={route.id} at={route.at} />}
        {route.view === 'channel' && <Channel key={route.login} login={route.login} />}
        {route.view === 'search' && <SearchPage q={route.q} />}
        {route.view === 'radar' && <Radar find={route.find} />}
        {route.view === 'short' && <Shorts key={route.clip} clip={route.clip} onClose={() => setStack((s) => (s.length > 1 ? s.slice(0, -1) : [{ view: 'verticals' }]))} />}
        {route.view === 'verticals' && <Verticals id={route.id} />}
        {route.view === 'library' && <Library clip={route.clip} />}
        {route.view === 'downloads' && <Downloads />}
        {route.view === 'settings' && <SettingsPage key={route.section} section={route.section} />}
      </main>
      <ShortsQueue />
      <div className="toasts" role="status">{toasts.map((t) => <div key={t.id} className={`toast ${t.bad ? 'bad' : ''}`}>{t.clip && <img src={`${boot.base}/thumb/${t.clip}`} alt="" />}<span>{t.text}{t.file && <Place file={t.file} />}</span>{t.clip && <button onClick={() => go({ view: 'library', clip: t.clip })}>Open</button>}{t.go && <button onClick={() => go(t.go)}>Open</button>}{t.act && <button onClick={() => { setToasts((l) => l.filter((x) => x.id !== t.id)); t.act[1](); }}>{t.act[0]}</button>}{t.file && <button onClick={() => call('revealFile', t.file).catch((e) => toast({ text: e.message, bad: true }))}>Show file</button>}</div>)}</div>
      {account.mode ? <Tour name="app" ready={route.view === 'home'} /> : <ModeChoice />}
    </AppCtx.Provider>
  );
}

createRoot(document.getElementById('root')).render(<App />);
