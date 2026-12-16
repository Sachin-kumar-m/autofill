/**
 * Finds the dropdown / radio option that best corresponds to a saved value.
 */
(function (root) {
  'use strict';

  const { normalize } = root.JAF && root.JAF.textUtils ? root.JAF.textUtils : require('./text-utils.js');

  /**
   * @typedef {{label: string, value: string}} Option
   */

  /**
   * Returns the synonym groups that contain a normalised value.
   * @param {string} normalized
   * @param {string[][]} groups
   * @returns {string[][]}
   */
  function groupsFor(normalized, groups) {
    return (groups || []).map((g) => g.map(normalize)).filter((g) => g.includes(normalized));
  }

  /**
   * Matches a saved value against option labels/values.
   * Order: exact -> synonym -> whole-word containment. Returns null when nothing fits.
   * @param {Option[]} options
   * @param {string} value
   * @param {string[][]} [synonymGroups]
   * @returns {{index: number, how: string}|null}
   */
  function matchOption(options, value, synonymGroups) {
    const target = normalize(value);
    if (!target || !Array.isArray(options)) return null;
    const prepared = options.map((o) => ({ label: normalize(o.label), value: normalize(o.value) }));

    let idx = prepared.findIndex((o) => o.label === target || o.value === target);
    if (idx >= 0) return { index: idx, how: 'exact' };

    const groups = groupsFor(target, synonymGroups);
    if (groups.length) {
      idx = prepared.findIndex((o) => groups.some((g) => g.includes(o.label) || g.includes(o.value)));
      if (idx >= 0) return { index: idx, how: 'synonym' };
    }

    if (target.length >= 3) {
      const padded = ` ${target} `;
      const candidates = prepared
        .map((o, i) => ({ i, label: o.label }))
        .filter(
          (o) =>
            o.label && (` ${o.label} `.includes(padded) || (o.label.length >= 3 && padded.includes(` ${o.label} `)))
        );
      if (candidates.length) {
        candidates.sort((a, b) => a.label.length - b.label.length);
        return { index: candidates[0].i, how: 'contains' };
      }
    }
    return null;
  }

  /**
   * Interprets yes/no style values for checkboxes.
   * @param {string} value
   * @returns {boolean|null} null when the value isn't boolean-like
   */
  function toBoolean(value) {
    const v = normalize(value);
    if (['yes', 'y', 'true', '1', 'i agree', 'checked', 'on'].includes(v)) return true;
    if (['no', 'n', 'false', '0', 'unchecked', 'off'].includes(v)) return false;
    return null;
  }

  const api = { matchOption, toBoolean };
  root.JAF = root.JAF || {};
  root.JAF.optionMatcher = api;
  if (typeof module === 'object' && module.exports) module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
