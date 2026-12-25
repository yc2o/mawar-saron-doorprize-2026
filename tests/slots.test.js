const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
require('../js/i18n/i18n.js');
require('../js/i18n/id.js');
require('../js/i18n/en.js');

const { i18n } = globalThis.Doorprize;
const root = path.join(__dirname, '..');
const page = fs.readFileSync(path.join(root, 'index.html'), 'utf8');

test('every file that the page loads exists', () => {
  const files = [...page.matchAll(/<(?:script|link)[^>]+(?:src|href)="([^"]+)"/g)].map(([, file]) => file);
  assert.ok(files.length > 30);
  for (const file of files) assert.ok(fs.existsSync(path.join(root, file)), file);
});

test('every design that a file registers has its tags and a name in both languages', () => {
  for (const file of fs.readdirSync(path.join(root, 'js/designs'))) {
    const id = fs.readFileSync(path.join(root, 'js/designs', file), 'utf8').match(/designs\.register\(\{\s*id: '([^']+)'/)?.[1];
    if (!id) continue;
    assert.ok(page.includes(`src="js/designs/${file}"`), `${file} is not loaded`);
    for (const code of i18n.languages()) assert.ok(i18n.dictionary(code).designNames[id], `${id} has no name in ${code}`);
  }
});
