// Puts Claude Code on this computer and starts its sign-in, so nobody needs a terminal. Installing runs Anthropic's own
// installer, unchanged, when the person presses the button. Signing in is `claude auth login`: Claude Code opens its page in the
// browser and keeps the login itself. What it prints there is a sign-in link, so nothing of it is kept, shown or logged.
// The rules: https://code.claude.com/docs/en/legal-and-compliance
const fs = require('fs'), os = require('os'), path = require('path');
const { spawn, execFileSync } = require('child_process');
const claude = require('./auto-claude');

const win = process.platform === 'win32', RELEASES = 'https://downloads.claude.ai/claude-code-releases';
const wait = (ms) => new Promise((r) => { setTimeout(r, ms); });

// The commands on https://code.claude.com/docs/en/setup.
function installer() {
  if (!win) return ['/bin/bash', ['-c', 'set -o pipefail; curl -fsSL https://claude.ai/install.sh | bash']];
  const own = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
  return [fs.existsSync(own) ? own : 'powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', 'irm https://claude.ai/install.ps1 | iex']];
}

// What went wrong, in words that say what to do. PowerShell breaks lines anywhere, so spaces are left out of the comparison.
const TROUBLE = [
  [/32-bitWindows/i, "Claude Code needs a 64-bit Windows, and this computer's is 32-bit."],
  [/notavailableinyourregion|unavailableinregion|unexpectedcontent|unexpectedtoken|error:403|\(403\)/i, "Claude's download page didn't let this computer in. A work or school network can block it, and Claude isn't offered in every country."],
  [/nospaceleft|notenoughspace|ENOSPC|diskfull/i, "There isn't enough free space. Free up about 1 GB, then try again."],
  [/checksumverification/i, 'The download arrived damaged. Try again.'],
  [/virus|unwantedsoftware/i, 'Your antivirus stopped the installer. Allow Claude Code there, then try again.'],
  [/certificate|SSL|TLS/, 'This network gets in the way of a safe download. Try another network, or turn off the VPN.'],
  [/failedtoget|failedtodownload|downloadfailed|curl:\(|couldnotresolve|unabletoconnect|remotename/i, "The download didn't get through. Check your internet connection, then try again."],
  [/EACCES|EPERM|permissiondenied|accessisdenied|unauthorizedaccess|beingusedbyanotherprocess/i, "The installer wasn't allowed to save its files. Close Claude Code if it's open, then try again."],
];
const trouble = (text) => { const flat = text.replace(/\s+/g, ''); return TROUBLE.find(([like]) => like.test(flat))?.[1] || "The installer stopped before it was done. Try again."; };
// The installer's last words, for whoever helps out. Without the name of the person's folder.
const lastWords = (text) => text.split(os.homedir()).join('~').replace(/\x1b\[[0-9;?]*[a-z]/gi, '').trim().slice(-1500);

class ClaudeSetup {
  // chosen: the path in Settings, if any. open: opens a file in the program for it. The rest is for tests.
  constructor({ dir, chosen = () => '', open, changed = () => {}, command = installer, status = claude.status, releases = RELEASES, signInTime = 10 * 60000, look = 4000 }) {
    Object.assign(this, { dir, chosen, open, changed, command, check: status, releases, signInTime, look });
    this.now = {}; this.job = null;
  }

  // What the window gets: how Claude Code is, and what is going on. doing: check | install | signin
  async status() {
    const s = await this.check(this.chosen());
    const same = this.last && ['found', 'old', 'lost', 'signedIn'].every((k) => !!this.last[k] === !!s[k]);
    if (!this.job && (s.signedIn || !same)) this.now = {}; // what went wrong before no longer holds
    this.last = { id: 'claude', ...s, ready: !!(s.found && s.signedIn) };
    return this.merged();
  }
  merged() { return { ...this.last, ...this.now, problem: this.now.problem || this.last?.problem || '' }; }
  tell(now) { this.now = now; this.changed(this.merged()); }

  // The one button: installs what is missing or too old, then signs in.
  async connect({ inWindow = false } = {}) {
    if (this.job) { if (!inWindow || this.now.doing !== 'signin') return this.merged(); this.cancel(); }
    const job = this.job = { stop: new AbortController() };
    const tell = (now) => { if (this.job === job) this.tell(now); };
    tell(inWindow ? { doing: 'signin', inWindow } : { doing: 'check' }); // looking can take a while the first time
    try {
      let s = await this.status();
      if (s.lost) throw Object.assign(new Error(s.problem), { plain: true });
      if (!s.found || s.old) { await this.install(job, tell); s = await this.status(); }
      if (job.stop.signal.aborted) return this.merged();
      if (!s.found || s.old) throw Object.assign(new Error(s.problem || "The installer finished, but Claude Code isn't there. An antivirus may have removed it. Allow it there, then try again."), { at: 'install' });
      if (!s.signedIn) { await this.signIn(job, tell, inWindow); await this.status(); }
      if (this.job === job) { this.job = null; this.tell({}); }
    } catch (e) {
      if (this.job === job) { this.job = null; this.tell(job.stop.signal.aborted ? {} : { problem: e.message, failed: e.at || 'signin', details: e.details || '' }); }
    }
    return this.merged();
  }
  // Stops what is going on, and forgets what went wrong before.
  cancel() { const job = this.job; this.job = null; job?.stop.abort(); this.tell({}); }

  // Runs a program to its end. Stopping takes what it started along with it.
  run(bin, args, { env, signal, timeout, heard = () => {} }) {
    return new Promise((resolve, reject) => {
      if (signal.aborted) return reject(new Error('Stopped.'));
      const p = spawn(bin, args, { cwd: os.homedir(), env, windowsHide: true, detached: !win, stdio: ['ignore', 'pipe', 'pipe'] });
      let text = '', late = false;
      const end = () => { try { if (win) execFileSync('taskkill', ['/pid', String(p.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore', timeout: 5000 }); else process.kill(-p.pid, 'SIGTERM'); } catch {} };
      const timer = setTimeout(() => { late = true; end(); }, timeout);
      const done = () => { clearTimeout(timer); process.removeListener('exit', end); signal.removeEventListener('abort', end); };
      for (const out of [p.stdout, p.stderr]) out.setEncoding('utf8').on('data', (d) => { text = (text + d).slice(-8000); heard(d); });
      p.on('error', (e) => { done(); reject(e); });
      p.on('close', (code) => { done(); if (signal.aborted) reject(new Error('Stopped.')); else resolve({ code, text, late }); });
      process.once('exit', end); signal.addEventListener('abort', end, { once: true });
    });
  }

  async install(job, tell) {
    const began = Date.now(), { signal } = job.stop, env = { ...process.env };
    // From a newer PowerShell this would keep the built-in one from finding its own commands.
    for (const k of Object.keys(env)) if (/^psmodulepath$/i.test(k)) delete env[k];
    let phase = 'download', over = false;
    tell({ doing: 'install', phase, percent: null });
    // The installer says nothing while it downloads, so the file it is writing is watched instead.
    const watch = (async () => {
      const dir = path.join(os.homedir(), '.claude', 'downloads'), sizes = new Map();
      while (!over && !signal.aborted) {
        const file = (await fs.promises.readdir(dir).catch(() => [])).find((f) => /^claude-\d+\.\d+\.\d+.*-(darwin|linux|win32)-/.test(f) && !f.endsWith('.zst') && (fs.statSync(path.join(dir, f), { throwIfNoEntry: false })?.mtimeMs || 0) >= began - 2000);
        if (file && phase === 'download') {
          const [, version, platform] = /^claude-(.+?)-((?:darwin|linux|win32)-[a-z0-9-]+?)(?:\.exe)?$/.exec(file) || [];
          if (version && !sizes.has(file)) sizes.set(file, await fetch(`${this.releases}/${version}/manifest.json`, { signal: AbortSignal.timeout(8000) }).then((r) => r.json()).then((m) => m.platforms[platform].size).catch(() => 0));
          const got = fs.statSync(path.join(dir, file), { throwIfNoEntry: false })?.size || 0, size = sizes.get(file);
          if (!over && phase === 'download' && got) tell({ doing: 'install', phase, got, size, percent: size ? Math.min(100, (got / size) * 100) : null });
        }
        await wait(700);
      }
    })();
    try {
      const r = await this.run(...this.command(), { env, signal, timeout: 40 * 60000, heard: (d) => { if (/Setting up/.test(d) && phase === 'download') { phase = 'setup'; tell({ doing: 'install', phase, percent: null }); } } });
      if (r.late) throw Object.assign(new Error('The download took too long. Try again on a faster connection.'), { at: 'install' });
      if (r.code !== 0) throw Object.assign(new Error(trouble(r.text)), { at: 'install', details: lastWords(r.text) });
    } catch (e) {
      throw e.at || signal.aborted ? e : Object.assign(new Error(e.code === 'ENOENT' ? "The installer couldn't start, because PowerShell is missing or blocked on this computer." : trouble(e.message)), { at: 'install', details: lastWords(e.message) });
    } finally { over = true; await watch.catch(() => {}); }
  }

  async signIn(job, tell, inWindow) {
    const { signal } = job.stop, { bin } = await claude.locate(this.chosen());
    if (!bin) throw new Error('Claude Code is not on this computer anymore.');
    if (inWindow) return this.signInWindow(bin, signal, tell);
    tell({ doing: 'signin' });
    const r = await this.run(bin, ['auth', 'login'], { env: claude.env(bin), signal, timeout: this.signInTime });
    if (r.late) throw new Error('Signing in took too long. Try again.');
    if (r.code !== 0) throw new Error("The sign-in didn't go through. Try again, or use the window below.");
  }

  // The same command in a window of its own: for when the browser doesn't open, or its page gives a code to paste.
  async signInWindow(bin, signal, tell) {
    const file = path.join(this.dir, win ? 'Sign in to Claude Code.cmd' : 'Sign in to Claude Code.command');
    await fs.promises.writeFile(file, win
      ? `@echo off\r\nchcp 65001 >nul\r\ntitle Sign in to Claude Code\r\necho Sign in on the page that opens in your browser.\r\necho If the page shows a code: copy it, click this window, press Ctrl+V, then Enter.\r\necho.\r\n"${bin.replace(/%/g, '%%')}" auth login\r\necho.\r\necho You can close this window and go back to Harvest.\r\npause >nul\r\n`
      : `#!/bin/bash\nclear\necho "Sign in on the page that opens in your browser."\necho "If the page shows a code: copy it, click this window, press Command+V, then Return."\necho\n'${bin.replace(/'/g, "'\\''")}' auth login\necho\necho "You can close this window and go back to Harvest."\n`, { mode: 0o755 });
    const bad = await this.open(file);
    if (bad) throw new Error(`The window didn't open: ${bad}`);
    tell({ doing: 'signin', inWindow: true });
    for (const until = Date.now() + this.signInTime; Date.now() < until;) {
      await wait(this.look);
      if (signal.aborted) throw new Error('Stopped.');
      if ((await this.check(this.chosen())).signedIn) return;
    }
    throw new Error('Signing in took too long. Try again.');
  }
}

module.exports = { ClaudeSetup, installer, trouble };
