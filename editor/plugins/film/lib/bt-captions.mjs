// Made by scripts/build-captions.mjs from src/main/caption-presets.js, src/ui/caption-draw.js and src/ui/caption-grid.js. Change those.
var __create = Object.create;
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __getProtoOf = Object.getPrototypeOf;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __commonJS = (cb, mod) => function __require() {
  try {
    return mod || (0, cb[__getOwnPropNames(cb)[0]])((mod = { exports: {} }).exports, mod), mod.exports;
  } catch (e) {
    throw mod = 0, e;
  }
};
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toESM = (mod, isNodeMode, target) => (target = mod != null ? __create(__getProtoOf(mod)) : {}, __copyProps(
  // If the importer is in node compatibility mode or this is not an ESM
  // file that has been converted to a CommonJS file using a Babel-
  // compatible transform (i.e. "__esModule" has not been set), then set
  // "default" to the CommonJS "module.exports" for node compatibility.
  isNodeMode || !mod || !mod.__esModule ? __defProp(target, "default", { value: mod, enumerable: true }) : target,
  mod
));

// src/main/caption-presets.js
var require_caption_presets = __commonJS({
  "src/main/caption-presets.js"(exports, module) {
    var M = "'Montserrat Variable', sans-serif";
    var A = "'Archivo Variable', sans-serif";
    var SANS = 'ui-sans-serif, system-ui, -apple-system, "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", "Helvetica Neue", Arial, sans-serif';
    var FONTS4 = {
      montserrat: { name: "Montserrat", font: M, base: 88 },
      archivo: { name: "Archivo", font: A, base: 88 },
      anton: { name: "Anton", font: "'Anton'", base: 112, weight: 400, nudge: -0.074 },
      luckiest: { name: "Luckiest Guy", font: "'Luckiest Guy'", base: 96, weight: 400, nudge: 0.147 },
      bangers: { name: "Bangers", font: "'Bangers'", base: 116, weight: 400 },
      poppins: { name: "Poppins", font: "'Poppins'", base: 84, weight: 600 },
      bowlby: { name: "Bowlby One", font: "'Bowlby One'", base: 76, weight: 400 },
      russo: { name: "Russo One", font: "'Russo One'", base: 90, weight: 400 },
      fredoka: { name: "Fredoka", font: "'Fredoka'", base: 94, weight: 600 },
      neon: { name: "Tilt Neon", font: "'Tilt Neon'", base: 96, weight: 400 },
      courier: { name: "Courier Prime", font: "'Courier Prime'", base: 88, weight: 700 },
      system: { name: "This computer's font", font: SANS, base: 88 }
    };
    var FACES2 = Object.fromEntries(Object.values(FONTS4).map((f) => [f.font, f]));
    var YELLOW = "#ffe14a";
    var SOFT = [[0, 0.04, 0.22, "rgba(0,0,0,0.85)"]];
    var NONE = [];
    var GROUPS3 = ["Popular", "Clean", "Bold", "Boxed", "Fun"];
    var PRESETS4 = [
      { id: "key", name: "Key word", group: "Bold", popular: true, words: 4, font: M, weight: 900, size: 84, upper: true, outline: 0.2, color: "#ffd60a", mark: "key", enter: "page", find: "yellow red orange highlight white" },
      { id: "pop", name: "Pop", group: "Bold", popular: true, font: M, weight: 900, size: 88, upper: true, outline: 0.2, mark: "color", enter: "page", find: "karaoke yellow" },
      { id: "bubble", name: "Bubble pop", group: "Fun", popular: true, font: FONTS4.luckiest.font, weight: 400, size: 84, outline: 0.16, color: "#ffd54a", shadow: [[0, 0.05, 0.2, "rgba(0,0,0,0.6)"]], mark: "color", enter: "word", find: "word pop chunky each word" },
      { id: "glass", name: "Glass box", group: "Boxed", popular: true, words: 5, font: A, weight: 650, size: 60, line: 1.26, box: { color: "rgba(10,12,18,0.62)", x: 0.45, y: 0.24, r: 0.36, one: true }, mark: "none", enter: "none", find: "see through dark subtitle" },
      { id: "sing", name: "Sing along", group: "Clean", popular: true, words: 5, font: M, weight: 800, size: 74, outline: 0.12, color: "#4dffa1", mark: "sing", enter: "none", find: "karaoke lyrics color" },
      { id: "stack", name: "Stacked", group: "Bold", popular: true, words: 5, y: 0.6, font: M, weight: 800, size: 62, upper: true, outline: 0.14, color: "#ff8a1f", bigFont: FONTS4.anton.font, mark: "stack", enter: "page", find: "big key word orange two sizes" },
      { id: "clean", name: "Clean", group: "Clean", font: A, weight: 650, size: 68, shadow: SOFT, mark: "none", enter: "none", find: "simple shadow" },
      { id: "plain", name: "Plain", group: "Clean", font: SANS, weight: 500, size: 76, outline: 0.055, ink: "rgba(0,0,0,0.84)", spacing: 0.04, line: 1.45, color: "#ffd54a", shadow: [[0, 0.05, 0.22, "rgba(0,0,0,0.72)"]], mark: "said", enter: "none", find: "system words light up" },
      { id: "fine", name: "Fine line", group: "Clean", words: 4, font: FONTS4.poppins.font, weight: 600, size: 66, outline: 0.09, mark: "none", enter: "none", find: "thin outline" },
      { id: "lower", name: "Lower third", group: "Clean", words: 6, y: 0.82, font: A, weight: 600, size: 46, line: 1.3, shadow: [[0, 0.03, 0.25, "rgba(0,0,0,0.9)"]], left: true, mark: "none", enter: "none", find: "small minimal bar news" },
      { id: "punch", name: "Punch", group: "Bold", font: FONTS4.anton.font, weight: 400, size: 112, upper: true, outline: 0.14, mark: "color", enter: "page", find: "tall" },
      { id: "big", name: "Big one-word", group: "Bold", font: FONTS4.anton.font, weight: 400, size: 151, upper: true, outline: 0.09, spacing: 0.01, line: 1.15, shadow: [[0, 0.05, 0.2, "rgba(0,0,0,0.6)"]], mark: "none", enter: "one", find: "one word at a time huge" },
      { id: "center", name: "Center block", group: "Bold", words: 4, y: 0.5, font: FONTS4.bowlby.font, weight: 400, size: 104, upper: true, line: 1.02, width: 780, outline: 0.1, shadow: [[0.05, 0.07, 0, "#000000"]], mark: "none", enter: "page", find: "heavy middle fat" },
      { id: "loud", name: "Loud", group: "Bold", font: FONTS4.bangers.font, weight: 400, size: 116, upper: true, outline: 0.16, mark: "color", enter: "page", find: "comic" },
      { id: "box", name: "Box", group: "Boxed", popular: true, font: M, weight: 800, size: 78, outline: 0.12, mark: "box", enter: "page", find: "moving highlight behind word" },
      { id: "karaoke", name: "Karaoke box", group: "Boxed", font: SANS, weight: 800, size: 70, outline: 0.1, line: 1.35, color: "#ffd54a", shadow: [[0, 0.05, 0.2, "rgba(0,0,0,0.6)"]], mark: "box", pad: 0.11, enter: "none", find: "moving jumps" },
      { id: "marker", name: "Marker", group: "Boxed", font: SANS, weight: 800, size: 70, outline: 0.1, line: 1.35, color: "#ffd54a", shadow: [[0, 0.05, 0.2, "rgba(0,0,0,0.6)"]], mark: "run", enter: "none", find: "highlighter pen" },
      { id: "block", name: "Color block", group: "Boxed", words: 4, font: M, weight: 850, size: 66, upper: true, line: 1.34, box: { color: "tint", x: 0.34, y: 0, r: 0.14 }, mark: "none", enter: "page", find: "solid yellow label" },
      { id: "comic", name: "Comic", group: "Fun", font: FONTS4.luckiest.font, weight: 400, size: 96, upper: true, outline: 0.2, mark: "color", enter: "page", find: "cartoon" },
      { id: "bounce", name: "Bounce", group: "Fun", font: FONTS4.bangers.font, weight: 400, size: 92, outline: 0.13, spacing: 0.04, color: "#ffd54a", shadow: [[0, 0.05, 0.2, "rgba(0,0,0,0.6)"]], mark: "color", enter: "hop", find: "hop jump" },
      { id: "gaming", name: "Game over", group: "Fun", popular: true, font: FONTS4.russo.font, weight: 400, size: 92, upper: true, lean: 0.2, outline: 0.14, color: "#5dffe0", shadow: [[0.09, 0.1, 0, "#7a2cff"]], mark: "color", enter: "page", find: "gaming italic slanted heavy" },
      { id: "neon", name: "Neon", group: "Fun", font: FONTS4.neon.font, weight: 400, size: 92, color: "#ff4fd8", mark: "glow", enter: "none", find: "glow light sign" },
      { id: "pastel", name: "Soft pastel", group: "Fun", words: 4, font: FONTS4.fredoka.font, weight: 600, size: 72, line: 1.4, text: "#54405f", color: "#e0418f", box: { color: "#ffe0ef", x: 0.42, y: 0, r: 0.6 }, mark: "color", enter: "page", find: "rounded cute pink" },
      { id: "type", name: "Typewriter", group: "Fun", words: 5, font: FONTS4.courier.font, weight: 700, size: 70, line: 1.25, outline: 0.12, color: "#ffffff", left: true, mark: "none", enter: "type", find: "typing letters mono" }
    ].map((p) => ({ text: "#ffffff", color: YELLOW, outline: 0, ink: "#000000", shadow: NONE, box: null, spacing: 0, line: 1.2, lean: 0, width: 900, words: 3, y: 0.66, ...p, nudge: FACES2[p.font].nudge }));
    var CAPTION_STYLES3 = Object.fromEntries(PRESETS4.map((p) => [p.id, p]));
    var FIRST2 = ["pop", "box", "punch", "comic", "loud", "clean"];
    var EDITOR_WAS2 = { clean: "plain", pop: "bubble", karaoke: "karaoke", bounce: "bounce", marker: "marker", big: "big" };
    var MAX2 = 900;
    var HEX = /^#[0-9a-f]{6}$/i;
    var COLORS3 = ["#ffe14a", "#ff8a1f", "#ff5a5a", "#ff7bd5", "#4ad8ff", "#3dff7f", "#ffffff"];
    var PEOPLE = ["#4ad8ff", "#ff9bdc", "#7dff9e", "#ffb14a"];
    var inkOf3 = (who, own) => who > 0 ? PEOPLE[(who - 1) % PEOPLE.length] : own;
    var inkOn3 = (c) => {
      const [r2, g, b] = [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));
      return r2 * 0.299 + g * 0.587 + b * 0.114 > 140 ? "#111111" : "#ffffff";
    };
    function captionLook4(c) {
      const s = CAPTION_STYLES3[c.style] || CAPTION_STYLES3.pop, font = FONTS4[c.font]?.font, look = { ...s, text: HEX.test(c.text || "") ? c.text : s.text, tint: HEX.test(c.color || "") ? c.color : s.color };
      if (!font || font === s.font) return look;
      const f = FACES2[font];
      return { ...look, font, bigFont: void 0, weight: f.weight || (s.weight === 400 ? 900 : s.weight), size: Math.round(s.size * f.base / FACES2[s.font].base), nudge: f.nudge };
    }
    function pickLook3(id, was, mine = []) {
      const own = mine.find((p) => p.id === id);
      if (own) return { font: void 0, text: void 0, ...own.look };
      const s = CAPTION_STYLES3[id], from = CAPTION_STYLES3[was?.style] || CAPTION_STYLES3.pop, kept = (k, usual) => was?.[k] != null && was[k] !== usual ? was[k] : null;
      return s && { style: id, font: void 0, text: void 0, color: s.color, size: kept("size", 1) ?? 1, words: kept("words", from.words) ?? s.words, y: kept("y", from.y) ?? s.y };
    }
    function autoLook2(choice, base, { brand, mine = [], tweak } = {}) {
      const auto = { ...base, ...brand };
      if (!choice || choice === "auto" || choice === "off") return auto;
      let changed = null;
      try {
        changed = JSON.parse(tweak || "null");
      } catch {
      }
      const { style: of, ...more } = changed || {}, over = of === choice ? more : {};
      if (FIRST2.includes(choice)) return { ...auto, font: void 0, style: choice, ...over };
      const look = pickLook3(choice, { ...base, size: base.size }, mine);
      return look ? { ...base, ...look, ...over } : auto;
    }
    var brandLook2 = (was, brand, own) => !own ? { ...was, font: void 0, text: void 0, ...brand } : FIRST2.includes(was.style) ? { ...was, ...brand, style: was.style, font: void 0 } : { ...was };
    var LOOK_KEYS = {
      style: (v) => CAPTION_STYLES3[v] ? v : "pop",
      font: (v) => FONTS4[v] ? v : void 0,
      text: (v) => HEX.test(v || "") ? v : void 0,
      color: (v) => HEX.test(v || "") ? v : void 0,
      size: (v) => v > 0 ? Math.min(2, Math.max(0.5, v)) : void 0,
      y: (v) => v > 0 ? Math.min(0.97, Math.max(0.03, v)) : void 0,
      words: (v) => v > 0 ? Math.min(8, Math.max(1, Math.round(v))) : void 0
    };
    var tidyPreset2 = (p) => ({ id: p.id, name: String(p.name || "").trim().slice(0, 40) || "My captions", look: Object.fromEntries(Object.entries(LOOK_KEYS).map(([k, f]) => [k, f(p.look?.[k])]).filter(([, v]) => v !== void 0)) });
    var SMALL = new Set("a an the and or but so if of to in on at by for from with as is am are was were be been being it its it's this that these those there here i i'm i'll i've i'd you you're your yours he he's his him she she's her hers we we're our us they they're their them my mine me do does did done doing don't didn't doesn't have has had having not no yes yeah yep nah just like really very well oh uh um uhm hey ok okay what when where who why how which than then too also can can't could would should will won't gonna wanna gotta got get go going goes went say said says know think mean see look let let's some any all one thing things out up down over into about because cause 'cause right now still even ever only more most much many lot".split(" "));
    var HOT = new Set("never always insane crazy wild best worst biggest money free win won lost lose dead die died kill killed secret truth lie lied love hate huge million billion thousand first last literally actually everything nothing nobody everyone impossible perfect wrong broke banned scared fire clutch cooked goat unbelievable".split(" "));
    var bareWord = (w) => String(w).replace(/^[^\p{L}\p{N}$€£]+|[^\p{L}\p{N}%]+$/gu, "");
    function pickKey2(texts) {
      let best = -1, most = 0;
      texts.forEach((raw, i) => {
        const w = bareWord(raw), low = w.toLowerCase().replace(/’/g, "'");
        if (!w || SMALL.has(low) && !/\d/.test(w)) return;
        const loud = w.length > 2 && w === w.toUpperCase() && w !== w.toLowerCase() && texts.some((t) => t !== t.toUpperCase());
        const score = Math.min(12, [...w].length) + (/\d/.test(w) ? 9 : 0) + (HOT.has(low) ? 6 : 0) + (loud ? 4 : 0) + (/!/.test(raw) ? 1 : 0);
        if (score >= most) {
          most = score;
          best = i;
        }
      });
      return best;
    }
    var keysOf4 = (words, auto) => words.some((w) => w.key !== void 0) ? words.flatMap((w, i) => w.key ? [i] : []) : auto ? [pickKey2(words.map((w) => w.text))].filter((i) => i >= 0) : [];
    var POP3 = 5;
    var BEATS = { word: 8, hop: 12, one: 6, type: 14 };
    var beatsOf3 = (look) => BEATS[look.enter] || (look.mark === "run" ? 8 : 0);
    var steps3 = (t, from, most) => Math.max(0, Math.min(most, Math.floor((t - from) * 30 + 1e-3)));
    function changesAt2(ids, from, words) {
      const looks = ids.map((id) => CAPTION_STYLES3[id]).filter(Boolean), beats = Math.max(0, ...looks.map(beatsOf3)), pop = looks.some((l) => l.enter === "page") ? POP3 : 0;
      const run = (t, n) => Array.from({ length: n }, (_, k) => t + (k + 1 - 1e-3) / 30);
      return [...run(from, pop), ...[from, ...words].flatMap((t) => [t - 1e-6, ...run(t, beats)])];
    }
    var SHRINK = 0.6;
    var signs = (text) => typeof Intl === "object" && Intl.Segmenter ? [...new Intl.Segmenter().segment(text)].map((x) => x.segment) : [...text];
    function pieces2(w, room, wide) {
      if (wide(w.text) <= room) return [w];
      const out = [""];
      for (const s of signs(w.text)) {
        if (out.at(-1) && wide(out.at(-1) + s) > room) out.push("");
        out[out.length - 1] += s;
      }
      return out.map((text, i) => ({ ...w, text, br: i ? true : w.br }));
    }
    function wrap3(words, px, room, wide, even) {
      const widest = Math.max(...words.map((w) => wide(w.text, px)));
      if (widest > room) {
        px = Math.max(Math.floor(px * room / widest), even ? Math.floor(px * SHRINK) : 0);
        if (even && words.some((w) => wide(w.text, px) > room)) words = words.flatMap((w) => pieces2(w, room, (t) => wide(t, px)));
      }
      const space = wide(" ", px), sizes = words.map((w) => wide(w.text, px));
      const fill = (max) => {
        const rows = [{ words: [], width: 0 }];
        words.forEach((w, i) => {
          let l = rows[rows.length - 1];
          if (l.words.length && (w.br || l.width + space + sizes[i] > max)) rows.push(l = { words: [], width: 0 });
          const x = l.words.length ? l.width + space : 0;
          l.words.push({ ...w, x, width: sizes[i] });
          l.width = x + sizes[i];
        });
        return rows;
      };
      let best = { rows: fill(room), px, room };
      if (!even || best.rows.length < 2 || words.some((w) => w.br)) return best;
      const most = best.rows.length;
      for (let m = room - 60; m > room * 0.5; m -= 40) {
        if (Math.max(...sizes) > m) break;
        const rows = fill(m);
        if (rows.length > most) break;
        best = { rows, px, room: m };
      }
      return best;
    }
    var r = (x) => Math.round(x * 1e3) / 1e3;
    var unit = (px) => r(px / 10.8);
    var hex = (c, d) => HEX.test(c || "") ? c : d;
    var shadowCss = (list) => list.map(([x, y, b, c]) => `${x}em ${y}em ${b}em ${c}`).join(", ") || "none";
    function varsFor(s) {
      return { "--color": s.text, "--stroke": `${s.outline}em`, "--stroke-color": s.ink, "--shadow": shadowCss(s.shadow), "--box": "transparent", "--box-pad": "0", "--box-radius": "0", "--spacing": `${s.spacing}em`, "--italic": "normal", "--weight": String(s.weight), "--font": s.font, "text-transform": s.upper ? "uppercase" : "none" };
    }
    function captionRules2(c) {
      const s = captionLook4(c), size = unit(s.size * (c.size || 1)), { "text-transform": upper, ...vars } = varsFor(s);
      const mid = `translateY(calc(50% - 25cqh + var(--bt-shift, ${s.nudge || 0}em)))`;
      return `::cue { ${Object.entries(vars).map(([k, v]) => `${k}: ${v}`).join("; ")}; --size: ${size}cqmin; --bt-card: ${size}; --bt-preset: ${s.id}; --bt-words: ${c.words || s.words};${s.bigFont ? ` --bt-font2: ${s.bigFont};` : ""} --wfx-color: ${s.tint}; line-height: 1.2; max-width: ${unit(MAX2)}cqmin; text-wrap: balance; overflow-wrap: normal; transform: ${mid}; text-transform: ${upper}; }`;
    }
    var norm = (s) => s.trim().replace(/\s+/g, " ").replace(/\s*;$/, "");
    var COLOR = "(rgba?\\([^)]*\\)|#[0-9a-f]{3,8}|[a-z]+)";
    function lookFromCss3(get) {
      const s = CAPTION_STYLES3[norm(get("--bt-preset") || "")];
      if (!s || !/^(none)?$/.test(norm(get("--fill") || ""))) return null;
      const was = varsFor(s), now = (k) => {
        const v = norm(get(k) || "");
        return v && v !== norm(was[k]) ? v : null;
      }, em = (v, d) => {
        const n = parseFloat(v);
        return Number.isFinite(n) ? n : d;
      };
      const out = { ...s, tint: norm(get("--wfx-color") || "") || s.color };
      if (now("--color")) out.text = now("--color");
      if (now("--stroke")) out.outline = em(now("--stroke"), s.outline);
      if (now("--stroke-color")) out.ink = now("--stroke-color");
      if (now("--shadow")) out.shadow = [...now("--shadow").matchAll(new RegExp(`(-?[\\d.]+)(?:em)? (-?[\\d.]+)(?:em)? ([\\d.]+)(?:em)? ${COLOR}`, "gi"))].map((m) => [+m[1], +m[2], +m[3], m[4]]);
      if (now("--box")) out.box = { ...s.box || { x: 0.35, y: 0.1, r: em(now("--box-radius"), 0), one: true }, color: now("--box") };
      if (now("--spacing")) out.spacing = em(now("--spacing"), 0);
      if (now("--italic")) out.italic = /italic/.test(now("--italic"));
      if (now("--weight")) out.weight = now("--weight") === "bold" ? 700 : Number(now("--weight")) || s.weight;
      const font = norm(get("--font") || "");
      if (font && font !== norm(s.font)) {
        out.font = font;
        out.bigFont = void 0;
      }
      if (now("text-transform")) {
        out.upper = now("text-transform") === "uppercase";
        out.lower = now("text-transform") === "lowercase";
      }
      return out;
    }
    var ours = (prelude) => /^::cue(\(:|\(\[|$)/.test(prelude) || /^@keyframes (wfx|bt)-/.test(prelude);
    function lookOfVtt2(vtt) {
      const css = vtt.styles.join("\n"), id = /--bt-preset: ([\w-]+)/.exec(css)?.[1], s = CAPTION_STYLES3[id], at = Number(/viewportanchor:[\d.]+%,([\d.]+)%/.exec(vtt.regions[0] || "")?.[1]), one = (k) => new RegExp(`${k}: ([^;}]+)`).exec(css)?.[1]?.trim();
      if (!s) return null;
      const font = Object.entries(FONTS4).find(([, f]) => f.font === one("--font")), own = font && font[1].font !== s.font ? font[0] : void 0, base = captionLook4({ style: id, font: own }).size;
      return { style: id, ...own ? { font: own } : {}, ...one("[^-]--color") !== s.text ? { text: hex(one("[^-]--color"), void 0) } : {}, color: hex(one("--wfx-color"), s.color), size: Math.round(parseFloat(one("--size")) * 10.8 / base * 100) / 100 || 1, y: at / 100 || s.y, words: Number(one("--bt-words")) || s.words };
    }
    function cardVtt2(vtt, c, lib) {
      const id = /\bid:(\S+)/.exec(vtt.regions[0] || "")?.[1] || "main", kept = lib.cssRules(vtt.styles.join("\n")).filter((x) => !ours(norm(x.prelude))).map((x) => `${norm(x.prelude)} {${x.block}}`);
      return {
        ...vtt,
        regions: [`id:${id}
width:100%
lines:8
regionanchor:50%,50%
viewportanchor:50%,${r(c.y * 100)}%`, ...vtt.regions.slice(1)],
        styles: [[captionRules2(c), ...kept].join("\n")],
        cues: vtt.cues.map((q) => ({ ...q, .../\b(region|line):/.test(q.settings || "") ? {} : { settings: `${q.settings || ""} region:${id}`.trim() }, .../<\d+:\d{2}/.test(q.text) ? {} : { text: lib.timedText(lib.cuePlain(q.text), q.start, q.end) } }))
      };
    }
    var cardText2 = (text, c, lib) => lib.writeVtt(cardVtt2(lib.readVtt(text), c, lib));
    function pickVtt2(vtt, id, lib, mine) {
      const was = lookOfVtt2(vtt), line = Number(/viewportanchor:[\d.]+%,([\d.]+)%/.exec(vtt.regions[0] || "")?.[1]), look = pickLook3(id, was, mine);
      if (!look) return vtt;
      const card = /--bt-card/.test(vtt.styles.join("\n")), own = mine?.some((p) => p.id === id) && look.y, y = own || (was || look.y !== 0.66 ? look.y : line ? card ? line / 100 : Math.max(0.1, line / 100 - 0.06) : look.y);
      const next = cardVtt2(vtt, { ...look, y }, lib);
      return was || own ? regroup2(next, look.words || CAPTION_STYLES3[look.style].words, lib) : next;
    }
    function wordsOf3(cue, lib) {
      const out = [];
      const walk = (nodes, t, key, who) => nodes.forEach((n) => {
        const at = n.t ?? t, k = n.type === "tag" && n.classes.includes("key") ? true : n.type === "tag" && n.classes.includes("nokey") ? false : key, p = n.type === "tag" && Number(n.classes.find((c) => /^who\d+$/.test(c))?.slice(3)) || who;
        if (n.type === "tag") return walk(n.children, at, k, p);
        n.text.split(/(\s+)/).forEach((s) => {
          if (/\n/.test(s) && out.length) out.br = true;
          if (s.trim()) {
            out.push({ text: s, from: at, ...k === void 0 ? {} : { key: k }, ...p ? { who: p } : {}, ...out.br ? { br: true } : {} });
            out.br = false;
          }
        });
      });
      walk(lib.cueNodes(cue.text), cue.start, void 0);
      delete out.br;
      return out;
    }
    var classOf = (w) => [...w.key === void 0 ? [] : [w.key ? "key" : "nokey"], ...w.who ? [`who${w.who}`] : []].join(".");
    var cueText = (words, lib) => words.map((w, i) => `${w.br ? "\n" : i ? " " : ""}<${lib.vttTime(w.from)}>${classOf(w) ? `<c.${classOf(w)}>${lib.cueEscape(w.text)}</c>` : lib.cueEscape(w.text)}`).join("");
    function toggleKey2(words, n, auto) {
      const on = keysOf4(words, auto), picked = words.some((w) => w.key !== void 0);
      return words.map((w, i) => ({ ...w, key: i === n ? !on.includes(i) : picked && on.includes(i) }));
    }
    function clickKey2(list, page, n, auto) {
      const set = new Map(toggleKey2(page, n, auto).map((w) => [w.i, w.key]));
      return list.map((w, i) => set.has(i) ? { ...w, key: set.get(i) } : w);
    }
    var autoKey2 = (style) => ["key", "stack"].includes(CAPTION_STYLES3[style]?.mark);
    var withKey2 = (vtt, cueId, n, auto, lib) => ({ ...vtt, cues: vtt.cues.map((q) => q.id === cueId ? { ...q, text: cueText(toggleKey2(wordsOf3(q, lib), n, auto), lib) } : q) });
    var near = (list, i) => {
      const [a, w, b] = [list[i - 1]?.text, list[i].text, list[i + 1]?.text];
      return [`${a} ${w} ${b}`, `${a} ${w} `, ` ${w} ${b}`];
    };
    function keepKeys2(vtt, marks, lib) {
      if (!marks.some((m) => m.key !== void 0 || m.who)) return vtt;
      const want = new Map(marks.flatMap((m, i) => near(marks, i).map((k) => [k, m])).reverse()), cues = vtt.cues.map((q) => wordsOf3(q, lib)), all = cues.flat();
      let n = 0;
      return { ...vtt, cues: vtt.cues.map((q, k) => {
        const words = cues[k].map((w) => {
          const m = near(all, n++).map((k2) => want.get(k2)).find(Boolean);
          return { ...w, ...m?.key === void 0 ? {} : { key: m.key }, ...m?.who ? { who: m.who } : {} };
        });
        return words.some((w) => w.key !== void 0 || w.who) ? { ...q, text: cueText(words, lib) } : q;
      }) };
    }
    function sayWho2(vtt, said, lib) {
      const want = new Map(said.flatMap((m, i) => near(said, i).map((k) => [k, i])).reverse()), cues = vtt.cues.map((q) => wordsOf3(q, lib)), all = cues.flat();
      let n = 0, at = 0;
      const find = (i) => {
        for (let k = at; k < Math.min(said.length, at + 3); k++) if (said[k].text === all[i].text) return k;
        return near(all, i).map((k) => want.get(k)).find((k) => k !== void 0);
      };
      return { ...vtt, cues: vtt.cues.map((q, k) => {
        const words = cues[k].map(({ who, ...w }) => {
          const m = find(n++);
          if (m !== void 0) at = m + 1;
          return { ...w, ...said[m]?.who ? { who: said[m].who } : {} };
        });
        return words.some((w) => w.key !== void 0 || w.who) || cues[k].some((w) => w.who) ? { ...q, text: cueText(words, lib) } : q;
      }) };
    }
    function regroup2(vtt, size, lib) {
      const css = vtt.styles.join("\n").replace(/--bt-words: \d+/, `--bt-words: ${size}`), used = new Set(vtt.cues.map((q) => q.id)), out = [];
      let run = null;
      const flush = () => {
        if (!run) return;
        const { words, first } = run;
        for (let i = 0; i < words.length; i += size) {
          const part = words.slice(i, i + size), last = part.at(-1), next = words[i + size];
          let id = part[0].id;
          if (!id || out.some((q) => q.id === id)) {
            let n = out.length + 1;
            while (used.has(`c${n}`)) n++;
            id = `c${n}`;
            used.add(id);
          }
          out.push({ ...first, id, start: part[0].from, end: Math.min(next?.from ?? Infinity, last.end), text: cueText(part.map((w) => ({ ...w, br: false })), lib) });
        }
        run = null;
      };
      for (const q of [...vtt.cues].sort((a, b) => a.start - b.start)) {
        const words = wordsOf3(q, lib).map((w, i, all) => ({ ...w, from: i ? w.from : q.start, end: all[i + 1]?.from ?? q.end, ...i ? {} : { id: q.id } })), before = run?.words.at(-1);
        if (!words.length) continue;
        if (run && (q.start - before.end > 0.35 || q.settings !== run.first.settings || (words[0].who || 0) !== (before.who || 0) || /[.!?…]["')]?$/.test(before.text))) flush();
        if (run) run.words.push(...words);
        else run = { first: q, words };
      }
      flush();
      return { ...vtt, styles: [css], cues: out };
    }
    var cardSize2 = (text) => Number(/--bt-card: ([\d.]+)/.exec(text)?.[1]) || null;
    module.exports = { sayWho: sayWho2, PRESETS: PRESETS4, GROUPS: GROUPS3, CAPTION_STYLES: CAPTION_STYLES3, FIRST: FIRST2, EDITOR_WAS: EDITOR_WAS2, FONTS: FONTS4, FACES: FACES2, COLORS: COLORS3, MAX: MAX2, POP: POP3, inkOn: inkOn3, inkOf: inkOf3, wrap: wrap3, pieces: pieces2, captionLook: captionLook4, pickLook: pickLook3, autoLook: autoLook2, brandLook: brandLook2, tidyPreset: tidyPreset2, pickKey: pickKey2, keysOf: keysOf4, toggleKey: toggleKey2, clickKey: clickKey2, autoKey: autoKey2, beatsOf: beatsOf3, steps: steps3, changesAt: changesAt2, captionRules: captionRules2, lookFromCss: lookFromCss3, lookOfVtt: lookOfVtt2, cardVtt: cardVtt2, cardText: cardText2, cardSize: cardSize2, pickVtt: pickVtt2, wordsOf: wordsOf3, withKey: withKey2, keepKeys: keepKeys2, regroup: regroup2 };
  }
});

// <stdin>
var import_caption_presets3 = __toESM(require_caption_presets());

// src/ui/caption-draw.js
var import_caption_presets = __toESM(require_caption_presets());
var HEXED = /^#[0-9a-f]{6}$/i;
var fonts;
var loadCaptionFonts = () => fonts ??= Promise.all([.../* @__PURE__ */ new Set([...import_caption_presets.PRESETS.map((s) => `${s.weight} 80px ${s.font}`), ...Object.values(import_caption_presets.FONTS).map((f) => `${f.weight || 800} 80px ${f.font}`)])].map((f) => document.fonts.load(f, "AÄé?").catch(() => null)));
var GROW = [0.8, 0.95, 1.06, 1.03, 1.01, 1];
var ease = (x) => 1 - (1 - x) ** 3;
var face = (s, px, font = s.font) => `${s.italic ? "italic " : ""}${s.weight} ${px}px ${font}`;
function rowsOf(ctx, s, px, words, keys, room) {
  const wide = (font2, weight2) => (text, at) => {
    ctx.font = face({ ...s, weight: weight2 }, at, font2);
    ctx.letterSpacing = `${s.spacing * at}px`;
    return ctx.measureText(text).width;
  };
  const plain = (list, size) => {
    const r = (0, import_caption_presets.wrap)(list, size, room, wide(s.font, s.weight), true);
    return r.rows.map((l) => ({ ...l, px: r.px, font: s.font, weight: s.weight, high: r.px * s.line }));
  };
  const all = words.map((w, k) => ({ ...w, k })), big = s.mark === "stack" ? keys[0] : void 0;
  if (big === void 0) return plain(all, px);
  const font = s.bigFont || s.font, weight = s.bigFont ? import_caption_presets.FONTS.anton.weight : s.weight, want = px * (s.bigFont ? 2.5 : 1.9), one = (0, import_caption_presets.wrap)([all[big]], want, room, wide(font, weight), false);
  return [...big ? plain(all.slice(0, big), px) : [], { ...one.rows[0], px: one.px, font, weight, high: one.px * (s.bigFont ? 1.24 : 1.14), big: true }, ...big < all.length - 1 ? plain(all.slice(big + 1), px) : []];
}
function fitted(ctx, s, size, list, keys, { W: W2, H: H2 }) {
  for (let px = s.size * size, n = 0; ; n++, px *= 0.88) {
    const rows = rowsOf(ctx, s, px, list, keys, Math.min(s.width, W2 - 60)), h = rows.reduce((sum, r) => sum + r.high, 0);
    if (h <= H2 - 40 || n > 30) return { rows, h };
  }
}
function captionFit(look, size, words, at) {
  const s = look, ctx = captionFit.ctx ??= document.createElement("canvas").getContext("2d"), cased = (t) => s.upper ? t.toLocaleUpperCase() : s.lower ? t.toLocaleLowerCase() : t;
  if (s.enter === "one" || !words.length) return { shrink: 1, lines: 1 };
  const { rows } = fitted(ctx, s, size, words.map((w) => ({ ...w, text: cased(w.text) })), (0, import_caption_presets.keysOf)(words, s.mark === "key" || s.mark === "stack"), at);
  return { shrink: Math.min(...rows.map((r) => r.px)) / (s.size * size), lines: rows.length };
}
function drawCaptionLook(ctx, look, size, words, now, at) {
  const s = look, { W: W2, H: H2 } = at, tint = s.tint, active = now.word, cased = (t) => s.upper ? t.toLocaleUpperCase() : s.lower ? t.toLocaleLowerCase() : t;
  const keys = (0, import_caption_presets.keysOf)(words, s.mark === "key" || s.mark === "stack");
  let list = words.map((w) => ({ ...w, text: cased(w.text) }));
  if (s.enter === "one") list = list.slice(active, active + 1);
  if (!list.length) return null;
  const { rows, h } = fitted(ctx, s, size, list, keys, at), widest = Math.max(...rows.map((r) => r.width)), px = rows[0].px;
  const top = Math.min(H2 - h - 20, Math.max(20, at.y * H2 - h / 2)), cx = at.cx ?? W2 / 2, align = at.align && at.align !== "center" ? at.align : s.left ? "left" : "center";
  let y = top;
  const all = rows.flatMap((r, i) => {
    r.x = align === "left" ? cx - widest / 2 : align === "right" ? cx + widest / 2 - r.width : cx - r.width / 2;
    r.top = y;
    y += r.high;
    return r.words.map((w, n) => ({ ...w, k: s.enter === "one" ? active : w.k, i, px: r.px, font: r.font, weight: r.weight, big: r.big, x: r.x + w.x, base: r.top + r.high / 2 + r.px * 0.35, last: n === r.words.length - 1 }));
  });
  const box = s.box && { ...s.box, color: s.box.color === "tint" ? tint : s.box.color }, ink = s.box?.color === "tint" ? (0, import_caption_presets.inkOn)(tint) : s.text, own = (w) => s.box?.color === "tint" ? ink : (0, import_caption_presets.inkOf)(w.who, ink);
  ctx.save();
  ctx.textAlign = "left";
  ctx.textBaseline = "alphabetic";
  ctx.lineJoin = "round";
  const mx = cx, my = top + h / 2, grow = s.enter === "page" ? GROW[Math.min(now.pop, import_caption_presets.POP)] : 1;
  ctx.translate(mx, my);
  ctx.scale(grow, grow);
  if (s.lean) ctx.transform(1, 0, -s.lean, 1, 0, 0);
  ctx.translate(-mx, -my);
  if (box) {
    ctx.fillStyle = box.color;
    ctx.beginPath();
    if (box.one) ctx.roundRect(cx - widest / 2 - px * box.x, top - px * box.y, widest + px * box.x * 2, h + px * box.y * 2, px * box.r);
    else rows.forEach((r, i) => ctx.roundRect(r.x - r.px * box.x, r.top - (i ? 1 : 0), r.width + r.px * box.x * 2, r.high + (i ? 1 : 0), r.px * box.r));
    ctx.fill();
  }
  if (s.id === "lower") {
    ctx.fillStyle = tint;
    ctx.beginPath();
    ctx.roundRect(cx - widest / 2 - px * 0.5, top + px * 0.12, px * 0.12, h - px * 0.24, px * 0.06);
    ctx.fill();
  }
  const beat = now.beat, part = (0, import_caption_presets.beatsOf)(s) ? beat / (0, import_caption_presets.beatsOf)(s) : 1;
  if (s.mark === "run") {
    for (const w of all) if (w.k <= active) {
      ctx.font = face({ ...s, weight: w.weight }, w.px, w.font);
      const full = w.width + w.px * 0.1 + (w.last ? 0.1 * w.px : ctx.measureText(" ").width), from = w.x - w.px * 0.1, k = w.k === active ? ease(part) : 1;
      ctx.fillStyle = tint;
      ctx.fillRect(from, w.base - w.px * 0.86, full * k, w.px * 1.12);
    }
  }
  if (s.mark === "box") {
    const w = all.find((x) => x.k === active);
    if (w) {
      ctx.fillStyle = tint;
      ctx.beginPath();
      const pad = s.pad || 0.17;
      ctx.roundRect(w.x - w.px * pad, w.base - w.px * 0.92, w.width + w.px * pad * 2, w.px * 1.2, w.px * 0.2);
      ctx.fill();
    }
  }
  const lit = (w) => s.mark === "box" || s.mark === "run" ? false : s.mark === "color" ? w.k === active || keys.includes(w.k) : s.mark === "said" || s.mark === "sing" ? w.k <= active : keys.includes(w.k);
  const color = (w) => s.mark === "box" && w.k === active || s.mark === "run" && (w.k < active || w.k === active && part > 0.4) ? (0, import_caption_presets.inkOn)(HEXED.test(tint) ? tint : "#ffe14a") : lit(w) && s.box?.color !== "tint" ? tint : keys.includes(w.k) && s.mark === "box" ? tint : own(w);
  const flat = (w) => s.mark === "box" && w.k === active || s.mark === "run" && w.k <= active;
  const draw = (w, pen) => {
    let text = w.text, scale = 1, lift = 0, alpha = 1;
    if (s.enter === "word") {
      if (w.k > active) return;
      if (w.k === active) {
        const p = part;
        scale = p < 0.55 ? 0.4 + 0.74 * p / 0.55 : 1.14 - 0.14 * (p - 0.55) / 0.45;
        alpha = Math.min(1, 0.35 + p * 2);
      }
    }
    if (s.enter === "hop" && w.k === active) {
      lift = part < 0.35 ? part / 0.35 : part < 0.65 ? 1 - (part - 0.35) / 0.3 * 1.18 : -0.18 * (1 - (part - 0.65) / 0.35);
      scale = 1 + 0.1 * Math.max(0, lift);
      lift *= 0.28 * w.px;
    }
    if (s.enter === "one") scale = part < 0.6 ? 0.7 + 0.37 * part / 0.6 : 1.07 - 0.07 * (part - 0.6) / 0.4;
    if (s.enter === "type") {
      if (w.k > active) return;
      if (w.k === active && beat < (0, import_caption_presets.beatsOf)(s)) text = [...text].slice(0, Math.max(1, Math.ceil([...text].length * (beat + 1) / Math.min((0, import_caption_presets.beatsOf)(s), [...text].length + 1)))).join("");
    }
    if (s.mark === "sing" && w.k > active && !keys.includes(w.k)) alpha = 0.62;
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.font = face({ ...s, weight: w.weight }, w.px, w.font);
    ctx.letterSpacing = `${s.spacing * w.px}px`;
    if (scale !== 1 || lift) {
      const x = w.x + w.width / 2, b = w.base - w.px * 0.35;
      ctx.translate(x, b - lift);
      ctx.scale(scale, scale);
      ctx.translate(-x, -b);
    }
    pen(text, w);
    ctx.restore();
  };
  const edge = (w) => {
    ctx.lineWidth = w.px * s.outline;
  };
  const FAR = 2e4, zoom = () => {
    const m = ctx.getTransform();
    return Math.hypot(m.a, m.b);
  };
  for (const [x, yy, blur, c] of s.shadow) for (const w of all) if (!flat(w)) draw(w, (text) => {
    const k = zoom(), off = blur ? FAR : 0, X = w.x - off + (blur ? 0 : x * w.px), Y = w.base + (blur ? 0 : yy * w.px);
    if (blur) {
      ctx.shadowColor = c;
      ctx.shadowBlur = blur * w.px * k;
      ctx.shadowOffsetX = (FAR + x * w.px) * k;
      ctx.shadowOffsetY = yy * w.px * k;
    }
    ctx.fillStyle = ctx.strokeStyle = blur ? "#000" : c;
    edge(w);
    if (s.outline) ctx.strokeText(text, X, Y);
    ctx.fillText(text, X, Y);
  });
  if (s.mark === "glow") {
    for (const w of all) draw(w, (text) => {
      ctx.shadowColor = "rgba(0,0,0,0.75)";
      ctx.shadowBlur = w.px * 0.3 * zoom();
      ctx.strokeStyle = "rgba(0,0,0,0.5)";
      ctx.lineWidth = w.px * 0.1;
      ctx.strokeText(text, w.x, w.base);
    });
    for (const w of all) draw(w, (text) => {
      const on = w.k === active || keys.includes(w.k);
      ctx.shadowColor = tint;
      ctx.strokeStyle = tint;
      ctx.lineWidth = w.px * 0.07;
      for (const b of on ? [0.6, 0.35, 0.15] : [0.3, 0.12]) {
        ctx.shadowBlur = w.px * b * zoom();
        ctx.strokeText(text, w.x, w.base);
      }
    });
  }
  if (s.outline) {
    for (const w of all) if (!flat(w)) draw(w, (text) => {
      ctx.strokeStyle = s.ink;
      edge(w);
      ctx.strokeText(text, w.x, w.base);
    });
  }
  for (const w of all) draw(w, (text) => {
    ctx.fillStyle = color(w);
    ctx.fillText(text, w.x, w.base);
    if (s.enter === "type" && w.k === active && (beat < (0, import_caption_presets.beatsOf)(s) || w.k < words.length - 1)) {
      const x = w.x + ctx.measureText(text).width + w.px * 0.08;
      ctx.fillStyle = tint;
      ctx.fillRect(x, w.base - w.px * 0.68, w.px * 0.09, w.px * 0.84);
    }
  });
  ctx.restore();
  return { x: cx - widest / 2, y: top, w: widest, h };
}
function stateOf(look, page, t) {
  let word = 0;
  page.words.forEach((w, k) => {
    if (t >= w.from - 1e-6) word = k;
  });
  return { word, pop: (0, import_caption_presets.steps)(t, page.from, import_caption_presets.POP), beat: (0, import_caption_presets.steps)(t, page.words[word]?.from ?? page.from, (0, import_caption_presets.beatsOf)(look)) };
}
var drawCaptionOn = (ctx, W2, H2, captions, words, now) => drawCaptionLook(ctx, (0, import_caption_presets.captionLook)(captions), captions.size || 1, words, now, { W: W2, H: H2, y: captions.y });
function captionCanvas({ cue, text, words, layer, stage, region, lib }) {
  const css = getComputedStyle(words), get = (k) => css.getPropertyValue(k);
  if (!get("--bt-preset").trim()) return null;
  const look = (0, import_caption_presets.lookFromCss)(get);
  if (!look) return null;
  const unit = Math.min(stage.w, stage.h) / 1080, W2 = stage.w / unit, H2 = stage.h / unit, size = parseFloat(get("--size")) * 10.8 / look.size, page = { from: cue.start, words: (0, import_caption_presets.wordsOf)(cue, lib) };
  const align = getComputedStyle(text).textAlign, side = align === "left" || align === "start" ? "left" : align === "right" || align === "end" ? "right" : "center";
  return { css, place(scale) {
    const ghost = document.createElement("span");
    ghost.style.cssText = "opacity: 0; -webkit-text-stroke: 0;";
    ghost.append(...words.childNodes);
    words.append(ghost);
    text.style.background = "none";
    words.style.position = "relative";
    const canvas = document.createElement("canvas"), dpr = Math.min(2, scale);
    canvas.width = Math.round(stage.w * dpr);
    canvas.height = Math.round(stage.h * dpr);
    canvas.dataset.btCaption = look.id;
    const moving = [text, words].map((el2) => [el2, el2.style.animation]);
    for (const [el2] of moving) el2.style.animation = "none";
    canvas.style.cssText = `position: absolute; left: 0; top: 0; width: ${stage.w}px; height: ${stage.h}px; max-width: none; pointer-events: none;`;
    words.append(canvas);
    const all = layer.getBoundingClientRect(), k = stage.w / (all.width || 1), c = canvas.getBoundingClientRect(), t = text.getBoundingClientRect();
    canvas.style.left = `${(all.left - c.left) * k}px`;
    canvas.style.top = `${(all.top - c.top) * k}px`;
    for (const [el2, was] of moving) el2.style.animation = was;
    const at = { W: W2, H: H2, align: side, ...region != null && side === "center" ? { y: region } : { y: (t.top + t.height / 2 - all.top) * k / stage.h, cx: (t.left + t.width / 2 - all.left) * k / unit } };
    if (region != null) at.y = region;
    const ctx = canvas.getContext("2d");
    let shown = "";
    return (second) => {
      const now = stateOf(look, page, second), key = `${now.word}.${look.enter === "page" ? now.pop : 0}.${now.beat}`;
      if (key === shown) return false;
      shown = canvas.dataset.at = key;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.setTransform(canvas.width / W2, 0, 0, canvas.height / H2, 0, 0);
      drawCaptionLook(ctx, look, size, page.words, now, at);
      return true;
    };
  } };
}

// src/ui/caption-grid.js
var import_caption_presets2 = __toESM(require_caption_presets());
var SAMPLE = ["wait", "that", "was", "insane"];
var W = 640;
var H = 320;
var SAY = 0.42;
var CSS = `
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
var el = (tag, props = {}, ...kids) => {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) if (v !== void 0 && v !== null) {
    if (k.startsWith("on")) n.addEventListener(k.slice(2), v);
    else if (k in n && typeof v !== "string") n[k] = v;
    else n.setAttribute(k, v);
  }
  n.append(...kids);
  return n;
};
var same = (a, b) => ["style", "font", "text", "color", "size", "y", "words"].every((k) => a[k] === void 0 || (b[k] ?? (k === "size" ? 1 : void 0)) === a[k]);
function captionGrid(host, first) {
  let o = first, q = "", group = "All", tiles = [], gone = false, raf = 0, ready = false, built = "", naming = false;
  const style = el("style");
  style.textContent = CSS;
  const search = el("input", { type: "search", placeholder: "Search styles", "aria-label": "Search caption styles", oninput: () => {
    q = search.value;
    list();
  } });
  const chips = el("div", { class: "btc-top", role: "group", "aria-label": "Kinds of caption styles" }), grid = el("div", { class: "btc-list" }), more = el("div", { class: "btc-more" });
  const root = el("div", { class: "btc" }, style, chips, grid, more);
  for (const type of ["keydown", "keyup"]) root.addEventListener(type, (e) => {
    if (e.target.matches("input[type=text], input[type=search]")) e.stopPropagation();
  });
  host.append(root);
  const seen = new IntersectionObserver((all) => all.forEach((x) => {
    x.target.seen = x.isIntersecting;
  }));
  const chosen = () => o.choice ?? (o.value ? (o.mine || []).find((p) => same(p.look, o.value))?.id ?? o.value.style : "off");
  function tile({ id, name, look, icon, hint }) {
    const on = chosen() === id, own = (o.mine || []).some((p) => p.id === id), fav = (o.favs || []).includes(id);
    const pic = look ? el("canvas", { width: 256, height: 128, "aria-hidden": "true" }) : el("i", { "aria-hidden": "true" }, icon);
    if (look) {
      tiles.push({ pic, look, id, fit: 1 });
      seen.observe(pic);
    }
    const cell = el("div", { class: "btc-cell" }, el("button", { type: "button", class: "btc-tile", "data-caption-style": id, "aria-pressed": String(on), title: hint, onclick: () => o.pick(id, id === "off" ? null : import_caption_presets2.CAPTION_STYLES[id] || own ? (0, import_caption_presets2.pickLook)(id, o.value, o.mine) : look) }, pic, el("span", {}, name)));
    if (look && (own || import_caption_presets2.CAPTION_STYLES[id]) && o.fav) cell.append(el("button", { type: "button", class: "btc-star", "aria-pressed": String(fav), "aria-label": `${fav ? "Take out of" : "Add to"} favorites: ${name}`, title: fav ? "Take out of favorites" : "Add to favorites", onclick: () => o.fav(id, !fav) }, fav ? "★" : "☆"));
    return cell;
  }
  function list() {
    seen.disconnect();
    tiles = [];
    const mine = (o.mine || []).map((p) => ({ id: p.id, name: p.name, look: { ...p.look }, find: "my preset mine" })), all = import_caption_presets2.PRESETS.map((s) => ({ id: s.id, name: s.name, look: { style: s.id, color: s.color }, group: s.group, popular: s.popular, find: `${s.group} ${s.find || ""}` }));
    const favs = [...mine, ...all].filter((x) => (o.favs || []).includes(x.id)), names = ["All", ...favs.length ? ["Favorites"] : [], ...mine.length ? ["Mine"] : [], ...import_caption_presets2.GROUPS];
    if (!names.includes(group)) group = "All";
    if (!chips.contains(search)) chips.append(search);
    [...chips.children].slice(1).forEach((c) => c.remove());
    chips.append(...names.map((g) => el("button", { type: "button", class: "btc-chip", "aria-pressed": String(g === group), onclick: () => {
      group = g;
      list();
    } }, g)));
    const lead = [...o.off ? [{ id: "off", name: "Off", icon: "✕" }] : [], ...o.extras || []], want = q.trim().toLowerCase();
    const part = (title, items) => items.length ? [el("div", { class: "btc-part" }, ...title ? [el("h4", {}, title)] : [], el("div", { class: "btc-grid", role: "group", "aria-label": title || "Captions" }, ...items.map(tile)))] : [];
    const has = (x) => `${x.name} ${x.find}`.toLowerCase().includes(want), of = (g) => g === "Popular" ? all.filter((x) => x.popular) : all.filter((x) => x.group === g);
    let show;
    if (want) {
      const found = [...mine, ...all].filter(has);
      show = found.length ? part("", found) : [el("p", { class: "btc-none" }, `No style called "${q.trim()}"`)];
    } else if (group === "All") show = [...part("", lead), ...part("Favorites", favs), ...part("My presets", mine.filter((x) => !favs.includes(x))), ...part("Popular", of("Popular").filter((x) => !favs.includes(x))), ...import_caption_presets2.GROUPS.slice(1).flatMap((g) => part(g, of(g).filter((x) => !x.popular && !favs.includes(x))))];
    else show = part("", group === "Favorites" ? favs : group === "Mine" ? mine : of(group));
    grid.replaceChildren(...show);
    paint(true);
  }
  const FIELDS = {
    font: () => {
      const s = import_caption_presets2.CAPTION_STYLES[o.value.style] || import_caption_presets2.CAPTION_STYLES.pop, i = el("select", { "aria-label": "Caption font", onchange: () => o.change({ font: i.value || void 0 }, true) }, el("option", { value: "" }, "The style's own"), ...Object.entries(import_caption_presets2.FONTS).filter(([, f]) => f.font !== s.font).map(([id, f]) => el("option", { value: id }, f.name)));
      return ["Font", [i], () => {
        i.value = o.value.font || "";
      }];
    },
    size: () => slide("Size", 50, 200, (v) => `${v}%`, () => Math.round((o.value.size ?? 1) * 100), (v) => ({ size: v / 100 })),
    y: () => slide("Position", 3, 97, (v) => `${v}%`, () => Math.round((o.value.y ?? 0.66) * 100), (v) => ({ y: v / 100 })),
    words: () => slide("Words shown", 1, 8, String, () => o.value.words ?? 3, (v) => ({ words: v })),
    text: () => color("Text", "text", () => o.value.text || (import_caption_presets2.CAPTION_STYLES[o.value.style] || import_caption_presets2.CAPTION_STYLES.pop).text),
    color: () => color("Stands out", "color", () => o.value.color || (import_caption_presets2.CAPTION_STYLES[o.value.style] || import_caption_presets2.CAPTION_STYLES.pop).color)
  };
  function slide(name, min, max, say, get, set) {
    const out = el("output"), i = el("input", { type: "range", min: String(min), max: String(max), step: "1", "aria-label": `Caption ${name.toLowerCase()}`, oninput: () => {
      out.textContent = say(Number(i.value));
      o.change(set(Number(i.value)), false);
    }, onchange: () => o.change(set(Number(i.value)), true) });
    return [name, [i, out], () => {
      if (document.activeElement !== i || !i.matches(":active")) i.value = String(get());
      out.textContent = say(Number(i.value));
    }];
  }
  function color(name, key, get) {
    const dots = import_caption_presets2.COLORS.concat(key === "text" ? ["#111111"] : []).map((c) => el("button", { type: "button", class: "btc-dot", style: `background: ${c}`, "aria-label": `${name}: ${c}`, title: c, onclick: () => o.change({ [key]: c }, true) }));
    const i = el("input", { type: "color", "aria-label": `${name}: another color`, title: "Another color", oninput: () => o.change({ [key]: i.value }, false), onchange: () => o.change({ [key]: i.value }, true) });
    return [name, [...dots, i], () => {
      const now = get().toLowerCase();
      i.value = /^#[0-9a-f]{6}$/.test(now) ? now : "#ffffff";
      dots.forEach((d) => d.setAttribute("aria-pressed", String(d.title === now)));
    }];
  }
  let sync = [];
  function adjust() {
    const now = !!o.value && !["off"].includes(o.choice), fields = o.fields || ["font", "size", "text", "color", "y", "words"], line = o.line?.words.length ? o.line : null;
    more.hidden = !now;
    more.style.display = now ? "" : "none";
    if (!now) return;
    const own = (o.mine || []).find((p) => p.id === chosen()), sign = JSON.stringify([fields, o.value.style, line?.words, line?.auto, own?.id, naming, !!o.save]);
    if (sign !== built) {
      built = sign;
      sync = [];
      const rows = fields.map((f) => {
        const [name, kids, set] = FIELDS[f]();
        sync.push(set);
        return el("div", { class: "btc-row" }, el("span", {}, name), el("div", {}, ...kids));
      });
      if (line) {
        const on = (0, import_caption_presets2.keysOf)(line.words, line.auto);
        rows.unshift(el("div", { class: "btc-row" }, el("span", { title: "Click a word to make it stand out, or not" }, "Key word"), el("div", {}, ...line.words.map((w, n) => el("button", { type: "button", class: "btc-word", "aria-pressed": String(on.includes(n)), title: on.includes(n) ? "Stands out. Click to make it like the others" : "Click to make it stand out", onclick: () => o.line.toggle(n) }, w.text)))));
      }
      if (o.save) {
        const name = el("input", { type: "text", maxlength: "40", placeholder: "Name this preset", "aria-label": "Name of the preset", onkeydown: (e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            keep();
          }
          if (e.key === "Escape") {
            naming = false;
            adjust();
          }
        } });
        const keep = () => {
          if (!name.value.trim()) return;
          const { style: s, font, text, color: c, size, y, words } = { ...(0, import_caption_presets2.pickLook)(o.value.style), ...o.value };
          naming = false;
          o.save(name.value.trim(), { style: s, font, text, color: c, size, y, words });
          adjust();
        };
        rows.push(el("div", { class: "btc-top" }, ...naming ? [name, el("button", { type: "button", class: "btc-do", onclick: keep }, "Save"), el("button", { type: "button", class: "btc-chip", onclick: () => {
          naming = false;
          adjust();
        } }, "Cancel")] : [el("button", { type: "button", class: "btc-do", "data-caption-save": "", onclick: () => {
          naming = true;
          adjust();
          more.querySelector("input[type=text]")?.focus();
        } }, "Save as my preset"), ...own ? [el("button", { type: "button", class: "btc-chip", onclick: () => o.drop(own.id) }, `Delete "${own.name}"`)] : []]));
      }
      more.replaceChildren(...rows);
    }
    sync.forEach((f) => f());
  }
  const still = matchMedia("(prefers-reduced-motion: reduce)");
  let last = 0;
  function paint(now) {
    if (!ready || now !== true && document.hidden) return;
    const at = performance.now() / 1e3, given = (o.words || []).filter(Boolean), said = given.length > 1 ? given : SAMPLE;
    for (const tile2 of tiles) {
      const { pic, look, id } = tile2;
      if (now !== true && !pic.seen) continue;
      const c = { ...look, ...id === chosen() && o.value ? o.value : {} }, s = (0, import_caption_presets2.captionLook)(c), n = Math.min(said.length, Math.max(2, Math.min(4, c.words || s.words))), words = said.slice(0, n).map((text) => ({ text })), all = n * SAY + 0.9;
      const page = { from: 0, words: words.map((w, k) => ({ ...w, from: k * SAY })) }, t = still.matches ? n * SAY : at % all, ctx = pic.getContext("2d");
      const draw2 = () => {
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.clearRect(0, 0, pic.width, pic.height);
        ctx.setTransform(pic.width / W, 0, 0, pic.height / H, 0, 0);
        return drawCaptionLook(ctx, s, Math.min(1.2, c.size || 1) * tile2.fit, words, stateOf(s, page, t), { W, H, y: 0.5 });
      };
      for (let i = 0, at2 = draw2(); i < 4 && at2?.h > H * 0.88; i++) {
        tile2.fit *= Math.max(0.5, H * 0.88 / at2.h);
        at2 = draw2();
      }
    }
  }
  const loop = (ms) => {
    if (gone) return;
    raf = requestAnimationFrame(loop);
    if (still.matches || ms - last < 50) return;
    last = ms;
    paint();
  };
  Promise.resolve(o.fonts).then(loadCaptionFonts).then(() => {
    ready = true;
    paint(true);
  });
  const keysFor = () => JSON.stringify([chosen(), o.mine, o.favs, o.extras, o.off, o.words]);
  let was = keysFor();
  list();
  adjust();
  {
    const on = grid.querySelector(".btc-tile[aria-pressed=true]");
    if (on) grid.scrollTop = on.getBoundingClientRect().top - grid.getBoundingClientRect().top - 40;
  }
  raf = requestAnimationFrame(loop);
  const draw = () => {
    const now = keysFor();
    if (now !== was) {
      was = now;
      const back = root.contains(document.activeElement) && document.activeElement.dataset?.captionStyle;
      list();
      if (back) grid.querySelector(`[data-caption-style="${CSS_ID(back)}"]`)?.focus({ preventScroll: true });
    }
    adjust();
    if (still.matches) paint(true);
  };
  let down = false, late = false;
  const up = () => setTimeout(() => {
    down = false;
    if (late && !gone) {
      late = false;
      draw();
    }
  });
  root.addEventListener("pointerdown", () => {
    down = true;
    for (const e of ["pointerup", "pointercancel"]) window.addEventListener(e, up, { once: true });
  }, true);
  return {
    update(next) {
      o = next;
      if (!down) draw();
      else late = true;
    },
    destroy() {
      gone = true;
      cancelAnimationFrame(raf);
      seen.disconnect();
      root.remove();
    }
  };
}
var CSS_ID = (s) => String(s).replace(/["\\]/g, "\\$&");

// <stdin>
var { sayWho, PRESETS: PRESETS3, GROUPS: GROUPS2, CAPTION_STYLES: CAPTION_STYLES2, FIRST, EDITOR_WAS, FONTS: FONTS3, FACES, COLORS: COLORS2, MAX, POP: POP2, inkOn: inkOn2, inkOf: inkOf2, wrap: wrap2, pieces, captionLook: captionLook3, pickLook: pickLook2, autoLook, brandLook, tidyPreset, pickKey, keysOf: keysOf3, toggleKey, clickKey, autoKey, beatsOf: beatsOf2, steps: steps2, changesAt, captionRules, lookFromCss: lookFromCss2, lookOfVtt, cardVtt, cardText, cardSize, pickVtt, wordsOf: wordsOf2, withKey, keepKeys, regroup } = import_caption_presets3.default;
export {
  CAPTION_STYLES2 as CAPTION_STYLES,
  COLORS2 as COLORS,
  EDITOR_WAS,
  FACES,
  FIRST,
  FONTS3 as FONTS,
  GROUPS2 as GROUPS,
  MAX,
  POP2 as POP,
  PRESETS3 as PRESETS,
  autoKey,
  autoLook,
  beatsOf2 as beatsOf,
  brandLook,
  captionCanvas,
  captionFit,
  captionGrid,
  captionLook3 as captionLook,
  captionRules,
  cardSize,
  cardText,
  cardVtt,
  changesAt,
  clickKey,
  drawCaptionLook,
  drawCaptionOn,
  inkOf2 as inkOf,
  inkOn2 as inkOn,
  keepKeys,
  keysOf3 as keysOf,
  loadCaptionFonts,
  lookFromCss2 as lookFromCss,
  lookOfVtt,
  pickKey,
  pickLook2 as pickLook,
  pickVtt,
  pieces,
  regroup,
  sayWho,
  stateOf,
  steps2 as steps,
  tidyPreset,
  toggleKey,
  withKey,
  wordsOf2 as wordsOf,
  wrap2 as wrap
};
