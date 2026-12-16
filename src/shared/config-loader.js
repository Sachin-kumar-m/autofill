/**
 * Loads the bundled JSON config and merges the user's saved edits on top.
 * Only runs in extension pages (popup / options), never in web pages.
 */
(function (root) {
  'use strict';

  const { STORAGE_KEYS, CONFIG_FILES } = root.JAF.constants;
  const storage = root.JAF.storage;

  /**
   * @param {string} path extension-relative path
   * @returns {Promise<any>}
   */
  async function readJson(path) {
    const response = await fetch(chrome.runtime.getURL(path));
    if (!response.ok) throw new Error(`Could not load ${path}`);
    return response.json();
  }

  /**
   * Loads the four bundled config files.
   * @returns {Promise<{profile: Object, mappings: Object, messages: Object, settings: Object}>}
   */
  async function loadDefaults() {
    const [profile, mappings, messages, settings] = await Promise.all([
      readJson(CONFIG_FILES.profile),
      readJson(CONFIG_FILES.mappings),
      readJson(CONFIG_FILES.messages),
      readJson(CONFIG_FILES.settings)
    ]);
    return { profile, mappings, messages, settings };
  }

  /**
   * Saved values win over file defaults; customAnswers are merged key by key.
   * @param {Object} defaults
   * @param {Object} [saved]
   * @returns {Object}
   */
  function mergeProfile(defaults, saved) {
    const merged = { ...defaults, ...(saved || {}) };
    // Saved custom answers replace the defaults entirely, so rows the user deleted stay deleted.
    merged.customAnswers = { ...((saved && saved.customAnswers) || defaults.customAnswers || {}) };
    if (!String(merged.fullName || '').trim()) {
      merged.fullName = [merged.firstName, merged.lastName].filter((p) => String(p || '').trim()).join(' ');
    }
    return merged;
  }

  /**
   * @returns {Promise<{profile: Object, mappings: Object, messages: Object, settings: Object, learnedMappings: Object[]}>}
   */
  async function loadConfig() {
    const defaults = await loadDefaults();
    const stored = await storage.get([STORAGE_KEYS.profile, STORAGE_KEYS.learnedMappings]);
    return {
      ...defaults,
      profile: mergeProfile(defaults.profile, stored[STORAGE_KEYS.profile]),
      learnedMappings: stored[STORAGE_KEYS.learnedMappings] || []
    };
  }

  /** @param {Object} profile */
  function saveProfile(profile) {
    return storage.set({ [STORAGE_KEYS.profile]: profile });
  }

  function resetProfile() {
    return storage.remove(STORAGE_KEYS.profile);
  }

  /** @param {Object[]} list */
  function saveLearnedMappings(list) {
    return storage.set({ [STORAGE_KEYS.learnedMappings]: list });
  }

  /**
   * Adds (or replaces) a remembered label -> profile key mapping.
   * @param {{pattern: string, key: string, scope: string}} mapping scope is "global" or a hostname
   * @returns {Promise<void>}
   */
  async function addLearnedMapping(mapping) {
    const stored = await storage.get(STORAGE_KEYS.learnedMappings);
    const list = (stored[STORAGE_KEYS.learnedMappings] || []).filter(
      (m) => !(m.pattern === mapping.pattern && m.scope === mapping.scope)
    );
    list.push(mapping);
    await saveLearnedMappings(list);
  }

  root.JAF.configLoader = {
    loadDefaults,
    loadConfig,
    mergeProfile,
    saveProfile,
    resetProfile,
    saveLearnedMappings,
    addLearnedMapping
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
