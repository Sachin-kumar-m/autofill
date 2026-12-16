/**
 * Visually marks fields on the page (outline + tint + tooltip) and restores them afterwards.
 */
(function (root) {
  'use strict';

  const ATTR = 'data-jaf-highlight';
  /** @type {Map<Element, {outline: string, offset: string, background: string, title: string|null}>} */
  const originals = new Map();

  /**
   * @param {Element} target
   * @param {{outline?: string, background?: string}} style
   * @param {string} tooltip
   * @param {string} level
   */
  function mark(target, style, tooltip, level) {
    if (!target || !style) return;
    if (!originals.has(target)) {
      originals.set(target, {
        outline: target.style.getPropertyValue('outline'),
        offset: target.style.getPropertyValue('outline-offset'),
        background: target.style.getPropertyValue('background-color'),
        title: target.getAttribute('title')
      });
    }
    if (style.outline) target.style.setProperty('outline', style.outline, 'important');
    target.style.setProperty('outline-offset', '2px', 'important');
    if (style.background) target.style.setProperty('background-color', style.background, 'important');
    target.setAttribute(ATTR, level);
    if (tooltip) target.setAttribute('title', tooltip);
  }

  /** @param {Element} target */
  function unmark(target) {
    const saved = originals.get(target);
    if (!saved) return;
    const restore = (prop, value) =>
      value ? target.style.setProperty(prop, value) : target.style.removeProperty(prop);
    restore('outline', saved.outline);
    restore('outline-offset', saved.offset);
    restore('background-color', saved.background);
    if (saved.title === null) target.removeAttribute('title');
    else target.setAttribute('title', saved.title);
    target.removeAttribute(ATTR);
    originals.delete(target);
  }

  function clearAll() {
    Array.from(originals.keys()).forEach(unmark);
  }

  const api = { mark, unmark, clearAll };
  root.JAF = root.JAF || {};
  root.JAF.highlighter = api;
  if (typeof module === 'object' && module.exports) module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
