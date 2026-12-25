const test = require('node:test');
const assert = require('node:assert/strict');
require('../js/numbers.js');

const numbers = globalThis.Doorprize.numbers;
const parse = (text) => numbers.parseExclusions(text);
const canonical = (text) => numbers.formatExclusions(parse(text).ranges);
const exclude = (text, number) =>
  numbers.formatExclusions(numbers.addExclusion(parse(text).ranges, number));
const fillWith = (...values) => (buffer) => {
  assert.ok(values.length, 'random source exhausted');
  buffer[0] = values.shift();
};

test('validateRange accepts an ascending pair of digit strings', () => {
  assert.deepEqual(numbers.validateRange(' 007 ', '180'), { ok: true, start: 7, end: 180, error: null });
  assert.equal(numbers.validateRange('0', '999999').ok, true);
});

test('validateRange names the failing rule', () => {
  const cases = [
    ['', '5', 'start-invalid'],
    ['-1', '5', 'start-invalid'],
    ['1.5', '5', 'start-invalid'],
    ['1', 'x', 'end-invalid'],
    ['1', '1e3', 'end-invalid'],
    ['1000000', '5', 'start-too-large'],
    ['1', '1000000', 'end-too-large'],
    ['5', '5', 'not-ascending'],
    ['6', '5', 'not-ascending'],
  ];
  for (const [start, end, error] of cases) {
    assert.deepEqual(numbers.validateRange(start, end), { ok: false, start: null, end: null, error });
  }
});

test('the specified examples reach their canonical form', () => {
  assert.equal(canonical('3, 10-40, 11, 95'), '3, 10-40, 95');
  assert.equal(exclude('1, 5-8', 9), '1, 5-9');
  assert.equal(exclude('1, 5-8, 10', 9), '1, 5-10');
  assert.equal(exclude('5', 6), '5-6');
  assert.equal(canonical('40-10'), '10-40');
  assert.equal(canonical('007, 7'), '7');
});

test('merging covers overlap, adjacency, bridging, nesting and duplicates', () => {
  assert.equal(canonical('1-5 3-9'), '1-9');
  assert.equal(canonical('1-5 6-9'), '1-9');
  assert.equal(canonical('1-3 7-9 4-6'), '1-9');
  assert.equal(canonical('1-20 5-6'), '1-20');
  assert.equal(canonical('8 8 8-8 2-4 2-4'), '2-4, 8');
  assert.equal(canonical('9 1 5'), '1, 5, 9');
});

test('addExclusion leaves its input untouched', () => {
  const ranges = [[1, 4]];
  assert.deepEqual(numbers.addExclusion(ranges, 5), [[1, 5]]);
  assert.deepEqual(ranges, [[1, 4]]);
});

test('every separator and dash variant is read', () => {
  assert.equal(canonical('1;3\n5\r\n7\t9  11,,13'), '1, 3, 5, 7, 9, 11, 13');
  for (const dash of ['-', '\u2013', '\u2014']) {
    assert.equal(canonical(`10${dash}12`), '10-12');
    assert.equal(canonical(`10 ${dash} 12, 20`), '10-12, 20');
  }
  assert.deepEqual(parse(''), { ranges: [], invalid: [] });
  assert.deepEqual(parse(' , ; \n '), { ranges: [], invalid: [] });
});

test('unreadable tokens are reported as typed', () => {
  const shapes = [
    '10-4o', '5-', '-8', '- 8', '5 -', 'abc', '1.5', '1-2-3', '5--7', '5 - - 7',
    '-', '\u2013', '+4', '3a', '1e3', '10 - 4o', '7:9',
  ];
  for (const shape of shapes) {
    assert.deepEqual(parse(`1, ${shape}, 2`), { ranges: [[1, 2]], invalid: [shape] }, shape);
  }
});

test('invisible characters from a chat change nothing', () => {
  for (const hidden of ['\u200B', '\u200E', '\u200F', '\u202A', '\u202C', '\u2060', '\u2066', '\u2069', '\uFEFF']) {
    const text = `${hidden}3${hidden}, 1${hidden}0-${hidden}40${hidden}`;
    assert.deepEqual(parse(text), { ranges: [[3, 3], [10, 40]], invalid: [] }, hidden.codePointAt(0).toString(16));
    assert.equal(numbers.validateRange(`${hidden}1`, `180${hidden}`).ok, true);
  }
});

