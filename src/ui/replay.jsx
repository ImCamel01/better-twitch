// Instant replay: a small second picture that loops the last few seconds while the stream carries on underneath.
import { useEffect, useRef, useState } from 'react';
import Hls from 'hls.js';
import { Scissors, X } from 'lucide-react';
import { useApp } from './lib.jsx';
import { placeOf, posOf } from './frames.js';

export function InstantReplay({ src, live, from, to, onClip, onClose }) {
  const video = useRef(), [rate, setRate] = useState(useApp().settings.replaySpeed), [at, setAt] = useState(0), [ready, setReady] = useState(false);
  useEffect(() => {
    const v = video.current, h = new Hls({ maxBufferLength: 20, backBufferLength: 30, liveSyncDuration: 4, liveMaxLatencyDuration: Infinity, startPosition: live ? 0 : from / 1000 });
    let id, set = false;
    h.on(Hls.Events.LEVEL_UPDATED, () => { if (set) return; set = true; v.currentTime = placeOf(h, from, live); v.play().catch(() => {}); });
    h.on(Hls.Events.ERROR, (_e, d) => { if (d.fatal) onClose(); });
    h.loadSource(src); h.attachMedia(v);
    const tick = () => {
      id = requestAnimationFrame(tick);
      const p = posOf(h, v, live);
      if (p == null || !set || v.seeking) return;
      setAt((p - from) / (to - from));
      if (p >= to - 40 || p < from - 1500 || v.ended) { v.currentTime = placeOf(h, from, live); v.play().catch(() => {}); }
    };
    id = requestAnimationFrame(tick);
    return () => { cancelAnimationFrame(id); h.destroy(); };
  }, [src, from, to]);
  useEffect(() => { video.current.playbackRate = rate; }, [rate, ready]);
  return (
    <div className="replaybox">
      <video ref={video} muted onPlaying={() => setReady(true)} />
      <i style={{ width: `${Math.min(1, Math.max(0, at)) * 100}%` }} />
      <div><b>Replay{live ? ', stream still live' : ''}</b><span className="grow" />{[0.25, 0.5, 1].map((r) => <button key={r} className="tiny" aria-pressed={rate === r} onClick={() => setRate(r)}>{r}x</button>)}
        <button className="tiny primary" onClick={() => onClip([from, to])}><Scissors size={13} />Clip this</button><button className="icon tiny" onClick={onClose} aria-label="Close replay"><X size={15} /></button></div>
    </div>
  );
}
