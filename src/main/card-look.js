// How the title box of a vertical video looks (captions: caption-presets.js). short-draw.js draws it on a canvas (the Auto
// Clipper's cards and what they save); here the same looks are written as the editor's own text pages, so a card opened in
// the Editor looks as it did. Sizes are pixels of a picture 1080 on its short side, 10.8 of them a cqmin.
const P = require('./caption-presets');
const { wrap, inkOn, FONTS, FACES, CAPTION_STYLES, MAX, captionLook, captionRules, cardText, cardSize } = P;
const M = FONTS.montserrat.font, A = FONTS.archivo.font;
const HOOK_STYLES = {
  white: { name: 'White box', font: A, weight: 750, size: 62, fill: '#ffffff', text: '#111111' },
  dark: { name: 'Dark box', font: A, weight: 750, size: 62, fill: '#0e1419', text: '#ffffff' },
  color: { name: 'Color box', font: M, weight: 850, size: 60, fill: null, text: '#111111' },
  outline: { name: 'Outline', font: M, weight: 900, size: 74, text: '#ffffff', outline: 0.2 },
};
const TAG = { font: A, weight: 700, size: 40, outline: 0.16 };

// The outline of one line of words with round corners, which a page's own text outline can't have. It starts at the line's
// start, takes no room, and lies under the letters.
function outline(words, width, color) {
  const at = document.createElement('bt-outline'), svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.style.cssText = `display: inline-block; width: 1px; height: 1px; margin: 0 -1px -1px 0; overflow: visible; fill: none; stroke: ${color}; stroke-width: ${width}px; stroke-linejoin: round; text-transform: none; white-space: pre;`;
  at.style.cssText = 'position: relative; z-index: -1;';
  for (const w of words) { const t = svg.appendChild(document.createElementNS('http://www.w3.org/2000/svg', 'text')); t.setAttribute('x', String(w.x)); t.textContent = w.text; }
  at.attachShadow({ mode: 'open' }).append(svg);
  return at;
}
// Where the first line's letters stand (px from the top) in the card's picture: 0.35 of their size below the middle of the
// line, the whole around y and at least 20 px from the picture's edges.
function stands(px, line, rows, y, tall) {
  const high = line * rows;
  return Math.min(tall - high - 20, Math.max(20, y * tall - high / 2)) + line / 2 + px * 0.35;
}

