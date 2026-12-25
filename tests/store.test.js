const test = require('node:test');
const assert = require('node:assert/strict');
require('../js/numbers.js');
require('../js/color.js');
require('../js/themes.js');
require('../js/i18n/i18n.js');
require('../js/i18n/id.js');
require('../js/i18n/en.js');
require('../js/presets.js');
require('../js/title.js');
require('../js/store.js');

const store = globalThis.Doorprize.store;

function useStorage(descriptor) {
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, ...descriptor });
}

function memoryStorage(initial) {
  const entries = new Map();
  const storage = {
    getItem: (key) => (entries.has(key) ? entries.get(key) : initial ?? null),
    setItem: (key, value) => entries.set(key, String(value)),
  };
  useStorage({ value: storage });
  return entries;
}

const loadFrom = (value) => {
  memoryStorage(typeof value === 'string' ? value : JSON.stringify(value));
  return store.load();
};

const custom = {
  start: 0,
  end: 2978,
  rangeDraft: { start: '0', end: '30o' },
  exclusionText: '3, 10-4o',
  stopMode: 'manual',
  spinSeconds: 30,
  titleText: 'Natal\nBersama',
  fontId: 'anton',
  designId: 'plain',
  designMode: 'random',
  skippedDesigns: ['star'],
  themeId: 'custom',
  customPalette: {
    ground: '#000000', surface: '#111111', primary: '#222222', secondary: '#333333', tertiary: '#AABBCC',
  },
  effects: { picks: ['fireworks', 'snow'], mode: 'random' },
  celebrationMusic: { picks: [], mode: 'together' },
  celebrationEffects: { picks: ['bells', 'cymbal'], mode: 'together' },
  spinSounds: { picks: ['drums', 'clock'], mode: 'together' },
  language: 'en',
  volume: 0,
  muted: true,
  fullMotion: true,
  history: [{ number: 7, at: '2026-12-25T12:00:00.000Z', excluded: true }],
  hasOpenWinner: true,
};

test('empty storage yields the defaults as independent copies', () => {
  memoryStorage();
  const first = store.load();
  assert.deepEqual(first, store.DEFAULTS);
  first.history.push({});
  first.customPalette.ground = '#ffffff';
  assert.deepEqual(store.load(), store.DEFAULTS);
});

test('saved settings survive a reload, including unreadable numbers', () => {
  memoryStorage();
  assert.equal(store.save(custom), 'saved');
  assert.deepEqual(store.load(), custom);
});

test('older pages receive only supported sounds and respect silence', () => {
  const entries = memoryStorage();
  store.load();
  for (const picks of [['bells', 'cymbal'], ['cymbal'], []]) {
    const settings = { ...custom, celebrationEffects: { picks, mode: 'together' } };
    assert.equal(store.save(settings), 'saved');
    const legacy = JSON.parse(entries.values().next().value).celebrationSounds;
    assert.deepEqual(legacy.picks, picks.filter((id) => id === 'bells'));
    assert.deepEqual(store.load(), settings);
  }
});

test('a tab never overwrites what another tab has saved', () => {
  const entries = memoryStorage();
  const settings = store.load();
  assert.equal(store.isOutdated(), false);
  assert.equal(store.save(settings), 'saved');
  assert.equal(store.save({ ...settings, muted: true }), 'saved');
  assert.equal(store.isOutdated(), false);

  const [key] = entries.keys();
  const newer = JSON.stringify({ ...settings, exclusionText: '9' });
  entries.set(key, newer);
  assert.equal(store.isOutdated(), true);
  assert.equal(store.save(settings), 'outdated');
  assert.equal(entries.get(key), newer);

  assert.equal(store.load().exclusionText, '9');
  assert.equal(store.isOutdated(), false);
  assert.equal(store.save({ ...settings, exclusionText: '9, 12' }), 'saved');
});

test('a tab may save again after the storage was emptied', () => {
  const entries = memoryStorage();
  store.save(custom);
  entries.clear();
  assert.equal(store.isOutdated(), false);
  assert.equal(store.save(custom), 'saved');
});

test('corrupt or non-object JSON falls back to the defaults', () => {
  for (const raw of ['{oops', '', 'null', '42', '"text"', '[]', 'true']) {
    assert.deepEqual(loadFrom(raw), store.DEFAULTS, raw);
  }
});

