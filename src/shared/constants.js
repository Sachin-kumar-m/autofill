/**
 * Constants shared by extension pages (popup, options, service worker).
 */
(function (root) {
  'use strict';

  const api = {
    STORAGE_KEYS: Object.freeze({
      profile: 'profile',
      learnedMappings: 'learnedMappings'
    }),
    CONFIG_FILES: Object.freeze({
      profile: 'config/profile.json',
      mappings: 'config/field-mappings.json',
      messages: 'config/messages.json',
      settings: 'config/settings.json'
    }),
    /** Injected in this order, all frames. Order matters: later files depend on earlier ones. */
    CONTENT_SCRIPT_FILES: Object.freeze([
      'src/shared/text-utils.js',
      'src/shared/option-matcher.js',
      'src/content/confidence.js',
      'src/content/matcher.js',
      'src/content/scanner.js',
      'src/content/filler.js',
      'src/content/highlighter.js',
      'src/content/notifier.js',
      'src/content/content-script.js'
    ])
  };
  root.JAF = root.JAF || {};
  root.JAF.constants = api;
  if (typeof module === 'object' && module.exports) module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
