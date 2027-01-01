// What the assistant is given to work with beside the timeline: the list of everything installed with the app, the files a
// message brought, what is in the project's folder, and the words of any of those files.
const fs = require('fs');
const fsp = fs.promises;
const path = require('path');
const { tools, run } = require('./tools');
const { clean } = require('./names');

const KINDS = { sound: 'Sound effects', music: 'Music', effect: 'Effects over a shot', transition: 'Transitions', filter: 'Filters', text: 'Title styles', sticker: 'Stickers', template: 'Templates', media: 'Footage (fetched the first time it is used)' };
const secs = (s) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}`;

const items = (editor) => { try { const { items: all } = JSON.parse(fs.readFileSync(path.join(editor.runtime, 'library-mirror/community/v1/catalog.json'), 'utf8')); return Array.isArray(all) ? all : Object.values(all); } catch { return []; } };
// One line a thing, so it can be read whole or searched.
function libraryText(editor) {
  const all = items(editor);
  return Object.entries(KINDS).map(([kind, title]) => `${title}\n${all.filter((x) => x.id.startsWith(`${kind}/`)).map((x) => `  ${x.id} | ${x.name.en}${x.durationMs && ['sound', 'music', 'media'].includes(kind) ? ` | ${(x.durationMs / 1000).toFixed(1)} s` : ''} | ${x.about || ''}`).join('\n')}`).join('\n\n');
}

const KIND = [[/\.(mp4|mov|m4v|mkv|webm|avi|mts|m2ts|ts|mpe?g)$/i, 'video'], [/\.(mp3|wav|m4a|aac|flac|ogg|opus|aiff?)$/i, 'sound'], [/\.(png|jpe?g|webp|gif|heic|avif|bmp|svg)$/i, 'picture']];
const kindOf = (f) => KIND.find(([r]) => r.test(f))?.[1] || 'file';

// What a file is, in a few words: "video, 0:42, 1920x1080, with sound".
async function facts(file) {
  const kind = kindOf(file);
  if (kind === 'file' || /\.svg$/i.test(file)) return kind;
  try {
    const p = JSON.parse((await run(tools.ffprobe, ['-v', 'error', '-show_entries', 'format=duration:stream=codec_type,width,height', '-of', 'json', file])).stdout), v = p.streams.find((s) => s.codec_type === 'video');
    return [kind, kind !== 'picture' && Number(p.format.duration) ? secs(Number(p.format.duration)) : '', kind !== 'sound' && v ? `${v.width}x${v.height}` : '', kind === 'video' ? (p.streams.some((s) => s.codec_type === 'audio') ? 'with sound' : 'no sound') : ''].filter(Boolean).join(', ');
  } catch { return kind; }
}

// Files given with a message are copied into the project; the person's own stay where they are. All of them or none.
async function bringFiles(dir, files) {
  const out = [];
  try {
    for (const f of files.slice(0, 10)) {
      const from = f.name || path.basename(f.path || 'file');
      const ext = path.extname(from).toLowerCase().replace(/[^.\w]/g, '') || '.png';
      const base = clean(path.basename(from, path.extname(from))).replace(/\s+/g, '-').slice(0, 50) || 'file';
      let name = base + ext; for (let n = 2; fs.existsSync(path.join(dir, 'assets', name)); n++) name = `${base}-${n}${ext}`;
      const to = path.join(dir, 'assets', name);
      if (f.data) { await fsp.writeFile(to, Buffer.from(String(f.data).split(',').pop(), 'base64')); out.push({ src: `assets/${name}`, name: from }); continue; }
      const at = await fsp.stat(f.path).catch(() => null);
      if (!at) throw new Error(`“${from}” is not where it was. Add it again.`);
      if (!at.isFile()) throw new Error(`“${from}” is a folder. Add the files in it instead.`);
      out.push({ src: `assets/${name}`, name: from });
      await fsp.copyFile(f.path, to, fs.constants.COPYFILE_FICLONE).catch((e) => { throw e.code === 'ENOSPC' ? new Error(`There is not enough room on this disk for “${from}”.`) : e; });
    }
  } catch (e) { for (const o of out) await fsp.rm(path.join(dir, o.src), { force: true }); throw e; }
  for (const o of out) o.facts = await facts(path.join(dir, o.src));
  return out;
}

// The media in the project's folder, used on the timeline or not.
async function inProject(dir, film) {
  const at = path.join(dir, 'assets'), names = [];
  for (const under of ['', 'image', 'video', 'audio']) for (const n of await fsp.readdir(path.join(at, under)).catch(() => [])) if (!n.startsWith('.') && kindOf(n) !== 'file') names.push(under ? `${under}/${n}` : n);
  return names.slice(0, 60).map((n) => ({ name: n, src: `assets/${n}`, kind: kindOf(n), used: film.includes(`assets/${n}`) || film.includes(`assets/${encodeURI(n)}`) }));
}

// What is said in a file of the project, heard on this computer. Kept until the app quits. A clip of the Library is a link there.
const heard = new Map();
async function hear(editor, id, src, signal) {
  const root = await fsp.realpath(editor.dir(id)), named = path.resolve(root, String(src || '').split('#')[0]), file = await fsp.realpath(named).catch(() => null);
  const mine = file && (await Promise.all(editor.meta(id).clips.map((c) => fsp.realpath(c.file || '').catch(() => null)))).includes(file);
  if (!named.startsWith(path.join(root, 'assets') + path.sep) || !file || !(mine || file.startsWith(root + path.sep))) throw new Error('Name a sound or a video of the project, like assets/talk.mp4.');
  const at = await fsp.stat(file), key = `${file} ${at.size} ${at.mtimeMs}`;
  if (!heard.has(key)) heard.set(key, await editor.core.withTmp((tmp) => editor.core.speech.listen(file, { tmp, signal })));
  return heard.get(key);
}

module.exports = { libraryText, items, bringFiles, inProject, facts, hear, kindOf };
