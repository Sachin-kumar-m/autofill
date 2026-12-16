'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const c = require('../src/content/confidence.js');
const { prepare } = require('../src/shared/text-utils.js');
const { read } = require('./helpers.js');

const settings = read('settings');

test('keywordScore: exact > containment > squashed > fuzzy', () => {
  const kw = prepare('first name');
  assert.equal(c.keywordScore(kw, prepare('First Name')), 1);
  const contain = c.keywordScore(kw, prepare('Your first name here'));
  assert.ok(contain >= 0.75 && contain < 1);
  assert.equal(c.keywordScore(prepare('email'), prepare('E-mail')), 0.95);
  assert.ok(c.keywordScore(prepare('linkedin profile'), prepare('linkdin')) <= 0.6);
  assert.equal(c.keywordScore(kw, prepare('phone')), 0);
});

test('hasNegative matches whole words and long stems only', () => {
  const negs = ['ip', 'relocat'].map(prepare);
  assert.equal(c.hasNegative(prepare('ip address'), negs), true);
  assert.equal(c.hasNegative(prepare('zip code'), negs), false);
  assert.equal(c.hasNegative(prepare('open to relocation'), negs), true);
});

test('ambiguityFactor: ties are penalised, clear winners are not', () => {
  const conf = settings.confidence;
  assert.equal(c.ambiguityFactor(0.9, 0.1, conf), 1);
  assert.equal(c.ambiguityFactor(0.8, 0.8, conf), conf.ambiguityFloor);
  const mid = c.ambiguityFactor(0.8, 0.65, conf);
  assert.ok(mid > conf.ambiguityFloor && mid < 1);
});

test('levelFor uses configured thresholds', () => {
  const conf = settings.confidence;
  assert.equal(c.levelFor(0.8, conf), 'high');
  assert.equal(c.levelFor(0.6, conf), 'medium');
  assert.equal(c.levelFor(0.3, conf), 'low');
});

test('scoreCandidate returns an explainable breakdown', () => {
  const candidate = {
    keywords: ['email'],
    negativeKeywords: ['confirm'],
    autocomplete: ['email'],
    inputTypes: ['email'],
    typeWeight: 0.8
  };
  const desc = {
    autocomplete: 'email',
    inputType: 'email',
    label: prepare('Email'),
    ariaLabel: prepare(''),
    nameId: prepare('email'),
    placeholder: prepare(''),
    nearbyText: prepare('')
  };
  const r = c.scoreCandidate(desc, candidate, settings);
  assert.ok(r.raw > 0.99);
  assert.deepEqual(Object.keys(r.breakdown).sort(), ['autocomplete', 'inputType', 'label', 'nameId']);
  assert.equal(r.negativeHit, false);
});
