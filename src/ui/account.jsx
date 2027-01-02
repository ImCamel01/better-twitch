// Incognito and logged in: the switch, the first-time choice, each mode's home, and the account part of Settings.
import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeftRight, Check, HatGlasses, SlidersHorizontal, UserRound, X } from 'lucide-react';
import { PREFS } from '../main/prefs.js';
import { Avatar, Empty, call, count, date, time, useApp, useLoad } from './lib.jsx';
import { LeadCard, LiveCard, ago } from './home.jsx';
import { Missed, useMissed } from './missed.jsx';
import './account.css';

const pref = (id) => PREFS.find((p) => p.id === id);
const TURBO = 'https://www.twitch.tv/turbo';

// A name color as people picked it can be too dark to read here, so lift those.
const readable = (hex) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  return r * 0.3 + g * 0.59 + b * 0.11 < 120 ? `color-mix(in oklab, ${hex} 50%, white)` : hex;
};

// Who counts as followed right now. In incognito that's only the app's own list.
export function useFollows() {
  const { channels, settings, account, recording, space } = useApp(), kick = space === 'kick';
  return useMemo(() => {
    const app = new Set(settings.follows), twitch = new Set(account.on ? account.follows : []), extra = new Set([...recording, ...settings.pinned]);
    const here = channels.filter((c) => (c.site === 'kick') === kick);
    const mine = here.filter((c) => app.has(c.login) || twitch.has(c.login));
    const rail = here.filter((c) => app.has(c.login) || extra.has(c.login) || (twitch.has(c.login) && (settings.railAccount === 'all' || (settings.railAccount === 'live' && c.live))));
    return { app, twitch, mine, rail, live: mine.filter((c) => c.live), off: mine.filter((c) => !c.live) };
  }, [channels, settings.follows, settings.pinned, settings.railAccount, account, recording, kick]);
}

function useMode() {
  const { account, setAccount, setSignedIn, toast, go, route } = useApp();
  const [busy, setBusy] = useState(false);
  const to = async (mode) => {
    if (busy) return false;
    setBusy(true);
    try {
      let ok = true;
      if (mode === 'account' && !account.hasLogin) ok = await call('signIn'); else setAccount(await call('setMode', mode));
      const now = await call('account');
      setAccount(now); setSignedIn(now.on);
      if (ok && now.mode !== account.mode && route?.view === 'vod') go({ view: 'home' }, true); // that video was opened the other way
      if (ok && account.mode) toast({ text: mode === 'account' ? 'You are logged in. Your own streamers are on the home page.' : 'You are incognito. Your Twitch account is not being used.' });
      return ok;
    } catch (e) { toast({ text: e.message, bad: true }); return false; } finally { setBusy(false); }
  };
  return { to, busy };
}

// ---------- the switch in the sidebar ----------

export function ModeSwitch({ slim }) {
  const { account, settings } = useApp(), { to, busy } = useMode(), [open, setOpen] = useState(false);
  const color = account.on && settings.accountColor && account.profile?.color;
  useEffect(() => {
    const el = document.documentElement;
    el.dataset.mode = account.on ? 'account' : 'incognito';
    color ? el.style.setProperty('--me', readable(color)) : el.style.removeProperty('--me');
  }, [account.on, color]);
  return <>
    {slim ? <button className="nav" data-tour="mode" onClick={() => setOpen(true)} title="Switch between incognito and logged in">{account.on ? account.profile ? <Avatar c={account.profile} s={22} /> : <UserRound size={18} /> : <HatGlasses size={18} />}{account.on ? 'Logged in' : 'Incognito'}</button>
      : <div className="mode" data-tour="mode" role="group" aria-label="Mode">
        <button aria-pressed={!account.on} disabled={busy} onClick={() => account.on && to('incognito')}><HatGlasses size={17} />Incognito</button>
        <button aria-pressed={account.on} disabled={busy} onClick={() => !account.on && to('account')}>{account.on && account.profile ? <Avatar c={account.profile} s={19} /> : <UserRound size={17} />}{account.on ? 'Logged in' : 'Log in'}</button>
      </div>}
    {open && <ModeSheet onClose={() => setOpen(false)} />}
  </>;
}

