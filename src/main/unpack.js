// Unpacks a .tar.bz2 without any program from outside. Windows 10's own tar reads gzip but not bzip2: it looks for a bzip2 program that
// almost no PC has ("Can't initialize filter; unable to run program "bzip2 -d""). Runs in its own process, as it keeps one core busy.
// Reads and writes piece by piece, so a model of several hundred megabytes needs only a few megabytes of memory.
const fs = require('fs');
const path = require('path');
const { fork } = require('child_process');

const DAMAGED = 'The download is damaged. Try again.';
const damaged = () => new Error(DAMAGED);

// The sums bzip2 keeps of each block: CRC-32, highest bit first.
const CRC = new Int32Array(256).map((_, i) => { let c = i << 24; for (let k = 0; k < 8; k++) c = c & 0x80000000 ? (c << 1) ^ 0x04c11db7 : c << 1; return c; });
const QUICK = 11, LONGEST = 20; // bits of a code found in one look; the most a code may have

// Gives what is packed in the open file `fd` to `write`, in order. The buffer it gives is used again afterwards.
function bunzip2(fd, write) {
  const inp = Buffer.allocUnsafe(1 << 20), out = Buffer.allocUnsafe(1 << 20);
  let at = 0, end = 0, over = 0, buf = 0, cnt = 0, outAt = 0;
  const byte = () => {
    if (at === end) { at = 0; end = fs.readSync(fd, inp, 0, inp.length, null); if (!end) { if (++over > 8) throw damaged(); return 0; } }
    return inp[at++];
  };
  const bits = (n) => { while (cnt < n) { buf = (buf << 8) | byte(); cnt += 8; } cnt -= n; return (buf >>> cnt) & ((1 << n) - 1); }; // up to 24
  const long = () => ((bits(16) << 16) | bits(16)) | 0;

  const tt = new Uint32Array(900000), starts = new Int32Array(256), seen = new Uint8Array(256), order = new Uint8Array(256), lens = new Uint8Array(258);
  const tables = Array.from({ length: 6 }, () => ({ quick: new Uint16Array(1 << QUICK), limit: new Int32Array(LONGEST + 2), base: new Int32Array(LONGEST + 2), perm: new Uint16Array(258) }));
  const picks = new Uint8Array(32768);

  const makeTable = (t, n) => {
    const count = new Int32Array(LONGEST + 2); for (let i = 0; i < n; i++) count[lens[i]]++;
    let code = 0, k = 0; t.quick.fill(0);
    for (let l = 1; l <= LONGEST; l++) {
      t.base[l] = k - code; // a code of this length is the symbol perm[code + base]
      for (let s = 0; s < n; s++) if (lens[s] === l) {
        t.perm[k++] = s;
        if (l <= QUICK) { const from = code << (QUICK - l); t.quick.fill((s << 5) | l, from, from + (1 << (QUICK - l))); }
        code++;
      }
      if (code > 1 << l) throw damaged();
      t.limit[l] = count[l] ? code : 0; // codes of this length are below it
      code <<= 1;
    }
  };

  // One block, up to the point where its bytes are in `tt`. Returns how many there are.
  const readBlock = (most) => {
    const groups = bits(16); let used = 0;
    for (let i = 0; i < 16; i++) if (groups & (0x8000 >> i)) { const m = bits(16); for (let j = 0; j < 16; j++) if (m & (0x8000 >> j)) seen[used++] = i * 16 + j; }
    const nTables = bits(3), nPicks = bits(15), symbols = used + 2, stop = used + 1;
    if (!used || nTables < 2 || nTables > 6 || !nPicks) throw damaged();
    const mtf = [0, 1, 2, 3, 4, 5];
    for (let i = 0; i < nPicks; i++) { let j = 0; while (bits(1)) if (++j >= nTables) throw damaged(); const [v] = mtf.splice(j, 1); mtf.unshift(v); picks[i] = v; }
    for (let t = 0; t < nTables; t++) {
      let l = bits(5);
      for (let i = 0; i < symbols; i++) { for (;;) { if (l < 1 || l > LONGEST) throw damaged(); if (!bits(1)) break; l += bits(1) ? -1 : 1; } lens[i] = l; }
      makeTable(tables[t], symbols);
    }
    for (let i = 0; i < used; i++) order[i] = seen[i];
    starts.fill(0);
    let n = 0, pick = 0, left = 0, t = null, run = 0, weight = 1;
    for (;;) {
      if (!left) { if (pick >= nPicks) throw damaged(); t = tables[picks[pick++]]; left = 50; }
      left--;
      while (cnt < LONGEST) { buf = (buf << 8) | (at < end ? inp[at++] : byte()); cnt += 8; }
      const look = (buf >>> (cnt - LONGEST)) & 0xfffff, q = t.quick[look >>> (LONGEST - QUICK)];
      let s;
      if (q) { s = q >>> 5; cnt -= q & 31; } else {
        let l = QUICK + 1; while (l <= LONGEST && (look >>> (LONGEST - l)) >= t.limit[l]) l++;
        if (l > LONGEST) throw damaged();
        s = t.perm[(look >>> (LONGEST - l)) + t.base[l]]; cnt -= l;
      }
      if (s < 2) { if (weight > 1 << 20) throw damaged(); run += weight << s; weight <<= 1; continue; }
      if (run) {
        if (n + run > most) throw damaged();
        const b = order[0]; starts[b] += run; tt.fill(b, n, n + run); n += run; run = 0; weight = 1;
      }
      if (s === stop) return n;
      if (n >= most) throw damaged();
      const j = s - 1, b = order[j];
      if (j < 16) for (let k = j; k > 0; k--) order[k] = order[k - 1]; else order.copyWithin(1, 0, j);
      order[0] = b; starts[b]++; tt[n++] = b;
    }
  };

  // Puts the block's bytes back in order and its runs back to full length. Returns its sum.
  const writeBlock = (n, origin) => {
    if (origin >= n) throw damaged();
    for (let i = 0, sum = 0; i < 256; i++) { const c = starts[i]; starts[i] = sum; sum += c; }
    for (let i = 0; i < n; i++) tt[starts[tt[i] & 255]++] |= i << 8;
    let p = tt[origin] >>> 8, crc = -1, last = -1, same = 0;
    for (let i = 0; i < n; i++) {
      const e = tt[p], b = e & 255; p = e >>> 8;
      if (same === 4) {
        for (let k = b; k > 0; k--) { if (outAt === out.length) { write(out); outAt = 0; } out[outAt++] = last; crc = (crc << 8) ^ CRC[(crc >>> 24) ^ last]; }
        same = 0; last = -1; continue;
      }
      if (b === last) same++; else { same = 1; last = b; }
      if (outAt === out.length) { write(out); outAt = 0; }
      out[outAt++] = b; crc = (crc << 8) ^ CRC[(crc >>> 24) ^ b];
    }
    return ~crc;
  };

  // A file can be several packed ones after each other.
  for (let first = true; ; first = false) {
    if (!first) { bits(cnt % 8); if (!cnt && at === end) { at = 0; end = fs.readSync(fd, inp, 0, inp.length, null); if (!end) break; } }
    if (bits(24) !== 0x425a68) throw damaged(); // BZh
    const size = bits(8) - 48; if (size < 1 || size > 9) throw damaged();
    let all = 0;
    for (;;) {
      const a = bits(24), b = bits(24), sum = long();
      if (a === 0x177245 && b === 0x385090) { if (sum !== all) throw damaged(); break; }
      if (a !== 0x314159 || b !== 0x265359 || bits(1)) throw damaged(); // the last bit: a form given up in the nineties
      const origin = bits(24), got = writeBlock(readBlock(size * 100000), origin);
      if (got !== sum) throw damaged();
      all = ((all << 1) | (all >>> 31)) ^ got;
    }
  }
  if (outAt) write(out.subarray(0, outAt));
}

