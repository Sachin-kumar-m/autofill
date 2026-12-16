/**
 * Writes values into controls in a way modern frameworks (React, Angular, Vue) notice.
 */
(function (root) {
  'use strict';

  const { toBoolean } =
    root.JAF && root.JAF.optionMatcher ? root.JAF.optionMatcher : require('../shared/option-matcher.js');

  function dispatch(el, types) {
    for (const type of types) {
      const EventCtor = type === 'blur' || type === 'focusout' ? FocusEvent : Event;
      el.dispatchEvent(new EventCtor(type, { bubbles: type !== 'blur', composed: true }));
    }
  }

  /** Uses the prototype's native setter so React's value tracker sees the change. */
  function setNativeValue(el, value) {
    const proto =
      el.tagName === 'TEXTAREA'
        ? HTMLTextAreaElement.prototype
        : el.tagName === 'SELECT'
          ? HTMLSelectElement.prototype
          : HTMLInputElement.prototype;
    const setter = Object.getOwnPropertyDescriptor(proto, 'value').set;
    setter.call(el, value);
  }

  /**
   * Fills one descriptor according to a match result.
   * @param {Object} d scanner descriptor
   * @param {{value: string, optionIndex: number}} match
   * @returns {boolean} true when the control now holds a value
   */
  function fill(d, match) {
    try {
      const el = d.element;
      switch (d.kind) {
        case 'select': {
          if (match.optionIndex < 0) return false;
          el.selectedIndex = match.optionIndex;
          dispatch(el, ['input', 'change', 'blur']);
          return el.selectedIndex === match.optionIndex;
        }
        case 'radio': {
          const target = d.elements[match.optionIndex];
          if (!target) return false;
          target.click();
          if (!target.checked) {
            target.checked = true;
            dispatch(target, ['input', 'change']);
          }
          return target.checked;
        }
        case 'checkbox': {
          const want = toBoolean(match.value);
          if (want === null) return false;
          if (el.checked !== want) el.click();
          if (el.checked !== want) {
            el.checked = want;
            dispatch(el, ['input', 'change']);
          }
          return el.checked === want;
        }
        case 'file':
          return false;
        default: {
          setNativeValue(el, match.value);
          dispatch(el, ['input', 'change', 'blur']);
          return String(el.value) !== '';
        }
      }
    } catch (error) {
      return false;
    }
  }

  const api = { fill };
  root.JAF = root.JAF || {};
  root.JAF.filler = api;
  if (typeof module === 'object' && module.exports) module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
