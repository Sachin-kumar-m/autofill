/**
 * Finds every fillable control on the page and describes it
 * (label, type, required, options...). Pure reading: never changes the page.
 */
(function (root) {
  'use strict';

  const SKIP_TYPES = new Set(['hidden', 'submit', 'button', 'image', 'reset', 'password', 'search']);
  const PLACEHOLDER_OPTION = /^(select|choose|pick|please select|please choose|none|-+)\b/i;

  /**
   * Text of a node without its form controls (so wrapping labels don't include option text).
   * @param {Element} node
   * @returns {string}
   */
  function textWithoutControls(node) {
    const clone = node.cloneNode(true);
    clone.querySelectorAll('input, select, textarea, option, script, style, svg').forEach((n) => n.remove());
    return (clone.textContent || '').replace(/\s+/g, ' ').trim();
  }

  /**
   * Collects controls from a document or shadow root, recursing into open shadow roots.
   * @param {Document|ShadowRoot|Element} scope
   * @param {Element[]} [out]
   * @returns {Element[]}
   */
  function collectControls(scope, out = []) {
    scope.querySelectorAll('input, textarea, select').forEach((el) => out.push(el));
    scope.querySelectorAll('*').forEach((el) => {
      if (el.shadowRoot) collectControls(el.shadowRoot, out);
    });
    return out;
  }

  function isVisible(el) {
    if (!el.getClientRects().length) return false;
    const style = getComputedStyle(el);
    return style.visibility !== 'hidden' && style.display !== 'none';
  }

  function labelText(el) {
    const parts = [];
    if (el.labels && el.labels.length) {
      for (const l of el.labels) parts.push(textWithoutControls(l));
    }
    return parts.join(' ').trim();
  }

  function ariaText(el) {
    const direct = (el.getAttribute('aria-label') || '').trim();
    if (direct) return direct;
    const ids = (el.getAttribute('aria-labelledby') || '').split(/\s+/).filter(Boolean);
    const rootNode = el.getRootNode();
    return ids
      .map((id) => (rootNode.getElementById ? rootNode.getElementById(id) : null))
      .filter(Boolean)
      .map((n) => (n.textContent || '').trim())
      .join(' ')
      .trim();
  }

  /**
   * Nearest short piece of text around the control, used as a weak signal when there is no <label>.
   * @param {Element} el
   * @returns {string}
   */
  function nearbyText(el) {
    const legend = el.closest('fieldset') && el.closest('fieldset').querySelector('legend');
    const legendText = legend ? (legend.textContent || '').replace(/\s+/g, ' ').trim() : '';
    let p = el.parentElement;
    for (let i = 0; p && i < 3; i++, p = p.parentElement) {
      if ((p.textContent || '').length > 300) break;
      const text = textWithoutControls(p);
      if (text && text.length <= 120) return `${legendText} ${text}`.trim();
    }
    return legendText;
  }

  function looksRequired(el, label) {
    return Boolean(
      el.required ||
      el.getAttribute('aria-required') === 'true' ||
      /\*/.test(label) ||
      (/\brequired\b/i.test(label) && !/not required/i.test(label))
    );
  }

  /** Custom-styled checkboxes are often 1px wide, so highlight their label/wrapper instead. */
  function pickTarget(el) {
    if (el.type === 'checkbox' || el.type === 'radio') {
      const r = el.getBoundingClientRect();
      if (r.width < 8 || r.height < 8) return el.closest('label') || el.parentElement || el;
    }
    return el;
  }

  function selectOptions(el) {
    return Array.from(el.options).map((o) => ({ label: (o.textContent || '').trim(), value: o.value }));
  }

  function radioLabel(el) {
    return (
      labelText(el) ||
      (el.getAttribute('aria-label') || '').trim() ||
      (el.nextSibling && el.nextSibling.textContent ? el.nextSibling.textContent.trim() : '') ||
      el.value
    );
  }

  function commonAncestor(elements) {
    let node = elements[0].parentElement;
    while (node && !elements.every((e) => node.contains(e))) node = node.parentElement;
    return node || elements[0].parentElement;
  }

  /** Question text above a radio group: legend, radiogroup label, or surrounding text minus option labels. */
  function groupQuestion(radios, optionLabels) {
    const first = radios[0];
    const group = first.closest('[role="radiogroup"]');
    const aria = group ? ariaText(group) : '';
    if (aria) return aria;
    const fieldset = first.closest('fieldset');
    const legend = fieldset && fieldset.querySelector('legend');
    if (legend && legend.textContent.trim()) return legend.textContent.replace(/\s+/g, ' ').trim();
    let node = commonAncestor(radios);
    for (let i = 0; node && i < 3; i++, node = node.parentElement) {
      let text = textWithoutControls(node);
      for (const l of optionLabels) if (l) text = text.replace(l, ' ');
      text = text.replace(/\s+/g, ' ').trim();
      if (text) return text;
    }
    return '';
  }

  function baseDescriptor(el) {
    const label = labelText(el);
    return {
      element: el,
      elements: [el],
      target: pickTarget(el),
      kind: 'text',
      type: (el.getAttribute('type') || el.tagName).toLowerCase(),
      name: el.getAttribute('name') || '',
      id: el.id || '',
      autocomplete: el.getAttribute('autocomplete') || '',
      label,
      ariaLabel: ariaText(el),
      placeholder: el.getAttribute('placeholder') || '',
      nearbyText: label ? '' : nearbyText(el),
      required: looksRequired(el, label),
      options: []
    };
  }

  /**
   * Scans a document and returns one descriptor per logical field (radio buttons are grouped).
   * @param {{includeHidden?: boolean, scope?: Document|ShadowRoot|Element}} [opts]
   * @returns {Object[]}
   */
  function scan(opts = {}) {
    const includeHidden = Boolean(opts.includeHidden);
    const controls = collectControls(opts.scope || document);
    const descriptors = [];
    const radioGroups = new Map();

    for (const el of controls) {
      const tag = el.tagName.toLowerCase();
      const type = (el.getAttribute('type') || 'text').toLowerCase();
      if (tag === 'input' && SKIP_TYPES.has(type)) continue;
      if (el.disabled || el.readOnly) continue;
      if (!includeHidden && !isVisible(el)) continue;

      if (tag === 'input' && type === 'radio') {
        const form = el.form ? Array.from(document.forms).indexOf(el.form) : -1;
        const key = `${form}|${el.getRootNode() === document ? 'doc' : 'shadow'}|${el.name || `__${descriptors.length}_${radioGroups.size}`}`;
        if (!radioGroups.has(key)) radioGroups.set(key, []);
        radioGroups.get(key).push(el);
        continue;
      }

      const d = baseDescriptor(el);
      if (tag === 'select') {
        d.kind = 'select';
        d.type = 'select';
        d.options = selectOptions(el);
      } else if (tag === 'textarea') {
        d.kind = 'textarea';
        d.type = 'textarea';
      } else if (type === 'checkbox') {
        d.kind = 'checkbox';
      } else if (type === 'file') {
        d.kind = 'file';
      }
      descriptors.push(d);
    }

    for (const radios of radioGroups.values()) {
      const optionLabels = radios.map(radioLabel);
      const question = groupQuestion(radios, optionLabels);
      const first = radios[0];
      descriptors.push({
        element: first,
        elements: radios,
        target: commonAncestor(radios) || first,
        kind: 'radio',
        type: 'radio',
        name: first.getAttribute('name') || '',
        id: '',
        autocomplete: '',
        label: question,
        ariaLabel: '',
        placeholder: '',
        nearbyText: '',
        required: radios.some((r) => r.required || r.getAttribute('aria-required') === 'true') || /\*/.test(question),
        options: radios.map((r, i) => ({ label: optionLabels[i], value: r.value }))
      });
    }

    descriptors.sort((a, b) => {
      const pos = a.element.compareDocumentPosition(b.element);
      return pos & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : pos & Node.DOCUMENT_POSITION_PRECEDING ? 1 : 0;
    });
    return descriptors;
  }

  /**
   * Is the field currently empty (from the user's point of view)?
   * @param {Object} d descriptor
   * @returns {boolean}
   */
  function isEmpty(d) {
    const el = d.element;
    switch (d.kind) {
      case 'checkbox':
        return !el.checked;
      case 'radio':
        return !d.elements.some((r) => r.checked);
      case 'file':
        return !(el.files && el.files.length);
      case 'select': {
        if (el.value === '') return true;
        const selected = el.options[el.selectedIndex];
        return Boolean(selected && PLACEHOLDER_OPTION.test((selected.textContent || '').trim()));
      }
      default:
        return String(el.value || '').trim() === '';
    }
  }

  const api = { scan, isEmpty, textWithoutControls };
  root.JAF = root.JAF || {};
  root.JAF.scanner = api;
  if (typeof module === 'object' && module.exports) module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
