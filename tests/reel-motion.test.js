const test = require('node:test');
const assert = require('node:assert/strict');

require('../js/reel-motion.js');
const { SPIN_UP_SECONDS, settleSeconds, createSpin } = globalThis.Doorprize.reelMotion;

const STEP = 1 / 240;
const digitsOf = (number, reels) => [...String(number).padStart(reels, '0')].map(Number);

function settledSpin({ from, to, start, seconds }) {
  const spin = createSpin(from);
  spin.settle(to, start, seconds);
  return spin;
}

test('every reel rests exactly on its digit', () => {
  for (let number = 0; number < 1000; number += 1) {
    const to = digitsOf(number, 3);
    const spin = settledSpin({ from: digitsOf((number * 7) % 1000, 3), to, start: 2.8 + number / 997, seconds: 5.2 });
    to.forEach((digit, reel) => {
      const landed = spin.position(reel, spin.restAt(reel));
      assert.ok(Number.isInteger(landed));
      assert.equal(landed % 10, digit);
      assert.equal(spin.position(reel, spin.restAt(reel) + 1000), landed);
    });
  }
});

test('an automatic spin ends when the duration setting says', () => {
  for (let spinSeconds = 3; spinSeconds <= 30; spinSeconds += 1) {
    for (let reels = 3; reels <= 6; reels += 1) {
      const seconds = settleSeconds('auto', spinSeconds, reels);
      const start = spinSeconds - seconds;
      assert.ok(start >= SPIN_UP_SECONDS, 'the reels reach full speed before they settle');
      const spin = settledSpin({ from: digitsOf(0, reels), to: digitsOf(123456 % 10 ** reels, reels), start, seconds });
      assert.ok(Math.abs(spin.restAt(reels - 1) - spinSeconds) < 1e-9);
    }
  }
});

test('reels stop from the left and the last one takes the longest', () => {
  for (let reels = 3; reels <= 6; reels += 1) {
    const spin = settledSpin({ from: digitsOf(0, reels), to: digitsOf(5, reels), start: 3, seconds: 5.2 });
    const rests = Array.from({ length: reels }, (_, reel) => spin.restAt(reel));
    const gaps = rests.slice(1).map((rest, i) => rest - rests[i]);
    assert.ok(gaps.every((gap) => gap > 0));
    assert.equal(Math.max(...gaps), gaps[gaps.length - 1]);
  }
});

test('travel is continuous and never runs visibly backwards', () => {
  for (const [spinSeconds, reels] of [[3, 3], [3, 6], [8, 3], [8, 6], [30, 4]]) {
    const seconds = settleSeconds('auto', spinSeconds, reels);
    for (let digit = 0; digit < 10; digit += 1) {
      const spin = settledSpin({
        from: digitsOf(0, reels), to: Array(reels).fill(digit), start: spinSeconds - seconds, seconds,
      });
      for (let reel = 0; reel < reels; reel += 1) {
        for (let time = SPIN_UP_SECONDS + 0.5; time < spin.contactAt(reel) - STEP; time += STEP) {
          const travelled = spin.position(reel, time + STEP) - spin.position(reel, time);
          assert.ok(travelled >= 0, `reel ${reel} of ${reels} moved back at ${time}`);
          assert.ok(travelled < 40 * STEP, `reel ${reel} of ${reels} jumped at ${time}`);
        }
      }
    }
  }
});

test('the last figure of the last reel is slow enough to follow', () => {
  const spin = settledSpin({ from: [0, 0, 0], to: [1, 2, 3], start: 2.8, seconds: 5.2 });
  const target = spin.position(2, spin.restAt(2));
  let time = spin.contactAt(2);
  while (spin.position(2, time) > target - 1) time -= STEP;
  const lastFigure = spin.contactAt(2) - time;
  assert.ok(lastFigure > 0.8 && lastFigure < 1.4, `took ${lastFigure}`);
});

test('a reel winds up before it runs and settles with a small overshoot', () => {
  const spin = settledSpin({ from: [4, 4, 4], to: [7, 7, 7], start: 2.8, seconds: 5.2 });
  assert.equal(spin.position(0, 0), 4);
  assert.ok(spin.position(0, 0.3) < 3.8);
  const target = spin.position(0, spin.restAt(0));
  const overshoot = spin.position(0, spin.contactAt(0) + 0.05) - target;
  assert.ok(overshoot > 0.02 && overshoot < 0.2, `overshoot ${overshoot}`);
});

test('a manual spin cruises until it is told to settle', () => {
  const spin = createSpin([0, 0, 0]);
  assert.equal(spin.isSettling(), false);
  assert.equal(spin.restAt(2), Infinity);
  assert.equal(spin.contactAt(0), Infinity);
  assert.ok(spin.position(0, 120) > 1500);
  const seconds = settleSeconds('manual', 8, 3);
  spin.settle([0, 9, 5], 120, seconds);
  assert.equal(spin.isSettling(), true);
  assert.ok(seconds > 3 && seconds < 6);
  assert.deepEqual([0, 1, 2].map((reel) => spin.position(reel, 130) % 10), [0, 9, 5]);
});
