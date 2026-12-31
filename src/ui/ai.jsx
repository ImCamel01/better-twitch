// Everything the window shows about the AI: which one is in use, connecting it, and its models. The work is in src/main/ai.js.
import { useCallback, useEffect, useRef, useState } from 'react';
import { Asterisk, Check, Copy, ExternalLink, Hexagon, RotateCcw } from 'lucide-react';
import prefs from '../main/prefs.js';
import { call, useApp, useEvent } from './lib.jsx';
import './ai.css';

const USES = { auto: 'aiAuto', chat: 'aiChat' }, NAMES = { claude: 'Claude', gpt: 'GPT' };
export const USAGE = 'https://chatgpt.com/settings/usage';
const INSTALL = window.app.platform === 'win32' ? 'irm https://claude.ai/install.ps1 | iex' : 'curl -fsSL https://claude.ai/install.sh | bash';
const TERMINAL = window.app.platform === 'win32' ? 'PowerShell' : 'Terminal';

// How one account is doing: { status, check, checking }. status is null until it is known.
export function useAccount(id) {
  const [got, setGot] = useState({}), [checking, setChecking] = useState(false), now = useRef(id);
  now.current = id;
  const check = useCallback(() => {
    setChecking(true);
    const put = (status) => { if (now.current === id) { setGot({ id, status }); setChecking(false); } };
    call('aiStatus', id).then(put, (e) => put({ id, ready: false, problem: e.message }));
  }, [id]);
  useEffect(() => { check(); }, [check]);
  useEvent('ai', (status) => { if (status.id === now.current) setGot({ id: status.id, status }); });
  return { status: got.id === id ? got.status : null, check, checking };
}
// The AI picked for a place, 'auto' or 'chat', and its account.
export function useAi(use) {
  const { settings } = useApp(), id = settings?.[USES[use]] === 'gpt' ? 'gpt' : 'claude';
  return { id, name: NAMES[id], ...useAccount(id) };
}

function Command({ text }) {
  const { toast } = useApp();
  return <span className="auto-cmd"><code>{text}</code><button className="icon ghost" aria-label={`Copy ${text}`} onClick={() => call('copy', text).then(() => toast({ text: 'Copied' }), (e) => toast({ text: e.message, bad: true }))}><Copy size={15} /></button></span>;
}

// Shown until Claude Code is on this computer and signed in. Signing in happens in Claude Code itself, never in this app.
function ConnectClaude({ status, check, checking, title = 'First, connect your Claude plan' }) {
  return <section className="auto-connect" aria-label="Connect your Claude plan">
    <h2>{title}</h2>
    <p className="dim">The app uses the Claude Code on this computer, signed in with your own Claude plan. You do this once. The app never sees your login.</p>
    {status.problem && <p className="auto-bad">{status.problem}</p>}
    <ol>
      <li className={status.found ? 'done' : ''}><strong>Install Claude Code</strong>{status.found ? <span className="dim">Already installed.</span> : <><span className="dim">Open {TERMINAL}, paste this, press Enter.</span><Command text={INSTALL} /></>}</li>
      <li><strong>Start it</strong><span className="dim">In {TERMINAL}, type this and press Enter.</span><Command text="claude" /></li>
      <li><strong>Sign in</strong><span className="dim">Type this, pick your Claude account, and finish in the browser.</span><Command text="/login" /></li>
    </ol>
    <div className="row"><button className="primary" onClick={check} disabled={checking}><RotateCcw size={16} />{checking ? 'Checking' : "I did it, check again"}</button></div>
  </section>;
}

function ConnectGpt({ status, title = 'First, connect your ChatGPT plan' }) {
  const go = (other) => call('aiConnect', 'gpt', { other }).catch(() => {}); // what went wrong comes back in the status
  const off = status.connected && !status.planUse;
  return <section className="auto-connect" aria-label="Connect your ChatGPT plan">
    <h2>{off ? 'Let the app use your ChatGPT plan' : title}</h2>
    <p className="dim">{off ? `You are signed in${status.email ? ` as ${status.email}` : ''}, but using your ChatGPT plan here was not allowed.` : 'GPT runs on your own ChatGPT plan. You sign in on the ChatGPT page in your browser, and the app never sees your password.'}</p>
    {status.problem && !status.waiting && <p className="auto-bad" role="alert">{status.problem}</p>}
    {status.waiting ? <div className="row wrap" role="status"><span>Finish signing in in your browser.</span><button onClick={() => call('aiCancel', 'gpt')}>Cancel</button></div>
      : <div className="row wrap"><button className="primary" onClick={() => go(false)}>Continue with ChatGPT</button>{status.known && <button className="ghost" onClick={() => go(true)}>Use a different account</button>}</div>}
  </section>;
}
export const Connect = ({ id, ...rest }) => (id === 'gpt' ? <ConnectGpt {...rest} /> : <ConnectClaude {...rest} />);