const r = (x) => Math.round(x * 1000) / 1000, unit = (px) => r(px / 10.8);
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const hex = (c, d) => (/^#[0-9a-f]{6}$/i.test(c || '') ? c : d);

// Runs in a title's own page: its lines and size as the card has them. Looked at again when the words were changed.
function fitTitle(o) {
  const div = document.querySelector('div'), text = div.textContent;
  if (fitTitle.was === text || !text.trim()) return;
  fitTitle.was = text;
  const pen = document.createElement('canvas').getContext('2d'), wide = (t, px) => { pen.font = `${o.weight} ${px}px ${o.font}`; return pen.measureText(t).width; };
  const words = o.tag ? [{ text: text.trim() }] : text.trim().split('\n').flatMap((l, i) => l.trim().split(/\s+/).filter(Boolean).map((w, k) => ({ text: w, br: i > 0 && k === 0 })));
  const { px, room, rows } = wrap(words, o.px, o.room, wide, !o.tag), k = px / o.px, u = Math.min(innerWidth, innerHeight) / 1080, line = o.tag ? px : px * 1.42;
  Object.assign(div.style, { fontSize: `${px / 10.8}vmin`, width: `${(room + o.pad * k + 0.1) / 10.8}vmin`, textWrap: 'wrap', transform: 'none' });
  const probe = document.createElement('i'), first = div.querySelector('span');
  probe.style.cssText = 'display: inline-block; width: 0; height: 0; padding: 0;'; first.prepend(probe);
  const box = div.getBoundingClientRect(), now = probe.getBoundingClientRect().bottom - box.height / 2; probe.remove();
  div.style.transform = `translate(-50%, calc(-50% + ${stands(px, line, rows.length, o.y, innerHeight / u) * u - now}px))`;
  document.querySelector('.under')?.remove();
  if (!o.stroke) return;
  // The same lines again behind the title, only their outline to be seen.
  div.querySelector('span').style.webkitTextStrokeWidth = '0';
  const under = div.cloneNode(false), host = document.createElement('section');
  Object.assign(under.style, { whiteSpace: 'pre', zIndex: -1, position: 'absolute', isolation: 'isolate', left: '50%', top: getComputedStyle(div).top, width: div.style.width, textAlign: 'center', fontFamily: 'inherit' });
  rows.forEach((l, i) => { const hidden = document.createElement('span'); hidden.style.visibility = 'hidden'; hidden.textContent = l.words.map((w) => w.text).join(' '); under.append(...(i ? ['\n'] : []), outline(l.words.map((w) => ({ ...w, x: w.x * u })), px * o.stroke * u, '#000'), hidden); });
  const css = getComputedStyle(div); Object.assign(under.style, { font: css.font, lineHeight: css.lineHeight });
  host.className = 'under'; host.attachShadow({ mode: 'open' }).append(under); div.after(host);
}
// A text page with the title box, or a plain line for a name tag. a: { style, size, y, color } or { tag: true, y }.
function titlePage(text, a, faces = '') {
  const s = a.tag ? TAG : HOOK_STYLES[a.style] || HOOK_STYLES.white, boxed = s.outline === undefined, px = s.size * (a.size || 1);
  // With its padding a line's box is 1.42 of its letters' size high; the fonts' own heights are 1.088 and 1.219.
  const pad = r((1.42 - (s.font === A ? 1.088 : 1.219)) / 2 + 0.005);
  const look = boxed ? `padding: ${pad}em 0.42em; border-radius: 0.3em; background: ${s.fill || hex(a.color, '#ffe14a')}; -webkit-box-decoration-break: clone; box-decoration-break: clone;` : `-webkit-text-stroke: ${s.outline}em #000; paint-order: stroke fill;`;
  return `<!doctype html>\n<html>\n<head>\n<meta charset="utf-8">\n<style>\n${faces ? `${faces}\n` : ''}html, body { margin: 0; width: 100%; height: 100%; overflow: hidden; background: transparent; }\ndiv { position: absolute; left: 50%; top: ${r(a.y * 100)}%; transform: translate(-50%, -50%); width: ${unit(a.tag ? MAX : MAX - 60 + (boxed ? px * 0.84 : 0))}vmin; text-align: center; text-wrap: balance; white-space: pre-line; font: ${s.weight} ${unit(px)}vmin/1.42 ${s.font}; color: ${s.text || '#ffffff'}; }\nspan { ${look} }\n</style>\n</head>\n<body>\n<div><span>${esc(text)}</span></div>\n<script>\n${wrap}\n${outline}\n${stands}\n${fitTitle}\nconst fit = () => fitTitle(${JSON.stringify({ font: s.font, weight: s.weight, px, room: a.tag ? MAX : MAX - 60, pad: boxed ? px * 0.84 : 0, tag: !!a.tag, y: a.y, stroke: s.outline || 0 })});\nwindow.film = { ready: document.fonts.load(${JSON.stringify(`${s.weight} 80px ${s.font}`)}, document.querySelector('span').textContent).then(fit, fit), frame: fit };\n</script>\n</body>\n</html>\n`;
}
// A brand's end card (brand.js endLook) as a page over the whole picture. pic: its logo, seen from the page.
function endPage(e, pic, faces = '') {
  return `<!doctype html>\n<html>\n<head>\n<meta charset="utf-8">\n<style>\n${faces ? `${faces}\n` : ''}html, body { margin: 0; width: 100%; height: 100%; overflow: hidden; background: ${e.back}; }\nbody { display: flex; flex-direction: column; align-items: center; justify-content: center; gap: ${unit(e.gap)}vmin; }\nimg { width: ${unit(e.logo?.w || 0)}vmin; height: ${unit(e.logo?.h || 0)}vmin; }\ndiv { width: ${unit(MAX)}vmin; text-align: center; text-wrap: balance; font: ${e.weight} ${unit(e.px)}vmin/${e.line} ${e.font}, sans-serif; color: ${e.ink}; }\nspan { position: relative; top: ${e.nudge}em; }\n</style>\n</head>\n<body>\n${e.logo ? `<img src="${pic}" alt="">\n` : ''}${e.text ? `<div><span>${esc(e.text)}</span></div>\n` : ''}<script>window.film = { frame() {} };</script>\n</body>\n</html>\n`;
}
const fontOf = (a) => (a.font || (a.tag ? TAG : HOOK_STYLES[a.style] || HOOK_STYLES.white).font).split("'")[1];
// The @font-face rules of `css` (the editor's bt-fonts.css) a text needs, each with its file inside. file(name): its bytes.
function facesFor(css, family, text, file) {
  const codes = [...text].map((c) => c.codePointAt(0));
  return [...css.matchAll(/@font-face \{[^}]*\}/g)].map(([rule]) => rule).filter((rule) => rule.includes(`'${family}'`) && [...rule.matchAll(/U\+([0-9A-F]+)(?:-([0-9A-F]+))?/gi)].some(([, a, b]) => codes.some((c) => c > 32 && c >= parseInt(a, 16) && c <= parseInt(b || a, 16))))
    .map((rule) => rule.replace(/url\(fonts\/([\w.-]+)\)/, (_, name) => `url(data:font/woff2;base64,${file(name).toString('base64')})`)).join('\n');
}

module.exports = { wrap, outline, stands, FONTS, FACES, captionLook, inkOn, endPage, CAPTION_STYLES, HOOK_STYLES, MAX, captionRules, cardText, cardSize, titlePage, fontOf, facesFor };
