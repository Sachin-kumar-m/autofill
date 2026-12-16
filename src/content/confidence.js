/**
 * Confidence scoring for "does this form field correspond to this profile detail?".
 *
 * Pipeline
 *  1. Per-signal scores (0..1): autocomplete attr, label, aria-label, name/id,
 *     placeholder, nearby text, input type.
 *  2. Signals are combined with a weighted noisy-OR, so independent agreeing
 *     clues reinforce each other:  confidence = 1 - Π(1 - weight_i * score_i)
 *  3. Penalties: negative keywords ("confirm", "company"...), ambiguity between
 *     the top two candidates, value/field incompatibility, missing option.
 *  4. The final number maps to a level: high / medium / low.
 *
 * All weights and thresholds come from config/settings.json.
 */
(function (root) {
  'use strict';

  const textUtils = root.JAF && root.JAF.textUtils ? root.JAF.textUtils : require('../shared/text-utils.js');
  const { prepare, tokensMatch } = textUtils;

  const TEXT_SIGNALS = ['label', 'ariaLabel', 'nameId', 'placeholder', 'nearbyText'];

  /**
   * Scores one keyword against one prepared text.
   * 1.0 exact phrase · 0.75–1.0 whole-phrase containment (more coverage = higher)
   * 0.95 same letters ignoring spaces ("e-mail" vs "email") · <=0.6 typo-tolerant token overlap.
   * @param {{tokens: string[], phrase: string, squashed: string}} kw
   * @param {{tokens: string[], phrase: string, squashed: string}} text
   * @returns {number}
   */
  function keywordScore(kw, text) {
    if (!kw.tokens.length || !text.tokens.length) return 0;
    if (kw.phrase === text.phrase) return 1;
    if (` ${text.phrase} `.includes(` ${kw.phrase} `)) {
      return 0.75 + 0.25 * (kw.tokens.length / text.tokens.length);
    }
    if (kw.squashed.length >= 4 && kw.squashed === text.squashed) return 0.95;
    const matched = kw.tokens.filter((k) => text.tokens.some((t) => tokensMatch(k, t))).length;
    if (!matched) return 0;
    const recall = matched / kw.tokens.length;
    const precision = matched / text.tokens.length;
    return Math.min(0.6, 0.6 * recall * (0.5 + 0.5 * precision));
  }

  /**
   * Best keyword score for a prepared text.
   * @param {Object} text prepared text
   * @param {Object[]} keywords prepared keywords
   * @returns {number}
   */
  function bestKeywordScore(text, keywords) {
    let best = 0;
    for (const kw of keywords) best = Math.max(best, keywordScore(kw, text));
    return best;
  }

  /**
   * True when the text contains a negative keyword (whole word, or prefix for stems of 5+ letters).
   * @param {Object} text prepared text
   * @param {Object[]} negatives prepared negative keywords
   * @returns {boolean}
   */
  function hasNegative(text, negatives) {
    if (!text.tokens.length) return false;
    const tokenHit = (tok, neg) => tok === neg || (neg.length >= 5 && tok.startsWith(neg));
    return negatives.some((neg) => {
      if (!neg.tokens.length) return false;
      for (let i = 0; i + neg.tokens.length <= text.tokens.length; i++) {
        if (neg.tokens.every((nt, j) => tokenHit(text.tokens[i + j], nt))) return true;
      }
      return false;
    });
  }

  /**
   * Prepares a candidate's keyword lists once so scoring is cheap.
   * @param {{keywords?: string[], negativeKeywords?: string[]}} candidate
   * @returns {{keywords: Object[], negatives: Object[]}}
   */
  function prepareCandidate(candidate) {
    return {
      keywords: (candidate.keywords || []).map(prepare),
      negatives: (candidate.negativeKeywords || []).map(prepare)
    };
  }

  /**
   * Raw (pre-adjustment) score of a descriptor against one candidate.
   * @param {Object} desc prepared descriptor: {autocomplete, inputType, label, ariaLabel, nameId, placeholder, nearbyText}
   * @param {Object} candidate candidate with `.prepared` from prepareCandidate
   * @param {Object} settings full settings.json
   * @returns {{raw: number, negativeHit: boolean, breakdown: Object}}
   */
  function scoreCandidate(desc, candidate, settings) {
    const weights = settings.weights;
    const prepared = candidate.prepared || prepareCandidate(candidate);
    const breakdown = {};
    let miss = 1;
    let negativeHit = false;

    const add = (name, score, weightOverride) => {
      const weight = weightOverride !== undefined ? weightOverride : weights[name];
      const contribution = weight * score;
      breakdown[name] = { score: round(score), weight, contribution: round(contribution) };
      miss *= 1 - contribution;
    };

    if (desc.autocomplete && (candidate.autocomplete || []).includes(desc.autocomplete)) add('autocomplete', 1);
    if (desc.inputType && (candidate.inputTypes || []).includes(desc.inputType)) {
      add('inputType', 1, candidate.typeWeight !== undefined ? candidate.typeWeight : weights.inputType);
    }
    for (const name of TEXT_SIGNALS) {
      const text = desc[name];
      if (!text || !text.tokens.length) continue;
      if (hasNegative(text, prepared.negatives) && name !== 'nearbyText') negativeHit = true;
      const score = bestKeywordScore(text, prepared.keywords);
      if (score > 0) add(name, score);
    }
    return { raw: 1 - miss, negativeHit, breakdown };
  }

  /**
   * Penalty for the top two candidates being nearly tied.
   * @param {number} best
   * @param {number} second
   * @param {Object} conf settings.confidence
   * @returns {number} multiplier in [ambiguityFloor, 1]
   */
  function ambiguityFactor(best, second, conf) {
    if (second < conf.minCandidateScore) return 1;
    const margin = Math.max(0, best - second);
    const factor = conf.ambiguityFloor + (1 - conf.ambiguityFloor) * Math.min(1, margin / conf.ambiguityMargin);
    return Math.min(1, factor);
  }

  /**
   * @param {number} score 0..1
   * @param {Object} conf settings.confidence
   * @returns {'high'|'medium'|'low'}
   */
  function levelFor(score, conf) {
    if (score >= conf.highThreshold) return 'high';
    if (score >= conf.mediumThreshold) return 'medium';
    return 'low';
  }

  function round(n) {
    return Math.round(n * 1000) / 1000;
  }

  const api = {
    keywordScore,
    bestKeywordScore,
    hasNegative,
    prepareCandidate,
    scoreCandidate,
    ambiguityFactor,
    levelFor
  };
  root.JAF = root.JAF || {};
  root.JAF.confidence = api;
  if (typeof module === 'object' && module.exports) module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
