// A card's own sound (voices.js `mixed`) in step with its picture. Played from memory, as that starts exactly where it is told to;
// a second player beside the video comes in up to 0.15 s late.
let ctx;

// Resolves with the sound at url, which starts at `from` seconds of the clip.
export async function ownSound(url, from) {
  const r = await fetch(url);
  if (!r.ok) throw new Error('That sound is gone.');
  ctx ||= new AudioContext();
  const buffer = await ctx.decodeAudioData(await r.arrayBuffer()), loud = ctx.createGain();
  loud.connect(ctx.destination);
  let node = null, at = 0, since = 0, rate = 1;
  const stop = () => { if (node) { node.stop(); node.disconnect(); node = null; } };
  const where = () => at + (ctx.currentTime - since) * rate;
  return {
    stop,
    where: () => (node ? where() + from : null),
    // Called for every picture of the video.
    follow(v, hush) {
      loud.gain.value = hush ? 0 : 1;
      const now = v.currentTime - from;
      if (v.paused || v.seeking || v.readyState < 3 || now < 0 || now >= buffer.duration) return stop();
      if (node && rate === v.playbackRate && Math.abs(where() - now) < 0.06) return undefined;
      stop(); if (ctx.state === 'suspended') ctx.resume();
      node = ctx.createBufferSource(); node.buffer = buffer; rate = node.playbackRate.value = v.playbackRate; node.connect(loud);
      at = now; since = ctx.currentTime; node.start(0, now);
      return undefined;
    },
  };
}