// Takes a tar piece by piece and writes its files and folders into `dir`, and nothing outside it.
function untar(dir) {
  const head = Buffer.alloc(512); let have = 0, left = 0, pad = 0, file = null, text = null, name = null, size = null, over = false, files = 0;
  const str = (a, n) => { const z = head.indexOf(0, a); return head.toString('utf8', a, z < 0 || z > a + n ? a + n : z); };
  const number = (a, n) => { if (head[a] & 0x80) { let v = head[a] & 0x7f; for (let i = a + 1; i < a + n; i++) v = v * 256 + head[i]; return v; } return parseInt(str(a, n).trim() || '0', 8); };
  const place = (n) => {
    const parts = n.split('/').filter((p) => p && p !== '.');
    if (/^\/|[\\:\0]/.test(n) || parts.includes('..')) throw new Error(`The download has a file in a place it may not be (${n}).`);
    return path.join(dir, ...parts);
  };
  const done = () => {
    if (file !== null) { fs.closeSync(file); file = null; files++; }
    if (!text) return;
    const { kind, parts } = text, all = Buffer.concat(parts); text = null;
    if (kind === 'L') name = all.toString('utf8').replace(/\0.*$/s, '');
    if (kind === 'x') for (let i = 0; i < all.length;) { // "length key=value\n"
      const gap = all.indexOf(32, i), long = Number(all.toString('latin1', i, gap)); if (gap < 0 || !(long > 0)) throw damaged();
      const line = all.toString('utf8', gap + 1, i + long - 1), eq = line.indexOf('='), key = line.slice(0, eq);
      if (key === 'path') name = line.slice(eq + 1); if (key === 'size') size = Number(line.slice(eq + 1));
      i += long;
    }
  };
  const header = () => {
    if (head.every((b) => !b)) { over = true; return; }
    let sum = 256; for (let i = 0; i < 512; i++) if (i < 148 || i > 155) sum += head[i];
    if (sum !== number(148, 8)) throw damaged();
    const kind = String.fromCharCode(head[156] || 48); left = number(124, 12);
    if (kind === 'L' || kind === 'x' || kind === 'g' || kind === 'K') { if (!(left < 1 << 20)) throw damaged(); text = { kind, parts: [] }; } else {
      const front = str(257, 5) === 'ustar' && head[262] === 0 ? str(345, 155) : '';
      const to = place(name ?? (front ? `${front}/${str(0, 100)}` : str(0, 100))); if (size !== null) left = size; name = size = null;
      if (kind === '5') { fs.mkdirSync(to, { recursive: true }); left = 0; } else if (kind === '0' || kind === '7') { fs.mkdirSync(path.dirname(to), { recursive: true }); file = fs.openSync(to, 'w'); } else throw new Error(`The download has a kind of file that can't be unpacked (${kind}).`);
    }
    if (!(left >= 0)) throw damaged();
    pad = (512 - (left % 512)) % 512; if (!left) done();
  };
  return {
    write(d) {
      for (let i = 0; i < d.length && !over;) {
        if (left) {
          const n = Math.min(left, d.length - i), part = d.subarray(i, i + n); i += n; left -= n;
          if (file !== null) for (let w = 0; w < n;) w += fs.writeSync(file, part, w); else if (text) text.parts.push(Buffer.from(part));
          if (!left) done();
        } else if (pad) { const n = Math.min(pad, d.length - i); i += n; pad -= n; } else {
          const n = Math.min(512 - have, d.length - i); d.copy(head, have, i, i + n); have += n; i += n;
          if (have === 512) { have = 0; header(); }
        }
      }
    },
    end() { if (file !== null) { fs.closeSync(file); file = null; throw damaged(); } if (left || have || text || !files) throw damaged(); },
  };
}

