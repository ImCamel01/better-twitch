import { memo, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { call, clockTime, time, useApp, useEvent } from './lib.jsx';
import { LogInToChat } from './account.jsx';

const COLORS = ['#ff8a7a', '#7fc8a9', '#ff9f5a', '#8fb4ff', '#d9a0e8', '#7fd1d8', '#e8c07a'];
const colorOf = (m) => {
  if (!m.color) return COLORS[[...(m.name || '')].reduce((a, c) => a + c.charCodeAt(0), 0) % COLORS.length];
  // Lift very dark name colours so they stay readable.
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(m.color.slice(i, i + 2), 16));
  return r * 0.3 + g * 0.59 + b * 0.11 < 95 ? `color-mix(in oklab, ${m.color} 45%, white)` : m.color;
};

export const Message = memo(function Message({ m, emotes = {}, at, plain }) {
  const own = Object.fromEntries((m.emotes || []).map((e) => [e.name, e.url || `https://static-cdn.jtvnw.net/emoticons/v2/${e.id}/default/dark/2.0`]));
  return (
    <p className={`msg ${m.deleted ? 'deleted' : ''} ${m.system ? 'system' : ''}`}>
      {at && <time className="num dim">{at} </time>}
      {m.system && <em>{m.system} </em>}
      {(m.text || !m.system) && <><b style={{ color: colorOf(m) }}>{m.name}</b>{': '}
        {m.text.split(' ').map((w, i) => {
          const src = plain ? null : Object.hasOwn(own, w) ? own[w] : Object.hasOwn(emotes, w) ? emotes[w] : null;
          return src ? <span key={i}><img src={src} alt={w} title={w} loading="lazy" /> </span> : <span key={i} className={w[0] === '@' ? 'at' : ''}>{w} </span>;
        })}</>}
    </p>
  );
});

// The message list. Scrolling up holds it still so you can read, or click a message to go to that moment.
function Lines({ messages, emotes, onPick, label, empty }) {
  const { settings } = useApp(), list = useRef(), [held, setHeld] = useState(null);
  const shown = held || messages;
  useLayoutEffect(() => { if (!held && list.current) list.current.scrollTop = list.current.scrollHeight; }, [shown, held]);
  const scroll = (e) => {
    const t = e.currentTarget, end = t.scrollHeight - t.scrollTop - t.clientHeight < 40;
    if (end && held) setHeld(null); else if (!end && !held) setHeld(messages);
  };
  const pick = (e) => {
    const row = e.target.closest('[data-i]');
    if (row && !String(getSelection())) { setHeld(null); onPick(shown[row.dataset.i]); }
  };
  return <>
    <div className="msgs" ref={list} onScroll={scroll} onClick={onPick && pick}>
      {shown.map((m, i) => <div key={m.n} data-i={i} className={onPick ? 'go' : ''} title={onPick ? `Go to ${label(m)}` : undefined}><Message m={m} emotes={emotes} at={settings.chatTimes ? (m.ts ? clockTime(m.ts) : time(m.t)) : undefined} plain={!settings.chatPictures} /></div>)}
      {!shown.length && <p className="note">{empty}</p>}
    </div>
    {held && <button className="more" onClick={() => setHeld(null)}>Chat paused. Jump to newest</button>}
  </>;
}

// cutoff: when rewound, chat rewinds with the video.
export function Chat({ channel, initial, cutoff, onPick, label }) {
  const [mode, setMode] = useState('read'), { account } = useApp();
  const [live, setLive] = useState(initial.messages), [emotes, setEmotes] = useState(initial.emotes);
  const [past, setPast] = useState(null);
  const queue = useRef([]);

  useEvent('chat', (d) => { if (d.channel === channel) queue.current.push(d.message); });
  useEvent('emotes', (d) => { if (d.channel === channel) setEmotes(d.emotes); });
  useEvent('chat-clear', (d) => { if (d.channel === channel) setLive((l) => l.map((m) => (!d.login || m.login === d.login ? { ...m, deleted: true } : m))); });
  useEffect(() => {
    const t = setInterval(() => {
      if (!queue.current.length) return;
      const add = queue.current.splice(0);
      setLive((l) => [...l, ...add].slice(-250));
    }, 200);
    return () => clearInterval(t);
  }, []);

  const second = cutoff ? Math.floor(cutoff / 1000) : null;
  useEffect(() => {
    if (!second) return setPast(null);
    let on = true;
    call('chatAt', channel, second * 1000).then((m) => on && setPast(m)).catch(() => {});
    return () => { on = false; };
  }, [second, channel]);

  return (
    <aside className="chat">
      {channel.startsWith('kick~') ? <h3 className="replay">Kick chat (read only)</h3> : <header className="seg">
        <button aria-pressed={mode === 'read'} onClick={() => setMode('read')}>Chat</button>
        <button aria-pressed={mode === 'talk'} onClick={() => setMode('talk')}>Join in</button>
      </header>}
      {mode === 'talk'
        ? !account.on ? <LogInToChat /> : <webview src={`https://www.twitch.tv/popout/${channel}/chat?popout=&darkpopout`} partition="persist:twitch" />
        : <>
          {past && <div className="note">Showing chat from the moment you're watching</div>}
          <Lines key={past ? 'past' : 'live'} messages={past || live} emotes={emotes} onPick={onPick} label={label} empty="Waiting for chat" />
        </>}
    </aside>
  );
}

// Chat replay for a past stream. at: seconds into the video.
export function Replay({ id, at, onPick, onNone }) {
  const [data, setData] = useState({ messages: [], emotes: {} }), [state, setState] = useState('loading');
  const second = Math.max(0, Math.floor(at));
  const want = useRef(second), kick = useRef();
  want.current = second;
  // The engine keeps chat loaded around the playhead; this redraws with whatever it has so far.
  useEffect(() => {
    let on = true, busy = false, shown = '';
    setState('loading'); setData({ messages: [], emotes: {} });
    const load = async () => {
      if (busy) return;
      busy = true;
      try {
        const r = await call('vodChat', id, want.current);
        if (on && r) {
          const list = r.messages.slice(-150), sig = [list[0]?.n, list.at(-1)?.n, list.length, Object.keys(r.emotes).length].join();
          if (sig !== shown) { shown = sig; setData({ messages: list, emotes: r.emotes }); }
          setState(r.none ? 'none' : r.ready ? 'ready' : r.failed ? 'failed' : 'loading');
          if (r.none) { clearInterval(timer); onNone?.(); }
        }
      } catch { if (on) setState('failed'); }
      busy = false;
    };
    const timer = setInterval(load, 500);
    kick.current = load;
    return () => { on = false; clearInterval(timer); };
  }, [id]);
  useEffect(() => { kick.current(); }, [second, id]);
  return (
    <aside className="chat">
      <h3 className="replay">Chat replay</h3>
      <Lines messages={data.messages} emotes={data.emotes} onPick={(m) => onPick(m.t)} label={(m) => time(m.t)}
        empty={{ loading: 'Loading chat', none: 'Twitch has no chat replay for this stream.', failed: "Chat replay didn't load. It tries again as you watch." }[state] || 'Nobody was talking here'} />
    </aside>
  );
}
