/**
 * Orchestrates scan -> match -> fill -> highlight inside one frame.
 * The popup injects the other content files first, then calls JAF.app.* through
 * chrome.scripting.executeScript. Re-injection is safe: state is kept on JAF.state.
 */
(function (root) {
  'use strict';

  const JAF = root.JAF;
  const { format } = JAF.textUtils;
  const state =
    JAF.state ||
    (JAF.state = {
      fields: new Map(),
      byElement: new WeakMap(),
      nextId: 1,
      config: null,
      runHadAttention: false,
      completeNotified: false
    });

  const ATTENTION_STATUSES = new Set(['low-confidence', 'no-data', 'no-option', 'fill-failed']);
  const REQUIRED_ONLY_STATUSES = new Set(['unmatched', 'file']);

  /* ---------- helpers ---------- */

  function buildContext(config) {
    return {
      candidates: JAF.matcher.buildCandidates(config),
      profile: config.profile,
      mappings: config.mappings,
      settings: config.settings,
      learnedMappings: config.learnedMappings || [],
      hostname: location.hostname
    };
  }

  /** What should happen to this field? */
  function decide(d, match, behavior, dryRun) {
    if (d.kind === 'file') return 'file';
    if (!d.emptyBefore && !behavior.overwriteExisting) return 'skipped-existing';
    if (!match.matched) return 'unmatched';
    if (match.problem === 'no-data') return 'no-data';
    if (match.problem === 'no-option') return 'no-option';
    if (match.problem === 'value-mismatch') return 'low-confidence';
    if (match.level === 'low' && !behavior.fillLowConfidence) return 'low-confidence';
    if (match.level === 'medium' && !behavior.fillMediumConfidence) return 'low-confidence';
    return dryRun ? 'ready' : 'fill';
  }

  function needsAttention(status, d) {
    if (!d.emptyNow) return false;
    return ATTENTION_STATUSES.has(status) || (REQUIRED_ONLY_STATUSES.has(status) && d.required);
  }

  function tooltipFor(status, match, messages) {
    const m = messages.highlight;
    const vars = { percent: Math.round((match.confidence || 0) * 100), guess: match.guessLabel || '' };
    switch (status) {
      case 'low-confidence':
        return format(m.low, vars);
      case 'no-data':
        return format(m.noData, vars);
      case 'no-option':
        return format(m.noOption, vars);
      case 'fill-failed':
        return format(m.failed, vars);
      case 'file':
        return m.file;
      case 'unmatched':
        return m.unmatched;
      default:
        return format(m.medium, vars);
    }
  }

  function applyHighlight(d, status, match, config) {
    const styles = config.settings.highlight || {};
    let level = null;
    if (needsAttention(status, d)) level = 'low';
    else if (status === 'filled' && match.level === 'medium') level = 'medium';
    if (!level || !styles[level]) return false;
    JAF.highlighter.mark(d.target, styles[level], tooltipFor(status, match, config.messages), level);
    d.highlighted = level;
    return level === 'low';
  }

  function toReport(d, status, match, attention) {
    return {
      id: d.uid,
      kind: d.kind,
      type: d.type,
      label: d.label || d.ariaLabel || d.placeholder || d.name || '',
      name: d.name,
      required: d.required,
      status,
      key: match.key || null,
      guessLabel: match.guessLabel || null,
      confidence: match.confidence || 0,
      level: match.level || 'low',
      source: match.source || 'none',
      problem: match.problem || null,
      penalties: match.penalties || [],
      breakdown: match.breakdown || {},
      alternatives: match.alternatives || [],
      attention
    };
  }

  function completion() {
    let total = 0;
    let done = 0;
    for (const d of state.fields.values()) {
      if (!d.required) continue;
      total += 1;
      if (!JAF.scanner.isEmpty(d)) done += 1;
    }
    return { requiredTotal: total, requiredDone: done };
  }

  function watch(d) {
    for (const el of d.elements) {
      state.byElement.set(el, d);
      el.addEventListener('input', state.onEdit, true);
      el.addEventListener('change', state.onEdit, true);
    }
  }

  /* One stable listener (looked up dynamically so re-injection doesn't stack handlers). */
  state.onEdit = (event) => JAF.app.handleEdit(event);

  function summarize(reports) {
    const count = (fn) => reports.filter(fn).length;
    return {
      filled: count((r) => r.status === 'filled'),
      ready: count((r) => r.status === 'ready'),
      attention: count((r) => r.attention),
      skipped: count((r) => r.status === 'skipped-existing'),
      lowConfidence: count((r) => r.status === 'low-confidence')
    };
  }

  /* ---------- public API ---------- */

  /**
   * @param {Object} config merged config from the popup
   * @param {boolean} dryRun scan only: classify and highlight, but don't fill
   */
  function analyze(config, dryRun) {
    JAF.highlighter.clearAll();
    state.fields.clear();
    state.byElement = new WeakMap();
    state.config = config;
    state.completeNotified = false;

    const behavior = config.settings.behavior;
    const ctx = buildContext(config);
    const descriptors = JAF.scanner.scan({ includeHidden: behavior.includeHiddenFields });
    const reports = [];
    let firstAttention = null;

    for (const d of descriptors) {
      d.uid = state.nextId++;
      d.emptyBefore = JAF.scanner.isEmpty(d);
      state.fields.set(d.uid, d);

      const match =
        d.kind === 'file'
          ? { matched: false, confidence: 0, level: 'low', source: 'none' }
          : JAF.matcher.matchField(d, ctx);
      let status = decide(d, match, behavior, dryRun);
      if (status === 'fill') status = JAF.filler.fill(d, match) ? 'filled' : 'fill-failed';

      d.emptyNow = JAF.scanner.isEmpty(d);
      const attention = needsAttention(status, d);
      applyHighlight(d, status, match, config);
      if (attention) {
        if (!firstAttention) firstAttention = d;
        if (behavior.clearHighlightOnEdit) watch(d);
      }
      reports.push(toReport(d, status, match, attention));
    }

    state.runHadAttention = reports.some((r) => r.attention);
    if (!dryRun && firstAttention && behavior.scrollToFirstAttention && firstAttention.target.scrollIntoView) {
      firstAttention.target.scrollIntoView({ block: 'center', behavior: 'smooth' });
    }

    return {
      url: location.href,
      isTop: root === root.top,
      fields: reports,
      summary: summarize(reports),
      completion: completion()
    };
  }

  /** Fills one specific field with a chosen profile detail (used by the popup's "Map to" control). */
  function fillOne(config, uid, key) {
    const d = state.fields.get(uid);
    if (!d) return { ok: false, status: 'gone' };
    const ctx = buildContext(config);
    const candidate = ctx.candidates.find((c) => c.key === key);
    if (!candidate) return { ok: false, status: 'unknown-key' };
    const value = JAF.matcher.resolveValue(candidate, config.profile);
    if (!value) return { ok: false, status: 'no-data' };
    const fit = JAF.matcher.checkFit(d, value, (config.mappings && config.mappings.optionSynonyms) || []);
    if (!fit.fits) return { ok: false, status: fit.reason };
    const match = { value, optionIndex: fit.optionIndex };
    const ok = JAF.filler.fill(d, match);
    if (ok) {
      JAF.highlighter.unmark(d.target);
      d.emptyNow = false;
    }
    return { ok, status: ok ? 'filled' : 'fill-failed', completion: completion() };
  }

  /** Called when the user edits a highlighted field themselves. */
  function handleEdit(event) {
    const d = state.byElement.get(event.target);
    if (!d || JAF.scanner.isEmpty(d)) return;
    JAF.highlighter.unmark(d.target);
    d.emptyNow = false;
    const status = completion();
    const messages = state.config && state.config.messages;
    if (
      messages &&
      state.runHadAttention &&
      !state.completeNotified &&
      status.requiredTotal > 0 &&
      status.requiredDone === status.requiredTotal
    ) {
      state.completeNotified = true;
      JAF.notifier.show({
        kind: 'success',
        text: messages.toast.resolvedAll,
        duration: state.config.settings.behavior.toastDurationMs,
        closeLabel: messages.toast.close
      });
    }
  }

  function clearHighlights() {
    JAF.highlighter.clearAll();
    return true;
  }

  function notify(options) {
    JAF.notifier.show(options);
    return true;
  }

  JAF.app = {
    scan: (config) => analyze(config, true),
    fill: (config) => analyze(config, false),
    fillOne,
    handleEdit,
    clearHighlights,
    notify
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
