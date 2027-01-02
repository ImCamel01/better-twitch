// What the AI is told about making a motion graphic, for the Editor's assistant and the Auto Clipper. The page is a HyperFrames
// composition (graphics.js renders it). GSAP is left out on purpose: its license doesn't fit an app like this one.
const FONTS = "'Montserrat Variable' (100-900), 'Archivo Variable' (100-900), 'Anton', 'Bangers', 'Luckiest Guy', 'Poppins' (600), 'Bowlby One', 'Russo One', 'Fredoka' (300-700), 'Tilt Neon', 'Courier Prime' (700)";

// A page to start from: a card that comes in, stays and leaves.
const starter = ({ w = 1920, h = 1080, secs = 4 } = {}) => `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=${w}, height=${h}">
<link rel="stylesheet" href="lib/fonts.css">
<script src="lib/anime.umd.min.js"></script>
<style>
* { margin: 0; box-sizing: border-box; }
html, body { width: ${w}px; height: ${h}px; overflow: hidden; background: transparent; }
#root { position: relative; width: ${w}px; height: ${h}px; }
#art { position: absolute; inset: 0; }
#card { position: absolute; left: 96px; top: 64px; opacity: 0; will-change: transform; }
</style>
</head>
<body>
<div id="root" data-composition-id="main" data-start="0" data-duration="${secs}" data-width="${w}" data-height="${h}" data-no-timeline>
  <div id="art" class="clip" data-start="0" data-duration="${secs}" data-track-index="1">
    <div id="card">…</div>
  </div>
</div>
<script>
const SECS = ${secs}, card = document.getElementById('card');
const clamp = (v) => Math.min(1, Math.max(0, v));
const part = (t, from, to) => clamp((t - from) / (to - from));
const easeOut = (p) => 1 - Math.pow(2, -10 * p) * (p < 1), easeIn = (p) => p * p * p;
// A spring without a clock: 0 to 1, a little past it and back. d 0.7-0.85 is calm, 0.5 is playful.
const spring = (t, d = 0.75, f = 14) => (t <= 0 ? 0 : 1 - Math.exp(-d * f * t) * (Math.cos(f * Math.sqrt(1 - d * d) * t) + (d / Math.sqrt(1 - d * d)) * Math.sin(f * Math.sqrt(1 - d * d) * t)));
// Everything on screen is set here, from the time alone.
function render(t) {
  const on = spring(t), off = easeIn(part(t, SECS - 0.35, SECS - 0.04));
  card.style.opacity = part(t, 0, 0.12) * (1 - off);
  card.style.transform = \`translateY(\${(1 - on) * 60 - off * 40}px) scale(\${0.9 + 0.1 * on})\`;
}
window.addEventListener('hf-seek', (e) => render(e.detail.time));
render(0);
</script>
</body>
</html>
`;

// How the page has to be made, and what makes it look good. Much of the craft is HyperFrames' own advice, shortened.
const RULES = `How the page works
- One HTML page, see-through, the size of the video. It is drawn frame by frame: each frame sends an 'hf-seek' event with the second in e.detail.time. Time 0 is where the graphic starts, not the start of the video.
- Write one function render(t) that sets EVERYTHING that moves or changes from t alone: opacity, transforms, text, numbers, canvas. No setTimeout, requestAnimationFrame, CSS transitions, Math.random or Date. For chance use a fixed list or anime.createSeededRandom(7).
- render(0) has to show nothing, or only the very start of the entrance. Something that is on screen for a moment, goes, and then comes in again is a flash, and it is refused. Hidden parts get opacity 0 in the CSS too.
- At the last frame everything is gone again. The root's data-duration is the length, with data-no-timeline on it.
- Files: only lib/ (anime.js v4 as the global anime, and the fonts) and files beside the page. Nothing from the network, and no GSAP: it isn't here and its license doesn't allow it.
- Fonts: FONTS. Write 'lib/fonts.css' in a link tag. Numbers that count get font-variant-numeric: tabular-nums and a fixed width, so nothing jitters.

What makes it smooth and clean
- Move with transform and opacity only, never left, top, width or font-size. No rounding of positions.
- Arrive slowly, leave quickly: in 0.35-0.6 s with a long ease-out or a calm spring, out in 0.2-0.35 s as one move. Position and size may bounce a little; opacity and color never do.
- The next part starts when the one before is 30-50% done. Letters 1 frame apart, words 60-120 ms, rows 40-80 ms.
- Lay out the final picture first, every line in its last place, and bring the parts in there. Nothing already on screen shifts to make room, and no moment shows a panel with an empty half: a part that comes much later gets a panel that is made for it, or comes in with the rest.
- A number starts counting as it comes in, never from a 0 that stands still. A bar that fills goes with the number it goes to. Don't contradict a number that is in the picture, or repeat one without adding to it, unless the person asked for that.
- Once it has landed a title stands dead still. No breathing, floating, pulsing or slow creeping. Keep it alive with something that means something: a number that counts, a bar that fills, a hit when it gets there.
- Time to read: 0.5 s plus 0.3 s a word, after it has landed.
- One idea, one accent color, at most two fonts. Strong contrast: a solid panel or a dark outline, since the video behind can be any color. Flat and sharp beats glow and blur.
- Big enough for a phone: text at least 4% of the height, 5% in a vertical video. Keep 5% free at the edges, and in a vertical video the top 10% and bottom 20% too, where apps put their buttons.
- Let a panel grow with its text (padding, display: inline-block, no fixed width) and keep the same space on both sides. Heavy capitals are about 0.75 of the font size wide each: count before you choose a size. Text never touches or passes the edge of its panel.
- Don't cover the face, the captions or what the moment is about.`.replace('FONTS', () => FONTS);

const guide = (size) => `# Making a motion graphic

1. Write the page to graphics/<name>/index.html in the project (name: small letters, digits and -). Start from the page at the end of this file.
2. Run editor better '[{"type":"graphic","name":"<name>","at":9.5}]'. The app draws it and lays it over the video from that second of the timeline, as a layer of its own on top. Its length is the page's data-duration.
3. Look at it on the video with editor film look and four or five times while it is on screen (e.g. editor film look 9.6 10 11.5 13.8): is it readable, clear of the face and the captions, nothing cut off? Put right what isn't and run it again.

To change a graphic, edit its page and run the same line: the layer is swapped where it is. Add "at" only to move it. {"type":"graphic","name":"<name>","remove":true} takes it off.
"blink":true lets through something that is meant to flash on and off. Only when the person asked for that.
Add no sound to it unless the person asked for one; you can offer it. Don't put the page itself on the timeline, and don't draw it another way.

${RULES}

# A page to start from

${starter(size)}`;

module.exports = { FONTS, RULES, guide, starter };
