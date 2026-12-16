/**
 * Thin promise wrapper around chrome.storage.local.
 * Local (not sync) storage is deliberate: personal details never leave this device.
 */
(function (root) {
  'use strict';

  /**
   * @param {string|string[]} keys
   * @returns {Promise<Object>}
   */
  function get(keys) {
    return chrome.storage.local.get(keys);
  }

  /**
   * @param {Object} items
   * @returns {Promise<void>}
   */
  function set(items) {
    return chrome.storage.local.set(items);
  }

  /**
   * @param {string|string[]} keys
   * @returns {Promise<void>}
   */
  function remove(keys) {
    return chrome.storage.local.remove(keys);
  }

  root.JAF = root.JAF || {};
  root.JAF.storage = { get, set, remove };
})(typeof globalThis !== 'undefined' ? globalThis : this);
