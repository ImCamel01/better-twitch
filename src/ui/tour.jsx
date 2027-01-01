// Walkthroughs: point at the real thing on screen, one step at a time. Each runs once, and Settings can bring them back.
import { useCallback, useEffect, useState } from 'react';
import { useApp } from './lib.jsx';

// [what to point at, title, one or two plain sentences]. Steps whose target isn't on screen are skipped.
const TOURS = {
  app: [
    [null, 'Welcome to Harvest', 'Watch any stream, clip any moment, and keep every clip in one place. This takes half a minute.'],
    ['.rail .search', 'Find a streamer', 'Type a name, or paste any Twitch link: a channel, a past stream or a clip.'],
    ['[data-tour="mode"]', 'Incognito or logged in', 'Logged in shows your own streamers and lets you chat. Incognito watches without your Twitch account. Switch here whenever you like.'],
    ['[data-tour="nav-home"]', 'Browse', 'See who is live. Click a stream to watch it. The app records while you watch, so you can always go back and clip.'],
    ['[data-tour="nav-radar"]', 'Moment finder', 'Add the streamers you want it for. It watches them and saves a video whenever something clip-worthy happens. It is off until you add one.'],
    ['[data-tour="spaces"]', 'Five tools', 'Twitch and Kick are for watching and clipping. Your clips land in the Library. The Editor is where you finish a video yourself, and the Auto Clipper cuts clips for you.'],
    ['.rail .list', 'Your streamers', 'Channels you follow show up here, live ones on top. A red dot means it is being recorded right now.'],
  ],
  watch: [
    ['[data-tour="clip"]', 'Something just happened? Press this', 'It grabs the last stretch and opens the trimmer, so you can set the exact start and end.'],
    ['[data-tour="lengths"]', 'No time to trim?', 'One press saves the last 15, 30 or 60 seconds and you keep watching.'],
    ['[data-tour="hand"]', 'Or do it by hand', 'Press start when it begins and end when it is over.'],
    ['.bench', 'See where chat went off', 'The tall red parts are the biggest reactions of the stream. Click one to jump there, or drag across it to clip it.'],
    ['[data-tour="moments"]', 'Moments picked for you', 'Turn on Moment finder for a streamer and the best parts land here, each with a picture.'],
    ['[data-tour="clips"]', 'What viewers clipped', 'Every clip people made of this stream. Watch, trim or save them from here.'],
    ['[data-tour="mine"]', 'Your clips', 'What you clipped from this stream. Drag one straight into your editor, or make it vertical.'],
    ['.controls', 'Player controls', 'Go back, speed up, change quality, hide chat. "Shortcuts" shows the key for everything.'],
  ],
  trim: [
    ['[data-tour="trim"]', 'Drag the gold ends', 'Start is where the clip begins, End is where it stops. The rows show the picture, the sound and how fast chat was going.'],
    ['.saves', 'Then save it', 'It goes to your Library. You can also send it straight to an editor or make it vertical.'],
  ],
};

export function Tour({ name, ready = true }) {
  const { settings, setSettings } = useApp();
  const [i, setI] = useState(0), [box, setBox] = useState(null);
  const on = ready && !settings.toured.includes(name);
  const [steps, setSteps] = useState([]);
  // Wait for the screen to settle, then keep to the steps that have something to point at.
  useEffect(() => {
    if (!on) return setSteps([]);
    const t = setTimeout(() => { setI(0); setSteps(TOURS[name].filter(([sel]) => !sel || document.querySelector(sel))); }, 700);
    return () => clearTimeout(t);
  }, [on, name]);
  const step = on ? steps[Math.min(i, steps.length - 1)] : null;
  const done = useCallback(() => { setI(0); setSettings({ toured: [...new Set([...settings.toured, name])] }); }, [settings.toured, name]);
  useEffect(() => {
    if (!step) return;
    const place = () => { const r = step[0] && document.querySelector(step[0])?.getBoundingClientRect(); setBox(r ? { x: r.x - 6, y: r.y - 6, w: r.width + 12, h: r.height + 12 } : null); };
    place();
    const t = setInterval(place, 300);
    return () => clearInterval(t);
  }, [step?.[1]]);
  useEffect(() => {
    if (!step) return;
    const h = (e) => { if (e.key === 'Tab' || e.metaKey || e.ctrlKey) return; e.stopPropagation(); e.preventDefault(); if (e.key === 'Escape') done(); if (['Enter', 'ArrowRight', ' '].includes(e.key)) next(); if (e.key === 'ArrowLeft') setI((n) => Math.max(0, n - 1)); };
    window.addEventListener('keydown', h, true);
    return () => window.removeEventListener('keydown', h, true);
  });
  if (!step) return null;
  const last = i >= steps.length - 1, next = () => (last ? done() : setI(i + 1));
  const W = 330, H = 190, vw = innerWidth, vh = innerHeight;
  let pos = { left: (vw - W) / 2, top: (vh - H) / 2 };
  if (box) {
    // Beside the thing if there's room, otherwise above or below it.
    const y = Math.max(12, Math.min(box.y, vh - H - 12)), x = Math.max(12, Math.min(box.x, vw - W - 12));
    pos = box.x + box.w + W + 24 < vw ? { left: box.x + box.w + 12, top: y } : box.x > W + 24 ? { left: box.x - W - 12, top: y } : box.y > H + 24 ? { left: x, top: box.y - H - 12 } : { left: x, top: box.y + box.h + 12 };
  }
  return (
    <div className="tour" role="dialog" aria-label={step[1]}>
      {box ? <i style={{ left: box.x, top: box.y, width: box.w, height: box.h }} /> : <i className="none" />}
      <div style={{ ...pos, width: W }}><h2>{step[1]}</h2><p>{step[2]}</p>
        <footer><span className="dim num">{Math.min(i, steps.length - 1) + 1} of {steps.length}</span><span className="grow" />{!last && <button className="ghost" onClick={done}>Skip</button>}<button className="primary" autoFocus onClick={next}>{last ? 'Got it' : 'Next'}</button></footer></div>
    </div>
  );
}
