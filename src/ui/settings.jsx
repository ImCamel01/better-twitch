// The Settings page. It draws itself from the lists in src/main/prefs*.js, so a new setting needs a line there and nothing here.
// Sections that need more than a list get a component in EXTRA, shown above the section's settings.
import { useEffect, useRef, useState } from 'react';
import { FolderOpen, RotateCcw, Search } from 'lucide-react';
import prefs from '../main/prefs.js';
import naming from '../main/naming.js';
import { AccountSettings } from './account.jsx';
import './settings.css';
import { StyleList } from './auto.jsx';
import { AiAccounts, GptModels } from './ai.jsx';
import { call, useApp, useEvent } from './lib.jsx';
import { Brands } from './brands.jsx';
import { CaptionPicker } from './caption-picker.jsx';
import { AutoCaptions } from './auto-captions.jsx';
import { ACTIONS, KeySettings } from './keys.jsx';

const { PREFS, SECTIONS, check, same } = prefs;
const changed = (settings, list) => list.filter((p) => !same(settings[p.id], p.default));

// ---------- one setting ----------

// A box that keeps what's typed once you leave it or press Enter, brought into range by check().
function Box({ p, value, save, number, onType, ...rest }) {
  const [text, setText] = useState(String(value));
  useEffect(() => { setText(String(value)); onType?.(String(value)); }, [value]);
  const done = () => {
    const ok = check(p, number ? (text.trim() ? Number(text) : NaN) : text);
    if (ok === undefined) setText(String(value)); else { setText(String(ok)); onType?.(String(ok)); if (ok !== value) save(ok); }
  };
  return <input {...rest} type={number ? 'number' : 'text'} className={number ? 'num tight' : ''} value={text} onChange={(e) => { setText(e.target.value); onType?.(e.target.value); }} onBlur={done} onKeyDown={(e) => e.key === 'Enter' && e.target.blur()} />;
}

function Choice({ p, value, save }) {
  const listed = p.options.some(([o]) => o === value), [own, setOwn] = useState(!listed);
  useEffect(() => { if (!listed) setOwn(true); }, [value]);
  if (!p.other && p.options.length <= 4 && p.options.map((o) => o[1]).join('').length <= 36) {
    return <div className="seg" role="group" aria-label={p.name}>{p.options.map(([o, l]) => <button key={o} type="button" aria-pressed={o === value} onClick={() => save(o)}>{l}</button>)}</div>;
  }
  const mine = p.other && own;
  return <span className="row">
    <select aria-label={p.name} value={mine ? 'own' : String(p.options.findIndex(([o]) => o === value))} onChange={(e) => { if (e.target.value === 'own') setOwn(true); else { setOwn(false); save(p.options[e.target.value][0]); } }}>
      {p.options.map(([o, l], i) => <option key={i} value={i}>{l}</option>)}{p.other && <option value="own">My own amount</option>}</select>
    {mine && <><Box p={p} number value={value} save={save} min={p.other.min} max={p.other.max} aria-label={`${p.name}, my own amount`} /><span className="dim">{p.other.unit}</span></>}
  </span>;
}

function Words({ p, value, save }) {
  const { settings } = useApp(), box = useRef(), [typed, setTyped] = useState(value);
  return <div className="name-box" ref={box}>
    <Box p={p} value={value} save={save} onType={setTyped} aria-label={p.name} placeholder={p.placeholder} />
    {p.parts && <div className="chips">{p.parts.map((k) => <button key={k} type="button" onClick={() => save(check(p, `${typed.trim()} {${k}}`))}>Add {naming.PARTS[k]}</button>)}</div>}
    {p.example && <p className="dim">Looks like: <strong>{p.example(typed, settings)}</strong></p>}
  </div>;
}

const Numbers = ({ p, value, save }) => <span className="row wrap">{value.map((n, i) => <Box key={i} p={{ ...p, type: 'number' }} number value={n} min={p.min} max={p.max} save={(x) => save(value.map((v, k) => (k === i ? x : v)))} aria-label={`${p.name}, number ${i + 1}`} />)}</span>;

const Rows = ({ p, value, save }) => <div className="ticks">{p.options.map(([o, l]) => <label key={o} className="check"><input type="checkbox" checked={!value.includes(o)} onChange={(e) => save(e.target.checked ? value.filter((x) => x !== o) : [...value, o])} />{l}</label>)}</div>;

