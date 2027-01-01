// Which AI does the work: Claude (the user's own Claude Code) or GPT (the user's own ChatGPT plan). Everything that asks an AI
// something goes through using(); the Editor's chat only takes its AI and model from it, and starts GPT with gpt-agent.js. Both answer the same calls:
//   status()   -> { id, ready, ... }
//   models()   -> [{ id, name }]
//   connect(), cancel(), disconnect()
//   run({ model, system, text, images, schema, signal, onProgress }) -> the answer, already in the schema's shape
// It never moves on to the other AI by itself: what is picked in Settings is what is used, or it says why not.
const path = require('path');
const claude = require('./auto-claude');
const { ClaudeSetup } = require('./claude-setup');
const prefs = require('./prefs');
const { Gpt } = require('./ai-gpt');
const { GptAgent } = require('./gpt-agent');
const { AiError } = require('./ai-gpt-account');

const NAMES = { claude: 'Claude', gpt: 'GPT' };
// The settings that pick the AI and its model, for each place that uses one.
const USES = { auto: { ai: 'aiAuto', claude: 'autoModel', gpt: 'gptAutoModel' }, chat: { ai: 'aiChat', claude: 'editorChatModel', gpt: 'gptChatModel' } };

// Claude signs in and out in Claude Code itself. setup (claude-setup.js) installs it and starts that sign-in.
function claudeOf(settings, { ask = claude.ask, status = claude.status, setup } = {}) {
  const there = () => { throw new AiError('Claude is disconnected in Claude Code, not in this app.', 'connect'); };
  return {
    id: 'claude',
    status: setup ? () => setup.status() : async () => { const s = await status(settings.autoClaudePath); return { id: 'claude', ...s, ready: !!(s.found && s.signedIn) }; },
    models: async () => prefs.byId.get('autoModel').options.map(([id, name]) => ({ id, name })),
    connect: async (o) => (setup ? setup.connect(o) : there()), cancel: () => setup?.cancel(), disconnect: there,
    run: ({ onProgress, ...q }) => { onProgress?.({ state: 'thinking' }); return ask({ override: settings.autoClaudePath, ...q }); },
  };
}

// The AI picked for a place ('auto' or 'chat'). id: a certain one instead. hooks: a stand-in for Claude, for tests.
function using(core, use, { id, ...hooks } = {}) {
  const at = USES[use], s = core.settings, which = id || (s[at.ai] === 'gpt' ? 'gpt' : 'claude');
  const ai = which === 'gpt' ? core.gpt : claudeOf(s, hooks);
  if (!ai) throw new AiError("GPT doesn't work here.", 'connect');
  const model = s[at[which]] ?? prefs.byId.get(at[which]).default;
  return { id: which, name: NAMES[which], model, status: () => ai.status(), run: (q) => ai.run({ model, ...q }) };
}

// keys: { seal, open, canSeal, browser } from Electron, see index.js. BT_OPENAI points a test at a stand-in on this computer.
const fakeAt = () => (/^http:\/\/127\.0\.0\.1:\d+$/.test(process.env.BT_OPENAI || '') ? process.env.BT_OPENAI : null);
function gptFor(core, keys) {
  const fake = fakeAt();
  return new Gpt({ file: path.join(core.dataDir, 'gpt.json'), ...keys, ...(fake ? { auth: fake, api: `${fake}/v1` } : {}), changed: () => core.send('ai', core.gpt.status()) });
}

// GPT for the Editor's chat, which runs it as an agent.
function agentFor(core) {
  const fake = fakeAt();
  return new GptAgent({ dir: path.join(core.dataDir, 'gpt-agent'), account: core.gpt.account, model: () => core.settings.gptChatModel, ...(fake ? { api: `${fake}/v1` } : {}), changed: (s) => core.send('ai-agent', s) });
}

// BT_CLAUDE_INSTALL points a test at a stand-in for the installer.
function setupFor(core, open) {
  const fake = process.env.BT_CLAUDE_INSTALL;
  return new ClaudeSetup({ dir: core.dataDir, chosen: () => core.settings.autoClaudePath, open, changed: (s) => core.send('ai', s), ...(fake ? { command: () => [fake, []] } : {}) });
}

function aiApi(core) {
  const gpt = () => { if (!core.gpt) throw new Error("GPT doesn't work here."); return core.gpt; }, one = (id) => (id === 'gpt' ? gpt() : claudeOf(core.settings, { setup: core.claudeSetup }));
  return {
    aiStatus: (id) => one(id).status(),
    aiModels: (id) => one(id).models(),
    aiConnect: async (id, o) => { await one(id).connect({ other: !!o?.other, inWindow: !!o?.inWindow }); return one(id).status(); },
    aiCancel: (id) => one(id).cancel(),
    aiDisconnect: async (id) => { await one(id).disconnect(); return one(id).status(); },
    aiWelcomed: () => gpt().welcomed(),
    aiAgentStatus: () => { gpt(); return core.gptAgent.status(); },
    aiAgentSetup: () => { gpt(); return core.gptAgent.setup(); },
    aiAgentCancel: () => core.gptAgent?.cancel(),
    aiAgentRemove: () => { gpt(); return core.gptAgent.remove(); },
  };
}

module.exports = { NAMES, USES, using, gptFor, agentFor, setupFor, aiApi };
