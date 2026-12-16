'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { normalize, tokenize, tokensMatch, format, humanizeKey } = require('../src/shared/text-utils.js');

test('normalize splits camelCase, snake_case and strips punctuation', () => {
  assert.equal(normalize('firstName'), 'first name');
  assert.equal(normalize('E-mail  Address *'), 'e mail address');
  assert.equal(normalize('phone_no'), 'phone no');
});

test('tokenize drops stop words and digit-only tokens', () => {
  assert.deepEqual(tokenize('Please enter your Email'), ['email']);
  assert.deepEqual(tokenize('question_12345 phone'), ['question', 'phone']);
});

test('tokensMatch tolerates small typos only for longer words', () => {
  assert.equal(tokensMatch('emial', 'email'), false); // transposition is 2 edits
  assert.equal(tokensMatch('numbr', 'number'), true);
  assert.equal(tokensMatch('cat', 'car'), false);
});

test('format fills placeholders and leaves unknown ones', () => {
  assert.equal(format('{a} of {b}', { a: 1 }), '1 of {b}');
});

test('humanizeKey', () => {
  assert.equal(humanizeKey('currentCtc'), 'Current Ctc');
});
