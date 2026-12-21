'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const v = require('../scripts/lib/version.js');

test('nextVersion bumps patch, minor and major', () => {
  assert.equal(v.nextVersion('1.2.3', 'patch'), '1.2.4');
  assert.equal(v.nextVersion('1.2.3', 'minor'), '1.3.0');
  assert.equal(v.nextVersion('1.2.3', 'major'), '2.0.0');
});

test('explicit versions must be valid and higher', () => {
  assert.equal(v.nextVersion('1.2.3', '1.4.0'), '1.4.0');
  assert.throws(() => v.nextVersion('1.2.3', '1.2.3'), /higher/);
  assert.throws(() => v.nextVersion('1.2.3', '1.0.0'), /higher/);
  assert.throws(() => v.nextVersion('1.2.3', 'banana'), /not a valid/);
  assert.throws(() => v.nextVersion('1.2', 'patch'), /not a valid/);
});

test('compare orders numerically, not as strings', () => {
  assert.equal(v.compare('1.10.0', '1.9.0'), 1);
  assert.equal(v.compare('1.0.0', '1.0.0'), 0);
});

test('setVersionInText only touches the top-level version and keeps formatting', () => {
  const text =
    '{\n  "name": "x",\n  "version": "1.0.0",\n  "permissions": ["a", "b"],\n  "nested": {\n    "version": "9.9.9"\n  }\n}\n';
  const out = v.setVersionInText(text, '1.0.1');
  assert.match(out, /^ {2}"version": "1\.0\.1",$/m);
  assert.match(out, /"version": "9\.9\.9"/);
  assert.match(out, /\["a", "b"\]/);
  assert.throws(() => v.setVersionInText('{}', '1.0.1'), /top-level/);
});

test('assertSynced and assertUnused', () => {
  assert.equal(v.assertSynced({ manifest: '1.0.0', pkg: '1.0.0' }), '1.0.0');
  assert.throws(() => v.assertSynced({ manifest: '1.0.0', pkg: '1.0.1' }), /differ/);
  assert.throws(() => v.assertUnused('1.0.1', { zipExists: true }), /already exists/);
  assert.throws(() => v.assertUnused('1.0.1', { tags: ['v1.0.1'] }), /tag/);
  assert.doesNotThrow(() => v.assertUnused('1.0.2', { tags: ['v1.0.1'] }));
});

test('applyChangelog files Unreleased notes under the new version', () => {
  const text = '# Changelog\n\n## [Unreleased]\n\n- Added x\n\n## [1.0.0] - 2026-01-01\n';
  const out = v.applyChangelog(text, '1.1.0', '2026-02-02');
  assert.match(out, /## \[Unreleased\]\n\n## \[1\.1\.0\] - 2026-02-02\n\n- Added x/);
  assert.throws(() => v.applyChangelog('# Changelog', '1.1.0', '2026-02-02'), /Unreleased/);
});

test('writeVersion updates all three files and restore puts them back', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'jaf-ver-'));
  const files = {
    'manifest.json': '{\n  "manifest_version": 3,\n  "version": "1.0.0"\n}\n',
    'package.json': '{\n  "name": "x",\n  "version": "1.0.0"\n}\n',
    'package-lock.json':
      JSON.stringify({ name: 'x', version: '1.0.0', packages: { '': { name: 'x', version: '1.0.0' } } }, null, 2) + '\n'
  };
  for (const [name, text] of Object.entries(files)) fs.writeFileSync(path.join(dir, name), text);

  const originals = v.writeVersion(dir, '1.0.1');
  assert.deepEqual(v.readVersions(dir), { manifest: '1.0.1', pkg: '1.0.1' });
  const lock = JSON.parse(fs.readFileSync(path.join(dir, 'package-lock.json'), 'utf8'));
  assert.equal(lock.version, '1.0.1');
  assert.equal(lock.packages[''].version, '1.0.1');

  v.restore(originals);
  for (const [name, text] of Object.entries(files)) assert.equal(fs.readFileSync(path.join(dir, name), 'utf8'), text);
});

test('unreleasedIsEmpty detects missing notes', () => {
  assert.equal(v.unreleasedIsEmpty('# C\n\n## [Unreleased]\n\n## [1.0.0] - x\n- a\n'), true);
  assert.equal(v.unreleasedIsEmpty('# C\n\n## [Unreleased]\n\n- Added x\n\n## [1.0.0] - x\n'), false);
  assert.equal(v.unreleasedIsEmpty('# C\n\n## [Unreleased]\n- only entry\n'), false);
});
