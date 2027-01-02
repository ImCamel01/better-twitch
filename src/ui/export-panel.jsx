// Export, in the Clip Editor: what you get and where it goes, then how far it is, then the finished video.
import { useEffect, useRef, useState } from 'react';
import { ExternalLink, FolderOpen, Library, Share, X } from 'lucide-react';
import { call, clockTime, date, size, time, useApp } from './lib.jsx';
import { Place } from './place.jsx';

const SHOW = window.app.platform === 'darwin' ? 'Show in Finder' : 'Show in folder';
export const exportWord = (x) => (x.state === 'making' ? `Exporting ${x.percent}%` : x.state === 'finishing' ? 'Finishing' : 'Exporting');
const soon = (s) => (s < 50 ? 'Less than a minute left' : `About ${Math.round(s / 60) || 1} min left`);
const even = (n) => Math.round(n / 2) * 2;
const when = (ms) => (new Date(ms).toDateString() === new Date().toDateString() ? `today at ${clockTime(ms)}` : `${date(ms)} at ${clockTime(ms)}`);

// exporting: the export going on or just over, of any project. thinking: something is still changing this one.
export function ExportPanel({ project, exporting, thinking, onStart, onAgain, onCapCut, onClose }) {
  const { settings, setSettings, base, go, toast } = useApp(), [info, setInfo] = useState(null), [stopping, setStopping] = useState(false), box = useRef();
  const mine = exporting?.id === project ? exporting : null, state = mine?.state, going = ['starting', 'making', 'finishing'].includes(state);
  const other = exporting && !mine && ['starting', 'making', 'finishing'].includes(exporting.state);
  useEffect(() => { box.current.focus(); }, []);
  useEffect(() => { if (!going) { setStopping(false); call('clipEditorExportInfo', project).then(setInfo, (e) => toast({ text: e.message, bad: true })); } }, [project, going]);
  const show = (id) => call('reveal', id).catch((e) => toast({ text: e.message, bad: true }));

  const full = info?.full, small = full && Math.min(...full), dims = (to) => { const k = to === 'source' ? 1 : Number(to) / small; return `${even(full[0] * k)} × ${even(full[1] * k)}`; };
  // Full size is the project's own. The others only where they make it something else, or where that is what is set.
  const sizes = full ? ['source', '1080', '720'].filter((v) => v === 'source' || v === settings.editorSize || Number(v) < small) : [];
  const rates = info ? [0, 60, 30].filter((v) => v === 0 || v === settings.editorFps || v < info.fps) : [];
  const folder = info?.folder.split(/[\\/]/).filter(Boolean), from = Math.max(folder?.lastIndexOf('Harvest') ?? -1, folder?.lastIndexOf('Better Twitch') ?? -1);

  return <section ref={box} className="ce-out" role="dialog" aria-label="Export" tabIndex={-1} onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); onClose(); } }}>
    <header><h2>{going ? 'Exporting your video' : state === 'done' ? 'Your video is ready' : 'Export'}</h2><button onClick={onClose} aria-label="Close" title={going ? 'Close. It keeps exporting' : 'Close'}><X size={17} /></button></header>
    {going ? <div className="ce-out-body" role="status">
      <span className="out-far num">{state === 'making' ? `${mine.percent}%` : state === 'finishing' ? 'Finishing' : 'Getting ready'}</span>
      <progress max={100} value={state === 'starting' ? undefined : mine.percent} aria-label="Export progress" />
      <p>{state === 'making' && mine.left != null ? `${soon(mine.left)}. ` : ''}You can go to other pages while it exports. Wait with changes to this project until it's done.</p>
      {state !== 'finishing' && <button disabled={stopping} onClick={() => { setStopping(true); call('clipEditorExportStop').then((ok) => { if (!ok) setStopping(false); }, () => setStopping(false)); }}>{stopping ? 'Stopping' : 'Stop export'}</button>}
    </div> : state === 'done' ? <div className="ce-out-body">
      <video src={`${base}/clip/${mine.clip.id}`} controls preload="metadata" onLoadedMetadata={(e) => { e.target.volume = settings.volume; e.target.muted = settings.muted; }} />
      <div><strong className="out-name">{mine.clip.title}</strong><p className="num">{time(mine.clip.duration)} · {mine.clip.width} × {mine.clip.height} · {size(mine.clip.size)}</p><Place file={mine.clip.file} /></div>
      {mine.notes?.length > 0 && <p className="bad" role="alert">{mine.notes.join(' ')} Look at it before you post it.</p>}
      <button className="primary ce-save out-go" onClick={() => show(mine.clip.id)}><FolderOpen size={16} />{SHOW}</button>
      <div className="out-also"><button onClick={() => go({ view: 'library', clip: mine.clip.id })}><Library size={15} />Open in Library</button>{onCapCut && <button onClick={() => onCapCut(mine.clip.id)}><ExternalLink size={15} />Send to CapCut</button>}</div>
      <button onClick={onAgain}>Export again</button>
    </div> : <div className="ce-out-body">
      {state === 'failed' && <p className="bad" role="alert">That didn't work. {mine.error}</p>}
      {state === 'stopped' && <p role="status">Export stopped. Nothing was saved.</p>}
      {info && <>
        <div><strong className="out-name">{info.title}</strong><p>MP4 video{full ? `, ${full[0] > full[1] ? 'wide' : full[0] < full[1] ? 'vertical' : 'square'}` : ''}</p></div>
        {sizes.length > 0 && <label>Size<select value={settings.editorSize} onChange={(e) => setSettings({ editorSize: e.target.value })}>{sizes.map((v) => <option key={v} value={v}>{dims(v)}{v === 'source' ? ' (full size)' : ''}</option>)}</select></label>}
        <label>Frame rate<select value={settings.editorFps} onChange={(e) => setSettings({ editorFps: Number(e.target.value) })}>{rates.map((v) => <option key={v} value={v}>{v || info.fps} fps{v ? '' : ' (same as your clip)'}</option>)}</select></label>
        <div className="out-where">Goes to your Library, and to this folder<span title={info.folder}>{folder.slice(from < 0 ? -3 : from).join(' / ')}</span></div>
        {other && <p role="status">“{exporting.name}” is still exporting{exporting.state === 'making' ? `, ${exporting.percent}%` : ''}. One video at a time.</p>}
        <button className="primary ce-save out-go" disabled={other || thinking} onClick={onStart}><Share size={16} />{thinking ? 'Waiting for your last change' : 'Export video'}</button>
        {info.last && <div className="out-last"><p>Last exported {when(info.last.created_at)}. A new export doesn't replace it.</p><button onClick={() => show(info.last.id)}><FolderOpen size={15} />{SHOW}</button></div>}
      </>}
    </div>}
  </section>;
}