function ModeSheet({ onClose }) {
  const ref = useRef();
  useEffect(() => { ref.current.showModal(); }, []);
  return <dialog ref={ref} className="sheet modes-sheet" aria-label="Choose a mode" onClose={onClose} onKeyDown={(e) => e.stopPropagation()} onClick={(e) => e.target === ref.current && ref.current.close()}>
    <div className="row"><h2 className="grow">How do you want to watch?</h2><button className="icon ghost" aria-label="Close" onClick={() => ref.current.close()}><X size={18} /></button></div>
    <Modes onDone={() => ref.current?.close()} /></dialog>;
}

const Points = ({ list, not = [] }) => <ul>{list.map((t) => <li key={t}><Check size={16} /><span>{t}</span></li>)}{not.map((t) => <li key={t} className="not"><X size={16} /><span>{t}</span></li>)}</ul>;

function Modes({ onDone }) {
  const { account } = useApp(), { to, busy } = useMode();
  const pick = async (m) => { if (await to(m)) onDone?.(); };
  return (
    <div className="modes">
      <section className="account"><UserRound size={34} strokeWidth={1.6} /><h2>Logged in</h2><p>Your Twitch, on your own home page.</p>
        <Points list={['Your streamers who are live come first', 'Talk in chat', 'With Turbo, almost no channel shows you ads']} />
        {account.on ? <strong className="now"><Check size={16} />You are using this now</strong> : <button className="primary" disabled={busy} onClick={() => pick('account')}>{account.hasLogin ? 'Use my account' : 'Log in to Twitch'}</button>}
        <p className="dim fine">You log in on Twitch's own page. The app never sees your password.</p></section>
      <section className="incognito"><HatGlasses size={34} strokeWidth={1.6} /><h2>Incognito</h2><p>Watch and clip without an account.</p>
        <Points list={["Your Twitch account isn't used, even if you logged in before", 'Clipping and downloads work the same']} not={['No chatting', 'None of your subs or Turbo']} />
        {account.mode === 'incognito' ? <strong className="now"><Check size={16} />You are using this now</strong> : <button disabled={busy} onClick={() => pick('incognito')}>Go incognito</button>}
        <p className="dim fine">Twitch can still see your internet address and what gets watched from it. Clips you save stay in your Library.</p></section>
    </div>
  );
}

// Fills the window until someone picks. App shows it while account.mode is empty.
export function ModeChoice() {
  return <div className="choose"><div><h1>How do you want to watch?</h1><p className="dim">You can switch at any time, at the top left.</p><Modes /></div></div>;
}

// ---------- home, logged in ----------

export function TurboTip() {
  const { account, settings, setSettings } = useApp();
  if (!settings.turboTip || !account.on || account.turbo !== false) return null;
  return <aside className="turbo"><div className="grow"><h3>Get the most out of this app with Turbo</h3><p>Log in with an account that has Twitch Turbo and almost every channel plays with no ads at all. A sub removes ads only where that streamer turned it on.</p></div>
    <div className="row"><button onClick={() => call('openExternal', TURBO)}>See Turbo on Twitch</button><button className="ghost" onClick={() => setSettings({ turboTip: false })}>Don't show again</button></div></aside>;
}

const SORT = {
  viewers: (a, b) => b.live.viewers - a.live.viewers,
  new: (a, b) => Date.parse(b.live.startedAt) - Date.parse(a.live.startedAt),
  name: (a, b) => a.name.localeCompare(b.name),
};
const recentFirst = (a, b) => new Date(b.lastStreamAt || 0) - new Date(a.lastStreamAt || 0);

