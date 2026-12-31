// What the Editor's chat needs to run GPT as an agent: which Codex to start, and whose plan it runs on. The chat itself (openfilm's)
// starts Codex through @agentclientprotocol/codex-acp and has its own project folder limits and permission questions; none are added here.
//
//   const launch = await core.gptAgent.agentLaunch()
//   { ready: true, source: 'plan' | 'own', codexPath, env, config }   merge env into the adapter's environment, config into CODEX_CONFIG
//   { ready: false, needs: 'connect' | 'setup' }                      no sign-in | no Codex on this computer
//
// source 'plan': signed in with "Continue with ChatGPT" (ai-gpt-account.js), set up as in
// https://developers.openai.com/siwc/token-sharing-open-source/codex-app-server.
// source 'own': the person's own signed-in Codex, untouched. Its sign-in is only asked about, with `codex login status`.
const fs = require('fs');
const fsp = fs.promises;
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { execFile } = require('child_process');
const { EventEmitter } = require('events');
const { Readable, Transform } = require('stream');
const { pipeline } = require('stream/promises');
const { run } = require('./tools');

const win = process.platform === 'win32', EXE = win ? 'codex.exe' : 'codex', PROVIDER = 'openai_chatgpt_plan';
// The version codex-acp 1.13 was made for (its package.json). The hashes are npm's own for these exact files: a new version needs
// new ones, from https://registry.npmjs.org/@openai%2fcodex/<version>-<platform>.
const VERSION = '0.156.1', OLDEST = '0.132.0';
const PACKS = {
  'darwin-arm64': { triple: 'aarch64-apple-darwin', size: 326379086, integrity: 'sha512-Jg6wbdV+wmMZczhwE74GSxOYEZlViKXn6KyCw/yfrz3PAKFD14xljuPopmdhWC1+8IKU2WdN5fdmXNPt2q4HPA==' },
  'darwin-x64': { triple: 'x86_64-apple-darwin', size: 350198582, integrity: 'sha512-BVjqNOoltWrnNUrgMRepvDIIBmd4XY+ikAE4pYVHlrwiizNlEWQuCQOTrFMJKp54LFRG8jDTjLZyYQ1QrliuOg==' },
  'win32-x64': { triple: 'x86_64-pc-windows-msvc', size: 442706056, integrity: 'sha512-MJyLxbBs2zzp5kbaR/99Zwe7SmbrwUkveTcT+ayYlO48V0nYh0eU+h2lalBwvC7VJ/ya/bXnUtISJfJKhGCD/g==' },
  'win32-arm64': { triple: 'aarch64-pc-windows-msvc', size: 382402184, integrity: 'sha512-e5DsyOHlKWulTBz/neIczpcYLQDqtaLtBj2lgncOgeQw5mlAQVZHlGvKsoKVcEPUKLb8opIMJBxXi6cz3JJ4hg==' },
};
for (const [name, p] of Object.entries(PACKS)) p.url = `https://registry.npmjs.org/@openai/codex/-/codex-${VERSION}-${name}.tgz`;

const ask = (file, args, env) => new Promise((resolve) => {
  execFile(file, args, { timeout: 10000, windowsHide: true, maxBuffer: 64e6, env: { ...process.env, ...env } }, (e, stdout, stderr) => resolve({ ok: !e, out: String(stdout), err: String(stderr) }));
});
const older = (a, b) => { const x = a.split('.').map(Number), y = b.split('.').map(Number); for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] < y[i]; return false; };

// Where people have Codex. An app opened from the Dock doesn't get the terminal's PATH. On Windows npm's codex.cmd is only a way
// to the real program beside it.
function places() {
  const home = os.homedir(), dirs = [...(process.env.PATH || '').split(path.delimiter), '/opt/homebrew/bin', '/usr/local/bin', path.join(home, '.local', 'bin'), path.join(home, '.npm-global', 'bin')].filter(Boolean);
  if (win && process.env.APPDATA) dirs.push(path.join(process.env.APPDATA, 'npm'));
  const pack = PACKS[`${process.platform}-${process.arch}`], arch = `codex-${process.platform}-${process.arch}`;
  return dirs.flatMap((d) => [path.join(d, EXE), ...(win && pack ? [path.join(d, 'node_modules/@openai/codex/node_modules/@openai', arch, 'vendor', pack.triple, 'bin', EXE)] : [])]);
}

class GptAgent extends EventEmitter {
  // account: a GptAccount. pack and find are for tests.
  constructor({ dir, account, model = () => '', api = 'https://api.openai.com/v1', changed = () => {}, pack = PACKS[`${process.platform}-${process.arch}`], find = places }) {
    super();
    Object.assign(this, { home: dir, account, model, api, changed, pack, find });
    this.job = null; this.problem = ''; this.given = null; this.known = new Map();
    account.renewed = (s) => this.signIn(s);
  }

