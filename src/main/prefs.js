// Every setting in the app. To add one, put a line in the list for your feature (prefs-<feature>.js). It then shows up on the
// Settings page and is saved, checked, searchable and resettable. Read it as core.settings.<id> or useApp().settings.<id>.
//
// {
//   id: 'downloadsAtOnce',             // never rename one: people's saved choices hang on it
//   section: 'Downloads',              // the heading it goes under. SECTIONS sets the order; a new name adds a new section
//   name: 'Downloads at the same time',
//   help: 'The rest wait their turn.', // one plain sentence. Leave it out only when the name says it all
//   type: 'number',                    // switch | choice | number | text | numbers | rows
//   default: 3,
//   min: 1, max: 8, step: 1, unit: 'seconds', zero: 'No limit',  // number. zero is what 0 means
//   options: [[30, '30 seconds']],     // choice: [value, label]
//   other: { min: 5, max: 600, unit: 'seconds' },  // choice of numbers: also lets people type their own
//   also: (value) => true,             // choice: another value that is fine too
//   models: true,                      // text: picked from the models OpenAI lists for this account
//   captions: true,                    // choice: picked with the caption picker
//   count: 6,                          // numbers: how many boxes. rows: options are switches, the value is the list of hidden ids
//   example: (value, settings) => '',  // text: shown under the box while typing
//   advanced: true,                    // tucked under "More options"
//   when: (settings) => true,          // hidden while this is false
//   words: 'bandwidth internet',       // other words people might search for
// }
//
// These files run in the engine and in the window, so they can't use Node modules.
const SECTIONS = ['Twitch account', 'AI', 'Clipping', 'Watching', 'Layout', 'Moment finder', 'Editor', 'Auto Clipper', 'Brands', 'Vertical clips', 'Library', 'Downloads', 'Files and folders', 'Notifications', 'Shortcuts', 'The app itself'];

const PREFS = [
  ...require('./prefs-account'), ...require('./prefs-ai'), ...require('./prefs-watch').WATCH, ...require('./prefs-app'), ...require('./prefs-moments'), ...require('./prefs-vertical'),
  ...require('./prefs-editor'), ...require('./prefs-auto'), ...require('./prefs-library'), ...require('./prefs-downloads'), ...require('./prefs-files'),
];
const byId = new Map();
for (const p of PREFS) {
  if (byId.has(p.id)) throw new Error(`Two settings are called ${p.id}`);
  byId.set(p.id, p);
}

const defaults = () => structuredClone(Object.fromEntries(PREFS.map((p) => [p.id, p.default])));

function number(n, { min = -Infinity, max = Infinity, step = 1 }) {
  if (typeof n !== 'number' || !Number.isFinite(n)) return undefined;
  return Number(Math.min(max, Math.max(min, Math.round(n / step) * step)).toFixed(4));
}

// The value to keep, brought into range, or undefined when it makes no sense for this setting.
function check(p, v) {
  switch (p.type) {
    case 'switch': return typeof v === 'boolean' ? v : undefined;
    case 'choice': return p.options.some(([o]) => o === v) || p.also?.(v) ? v : p.other ? number(v, p.other) : undefined;
    case 'number': return number(v, p);
    case 'text': return typeof v === 'string' ? (p.clean ? p.clean(v) : v.trim().slice(0, p.max || 200)) || p.default : undefined;
    case 'numbers': {
      if (!Array.isArray(v) || !v.length || v.length > (p.count || p.default.length)) return undefined;
      const out = v.map((n) => number(n, p));
      return out.includes(undefined) ? undefined : out;
    }
    case 'rows': return Array.isArray(v) ? p.options.map(([o]) => o).filter((o) => v.includes(o)) : undefined;
  }
}

// Keeps what makes sense from a set of saved or changed values. Anything that isn't a setting listed here is left out.
function valid(values) {
  const out = {};
  for (const [k, v] of Object.entries(values || {})) { const p = byId.get(k), ok = p && check(p, v); if (ok !== undefined) out[k] = ok; }
  return out;
}

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

module.exports = { SECTIONS, PREFS, byId, defaults, check, valid, same };
