const test = require('node:test');
const assert = require('node:assert/strict');

require('../js/i18n/i18n.js');
require('../js/i18n/id.js');
require('../js/i18n/en.js');
require('../js/numbers.js');
require('../js/color.js');
require('../js/themes.js');
require('../js/presets.js');
require('../js/title.js');
require('../js/store.js');
const { color, i18n, store, themes } = globalThis.Doorprize;

const ROLES = ['ground', 'surface', 'primary', 'secondary', 'tertiary'];

function hueAndSaturation(hex) {
  const [r, g, b] = [1, 3, 5].map((offset) => parseInt(hex.slice(offset, offset + 2), 16) / 255);
  const high = Math.max(r, g, b);
  const span = high - Math.min(r, g, b);
  if (span === 0) return { hue: 0, saturation: 0 };
  let hue = (r - g) / span + 4;
  if (high === r) hue = ((g - b) / span + 6) % 6;
  else if (high === g) hue = (b - r) / span + 2;
  return { hue: hue * 60, saturation: span / high };
}

test('there are at least six presets with their own id, name and colours', () => {
  assert.ok(themes.PRESETS.length >= 6);
  for (const read of [(p) => p.id, (p) => i18n.strings.themeNames[p.id], (p) => JSON.stringify(p.palette)]) {
    assert.equal(new Set(themes.PRESETS.map(read)).size, themes.PRESETS.length);
  }
  assert.ok(themes.PRESETS.every(({ id }) => id !== themes.CUSTOM_ID));
  assert.deepEqual(Object.keys(i18n.strings.themeNames), [...themes.PRESETS.map(({ id }) => id), themes.CUSTOM_ID]);
});

test('every preset role is a hex colour', () => {
  for (const { palette } of themes.PRESETS) {
    assert.deepEqual(Object.keys(palette), ROLES);
    assert.ok(ROLES.every((role) => color.isHex(palette[role])));
  }
});

test('the presets offer dark and light grounds', () => {
  const inks = new Set(themes.PRESETS.map(({ palette }) => color.readableOn(palette.ground)));
  assert.equal(inks.size, 2);
});

test('no preset uses violet', () => {
  for (const { id, palette } of themes.PRESETS) {
    for (const role of ROLES) {
      const { hue, saturation } = hueAndSaturation(palette[role]);
      assert.ok(saturation < 0.15 || hue < 245 || hue > 335, `${id} ${role} has hue ${Math.round(hue)}`);
    }
  }
});

test('text stays readable on every preset and the panel colour is used as chosen', () => {
  for (const { id, palette } of themes.PRESETS) {
    const tokens = color.deriveTokens(palette);
    for (const role of ROLES) {
      assert.ok(color.contrastRatio(tokens[`--${role}`], tokens[`--on-${role}`]) >= 4.5, `${id} ${role}`);
    }
    assert.equal(tokens['--surface'], palette.surface, id);
  }
});

test('the reel digits reach 7:1 on every preset', () => {
  for (const { id, palette } of themes.PRESETS) {
    const tokens = color.deriveTokens(palette);
    assert.ok(color.contrastRatio(tokens['--surface'], tokens['--on-surface']) >= 7, id);
  }
});

test('an unknown or empty id falls back to the first preset', () => {
  assert.equal(themes.findPreset(store.DEFAULTS.themeId), themes.PRESETS[0]);
  assert.equal(themes.findPreset('no-such-theme'), themes.PRESETS[0]);
  assert.equal(themes.findPreset(themes.PRESETS[2].id), themes.PRESETS[2]);
});

test('mixing a palette starts from the first preset', () => {
  assert.deepEqual(store.DEFAULTS.customPalette, themes.PRESETS[0].palette);
});

test('settings resolve to the preset or to the custom palette', () => {
  const customPalette = { ...store.DEFAULTS.customPalette, primary: '#123456' };
  const [, preset] = themes.PRESETS;
  assert.equal(themes.paletteFor({ themeId: preset.id, customPalette }), preset.palette);
  assert.equal(themes.paletteFor({ themeId: themes.CUSTOM_ID, customPalette }), customPalette);
});