  // ---- which Codex
  get ownDir() { return path.join(this.home, `codex-${VERSION}`); }
  get ownPath() { return this.pack && path.join(this.ownDir, 'vendor', this.pack.triple, 'bin', EXE); }
  async version(file) {
    if (!file || !fs.existsSync(file)) return null;
    const key = `${file} ${fs.statSync(file).mtimeMs}`;
    if (!this.known.has(key)) this.known.set(key, /(\d+\.\d+\.\d+)/.exec((await ask(file, ['--version'])).out)?.[1] || null);
    return this.known.get(key);
  }
  // { path, version, ours }: one that is installed, else the one the app set up.
  async codex(chosen) {
    for (const file of [...(chosen ? [chosen] : []), ...this.find()]) { const version = await this.version(file); if (version && !older(version, OLDEST)) return { path: file, version, ours: false }; }
    const version = await this.version(this.ownPath);
    return version ? { path: this.ownPath, version, ours: true } : null;
  }

  // ---- how to start it
  // codexPath: the Codex picked in the chat's own settings, if any.
  async agentLaunch({ codexPath } = {}) {
    const mine = this.account.status(), codex = await this.codex(codexPath);
    if (mine.connected && mine.planUse) {
      if (!codex) return { ready: false, needs: 'setup' };
      const token = await this.account.token(), config = this.config();
      this.given = token; this.watch();
      return { ready: true, source: 'plan', codexPath: codex.path, env: { ACCESS_TOKEN: token, MODEL_PROVIDER: PROVIDER, CODEX_HOME: await this.codexHome(codex) }, config };
    }
    this.given = null; clearTimeout(this.timer);
    // `codex login status` says so in words and by its exit code. Nothing in ~/.codex is opened.
    if (codex && (await ask(codex.path, ['login', 'status'])).ok) return { ready: true, source: 'own', codexPath: codex.path, env: {}, config: {} };
    return { ready: false, needs: 'connect' };
  }
  config() {
    const model = this.model();
    return {
      ...(model ? { model } : {}),
      model_provider: PROVIDER,
      model_providers: { [PROVIDER]: this.provider() },
      ...this.guard(),
    };
  }
  provider() { return { name: 'ChatGPT plan', base_url: this.api, env_key: 'ACCESS_TOKEN', wire_api: 'responses', requires_openai_auth: false, supports_websockets: false }; }
  // Keeps the sign-in out of the commands the agent runs. exclude alone doesn't: Codex's shell snapshot writes the whole environment
  // to a file and puts it back. Without a snapshot, a login shell would put the Mac's own PATH before the one the chat sets.
  guard() { return { 'shell_environment_policy.exclude': ['ACCESS_TOKEN'], 'features.shell_snapshot': false, allow_login_shell: false }; }

  // A Codex home of its own, so this sign-in and the person's own Codex never mix. Conversations are kept here, so the same one can go
  // on after a restart. Codex's search tool (tool_search) isn't allowed on a ChatGPT plan and has no switch anymore; it is only offered
  // for models whose entry in the model list says so, so Codex gets its own list back with that turned off. Codex reads that at startup only, and the adapter asks
  // right then whether a sign-in is needed, so the provider is here too (the name of the variable, never the token).
  async codexHome(codex) {
    const home = path.join(this.home, 'home'), list = path.join(home, `models-${codex.version}.json`), file = path.join(home, 'config.toml');
    await fsp.mkdir(home, { recursive: true, mode: 0o700 });
    if (!fs.existsSync(list)) {
      const r = await ask(codex.path, ['debug', 'models', '--bundled'], { CODEX_HOME: home });
      let all; try { all = JSON.parse(r.out); } catch {}
      if (!all?.models?.length) throw new Error("This version of Codex didn't list its models, so GPT can't start here. Update Codex, then try again.");
      for (const m of all.models) m.supports_search_tool = false;
      await this.put(list, JSON.stringify(all));
    }
    // Codex writes in this file too (folders the person trusts), so only these lines are ours.
    // Without the plugins line Codex downloads its whole plugin library here, over 100 MB.
    const ours = { model_catalog_json: JSON.stringify(list), 'features.plugins': 'false', model_provider: JSON.stringify(PROVIDER), [`model_providers.${PROVIDER}`]: `{ ${Object.entries(this.provider()).map(([k, v]) => `${k} = ${JSON.stringify(v)}`).join(', ')} }` };
    const was = await fsp.readFile(file, 'utf8').catch(() => '');
    const next = `${Object.entries(ours).map(([k, v]) => `${k} = ${v}\n`).join('')}${was.split('\n').filter((l) => !Object.keys(ours).some((k) => l.startsWith(`${k} =`))).join('\n')}`;
    if (next !== was) await this.put(file, next);
    return home;
  }
  async put(file, text) { const part = `${file}.${crypto.randomUUID()}.part`; await fsp.writeFile(part, text, { mode: 0o600 }); await fsp.rename(part, file); }