// On a very wide window the big picture would grow taller than the page, so other live streams stand next to it instead.
const WIDTHS = [[2200, 8], [1700, 6]].map(([px, n]) => [window.matchMedia(`(min-width: ${px}px)`), n]);
const roomFor = () => WIDTHS.find(([m]) => m.matches)?.[1] || 0;
// How many fit there: 8, 6 or none.
export function useWide() {
  const [n, set] = useState(roomFor);
  useEffect(() => { const h = () => set(roomFor()); h(); for (const [m] of WIDTHS) m.addEventListener('change', h); return () => { for (const [m] of WIDTHS) m.removeEventListener('change', h); }; }, []);
  return n;
}
// How many of the biggest streams open the page when nobody you follow is live.
export const leadCount = (list, wide) => Math.min(list?.length || 0, 1 + wide);

export function LiveWall({ list, more = 12 }) {
  const [all, setAll] = useState(false), shown = all ? list : list.slice(0, more);
  const missed = useMissed(), some = missed.list.length > 0, [first, ...rest] = shown, room = useWide(), wide = room > 0 && rest.length > 1, beside = wide ? room : some ? 0 : 2;
  return <><div className={`wall ${some || rest.length ? '' : 'alone'} ${wide ? `wide ${some ? 'some' : ''}` : ''}`}><LeadCard key={first.login} c={first} />{wide && <div className="next-to" data-n={Math.min(rest.length, beside)}>{rest.slice(0, beside).map((c) => <LiveCard key={c.login} c={c} />)}</div>}{some ? <Missed got={missed} /> : !wide && rest.length > 0 && <div className="beside">{rest.slice(0, beside).map((c) => <LiveCard key={c.login} c={c} />)}</div>}</div>
    {rest.length > beside && <div className="grid wide">{rest.slice(beside).map((c) => <LiveCard key={c.login} c={c} />)}</div>}
    {list.length > shown.length && <button className="fit" onClick={() => setAll(true)}>Show all {list.length} live</button>}</>;
}

function Offline({ list, title }) {
  const { go } = useApp(), [all, setAll] = useState(false), shown = all ? list : list.slice(0, 12);
  return <section><h2>{title}</h2>
    <div className="offline">{shown.map((c) => <button key={c.login} onClick={() => go({ view: 'channel', login: c.login })}><Avatar c={c} s={36} /><span className="grow"><strong>{c.name}</strong><span className="dim">{c.lastStreamAt ? `Streamed ${ago(c.lastStreamAt)}` : 'See past streams'}</span></span></button>)}</div>
    {list.length > shown.length && <button className="fit" onClick={() => setAll(true)}>Show all {list.length}</button>}</section>;
}

function Recent() {
  const { go, channels, account } = useApp();
  const list = account.recent.map((l) => channels.find((c) => c.login === l)).filter(Boolean);
  if (!list.length) return null;
  return <section><h2>Watched lately</h2><div className="recent">{list.map((c) => <button key={c.login} className={c.live ? 'live' : ''} onClick={() => go(c.live ? { view: 'watch', login: c.login } : { view: 'channel', login: c.login })}><Avatar c={c} s={56} /><strong>{c.name}</strong><span className={c.live ? 'live-word' : 'dim'}>{c.live ? 'Live' : 'Offline'}</span></button>)}</div></section>;
}

function Games({ onGame }) {
  const { account } = useApp(), g = useLoad(() => call('accountGames'), [account.profile?.id]);
  if (!g.data?.length) return null;
  return <section><h2>Categories you follow</h2><div className="games">{g.data.map((x) => <button key={x.name} onClick={() => onGame(x.name)}><span className="box" style={x.art ? { backgroundImage: `url("${x.art}")` } : undefined} /><strong>{x.title}</strong><span className="dim num">{count(x.viewers)} watching</span></button>)}</div></section>;
}

