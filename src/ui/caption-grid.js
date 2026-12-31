// The caption picker, the same one everywhere: caption-picker.jsx puts it in the app, CaptionStyles.tsx in the Editor. Plain page
// code, since those two have a React each. Every tile is drawn by caption-draw.js, saying the clip's own words.
import { CAPTION_STYLES, COLORS, FONTS, GROUPS, PRESETS, captionLook, keysOf, pickLook } from '../main/caption-presets.js';
import { drawCaptionLook, loadCaptionFonts, stateOf } from './caption-draw.js';

const SAMPLE = ['wait', 'that', 'was', 'insane'], W = 640, H = 320, SAY = 0.42;
const CSS = `
.btc { display: grid; gap: 10px; min-width: 0; font-size: 13px; color: var(--text, #eef0f4); text-align: left; }
.btc * { box-sizing: border-box; }
.btc button, .btc input, .btc select { font: inherit; color: inherit; }
.btc button { cursor: pointer; }
.btc-top { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; }
.btc input[type=text], .btc input[type=search], .btc select { min-height: 30px; padding: 3px 9px; border: 1px solid var(--line, #232733); border-radius: 7px; background: var(--ground, #0b0d12); min-width: 0; }
.btc-top input { flex: 1 1 130px; max-width: 240px; }
.btc .btc-chip { display: inline-flex; align-items: center; min-height: 28px; height: auto; padding: 2px 10px; border: 0; border-radius: 14px; background: transparent; color: var(--dim, #9299ab); font-size: 12.5px; white-space: nowrap; }
.btc .btc-chip:hover { color: var(--text, #eef0f4); } .btc .btc-chip[aria-pressed=true] { background: var(--raise, #1d212c); color: var(--text, #eef0f4); }
.btc-list { display: grid; align-content: start; gap: 10px; max-height: 340px; padding: 2px; margin: -2px; overflow-y: auto; overscroll-behavior: auto; } .btc-list h4 { margin: 0 0 5px; font-size: 12px; font-weight: 550; color: var(--dim, #9299ab); }
.btc-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(var(--btc-tile, 116px), 1fr)); gap: 7px; }
.btc-cell { position: relative; min-width: 0; }
.btc .btc-tile { display: grid; grid-template-rows: auto auto; justify-items: stretch; gap: 0; width: 100%; height: auto; min-height: 0; padding: 0; overflow: hidden; border: 0; border-radius: 8px; background: var(--ground, #0b0d12); box-shadow: inset 0 0 0 1px var(--line, #232733); color: var(--dim, #9299ab); font-size: 12px; line-height: 1.2; }
.btc-tile canvas, .btc-tile i { display: grid; place-items: center; width: 100%; height: auto; aspect-ratio: 2; background: linear-gradient(140deg, #4d5a6b, #333b49 60%, #5b5163); font-style: normal; }
.btc-tile i { background: var(--raise, #1d212c); font-size: 18px; }
.btc-tile span { padding: 5px 24px 6px 8px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; text-align: left; }
.btc .btc-tile[aria-pressed=true] { color: var(--text, #eef0f4); background: var(--raise, #1d212c); } .btc-tile[aria-pressed=true]::after { content: ''; position: absolute; inset: 0; border-radius: 8px; box-shadow: inset 0 0 0 2px var(--text, #ffd54a); pointer-events: none; }
.btc :is(button, input, select):focus-visible { outline: 2px solid var(--text, #ffd54a); outline-offset: 1px; }
.btc .btc-star { position: absolute; right: 1px; bottom: 0; width: 25px; min-width: 0; height: 26px; min-height: 0; padding: 0; border: 0; background: none; color: var(--dim, #9299ab); font-size: 14px; line-height: 26px; text-align: center; display: block; } .btc .btc-star:hover, .btc .btc-star[aria-pressed=true] { color: var(--text, #eef0f4); }
.btc-none { margin: 0; color: var(--dim, #9299ab); }
.btc-more { display: grid; gap: 8px; padding-top: 10px; border-top: 1px solid var(--line, #232733); }
.btc-row { display: grid; grid-template-columns: 92px minmax(0, 1fr); gap: 8px; align-items: center; min-height: 28px; } .btc-row > span:first-child { color: var(--dim, #9299ab); }
.btc-row > div { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; min-width: 0; } .btc-row input[type=range] { flex: 1; min-width: 60px; accent-color: var(--text, #ffd54a); } .btc-row output { min-width: 38px; text-align: right; font-variant-numeric: tabular-nums; color: var(--dim, #9299ab); }
.btc .btc-dot { width: 22px; min-width: 0; height: 22px; min-height: 0; padding: 0; border: 0; border-radius: 50%; box-shadow: inset 0 0 0 1px rgba(255,255,255,.25); } .btc .btc-dot[aria-pressed=true] { box-shadow: 0 0 0 2px var(--panel, #12141c), 0 0 0 4px var(--text, #eef0f4); }
.btc .btc-row input[type=color] { width: 30px; min-width: 0; height: 26px; min-height: 0; padding: 1px 2px; border: 1px solid var(--line, #232733); border-radius: 6px; background: none; }
.btc .btc-word { min-height: 26px; height: auto; padding: 2px 8px; border: 0; border-radius: 6px; background: var(--raise, #1d212c); font-size: 12.5px; } .btc .btc-word[aria-pressed=true] { background: var(--text, #eef0f4); color: #111; font-weight: 650; }
.btc .btc-do { min-height: 30px; height: auto; padding: 3px 12px; border: 0; border-radius: 7px; background: var(--raise, #1d212c); }
`;
const el = (tag, props = {}, ...kids) => {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) if (v !== undefined && v !== null) { if (k.startsWith('on')) n.addEventListener(k.slice(2), v); else if (k in n && typeof v !== 'string') n[k] = v; else n.setAttribute(k, v); }
  n.append(...kids); return n;
};
const same = (a, b) => ['style', 'font', 'text', 'color', 'size', 'y', 'words'].every((k) => a[k] === undefined || (b[k] ?? (k === 'size' ? 1 : undefined)) === a[k]);