// The usual captions: the style and everything beside it, each its own setting.
const PARTS = { style: 'captionStyle', font: 'captionFont', text: 'captionText', color: 'captionColor', words: 'captionWords', size: 'captionSize', y: 'captionHeight' }, PERCENT = ['size', 'y'];
export function UsualCaptions() {
  const { settings, setSettings } = useApp(), [tried, setTried] = useState(null);
  const value = { ...Object.fromEntries(Object.entries(PARTS).map(([k, id]) => [k, PERCENT.includes(k) ? settings[id] / 100 : settings[id] || undefined])), ...tried };
  const set = (look) => { setTried(null); setSettings(Object.fromEntries(Object.entries(look).filter(([k]) => PARTS[k]).map(([k, v]) => [PARTS[k], PERCENT.includes(k) ? Math.round(v * 100) : v ?? '']))); };
  return <CaptionPicker value={value} pick={(_, look) => set(look)} change={(p, done) => (done ? set(p) : setTried(p))} />;
}

function Control({ p, value, save }) {
  if (p.captions) return p.id === 'captionStyle' ? <UsualCaptions /> : <AutoCaptions />;
  if (p.models) return <GptModels value={value} save={save} label={p.name} />;
  const props = { p, value, save };
  if (p.type === 'switch') return <input type="checkbox" role="switch" className="switch" aria-label={p.name} checked={value} onChange={(e) => save(e.target.checked)} />;
  if (p.type === 'choice') return <Choice {...props} />;
  if (p.type === 'number') return <span className="row"><Box {...props} number min={p.min} max={p.max} step={p.step} aria-label={p.name} />{(p.unit || p.zero) && <span className="dim">{value === 0 && p.zero ? p.zero : p.unit}</span>}</span>;
  return p.type === 'numbers' ? <Numbers {...props} /> : p.type === 'rows' ? <Rows {...props} /> : <Words {...props} />;
}

function Setting({ p }) {
  const { settings, setSettings } = useApp(), value = settings[p.id], save = (v) => setSettings({ [p.id]: v });
  return (
    <div className={`setting ${p.captions || (['text', 'rows', 'numbers'].includes(p.type) && !p.models) ? 'stacked' : ''}`} data-setting={p.id}>
      <div><h3>{p.name}{!same(value, p.default) && <button className="plain" onClick={() => save(p.default)} aria-label={`Reset: ${p.name}`}><RotateCcw size={12} />Reset</button>}</h3>{p.help && <p className="dim">{p.help}</p>}{p.each && <dl className="each">{p.options.map(([k, l]) => <div key={k} className={`${k === value ? 'on' : ''}${p.risky === k ? ' risky' : ''}`}><dt>{l}</dt><dd>{p.each[k]}</dd></div>)}</dl>}</div>
      <Control p={p} value={value} save={save} />
    </div>
  );
}

// ---------- parts of a section that aren't a plain list ----------

const SAVES = [['clip', '.mp4'], ['vertical', '.mp4'], ['twitchClip', '.mp4'], ['screenshot', '.png'], ['stream', '.mp4'], ['part', '.mp4', '1h00m00s to 1h10m00s']];
const Branch = ({ tree }) => <ul>{Object.entries(tree).map(([name, more]) => <li key={name} className={more ? 'folder' : ''}>{name}{more && <Branch tree={more} />}</li>)}</ul>;

