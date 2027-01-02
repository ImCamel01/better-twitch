// `editor` as a tool of its own (MCP over stdin and stdout), for Windows. Its script needs a Unix shell, which Claude Code only
// has there with Git installed, and Codex never. It leaves the same note in the same folder as the script in editor-agent.js.
const fs = require('fs');
const path = require('path');

const TOOL = {
  name: 'editor',
  description: "The editor's own command. Everything written as `editor …` in your instructions and in the guides is done with this tool, not in a shell.",
  inputSchema: {
    type: 'object',
    properties: {
      args: { type: 'array', items: { type: 'string' }, description: 'The words after `editor`, one each and without shell quotes: ["skill","film","cut"] or ["film","look","--time","3"]' },
      changes: { type: 'array', items: { type: 'object' }, description: 'For `editor better`, instead of args: its list, e.g. [{"type":"captions","on":true}]' },
    },
  },
};

// A list that came as text is read as one.
const listOf = (v) => { if (typeof v !== 'string') return v; try { return JSON.parse(v); } catch { return v; } };
function argsOf({ args, changes } = {}) {
  const list = listOf(changes), words = listOf(args);
  if (list && (!Array.isArray(list) || list.length)) return ['better', typeof list === 'string' ? list : JSON.stringify(list)];
  return (Array.isArray(words) ? words : words ? [words] : []).map((a) => (typeof a === 'string' ? a : JSON.stringify(a)));
}

let asked = 0;
async function ask(box, args) {
  const d = path.join(box, 'ask', `${process.pid}-${Date.now()}-${++asked}`);
  fs.mkdirSync(d, { recursive: true });
  fs.writeFileSync(path.join(d, 'cwd'), path.dirname(box));
  fs.writeFileSync(path.join(d, 'part'), args.map((a) => `${a}\0`).join('')); fs.renameSync(path.join(d, 'part'), path.join(d, 'args'));
  while (!fs.existsSync(path.join(d, 'code'))) { if (!fs.existsSync(d)) throw new Error('The editor is closed.'); await new Promise((r) => setTimeout(r, 100)); }
  const text = fs.readFileSync(path.join(d, 'out'), 'utf8').trim(), code = fs.readFileSync(path.join(d, 'code'), 'utf8').trim();
  fs.rmSync(d, { recursive: true, force: true, maxRetries: 3 });
  return { content: [{ type: 'text', text: text || 'Done.' }], isError: code !== '0' };
}

async function reply({ method, params }, box) {
  if (method === 'initialize') return { protocolVersion: params?.protocolVersion || '2025-06-18', capabilities: { tools: {} }, serverInfo: { name: 'harvest', version: '1' } };
  if (method === 'ping') return {};
  if (method === 'tools/list') return { tools: [TOOL] };
  if (method === 'tools/call' && params?.name === TOOL.name) return ask(box, argsOf(params.arguments)).catch((e) => ({ content: [{ type: 'text', text: e.message }], isError: true }));
  return null;
}

function serve(box) {
  let rest = '';
  process.stdin.setEncoding('utf8').on('data', (d) => {
    const lines = (rest + d).split('\n'); rest = lines.pop();
    for (const l of lines) {
      let m; try { m = JSON.parse(l); } catch { continue; }
      if (m.id === undefined || !m.method) continue;
      reply(m, box).then((result) => process.stdout.write(`${JSON.stringify({ jsonrpc: '2.0', id: m.id, ...(result ? { result } : { error: { code: -32601, message: 'Not found' } }) })}\n`));
    }
  }).on('end', () => process.exit(0));
}

if (require.main === module) serve(process.env.BT_BOX);
module.exports = { argsOf };