// o: { value: the captions as they are, or null when off · choice: the tile that is on, when value doesn't tell · extras: [{ id, name, look }]
//   · off: show the Off tile · words: the clip's own · mine, favs · fields: ['font', 'size', 'text', 'color', 'y', 'words']
//   · line: { words: [{ text, key }], auto, toggle(n) }: the caption whose key word can be clicked
//   · pick(id, look) · change(patch, done) · save(name, look) · drop(id) · fav(id, on) }
export function captionGrid(host, first) {
  let o = first, q = '', group = 'All', tiles = [], gone = false, raf = 0, ready = false, built = '', naming = false;
  const style = el('style'); style.textContent = CSS;
  const search = el('input', { type: 'search', placeholder: 'Search styles', 'aria-label': 'Search caption styles', oninput: () => { q = search.value; list(); } });
  const chips = el('div', { class: 'btc-top', role: 'group', 'aria-label': 'Kinds of caption styles' }), grid = el('div', { class: 'btc-list' }), more = el('div', { class: 'btc-more' });
  const root = el('div', { class: 'btc' }, style, chips, grid, more);
  for (const type of ['keydown', 'keyup']) root.addEventListener(type, (e) => { if (e.target.matches('input[type=text], input[type=search]')) e.stopPropagation(); });
  host.append(root);
  const seen = new IntersectionObserver((all) => all.forEach((x) => { x.target.seen = x.isIntersecting; }));
  const chosen = () => o.choice ?? (o.value ? (o.mine || []).find((p) => same(p.look, o.value))?.id ?? o.value.style : 'off');

  function tile({ id, name, look, icon, hint }) {
    const on = chosen() === id, own = (o.mine || []).some((p) => p.id === id), fav = (o.favs || []).includes(id);
    const pic = look ? el('canvas', { width: 256, height: 128, 'aria-hidden': 'true' }) : el('i', { 'aria-hidden': 'true' }, icon);
    if (look) { tiles.push({ pic, look, id, fit: 1 }); seen.observe(pic); }
    const cell = el('div', { class: 'btc-cell' }, el('button', { type: 'button', class: 'btc-tile', 'data-caption-style': id, 'aria-pressed': String(on), title: hint, onclick: () => o.pick(id, id === 'off' ? null : CAPTION_STYLES[id] || own ? pickLook(id, o.value, o.mine) : look) }, pic, el('span', {}, name)));
    if (look && (own || CAPTION_STYLES[id]) && o.fav) cell.append(el('button', { type: 'button', class: 'btc-star', 'aria-pressed': String(fav), 'aria-label': `${fav ? 'Take out of' : 'Add to'} favorites: ${name}`, title: fav ? 'Take out of favorites' : 'Add to favorites', onclick: () => o.fav(id, !fav) }, fav ? '★' : '☆'));
    return cell;
  }
  function list() {
    seen.disconnect(); tiles = [];
    const mine = (o.mine || []).map((p) => ({ id: p.id, name: p.name, look: { ...p.look }, find: 'my preset mine' })), all = PRESETS.map((s) => ({ id: s.id, name: s.name, look: { style: s.id, color: s.color }, group: s.group, popular: s.popular, find: `${s.group} ${s.find || ''}` }));
    const favs = [...mine, ...all].filter((x) => (o.favs || []).includes(x.id)), names = ['All', ...(favs.length ? ['Favorites'] : []), ...(mine.length ? ['Mine'] : []), ...GROUPS];
    if (!names.includes(group)) group = 'All';
    if (!chips.contains(search)) chips.append(search);
    [...chips.children].slice(1).forEach((c) => c.remove());
    chips.append(...names.map((g) => el('button', { type: 'button', class: 'btc-chip', 'aria-pressed': String(g === group), onclick: () => { group = g; list(); } }, g)));
    const lead = [...(o.off ? [{ id: 'off', name: 'Off', icon: '✕' }] : []), ...(o.extras || [])], want = q.trim().toLowerCase();
    const part = (title, items) => (items.length ? [el('div', { class: 'btc-part' }, ...(title ? [el('h4', {}, title)] : []), el('div', { class: 'btc-grid', role: 'group', 'aria-label': title || 'Captions' }, ...items.map(tile)))] : []);
    const has = (x) => `${x.name} ${x.find}`.toLowerCase().includes(want), of = (g) => (g === 'Popular' ? all.filter((x) => x.popular) : all.filter((x) => x.group === g));
    let show;
    if (want) { const found = [...mine, ...all].filter(has); show = found.length ? part('', found) : [el('p', { class: 'btc-none' }, `No style called "${q.trim()}"`)]; }
    // Each style once: the popular ones first, the rest under their kind.
    else if (group === 'All') show = [...part('', lead), ...part('Favorites', favs), ...part('My presets', mine.filter((x) => !favs.includes(x))), ...part('Popular', of('Popular').filter((x) => !favs.includes(x))), ...GROUPS.slice(1).flatMap((g) => part(g, of(g).filter((x) => !x.popular && !favs.includes(x))))];
    else show = part('', group === 'Favorites' ? favs : group === 'Mine' ? mine : of(group));
    grid.replaceChildren(...show);
    paint(true);
  }

  // ---------- after picking ----------
  const FIELDS = {
    font: () => { const s = CAPTION_STYLES[o.value.style] || CAPTION_STYLES.pop, i = el('select', { 'aria-label': 'Caption font', onchange: () => o.change({ font: i.value || undefined }, true) }, el('option', { value: '' }, "The style's own"), ...Object.entries(FONTS).filter(([, f]) => f.font !== s.font).map(([id, f]) => el('option', { value: id }, f.name))); return ['Font', [i], () => { i.value = o.value.font || ''; }]; },
    size: () => slide('Size', 50, 200, (v) => `${v}%`, () => Math.round((o.value.size ?? 1) * 100), (v) => ({ size: v / 100 })),
    y: () => slide('Position', 3, 97, (v) => `${v}%`, () => Math.round((o.value.y ?? 0.66) * 100), (v) => ({ y: v / 100 })),
    words: () => slide('Words shown', 1, 8, String, () => o.value.words ?? 3, (v) => ({ words: v })),
    text: () => color('Text', 'text', () => o.value.text || (CAPTION_STYLES[o.value.style] || CAPTION_STYLES.pop).text),
    color: () => color('Stands out', 'color', () => o.value.color || (CAPTION_STYLES[o.value.style] || CAPTION_STYLES.pop).color),
  };
  function slide(name, min, max, say, get, set) {
    const out = el('output'), i = el('input', { type: 'range', min: String(min), max: String(max), step: '1', 'aria-label': `Caption ${name.toLowerCase()}`, oninput: () => { out.textContent = say(Number(i.value)); o.change(set(Number(i.value)), false); }, onchange: () => o.change(set(Number(i.value)), true) });
    return [name, [i, out], () => { if (document.activeElement !== i || !i.matches(':active')) i.value = String(get()); out.textContent = say(Number(i.value)); }];
  }
  function color(name, key, get) {
    const dots = COLORS.concat(key === 'text' ? ['#111111'] : []).map((c) => el('button', { type: 'button', class: 'btc-dot', style: `background: ${c}`, 'aria-label': `${name}: ${c}`, title: c, onclick: () => o.change({ [key]: c }, true) }));
    const i = el('input', { type: 'color', 'aria-label': `${name}: another color`, title: 'Another color', oninput: () => o.change({ [key]: i.value }, false), onchange: () => o.change({ [key]: i.value }, true) });
    return [name, [...dots, i], () => { const now = get().toLowerCase(); i.value = /^#[0-9a-f]{6}$/.test(now) ? now : '#ffffff'; dots.forEach((d) => d.setAttribute('aria-pressed', String(d.title === now))); }];
  }
  let sync = [];
  function adjust() {
    const now = !!o.value && !['off'].includes(o.choice), fields = o.fields || ['font', 'size', 'text', 'color', 'y', 'words'], line = o.line?.words.length ? o.line : null;
    more.hidden = !now; more.style.display = now ? '' : 'none';
    if (!now) return;
    const own = (o.mine || []).find((p) => p.id === chosen()), sign = JSON.stringify([fields, o.value.style, line?.words, line?.auto, own?.id, naming, !!o.save]);
    if (sign !== built) {
      built = sign; sync = [];
      const rows = fields.map((f) => { const [name, kids, set] = FIELDS[f](); sync.push(set); return el('div', { class: 'btc-row' }, el('span', {}, name), el('div', {}, ...kids)); });
      if (line) { const on = keysOf(line.words, line.auto); rows.unshift(el('div', { class: 'btc-row' }, el('span', { title: 'Click a word to make it stand out, or not' }, 'Key word'), el('div', {}, ...line.words.map((w, n) => el('button', { type: 'button', class: 'btc-word', 'aria-pressed': String(on.includes(n)), title: on.includes(n) ? 'Stands out. Click to make it like the others' : 'Click to make it stand out', onclick: () => o.line.toggle(n) }, w.text))))); }
      if (o.save) {
        const name = el('input', { type: 'text', maxlength: '40', placeholder: 'Name this preset', 'aria-label': 'Name of the preset', onkeydown: (e) => { if (e.key === 'Enter') { e.preventDefault(); keep(); } if (e.key === 'Escape') { naming = false; adjust(); } } });
        const keep = () => { if (!name.value.trim()) return; const { style: s, font, text, color: c, size, y, words } = { ...pickLook(o.value.style), ...o.value }; naming = false; o.save(name.value.trim(), { style: s, font, text, color: c, size, y, words }); adjust(); };
        rows.push(el('div', { class: 'btc-top' }, ...(naming ? [name, el('button', { type: 'button', class: 'btc-do', onclick: keep }, 'Save'), el('button', { type: 'button', class: 'btc-chip', onclick: () => { naming = false; adjust(); } }, 'Cancel')]
          : [el('button', { type: 'button', class: 'btc-do', 'data-caption-save': '', onclick: () => { naming = true; adjust(); more.querySelector('input[type=text]')?.focus(); } }, 'Save as my preset'), ...(own ? [el('button', { type: 'button', class: 'btc-chip', onclick: () => o.drop(own.id) }, `Delete "${own.name}"`)] : [])])));
      }
      more.replaceChildren(...rows);
    }
    sync.forEach((f) => f());
  }

  // ---------- the moving previews ----------
  const still = matchMedia('(prefers-reduced-motion: reduce)');
  let last = 0;
  function paint(now) {
    if (!ready || (now !== true && document.hidden)) return;
    const at = performance.now() / 1000, given = (o.words || []).filter(Boolean), said = given.length > 1 ? given : SAMPLE;
    for (const tile of tiles) {
      const { pic, look, id } = tile;
      if (now !== true && !pic.seen) continue;
      // The one that is on shows what was changed on it.
      const c = { ...look, ...(id === chosen() && o.value ? o.value : {}) }, s = captionLook(c), n = Math.min(said.length, Math.max(2, Math.min(4, c.words || s.words))), words = said.slice(0, n).map((text) => ({ text })), all = n * SAY + 0.9;
      const page = { from: 0, words: words.map((w, k) => ({ ...w, from: k * SAY })) }, t = still.matches ? n * SAY : at % all, ctx = pic.getContext('2d');
      const draw = () => { ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, pic.width, pic.height); ctx.setTransform(pic.width / W, 0, 0, pic.height / H, 0, 0); return drawCaptionLook(ctx, s, Math.min(1.2, c.size || 1) * tile.fit, words, stateOf(s, page, t), { W, H, y: 0.5 }); };
      // Made smaller when it is too tall for its tile.
      for (let i = 0, at = draw(); i < 4 && at?.h > H * 0.88; i++) { tile.fit *= Math.max(0.5, (H * 0.88) / at.h); at = draw(); }
    }
  }
  const loop = (ms) => { if (gone) return; raf = requestAnimationFrame(loop); if (still.matches || ms - last < 50) return; last = ms; paint(); };
  Promise.resolve(o.fonts).then(loadCaptionFonts).then(() => { ready = true; paint(true); });
  const keysFor = () => JSON.stringify([chosen(), o.mine, o.favs, o.extras, o.off, o.words]);
  let was = keysFor();
  list(); adjust(); { const on = grid.querySelector('.btc-tile[aria-pressed=true]'); if (on) grid.scrollTop = on.getBoundingClientRect().top - grid.getBoundingClientRect().top - 40; } raf = requestAnimationFrame(loop);
  const draw = () => { const now = keysFor(); if (now !== was) { was = now; const back = root.contains(document.activeElement) && document.activeElement.dataset?.captionStyle; list(); if (back) grid.querySelector(`[data-caption-style="${CSS_ID(back)}"]`)?.focus({ preventScroll: true }); } adjust(); if (still.matches) paint(true); };
  // Words typed and then a style pressed: the words change these tiles while the button is down, and a tile taken away
  // under the pointer is never clicked. So they are drawn again after the click.
  let down = false, late = false;
  const up = () => setTimeout(() => { down = false; if (late && !gone) { late = false; draw(); } });
  root.addEventListener('pointerdown', () => { down = true; for (const e of ['pointerup', 'pointercancel']) window.addEventListener(e, up, { once: true }); }, true);
  return {
    update(next) { o = next; if (!down) draw(); else late = true; },
    destroy() { gone = true; cancelAnimationFrame(raf); seen.disconnect(); root.remove(); },
  };
}
const CSS_ID = (s) => String(s).replace(/["\\]/g, '\\$&');
