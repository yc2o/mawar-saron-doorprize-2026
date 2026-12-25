const test = require('node:test');
const assert = require('node:assert/strict');
require('../js/reel-motion.js');
require('../js/digit-roll.js');

const { digitRoll, reelMotion } = globalThis.Doorprize;
const FRAME = 1 / 60;

function record(fromDigits) {
  const pulses = [];
  const reveals = [];
  let now = 0;
  const roll = digitRoll.createRoll({
    fromDigits,
    emit: {
      pulse: (slowness) => pulses.push({ slowness, at: now }),
      reveal: (index, isLast) => reveals.push({ index, isLast, at: now }),
    },
  });
  return {
    roll,
    pulses,
    reveals,
    run(from, to, step = FRAME) {
      for (now = from; now < to; now += step) roll.step(now);
    },
  };
}

test('every place starts on the digit it showed and ends on the digit it was given', () => {
  for (let digit = 0; digit < 10; digit += 1) {
    const { roll } = record([digit, 9 - digit, 4]);
    assert.deepEqual([0, 1, 2].map((index) => roll.at(index, 0).figure), [digit, 9 - digit, 4]);
    const to = [9 - digit, digit, (digit * 3) % 10];
    roll.settle(to, 3, 5);
    to.forEach((final, index) => {
      const rest = roll.at(index, roll.restAt(index));
      assert.deepEqual(rest, { figure: final, next: (final + 1) % 10, blend: 0, speed: rest.speed, isResting: true });
      assert.equal(roll.at(index, roll.restAt(index) + 60).speed, 0);
      assert.equal(roll.at(index, roll.restAt(index) - 0.01).isResting, false);
    });
  }
});

test('the reading is continuous: figures follow each other and the blend stays between 0 and 1', () => {
  const { roll } = record([0, 0, 0, 0]);
  roll.settle([7, 0, 9, 3], 3, 5);
  for (let index = 0; index < 4; index += 1) {
    let before = roll.at(index, 0.9);
    for (let time = 0.9; time < 9; time += 1 / 500) {
      const now = roll.at(index, time);
      assert.equal(now.next, (now.figure + 1) % 10);
      assert.ok(now.blend >= 0 && now.blend < 1 && now.speed >= 0);
      const way = ((now.figure + now.blend - before.figure - before.blend) % 10 + 10) % 10;
      assert.ok(way < 0.2 || way > 9.9, `place ${index} jumped by ${way} at ${time}`);
      before = now;
    }
  }
});

test('a place shows its final digit from its reveal on', () => {
  const { roll, reveals, run } = record([1, 2, 3]);
  roll.settle([4, 0, 8], 3, 5);
  run(0, 9);
  for (const { index, at } of reveals) {
    for (let time = at; time < 9; time += FRAME) assert.equal(roll.at(index, time).figure, [4, 0, 8][index]);
  }
});

test('nothing rests and nothing is revealed while the result is unknown', () => {
  const { roll, reveals, pulses, run } = record([0, 0, 0]);
  run(0, 40);
  assert.equal(roll.restAt(0), Infinity);
  assert.equal(roll.at(2, 40).isResting, false);
  assert.equal(reveals.length, 0);
  assert.ok(pulses.length > 500);
  assert.ok(pulses.every(({ slowness }) => slowness === 0));
});

test('each reveal comes once, from the left, and only the last one is marked', () => {
  const { roll, reveals, pulses, run } = record([0, 0, 0]);
  run(0, 3);
  roll.settle([1, 2, 5], 3, 5);
  run(3, 12);
  assert.deepEqual(reveals.map(({ index, isLast }) => [index, isLast]), [[0, false], [1, false], [2, true]]);
  assert.ok(reveals.every(({ index, at }) => at <= roll.restAt(index) && at > roll.restAt(index) - 0.35));
  const lastReveal = reveals[2].at;
  assert.ok(pulses.every(({ at }) => at < lastReveal));
  const alone = pulses.filter(({ at }) => at > roll.restAt(1));
  assert.ok(alone.length > 3 && alone.at(-1).slowness > 0.7 && alone.at(-1).slowness > alone[0].slowness);
});

test('a hidden tab that comes back late still gets every reveal exactly once', () => {
  const { roll, reveals, run } = record([0, 0, 0]);
  run(0, 3);
  roll.settle([1, 2, 5], 3, 5);
  roll.step(400);
  roll.step(401);
  assert.deepEqual(reveals.map(({ index }) => index), [0, 1, 2]);
});

test('it uses the movement of the reels unchanged', () => {
  const { roll } = record([3, 1, 4]);
  const spin = reelMotion.createSpin([3, 1, 4]);
  for (const target of [roll, spin]) target.settle([1, 5, 9], 3, 5);
  for (let time = 0; time < 9; time += 0.1) {
    for (let index = 0; index < 3; index += 1) assert.equal(roll.motion.position(index, time), spin.position(index, time));
  }
});
