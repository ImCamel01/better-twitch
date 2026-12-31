// "Sign in with ChatGPT": the user's own ChatGPT plan, through the sign-in OpenAI offers open-source apps that run on the user's
// computer. Written from the public docs (https://developers.openai.com/siwc/token-sharing-open-source).
// Tokens never leave the main process: they are encrypted on disk, and not logged or sent to the window.
const fs = require('fs');
const http = require('http');
const path = require('path');
const crypto = require('crypto');

const REDIRECT = '/auth/callback', RESOURCE = 'https://api.openai.com/v1', FIRST = 'dynamic_agent_client', APP = 'Harvest';
const PLAN = 'chatgpt.tokens.use.direct', SCOPE = `openid profile email offline_access resource.invoke ${PLAN}`;
const USAGE = 'https://chatgpt.com/settings/usage';

// kind says what the window can do about it: connect | limit | plan | model | busy | stopped | answer
class AiError extends Error {
  constructor(message, kind, extra) { super(message); this.name = 'AiError'; this.kind = kind; Object.assign(this, extra); }
}
const stopped = () => new AiError('Stopped.', 'stopped');
const EXPIRED = 'Your ChatGPT sign-in ran out. Connect GPT again in Settings.';
const BUSY = "ChatGPT can't be reached right now. Try again in a few minutes.";

const b64 = (buf) => Buffer.from(buf).toString('base64url');
const random = () => b64(crypto.randomBytes(32));
const wait = (ms, signal) => new Promise((resolve, reject) => {
  if (signal?.aborted) return reject(stopped());
  const off = () => { clearTimeout(t); reject(stopped()); };
  const t = setTimeout(() => { signal?.removeEventListener('abort', off); resolve(); }, ms);
  signal?.addEventListener('abort', off, { once: true });
});
const within = (signal, ms = 20000) => AbortSignal.any([AbortSignal.timeout(ms), ...(signal ? [signal] : [])]);
const same = (a, b) => { const x = Buffer.from(String(a)), y = Buffer.from(String(b)); return x.length === y.length && crypto.timingSafeEqual(x, y); };

// Who signed in, or an error. Checks everything the docs ask for: signature, issuer, audience, expiry and this attempt's nonce.
function readIdToken(token, { keys, issuer, clientId, nonce, now = Date.now() }) {
  const bad = (why) => new AiError(`The sign-in could not be checked (${why}). Try again.`, 'connect');
  const [h, p, s, more] = String(token || '').split('.');
  if (!s || more !== undefined) throw bad('no ID');
  let head, claims;
  try { head = JSON.parse(Buffer.from(h, 'base64url')); claims = JSON.parse(Buffer.from(p, 'base64url')); } catch { throw bad('unreadable ID'); }
  if (head.alg !== 'RS256') throw bad('unknown signature');
  const jwk = keys.find((k) => k.kid === head.kid && k.kty === 'RSA' && (!k.use || k.use === 'sig'));
  if (!jwk || !crypto.verify('RSA-SHA256', Buffer.from(`${h}.${p}`), crypto.createPublicKey({ key: jwk, format: 'jwk' }), Buffer.from(s, 'base64url'))) throw bad('wrong signature');
  const aud = [].concat(claims.aud);
  if (claims.iss !== issuer) throw bad('wrong issuer');
  if (!aud.includes(clientId) || (aud.length > 1 && claims.azp !== clientId)) throw bad('made for another app');
  if (!(claims.exp * 1000 > now - 60000)) throw bad('expired');
  if (!claims.nonce || !same(claims.nonce, nonce)) throw bad('wrong attempt');
  if (!claims.sub) throw bad('no account');
  return { sub: String(claims.sub), email: claims.email ? String(claims.email) : '' };
}

const page = (title, text) => `<!doctype html><meta charset="utf-8"><title>${APP}</title><style>body{font:16px/1.5 system-ui;background:#0b0d12;color:#e9ebf1;display:grid;place-items:center;height:100vh;margin:0;text-align:center}p{color:#a2a8b8}</style><main><h1>${title}</h1><p>${text}</p></main>`;

// seal/open: encrypt and decrypt with the computer's own key store. canSeal: whether it has one. browser: opens a link.
class GptAccount {
  constructor({ file, seal, open, canSeal, browser, changed = () => {}, auth = 'https://auth.openai.com', signInTime = 10 * 60000, pause = 1000 }) {
    Object.assign(this, { file, seal, open, canSeal, browser, changed, auth, signInTime, pause });
    this.saved = null; this.session = undefined; this.attempt = null; this.refreshing = null; this.problem = '';
    this.work = new AbortController(); // ends every request when the account is disconnected
  }

