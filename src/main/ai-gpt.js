// GPT, on the user's own ChatGPT plan. The sign-in is in ai-gpt-account.js; this lists the models and asks the questions.
const { GptAccount, AiError, stopped, wait, BUSY, USAGE } = require('./ai-gpt-account');

const TRIES = 3;
const LIMIT = "You've reached your ChatGPT usage limit. It can be your plan's limit or the one set for this app.";
const WHY = {
  subscription_sharing_usage_limit_exceeded: [LIMIT, 'limit'],
  subscription_sharing_user_not_eligible: ["Your ChatGPT plan or workspace can't be used in other apps.", 'plan'],
  subscription_sharing_route_not_supported: ["ChatGPT doesn't allow this kind of request from the app.", 'plan'],
  chatpass_v2_scope_not_authorized: ["The app isn't allowed to use your ChatGPT plan. Disconnect GPT in Settings, then connect it again and allow it.", 'connect'],
  chatpass_v2_invalid_authorization_context: ["The app isn't allowed to use your ChatGPT plan. Disconnect GPT in Settings, then connect it again and allow it.", 'connect'],
  subscription_sharing_invalid_user: ["ChatGPT didn't accept the sign-in. If it keeps happening, disconnect GPT in Settings and connect it again.", 'connect'],
};
const PASSING = ['subscription_sharing_usage_unavailable', 'subscription_sharing_user_unavailable', 'server_error', 'server_is_overloaded', 'rate_limit_exceeded'];

// An answer that isn't a success, as an error in plain words. again: worth another try. bare: worth asking without the schema.
function explain(status, error = {}, schema) {
  const { code, param } = error, known = WHY[code];
  if (known) return new AiError(known[0], known[1], known[1] === 'limit' ? { link: USAGE } : {});
  if (PASSING.includes(code) || status === 429 || status >= 500) return new AiError(BUSY, 'busy', { again: true });
  if (/^model/.test(param || '') || code === 'model_not_found') return new AiError("That GPT model can't be used with your plan. Pick another one in Settings.", 'model');
  if (schema && (/^text/.test(param || '') || code === 'invalid_json_schema' || (code === 'subscription_sharing_unsupported_capability' && !param))) return new AiError('No structured answers here.', 'answer', { bare: true });
  if (/^input/.test(param || '')) return new AiError("That GPT model can't look at pictures or read this much. Pick another one in Settings.", 'model');
  if (status === 401) return new AiError(WHY.subscription_sharing_invalid_user[0], 'connect', { refused: true });
  if (status === 403) return new AiError("ChatGPT doesn't allow this for your account or where you are.", 'plan');
  return new AiError(`No answer came back${code ? ` (${String(code).slice(0, 80)})` : ''}. Try again, or pick another model in Settings.`, 'answer');
}

// The events of a stream, one by one.
async function* events(body) {
  const text = new TextDecoder();
  let left = '';
  for await (const chunk of body) {
    left += text.decode(chunk, { stream: true });
    const parts = left.split(/\r?\n\r?\n/);
    left = parts.pop();
    for (const p of parts) {
      const data = p.split(/\r?\n/).filter((l) => l.startsWith('data:')).map((l) => l.slice(5).trimStart()).join('\n');
      if (data && data !== '[DONE]') { try { yield JSON.parse(data); } catch {} }
    }
  }
}

// What is wrong with a value for this schema, or ''. Extra fields are taken out, and null counts as left out where that is allowed.
function misfit(schema, v, at = 'answer') {
  const is = { object: v && typeof v === 'object' && !Array.isArray(v), array: Array.isArray(v), string: typeof v === 'string', number: Number.isFinite(v), boolean: typeof v === 'boolean' };
  if (schema.type && !is[schema.type]) return `${at} is not a ${schema.type}`;
  if (schema.enum && !schema.enum.includes(v)) return `${at} is not one of the choices`;
  if (schema.type === 'array' && schema.items) for (const [i, x] of v.entries()) { const bad = misfit(schema.items, x, `${at}[${i}]`); if (bad) return bad; }
  if (schema.type === 'object' && schema.properties) {
    for (const k of Object.keys(v)) if (!Object.hasOwn(schema.properties, k) || (v[k] === null && !schema.required?.includes(k))) delete v[k];
    for (const k of schema.required || []) if (!Object.hasOwn(v, k)) return `${at}.${k} is missing`;
    for (const k of Object.keys(v)) { const bad = misfit(schema.properties[k], v[k], `${at}.${k}`); if (bad) return bad; }
  }
  return '';
}
function answerIn(text, schema) {
  const s = text.trim(), a = s.indexOf('{'), b = s.lastIndexOf('}');
  let v; try { v = JSON.parse(s); } catch { try { v = JSON.parse(s.slice(a, b + 1)); } catch {} }
  const bad = v === undefined ? 'not JSON' : misfit(schema, v);
  if (bad) { console.error('gpt answer', bad); throw new AiError("The answer came back in a shape the app can't use. Try again, or pick another model in Settings.", 'answer'); }
  return v;
}

class Gpt {
  constructor({ api = 'https://api.openai.com/v1', pause = 1000, quiet = 10 * 60000, ...account }) {
    this.api = api; this.pause = pause; this.quiet = quiet; this.list = null; this.bare = new Set();
    this.account = new GptAccount({ pause, ...account });
  }
  status() { const s = this.account.status(); return { id: 'gpt', ready: s.connected && s.planUse, ...s }; }
  connect(o) { this.list = null; return this.account.connect(o); }
  cancel() { this.account.cancel(); }
  disconnect() { this.list = null; return this.account.disconnect(); }
  welcomed() { this.account.welcomed(); }