test('a soft hyphen between two numbers is never read as one number', () => {
  assert.deepEqual(parse('10\u00AD40'), { ranges: [], invalid: ['10\u00AD40'] });
});

test('a dangling dash does not reach across a line break', () => {
  assert.deepEqual(parse('5-\n7'), { ranges: [[7, 7]], invalid: ['5-'] });
});

test('numbers far outside any range stay parseable after formatting', () => {
  const text = canonical('5-99999999999999999999999');
  assert.deepEqual(parse(text).invalid, []);
  assert.equal(numbers.countEligible(1, 10, parse(text).ranges), 4);
});

test('countEligible ignores exclusions outside the draw range', () => {
  assert.equal(numbers.countEligible(1, 180, []), 180);
  assert.equal(numbers.countEligible(1, 180, parse('3, 10-40, 95').ranges), 147);
  assert.equal(numbers.countEligible(10, 20, parse('0-5, 8-11, 19-30, 99').ranges), 7);
  assert.equal(numbers.countEligible(10, 20, parse('0-100').ranges), 0);
});

test('every index maps to a different eligible number', () => {
  const cases = [
    [1, 180, '3, 10-40, 95'],
    [0, 12, ''],
    [0, 12, '0, 12'],
    [10, 60, '0-5, 8-11, 13, 15, 30-35, 59-200, 500'],
    [5, 9, '1-4, 6, 8'],
    [999000, 999999, '999001-999998'],
  ];
  for (const [start, end, text] of cases) {
    const { ranges } = parse(text);
    const expected = [];
    for (let n = start; n <= end; n += 1) {
      if (!ranges.some(([from, to]) => n >= from && n <= to)) expected.push(n);
    }
    assert.equal(numbers.countEligible(start, end, ranges), expected.length);
    const drawn = expected.map((_, i) => numbers.drawNumber(start, end, ranges, fillWith(i)));
    assert.deepEqual(drawn, expected, `${start}-${end} without ${text}`);
  }
});

test('drawNumber returns null without asking for randomness when nothing is left', () => {
  assert.equal(numbers.drawNumber(1, 5, [[0, 9]], fillWith()), null);
});

test('values in the biased tail are rejected', () => {
  const limit = 2 ** 32 - (2 ** 32 % 10);
  assert.equal(numbers.drawNumber(0, 9, [], fillWith(0xffffffff, limit, 3)), 3);
  assert.equal(numbers.drawNumber(0, 9, [], fillWith(limit - 1)), 9);
});

test('real draws are uniform over the eligible numbers', () => {
  const { ranges } = parse('3, 10-40, 95');
  const counts = new Map();
  const draws = 200000;
  for (let i = 0; i < draws; i += 1) {
    const n = numbers.drawNumber(1, 180, ranges);
    counts.set(n, (counts.get(n) || 0) + 1);
  }
  const size = 147;
  assert.equal(counts.size, size);
  for (const n of counts.keys()) {
    assert.ok(n >= 1 && n <= 180 && !ranges.some(([from, to]) => n >= from && n <= to), String(n));
  }
  const expected = draws / size;
  const chiSquare = [...counts.values()].reduce((sum, c) => sum + (c - expected) ** 2 / expected, 0);
  // Wilson-Hilferty approximation of the critical value at p = 1e-6.
  const freedom = size - 1;
  const spread = 2 / (9 * freedom);
  const critical = freedom * (1 - spread + 4.753 * Math.sqrt(spread)) ** 3;
  assert.ok(chiSquare < critical, `chi-square ${chiSquare} exceeds ${critical}`);
});

test('reels are padded to at least three digits', () => {
  for (const [end, shown] of [[180, '007'], [2978, '0007'], [19836, '00007'], [9, '007'], [999999, '000007']]) {
    assert.equal(numbers.padNumber(7, numbers.reelCount(end)), shown);
  }
  assert.equal(numbers.MAX_NUMBER, 999999);
});
