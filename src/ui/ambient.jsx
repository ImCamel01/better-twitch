// The soft wash of color behind the window. A page names the picture it should come from with useTint(url); the last page to
// ask wins, and it fades out when nobody asks. The switch is "Soft color behind the window" in Settings.
import { useEffect, useRef, useState } from 'react';

const wants = [], hear = new Set();
const tell = () => hear.forEach((f) => f(wants.at(-1)?.url || null));

export function useTint(url) {
  useEffect(() => {
    if (!url) return;
    const w = { url };
    wants.push(w); tell();
    return () => { wants.splice(wants.indexOf(w), 1); tell(); };
  }, [url]);
}

export function Ambient() {
  const [two, setTwo] = useState([null, null]), front = useRef(0), [on, setOn] = useState(null);
  useEffect(() => {
    let now = null;
    const show = (url) => {
      if (url === now) return;
      now = url;
      if (!url) return setOn(null);
      // Load it first, so the old color never fades into an empty one.
      const img = new Image();
      img.onload = () => { if (now !== url) return; front.current = 1 - front.current; setTwo((t) => t.map((x, i) => (i === front.current ? url : x))); setOn(front.current); };
      img.src = url;
    };
    hear.add(show); show(wants.at(-1)?.url || null);
    return () => hear.delete(show);
  }, []);
  return <div className="ambient" aria-hidden="true">{two.map((u, i) => <i key={i} className={on === i ? 'on' : ''} style={u ? { backgroundImage: `url("${u}")` } : undefined} />)}</div>;
}