function FolderSettings() {
  const { settings, toast } = useApp(), tree = {}, [place, setPlace] = useState('');
  useEffect(() => { call('projectsPlace').then(setPlace, () => {}); }, [settings.projectsDir, settings.clipsDir, settings.folderProject]);
  for (const [kind, ext, suffix] of SAVES) {
    const e = naming.EXAMPLE, facts = { ...e, channel: e.streamer, suffix, ...(['stream', 'part'].includes(kind) && { title: e.stream }) };
    let at = tree;
    for (const f of naming.folders(kind, facts, settings)) at = at[f] ||= {};
    at[naming.fileName(kind, facts, settings) + ext] = null;
  }
  if (!settings.projectsDir) tree[naming.folders('project', {}, settings)[0]] = { [naming.fileName('project', { title: 'Heist night best bits' }, settings)]: {} };
  const ask = (name, ...more) => call(name, ...more).catch((e) => toast({ text: e.message, bad: true }));
  return <>
    <div className="save-place"><h3>Everything is saved in</h3><p className="path">{settings.clipsDir}</p>
      <div className="row wrap"><button className="primary" onClick={() => ask('openClipsFolder')}><FolderOpen size={16} />Open folder</button><button onClick={() => ask('chooseClipsFolder')}>Save somewhere else</button></div>
      <p className="dim">Changes here are for new files. Ones you already have stay where they are, so your library and CapCut projects keep working.</p></div>
    <div className="save-place"><h3>Editor projects are kept in</h3><p className="path">{place}</p>
      <div className="row wrap"><button onClick={() => ask('openFolder', { kind: 'project' })}><FolderOpen size={16} />Open folder</button><button onClick={() => ask('chooseProjectsFolder')}>Keep them somewhere else</button>{settings.projectsDir && <button className="ghost" onClick={() => ask('chooseProjectsFolder', true)}>Back to the main folder</button>}</div>
      <p className="dim">One folder for each project. New ones go here, and the ones you have stay where they are and stay in the list.</p></div>
    <div className="tree"><h3>How it will look</h3><Branch tree={{ [settings.clipsDir.split(/[\\/]/).pop()]: tree }} /></div>
  </>;
}

const SIZES = 'bt.size.';
const sizes = () => Object.entries(localStorage).filter(([k]) => k.startsWith(SIZES));
function LayoutSettings() {
  const { toast } = useApp();
  return <div className="setting"><div><h3>Panel sizes</h3><p className="dim">Drag the line between two panels to make one bigger.</p></div>
    <button onClick={() => { for (const [k] of sizes()) localStorage.removeItem(k); toast({ text: 'Panels are back to their usual size' }); }}>Reset sizes</button></div>;
}

function Version() {
  const { toast } = useApp(), [u, setU] = useState(null);
  useEffect(() => { call('updateState').then(setU, () => {}); }, []);
  useEvent('update', setU);
  if (!u) return null;
  const check = () => call('updateCheck').then((s) => { setU(s); if (!s.found) toast({ text: 'You have the newest version' }); }, (e) => toast({ text: e.message, bad: true }));
  return <div className="setting"><div><h3>Version {u.current}</h3><p className="dim">{u.ready ? `Version ${u.found} is downloaded and ready.` : u.found ? `Version ${u.found} is out.` : 'Check whether a newer one is out.'}</p></div>
    {u.ready || u.found && !u.installs ? <button onClick={() => call('updateGet')}>{u.ready ? 'Restart to update' : 'Download update'}</button> : <button disabled={u.checking} onClick={check}>{u.checking ? 'Checking' : 'Check now'}</button>}</div>;
}

function AppSettings() {
  const { go, setSettings } = useApp(), reset = useReset();
  return <>
    <Version />
    <div className="setting"><div><h3>Show me around</h3><p className="dim">Points at each part of the app and says what it does.</p></div><button onClick={() => { setSettings({ toured: [] }); go({ view: 'home' }); }}>Start the walkthrough</button></div>
    <div className="setting"><div><h3>Start over with every setting</h3><p className="dim">Puts every setting and shortcut back to how it came. Your clips, folder, follows and sign-in stay.</p></div><button onClick={() => reset(PREFS, 'Every setting is', true)}>Reset everything</button></div>
  </>;
}

// component, then what a search should find it by: [name, more words]
const EXTRA = {
  'Twitch account': [AccountSettings, ['Sign in to Twitch', 'login log out follow import account incognito private mode turbo']],
  AI: [AiAccounts, ['Connect Claude', 'claude code plan anthropic ai auto clipper sign in connected login'], ['Connect GPT', 'chatgpt plan openai ai auto clipper sign in disconnect connected login account']],
  'Auto Clipper': [StyleList, ['Your styles', 'auto clipper preset presets saved named choices rename delete imitate copy']],
  Brands: [Brands, ['Your brands', 'brand kit logo watermark end card outro colors font caption look new brand']],
  Layout: [LayoutSettings, ['Panel sizes', 'resize width height reset']],
  'Files and folders': [FolderSettings, ['Where files are saved', 'folder location path drive move open clips directory editor projects']],
  Shortcuts: [KeySettings, ['Keyboard shortcuts', `keys hotkey keybind anywhere ${Object.values(ACTIONS).map((a) => a[1]).join(' ')}`]],
  'The app itself': [AppSettings, ['Show me around', 'tour walkthrough help tutorial'], ['Version', 'update upgrade new release check'], ['Start over with every setting', 'reset default everything']],
};

