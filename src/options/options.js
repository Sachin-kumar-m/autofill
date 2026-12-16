/**
 * Options page: edit the profile, custom answers and remembered mappings.
 * Saved edits live in chrome.storage.local and override config/profile.json.
 */
(function () {
  'use strict';

  const { humanizeKey } = window.JAF.textUtils;
  const { loadConfig, loadDefaults, saveProfile, resetProfile, saveLearnedMappings } = window.JAF.configLoader;

  const $ = (id) => document.getElementById(id);
  const state = { config: null, profile: {}, learned: [] };

  const msg = (path) => path.split('.').reduce((o, k) => (o ? o[k] : undefined), state.config.messages) || path;

  function setStatus(message, isError) {
    const el = $('status');
    el.textContent = message || '';
    el.classList.toggle('error', Boolean(isError));
  }

  function renderProfileFields() {
    const host = $('profile-fields');
    host.replaceChildren();
    for (const key of Object.keys(state.profile)) {
      if (key === 'customAnswers') continue;
      const label = document.createElement('label');
      label.textContent = humanizeKey(key);
      const input = document.createElement('input');
      input.type = 'text';
      input.value = state.profile[key] || '';
      input.autocomplete = 'off';
      input.spellcheck = false;
      input.addEventListener('input', () => (state.profile[key] = input.value));
      label.appendChild(input);
      host.appendChild(label);
    }
  }

  function renderCustomRows() {
    const host = $('custom-rows');
    host.replaceChildren();
    const entries = Object.entries(state.profile.customAnswers || {});
    entries.forEach(([question, answer]) => {
      const row = document.createElement('div');
      row.className = 'custom-row';
      const q = document.createElement('input');
      q.type = 'text';
      q.value = question;
      q.placeholder = msg('options.customQuestionPlaceholder');
      q.setAttribute('aria-label', msg('options.customQuestionPlaceholder'));
      const a = document.createElement('textarea');
      a.value = answer;
      a.placeholder = msg('options.customAnswerPlaceholder');
      a.setAttribute('aria-label', msg('options.customAnswerPlaceholder'));
      const remove = document.createElement('button');
      remove.type = 'button';
      remove.textContent = msg('options.removeCustom');
      remove.addEventListener('click', () => {
        row.remove();
        collectCustomRows();
      });
      row.append(q, a, remove);
      host.appendChild(row);
    });
  }

  /** Reads the custom-answer rows back into state (keeps order, skips blank questions). */
  function collectCustomRows() {
    const answers = {};
    document.querySelectorAll('.custom-row').forEach((row) => {
      const question = row.querySelector('input').value.trim();
      const answer = row.querySelector('textarea').value;
      if (question) answers[question] = answer;
    });
    state.profile.customAnswers = answers;
  }

  function renderLearned() {
    const list = $('learned-list');
    list.replaceChildren();
    if (!state.learned.length) {
      const li = document.createElement('li');
      li.className = 'empty';
      li.textContent = msg('options.learnedEmpty');
      list.appendChild(li);
      return;
    }
    state.learned.forEach((m, index) => {
      const li = document.createElement('li');
      const span = document.createElement('span');
      span.textContent = `"${m.pattern}" → ${humanizeKey(m.key.replace(/^custom:/, ''))} (${m.scope === 'global' ? 'all sites' : m.scope})`;
      const remove = document.createElement('button');
      remove.type = 'button';
      remove.textContent = msg('options.removeCustom');
      remove.addEventListener('click', () => {
        state.learned.splice(index, 1);
        renderLearned();
      });
      li.append(span, remove);
      list.appendChild(li);
    });
  }

  function renderAll() {
    renderProfileFields();
    renderCustomRows();
    renderLearned();
  }

  async function save() {
    collectCustomRows();
    await saveProfile(state.profile);
    await saveLearnedMappings(state.learned);
    setStatus(msg('options.saved'));
  }

  function exportJson() {
    collectCustomRows();
    const blob = new Blob([JSON.stringify({ profile: state.profile, learnedMappings: state.learned }, null, 2)], {
      type: 'application/json'
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'job-autofill-profile.json';
    a.click();
    URL.revokeObjectURL(url);
  }

  async function importJson(file) {
    try {
      const data = JSON.parse(await file.text());
      const profile = data && typeof data.profile === 'object' && data.profile ? data.profile : data;
      if (!profile || typeof profile !== 'object' || Array.isArray(profile)) throw new Error('bad shape');
      state.profile = window.JAF.configLoader.mergeProfile(state.profile, profile);
      if (Array.isArray(data.learnedMappings))
        state.learned = data.learnedMappings.filter((m) => m && m.pattern && m.key && m.scope);
      renderAll();
      setStatus(msg('options.importDone'));
    } catch (error) {
      setStatus(msg('options.importError'), true);
    }
  }

  async function reset() {
    if (!window.confirm(msg('options.resetConfirm'))) return;
    await resetProfile();
    const defaults = await loadDefaults();
    state.profile = window.JAF.configLoader.mergeProfile(defaults.profile, null);
    renderAll();
    setStatus(msg('options.resetDone'));
  }

  async function init() {
    state.config = await loadConfig();
    state.profile = JSON.parse(JSON.stringify(state.config.profile));
    state.learned = JSON.parse(JSON.stringify(state.config.learnedMappings));
    document.querySelectorAll('[data-msg]').forEach((el) => (el.textContent = msg(el.dataset.msg)));
    renderAll();

    $('add-custom').addEventListener('click', () => {
      collectCustomRows();
      state.profile.customAnswers[''] = '';
      renderCustomRows();
      const rows = document.querySelectorAll('.custom-row input');
      rows[rows.length - 1].focus();
    });
    $('save').addEventListener('click', save);
    $('export').addEventListener('click', exportJson);
    $('import').addEventListener('click', () => $('import-file').click());
    $('import-file').addEventListener('change', (e) => e.target.files[0] && importJson(e.target.files[0]));
    $('reset').addEventListener('click', reset);
  }

  init().catch((error) => setStatus(String(error.message || error), true));
})();
