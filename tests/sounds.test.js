const test = require('node:test');
const assert = require('node:assert/strict');
require('../js/sounds/voices.js');
require('../js/sounds/celebration-music.js');
require('../js/sounds/celebration-effects.js');

const { celebrationEffects, celebrationMusic, voices } = globalThis.Doorprize;

function lastSound({ play }) {
  let end = 0;
  let count = 0;
  const note = ({ at, attack = 0, hold = 0, decay = 0, seconds = 0 }) => {
    assert.ok(at >= 10, 'nothing is planned before the start');
    count += 1;
    end = Math.max(end, at + attack + hold + decay * 0.35 + seconds * 0.7);
  };
  play({ tone: note, thud: note, sweep: note, ringBell: (frequency, at, peak, seconds) => note({ at, decay: seconds }) }, 10);
  return { count, seconds: end - 10 };
}

test('notes are tuned to A4 at 440 Hz', () => {
  const near = (note, frequency) => assert.ok(Math.abs(voices.pitch(note) - frequency) < 0.01, note);
  near('A4', 440);
  near('D2', 73.416);
  near('C#4', 277.183);
  near('B5', 987.767);
  near('F#6', 1479.978);
});

test('every piece of music has the length it claims, six to fifteen seconds with its echo', () => {
  for (const [id, sound] of Object.entries(celebrationMusic)) {
    const { seconds } = lastSound(sound);
    assert.ok(sound.seconds >= 5.5 && sound.seconds <= 15, id);
    // The estimate stops well above the silence that `seconds` is measured to.
    assert.ok(sound.seconds >= seconds - 0.1 && sound.seconds - seconds < 3.5, `${id} ends at ${seconds}`);
  }
});

test('every effect plays and is over in eight seconds', () => {
  for (const [id, sound] of Object.entries(celebrationEffects)) {
    const { count, seconds } = lastSound(sound);
    assert.ok(count > 0 && seconds <= 8 && sound.seconds <= 8, `${id} ends at ${seconds}`);
  }
});