export const ManageUsage = () => <button className="tiny" onClick={() => call('openExternal', USAGE)}><ExternalLink size={13} />Manage usage</button>;

// Once, after the first time GPT is connected.
export function Welcome() {
  const { status } = useAccount('gpt'), ref = useRef(), on = !!status?.welcome;
  useEffect(() => { if (on && !ref.current.open) ref.current.showModal(); }, [on]);
  if (!on) return null;
  const done = () => call('aiWelcomed').catch(() => {});
  return <dialog ref={ref} className="ai-welcome" aria-label="You're using your ChatGPT plan" onClose={done} onKeyDown={(e) => e.stopPropagation()}>
    <h2>You're using your ChatGPT plan</h2>
    <p>Where you pick GPT, the app uses your own ChatGPT plan. You can see and limit how much in ChatGPT's settings.</p>
    <div className="row"><button className="primary" onClick={() => ref.current.close()}>Got it</button><ManageUsage /></div>
  </dialog>;
}

// The models OpenAI lists for this account.
export function GptModels({ value, save, label, disabled }) {
  const { status } = useAccount('gpt'), ready = !!status?.ready, [got, setGot] = useState({ models: [] });
  useEffect(() => {
    if (!ready) return setGot({ models: [] });
    let here = true;
    call('aiModels', 'gpt').then((models) => here && setGot({ models }), (e) => here && setGot({ models: [], bad: e.message }));
    return () => { here = false; };
  }, [ready, status?.email]);
  if (status && !ready) return <span className="dim">Connect GPT to pick a model</span>;
  if (got.bad) return <span className="auto-bad">{got.bad}</span>;
  const gone = value && got.models.length > 0 && !got.models.some((m) => m.id === value);
  return <select aria-label={label} value={value} disabled={disabled || !got.models.length} onChange={(e) => save(e.target.value)}>
    <option value="">{got.models.length ? `Auto (${got.models[0].name})` : 'Getting the models'}</option>
    {gone && <option value={value}>Not available anymore</option>}
    {got.models.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}</select>;
}

// The Editor's chat runs GPT with Codex, OpenAI's own program. Asked for once, and only when there is none on this computer.
export function CodexSetup() {
  const [s, setS] = useState(null), { toast } = useApp();
  useEffect(() => { call('aiAgentStatus').then(setS, () => {}); }, []);
  useEvent('ai-agent', setS);
  if (!s) return null;
  const go = () => call('aiAgentSetup').catch(() => {}), busy = s.state === 'download' || s.state === 'unpack'; // what went wrong comes back in s.problem
  const remove = () => call('aiAgentRemove').then(() => toast({ text: 'Codex is removed' }), (e) => toast({ text: e.message, bad: true }));
  return <div className="setting ai-codex" data-state={s.state}><div><h3>GPT for the editor{s.state === 'ready' && <span className="ai-on"><Check size={15} />Ready</span>}</h3>
    <p className="dim">{busy ? (s.state === 'unpack' ? 'Unpacking' : `Downloading, ${Math.round(s.percent)}%`) : s.state === 'ready' ? `Uses Codex ${s.version} ${s.ours ? 'that the app downloaded' : 'that is already on this computer'}.` : s.can ? `The chat needs Codex, OpenAI's free helper program. One download, about ${Math.round(s.size / 1e6)} MB on your disk.` : "Codex isn't made for this kind of computer."}</p>
    {busy && <progress className="ai-progress" max="100" value={s.percent} aria-label="Setting up GPT for the editor" />}
    {s.problem && !busy && <p className="auto-bad" role="alert">{s.problem}</p>}</div>
    {busy ? <button onClick={() => call('aiAgentCancel')}>Cancel</button> : s.state === 'ready' ? s.ours && <button onClick={remove}>Remove</button> : s.can && <button className="primary" onClick={go}>Set up GPT for the editor</button>}</div>;
}

