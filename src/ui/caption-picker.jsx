// The caption picker in the app's own pages. What it looks like is caption-grid.js; the user's presets and favorites come from here.
import { useEffect, useRef } from 'react';
import '@fontsource-variable/montserrat/wght.css';
import './shorts.css';
import './caption-fonts.css';
import { captionGrid } from './caption-grid.js';
import { call, useApp } from './lib.jsx';

// The first words said in a clip that fit a preview, from its word list.
export const sampleWords = (words) => (words || []).slice(0, 4).map((w) => w.w).filter(Boolean);

export function CaptionPicker(props) {
  const { settings, toast } = useApp(), host = useRef(), grid = useRef(), bad = (e) => toast({ text: e.message, bad: true });
  const o = {
    ...props, mine: settings.captionPresets || [], favs: settings.captionFavs || [],
    save: (name, look) => call('captionPreset', null, { name, look }).then(() => toast({ text: `Saved "${name}". It is in every caption picker now.` }), bad),
    drop: (id) => { if (window.confirm('Delete this caption preset? Videos made with it stay as they are.')) call('captionPreset', id, null).catch(bad); },
    fav: (id, on) => call('captionFav', id, on).catch(bad),
  };
  useEffect(() => { grid.current = captionGrid(host.current, o); return () => grid.current.destroy(); }, []);
  useEffect(() => { grid.current?.update(o); });
  return <div ref={host} className="caption-picker" />;
}
