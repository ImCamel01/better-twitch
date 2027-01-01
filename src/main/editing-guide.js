// What the AI is taught about editing: why things work, so it can judge moments no rule covers. The few things that are always
// broken (cuts in a word, lost sounds, clicks) are not here but in cuts.js, which puts them right whatever the AI answers.

// For both the Auto Clipper and the Editor's assistant.
const TASTE = `How good stream clips are cut, and why:
- Start where something is already happening, but keep what the viewer needs to get it. A payoff nobody was set up for is just noise, so a slower first line that explains it is worth its seconds.
- Finish the thought. A viewer who hears half a sentence feels a mistake, even when they can't say what it was.
- A pause can be the best part. The silence before a punchline or after a wild claim is what makes it land, and the look on the face fills it. Cut the pauses where the streamer is only thinking or reading.
- What you hear is half the clip. An alert, a sound effect, a laugh, the game or the music is often what the streamer is reacting to. Take it out and the reaction makes no sense.
- Let a reaction play out. The laugh, the stare or the scream after the moment is why people share it. End just after it peaks, not before it and not once it has faded.
- Every cut costs a little attention, so each one has to earn it by removing something dull. Few cuts with a reason beat many quick ones. A story told well may need none.
- Leave a story in its order, and never join two sentences so that they say something the streamer didn't.`;

// One for each type of stream.
const STREAMS = {
  gaming: 'This is gameplay. The play is the story: keep it whole from the moment the danger or the plan is clear to the result, with its game sounds, because a kill without the build-up is just a number. Gunfights, jump scares and near misses often have no words at all, so go by the sounds and by chat, not only by the talking. Good moments: clutch plays, fails, jump scares, and the reaction right after. Cut the walking, looting and menus between them.',
  chatting: 'This is a just chatting stream. The words carry it: keep the question, chat message or setup together with the answer, because the answer alone sounds random. Good moments: complete stories, hot takes, arguments with chat. Cut the detours and the reading of names, and leave the beat before a surprising line.',
  irl: 'This is an IRL stream out in the world. The place is a character, so show enough of it to know where we are, and keep the street, the strangers and their voices in the sound. Good moments: strangers, surprises, things going wrong. Awkward silences with a stranger are funny because they last: leave them longer than feels comfortable.',
  reactions: 'The streamer is reacting to something. Every video needs both: enough of the thing to understand it, with its own sound, and then the reaction. The gap between the two, when it sinks in, is the moment itself, so do not close it. Prefer layouts that show the two together.',
  podcast: 'This is a podcast or interview. People listen to the thinking, so barely cut inside an answer: a breath or a search for words is what makes it honest, and jump cuts make it look edited to mislead. Pick one self-contained question and answer, or one strong claim with its reason, and end when the thought is complete.',
  comedy: 'This is comedy. Timing is everything: keep the setup, the pause before the punchline and the laugh after it, because the pause is what builds the surprise. Cut the slack before the setup, never the silence just before the joke lands. End on the laugh, not after it.',
  roleplay: 'This is roleplay. Characters say things in a story: pick scenes with a clear conflict that make sense without the lore, and keep the back and forth, because the other person\'s answer is half the joke. In-world sounds (doors, radios, sirens, shots) tell the scene, so keep them. Do not treat what a character says as the streamer\'s own view.',
  esports: 'This is competitive play. Tension comes from what is at stake, so begin early enough to know it: the score, the last player standing. Keep the fight in one piece with the caster and the crowd, because their build-up is the emotion. End once the result is clear and the crowd has gone off.',
  tutorial: 'This is a tutorial. Each video teaches one complete tip: what the problem is, the steps in order, and the result. Someone has to be able to follow along, so do not skip a step, and leave time to see what is on screen while nobody talks. Cut the waiting and the mistakes that teach nothing.',
};

module.exports = { TASTE, STREAMS };
