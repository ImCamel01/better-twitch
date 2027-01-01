// Everything the window shows about the AI: which one is in use, connecting it, and its models. The work is in src/main/ai.js.
import { useCallback, useEffect, useRef, useState } from 'react';
import { Asterisk, Check, Copy, ExternalLink, Hexagon, RotateCcw } from 'lucide-react';
import prefs from '../main/prefs.js';
import { call, useApp, useEvent } from './lib.jsx';
import './ai.css';

const USES = { auto: 'aiAuto', chat: 'aiChat' }, NAMES = { claude: 'Claude', gpt: 'GPT' };
export const USAGE = 'https://chatgpt.com/settings/usage';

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

const GUIDE = 'https://code.claude.com/docs/en/setup', PLANS = 'https://claude.com/pricing';
const mb = (n) => Math.round(n / 1e6);

// Shown until Claude Code is on this computer and signed in: one button does what is left. Signing in happens on Claude Code's own
// page in the browser, never in this app. The work is in src/main/claude-setup.js.
function ConnectClaude({ status, check, checking, title = 'First, connect your Claude plan' }) {
  const { toast, setSettings } = useApp(), { found, old, lost, doing, phase, percent, got, size, inWindow, problem, failed, details } = status;
  const go = (o) => call('aiConnect', 'claude', o).then((s) => s.ready && toast({ text: 'Claude is connected' }), (e) => toast({ text: e.message, bad: true })), stop = () => call('aiCancel', 'claude'), web = (url) => call('openExternal', url);
  const again = useRef(); again.current = () => { if (!doing && !checking) check(); };
  useEffect(() => { const back = () => again.current(); window.addEventListener('focus', back); return () => window.removeEventListener('focus', back); }, []); // done somewhere else meanwhile
  const installed = found && !old, Step = ({ n, is, name, children }) => <li className={is} aria-current={is === 'now' ? 'step' : undefined}><strong>{name}</strong><div className="ai-step">{children}</div></li>;
  return <section className="auto-connect ai-setup" aria-label="Connect your Claude plan">
    <h2>{title}</h2>
    <p className="dim">You need a paid Claude plan, like Pro or Max. The app never sees your password. <button className="link" onClick={() => web(PLANS)}>See the plans</button></p>
    <ol>
      {Step({ name: old ? 'Update Claude Code' : 'Install Claude Code', is: installed ? 'done' : doing === 'install' ? 'now' : '', children: installed ? <span className="dim">It's on this computer.</span>
        : doing === 'install' ? <><span role="status">{phase === 'setup' ? 'Almost there, setting it up' : size ? `Downloading, ${mb(got)} of ${mb(size)} MB` : 'Downloading, this can take a few minutes'}</span><progress className="ai-progress" max="100" {...(percent == null ? {} : { value: percent })} aria-label="Installing Claude Code" /></>
          : <span className="dim">{old ? `Yours is version ${status.version}, which is too old for this app.` : "Anthropic's free helper program. About 350 MB."}</span> })}
      {Step({ name: 'Sign in', is: doing === 'signin' ? 'now' : '', children: doing === 'signin' ? <span role="status">{inWindow ? 'Follow the steps in the window that opened.' : 'Your browser opened a Claude page. Sign in there, then come back.'}</span> : <span className="dim">Your browser opens Claude's own page. Use your Claude account.</span> })}
    </ol>
    {problem && !doing && <div className="ai-trouble" role="alert"><p className="auto-bad">{problem}</p>{details && <details><summary>What the installer said</summary><pre>{details}</pre><button className="tiny" onClick={() => call('copy', details).then(() => toast({ text: 'Copied' }))}><Copy size={13} />Copy</button></details>}</div>}
    <div className="row wrap">
      {doing ? <><button onClick={stop}>Cancel</button>{doing === 'check' && <span className="dim" role="status">Looking for Claude Code</span>}</> : lost ? <button className="primary" onClick={() => { setSettings({ autoClaudePath: '' }); check(); }}>Find it for me</button>
        : <button className="primary" onClick={() => go()}>{failed ? 'Try again' : installed ? 'Sign in' : old ? 'Update and sign in' : 'Install and sign in'}</button>}
      {!doing && !installed && !lost && failed === 'install' && <button className="ghost" onClick={() => web(GUIDE)}><ExternalLink size={14} />Other ways to install</button>}
      {!doing && installed && failed === 'signin' && <button className="ghost" onClick={() => go({ inWindow: true })}>Sign in in a window</button>}
      {!doing && <button className="ghost" onClick={() => stop().then(check)} disabled={checking}>{checking ? 'Checking' : 'Check again'}</button>}
      {doing === 'signin' && !inWindow && <button className="ghost" onClick={() => go({ inWindow: true })}>Nothing opened? Use a window instead</button>}
    </div>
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
    <p className="dim">{!status ? 'Checking for Claude Code' : status.ready ? `Uses the Claude Code on this computer${status.plan ? `, on your ${cap(status.plan)} plan` : ''} (version ${status.version}). To disconnect, sign out in Claude Code.` : 'Uses your own Claude plan, through Claude Code on this computer.'}</p></div>
    {status && (status.ready ? <button onClick={check} disabled={checking}><RotateCcw size={14} />{checking ? 'Checking' : 'Check again'}</button> : <button aria-expanded={how} onClick={() => setHow(!how)}>{how ? 'Hide' : 'Connect'}</button>)}</div>
    {status && !status.ready && (how || status.doing) && <ConnectClaude status={status} check={check} checking={checking} title="Connect your Claude plan" />}</div>;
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
