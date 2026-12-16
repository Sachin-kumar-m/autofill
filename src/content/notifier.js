/**
 * On-page toast. Lives in a closed shadow root so the site's CSS can't restyle it.
 */
(function (root) {
  'use strict';

  const HOST_ID = 'jaf-toast-host';
  let timer = null;

  const STYLE = `
    :host { all: initial; }
    .toast { position: fixed; top: 16px; right: 16px; z-index: 2147483647; max-width: 360px;
      display: flex; gap: 12px; align-items: flex-start; padding: 12px 14px; border-radius: 10px;
      font: 14px/1.4 system-ui, -apple-system, 'Segoe UI', sans-serif; color: #fff;
      box-shadow: 0 6px 24px rgba(0,0,0,.28); border-left: 5px solid rgba(255,255,255,.55); }
    .success { background: #1b6e43; } .warning { background: #8a4b00; } .info { background: #26405f; }
    p { margin: 0; flex: 1; }
    button { all: unset; cursor: pointer; font-size: 18px; line-height: 1; padding: 2px 6px; border-radius: 6px; }
    button:hover, button:focus-visible { background: rgba(255,255,255,.22); }
  `;

  /**
   * @param {{kind?: 'success'|'warning'|'info', text: string, duration?: number, closeLabel?: string}} opts
   */
  function show(opts) {
    hide();
    const host = document.createElement('div');
    host.id = HOST_ID;
    const shadow = host.attachShadow({ mode: 'closed' });
    const style = document.createElement('style');
    style.textContent = STYLE;
    const box = document.createElement('div');
    box.className = `toast ${opts.kind || 'info'}`;
    box.setAttribute('role', opts.kind === 'warning' ? 'alert' : 'status');
    const p = document.createElement('p');
    p.textContent = opts.text;
    const close = document.createElement('button');
    close.type = 'button';
    close.textContent = '×';
    close.setAttribute('aria-label', opts.closeLabel || 'Dismiss');
    close.addEventListener('click', hide);
    box.append(p, close);
    shadow.append(style, box);
    document.documentElement.appendChild(host);
    if (opts.kind !== 'warning' && opts.duration > 0) timer = setTimeout(hide, opts.duration);
  }

  function hide() {
    clearTimeout(timer);
    const existing = document.getElementById(HOST_ID);
    if (existing) existing.remove();
  }

  const api = { show, hide };
  root.JAF = root.JAF || {};
  root.JAF.notifier = api;
  if (typeof module === 'object' && module.exports) module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
