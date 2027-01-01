// What the assistant may reach outside a project, as far as the person allows (editorReach in Settings): videos, pictures and
// sounds from links, free pictures and footage, and the clips in the person's Library. The app does the work, so it is the same
// for GPT and Claude at every level.
const os = require('os');
const fs = require('fs');
const fsp = fs.promises;
const path = require('path');
const dns = require('dns').promises;
const net = require('net');
const { Readable, Transform } = require('stream');
const { pipeline } = require('stream/promises');
const { clean } = require('./names');
const { facts, kindOf } = require('./editor-given');

const LEVELS = ['project', 'links', 'all'];
const levelOf = (settings) => (LEVELS.includes(settings.editorReach) ? settings.editorReach : 'project');
const MOST = 4e9; // bytes of one direct download

// Addresses of this computer and its network are not the internet.
const local = new net.BlockList();
for (const [a, n] of [['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16], ['172.16.0.0', 12], ['192.168.0.0', 16], ['224.0.0.0', 3]]) local.addSubnet(a, n, 'ipv4');
for (const [a, n] of [['::', 127], ['fc00::', 7], ['fe80::', 10], ['ff00::', 8]]) local.addSubnet(a, n, 'ipv6');
const isLocal = (ip) => { const v4 = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(ip)?.[1]; return local.check(v4 || ip, !v4 && net.isIPv6(ip) ? 'ipv6' : 'ipv4'); };
async function publicLink(link) {
  let u; try { u = new URL(String(link)); } catch { throw new Error('That is not a link.'); }
  if (!/^https?:$/.test(u.protocol) || u.username || u.password) throw new Error('Only plain web links can be downloaded.');
  const host = u.hostname.replace(/^\[|\]$/g, ''), found = net.isIP(host) ? [{ address: host }] : await dns.lookup(host, { all: true }).catch(() => { throw new Error(`${host} could not be reached.`); });
  if (found.some((x) => isLocal(x.address))) throw new Error('That link is on this computer or its network, not on the web.');
  return u;
}

const EXT = { 'video/mp4': '.mp4', 'video/quicktime': '.mov', 'video/webm': '.webm', 'audio/mpeg': '.mp3', 'audio/mp3': '.mp3', 'audio/mp4': '.m4a', 'audio/x-m4a': '.m4a', 'audio/wav': '.wav', 'audio/x-wav': '.wav', 'audio/ogg': '.ogg', 'audio/flac': '.flac', 'image/jpeg': '.jpg', 'image/png': '.png', 'image/webp': '.webp', 'image/gif': '.gif', 'image/avif': '.avif' };
const free = (dir, base, ext) => { let name = base + ext; for (let n = 2; fs.existsSync(path.join(dir, 'assets', name)); n++) name = `${base}-${n}${ext}`; return name; };
const nameOf = (s) => clean(String(s || '')).replace(/[%\s]+/g, '-').slice(0, 50);

// A file behind a link, or null when the link is a page. Each hop of it is looked at.
async function direct(dir, link, name, signal) {
  let u = await publicLink(link), r;
  for (let hops = 0; ; hops++) {
    r = await fetch(u, { redirect: 'manual', signal, headers: { 'user-agent': 'Mozilla/5.0', accept: 'video/*,audio/*,image/*,*/*;q=0.5' } });
    if (![301, 302, 303, 307, 308].includes(r.status) || !r.headers.get('location')) break;
    await r.body?.cancel();
    if (hops > 6) throw new Error('That link goes round in circles.');
    u = await publicLink(new URL(r.headers.get('location'), u));
  }
  const type = (r.headers.get('content-type') || '').split(';')[0].trim().toLowerCase(), own = path.extname(u.pathname).toLowerCase();
  const ext = EXT[type] || (type === 'application/octet-stream' && kindOf(own) !== 'file' ? own : '');
  if (!r.ok || !ext) { await r.body?.cancel(); return null; }
  if (Number(r.headers.get('content-length')) > MOST) { await r.body.cancel(); throw new Error('That file is over 4 GB.'); }
  const to = path.join(dir, 'assets', free(dir, nameOf(name) || nameOf(path.basename(decodeURIComponent(u.pathname), own)) || 'download', ext)), part = `${to}.part`;
  let size = 0;
  try {
    await pipeline(Readable.fromWeb(r.body), new Transform({ transform(d, _, next) { size += d.length; next(size > MOST ? new Error('That file is over 4 GB.') : null, d); } }), fs.createWriteStream(part), { signal });
    await fsp.rename(part, to);
  } catch (e) { await fsp.rm(part, { force: true }); throw e; }
  return to;
}

// A video, sound or picture from a link into the project. A page goes through what the Downloads page uses.
async function download(editor, dir, { url, name }, signal) {
  const { parseYoutubeLink } = require('./youtube'), tube = editor.core.youtube && parseYoutubeLink(url);
  if (tube) {
    const info = await editor.core.youtube.video(tube.id, { signal }), tmp = await fsp.mkdtemp(path.join(os.tmpdir(), 'harvest-yt-'));
    const out = path.join(dir, 'assets', free(dir, nameOf(name) || nameOf(info.title) || 'youtube', '.mp4'));
    try { const got = await editor.core.youtube.download({ id: tube.id, out, tmp, quality: '<=1080', signal }); return `In the project as assets/${path.basename(got)} (${await facts(got)}). From ${url}`; }
    finally { await fsp.rm(tmp, { recursive: true, force: true }); }
  }
  let file = await direct(dir, url, name, signal);
  if (!file) {
    const base = path.basename(free(dir, nameOf(name) || 'download', '.mp4'), '.mp4');
    try { file = await editor.core.ytdlp.download(String(url), path.join(dir, 'assets', `${base}.%(ext)s`).replace(/%(?!\(ext\)s$)/g, '%%'), { signal, format: '<=1080' }); }
    catch (e) {
      for (const f of await fsp.readdir(path.join(dir, 'assets'))) if (f.startsWith(`${base}.`)) await fsp.rm(path.join(dir, 'assets', f), { force: true });
      if (signal?.aborted) throw e;
      throw new Error(`No video, sound or picture could be taken from that link: ${String(e.stderr || e.message).trim().split('\n').at(-1).slice(0, 300)}`);
    }
  }
  return `In the project as assets/${path.basename(file)} (${await facts(file)}). From ${url}`;
}

// The person's Library: what is in it, and one of its clips into the project.
function clips(editor, search) {
  const words = String(search || '').toLowerCase().split(/\s+/).filter(Boolean);
  const all = editor.core.library.list().filter((c) => fs.existsSync(c.file)), hit = all.filter((c) => { const s = [c.title, c.channel, c.login, c.game, ...(c.tags || []), c.note].join(' ').toLowerCase(); return words.every((w) => s.includes(w)); });
  if (!hit.length) return all.length ? `None of the ${all.length} clips in the Library match. Search with other words, or none to see them all.` : 'The Library is empty.';
  return [`${hit.length} in the Library${hit.length > 60 ? ', the first 60' : ''}: id | title | streamer | seconds`, ...hit.slice(0, 60).map((c) => `${c.id} | ${c.title} | ${c.channel || ''} | ${Math.round(c.duration || 0)}`)].join('\n');
}
async function useClip(editor, id, clip, ownBodies) {
  const before = new Set(editor.meta(id).clips.map((c) => c.name));
  if (!await editor.addClips(id, [String(clip)])) throw new Error('There is no such clip in the Library, or its file is gone.');
  await ownBodies(editor.dir(id)); // never a second name of the original
  const c = editor.meta(id).clips.find((x) => !before.has(x.name));
  return `In the project as assets/${c.name}.mp4 (${Math.round(c.duration)} s, ${c.width}x${c.height}).`;
}

// Free pictures and footage need no key, only a yes to the internet. What the person disconnected stays off.
const FREE = ['wikimedia-commons', 'nasa', 'internet-archive'];
function freeMedia(home) {
  const file = path.join(home, 'providers.json');
  let kept = {}; try { kept = JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { if (e.code !== 'ENOENT') return; }
  const add = FREE.filter((id) => kept.keys?.[id] === undefined && !kept.off?.includes(id));
  if (!add.length) return;
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(`${file}.part`, JSON.stringify({ ...kept, keys: { ...kept.keys, ...Object.fromEntries(add.map((id) => [id, ''])) } }), { mode: 0o600 }); fs.renameSync(`${file}.part`, file);
}

module.exports = { levelOf, publicLink, download, clips, useClip, freeMedia };
