// The Editor's assistant: a running conversation that works on the project itself. What it does shows step by step while it
// works, and everything one answer changed goes back with one Undo.
import { useEffect, useRef, useState } from 'react';
import { ArrowUp, AtSign, Check, ChevronDown, Film, History, Image, Music, Paperclip, Plus, Scissors, Square, Undo2, X } from 'lucide-react';
import { call, useApp, useEvent } from './lib.jsx';

const CLAUDE = [['haiku', 'Claude Haiku'], ['sonnet', 'Claude Sonnet'], ['opus', 'Claude Opus']];
const IDEAS = ['Cut the dead air and add captions', 'Find the best 30 seconds', 'Make it vertical and keep me in frame', 'Bleep the swearing', 'Add sounds and zooms on loud parts'];
const begun = new Set();
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// Its words: paragraphs, lists, tables, bold, and links to web pages. A link into the project shows as its words.
const LINK = /(\[[^\]]+\]\(https:\/\/[^\s)]+\)|https:\/\/[^\s<>)\]|]+[^\s<>)\]|.,;:!?*])/;
const bold = (s, k) => s.split(/(`[^`]+`|(?<![\w*])\*\*(?=[^\s*])[^*]*[^\s*]\*\*(?!\*))/).map((x, i) => (i % 2 === 0 ? x : x[0] === '`' ? x.slice(1, -1) : <strong key={`${k}-${i}`}>{x.slice(2, -2)}</strong>));
const inline = (s) => s.replace(/\[([^\]]+)\]\((?!https:\/\/)[^)]*\)/g, '$1').split(LINK).map((x, i) => {
  if (i % 2 === 0) return bold(x, i);
  const m = /^\[([^\]]+)\]\((.+)\)$/.exec(x), url = m ? m[2] : x;
  return <button type="button" key={i} className="as-link" title={url} onClick={() => call('openExternal', url)}>{m ? m[1].replace(/\*\*/g, '') : url.replace(/^https:\/\/(www\.)?/, '')}</button>;
});
const cells = (line) => line.trim().replace(/^\||\|$/g, '').split('|').map((x) => x.trim());
function Said({ text }) {
  const blocks = [];
  for (const line of String(text || '').split('\n')) {
    if (/^\s*\|.*\|\s*$/.test(line)) { if (!/^[\s|:-]+$/.test(line)) { if (blocks.at(-1)?.rows) blocks.at(-1).rows.push(cells(line)); else blocks.push({ rows: [cells(line)] }); } continue; }
    const item = /^\s*(?:[-*•]|\d+[.)])\s+(.*)/.exec(line);
    if (item) { if (blocks.at(-1)?.list) blocks.at(-1).list.push(item[1]); else blocks.push({ list: [item[1]] }); } else if (line.trim()) blocks.push({ p: line.replace(/^#+\s*/, '') });
  }
  return blocks.map((b, i) => (b.rows ? <div className="as-table" key={i}><table><tbody>{b.rows.map((r, n) => <tr key={n}>{r.map((x, k) => (n ? <td key={k}>{inline(x)}</td> : <th key={k}>{inline(x)}</th>))}</tr>)}</tbody></table></div> : b.list ? <ul key={i}>{b.list.map((x, n) => <li key={n}>{inline(x)}</li>)}</ul> : <p key={i}>{inline(b.p)}</p>));
}

function Steps({ steps, live }) {
  return <ul className="as-steps">{steps.map((s, i) => <li key={i} className={live && s.state === 'now' ? 'now' : s.ok === false || s.state === 'failed' ? 'failed' : ''}>{live && s.state === 'now' ? <i className="as-spin" /> : s.ok === false || s.state === 'failed' ? <X size={14} /> : <Check size={14} />}<span>{s.text}</span></li>)}</ul>;
}

function Answer({ m, last, busy, onUndo, onPlan, onConnect }) {
  const [all, setAll] = useState(false), steps = m.steps || [];
  return <div className={`as-answer ${m.bad ? 'bad' : ''}`}>
    <Said text={m.text} />
    {m.connect && <button className="as-white" onClick={onConnect}>Connect it in Settings</button>}
    {m.plan && <><ul className="as-steps">{m.plan.map((x, n) => <li key={n}><span>{x}</span></li>)}</ul>{m.actions && <div className="as-row"><button className="as-white" disabled={busy} onClick={() => onPlan(true)}>Apply</button><button disabled={busy} onClick={() => onPlan(false)}>No thanks</button></div>}{m.dropped && <em>Not applied</em>}</>}
    {m.changes && !all && <Steps steps={m.changes.slice(0, 8).map((text) => ({ text }))} />}
    {all && <Steps steps={steps} />}
    {(m.changes || steps.length > 0) && <div className="as-row">
      {m.undone ? <em>Undone</em> : m.changes && last && <button disabled={busy} onClick={onUndo}><Undo2 size={14} />Undo this</button>}
      {steps.length > 0 && <button className="quiet" aria-expanded={all} onClick={() => setAll(!all)}>{all ? 'Hide steps' : 'Show steps'}</button>}
    </div>}
  </div>;
}

// What the person said, with what went along with it.
function You({ m }) {
  return <div className="as-you">{m.text && <p>{m.text}</p>}{(m.files?.length > 0 || m.about?.length > 0) && <div className="as-pills">
    {m.about?.map((x, i) => <span key={`a${i}`}><Scissors size={13} /><b>{x}</b></span>)}{m.files?.map((x, i) => <span key={i}><Paperclip size={13} /><b>{x}</b></span>)}</div>}</div>;
}

export function Assistant({ project, say, ask, onAsked, chat, setChat, ready, empty, busy, picked, onStatus, onChanged, onBusy }) {
  const { go, settings, setSettings } = useApp();
  const [text, setText] = useState(''), [files, setFiles] = useState([]), [turn, setTurn] = useState(null), [old, setOld] = useState(null), [media, setMedia] = useState([]), [at, setAt] = useState(null), [over, setOver] = useState(false);
  // What is picked on the timeline comes along once. After it was sent, or taken off, it is no longer shown until something else is picked.
  const [gone, setGone] = useState(null), pickedNow = JSON.stringify(picked);
  useEffect(() => { setGone((g) => (g && JSON.stringify(g.refs) === pickedNow ? g : null)); }, [pickedNow]);
  const end = useRef(), box = useRef(), here = useRef(project); here.current = project;
  const gpt = settings?.aiChat === 'gpt', [models, setModels] = useState([]);
  const refs = gone && same(gone.refs, picked) ? [] : picked, working = !!turn, last = chat.findLastIndex((m) => m.changes && !m.undone);

  useEffect(() => { setTurn(null); setFiles([]); setOld(null); if (ready) call('clipEditorChatNow', project).then((t) => { if (here.current === project) { setTurn(t); if (t) onBusy(); } }, () => {}); }, [project, ready]);
  useEffect(() => { call('aiStatus', 'gpt').then((s) => (s?.ready ? call('aiModels', 'gpt') : [])).then((m) => setModels(m || []), () => {}); }, []);
  useEffect(() => { end.current?.scrollIntoView({ block: 'end' }); }, [chat, turn]);
  useEffect(() => { const el = box.current; if (el) { el.style.height = 'auto'; el.style.height = `${Math.min(180, el.scrollHeight)}px`; } }, [text]);
  // An answer asked for before this page was left ends here too.
  const sending = useRef(false);
  useEvent('clip-editor', (d) => { if (d.id !== project) return; if (d.turn) setTurn(d.turn); else if (d.over && !sending.current) { setTurn(null); onChanged(); } });

  const send = async (words) => {
    const m = words.trim();
    if (!(m || files.length) || working || busy || !ready) return;
    const id = project, given = files, about = refs, still = !refs.length && gone?.sent ? picked : [];
    setText(''); setFiles([]); setAt(null); setOld(null); if (about.length) setGone({ refs: picked, sent: true }); onStatus(null); setTurn({ asked: m, files: given.map((f) => f.name), about: about.map((r) => [r.name, r.detail].filter(Boolean).join(', ')), text: '', steps: [] }); onBusy(); sending.current = true;
    const back = () => { setText(m); setFiles(given); if (about.length) setGone(null); }; // it never got there: nothing typed or added is lost
    try { const next = await call('clipEditorChat', id, m, { files: given, picked: about, still }); if (here.current === id) { setChat(next); if (next.at(-1)?.unsent) back(); } } catch (e) { if (here.current === id) { back(); onStatus({ text: e.message, bad: true }); } }
    sending.current = false;
    if (here.current === id) { setTurn(null); onChanged(); }
  };
  // The words a project was made from ("Or say what to make") are its first message. Once, also when this page is drawn again.
  useEffect(() => { if (ready && say && !chat.length && !begun.has(project)) { begun.add(project); send(say); } }, [project, ready, say]);
  // Asked for in another panel, such as Motion graphics.
  useEffect(() => { if (ready && ask) { onAsked(); send(ask); } }, [ready, ask]);
  const undo = async () => { try { setChat(await call('clipEditorUndoChat', project)); onStatus({ text: 'Undone.' }); onChanged(); } catch (e) { onStatus({ text: e.message, bad: true }); } };
  const plan = async (yes) => { try { setChat(await call('clipEditorPlan', project, yes)); onChanged(); } catch (e) { onStatus({ text: e.message, bad: true }); } };
  const bad = (e) => onStatus({ text: e.message, bad: true });
  const paste = (e) => {
    if (!e.clipboardData.files.length) return;
    e.preventDefault(); take(e.clipboardData.files);
  };
  // Files dropped or pasted. One that is a file on this computer goes by its place; a copied picture has none and goes whole.
  const take = (list) => {
    const all = [...list].map((f) => ({ f, path: window.app.pathOf(f) })), kept = all.filter((x) => x.path).map((x) => ({ name: x.f.name, path: x.path }));
    if (kept.length) setFiles((x) => [...x, ...kept.filter((k) => !x.some((y) => y.path === k.path))].slice(0, 10));
    for (const { f } of all.filter((x) => !x.path && x.f.type.startsWith('image/') && x.f.size < 2e7)) { const r = new FileReader(); r.onload = () => setFiles((x) => [...x, { name: f.name || 'picture.png', data: r.result }].slice(0, 10)); r.readAsDataURL(f); }
  };
  // "@" names something in the project.
  const typed = (el) => { setText(el.value); const m = /(?:^|\s)@([^\s@]*)$/.exec(el.value.slice(0, el.selectionStart)); if (m && !at) call('clipEditorMedia', project).then(setMedia, () => setMedia([])); setAt(m ? { from: el.selectionStart - m[1].length - 1, word: m[1].toLowerCase(), n: 0 } : null); };
  const named = at ? media.filter((x) => x.name.toLowerCase().includes(at.word)).slice(0, 8) : [];
  const name = (x) => { const next = `${text.slice(0, at.from)}@${x.name} ${text.slice(at.from + 1 + at.word.length).trimStart()}`; setText(next); setAt(null); box.current?.focus(); };
  const addFiles = () => call('clipEditorChatFiles').then((f) => setFiles((x) => [...x, ...f].slice(0, 10)), bad);
  const pickModel = (v) => { const [ai, ...m] = v.split(':'), id = m.join(':'); setSettings(ai === 'gpt' ? { aiChat: 'gpt', gptChatModel: id } : settings?.aiChat ? { aiChat: 'claude', editorChatModel: id } : { editorChatModel: id }); };

  return <section className="as" data-over={over} aria-label="Assistant" onDragOver={(e) => { if (ready && [...e.dataTransfer.types].includes('Files')) { e.preventDefault(); setOver(true); } }} onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setOver(false); }} onDrop={(e) => { if (!e.dataTransfer.files.length) return; e.preventDefault(); setOver(false); if (ready) take(e.dataTransfer.files); }}>
    {over && <div className="as-drop"><Paperclip size={18} />Drop to attach</div>}
    <div className="as-top">
      <button disabled={working || !chat.length} onClick={() => { setOld(null); call('clipEditorChatNew', project).then(setChat, bad); }}><Plus size={15} />New chat</button>
      <button aria-expanded={!!old} disabled={!ready} onClick={() => (old ? setOld(null) : call('clipEditorChats', project).then(setOld, bad))}><History size={15} />Earlier chats</button>
    </div>
    {old && <div className="as-old">{old.length ? old.map((c) => <button key={c.at} disabled={working} onClick={() => { setOld(null); call('clipEditorChatOpen', project, c.n).then(setChat, bad); }}><span>{c.title}</span><em>{new Date(c.at).toLocaleDateString([], { month: 'short', day: 'numeric' })}</em></button>) : <p>No earlier chats in this project.</p>}</div>}
    <div className="as-talk" aria-live="polite">
      {!chat.length && !turn && <div className="as-hello"><p>Say what you want done, in your own words. It works on the timeline while you watch, and one Undo takes its last answer back.</p>{IDEAS.map((c) => <button key={c} disabled={!ready || empty} onClick={() => send(c)}>{c}<ArrowUp size={14} /></button>)}</div>}
      {chat.map((m, i) => (m.role === 'you' ? <You key={i} m={m} /> : <Answer key={i} m={m} last={i === last} busy={working || busy} onUndo={undo} onPlan={plan} onConnect={() => go({ view: 'settings', section: settings?.aiChat ? 'AI' : 'Claude plan' })} />))}
      {turn && <><You m={{ ...turn, text: turn.asked }} /><div className="as-answer">{turn.steps.length > 0 && <Steps steps={turn.steps} live />}{turn.text ? <Said text={turn.text} /> : !turn.steps.some((s) => s.state === 'now') && <p className="as-think">Thinking</p>}</div></>}
      <div ref={end} />
    </div>
    {at && <div className="as-at" role="listbox" aria-label="In this project" onMouseDown={(e) => e.preventDefault()}><em><AtSign size={12} />In this project</em>
      {named.map((x, i) => { const I = { video: Film, sound: Music, picture: Image }[x.kind]; return <button type="button" role="option" aria-selected={i === at.n} key={x.name} onClick={() => name(x)}><I size={14} /><span>{x.name}</span></button>; })}
      {!named.length && <p>Nothing here by that name.</p>}
      <button type="button" onClick={() => { setText(text.slice(0, at.from) + text.slice(at.from + 1 + at.word.length)); setAt(null); addFiles(); }}><Paperclip size={14} /><span>Add a file from this computer</span></button></div>}
    <form className="as-ask" onSubmit={(e) => { e.preventDefault(); send(text); }}>
      <textarea ref={box} rows={1} value={text} aria-label="Say what to change" placeholder={working ? 'Working on it' : 'Say what to change'} maxLength={8000} disabled={!ready} onChange={(e) => typed(e.target)} onPaste={paste} onBlur={() => setAt(null)}
        onKeyDown={(e) => { if (at && e.key === 'Escape') { e.preventDefault(); setAt(null); return; } if (named.length && ['ArrowDown', 'ArrowUp'].includes(e.key)) { e.preventDefault(); setAt({ ...at, n: (at.n + (e.key === 'ArrowDown' ? 1 : named.length - 1)) % named.length }); return; } if (named.length && ['Enter', 'Tab'].includes(e.key)) { e.preventDefault(); name(named[at.n] || named[0]); return; } if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); send(text); } }} />
      {(refs.length > 0 || files.length > 0) && <div className="as-pills">
        {refs.map((r, i) => <span key={i} title="What you picked on the timeline"><Scissors size={13} /><b>{[r.name, r.detail].filter(Boolean).join(', ')}</b></span>)}
        {refs.length > 0 && <button type="button" aria-label="Leave out what is picked" title="Leave this out of the message" onClick={() => setGone({ refs: picked })}><X size={13} /></button>}
        {files.map((f, i) => <span key={`f${i}`}><Paperclip size={13} /><b>{f.name}</b><button type="button" aria-label={`Take off ${f.name}`} onClick={() => setFiles(files.filter((x) => x !== f))}><X size={12} /></button></span>)}
      </div>}
      <div className="as-bar">
        <button type="button" aria-label="Add files" title="Add pictures, sounds or videos. You can also drop them here." disabled={!ready} onClick={addFiles}><Plus size={16} /></button>
        <label className="as-model"><select aria-label="AI and model" value={gpt ? `gpt:${settings.gptChatModel || models[0]?.id || ''}` : `claude:${settings?.editorChatModel || 'sonnet'}`} onChange={(e) => pickModel(e.target.value)}>
          {CLAUDE.map(([id, n]) => <option key={id} value={`claude:${id}`}>{n}</option>)}{models.map((m) => <option key={m.id} value={`gpt:${m.id}`}>{m.name}</option>)}{gpt && !models.length && <option value={`gpt:${settings.gptChatModel || ''}`}>GPT</option>}
        </select><ChevronDown size={14} /></label>
        <span className="sp" />
        {working ? <button type="button" className="as-go" aria-label="Stop" title="Stop" onClick={() => call('clipEditorChatStop', project)}><Square size={13} fill="currentColor" /></button> : <button className="as-go" aria-label="Send" disabled={!ready || busy || !(text.trim() || files.length)}><ArrowUp size={17} /></button>}
      </div>
    </form>
  </section>;
}
