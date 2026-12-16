'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const matcher = require('../src/content/matcher.js');
const { makeConfig, desc, contextFor } = require('./helpers.js');

const config = makeConfig();
const ctx = contextFor(config);
const run = (d, c = ctx) => matcher.matchField(d, c);

test('exact label match is high confidence', () => {
  const r = run(desc({ label: 'First name *', name: 'first_name' }));
  assert.equal(r.key, 'firstName');
  assert.equal(r.level, 'high');
  assert.equal(r.value, 'Asha');
});

test('agreeing signals reinforce each other (noisy-OR)', () => {
  const weak = run(desc({ label: 'Email address' }));
  const strong = run(desc({ label: 'Email address', type: 'email', name: 'email', autocomplete: 'email' }));
  assert.equal(strong.key, 'email');
  assert.ok(strong.confidence > weak.confidence);
  assert.equal(strong.level, 'high');
});

test('"Confirm email" maps to confirmEmail, not email', () => {
  const r = run(desc({ label: 'Confirm email', type: 'email' }));
  assert.equal(r.key, 'confirmEmail');
  assert.equal(r.value, 'asha@example.com');
});

test('plain "Name" is the full name, "Company name" is not', () => {
  assert.equal(run(desc({ label: 'Name' })).key, 'fullName');
  assert.equal(run(desc({ label: 'Company name' })).key, 'currentCompany');
});

test('field with different wording still matches ("Mobile number")', () => {
  assert.equal(run(desc({ label: 'Mobile number', type: 'tel' })).key, 'phone');
});

test('typo in label is tolerated at lower confidence', () => {
  const r = run(desc({ label: 'Linkdin profile url' }));
  assert.equal(r.key, 'linkedin');
});

test('unknown field is unmatched', () => {
  const r = run(desc({ label: 'Favourite colour' }));
  assert.equal(r.matched, false);
});

test('ambiguous url field ends up low confidence', () => {
  const r = run(desc({ label: 'Profile link', type: 'url' }));
  assert.equal(r.level, 'low');
});

test('select with a matching option resolves the option index', () => {
  const r = run(
    desc({
      kind: 'select',
      type: 'select',
      label: 'Country',
      options: [
        { label: 'Select', value: '' },
        { label: 'India', value: 'IN' }
      ]
    })
  );
  assert.equal(r.key, 'country');
  assert.equal(r.optionIndex, 1);
  assert.equal(r.level, 'high');
});

test('select without a matching option is capped and flagged', () => {
  const r = run(
    desc({
      kind: 'select',
      type: 'select',
      label: 'Notice period',
      options: [
        { label: 'Immediate', value: 'i' },
        { label: '60 days', value: '60' }
      ]
    })
  );
  assert.equal(r.key, 'noticePeriod');
  assert.equal(r.problem, 'no-option');
  assert.ok(r.confidence <= config.settings.confidence.noOptionCap);
  assert.equal(r.level, 'low');
});

test('radio question: authorised vs sponsorship stay separate', () => {
  const yesNo = [
    { label: 'Yes', value: 'yes' },
    { label: 'No', value: 'no' }
  ];
  const auth = run(
    desc({ kind: 'radio', type: 'radio', label: 'Are you legally authorized to work in India?', options: yesNo })
  );
  const spons = run(
    desc({
      kind: 'radio',
      type: 'radio',
      label: 'Will you now or in the future require visa sponsorship?',
      options: yesNo
    })
  );
  assert.equal(auth.key, 'workAuthorization');
  assert.equal(auth.optionIndex, 0);
  assert.equal(spons.key, 'requiresSponsorship');
  assert.equal(spons.optionIndex, 1);
});

test('value that cannot go in the control is capped (email type, bad value)', () => {
  const bad = makeConfig({ email: 'not-an-email' });
  const r = run(desc({ label: 'Email', type: 'email' }), contextFor(bad));
  assert.equal(r.problem, 'value-mismatch');
  assert.equal(r.level, 'low');
});

test('matched field with empty profile value reports no-data', () => {
  const r = run(desc({ label: 'GitHub' }), contextFor(makeConfig({ github: '' })));
  assert.equal(r.key, 'github');
  assert.equal(r.problem, 'no-data');
});

test('custom answers match free-text questions', () => {
  const r = run(desc({ kind: 'textarea', type: 'textarea', label: 'Why do you want to work here?' }));
  assert.equal(r.key, 'custom:why do you want to work here');
  assert.match(r.value, /mission/);
});

test('learned mapping wins with full confidence, scoped to host', () => {
  const learned = {
    ...config,
    learnedMappings: [{ pattern: 'reach you at', key: 'phone', scope: 'jobs.example.com' }]
  };
  const hit = run(desc({ label: 'Reach you at' }), contextFor(learned));
  assert.equal(hit.key, 'phone');
  assert.equal(hit.confidence, 1);
  const elsewhere = run(desc({ label: 'Reach you at' }), contextFor(learned, { hostname: 'other.com' }));
  assert.equal(elsewhere.matched, false);
});
