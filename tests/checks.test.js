'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { checkProfileEmpty, filledKeys } = require('../scripts/lib/checks.js');

function projectWith(profile) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'jaf-prof-'));
  fs.mkdirSync(path.join(dir, 'config'));
  fs.writeFileSync(path.join(dir, 'config', 'profile.json'), JSON.stringify(profile));
  return dir;
}

test('an empty profile passes', () => {
  assert.deepEqual(checkProfileEmpty(projectWith({ firstName: '', email: ' ', customAnswers: { a: '' } })), []);
});

test('filled values block the release, naming keys but never values', () => {
  const errors = checkProfileEmpty(
    projectWith({ firstName: 'Asha', phone: '98765', customAnswers: { why: 'secret reason' } })
  );
  assert.equal(errors.length, 1);
  assert.match(errors[0], /firstName, phone, customAnswers\.why/);
  assert.doesNotMatch(errors[0], /Asha|98765|secret reason/);
});

test('missing profile file is not an error', () => {
  assert.deepEqual(checkProfileEmpty(fs.mkdtempSync(path.join(os.tmpdir(), 'jaf-none-'))), []);
});

test('the shipped config/profile.json is empty', () => {
  assert.deepEqual(checkProfileEmpty(path.join(__dirname, '..')), []);
});

test('filledKeys walks nested objects', () => {
  assert.deepEqual(filledKeys({ a: '', b: { c: 'x', d: '' }, e: 0 }), ['b.c', 'e']);
});
