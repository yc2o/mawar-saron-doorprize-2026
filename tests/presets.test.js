const test = require('node:test');
const assert = require('node:assert/strict');
require('../js/presets.js');
require('../js/sounds/voices.js');
require('../js/sounds/celebration-music.js');
require('../js/sounds/celebration-effects.js');
require('../js/sounds/spin-sounds.js');

const { celebrationEffects, celebrationMusic, presets, spinSounds } = globalThis.Doorprize;
const { GROUPS, cleanGroup, createChooser } = presets;

test('every offered sound exists, and "design" is the only one without a file of its own', () => {
  assert.deepEqual(GROUPS.celebrationMusic.ids, Object.keys(celebrationMusic));
  assert.deepEqual(GROUPS.celebrationEffects.ids, Object.keys(celebrationEffects));
  assert.deepEqual(GROUPS.spinSounds.ids, ['design', ...Object.keys(spinSounds)]);
});

test('missing or damaged groups fall back to independent copies of the default', () => {
  for (const stored of [undefined, null, 'joy', { picks: 'joy' }, { picks: ['unknown'] }]) {
    assert.deepEqual(cleanGroup('celebrationMusic', stored), GROUPS.celebrationMusic.fallback);
  }
  cleanGroup('effects', undefined).picks.push('snow');
  assert.deepEqual(cleanGroup('effects', undefined).picks, ['confetti']);
});

test('ticking nothing is kept, and unknown or repeated names are dropped', () => {
  assert.deepEqual(cleanGroup('effects', { picks: [], mode: 'random' }), { picks: [], mode: 'random' });
  assert.deepEqual(cleanGroup('effects', { picks: ['stars', 'gone', 'snow', 'snow'], mode: 'x' }),
    { picks: ['snow', 'stars'], mode: 'together' });
});

test('nothing ticked plays nothing, one ticked always plays', () => {
  const choose = createChooser();
  for (const mode of presets.MODES) {
    assert.deepEqual(choose({ picks: [], mode }), []);
    assert.deepEqual(choose({ picks: ['joy'], mode }), ['joy']);
    assert.deepEqual(choose({ picks: ['joy'], mode }), ['joy']);
  }
});

test('together plays every ticked preset as a copy', () => {
  const picks = ['joy', 'bells'];
  const chosen = createChooser()({ picks, mode: 'together' });
  assert.deepEqual(chosen, picks);
  assert.notEqual(chosen, picks);
});

test('random plays exactly one, never the same twice in a row, and reaches all of them', () => {
  const choose = createChooser();
  const picks = ['joy', 'bells', 'jeng'];
  const seen = new Set();
  let last = null;
  for (let i = 0; i < 400; i += 1) {
    const chosen = choose({ picks, mode: 'random' });
    assert.equal(chosen.length, 1);
    assert.notEqual(chosen[0], last);
    [last] = chosen;
    seen.add(last);
  }
  assert.equal(seen.size, 3);
});

test('random still finds a preset after all of them played together', () => {
  const choose = createChooser(() => 0.99);
  const picks = ['joy', 'bells'];
  choose({ picks, mode: 'together' });
  assert.deepEqual(choose({ picks, mode: 'random' }), ['bells']);
  assert.deepEqual(choose({ picks, mode: 'random' }), ['joy']);
});

test('a chooser can be told what must not come next', () => {
  for (let i = 0; i < 50; i += 1) {
    assert.notEqual(createChooser(Math.random, ['joy'])({ picks: ['joy', 'bells', 'jeng'], mode: 'random' })[0], 'joy');
  }
  assert.deepEqual(createChooser(Math.random, ['joy'])({ picks: ['joy'], mode: 'random' }), ['joy']);
});
