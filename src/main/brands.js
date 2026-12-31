// The user's brands (what one is: brand.js). They live in the settings; logos are copied into the app's data, each under
// the print of what is in it, and stay there: an edit made earlier may still show one.
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const { tidyBrand } = require('./brand');
const SIG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

function readPng(bytes) {
  if (bytes.length < 33 || !bytes.subarray(0, 8).equals(SIG)) throw new Error('That is not a PNG picture. Save your logo as a PNG first.');
  const w = bytes.readUInt32BE(16), h = bytes.readUInt32BE(20);
  if (!w || !h || w > 8000 || h > 8000) throw new Error('That logo is too big. Use one up to 8000 pixels wide.');
  return { w, h, clear: [4, 6].includes(bytes[25]) || bytes.includes('tRNS') };
}

function brandsApi(core) {
  const dir = path.join(core.dataDir, 'brands'), list = () => core.settings.brands || [];
  const put = (next) => { core.settings.brands = next; core.save(); return next; };
  const one = (id) => { const b = list().find((x) => x.id === id); if (!b) throw new Error('That brand is not here anymore.'); return b; };
  core.brandFile = (file) => { if (!/^[0-9a-f]{40}\.png$/.test(file)) throw new Error('That logo is not here anymore.'); return path.join(dir, file); };
  // Called with a file the person chose in the system's own window. Says when the picture has no see-through parts.
  core.brandLogo = (id, from) => {
    if (fs.statSync(from).size > 10e6) throw new Error('That logo is too big. Use one under 10 MB.');
    const b = one(id), bytes = fs.readFileSync(from), { clear, ...size } = readPng(bytes), file = `${crypto.createHash('sha1').update(bytes).digest('hex')}.png`;
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, file), bytes);
    const brand = tidyBrand({ ...b, logo: { ...b.logo, file, ...size } });
    put(list().map((x) => (x.id === id ? brand : x)));
    return { brand, clear };
  };
  return {
    brandNew: () => {
      const names = new Set(list().map((b) => b.name)); let name = 'My brand'; for (let n = 2; names.has(name); n++) name = `My brand ${n}`;
      const b = tidyBrand({ id: crypto.randomUUID(), name, captions: { style: core.settings.captionStyle, color: core.settings.captionColor }, end: { on: true, text: 'Follow for more' } });
      put([...list(), b]);
      return b;
    },
    brandSave: (id, brand) => { const had = one(id), next = tidyBrand({ ...had, ...brand, id }); put(list().map((x) => (x.id === id ? next : x))); return next; },
    brandDelete: (id) => { put(list().filter((x) => x.id !== id)); },
    brandPicture: (file) => new Uint8Array(fs.readFileSync(core.brandFile(file))),
  };
}
module.exports = { brandsApi, readPng };
