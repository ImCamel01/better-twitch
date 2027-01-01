// The five tools of the app: Twitch, Kick (Beta), Library, Editor and Auto Clipper. The start screen, the switcher in the top
// bar, and Kick's browse screen.
import { useState } from 'react';
import { Clapperboard, Library, Radio, WandSparkles } from 'lucide-react';
import { Empty, More, call, useApp, useEvent, useLoad, usePages } from './lib.jsx';
import { LiveCard } from './home.jsx';
import { LiveWall, leadCount, useFollows, useWide } from './account.jsx';
import './spaces.css';

const KickMark = ({ size }) => <b className="kick-mark" aria-hidden="true" style={{ width: size, fontSize: size }}>K</b>;

export const SPACES = [
  { id: 'twitch', name: 'Twitch', short: 'Twitch', icon: Radio, what: 'Watch Twitch live, rewind, and clip anything that happens.', can: ['Live streams and past streams', 'Moment finder picks the best parts'] },
  { id: 'kick', name: 'Kick', short: 'Kick', beta: true, icon: KickMark, what: 'Watch Kick live, rewind, and clip anything that happens.', can: ['Moment finder and past streams', 'No Kick log in yet'] },
  { id: 'library', name: 'Library', short: 'Library', icon: Library, what: 'Every clip you saved, sorted by streamer and stream.' },
  { id: 'editor', name: 'Editor', short: 'Editor', icon: Clapperboard, what: 'Your projects. Cut, caption and finish a video yourself.' },
  { id: 'auto', name: 'Auto Clipper', short: 'Auto Clipper', icon: WandSparkles, what: 'Give it a video and get the best parts back as clips.' },
];

const Beta = () => <span className="beta">Beta</span>;

export function StartScreen() {
  const { openSpace, setSettings } = useApp();
  const [always, setAlways] = useState(false);
  const pick = (id) => { if (always) setSettings({ startApp: id }); openSpace(id); };
  return (
    <div className="start">
      <div className="inner">
        <h1>What are you doing today?</h1>
        <div className="cards">{SPACES.map(({ id, name, icon: I, what, can, beta }) => (
          <button key={id} className={`space-card ${id}`} data-space={id} onClick={() => pick(id)}>
            <I size={26} />
            <strong>{name}{beta && <Beta />}</strong>
            <span>{what}</span>
            {can && <ul>{can.map((t) => <li key={t}>{t}</li>)}</ul>}
          </button>))}</div>
        <label className="check"><input type="checkbox" checked={always} onChange={(e) => setAlways(e.target.checked)} />Always open the one I pick, and don't ask again</label>
        <p className="dim">You can switch any time, at the top left.</p>
      </div>
    </div>
  );
}

// In the bar at the top of the window, on every page.
export function SpaceSwitch() {
  const { space, openSpace, downloads } = useApp(), [cutting, setCutting] = useState(0);
  useEvent('auto', ({ jobs }) => setCutting(jobs.filter((j) => !['done', 'failed', 'stopped'].includes(j.state)).length));
  const busy = { library: [downloads.filter((d) => ['queued', 'running'].includes(d.state)).length, 'downloading'], auto: [cutting, 'being cut'] };
  return (
    <div className="spaces" role="group" aria-label="Part of the app" data-tour="spaces">
      {SPACES.map(({ id, name, short, icon: I, beta }) => <button key={id} data-space={id} aria-pressed={space === id} title={beta ? `${name} (beta)` : name} onClick={() => openSpace(id)}><I size={16} /><span>{short}</span>{busy[id]?.[0] > 0 && space !== id && <b className="busy num" title={`${busy[id][0]} ${busy[id][1]}`}>{busy[id][0]}</b>}</button>)}
    </div>
  );
}

export function KickHome() {
  const { go } = useApp(), { mine } = useFollows();
  const top = usePages((page) => call('kickTop', page), []), wide = useWide();
  const live = mine.filter((c) => c.live).sort((a, b) => b.live.viewers - a.live.viewers), led = live.length ? 0 : leadCount(top.list, wide);
  return (
    <div className="page">
      <header className="me hidden"><KickMark size={18} /><h1>Kick <Beta /></h1><p>Click a stream to watch and clip it, or search any channel at the top left. Kick is new here, so some things may break.</p></header>
      {live.length > 0 ? <section aria-label="Your Kick streamers, live now"><LiveWall list={live} /></section> : led > 0 && <LiveWall list={top.list.slice(0, led)} />}
      <section><h2>Biggest on Kick right now</h2>
        {top.error && !top.list ? <Empty title="Couldn't load Kick">{top.error} <button onClick={top.reload}>Try again</button></Empty>
          : !top.list ? <p className="dim">Loading</p>
          : !top.list.length ? <Empty title="Kick sent nobody">Search for a streamer at the top left.</Empty>
          : <div className="grid wide">{top.list.slice(led).map((c) => <LiveCard key={c.login} c={c} />)}</div>}
        <More of={top} button="Show more streams" />
      </section>
    </div>
  );
}

export function KickSearch({ q }) {
  const { go } = useApp();
  const r = useLoad(() => call('kickSearch', q), [q]);
  return (
    <div className="page"><h2>Kick channels matching "{q}"</h2>
      {r.error && <Empty title="Search didn't work">{r.error} <button onClick={r.reload}>Try again</button></Empty>}
      {r.data?.length === 0 && <Empty title="No channel by that name">Check the spelling and search again.</Empty>}
      <div className="people">{r.data?.map((c) => <div key={c.login}><button onClick={() => go({ view: 'channel', login: c.login })}><span className="grow"><strong>{c.name}</strong><span className="dim">{c.isLive ? 'Live now' : 'Offline'}</span></span></button>
        {c.isLive && <button onClick={() => go({ view: 'watch', login: c.login })}>Watch</button>}</div>)}</div>
    </div>
  );
}
