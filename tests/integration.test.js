'use strict';
/**
 * End-to-end: scanner -> matcher -> filler -> highlighter -> completion, on a fake application form.
 * jsdom has no layout, so includeHiddenFields is switched on for the run.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const { JSDOM } = require('jsdom');
const { makeConfig } = require('./helpers.js');

const HTML = `
<form id="apply">
  <label for="fn">First name *</label><input id="fn" name="first_name" required>
  <label>Last name <input name="lname" required></label>
  <label for="em">E-mail</label><input id="em" type="email" name="email" required>
  <label for="ph">Phone</label><input id="ph" type="tel" name="phone">
  <label for="ct">Country *</label>
  <select id="ct" name="country" required><option value="">Select…</option><option value="IN">India</option><option value="US">United States</option></select>
  <fieldset><legend>Are you legally authorized to work in India? *</legend>
    <label><input type="radio" name="auth" value="y" required> Yes</label>
    <label><input type="radio" name="auth" value="n"> No</label></fieldset>
  <label for="why">Why do you want to work here? *</label><textarea id="why" required></textarea>
  <label for="pu">Profile link *</label><input id="pu" type="url" required>
  <label for="fc">Favourite colour *</label><input id="fc" required>
  <label for="np">Notice period</label><input id="np" value="Already typed by user">
  <label for="cv">Resume *</label><input id="cv" type="file" required>
  <input type="hidden" name="csrf" value="x"><input type="submit" value="Apply">
</form>`;

function boot() {
  const dom = new JSDOM(`<!doctype html><body>${HTML}</body>`, { url: 'https://jobs.example.com/apply' });
  const w = dom.window;
  Object.assign(globalThis, {
    document: w.document,
    Node: w.Node,
    Event: w.Event,
    FocusEvent: w.FocusEvent,
    getComputedStyle: w.getComputedStyle.bind(w),
    HTMLInputElement: w.HTMLInputElement,
    HTMLTextAreaElement: w.HTMLTextAreaElement,
    HTMLSelectElement: w.HTMLSelectElement,
    location: w.location
  });
  for (const file of [
    'shared/text-utils',
    'shared/option-matcher',
    'content/confidence',
    'content/matcher',
    'content/scanner',
    'content/filler',
    'content/highlighter',
    'content/notifier',
    'content/content-script'
  ]) {
    delete require.cache[require.resolve(`../src/${file}.js`)];
    require(`../src/${file}.js`);
  }
  return w.document;
}

const config = makeConfig();
config.settings.behavior.includeHiddenFields = true;

test('fills what it can, flags the rest, and reports completion', () => {
  const doc = boot();
  const report = globalThis.JAF.app.fill(config);
  const byLabel = (needle) => report.fields.find((f) => f.label.includes(needle));

  assert.equal(doc.getElementById('fn').value, 'Asha');
  assert.equal(doc.querySelector('[name=lname]').value, 'Rao');
  assert.equal(doc.getElementById('em').value, 'asha@example.com');
  assert.equal(doc.getElementById('ph').value, '+91 98765 43210');
  assert.equal(doc.getElementById('ct').value, 'IN');
  assert.equal(doc.querySelector('[name=auth][value=y]').checked, true);
  assert.match(doc.getElementById('why').value, /mission/);

  // user-entered value untouched
  assert.equal(doc.getElementById('np').value, 'Already typed by user');
  assert.equal(byLabel('Notice').status, 'skipped-existing');

  // hidden + submit inputs are never scanned
  assert.ok(!report.fields.some((f) => f.name === 'csrf'));

  // low confidence: NOT filled, highlighted
  const profileLink = byLabel('Profile link');
  assert.equal(profileLink.status, 'low-confidence');
  assert.equal(doc.getElementById('pu').value, '');
  assert.equal(doc.getElementById('pu').getAttribute('data-jaf-highlight'), 'low');

  // unknown required field and file upload: highlighted, not filled
  assert.equal(byLabel('Favourite').status, 'unmatched');
  assert.equal(doc.getElementById('fc').getAttribute('data-jaf-highlight'), 'low');
  assert.equal(byLabel('Resume').status, 'file');
  assert.equal(doc.getElementById('cv').getAttribute('data-jaf-highlight'), 'low');

  // confidently filled fields are not highlighted
  assert.equal(doc.getElementById('fn').hasAttribute('data-jaf-highlight'), false);

  // completion counts only required fields
  assert.equal(report.completion.requiredTotal, 9);
  assert.equal(report.completion.requiredDone, 6);
  assert.equal(report.summary.attention, 3);
});

test('editing a highlighted field clears its highlight and finishes the run', () => {
  const doc = boot();
  globalThis.JAF.app.fill(config);
  const type = (id, value) => {
    const el = doc.getElementById(id);
    el.value = value;
    el.dispatchEvent(new globalThis.Event('input', { bubbles: true }));
  };
  type('pu', 'https://example.com/me');
  assert.equal(doc.getElementById('pu').hasAttribute('data-jaf-highlight'), false);
  type('fc', 'teal');
  assert.equal(doc.getElementById('fc').hasAttribute('data-jaf-highlight'), false);
  assert.equal(doc.getElementById('cv').getAttribute('data-jaf-highlight'), 'low'); // still needs a file
  assert.equal(doc.getElementById('jaf-toast-host'), null); // not complete yet
});

test('scan is a dry run: nothing is filled but problems are highlighted', () => {
  const doc = boot();
  const report = globalThis.JAF.app.scan(config);
  assert.equal(doc.getElementById('fn').value, '');
  assert.ok(report.fields.some((f) => f.status === 'ready'));
  assert.equal(doc.getElementById('fc').getAttribute('data-jaf-highlight'), 'low');
});

test('clearHighlights restores the page', () => {
  const doc = boot();
  globalThis.JAF.app.fill(config);
  globalThis.JAF.app.clearHighlights();
  assert.equal(doc.querySelectorAll('[data-jaf-highlight]').length, 0);
  assert.equal(doc.getElementById('fc').getAttribute('style') || '', '');
});

test('fillOne maps a field to a chosen detail', () => {
  const doc = boot();
  const report = globalThis.JAF.app.fill(config);
  const field = report.fields.find((f) => f.label.includes('Profile link'));
  const result = globalThis.JAF.app.fillOne(config, field.id, 'website');
  assert.equal(result.ok, true);
  assert.equal(doc.getElementById('pu').value, 'https://asha.dev');
  assert.equal(doc.getElementById('pu').hasAttribute('data-jaf-highlight'), false);
});
