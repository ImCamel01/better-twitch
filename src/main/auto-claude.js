// Runs the Claude Code that the user installed and signed in to themselves. The app never sees a Claude login or key, and
// never changes how Claude Code signs in: that is Anthropic's rule for apps that run it
// (https://code.claude.com/docs/en/legal-and-compliance).
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');

const win = process.platform === 'win32';

// The oldest one that knows everything the app asks of it. Older ones ignore the setting that keeps them inside the project.
const OLDEST = '2.1.257';
const older = (a, b) => { const x = a.split('.').map(Number), y = b.split('.').map(Number); for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] < y[i]; return false; };
const inside = (dir, ...rest) => { try { return fs.readdirSync(dir).sort().reverse().map((d) => path.join(dir, d, ...rest)); } catch { return []; } };

// Every place Claude Code can be, best first. PATH alone is not enough: an app opened from the Dock doesn't get the terminal's,
// and on Windows the installer's folder is often not in it at all. env, home and windows are for tests.
function places({ env = process.env, home = os.homedir(), windows = win } = {}) {
  const join = (windows ? path.win32 : path.posix).join, name = windows ? 'claude.exe' : 'claude';
  // An older Claude desktop app puts a claude.exe in WindowsApps that opens that app instead.
  const onPath = (env.PATH || env.Path || '').split(windows ? ';' : ':').map((d) => d.replace(/^"|"$/g, '')).filter((d) => d && !/[\\/]WindowsApps[\\/]?$/i.test(d));
  if (!windows) {
    const dirs = [join(home, '.local/bin'), join(home, '.claude/local'), ...onPath, '/opt/homebrew/bin', '/usr/local/bin', ...['.npm-global/bin', '.volta/bin', '.bun/bin', 'Library/pnpm'].map((d) => join(home, d)), ...inside(join(home, '.nvm/versions/node'), 'bin')];
    return [...new Set(dirs.map((d) => join(d, name)))];
  }
  const roaming = env.APPDATA || join(home, 'AppData/Roaming'), local = env.LOCALAPPDATA || join(home, 'AppData/Local'), winget = join(local, 'Microsoft/WinGet');
  // npm's claude.cmd can't be started directly. The real program is beside it.
  const npm = (d) => join(d, 'node_modules/@anthropic-ai/claude-code/bin/claude.exe');
  return [...new Set([join(home, '.local/bin', name), ...onPath.flatMap((d) => [join(d, name), npm(d)]), npm(join(roaming, 'npm')), join(winget, 'Links', name),
    ...inside(join(winget, 'Packages'), name).filter((f) => /Anthropic\.ClaudeCode/i.test(f)), join(home, '.bun/bin', name)])];
}

// Which one to run: { bin, version }. Without a usable one: { old } or { broken } or { lost } say what is there instead.
// Everything that runs Claude asks this, so the Auto Clipper and the Editor always agree.
const known = new Map();
async function versionOf(bin) {
  const at = fs.statSync(bin, { throwIfNoEntry: false });
  if (!at?.isFile()) return null;
  const key = `${bin} ${at.mtimeMs} ${at.size}`;
  if (!known.has(key)) {
    const r = await exec(bin, ['--version'], { timeout: 60000 }).catch(() => null), v = r?.code === 0 && /^(\d+\.\d+\.\d+).*Claude Code/.exec(r.stdout.trim());
    if (!v) return ''; // asked again next time: it may only have been busy
    known.set(key, v[1]);
  }
  return known.get(key);
}
async function locate(override) {
  if (override && !fs.existsSync(override)) return { bin: null, lost: true };
  let old = '', broken = false;
  for (const bin of override ? [override] : places()) {
    const version = await versionOf(bin);
    if (version === null) continue;
    if (!version) broken = true; else if (older(version, OLDEST)) old ||= version; else return { bin, version };
  }
  return { bin: null, old, broken };
}

// An npm install is a script that starts `node`, which also has to be found.
const env = (bin) => ({ ...process.env, PATH: [process.env.PATH, path.dirname(bin), '/opt/homebrew/bin', '/usr/local/bin'].filter(Boolean).join(path.delimiter) });

const running = new Set();
process.once('exit', () => running.forEach((p) => p.kill()));

