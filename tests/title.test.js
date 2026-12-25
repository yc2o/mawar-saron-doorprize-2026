const test = require('node:test');
const assert = require('node:assert/strict');
require('../js/title.js');
require('../js/fonts.js');

const { fonts, title } = globalThis.Doorprize;
const DEFAULT_LINES = title.DEFAULT_TITLE.split('\n');
// Every character is half as wide as the font is high.
const widthOf = (text) => text.length / 2;
const place = { widthOf, width: 1000, height: 240, lineHeight: 1, largest: 100 };

test('an empty title and one of only spaces mean the default', () => {
  for (const text of ['', '   ', '\n \n']) {
    assert.deepEqual(title.linesOf(text), DEFAULT_LINES);
    assert.equal(title.tabTitle(text), DEFAULT_LINES.join(' '));
  }
});

test('typing is left alone, including spaces and a fresh line at the end', () => {
  for (const text of ['Natal ', 'Natal\n', ' a  b\n\nc ']) assert.equal(title.limit(text), text);
});

test('lines beyond the third join the third', () => {
  assert.equal(title.limit('a\r\nb\rc\nd\n'), 'a\nb\nc d ');
  assert.deepEqual(title.linesOf('a\nb\nc\nd'), ['a', 'b', 'c d']);
});

test('the text stops at 120 characters and never inside one', () => {
  assert.equal(title.limit('x'.repeat(200)).length, title.MAX_LENGTH);
  const pairs = title.limit('\u{1D538}'.repeat(200));
  assert.equal([...pairs].length, title.MAX_LENGTH);
  assert.ok(pairs.endsWith('\u{1D538}'));
});

test('empty lines disappear and inner spaces collapse on the stage', () => {
  assert.deepEqual(title.linesOf('  Natal   2026 \n\n Bersama '), ['Natal 2026', 'Bersama']);
  assert.equal(title.tabTitle('Natal\nBersama'), 'Natal Bersama');
});

test('a title that fits keeps the full size', () => {
  assert.deepEqual(title.fit({ ...place, lines: ['ten chars.', 'abc'] }), { size: 100, breaks: false });
});

test('three lines shrink to the height, a wide line to the width', () => {
  assert.deepEqual(title.fit({ ...place, lines: ['a', 'b', 'c'] }), { size: 80, breaks: false });
  assert.deepEqual(title.fit({ ...place, lines: ['x'.repeat(25)] }), { size: 80, breaks: false });
});

test('a very long line is broken when that makes it clearly larger, and then fits', () => {
  const line = 'word '.repeat(20).trim();
  const { size, breaks } = title.fit({ ...place, lines: [line] });
  assert.equal(breaks, true);
  assert.ok(size > (1000 / widthOf(line)) * 1.35);
  const perRow = Math.floor((1000 / size) * 2);
  assert.ok(Math.ceil(line.length / perRow) * size <= 240);
});

test('one endless word is never broken', () => {
  assert.deepEqual(title.fit({ ...place, lines: ['x'.repeat(100)] }), { size: 20, breaks: false });
});

test('four to six fonts are offered, and an unknown one falls back to the first', () => {
  assert.ok(fonts.FONTS.length >= 4 && fonts.FONTS.length <= 6);
  assert.equal(fonts.find('gone').id, 'texturina');
  assert.equal(fonts.stackOf('anton'), '"Anton", Georgia, serif');
});