// Which AI cuts the clips, for the Auto Clipper's options.
export function EditedBy() {
  const { settings, setSettings } = useApp(), id = settings.aiAuto === 'gpt' ? 'gpt' : 'claude';
  return <div className="ai-edited"><div className="seg" role="group" aria-label="Edited by">{Object.entries(NAMES).map(([k, l]) => <button key={k} type="button" aria-pressed={k === id} onClick={() => setSettings({ aiAuto: k })}>{l}</button>)}</div>
    {id === 'gpt' ? <GptModels label="GPT model" value={settings.gptAutoModel} save={(v) => setSettings({ gptAutoModel: v })} />
      : <select aria-label="Claude model" value={settings.autoModel} onChange={(e) => setSettings({ autoModel: e.target.value })}>{prefs.byId.get('autoModel').options.map(([o, l]) => <option key={o} value={o}>{l}</option>)}</select>}</div>;
}

const cap = (s) => s[0].toUpperCase() + s.slice(1);
function ClaudeAccount() {
  const { status, check, checking } = useAccount('claude'), [how, setHow] = useState(false);
  return <div className="ai-account"><div className="setting"><div><i className="ai-mark"><Asterisk size={24} /></i><h3>Claude{status && <span className={status.ready ? 'ai-on' : 'ai-off'}>{status.ready && <Check size={15} />}{status.ready ? 'Connected' : 'Not connected'}</span>}</h3>
    <p className="dim">{!status ? 'Checking for Claude Code' : status.ready ? `Uses the Claude Code on this computer${status.plan ? `, on your ${cap(status.plan)} plan` : ''} (version ${status.version}). To disconnect, type /logout in Claude Code.` : 'Uses your own Claude plan, through Claude Code on this computer.'}</p></div>
    {status && (status.ready ? <button onClick={check} disabled={checking}><RotateCcw size={14} />{checking ? 'Checking' : 'Check again'}</button> : <button aria-expanded={how} onClick={() => setHow(!how)}>{how ? 'Hide the steps' : 'Connect'}</button>)}</div>
    {status && !status.ready && how && <ConnectClaude status={status} check={check} checking={checking} title="Connect your Claude plan" />}</div>;
}
function GptAccount() {
  const { status } = useAccount('gpt'), { toast } = useApp(), [busy, setBusy] = useState(false);
  const off = () => { setBusy(true); call('aiDisconnect', 'gpt').then((s) => toast(s.problem ? { text: s.problem, bad: true } : { text: 'GPT is disconnected' }), (e) => toast({ text: e.message, bad: true })).finally(() => setBusy(false)); };
  if (!status) return null;
  return <div className="ai-account"><div className="setting"><div><i className="ai-mark"><Hexagon size={22} /></i><h3>GPT<span className={status.ready ? 'ai-on' : 'ai-off'}>{status.ready && <Check size={15} />}{status.ready ? 'Connected' : status.waiting ? 'Waiting for your browser' : status.connected ? 'Signed in, plan use is off' : 'Not connected'}</span></h3>
    <p className="dim">{status.ready ? `Uses your own ChatGPT plan${status.email ? `, signed in as ${status.email}` : ''}.` : 'Uses your own ChatGPT plan. No API key needed.'}</p></div>
    {status.connected && <span className="row">{status.ready && <ManageUsage />}<button onClick={off} disabled={busy}>{busy ? 'Disconnecting' : 'Disconnect'}</button></span>}</div>
    {!status.ready && <ConnectGpt status={status} title="Connect your ChatGPT plan" />}</div>;
}
export function AiAccounts() {
  const { settings } = useApp();
  return <><p className="dim ai-intro">They edit for you in the Editor and the Auto Clipper. Connect one or both, and switch any time. Everything else in the app works without them.</p><div className="ai-accounts"><ClaudeAccount /><GptAccount /></div>{settings.aiChat === 'gpt' && <CodexSetup />}<Welcome /></>;
}
