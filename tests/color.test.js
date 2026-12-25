const test = require('node:test');
const assert = require('node:assert/strict');
require('../js/color.js');

const color = globalThis.Doorprize.color;
const ROLES = ['ground', 'surface', 'primary', 'secondary', 'tertiary'];

// Seeded so that a failing palette can be reproduced.
function generator(seed) {
  let state = seed;
  return () => {
    state = (state * 48271) % 2147483647;
    return state / 2147483647;
  };
}

const toHex = (channels) => '#' + channels.map((v) => v.toString(16).padStart(2, '0')).join('');

function assertReadable(palette) {
  const t = color.deriveTokens(palette);
  const atLeast = (foreground, background, minimum) => {
    const ratio = color.contrastRatio(t[foreground], t[background]);
    assert.ok(ratio >= minimum,
      `${foreground} on ${background} is ${ratio} for ${JSON.stringify(palette)}`);
  };
  for (const role of ['ground', 'surface', 'primary', 'secondary', 'tertiary']) {
    atLeast(`--on-${role}`, `--${role}`, 4.5);
  }
  atLeast('--on-surface-muted', '--surface', 4.5);
  atLeast('--outline', '--surface', 3);
  atLeast('--focus', '--ground', 3);
  atLeast('--focus', '--surface', 3);
  atLeast('--error-text', '--surface', 4.5);
  for (const value of Object.values(t)) assert.ok(color.isHex(value), value);
  return t;
}

test('isHex accepts only six-digit hex strings', () => {
  assert.equal(color.isHex('#A1b2C3'), true);
  for (const bad of ['#fff', 'a1b2c3', '#a1b2c3d4', '#ggggggg', '', null, 7]) {
    assert.equal(color.isHex(bad), false, String(bad));
  }
});

test('contrastRatio matches WCAG reference values and ignores order', () => {
  assert.equal(color.contrastRatio('#000000', '#ffffff'), 21);
  assert.equal(color.contrastRatio('#ffffff', '#000000'), 21);
  assert.equal(color.contrastRatio('#336699', '#336699'), 1);
  assert.ok(Math.abs(color.contrastRatio('#777777', '#ffffff') - 4.48) < 0.01);
});

test('readableOn reaches 4.5 on every grey', () => {
  for (let v = 0; v < 256; v += 1) {
    const grey = toHex([v, v, v]);
    assert.ok(color.contrastRatio(grey, color.readableOn(grey)) >= 4.5, grey);
  }
});

test('deriveTokens returns every required property', () => {
  const tokens = color.deriveTokens({
    ground: '#14121F', surface: '#221F33', primary: '#B3263B', secondary: '#1F6F50', tertiary: '#E0A526',
  });
  assert.deepEqual(Object.keys(tokens).sort(), [
    '--error-text', '--focus', '--ground', '--lead', '--on-ground',
    '--on-primary', '--on-secondary', '--on-surface', '--on-surface-muted', '--on-tertiary',
    '--outline', '--primary', '--secondary', '--surface', '--tertiary',
  ]);
  assert.equal(tokens['--surface'], '#221f33');
  assert.equal(tokens['--focus'], '#e0a526');
});

test('a surface that rules out any focus colour is pulled towards the ground', () => {
  const tokens = assertReadable({
    ground: '#555555', surface: '#bcbcbc', primary: '#808080', secondary: '#808080', tertiary: '#808080',
  });
  assert.notEqual(tokens['--surface'], '#bcbcbc');
});

test('contrast holds over random palettes', () => {
  const random = generator(20261225);
  const channel = () => Math.floor(random() * 256);
  for (let i = 0; i < 3000; i += 1) {
    assertReadable(Object.fromEntries(ROLES.map((role) => [role, toHex([channel(), channel(), channel()])])));
  }
});

test('contrast holds over awkward mid-grey palettes', () => {
  const random = generator(7);
  const grey = () => {
    const v = 70 + Math.floor(random() * 130);
    return toHex([v, v, v]);
  };
  for (let i = 0; i < 1000; i += 1) {
    assertReadable(Object.fromEntries(ROLES.map((role) => [role, grey()])));
  }
});