  // ---- the file: { host, known: [{ clientId, sub }], welcomed, sealed }. Only `sealed` holds anything private.
  read() {
    if (this.saved) return this.saved;
    try { this.saved = JSON.parse(fs.readFileSync(this.file, 'utf8')); } catch { this.saved = {}; }
    if (!Array.isArray(this.saved.known)) this.saved.known = [];
    return this.saved;
  }
  write(patch = {}) {
    const next = { ...this.read(), ...patch }, part = `${this.file}.${crypto.randomUUID()}.part`;
    try { fs.writeFileSync(part, JSON.stringify(next), { mode: 0o600, flag: 'wx' }); fs.renameSync(part, this.file); } catch (e) { fs.rmSync(part, { force: true }); throw e; }
    this.saved = next;
  }
  // Only opened when there is something to open, so someone who never uses GPT is never asked about the key store.
  current() {
    if (this.session !== undefined) return this.session;
    const { sealed } = this.read();
    if (!sealed) return this.session = null;
    try { return this.session = JSON.parse(this.open(Buffer.from(sealed, 'base64'))); }
    catch { this.problem ||= "The saved ChatGPT sign-in couldn't be opened on this computer. Connect GPT again."; return this.session = null; }
  }
  keep(session, patch) {
    this.session = session;
    this.write({ ...patch, sealed: session ? Buffer.from(this.seal(JSON.stringify(session))).toString('base64') : null });
    this.renewed?.(session); // gpt-agent.js: a running Codex still has the old one
  }

  status() {
    const s = this.current(), on = !!s?.refreshToken;
    return { connected: on, planUse: on && s.scopes.includes(PLAN), email: s?.email || '', waiting: !!this.attempt, problem: this.problem, known: this.read().known.length > 0, welcome: on && s.scopes.includes(PLAN) && !this.read().welcomed };
  }
  tell() { this.changed(this.status()); }
  welcomed() { this.write({ welcomed: true }); this.tell(); }

