/**
 * Popup controller: injects the content scripts on demand, runs scan/fill in every
 * reachable frame, aggregates the reports, and shows the toast on the page.
 */
(function () {
  'use strict';

  const { format, normalize, humanizeKey } = window.JAF.textUtils;
  const { CONTENT_SCRIPT_FILES } = window.JAF.constants;
  const { loadConfig, addLearnedMapping } = window.JAF.configLoader;

  const $ = (id) => document.getElementById(id);
  const state = { config: null, tab: null, fields: [], messages: null };

  /* ---------- small utilities ---------- */

  const text = (path, vars) => {
    const value = path.split('.').reduce((o, k) => (o ? o[k] : undefined), state.config.messages);
    return format(value === undefined ? path : value, vars);
  };

  function setStatus(message, isError) {
    const el = $('status');
    el.textContent = message || '';
    el.classList.toggle('error', Boolean(isError));
  }

  function setBusy(busy) {
    ['fill', 'scan', 'clear'].forEach((id) => ($(id).disabled = busy));
  }

  function applyStaticMessages() {
    document.querySelectorAll('[data-msg]').forEach((el) => {
      el.textContent = text(el.dataset.msg);
    });
  }

  function configForPage() {
    const { profile, mappings, settings, messages, learnedMappings } = state.config;
    return { profile, mappings, settings, messages, learnedMappings };
  }

  /* ---------- talking to the page ---------- */

  async function inject(tabId) {
    await chrome.scripting.executeScript({
      target: { tabId, allFrames: true },
      files: CONTENT_SCRIPT_FILES
    });
  }

  /** Runs JAF.app[method](...args) in the given frames (or all). Never throws for a single bad frame. */
  async function callApp(method, args, frameIds) {
    const target = { tabId: state.tab.id };
    if (frameIds) target.frameIds = frameIds;
    else target.allFrames = true;
    const results = await chrome.scripting.executeScript({
      target,
      args: [method, args],
      func: (name, params) => {
        try {
          return globalThis.JAF.app[name](...params);
        } catch (error) {
          return { __error: String(error && error.message ? error.message : error) };
        }
      }
    });
    return results.filter((r) => r.result && !r.result.__error);
  }

  /* ---------- running a scan / fill ---------- */

  async function run(method) {
    setBusy(true);
    setStatus(text('popup.working'));
    try {
      await inject(state.tab.id);
      const results = await callApp(method, [configForPage()]);
      state.fields = [];
      let requiredTotal = 0;
      let requiredDone = 0;
      for (const { frameId, result } of results) {
        requiredTotal += result.completion.requiredTotal;
        requiredDone += result.completion.requiredDone;
        for (const field of result.fields) state.fields.push({ ...field, frameId, key2: `${frameId}:${field.id}` });
      }
      if (!state.fields.length) {
        $('results').hidden = true;
        setStatus(text('popup.noFields'));
        return;
      }
      setStatus('');
      render(method, requiredTotal, requiredDone);
      if (method === 'fill') await toastForRun(requiredTotal, requiredDone);
    } catch (error) {
      const restricted = /cannot access|extension gallery|chrome:\/\//i.test(String(error && error.message));
      setStatus(
        restricted ? text('popup.restrictedPage') : text('popup.genericError', { error: error.message || error }),
        true
      );
    } finally {
      setBusy(false);
    }
  }

  async function toastForRun(requiredTotal, requiredDone) {
    const t = state.config.messages.toast;
    const filled = state.fields.filter((f) => f.status === 'filled').length;
    const low = state.fields.filter((f) => f.status === 'low-confidence').length;
    const remaining = requiredTotal - requiredDone;
    let kind = 'success';
    let message;
    if (requiredTotal === 0) {
      kind = 'info';
      message = format(t.noRequiredDetected, { filled });
    } else if (remaining === 0) {
      message = format(t.allRequiredFilled, { filled });
    } else {
      kind = 'warning';
      message = format(t.needAttention, { count: remaining });
    }
    if (low > 0 && kind !== 'success') message += ` ${format(t.lowConfidenceNote, { count: low })}`;
    await callApp(
      'notify',
      [{ kind, text: message, duration: state.config.settings.behavior.toastDurationMs, closeLabel: t.close }],
      [0]
    );
  }

  /* ---------- rendering ---------- */

  const REASON_KEYS = {
    'low-confidence': 'lowConfidence',
    unmatched: 'unmatched',
    'no-data': 'noData',
    'no-option': 'noOption',
    file: 'file',
    'fill-failed': 'failed',
    'skipped-existing': 'skippedExisting',
    filled: 'filled'
  };

  function fieldTitle(field) {
    return field.label || field.name || text('popup.fieldFallbackLabel');
  }

  function render(method, requiredTotal, requiredDone) {
    $('results').hidden = false;
    const counts = {
      filled: state.fields.filter((f) => f.status === 'filled').length,
      ready: state.fields.filter((f) => f.status === 'ready').length,
      attention: state.fields.filter((f) => f.attention).length,
      skipped: state.fields.filter((f) => f.status === 'skipped-existing').length
    };
    $('summary').textContent = text(method === 'scan' ? 'popup.scanSummary' : 'popup.summary', counts);
    const required = $('required');
    required.textContent = requiredTotal
      ? text('popup.requiredSummary', { done: requiredDone, total: requiredTotal })
      : '';
    required.classList.toggle('done', requiredTotal > 0 && requiredDone === requiredTotal);
    renderAttention();
    renderDebug();
  }

  function mapOptions() {
    const { profile } = state.config;
    const options = Object.keys(state.config.mappings.fields)
      .filter((k) =>
        String(
          profile[k] ||
            (state.config.mappings.fields[k].valueFrom && profile[state.config.mappings.fields[k].valueFrom]) ||
            ''
        ).trim()
      )
      .map((k) => ({ value: k, label: humanizeKey(k) }));
    for (const [phrase, answer] of Object.entries(profile.customAnswers || {})) {
      if (String(answer).trim()) options.push({ value: `custom:${phrase}`, label: phrase });
    }
    return options;
  }

  function renderAttention() {
    const list = $('attention-list');
    list.replaceChildren();
    const needing = state.fields.filter((f) => f.attention);
    $('attention-heading').hidden = !needing.length;
    if (!needing.length) {
      const li = document.createElement('li');
      li.className = 'high';
      li.textContent = text('popup.allClear');
      list.appendChild(li);
      return;
    }
    for (const field of needing) list.appendChild(attentionItem(field));
  }

  function attentionItem(field) {
    const li = document.createElement('li');
    li.className = field.level;
    const name = document.createElement('div');
    name.className = 'field-name';
    name.textContent = `${fieldTitle(field)}${field.required ? ' *' : ''}`;
    const meta = document.createElement('div');
    meta.className = 'field-meta';
    const reason = text(`reasons.${REASON_KEYS[field.status] || 'unmatched'}`);
    meta.textContent = field.guessLabel
      ? `${reason} · ${text('popup.confidence', { percent: Math.round(field.confidence * 100) })} · ${humanizeKey(field.guessLabel.replace(/^custom:/, ''))}`
      : reason;
    li.append(name, meta);

    if (field.kind !== 'file') li.appendChild(mapControl(field, li));
    return li;
  }

  function mapControl(field, li) {
    const wrap = document.createElement('div');
    wrap.className = 'map';
    const select = document.createElement('select');
    select.setAttribute('aria-label', text('popup.mapLabel'));
    const placeholder = new Option(text('popup.mapPlaceholder'), '');
    select.add(placeholder);
    for (const o of mapOptions()) select.add(new Option(o.label, o.value));
    const scope = document.createElement('select');
    scope.setAttribute('aria-label', 'Scope');
    const hostname = new URL(state.tab.url).hostname;
    scope.add(new Option(text('popup.mapThisSite'), hostname));
    scope.add(new Option(text('popup.mapAllSites'), 'global'));
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = text('popup.mapSave');
    button.disabled = true;
    select.addEventListener('change', () => (button.disabled = !select.value));
    button.addEventListener('click', () => mapAndFill(field, select.value, scope.value, li, button));
    const row = document.createElement('div');
    row.className = 'map-row';
    row.append(select, scope);
    wrap.append(row, button);
    return wrap;
  }

  async function mapAndFill(field, key, scope, li, button) {
    button.disabled = true;
    const [reply] = await callApp('fillOne', [configForPage(), field.id, key], [field.frameId]);
    if (!reply || !reply.result.ok) {
      setStatus(text('popup.mapFailed'), true);
      button.disabled = false;
      return;
    }
    const pattern = normalize(field.label || field.name);
    if (pattern) {
      await addLearnedMapping({ pattern, key, scope });
      state.config = await loadConfig();
    }
    field.attention = false;
    field.status = 'filled';
    li.remove();
    setStatus(text('popup.mapSaved'));
    const remaining = state.fields.filter((f) => f.required && f.attention).length;
    if (remaining === 0 && state.fields.some((f) => f.required)) {
      const t = state.config.messages.toast;
      await callApp(
        'notify',
        [
          {
            kind: 'success',
            text: t.resolvedAll,
            duration: state.config.settings.behavior.toastDurationMs,
            closeLabel: t.close
          }
        ],
        [0]
      );
    }
    renderDebug();
  }

  function renderDebug() {
    const list = $('debug-list');
    list.replaceChildren();
    for (const f of state.fields) {
      const li = document.createElement('li');
      li.className = f.level;
      const name = document.createElement('div');
      name.className = 'field-name';
      name.textContent = `${fieldTitle(f)}${f.required ? ' *' : ''}`;
      const meta = document.createElement('div');
      meta.className = 'field-meta';
      meta.textContent = `${f.kind} · ${f.status} · ${f.key || '—'} · ${Math.round(f.confidence * 100)}% (${f.level}) · ${f.source}`;
      const detail = document.createElement('code');
      const signals = Object.entries(f.breakdown || {})
        .filter(([, v]) => v && v.contribution !== undefined)
        .map(([k, v]) => `${k}: ${v.score} × ${v.weight} = ${v.contribution}`);
      const extras = [];
      if (f.penalties && f.penalties.length) extras.push(`penalties: ${f.penalties.join(', ')}`);
      if (f.alternatives && f.alternatives.length)
        extras.push(`alternatives: ${f.alternatives.map((a) => `${a.key} ${a.score}`).join(', ')}`);
      detail.textContent = [...signals, ...extras].join('\n');
      li.append(name, meta);
      if (detail.textContent) li.appendChild(detail);
      list.appendChild(li);
    }
  }

  /* ---------- start-up ---------- */

  async function init() {
    state.config = await loadConfig();
    applyStaticMessages();
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    state.tab = tab;

    const hasData =
      Object.entries(state.config.profile).some(([k, v]) => k !== 'customAnswers' && String(v || '').trim()) ||
      Object.values(state.config.profile.customAnswers || {}).some((v) => String(v).trim());
    if (!hasData) {
      $('profile-warning').hidden = false;
      $('profile-warning').textContent = text('popup.emptyProfile');
    }
    setStatus(text('popup.idle'));

    $('fill').addEventListener('click', () => run('fill'));
    $('scan').addEventListener('click', () => run('scan'));
    $('clear').addEventListener('click', async () => {
      try {
        await inject(state.tab.id);
        await callApp('clearHighlights', []);
      } catch (error) {
        setStatus(text('popup.restrictedPage'), true);
      }
    });
    $('open-options').addEventListener('click', () => chrome.runtime.openOptionsPage());
    $('debug').addEventListener('change', (e) => ($('debug-list').hidden = !e.target.checked));
  }

  init().catch((error) => setStatus(`Could not start: ${error.message || error}`, true));
})();