  // One request with the current key, renewed once if it is refused.
  async request(url, options, signal) {
    let key = await this.account.token();
    for (let renewed = false; ; renewed = true) {
      if (signal.aborted) throw stopped();
      const r = await fetch(`${this.api}${url}`, { ...options, redirect: 'error', signal, headers: { ...options.headers, Authorization: `Bearer ${key}` } });
      if (r.status !== 401 || renewed) return r;
      await r.body?.cancel();
      key = await this.account.token(key);
    }
  }
  // The same thing again after a short wait when ChatGPT is only busy. Never without end, and never with another AI.
  async tries(work, signal) {
    for (let n = 1; ; n++) {
      let e;
      try { return await work(); } catch (x) { e = x; }
      if (signal.aborted) throw stopped();
      if (!(e instanceof AiError)) e = new AiError(BUSY, 'busy', { again: true });
      if (!e.again || n >= TRIES) throw e;
      await wait(this.pause * 2 ** (n - 1), signal);
    }
  }

  // [{ id, name }] as OpenAI lists them for this account, in its order.
  async models() {
    if (this.list && Date.now() - this.list.at < 10 * 60000) return this.list.models;
    const mine = this.account.work.signal, signal = () => AbortSignal.any([mine, AbortSignal.timeout(20000)]);
    const models = await this.tries(async () => {
      const r = await this.request('/models', {}, signal()), body = await r.json().catch(() => ({}));
      if (!r.ok) throw explain(r.status, body.error);
      return (body.models || []).filter((m) => m.visibility === 'list' && m.slug).map((m) => ({ id: String(m.slug), name: String(m.display_name || m.slug) }));
    }, mine);
    if (!models.length) throw new AiError('Your ChatGPT account has no models the app can use.', 'plan');
    this.list = { at: Date.now(), models };
    return models;
  }

  // One question, one answer that fits the schema. model: a slug, or '' for the first one listed.
  async run({ model, system, text, images = [], schema, signal, onProgress = () => {} }) {
    const work = this.account.work.signal, late = AbortSignal.timeout(15 * 60000), stop = AbortSignal.any([work, late, ...(signal ? [signal] : [])]);
    try { return await this.answer({ model, system, text, images, schema, stop, onProgress }); }
    catch (e) {
      if (signal?.aborted || !stop.aborted) throw e;
      throw work.aborted ? new AiError('GPT was disconnected while it was working.', 'connect') : new AiError('That took too long. Try again, or try a shorter clip.', 'answer');
    }
  }
  async answer({ model, system, text, images, schema, stop, onProgress }) {
    const list = await this.models(), slug = model || list[0].id;
    if (!list.some((m) => m.id === slug)) throw new AiError("The GPT model you picked isn't there anymore. Pick another one in Settings.", 'model');
    const content = [{ type: 'input_text', text }, ...images.flatMap((i) => [{ type: 'input_text', text: i.label }, { type: 'input_image', image_url: `data:image/jpeg;base64,${i.data.toString('base64')}` }])];
    const ask = (bare) => this.tries(() => this.once({
      model: slug, store: false, stream: true, input: [{ role: 'user', content }],
      instructions: bare ? `${system}\n\nAnswer with one JSON object and nothing else: no other words, no code fence. It must fit this JSON schema:\n${JSON.stringify(schema)}` : system,
      ...(bare ? {} : { text: { format: { type: 'json_schema', name: 'answer', strict: false, schema } } }),
    }, stop, onProgress, !bare), stop);
    onProgress({ state: 'thinking' });
    let out;
    // OpenAI doesn't say whether plan use takes a schema. If it is refused, the schema goes in the words instead.
    if (this.bare.has(slug)) out = await ask(true);
    else try { out = await ask(false); } catch (e) { if (!e.bare) throw e; this.bare.add(slug); out = await ask(true); }
    return answerIn(out, schema);
  }

  async once(body, stop, onProgress, schema) {
    // A stream that goes quiet for minutes is over, whatever the connection says.
    const idle = new AbortController(), hush = () => { clearTimeout(timer); timer = setTimeout(() => idle.abort(), this.quiet); };
    let timer, text = '', begun = false;
    hush();
    try {
      const r = await this.request('/responses', { method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'text/event-stream' }, body: JSON.stringify(body) }, AbortSignal.any([stop, idle.signal]));
      if (!r.ok) throw explain(r.status, (await r.json().catch(() => ({}))).error || {}, schema);
      for await (const e of events(r.body)) {
        hush();
        if (e.type === 'response.output_text.delta') { text += e.delta; if (!begun) { begun = true; onProgress({ state: 'writing' }); } }
        else if (e.type === 'response.completed') {
          const parts = (e.response?.output || []).filter((o) => o.type === 'message').flatMap((o) => o.content || []);
          const no = parts.find((p) => p.type === 'refusal');
          if (no) throw new AiError(`The answer was no: ${String(no.refusal).slice(0, 300)}`, 'answer');
          return parts.filter((p) => p.type === 'output_text').map((p) => p.text).join('') || text;
        }
        else if (e.type === 'response.failed') throw explain(0, e.response?.error || {}, schema);
        else if (e.type === 'error') throw explain(0, e.error || e, schema);
        else if (e.type === 'response.incomplete') throw new AiError('It stopped before it was done. Try again, or try a shorter clip.', 'answer');
      }
      throw new AiError(BUSY, 'busy', { again: true }); // it ended without saying it was complete
    } finally { clearTimeout(timer); }
  }
}

module.exports = { Gpt, misfit, answerIn };
