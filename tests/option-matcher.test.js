'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { matchOption, toBoolean } = require('../src/shared/option-matcher.js');
const { read } = require('./helpers.js');

const synonyms = read('field-mappings').optionSynonyms;
const opts = (...labels) => labels.map((l) => ({ label: l, value: l.toLowerCase() }));

test('exact, synonym and contains matches', () => {
  assert.equal(matchOption(opts('Select', 'India', 'USA'), 'india', synonyms).how, 'exact');
  assert.equal(matchOption(opts('Select', 'Bangalore'), 'Bengaluru', synonyms).how, 'synonym');
  assert.equal(matchOption(opts('Select', '30 days or less'), '30 days', synonyms).how, 'contains');
});

test('returns null when no option fits', () => {
  assert.equal(matchOption(opts('Immediate', '15 days'), '30 days', synonyms), null);
});

test('yes/no synonyms', () => {
  assert.equal(matchOption(opts('Y', 'N'), 'Yes', synonyms).index, 0);
  assert.equal(matchOption(opts('Yes', 'No'), 'No', synonyms).index, 1);
});

test('toBoolean', () => {
  assert.equal(toBoolean('Yes'), true);
  assert.equal(toBoolean('no'), false);
  assert.equal(toBoolean('maybe'), null);
});
