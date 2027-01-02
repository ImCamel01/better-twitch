// Finds a motion graphic that flashes: on screen for a moment, gone, and then coming in. Happens when a page is drawn before its
// animation has hidden it. Works on how much of the picture is covered in each frame, 0 to 1.
const WITHIN = 1.5; // seconds from the start or the end in which it counts
const LOW = 0.35, BACK = 0.6, LEAST = 0.0005;

// The second it goes away again, or null. cover: one number for each frame.
function goneAt(cover, fps) {
  const n = Math.min(cover.length, Math.ceil(WITHIN * fps));
  let top = 0, low = null;
  for (let i = 0; i < n; i++) {
    const c = cover[i];
    if (low === null) { top = Math.max(top, c); if (top > LEAST && c < top * LOW) low = i; }
    else if (c >= top * BACK) return low / fps;
  }
  return null;
}

// What is wrong, in words for the one who made it: { flash: [..], notes: [..] }.
function flashes(cover, fps) {
  const flash = [], notes = [], secs = cover.length / fps, most = Math.max(0, ...cover), s = (x) => x.toFixed(2);
  if (most <= LEAST) return { flash: ['Nothing is drawn at all: every frame is empty.'], notes };
  const start = goneAt(cover, fps), end = goneAt([...cover].reverse(), fps);
  if (start !== null) flash.push(`It flashes at the start: it is on screen at once, gone at ${s(start)} s, and then comes in. Hide it from the first frame (opacity 0 in render(0) and in the CSS) until its entrance.`);
  if (end !== null) flash.push(`It flashes at the end: it is gone at ${s(secs - end)} s and then comes back. Keep it hidden after its exit.`);
  if (start === null && cover[0] > most * 0.8) notes.push('It is fully there on its first frame, so it pops in without an entrance.');
  if (end === null && cover.at(-1) > most * 0.5) notes.push('It is still there on its last frame, so it vanishes without an exit.');
  return { flash, notes };
}

module.exports = { flashes };
