// Every shortcut on the watch screen: what it does, its usual key, and the ones a person has changed.
import { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import { call, useApp } from './lib.jsx';

// id: [group, what it does, usual key]
export const ACTIONS = {
  clip: ['Clip', 'Clip the last stretch, then trim it', 'c'],
  clipNow: ['Clip', 'Save the last stretch straight away', 'shift+c'],
  len0: ['Clip', 'Save the 1st length', '1'], len1: ['Clip', 'Save the 2nd length', '2'], len2: ['Clip', 'Save the 3rd length', '3'],
  len3: ['Clip', 'Save the 4th length', '4'], len4: ['Clip', 'Save the 5th length', '5'], len5: ['Clip', 'Save the 6th length', '6'],
  in: ['Clip', 'Start the cut here', 'i'], out: ['Clip', 'End the cut here', 'o'],
  mark: ['Clip', 'Mark this moment for later', 'm'], still: ['Clip', 'Save this frame as a picture', 's'],
  replay: ['Clip', 'Instant replay', 'r'],
  save: ['While trimming', 'Save the clip', 'enter'], queue: ['While trimming', 'Keep it for later', 'q'], preview: ['While trimming', 'Play the cut on repeat', 'p'],
  capcut: ['While trimming', 'Save and send to CapCut', 'x'], vertical: ['While trimming', 'Save and make it vertical', 'v'], cancel: ['While trimming', 'Close the trimmer', 'escape'],
  play: ['Play', 'Play or pause', 'space'], live: ['Play', 'Jump to live', 'n'],
  back5: ['Play', 'Short skip back', 'arrowleft'], ahead5: ['Play', 'Short skip forward', 'arrowright'],
  back1: ['Play', 'Back 1 second', 'shift+arrowleft'], ahead1: ['Play', 'Forward 1 second', 'shift+arrowright'],
  back10: ['Play', 'Long skip back', 'j'], ahead10: ['Play', 'Long skip forward', 'l'],
  frameBack: ['Play', 'One frame back', ','], frameAhead: ['Play', 'One frame forward', '.'],
  prev: ['Play', 'Previous moment', '['], next: ['Play', 'Next moment', ']'],
  louder: ['Play', 'Volume up', 'arrowup'], quieter: ['Play', 'Volume down', 'arrowdown'],
  chat: ['Screen', 'Show or hide chat', 't'], full: ['Screen', 'Full screen', 'f'], rows: ['Screen', 'Show or hide the activity rows', 'a'], help: ['Screen', 'Show every shortcut', '?'],
};

export const keyOf = (id, custom) => custom?.[id] ?? ACTIONS[id][2];
const NAMES = { ' ': 'space', esc: 'escape' };
export function pressed(e) {
  const k = NAMES[e.key.toLowerCase()] || e.key.toLowerCase();
  // Shift already changes symbols and digits into another key, so it only counts with letters and named keys.
  return e.shiftKey && (k.length > 1 || /[a-z]/.test(k)) ? `shift+${k}` : k;
}
export function actionFor(e, custom) { const k = pressed(e); return Object.keys(ACTIONS).find((id) => keyOf(id, custom) === k); }
const PRETTY = { space: 'Space', enter: 'Enter', escape: 'Esc', arrowleft: '←', arrowright: '→', arrowup: '↑', arrowdown: '↓' };
export const pretty = (k) => (k || 'none').split('+').map((p) => PRETTY[p] || (p === 'shift' ? 'Shift' : p.length === 1 ? p.toUpperCase() : p)).join(' ');

export function Key({ id }) { const { settings } = useApp(); return <kbd>{pretty(keyOf(id, settings.keys))}</kbd>; }

const GROUPS = [...new Set(Object.values(ACTIONS).map((a) => a[0]))];
export function KeyHelp({ onClose }) {
  const { settings, go } = useApp();
  useEffect(() => { const h = (e) => { e.stopPropagation(); e.preventDefault(); onClose(); }; window.addEventListener('keydown', h, true); return () => window.removeEventListener('keydown', h, true); }, []);
  return (
    <div className="helpkeys" role="dialog" aria-label="Keyboard shortcuts" onClick={onClose}>
      <div onClick={(e) => e.stopPropagation()}>
        <header><h2>Keyboard shortcuts</h2><button onClick={() => go({ view: 'settings' })}>Change them in Settings</button><button className="icon ghost" onClick={onClose} aria-label="Close"><X size={18} /></button></header>
        <div className="cols">{GROUPS.map((g) => <section key={g}><h3>{g}</h3>{Object.entries(ACTIONS).filter(([, a]) => a[0] === g).map(([id, a]) => <p key={id}><span>{id.startsWith('len') && settings.clipLengths[+id[3]] ? `Save the last ${settings.clipLengths[+id[3]]} seconds` : a[1]}</span><kbd>{pretty(keyOf(id, settings.keys))}</kbd></p>)}</section>)}</div>
      </div>
    </div>
  );
}

// Electron's names for the few keys that differ from the browser's.
const outside = (e) => {
  const m = [e.metaKey && 'Command', e.ctrlKey && 'Control', e.altKey && 'Alt', e.shiftKey && 'Shift'].filter(Boolean);
  const k = /^Key[A-Z]$/.test(e.code) ? e.code[3] : /^Digit\d$/.test(e.code) ? e.code[5] : /^F\d+$/.test(e.code) ? e.code : null;
  return k && (m.some((x) => x !== 'Shift') || /^F\d/.test(k)) ? [...m, k].join('+') : null;
};

export function KeySettings() {
  const { settings, setSettings, toast } = useApp();
  const [wait, setWait] = useState(null);
  useEffect(() => {
    if (!wait) return;
    const h = (e) => {
      if (['Shift', 'Control', 'Alt', 'Meta'].includes(e.key)) return;
      e.preventDefault(); e.stopPropagation();
      if (wait === 'global') {
        const k = outside(e);
        if (e.key === 'Escape') setWait(null);
        else if (!k) toast({ text: 'Hold Command, Control or Option with a letter or number, or use an F key.', bad: true });
        else { setWait(null); call('globalClip', k).catch((err) => toast({ text: err.message, bad: true })); }
        return;
      }
      const k = pressed(e);
      setWait(null);
      if (k === 'escape' && wait !== 'cancel') return;
      const clash = Object.keys(ACTIONS).find((id) => id !== wait && keyOf(id, settings.keys) === k);
      // Taking a key from another shortcut leaves that one without a key, and says so.
      setSettings({ keys: { ...settings.keys, [wait]: k, ...(clash && { [clash]: '' }) } });
      if (clash) toast({ text: `"${ACTIONS[clash][1]}" had that key and has none now.` });
    };
    window.addEventListener('keydown', h, true);
    return () => window.removeEventListener('keydown', h, true);
  }, [wait, settings.keys]);
  const changed = Object.keys(settings.keys || {}).length > 0;
  return <>
    <section><h2>Clip key that works anywhere</h2>
      <p className="dim">Saves the last {settings.quickSeconds} seconds of the stream you're watching while another program is in front, such as a game or your editor.</p>
      <div className="row"><button className={wait === 'global' ? 'on' : ''} onClick={() => setWait('global')}>{wait === 'global' ? 'Press the keys' : settings.globalClip ? settings.globalClip.replace(/\+/g, ' ') : 'Pick a key'}</button>{settings.globalClip && <button className="ghost" onClick={() => call('globalClip', '')}>Turn off</button>}</div></section>
    <section><h2>Shortcuts while watching</h2><p className="dim">Click a key to change it.{changed && <> <button className="plain strong" onClick={() => setSettings({ keys: {} })}>Put them all back</button></>}</p>
      {GROUPS.map((g) => <div key={g} className="keygroup"><h3>{g}</h3><dl className="keys">{Object.entries(ACTIONS).filter(([, a]) => a[0] === g).map(([id, a]) => (
        <div key={id}><dt><button className={`keycap ${wait === id ? 'on' : ''}`} aria-label={`Change the key for: ${a[1]}`} onClick={() => setWait(id)}>{wait === id ? 'Press a key' : pretty(keyOf(id, settings.keys))}</button></dt><dd>{id.startsWith('len') && settings.clipLengths[+id[3]] ? `Save the last ${settings.clipLengths[+id[3]]} seconds` : a[1]}</dd></div>))}</dl></div>)}
    </section>
  </>;
}
