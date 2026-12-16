/**
 * Text normalisation helpers shared by the scanner, matcher and UI.
 * Loaded as a classic script (no bundler) and also by Node for unit tests.
 */
(function (root) {
  'use strict';

  const STOP_WORDS = new Set([
    'the',
    'a',
    'an',
    'of',
    'your',
    'you',
    'please',
    'enter',
    'provide',
    'is',
    'are',
    'do',
    'does',
    'to',
    'for',
    'in',
    'on',
    'with',
    'what',
    'which',
    'have',
    'any',
    'required',
    'optional',
    'mm',
    'dd',
    'yyyy'
  ]);

  /**
   * Lowercases, splits camelCase/snake_case, strips punctuation and collapses spaces.
   * @param {string} text
   * @returns {string}
   */
  function normalize(text) {
    if (text === null || text === undefined) return '';
    return String(text)
      .replace(/([a-z])([A-Z])/g, '$1 $2')
      .toLowerCase()
      .replace(/[^\p{L}\p{N}]+/gu, ' ')
      .trim()
      .replace(/\s+/g, ' ');
  }

  /**
   * Normalises then splits into meaningful tokens (no stop words, no digit-only tokens, de-duplicated).
   * @param {string} text
   * @returns {string[]}
   */
  function tokenize(text) {
    const all = normalize(text).split(' ').filter(Boolean);
    const meaningful = all.filter((t) => !STOP_WORDS.has(t) && !/^\d+$/.test(t));
    const source = meaningful.length ? meaningful : all.filter((t) => !/^\d+$/.test(t));
    return Array.from(new Set(source));
  }

  /**
   * Pre-computes the comparable forms of a piece of text.
   * @param {string} text
   * @returns {{raw: string, tokens: string[], phrase: string, squashed: string}}
   */
  function prepare(text) {
    const tokens = tokenize(text);
    return { raw: text || '', tokens, phrase: tokens.join(' '), squashed: tokens.join('') };
  }

  /**
   * Levenshtein edit distance (iterative, two rows).
   * @param {string} a
   * @param {string} b
   * @returns {number}
   */
  function editDistance(a, b) {
    if (a === b) return 0;
    if (!a.length) return b.length;
    if (!b.length) return a.length;
    let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
    for (let i = 1; i <= a.length; i++) {
      const curr = [i];
      for (let j = 1; j <= b.length; j++) {
        const cost = a[i - 1] === b[j - 1] ? 0 : 1;
        curr[j] = Math.min(prev[j] + 1, curr[j - 1] + 1, prev[j - 1] + cost);
      }
      prev = curr;
    }
    return prev[b.length];
  }

  /**
   * Tokens match when equal, or within a small typo budget for longer words.
   * @param {string} a
   * @param {string} b
   * @returns {boolean}
   */
  function tokensMatch(a, b) {
    if (a === b) return true;
    const len = Math.min(a.length, b.length);
    if (len < 5) return false;
    const budget = len >= 9 ? 2 : 1;
    return editDistance(a, b) <= budget;
  }

  /**
   * Replaces {placeholders} in a template.
   * @param {string} template
   * @param {Object<string, string|number>} [vars]
   * @returns {string}
   */
  function format(template, vars) {
    return String(template).replace(/\{(\w+)\}/g, (match, key) =>
      vars && Object.prototype.hasOwnProperty.call(vars, key) ? String(vars[key]) : match
    );
  }

  /**
   * Turns a camelCase key into a readable label ("currentCtc" -> "Current ctc").
   * @param {string} key
   * @returns {string}
   */
  function humanizeKey(key) {
    const spaced = String(key)
      .replace(/([a-z])([A-Z0-9])/g, '$1 $2')
      .replace(/[_-]+/g, ' ')
      .trim();
    return spaced.charAt(0).toUpperCase() + spaced.slice(1);
  }

  const api = { STOP_WORDS, normalize, tokenize, prepare, editDistance, tokensMatch, format, humanizeKey };
  root.JAF = root.JAF || {};
  root.JAF.textUtils = api;
  if (typeof module === 'object' && module.exports) module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