function Videos() {
  const { go, account } = useApp(), v = useLoad(() => call('accountVideos'), [account.profile?.id]);
  if (!v.data?.length) return null;
  return <section><h2>New past streams from people you follow</h2><div className="grid wide">{v.data.map((x) => (
    <article key={x.id} className="live-card"><button className="stream" aria-label={`Watch ${x.title}`} onClick={() => go({ view: 'vod', id: x.id, at: 0 })}><span className="shot" style={x.preview ? { backgroundImage: `url("${x.preview}")` } : undefined}><span className="num dur">{time(x.duration)}</span></span></button>
      <div><button className="plain name" onClick={() => go({ view: 'channel', login: x.login })}>{x.name}</button><p className="two">{x.title}</p><p className="dim">{date(Date.parse(x.publishedAt))}{x.game && `, ${x.game}`}</p></div></article>))}</div></section>;
}

function Customize({ onClose }) {
  const { settings, setSettings } = useApp(), first = pref('homeFirst'), rows = pref('homeHidden'), sort = pref('liveSort'), hidden = settings.homeHidden;
  const Pick = ({ p }) => <label className="field"><span>{p.name}</span><select value={settings[p.id]} onChange={(e) => setSettings({ [p.id]: e.target.value })}>{p.options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>;
  return <section className="customize"><div className="row"><h2 className="grow">Make this page yours</h2><button className="icon ghost" aria-label="Close" onClick={onClose}><X size={18} /></button></div>
    <div className="row wrap parts-on">{rows.options.map(([v, l]) => <label key={v} className="check"><input type="checkbox" checked={!hidden.includes(v)} onChange={(e) => setSettings({ homeHidden: e.target.checked ? hidden.filter((x) => x !== v) : [...hidden, v] })} />{l}</label>)}</div>
    <Pick p={first} /><Pick p={sort} />
    <label className="check"><input type="checkbox" checked={settings.accountColor} onChange={(e) => setSettings({ accountColor: e.target.checked })} />{pref('accountColor').name}</label></section>;
}

// popular: the "Biggest on Twitch" section, drawn by Home. onGame opens a category in it.
export function AccountHome({ popular, onGame }) {
  const { account, settings } = useApp(), { live, off } = useFollows(), [edit, setEdit] = useState(false);
  const me = account.profile, subs = new Set(account.subs), by = SORT[settings.liveSort] || SORT.viewers;
  const sorted = [...live].sort((a, b) => (settings.liveSort === 'subs' ? subs.has(b.login) - subs.has(a.login) : 0) || by(a, b));
  const total = live.length + off.length;
  const parts = {
    live: sorted.length > 0 ? <section><h2>Live now</h2><LiveWall list={sorted} /></section> : !account.loading && total > 0 ? <Empty title="Nobody you follow is live">Watch one of their past streams, or see who is live below.</Empty> : null,
    recent: <Recent />, games: <Games onGame={onGame} />, videos: <Videos />,
    offline: off.length > 0 && <Offline title="Not live" list={[...off].sort(recentFirst)} />,
    popular,
  };
  const order = ['live', 'recent', 'games', 'videos', 'offline', 'popular'], show = [settings.homeFirst, ...order.filter((k) => k !== settings.homeFirst)].filter((k) => !settings.homeHidden.includes(k));
  const failed = account.problems.find((p) => p.startsWith('follows: '))?.slice(9), some = account.follows.length > 0;
  const summary = account.loading && !some ? 'Getting your streamers from Twitch' : total ? `${live.length} of ${total} streamers you follow ${live.length === 1 ? 'is' : 'are'} live`
    : some ? 'Looking up who is live' : me && !failed ? 'You are not following anyone yet' : ''; // only when Twitch really said so
  return <>
    <header className="me">{me && <Avatar c={me} s={64} />}<div className="grow"><h1>{me?.name || 'Your Twitch'}</h1>
      <p>{summary}{account.turbo && <span className="has-turbo">Turbo is on</span>}</p></div>
      <button aria-expanded={edit} onClick={() => setEdit(!edit)}><SlidersHorizontal size={16} />Customize</button></header>
    {edit && <Customize onClose={() => setEdit(false)} />}
    {!me && !account.loading && <Empty title="Couldn't reach your Twitch account">It tries again by itself in a minute. Watching and clipping still work. <button onClick={() => call('accountRefresh')}>Try now</button></Empty>}
    {me && failed && <Empty title={some ? "Couldn't load everyone you follow" : "Couldn't load who you follow"}>Twitch didn't send {some ? 'the whole' : 'the'} list ({failed.replace(/\.$/, '')}). The app tries again by itself in a few minutes. <button onClick={() => call('accountRefresh')}>Try again</button></Empty>}
    <TurboTip />
    {show.map((k) => <Part key={k}>{parts[k]}</Part>)}
  </>;
}
const Part = ({ children }) => children || null;

// ---------- home, incognito ----------

// top: the biggest streams, for when nobody in the list is live.
export function IncognitoHome({ popular, top }) {
  const { account } = useApp(), { to, busy } = useMode(), { live, off } = useFollows(), wide = useWide();
  return <>
    <header className="me hidden"><HatGlasses size={20} /><div className="grow"><h1>You're incognito</h1><p>{account.expired ? 'Twitch signed you out, so your account is not being used. Log in again to get your streamers back.' : 'No Twitch account is being used. Log in to see your own streamers here instead.'}</p></div>
      <button className="ghost" disabled={busy} onClick={() => to('account')}><ArrowLeftRight size={16} />{account.hasLogin ? 'Use my account' : 'Log in to Twitch'}</button></header>
    {!live.length && top?.length > 0 && <LiveWall list={top.slice(0, leadCount(top, wide))} />}
    {live.length > 0 && <section aria-label="Live now, from your list in this app"><LiveWall list={[...live].sort(SORT.viewers)} /></section>}
    {popular}
    {off.length > 0 && <Offline title="Not live, from your list in this app" list={[...off].sort(recentFirst)} />}
  </>;
}

// ---------- chat ----------

// Shown where Twitch's own chat box would be.
export function LogInToChat() {
  const { account } = useApp(), { to, busy } = useMode();
  return <div className="join"><HatGlasses size={30} strokeWidth={1.6} /><h3>Chatting needs your account</h3><p className="dim">You are incognito, so you can read chat but not write in it.</p><button className="primary" disabled={busy} onClick={() => to('account')}>{account.hasLogin ? 'Use my account' : 'Log in to Twitch'}</button></div>;
}

// ---------- Settings ----------

export function AccountSettings() {
  const { account, setAccount, setSignedIn, toast } = useApp(), { to, busy } = useMode();
  const act = (fn) => async () => { try { await fn(); } catch (e) { toast({ text: e.message, bad: true }); } };
  const out = act(async () => { await call('signOut'); const a = await call('account'); setAccount(a); setSignedIn(a.on); toast({ text: 'Signed out. Your login is gone from this computer.' }); });
  return <div className="account-set">
    <Modes />
    {account.on && <p>Logged in as <strong>{account.profile?.name || 'your account'}</strong>{account.turbo === true && ', with Turbo'}{account.turbo === false && ', without Turbo'}. {account.follows.length > 0 && `Subscribed to ${account.subs.length} of the ${account.follows.length} channels you follow.`}</p>}
    <div className="row wrap">
      {account.on && <button onClick={act(async () => { const n = await call('importFollows'); toast({ text: n ? `Copied ${n} streamers. They show up in incognito too now.` : 'They are all in your list already' }); })}>Copy my follows to incognito</button>}
      {account.recent.length > 0 && <button onClick={act(() => call('forgetRecent'))}>Clear channels I watched</button>}
      {account.hasLogin && <button className="danger" disabled={busy} onClick={out}>Sign out of Twitch</button>}
    </div></div>;
}