function exec(bin, args, { input, cwd, signal, timeout = 20000 } = {}) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(new Error('Stopped.'));
    const p = spawn(bin, args, { cwd: cwd || os.tmpdir(), env: env(bin), windowsHide: true });
    running.add(p);
    const out = [], err = [];
    const stop = (why) => { p.kill(); reject(new Error(why)); };
    const timer = setTimeout(() => stop('Claude took too long. Try again, or try a shorter clip.'), timeout);
    const aborted = () => stop('Stopped.');
    signal?.addEventListener('abort', aborted, { once: true });
    p.stdout.on('data', (d) => out.push(d));
    p.stderr.on('data', (d) => err.push(d));
    p.stdin.on('error', () => {}); // it can quit before reading everything; its exit says why
    p.on('error', reject);
    p.on('close', (code) => {
      clearTimeout(timer); running.delete(p); signal?.removeEventListener('abort', aborted);
      resolve({ code, stdout: Buffer.concat(out).toString(), stderr: Buffer.concat(err).toString() });
    });
    p.stdin.end(input || '');
  });
}

// { found, version, signedIn, plan }, and old, lost or problem when something is there that can't be used.
async function status(override) {
  const { bin, version, old, broken, lost } = await locate(override);
  // One picked by hand is never replaced by installing, so the way out is to stop using it.
  if (override && !bin) return { found: false, signedIn: false, lost: true, problem: lost ? 'The Claude Code picked in Settings is not there anymore.' : old ? `The Claude Code picked in Settings is version ${old}, which is too old for this app.` : "The Claude Code picked in Settings doesn't start." };
  if (old) return { found: true, signedIn: false, old: true, version: old, problem: '' };
  if (!bin) return { found: false, signedIn: false, broken, problem: broken ? "Claude Code is on this computer, but it doesn't start. Installing it again usually fixes that." : '' };
  const a = await exec(bin, ['auth', 'status']).catch(() => null);
  let auth = {};
  try { auth = JSON.parse(a.stdout); } catch {}
  return { found: true, version, signedIn: !!auth.loggedIn, plan: auth.subscriptionType || null };
}

const SIGN_IN = /not logged in|please run \/login|claude auth login|authentication_failed|invalid api key|oauth token|sign-in (has )?(expired|ended)/i;
// An error the window can act on: kind 'connect' puts a Connect button next to it.
const connect = (message) => Object.assign(new Error(message), { kind: 'connect' });
const missing = ({ old, broken, lost } = {}) => connect(old ? 'Your Claude Code is too old for this. Update it in Settings, under AI.' : broken || lost ? "Claude Code doesn't start. Fix it in Settings, under AI." : 'Claude is not connected yet. Connect it in Settings, under AI.');
function failure(text) {
  if (SIGN_IN.test(text)) return connect('Claude is signed out. Sign in again in Settings, under AI.');
  if (/unknown option/i.test(text)) return missing({ old: true });
  if (/not (been )?granted|does not include|requires? a (pro|paid|subscription)/i.test(text)) return connect("This Claude account can't use Claude Code. It needs a paid plan, like Pro or Max.");
  return new Error(text.trim().split('\n').at(-1).slice(0, 300) || "No answer came back.");
}

// One question, one structured answer. Claude gets no tools at all, so nothing said in a stream or typed in chat can make it
// open a file or run anything. images: JPEG buffers, each with the line of text that goes before it.
async function ask({ override, model, system, text, images = [], schema, signal }) {
  const at = await locate(override), { bin } = at;
  if (!bin) throw missing(at);
  const content = [{ type: 'text', text }, ...images.flatMap((i) => [{ type: 'text', text: i.label }, { type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: i.data.toString('base64') } }])];
  const dir = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'harvest-claude-'));
  try {
    const r = await exec(bin, ['-p', '--input-format', 'stream-json', '--output-format', 'stream-json', '--verbose', '--model', model, '--system-prompt', system,
      '--json-schema', JSON.stringify(schema), '--tools', '', '--safe-mode', '--strict-mcp-config', '--no-session-persistence', '--permission-mode', 'dontAsk'],
    { cwd: dir, signal, timeout: 15 * 60000, input: `${JSON.stringify({ type: 'user', message: { role: 'user', content } })}\n` });
    let result;
    for (const line of r.stdout.split('\n')) { try { const m = JSON.parse(line); if (m.type === 'result') result = m; } catch {} }
    if (!result) throw failure(r.stderr || r.stdout || `exit code ${r.code}`);
    if (result.is_error || !result.structured_output) throw failure(String(result.result || result.errors?.join('\n') || result.subtype || ''));
    return result.structured_output;
  } finally { await fs.promises.rm(dir, { recursive: true, force: true }).catch(() => {}); }
}

module.exports = { OLDEST, places, locate, env, status, ask, missing, failure };
