// What the sound model says, in the words the app uses. Plain arithmetic, no state. The model knows 527 sounds (Google's AudioSet);
// these are the ones that matter in a stream, put together where it can't tell them apart well.
const WINDOW = 1, HOP = 0.5; // seconds of sound looked at, and how far on the next look is

// name: [how sure it has to be, its labels]. Worked out on real stream clips: the lower ones are rarely named by mistake.
const NAMES = {
  laughing: [0.3, 'Laughter', 'Baby laughter', 'Giggle', 'Snicker', 'Belly laugh', 'Chuckle, chortle'],
  screaming: [0.3, 'Shout', 'Bellow', 'Whoop', 'Yell', 'Battle cry', 'Children shouting', 'Screaming'],
  'clapping or cheering': [0.3, 'Clapping', 'Cheering', 'Applause'],
  crying: [0.4, 'Crying, sobbing', 'Baby cry, infant cry', 'Wail, moan'],
  singing: [0.4, 'Singing', 'Choir', 'Male singing', 'Female singing', 'Child singing', 'Synthetic singing', 'Chant'],
  'an alert or ding': [0.3, 'Bell', 'Church bell', 'Jingle bell', 'Bicycle bell', 'Chime', 'Doorbell', 'Ding-dong', 'Ding', 'Ping', 'Beep, bleep', 'Alarm', 'Ringtone', 'Telephone bell ringing', 'Alarm clock', 'Buzzer', 'Cash register', 'Coin (dropping)', 'Smoke detector, smoke alarm', 'Fire alarm', 'Jingle, tinkle'],
  'a siren or horn': [0.35, 'Siren', 'Civil defense siren', 'Police car (siren)', 'Ambulance (siren)', 'Fire engine, fire truck (siren)', 'Vehicle horn, car horn, honking', 'Air horn, truck horn', 'Foghorn', 'Car alarm'],
  'a gunshot or explosion': [0.35, 'Explosion', 'Gunshot, gunfire', 'Machine gun', 'Fusillade', 'Artillery fire', 'Cap gun', 'Fireworks', 'Firecracker', 'Eruption', 'Boom'],
  'a bang or crash': [0.35, 'Bang', 'Slam', 'Slap, smack', 'Whack, thwack', 'Smash, crash', 'Shatter', 'Breaking', 'Thump, thud', 'Burst, pop'],
  'a sound effect': [0.35, 'Sound effect', 'Boing', 'Whoosh, swoosh, swish', 'Zing', 'Rimshot'],
  'an animal': [0.5, 'Dog', 'Bark', 'Cat', 'Meow', 'Howl'],
  music: [0.5, 'Music'],
};
const CUES = new Set(Object.keys(NAMES).filter((n) => n !== 'music' && n !== 'singing')); // sounds that happen once and are often the point
const OF = new Map(Object.entries(NAMES).flatMap(([name, [, ...labels]]) => labels.map((l) => [l, name])));

// looks: one list per look, of [label, how sure 0-1]. Returns [{ from, to, name, sure }] in order.
function eventsFrom(looks, duration = Infinity) {
  const out = [], open = new Map(), edge = (WINDOW - HOP) / 2;
  looks.forEach((look, i) => {
    const now = new Map();
    for (const [label, sure] of look) { const n = OF.get(label); if (n && sure >= NAMES[n][0]) now.set(n, Math.max(now.get(n) || 0, sure)); }
    for (const [name, sure] of now) {
      const e = open.get(name), from = i ? i * HOP + edge : 0, to = Math.min(duration, i * HOP + WINDOW - edge);
      // One look that misses it doesn't end a sound, and music under talking goes on while it isn't heard for a moment.
      if (e && i - e.last <= (name === 'music' ? 6 : 2)) Object.assign(e, { to, last: i, sure: Math.max(e.sure, sure) }); else { const x = { from, to, name, sure, last: i }; open.set(name, x); out.push(x); }
    }
  });
  // A second of "music" is mostly a noise or a tune someone hums.
  return out.filter((e) => e.name !== 'music' || e.to - e.from >= 1.5).map(({ last, ...e }) => e).sort((x, y) => x.from - y.from);
}

module.exports = { WINDOW, HOP, NAMES, CUES, eventsFrom };