function unpackHere(pack, dir) {
  const fd = fs.openSync(pack, 'r');
  try { const tar = untar(dir); bunzip2(fd, (d) => tar.write(d)); tar.end(); } finally { fs.closeSync(fd); }
}

// Unpacks `pack` into the folder `dir`, in a process of its own.
const unpack = (pack, dir, { signal } = {}) => new Promise((resolve, reject) => {
  signal?.throwIfAborted();
  const p = fork(__filename, [pack, dir], { stdio: ['ignore', 'ignore', 'pipe', 'ipc'] });
  let err = '', said;
  const stop = () => p.kill(); signal?.addEventListener('abort', stop, { once: true });
  p.stderr.on('data', (d) => { err = (err + d).slice(-4000); });
  p.on('message', (m) => { said = m; });
  p.on('error', reject);
  p.on('close', (code) => {
    signal?.removeEventListener('abort', stop);
    if (signal?.aborted) return reject(new Error('Stopped.'));
    if (said?.done) return resolve();
    console.error('unpack', code, said?.error || err);
    reject(new Error(said?.code === 'ENOSPC' ? 'There is not enough free space on this computer to unpack the download.' : said?.error || "The download couldn't be unpacked. Try again."));
  });
});

if (require.main === module) {
  let m; try { unpackHere(process.argv[2], process.argv[3]); m = { done: true }; } catch (e) { m = { error: e.message, code: e.code }; }
  process.send(m, () => process.exit(m.done ? 0 : 1));
}

module.exports = { unpack, unpackHere, bunzip2 };
