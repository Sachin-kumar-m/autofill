'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { parseArgs } = require('../scripts/ship.js');

test('parses bump and flags', () => {
  const o = parseArgs(['minor', '--tag', '--publish', '--dry-run', '-y']);
  assert.deepEqual([o.bump, o.tag, o.publish, o.dryRun, o.yes], ['minor', true, true, true, true]);
});

test('accepts an explicit version in two forms', () => {
  assert.equal(parseArgs(['2.0.0']).version, '2.0.0');
  assert.equal(parseArgs(['--version', '2.1.0']).version, '2.1.0');
});

test('rejects missing bump, conflicting bumps and unknown flags', () => {
  assert.throws(() => parseArgs([]), /bump the version/);
  assert.throws(() => parseArgs(['patch', '1.2.3']), /either/);
  assert.throws(() => parseArgs(['patch', '--yolo']), /Unknown argument/);
});

test('help does not require a bump', () => {
  assert.equal(parseArgs(['--help']).help, true);
});
