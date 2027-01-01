// Auto Clipper, step 1: which videos to cut up. From the Library, or from anywhere on this computer.
import { useEffect, useRef, useState } from 'react';
import { ArrowRight, Check, FolderOpen, Link2, Monitor, Plus, Search, TriangleAlert, X } from 'lucide-react';
import { call, date, time, useApp, useEvent } from './lib.jsx';
import { DownloadDialog, YoutubeNote, startYoutube } from './home.jsx';
import { isOwn, siteOf } from '../main/library-query.js';

const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
const FROM = [['all', 'All', () => true], ['twitch', 'Twitch', (c) => siteOf(c) === 'twitch'], ['kick', 'Kick', (c) => siteOf(c) === 'kick'], ['youtube', 'YouTube', (c) => siteOf(c) === 'youtube'], ['downloads', 'Downloads', (c) => ['twitch', 'kick', 'youtube'].includes(c.source)], ['own', 'My computer', isOwn]];
const PAGE = 60;
const coming = []; // downloads started from a pasted link here, picked on their own once they are in

export function Pick({ picked, setPicked, runs, onNext, onSkip, blocked }) {
  const { base, toast, downloads } = useApp(), [clips, setClips] = useState(null), [q, setQ] = useState(''), [from, setFrom] = useState('all'), [room, setRoom] = useState(PAGE);
  const [over, setOver] = useState(false), [adding, setAdding] = useState(0), [bad, setBad] = useState([]), [link, setLink] = useState(''), [ask, setAsk] = useState(null), [looking, setLooking] = useState(false);
  const load = () => call('clipList', { q, status: 'active' }).then(setClips, (e) => toast({ text: e.message, bad: true }));
  useEffect(() => { const t = setTimeout(load, q ? 150 : 0); return () => clearTimeout(t); }, [q]);
  useEffect(() => { setRoom(PAGE); }, [q, from]);
  useEvent('library', load);

  const take = (list) => setPicked((was) => [...was, ...list.filter((c) => !was.some((x) => x.id === c.id))]);
  const bring = async (n, work) => {
    setBad([]); setAdding((x) => x + n);
    try { const r = await work(); if (r.clips.length) { setQ(''); setFrom('all'); take(r.clips); } setBad(r.bad); } catch (e) { setBad([e.message]); }
    setAdding((x) => x - n);
  };
  const choose = () => bring(1, () => call('importPick'));

  const paste = async () => {
    setBad([]); setLooking(true);
    try {
      const r = await call('open', link);
      if (r.kind === 'clip') coming.push(await call('download', { url: r.url }));
      else if (r.kind === 'vod') setAsk({ ...await call('linkInfo', link), at: r.at });
      else if (r.kind === 'video') { const i = await startYoutube(r, (id) => coming.push(id)); if (i) setAsk({ ...i, at: r.at }); }
      else throw new Error('Paste a link to a past stream or a clip on Twitch or Kick, or to a YouTube video.');
      setLink('');
    } catch (e) { setBad([e.message]); }
    setLooking(false);
  };
  const fetching = downloads.filter((d) => coming.includes(d.id));
  useEffect(() => {
    for (const d of fetching) {
      if (['queued', 'running'].includes(d.state)) continue;
      coming.splice(coming.indexOf(d.id), 1);
      if (d.state === 'failed') setBad([d.error || 'The download stopped.']);
      else if (d.clipId) call('clipGet', d.clipId).then((c) => { if (c) { const { chat, ...lean } = c; take([lean]); } }, () => {});
      else if (d.state === 'done' && d.file) bring(1, () => call('clipImport', [d.file]));
    }
  }, [downloads]);

  // Files can be dropped anywhere on this page.
  const drop = useRef(); drop.current = (files) => { if (files.length) bring(files.length, () => call('clipImport', files.map((f) => window.app.pathOf(f)))); };
  useEffect(() => {
    const has = (e) => [...(e.dataTransfer?.types || [])].includes('Files') && !document.querySelector('dialog[open]');
    const on = (e) => { if (has(e)) { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; setOver(true); } };
    const off = (e) => { if (!e.relatedTarget) setOver(false); };
    const down = (e) => { if (has(e)) { e.preventDefault(); drop.current([...e.dataTransfer.files]); } setOver(false); };
    const all = [['dragenter', on], ['dragover', on], ['dragleave', off], ['drop', down]];
    all.forEach(([t, f]) => window.addEventListener(t, f));
    return () => all.forEach(([t, f]) => window.removeEventListener(t, f));
  }, []);

  const shown = (clips || []).filter(FROM.find(([k]) => k === from)[2]), tabs = FROM.filter(([k, , is]) => k === 'all' || k === from || (clips || []).some(is));
  const toggle = (c) => { if (picked.some((x) => x.id === c.id)) setPicked(picked.filter((x) => x.id !== c.id)); else if (c.gone) toast({ text: c.gone, bad: true }); else take([c]); };
  return <>
    <div className="auto-scroll">
      <div className="auto-title"><h1>What should Harvest auto clip?</h1></div>
      <section className="auto-new-box" data-busy={adding > 0 || undefined}>
        <div className="auto-fan" aria-hidden="true">{[1, 0, 2].map((n) => { const c = (clips || [])[n]; return <i key={n} style={c && { backgroundImage: `url(${base}/thumb/${c.id})` }} />; })}</div>
        <div><h2>New auto clips</h2><p>Drop a video here, paste a Twitch, Kick or YouTube link, or pick from your Library below.</p>
          <form className="row" onSubmit={(e) => { e.preventDefault(); if (link.trim()) paste(); }}><label className="search"><Link2 size={16} /><input value={link} onChange={(e) => setLink(e.target.value)} placeholder="Paste a link" aria-label="Paste a link" /></label>{link.trim() && <button className="primary" disabled={looking}>{looking ? 'Looking it up' : 'Get it'}</button>}
            <button type="button" className="auto-drop" onClick={choose} disabled={adding > 0}>{adding > 0 ? <><i className="auto-spin" />Adding your {adding > 1 ? 'videos' : 'video'}</> : <><FolderOpen size={16} />Choose a file</>}</button></form>
          <YoutubeNote link={link} />
          {fetching.map((d) => <p key={d.id} className="auto-coming" role="status"><i className="auto-spin" /><span className="cut">{d.title && !/^https?:/.test(d.title) ? d.title : 'Your link'}</span><span className="num">{d.state === 'running' && d.percent > 0 ? `${Math.round(d.percent)}%` : 'getting ready'}</span></p>)}</div>
      </section>
      <div className="auto-title auto-from"><h2>From your Library</h2>
        {tabs.length > 2 && <div className="cats" role="group" aria-label="Where clips are from">{tabs.map(([k, l]) => <button key={k} aria-pressed={from === k} onClick={() => setFrom(k)}>{l}</button>)}</div>}
        <span className="grow" /><label className="search"><Search size={16} /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search your Library" aria-label="Search your Library" /></label></div>
      {bad.length > 0 && <div className="auto-problem" role="alert"><TriangleAlert size={18} /><div className="grow">{bad.map((t, i) => <p key={i}>{t}</p>)}</div><button className="icon ghost" aria-label="Close this message" onClick={() => setBad([])}><X size={16} /></button></div>}
      <div className="auto-grid">
        {shown.slice(0, room).map((c) => { const on = picked.some((x) => x.id === c.id), n = runs.get(c.id) || 0; return <button key={c.id} className="auto-clip" data-id={c.id} data-gone={!!c.gone} aria-pressed={on} title={c.gone || c.title} onClick={() => toggle(c)}>
          <span className="shot" style={{ backgroundImage: `url(${base}/thumb/${c.id})` }}><span className="num dur">{time(c.duration)}</span>{on && <b><Check size={17} strokeWidth={3} /></b>}</span>
          <strong>{c.title}</strong><span className="dim">{c.gone ? <em>File not found. Click to see why</em> : <>{isOwn(c) && <Monitor size={13} aria-label="From your computer" />}{[date(c.created_at), n > 0 && (n === 1 ? 'cut once before' : `cut ${n} times before`)].filter(Boolean).join(', ')}</>}</span></button>; })}
      </div>
      {clips && !shown.length && <p className="dim">{q ? `Nothing in your Library matches "${q}".` : 'Your Library is empty. Drop a video in the box above, or clip something from a stream.'}</p>}
      {shown.length > room && <button className="auto-more" onClick={() => setRoom(room + PAGE)}>Show more clips</button>}
    </div>
    <footer className="auto-bar">
      {picked.length > 0 && <span className="shot" style={{ backgroundImage: `url(${base}/thumb/${picked[0].id})` }} />}
      <div className="grow auto-count" title={picked.map((c) => c.title).join('\n')}>{picked.length ? <><strong>{plural(picked.length, 'video')} picked <button className="plain" onClick={() => setPicked([])}>Clear</button></strong><span className="dim">{blocked || (picked.length > 1 ? 'Each one is cut on its own.' : 'Pick more if you want. Each one is cut on its own.')}</span></> : <><strong>Nothing picked yet</strong><span className="dim">Click one above, or drop in a video, to go on.</span></>}</div>
      <button className="ghost auto-go" disabled={!picked.length || !!blocked} title="Uses the options from last time" onClick={onSkip}>Skip options, make clips now</button>
      <button className="primary auto-go" disabled={!picked.length} onClick={onNext}>Next: choose the look<ArrowRight size={18} /></button>
    </footer>
    {ask && <DownloadDialog item={ask} onClose={() => setAsk(null)} onJob={(id) => coming.push(id)} />}
    {over && <div className="auto-over" aria-hidden="true"><div><Plus size={40} /><strong>Drop to add</strong><span>Your files stay where they are</span></div></div>}
  </>;
}
