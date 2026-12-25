const test = require('node:test');
const assert = require('node:assert/strict');
require('../js/designs/registry.js');

const { designs } = globalThis.Doorprize;
for (const id of ['glass', 'plain', 'star']) designs.register({ id });

test('a random draw leaves out the skipped designs and ignores unknown names', () => {
  assert.deepEqual(designs.withoutSkipped([]), ['glass', 'plain', 'star']);
  assert.deepEqual(designs.withoutSkipped(['plain', 'gone']), ['glass', 'star']);
});

test('skipping every design skips none, so there is always a stage', () => {
  assert.deepEqual(designs.withoutSkipped(['glass', 'plain', 'star']), ['glass', 'plain', 'star']);
});

test('an unknown design resolves to the default', () => {
  assert.equal(designs.find('gone').id, designs.DEFAULT_ID);
});