  // ---- the sign-in changes while Codex runs
  // fn({ reason: 'renewed' | 'signed-out' }). A running Codex keeps the token it was started with, which lasts an hour. On 'renewed', once
  // the turn is over, stop the adapter, call agentLaunch() again and resume the same conversation. Gives back a way to stop listening.
  onRenew(fn) { this.on('renew', fn); return () => this.off('renew', fn); }
  signIn(s) {
    if (!this.given || s?.accessToken === this.given) return;
    this.given = s?.accessToken || null;
    if (this.given) this.watch(); else clearTimeout(this.timer);
    this.emit('renew', { reason: this.given ? 'renewed' : 'signed-out' });
  }
  // Renewed ten minutes early, so a turn that is going on has time to end.
  watch() {
    clearTimeout(this.timer);
    const s = this.account.current(); if (!s?.accessToken) return;
    const token = s.accessToken;
    this.timer = setTimeout(() => { if (this.given === token) this.account.token(token).catch(() => { if (this.given === token) { this.timer = setTimeout(() => this.watch(), 60000); this.timer.unref(); } }); }, Math.max(1000, s.until - Date.now() - 10 * 60000));
    this.timer.unref();
  }

  // ---- setting up Codex, once, when there is none
  async status() {
    const codex = await this.codex();
    return { state: this.job?.state || (codex ? 'ready' : 'none'), percent: this.job?.percent || 0, version: codex?.version || '', ours: !!codex?.ours, can: !!this.pack, size: this.pack?.size || 0, problem: this.problem };
  }
  async tell(patch) { if (this.job && patch) Object.assign(this.job, patch); this.changed(await this.status()); }
  setup() { return (this.installing ??= this.install().finally(() => { this.installing = null; })); }
  cancel() { this.job?.abort.abort(); }

  async install() {
    if (!this.pack) throw new Error("Codex isn't made for this kind of computer.");
    if (await this.version(this.ownPath)) return this.status();
    const { signal } = (this.job = { state: 'download', percent: 0, abort: new AbortController() }).abort, tmp = path.join(this.home, `new-${crypto.randomUUID()}`), pack = path.join(tmp, 'codex.tgz');
    this.problem = '';
    try {
      await fsp.mkdir(tmp, { recursive: true });
      await this.tell();
      const disk = await fsp.statfs(tmp), need = this.pack.size * 1.6;
      if (disk.bavail * disk.bsize < need) throw new Error(`This needs ${Math.ceil(need / 1e8) / 10} GB of free space for a moment. Free some up, then try again.`);
      const r = await fetch(this.pack.url, { signal }).catch((e) => { throw signal.aborted ? e : new Error("Codex couldn't be downloaded. Check your connection."); });
      if (!r.ok) throw new Error(`Codex couldn't be downloaded (${r.status}). Try again later.`);
      const total = Number(r.headers.get('content-length')) || 0, hash = crypto.createHash('sha512');
      let got = 0, told = 0;
      await pipeline(Readable.fromWeb(r.body), new Transform({ transform: (d, _e, next) => { hash.update(d); got += d.length; if (total && Date.now() - told > 300) { told = Date.now(); this.tell({ percent: Math.min(100, (got / total) * 100) }); } next(null, d); } }), fs.createWriteStream(pack), { signal });
      // Nothing is unpacked or started before it is known to be exactly OpenAI's file.
      if (`sha512-${hash.digest('base64')}` !== this.pack.integrity) throw new Error("The download isn't the file OpenAI published, so it was thrown away. Try again.");
      await this.tell({ state: 'unpack', percent: 100 });
      const tar = win ? path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'tar.exe') : 'tar';
      await run(tar, ['-xzf', pack, '-C', tmp], { signal });
      const file = path.join(tmp, 'package', 'vendor', this.pack.triple, 'bin', EXE);
      if (!win) await fsp.chmod(file, 0o755);
      if (!(await this.version(file))) throw new Error("Codex was downloaded but doesn't start on this computer.");
      signal.throwIfAborted();
      await fsp.rm(this.ownDir, { recursive: true, force: true });
      await fsp.rename(path.join(tmp, 'package'), this.ownDir);
    } catch (e) {
      if (signal.aborted) throw new Error('Stopped.');
      this.problem = e.message; throw e;
    } finally {
      await fsp.rm(tmp, { recursive: true, force: true }).catch(() => {});
      this.job = null; await this.tell();
    }
    return this.status();
  }
  // Only what the app itself put there. Conversations and the sign-in stay.
  async remove() {
    this.cancel(); await this.installing?.catch(() => {});
    for (const name of await fsp.readdir(this.home).catch(() => [])) if (/^(codex|new)-/.test(name)) await fsp.rm(path.join(this.home, name), { recursive: true, force: true });
    this.problem = ''; await this.tell();
    return this.status();
  }
}

module.exports = { GptAgent, PACKS, VERSION, PROVIDER };