test('each wrong field falls back alone', () => {
  const wrong = {
    exclusionText: 5,
    stopMode: 'fast',
    spinSeconds: 2,
    rangeDraft: { start: 1, end: '5' },
    titleText: ['Natal'],
    fontId: 7,
    designId: 4,
    designMode: 'all',
    skippedDesigns: 'star',
    themeId: null,
    customPalette: 'red',
    effects: { picks: ['rain'], mode: 'fast' },
    celebrationMusic: 'joy',
    celebrationEffects: { picks: ['joy'] },
    spinSounds: { picks: 'clock' },
    language: 'fr',
    volume: 1.5,
    muted: 'yes',
    fullMotion: 1,
    hasOpenWinner: 'yes',
  };
  for (const [field, value] of Object.entries(wrong)) {
    assert.deepEqual(loadFrom({ ...custom, [field]: value }),
      { ...custom, [field]: store.DEFAULTS[field] }, field);
  }
});

test('a damaged history also closes the winner it held', () => {
  assert.deepEqual(loadFrom({ ...custom, history: {} }), { ...custom, history: [], hasOpenWinner: false });
});

test('one bad palette role keeps the other roles', () => {
  const loaded = loadFrom({ ...custom, customPalette: { ...custom.customPalette, primary: 'red' } });
  assert.deepEqual(loaded.customPalette,
    { ...custom.customPalette, primary: store.DEFAULTS.customPalette.primary });
});

test('an unusable range never comes out of load', () => {
  const range = (start, end) => {
    const loaded = loadFrom({ start, end });
    return [loaded.start, loaded.end];
  };
  assert.deepEqual(range('5', 90), [1, 90]);
  assert.deepEqual(range(5, -1), [5, 180]);
  assert.deepEqual(range(2.5, 1000000), [1, 180]);
  assert.deepEqual(range(500, 'x'), [1, 180]);
  assert.deepEqual(range(9, 9), [1, 180]);
});

test('damaged history entries are dropped and the rest kept', () => {
  const at = '2026-12-25T12:00:00.000Z';
  const loaded = loadFrom({
    history: [
      null, 'x', { number: -1, at }, { number: 4, at: 'yesterday' }, { number: 4, at: 5 },
      { number: 4, at, excluded: 'no' }, { number: 9, at, excluded: true, extra: 1 },
    ],
  });
  assert.deepEqual(loaded.history, [{ number: 4, at, excluded: false }, { number: 9, at, excluded: true }]);
});

test('a localStorage that throws never breaks load or save', () => {
  const fail = () => {
    throw new Error('SecurityError');
  };
  for (const descriptor of [{ get: fail }, { value: { getItem: fail, setItem: fail } }, { value: undefined }]) {
    useStorage(descriptor);
    assert.deepEqual(store.load(), store.DEFAULTS);
    assert.equal(store.isOutdated(), false);
    assert.equal(store.save(custom), 'blocked');
  }
});

test('the single effect of older storage becomes a selection', () => {
  const picksAfter = (stored) => loadFrom(stored).effects;
  assert.deepEqual(picksAfter({ celebration: 'petals' }), { picks: ['petals'], mode: 'together' });
  assert.deepEqual(picksAfter({ celebration: 'none' }), { picks: [], mode: 'together' });
  assert.deepEqual(picksAfter({ celebration: 'rain' }), store.DEFAULTS.effects);
  assert.deepEqual(picksAfter({ celebration: 'petals', effects: { picks: ['snow'], mode: 'random' } }),
    { picks: ['snow'], mode: 'random' });
});

test('older storage with one group of sounds is divided without losing a choice', () => {
  const after = (celebrationSounds) => {
    const { celebrationMusic, celebrationEffects } = loadFrom({ celebrationSounds });
    return [celebrationMusic, celebrationEffects];
  };
  assert.deepEqual(after({ picks: ['joy', 'silentNight', 'jeng', 'applause'], mode: 'together' }),
    [{ picks: ['joy', 'silentNight'], mode: 'together' }, { picks: ['applause', 'jeng'], mode: 'together' }]);
  assert.deepEqual(after({ picks: ['bells'], mode: 'random' }),
    [{ picks: [], mode: 'random' }, { picks: ['bells'], mode: 'random' }]);
  assert.deepEqual(after({ picks: [], mode: 'random' }), [{ picks: [], mode: 'random' }, { picks: [], mode: 'random' }]);
  for (const untouched of [undefined, 'joy', { picks: ['joy'], mode: 'random' }]) {
    assert.deepEqual(after(untouched), [store.DEFAULTS.celebrationMusic, store.DEFAULTS.celebrationEffects]);
  }
  const chosen = { picks: ['gloria'], mode: 'random' };
  assert.deepEqual(loadFrom({ celebrationMusic: chosen, celebrationSounds: { picks: ['silentNight'] } }).celebrationMusic, chosen);
});