  // ---- talking to auth.openai.com
  async discover(signal) {
    const get = async (url) => { const r = await fetch(url, { signal: within(signal), redirect: 'error' }); if (!r.ok) throw new Error(String(r.status)); return r.json(); };
    let d;
    try { d = await get(`${this.auth}/.well-known/openid-configuration`); } catch { throw signal?.aborted ? stopped() : new AiError(BUSY, 'busy'); }
    const ends = ['authorization_endpoint', 'token_endpoint', 'revocation_endpoint', 'jwks_uri'];
    if (d.issuer !== this.auth || !ends.every((k) => { try { return new URL(d[k]).origin === this.auth; } catch { return false; } })) throw new AiError("OpenAI's sign-in details don't look right, so nothing was sent.", 'busy');
    return { ...d, keys: async () => { try { return (await get(d.jwks_uri)).keys || []; } catch { throw signal?.aborted ? stopped() : new AiError(BUSY, 'busy'); } } };
  }
  // -> { ok, status, body }, or throws when there was no answer.
  async post(url, form, signal) {
    const r = await fetch(url, { method: 'POST', redirect: 'error', signal: within(signal), headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' }, body: new URLSearchParams(form) });
    return { ok: r.ok, status: r.status, body: await r.json().catch(() => ({})) };
  }
  tokens(b) {
    return { accessToken: b.access_token, refreshToken: b.refresh_token, scopes: String(b.scope || '').split(/\s+/).filter(Boolean), until: Date.now() + (Number(b.expires_in) || 3600) * 1000 };
  }

  // ---- signing in
  // other: a different ChatGPT account than last time.
  async connect({ other = false } = {}) {
    this.cancel();
    if (!this.canSeal()) throw new AiError("This computer has no safe place to keep the sign-in, so GPT can't be connected.", 'connect');
    const abort = new AbortController(), attempt = this.attempt = { abort };
    this.problem = ''; this.tell();
    const timer = setTimeout(() => { attempt.late = true; abort.abort(); }, this.signInTime);
    try { await this.signIn(attempt, other); this.problem = ''; }
    catch (e) {
      const why = attempt.late ? new AiError('The sign-in took too long. Try again.', 'connect') : abort.signal.aborted ? stopped() : e instanceof AiError ? e : new AiError("The sign-in didn't work. Try again.", 'connect');
      if (this.attempt === attempt && why.kind !== 'stopped') this.problem = why.message;
      throw why;
    } finally {
      clearTimeout(timer); attempt.server?.close(); setTimeout(() => attempt.server?.closeAllConnections(), 1000).unref(); // the page gets to finish loading
      if (this.attempt === attempt) { this.attempt = null; this.tell(); }
    }
    return this.status();
  }
  cancel() { const a = this.attempt; if (!a) return; this.attempt = null; a.abort.abort(); this.tell(); }

  async signIn(attempt, other) {
    const { signal } = attempt.abort, saved = this.read(), had = other ? null : saved.known.at(-1), was = this.current();
    if (!saved.host) this.write({ host: `urn:uuid:${crypto.randomUUID()}` }); // stays the same for this install
    const at = await this.discover(signal);
    const state = random(), nonce = random(), verifier = random();
    const back = await this.listen(attempt, state, at.issuer);
    const url = new URL(at.authorization_endpoint), again = had && was?.clientId === had.clientId ? was : null;
    url.search = new URLSearchParams({
      client_id: had?.clientId || FIRST, ...(had ? {} : { agent_name_hint: APP }), ext_agent_host_id: this.read().host,
      ...(again?.idToken ? { id_token_hint: again.idToken } : {}), ...(again?.email ? { login_hint: again.email } : {}),
      response_type: 'code', redirect_uri: back.uri, scope: SCOPE, resource: RESOURCE, state, nonce,
      code_challenge_method: 'S256', code_challenge: b64(crypto.createHash('sha256').update(verifier).digest()),
    });
    // Plan use was turned down last time: ask about it again, or the browser would just skip past it.
    if (again?.refreshToken && !again.scopes.includes(PLAN)) url.searchParams.set('prompt', 'consent');
    signal.throwIfAborted();
    await this.browser(url.href);
    const { query, reply } = await back.answer;
    try {
      if (query.get('error')) throw new AiError(query.get('error') === 'access_denied' ? 'You said no on the ChatGPT page, so GPT is not connected.' : "ChatGPT didn't finish the sign-in. Try again.", 'connect');
      const issued = query.get('client_id'), clientId = had?.clientId || issued, code = query.get('code');
      if (!code || !clientId || clientId === FIRST || !/^[\w.:-]{1,200}$/.test(clientId) || (had && issued && issued !== had.clientId)) throw new AiError("ChatGPT didn't finish the sign-in. Try again.", 'connect');
      // Kept before the code is used: if the next step fails, trying again carries on with the same registration.
      if (!had) this.write({ known: [...this.read().known.filter((k) => k.clientId !== clientId), { clientId, sub: null }] });
      const r = await this.post(at.token_endpoint, { grant_type: 'authorization_code', client_id: clientId, code, code_verifier: verifier, redirect_uri: back.uri, resource: RESOURCE }, signal);
      if (!r.ok || !r.body.access_token || !r.body.refresh_token) throw new AiError(r.status >= 500 ? BUSY : "ChatGPT didn't accept the sign-in. Try again.", 'connect');
      const who = readIdToken(r.body.id_token, { keys: await at.keys(), issuer: at.issuer, clientId, nonce });
      if (had?.sub && had.sub !== who.sub) throw new AiError('That was a different ChatGPT account than before. To switch, press "Use a different account".', 'connect');
      signal.throwIfAborted();
      await this.refreshing?.catch(() => {});
      this.keep({ clientId, ...who, idToken: r.body.id_token, ...this.tokens(r.body) }, { known: [...this.read().known.filter((k) => k.clientId !== clientId), { clientId, sub: who.sub }] });
      // The account that was here before is let go of properly, not just forgotten.
      if (was?.refreshToken && was.clientId !== clientId) this.revoke(was).catch(() => {});
      reply(page('GPT is connected', `You can close this page and go back to ${APP}.`));
    } catch (e) { reply(page("That didn't work", `Go back to ${APP} to see why.`)); throw e; }
  }

  // Waits for the browser to come back, once, on this computer only.
  async listen(attempt, state, issuer) {
    const { signal } = attempt.abort;
    let got, fail;
    const answer = new Promise((yes, no) => { got = yes; fail = no; });
    answer.catch(() => {});
    let used = false;
    const server = attempt.server = http.createServer((req, res) => {
      const send = (code, html) => { if (!res.headersSent) { res.writeHead(code, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer', 'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'", Connection: 'close' }); res.end(html); } };
      let url; try { url = new URL(req.url, `http://127.0.0.1:${server.address()?.port}`); } catch { return send(400, ''); }
      if (req.method !== 'GET' || url.pathname !== REDIRECT || req.headers.host !== url.host) return send(404, '');
      const q = url.searchParams;
      // Anything without this attempt's own secret is ignored, and the wait goes on.
      if (used || !same(q.get('state') || '', state) || (q.has('iss') && q.get('iss') !== issuer)) return send(400, page('This link is not in use', `Start again from ${APP}.`));
      used = true;
      got({ query: q, reply: (html) => send(200, html) });
    });
    await new Promise((yes, no) => { server.once('error', no); server.listen(0, '127.0.0.1', yes); });
    if (signal.aborted) throw stopped();
    signal.addEventListener('abort', () => fail(stopped()), { once: true });
    return { uri: `http://127.0.0.1:${server.address().port}${REDIRECT}`, answer };
  }

  // ---- using it
  // The key for a request. stale: one that was just refused, so it is renewed whatever its age.
  async token(stale) {
    const s = this.current();
    if (!s?.refreshToken) throw new AiError(this.problem || (s ? EXPIRED : 'GPT is not connected. Connect it in Settings.'), 'connect');
    if (!s.scopes.includes(PLAN)) throw new AiError("GPT is signed in, but you didn't allow the app to use your ChatGPT plan. Turn that on in Settings.", 'connect');
    if (s.accessToken !== stale && s.until - Date.now() > 5 * 60000) return s.accessToken;
    // One at a time: each renewal replaces the refresh token, and a used one is refused.
    this.refreshing ||= this.refresh(s).finally(() => { this.refreshing = null; });
    await this.refreshing;
    return this.token();
  }
  async refresh(s) {
    const at = await this.discover();
    let r;
    for (let tries = 0; ; tries++) {
      r = await this.post(at.token_endpoint, { grant_type: 'refresh_token', client_id: s.clientId, refresh_token: s.refreshToken, resource: RESOURCE }).catch(() => null);
      if (r && r.status < 500 && r.status !== 429) break;
      if (tries === 2) throw new AiError(BUSY, 'busy');
      await wait(this.pause * 2 ** tries);
    }
    if (r.ok && r.body.access_token) {
      const next = this.tokens(r.body);
      this.keep({ ...s, ...next, refreshToken: next.refreshToken || s.refreshToken, scopes: r.body.scope ? next.scopes : s.scopes, until: Math.max(next.until, Date.now() + 5 * 60000 + 1000) });
      return;
    }
    const code = r.body.error?.code || r.body.error || r.body.code;
    if (['invalid_grant', 'invalid_refresh_token', 'token_expired', 'refresh_token_expired', 'refresh_token_invalidated', 'refresh_token_reused'].includes(code)) {
      // Who it was is kept, so signing in again goes straight to the same account.
      this.problem = EXPIRED;
      this.keep({ ...s, accessToken: null, refreshToken: null });
      this.tell();
      throw new AiError(EXPIRED, 'connect');
    }
    throw new AiError("ChatGPT didn't renew the sign-in. Try again, or disconnect GPT in Settings and connect it again.", 'busy');
  }

  async revoke(s) {
    for (let tries = 0; tries < 3; tries++) {
      if (tries) await wait(this.pause * 2 ** (tries - 1));
      try {
        const signal = AbortSignal.timeout(10000), at = await this.discover(signal);
        const r = await this.post(at.revocation_endpoint, { token: s.refreshToken, token_type_hint: 'refresh_token', client_id: s.clientId }, signal);
        if (r.ok) return true;
        if (r.status < 500) return false;
      } catch {}
    }
    return false;
  }
  async disconnect() {
    this.cancel();
    this.work.abort(); this.work = new AbortController();
    await this.refreshing?.catch(() => {});
    const s = this.current(), done = !s?.refreshToken || await this.revoke(s);
    this.keep(null);
    this.problem = done ? '' : "Disconnected here, but OpenAI didn't confirm it. You can also remove Harvest in ChatGPT's settings.";
    this.tell();
    return this.status();
  }
}

module.exports = { GptAccount, AiError, stopped, wait, readIdToken, BUSY, EXPIRED, USAGE, PLAN };