// ---------- the page ----------

// Puts settings back to how they came, with a way to change your mind.
function useReset() {
  const { settings, setSettings, toast } = useApp();
  return (list, what, all) => {
    const before = Object.fromEntries(list.map((p) => [p.id, settings[p.id]])), kept = sizes(), key = settings.globalClip;
    setSettings({ ...Object.fromEntries(list.map((p) => [p.id, p.default])), ...(all && { keys: {} }) });
    if (all) { kept.forEach(([k]) => localStorage.removeItem(k)); if (key) call('globalClip', ''); }
    toast({ text: `${what} back to how it came`, act: ['Undo', () => {
      setSettings({ ...before, ...(all && { keys: settings.keys }) });
      if (all) { kept.forEach(([k, v]) => localStorage.setItem(k, v)); if (key) call('globalClip', key).catch(() => {}); }
    }] });
  };
}

const FILLED = [...new Set([...SECTIONS, ...PREFS.map((p) => p.section)])].filter((s) => EXTRA[s] || PREFS.some((p) => p.section === s));

function Section({ name }) {
  const { settings } = useApp(), reset = useReset(), [more, setMore] = useState(false);
  const list = PREFS.filter((p) => p.section === name), shown = list.filter((p) => !p.when || p.when(settings)), deep = shown.filter((p) => p.advanced), Extra = EXTRA[name]?.[0];
  return <>
    <header><h2>{name}</h2>{changed(settings, list).length > 0 && <button className="ghost" onClick={() => reset(list, `${name} is`)}><RotateCcw size={14} />Reset this section</button>}</header>
    {Extra && <Extra />}
    {shown.filter((p) => !p.advanced).map((p) => <Setting key={p.id} p={p} />)}
    {deep.length > 0 && <button className="ghost deeper" aria-expanded={more} onClick={() => setMore(!more)}>{more ? 'Fewer options' : `More options (${deep.length})`}</button>}
    {more && deep.map((p) => <Setting key={p.id} p={p} />)}
  </>;
}

function Found({ q, open }) {
  const { settings } = useApp(), want = q.toLowerCase().split(/\s+/).filter(Boolean);
  const has = (...text) => { const t = text.flat(9).join(' ').toLowerCase(); return want.every((w) => t.includes(w)); };
  const groups = FILLED.map((s) => [s, (EXTRA[s] || []).slice(1).filter((x) => has(s, x)), PREFS.filter((p) => p.section === s && (!p.when || p.when(settings)) && has(s, p.name, p.help || '', p.words || '', p.options?.map((o) => o[1]) || []))]).filter(([, a, b]) => a.length || b.length);
  if (!groups.length) return <div className="empty"><h3>No setting for "{q}"</h3><p>Try another word, like chat, quality or folder.</p></div>;
  return groups.map(([s, extras, list]) => <section key={s}><h2>{s}</h2>
    {extras.map(([name]) => <div key={name} className="setting"><div><h3>{name}</h3></div><button onClick={() => open(s)}>Open {s}</button></div>)}
    {list.map((p) => <Setting key={p.id} p={p} />)}</section>);
}

// section: open on this one, for links from other screens: go({ view: 'settings', section: 'Downloads' })
export function SettingsPage({ section: asked }) {
  const section = asked === 'Claude plan' ? 'AI' : asked; // what it was called before
  const { settings } = useApp(), [at, setAt] = useState(FILLED.includes(section) ? section : FILLED[0]), [q, setQ] = useState(''), body = useRef();
  const open = (s) => { setQ(''); setAt(s); };
  useEffect(() => { body.current.scrollTop = 0; }, [at, q]);
  return (
    <div className="settings-page">
      <nav aria-label="Settings sections"><h1>Settings</h1>
        <div className="search"><Search size={16} /><input value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => e.key === 'Escape' && setQ('')} placeholder="Search settings" aria-label="Search settings" /></div>
        {FILLED.map((s) => { const n = changed(settings, PREFS.filter((p) => p.section === s)).length; return <button key={s} className="nav" aria-current={!q && s === at ? 'page' : undefined} onClick={() => open(s)}>{s}{n > 0 && <span className="num dim" title={`${n} changed by you`}>{n} changed</span>}</button>; })}
      </nav>
      <div className="settings-body" ref={body}><div>{q.trim() ? <Found q={q} open={open} /> : <Section key={at} name={at} />}</div></div>
    </div>
  );
}
