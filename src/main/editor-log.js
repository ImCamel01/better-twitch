// A small record, kept on this computer, of which card was pressed and which edit came up for it. Ids only: no titles,
// words or places of files.
const fs = require('fs');

const MOST = 100000;
// An edit's folder is named after its clip, so only the end of it, which is made up, is written down.
const short = (project) => String(project || '').split('-').at(-1).slice(0, 8);

class OpenLog {
  constructor(file) { this.file = file; }
  add(what, facts = {}) {
    const said = Object.entries(facts).filter(([, v]) => v != null && v !== '').map(([k, v]) => `${k}=${String(v).replace(/[^\w -]/g, '').slice(0, 40)}`);
    try {
      if (fs.existsSync(this.file) && fs.statSync(this.file).size > MOST) fs.writeFileSync(this.file, fs.readFileSync(this.file, 'utf8').slice(-MOST / 2).replace(/^.*\n/, ''));
      fs.appendFileSync(this.file, `${[new Date().toISOString(), what, ...said].join('  ')}\n`);
    } catch (e) { console.error('editor log', e.message); }
  }
}

module.exports = { OpenLog, short };
