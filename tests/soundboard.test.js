const test = require('node:test');
const assert = require('node:assert/strict');
require('../js/presets.js');
require('../js/sounds/voices.js');
require('../js/sounds/spin-sounds.js');
require('../js/sounds/celebration-effects.js');
require('../js/soundboard.js');

test('a missing music script leaves the effects and preview controls usable', () => {
  let played = 0;
  const sound = {
    createChannel: () => ({
      blocks: { now: () => 0, sweep() { played += 1; }, thud() { played += 1; } },
      setLevel() {},
      cut() {},
    }),
  };
  const board = globalThis.Doorprize.soundboard.createSoundboard({ sound });
  board.celebrate({ picks: ['joy'] }, { picks: ['applause'] });
  assert.ok(played > 0);
  assert.equal(board.sample('celebrationMusic', ['joy']), 0);
});
