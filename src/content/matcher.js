/**
 * Decides which profile detail (if any) a scanned field should receive,
 * and how confident we are about that decision.
 */
(function (root) {
  'use strict';

  const dep = (name, path) => (root.JAF && root.JAF[name] ? root.JAF[name] : require(path));
  const { prepare, normalize } = dep('textUtils', '../shared/text-utils.js');
  const { matchOption, toBoolean } = dep('optionMatcher', '../shared/option-matcher.js');
  const confidence = dep('confidence', './confidence.js');

  /**
   * Builds the list of things a field could be: standard mappings + custom answers.
   * @param {{profile: Object, mappings: Object}} config
   * @returns {Object[]}
   */
  function buildCandidates(config) {
    const candidates = [];
    const fields = (config.mappings && config.mappings.fields) || {};
    for (const [key, def] of Object.entries(fields)) {
      const candidate = { key, source: 'mapping', ...def };
      candidate.prepared = confidence.prepareCandidate(candidate);
      candidates.push(candidate);
    }
    const custom = (config.profile && config.profile.customAnswers) || {};
    for (const phrase of Object.keys(custom)) {
      if (!String(phrase).trim()) continue;
      const candidate = { key: `custom:${phrase}`, phrase, source: 'custom', keywords: [phrase], negativeKeywords: [] };
      candidate.prepared = confidence.prepareCandidate(candidate);
      candidates.push(candidate);
    }
    return candidates;
  }

  /**
   * Looks up the profile value for a candidate key.
   * @param {Object} candidate
   * @param {Object} profile
   * @returns {string}
   */
  function resolveValue(candidate, profile) {
    let value;
    if (candidate.source === 'custom') {
      value = (profile.customAnswers || {})[candidate.phrase];
    } else {
      value = profile[candidate.key];
      if ((value === undefined || String(value).trim() === '') && candidate.valueFrom)
        value = profile[candidate.valueFrom];
    }
    return value === undefined || value === null ? '' : String(value).trim();
  }

  /**
   * Converts a raw scanner descriptor into prepared text signals.
   * @param {Object} d scanner descriptor
   * @returns {Object}
   */
  function prepareDescriptor(d) {
    const ac =
      String(d.autocomplete || '')
        .toLowerCase()
        .split(/\s+/)
        .filter((t) => t && t !== 'on' && t !== 'off')
        .pop() || '';
    return {
      autocomplete: ac,
      inputType: d.type || '',
      label: prepare(d.label),
      ariaLabel: prepare(d.ariaLabel),
      nameId: prepare(`${d.name || ''} ${d.id || ''}`),
      placeholder: prepare(d.placeholder),
      nearbyText: prepare(d.nearbyText)
    };
  }

  /**
   * Can this value actually go into this control?
   * @param {Object} d scanner descriptor
   * @param {string} value
   * @param {string[][]} synonyms
   * @returns {{fits: boolean, reason: string|null, optionIndex: number}}
   */
  function checkFit(d, value, synonyms) {
    if (d.kind === 'select' || d.kind === 'radio') {
      const hit = matchOption(d.options, value, synonyms);
      return hit
        ? { fits: true, reason: null, optionIndex: hit.index }
        : { fits: false, reason: 'no-option', optionIndex: -1 };
    }
    if (d.kind === 'checkbox') {
      return toBoolean(value) === null
        ? { fits: false, reason: 'value-mismatch', optionIndex: -1 }
        : { fits: true, reason: null, optionIndex: -1 };
    }
    const digits = value.replace(/\D/g, '');
    const ok =
      d.type === 'email'
        ? /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)
        : d.type === 'tel'
          ? digits.length >= 5
          : d.type === 'number'
            ? value !== '' && !Number.isNaN(Number(value.replace(/,/g, '')))
            : d.type === 'url'
              ? /^(https?:\/\/)?[^\s/]+\.[^\s]+$/i.test(value)
              : true;
    return ok
      ? { fits: true, reason: null, optionIndex: -1 }
      : { fits: false, reason: 'value-mismatch', optionIndex: -1 };
  }

  /**
   * Does a learned mapping apply to this field on this host?
   * @param {Object[]} learned
   * @param {Object} d scanner descriptor
   * @param {string} hostname
   * @returns {Object|undefined}
   */
  function findLearned(learned, d, hostname) {
    if (!learned || !learned.length) return undefined;
    const patterns = [d.label, d.ariaLabel, d.placeholder, d.name].map(normalize).filter(Boolean);
    return learned
      .filter((m) => m.scope === 'global' || m.scope === hostname)
      .sort((a, b) => (a.scope === hostname ? -1 : 1) - (b.scope === hostname ? -1 : 1))
      .find((m) => patterns.includes(m.pattern));
  }

  function findSiteOverride(mappings, d, hostname) {
    const sites = (mappings && mappings.sites) || {};
    const domain = Object.keys(sites).find((s) => hostname === s || hostname.endsWith(`.${s}`));
    if (!domain || !d.element || typeof d.element.matches !== 'function') return undefined;
    const overrides = sites[domain].fieldOverrides || {};
    const selector = Object.keys(overrides).find((sel) => {
      try {
        return d.element.matches(sel);
      } catch (e) {
        return false;
      }
    });
    return selector ? overrides[selector] : undefined;
  }

  /**
   * Main entry: decide what a field is and how sure we are.
   * @param {Object} d scanner descriptor
   * @param {{candidates: Object[], profile: Object, mappings: Object, settings: Object, learnedMappings: Object[], hostname: string}} ctx
   * @returns {Object} match result
   */
  function matchField(d, ctx) {
    const { candidates, mappings, settings, learnedMappings, hostname } = ctx;
    const conf = settings.confidence;
    const synonyms = (mappings && mappings.optionSynonyms) || [];
    const byKey = (key) => candidates.find((c) => c.key === key);

    const explicitKey = findSiteOverride(mappings, d, hostname);
    const learned = explicitKey ? null : findLearned(learnedMappings, d, hostname);
    const explicit = byKey(explicitKey || (learned && learned.key));
    if (explicit) {
      return finish(
        d,
        explicit,
        1,
        { source: { score: 1, weight: 1, contribution: 1 } },
        learned ? 'learned' : 'site-override',
        [],
        ctx,
        synonyms,
        { negative: false }
      );
    }

    const prepared = prepareDescriptor(d);
    const scored = candidates
      .map((c) => {
        const s = confidence.scoreCandidate(prepared, c, settings);
        const adjusted = s.negativeHit ? s.raw * conf.negativeKeywordFactor : s.raw;
        return { candidate: c, adjusted, ...s };
      })
      .filter((s) => s.raw > 0)
      .sort((a, b) => b.adjusted - a.adjusted);

    if (!scored.length || scored[0].adjusted < conf.minCandidateScore) {
      return {
        matched: false,
        key: null,
        confidence: scored.length ? round(scored[0].adjusted) : 0,
        level: 'low',
        source: 'none',
        breakdown: {},
        alternatives: summarize(scored)
      };
    }

    const best = scored[0];
    const second = scored[1] ? scored[1].adjusted : 0;
    const ambiguity = confidence.ambiguityFactor(best.adjusted, second, conf);
    const score = best.adjusted * ambiguity;
    const penalties = [];
    if (best.negativeHit) penalties.push('negative-keyword');
    if (ambiguity < 1) penalties.push('ambiguous');
    return finish(d, best.candidate, score, best.breakdown, 'scored', penalties, ctx, synonyms, {
      alternatives: summarize(scored)
    });
  }

  function finish(d, candidate, baseScore, breakdown, source, penalties, ctx, synonyms, extra) {
    const conf = ctx.settings.confidence;
    const value = resolveValue(candidate, ctx.profile);
    let score = baseScore;
    let optionIndex = -1;
    let problem = null;
    if (!value) {
      problem = 'no-data';
    } else {
      const fit = checkFit(d, value, synonyms);
      optionIndex = fit.optionIndex;
      if (!fit.fits) {
        problem = fit.reason;
        score = Math.min(score, fit.reason === 'no-option' ? conf.noOptionCap : conf.valueMismatchCap);
        penalties.push(fit.reason);
      }
    }
    return {
      matched: true,
      key: candidate.key,
      guessLabel: candidate.source === 'custom' ? candidate.phrase : candidate.key,
      value,
      optionIndex,
      confidence: round(score),
      level: confidence.levelFor(score, conf),
      source,
      problem,
      penalties,
      breakdown,
      alternatives: (extra && extra.alternatives) || []
    };
  }

  function summarize(scored) {
    return scored.slice(0, 3).map((s) => ({ key: s.candidate.key, score: round(s.adjusted) }));
  }

  function round(n) {
    return Math.round(n * 1000) / 1000;
  }

  const api = { buildCandidates, resolveValue, prepareDescriptor, checkFit, matchField, findLearned };
  root.JAF = root.JAF || {};
  root.JAF.matcher = api;
  if (typeof module === 'object' && module.exports) module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
