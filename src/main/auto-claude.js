// Runs the Claude Code that the user installed and signed in to themselves. The app never sees a Claude login or key, and
// never changes how Claude Code signs in: that is Anthropic's rule for apps that run it
// (https://code.claude.com/docs/en/legal-and-compliance).
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');

const win = process.platform === 'win32';

// An app opened from the Dock doesn't get the terminal's PATH, so the usual install places are checked too.
function find(override) {
  if (override) return fs.existsSync(override) ? override : null;
  const home = os.homedir(), name = win ? 'claude.exe' : 'claude';
  const dirs = [path.join(home, '.local', 'bin'), path.join(home, '.claude', 'local'), ...(process.env.PATH || '').split(path.delimiter), '/opt/homebrew/bin', '/usr/local/bin', path.join(home, '.npm-global', 'bin')];
  return dirs.filter(Boolean).map((d) => path.join(d, name)).find((f) => fs.existsSync(f)) || null;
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

// { found, version, signedIn, plan }
async function status(override) {
  const bin = find(override);
  if (!bin) return { found: false, signedIn: false };
  const v = await exec(bin, ['--version']).catch(() => null);
  if (!v || v.code !== 0) return { found: false, signedIn: false, problem: "Claude Code is there but wouldn't start." };
  const a = await exec(bin, ['auth', 'status']).catch(() => null);
  let auth = {};
  try { auth = JSON.parse(a.stdout); } catch {}
  return { found: true, version: v.stdout.trim().split(' ')[0], signedIn: !!auth.loggedIn, plan: auth.subscriptionType || null };
}

const SIGN_IN = /not logged in|please run \/login|authentication_failed|invalid api key|oauth token/i;
function explain(text) {
  if (SIGN_IN.test(text)) return 'Claude Code is not signed in. Open a terminal, type claude, then /login.';
  if (/unknown option/i.test(text)) return 'Your Claude Code is too old for this. Open a terminal and run: claude update';
  return text.trim().split('\n').at(-1).slice(0, 300) || "Claude didn't answer.";
}

// One question, one structured answer. Claude gets no tools at all, so nothing said in a stream or typed in chat can make it
// open a file or run anything. images: JPEG buffers, each with the line of text that goes before it.
async function ask({ override, model, system, text, images = [], schema, signal }) {
  const bin = find(override);
  if (!bin) throw new Error('Claude Code is not installed on this computer.');
  const content = [{ type: 'text', text }, ...images.flatMap((i) => [{ type: 'text', text: i.label }, { type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: i.data.toString('base64') } }])];
  const dir = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'harvest-claude-'));
  try {
    const r = await exec(bin, ['-p', '--input-format', 'stream-json', '--output-format', 'stream-json', '--verbose', '--model', model, '--system-prompt', system,
      '--json-schema', JSON.stringify(schema), '--tools', '', '--safe-mode', '--strict-mcp-config', '--no-session-persistence', '--permission-mode', 'dontAsk'],
    { cwd: dir, signal, timeout: 15 * 60000, input: `${JSON.stringify({ type: 'user', message: { role: 'user', content } })}\n` });
    let result;
    for (const line of r.stdout.split('\n')) { try { const m = JSON.parse(line); if (m.type === 'result') result = m; } catch {} }
    if (!result) throw new Error(explain(r.stderr || r.stdout || `exit code ${r.code}`));
    if (result.is_error || !result.structured_output) throw new Error(explain(String(result.result || result.errors?.join('\n') || result.subtype || '')));
    return result.structured_output;
  } finally { await fs.promises.rm(dir, { recursive: true, force: true }).catch(() => {}); }
}

module.exports = { find, status, ask, explain };
