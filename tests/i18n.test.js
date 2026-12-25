const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
require('../js/i18n/i18n.js');
require('../js/i18n/id.js');
require('../js/i18n/en.js');
require('../js/presets.js');

const { i18n, presets } = globalThis.Doorprize;
const page = fs.readFileSync(path.join(__dirname, '../index.html'), 'utf8');

function shapeOf(branch, prefix = '') {
  return Object.entries(branch).flatMap(([key, value]) => (typeof value === 'object'
    ? shapeOf(value, `${prefix}${key}.`)
    : `${prefix}${key}: ${typeof value}${typeof value === 'function' ? value.length : ''}`)).sort();
}

test('both languages have the same keys, kinds and parameters', () => {
  assert.deepEqual(i18n.languages(), ['id', 'en']);
  assert.deepEqual(shapeOf(i18n.dictionary('en')), shapeOf(i18n.dictionary('id')));
});

test('no text is empty', () => {
  for (const code of i18n.languages()) {
    const walk = (branch) => Object.values(branch).forEach((value) => {
      if (typeof value === 'object') walk(value);
      else if (typeof value === 'string') assert.ok(value.trim(), code);
    });
    walk(i18n.dictionary(code));
  }
});

test('every key in the page is a plain text in both languages', () => {
  const keys = [...page.matchAll(/data-i18n(?:-label)?="([^"]+)"/g)].map(([, key]) => key);
  assert.ok(keys.length > 30);
  for (const code of i18n.languages()) {
    for (const key of keys) {
      const text = key.split('.').reduce((branch, part) => branch?.[part], i18n.dictionary(code));
      assert.equal(typeof text, 'string', `${code} ${key}`);
    }
  }
});

test('every preset has a name in both languages', () => {
  for (const code of i18n.languages()) {
    for (const [group, { ids }] of Object.entries(presets.GROUPS)) {
      assert.deepEqual(Object.keys(i18n.dictionary(code).presetNames[group]), ids);
    }
  }
});

test('an unknown language falls back to Indonesian', () => {
  i18n.use('en');
  assert.equal(i18n.strings.languageName, 'English');
  i18n.use('fr');
  assert.equal(i18n.language, 'id');
});
