// The line under the video that says how far back you can go on this channel, and what an ad can do to a clip.
import { useEffect, useState } from 'react';
import { CircleDot, History, Lock, Radio } from 'lucide-react';
import { call, time, useApp } from './lib.jsx';
import './past-stream.css';

const Strip = ({ kind, icon: Icon, title, children, action }) => <div className={`reach ${kind}`} role="note"><Icon size={16} /><p><b>{title}</b> <span>{children}</span></p>{action}</div>;

// start: the oldest moment still in the recording. from: when the stream began. Both are clock times in ms.
export function PastStream({ channel, live, start, from, pinned }) {
  const { account, go } = useApp(), [past, setPast] = useState(null), kick = channel.startsWith('kick~');
  useEffect(() => {
    if (!live) return;
    let on = true;
    setPast(null);
    // A stream that only just started can take a few minutes to get its past stream, so keep asking.
    const ask = () => call('pastStream', channel).then((p) => on && setPast((old) => (p.state === 'unknown' && old ? old : p))).catch(() => {});
    ask();
    const t = setInterval(ask, 60000);
    return () => { on = false; clearInterval(t); };
  }, [channel, live, account.on]);
  if (!live || !past || !start) return null;

  if (past.state === 'open') return <Strip kind="open" icon={History} title="Past stream is public." action={<button onClick={() => go({ view: 'vod', id: past.id, at: 0 })}><History size={15} />Watch from the start</button>}>
    You can go back to the start of this stream and clip any of it.</Strip>;

  const reach = `You can only go back to where this recording starts${from && start > from ? ` (${time((start - from) / 1000)} into the stream)` : ''}.`;
  // What an ad does to a clip today: it's never in it, and the stream it covered is missing.
  const ads = kick ? '' : ' Clips will be missing any part an ad covered.';
  const title = { subs: 'Past stream is for subscribers only.', off: "Past stream isn't public.", refused: "Twitch won't open the past stream.", later: "Past stream isn't up until they go offline." }[past.state] || "Couldn't check for a past stream.";
  return <Strip kind="shut" icon={Lock} title={title} action={!pinned && <button onClick={() => call('pin', channel, true)} title="Records this channel from the moment it goes live, as long as the app is open"><CircleDot size={15} />Always record</button>}>
    {reach}{ads}{past.state === 'subs' && !account.on && ' Subscribed? Log in to open it.'}</Strip>;
}

// The way back, on a past stream that's still being made.
export const StillLive = ({ login }) => { const { go } = useApp(); return <Strip kind="open" icon={Radio} title="This stream is still live." action={<button onClick={() => go({ view: 'watch', login })}><Radio size={15} />Go to live</button>}>You're watching it from the past stream.</Strip>; };
