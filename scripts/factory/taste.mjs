/**
 * Taste loop: consumption-driven weight proposals.
 *
 * Principle: taste proposes, ledger disposes. Bookmarks, likes, and follows are
 * what Aditya saves and reads; they propose small bounded nudges to the strategy
 * weights, while the ledger's own post metrics keep veto power through the
 * existing applyWeightChanges() clamp (max +-15%/day, range [0.5, 2.5]).
 *
 * Pure functions only: no X calls, no file writes. review-day.mjs owns I/O.
 */

export const TASTE_GAIN = 0.1; // scale of (taste_share - uniform) per weight key
export const TASTE_MAX = 0.05; // absolute cap per key per day
export const TASTE_EMA_ALPHA = 0.3; // weight of today's shares vs history
export const TASTE_WINDOW_DAYS = 14;
export const TASTE_MIN_CONFIDENCE_N = 10; // classified items for full-strength taste

const clamp = (min, max, v) => Math.max(min, Math.min(max, v));

export function emptyTasteProfile() {
  return {
    updatedAt: null,
    window_days: TASTE_WINDOW_DAYS,
    topics: {},
    formats: {},
    hooks: {},
    top_authors: [],
    following_snapshot: [],
    taste_deltas_applied: [],
  };
}

function emaUpdate(prevShares, todayShares) {
  const prevKeys = Object.keys(prevShares || {});
  if (prevKeys.length === 0) return { ...(todayShares || {}) }; // cold start: seed with tonight
  const next = {};
  for (const k of new Set([...Object.keys(prevShares || {}), ...Object.keys(todayShares || {})])) {
    next[k] = round3((1 - TASTE_EMA_ALPHA) * (prevShares?.[k] || 0) + TASTE_EMA_ALPHA * (todayShares?.[k] || 0));
  }
  return next;
}

function round3(n) {
  return Number(Number(n).toFixed(3));
}

function toShares(tally, windowDays) {
  const total = Object.values(tally || {}).reduce((a, b) => a + Number(b || 0), 0);
  if (total <= 0) return {};
  void windowDays;
  const out = {};
  for (const [k, v] of Object.entries(tally)) out[k] = round3(Number(v) / total);
  return out;
}

/**
 * Roll today's classified consumption into the rolling taste profile.
 * tallies use strategy-weight keys (topics, formats, hooks); unknown keys pass
 * through and are ignored later by the weight applier (never invent keys).
 */
export function updateTasteProfile({ profile, byTopic, byHook, byFormat, authors, itemCount, date }) {
  const p = profile && typeof profile === "object" ? { ...profile } : emptyTasteProfile();
  const todayTopics = toShares(byTopic);
  const todayHooks = toShares(byHook);
  const todayFormats = toShares(byFormat);
  return {
    ...p,
    updatedAt: new Date().toISOString(),
    window_days: TASTE_WINDOW_DAYS,
    topics: emaUpdate(p.topics, todayTopics),
    hooks: emaUpdate(p.hooks, todayHooks),
    formats: emaUpdate(p.formats, todayFormats),
    top_authors: Array.isArray(authors) ? authors.slice(0, 12) : [],
    confidence: clamp(0, 1, Number(itemCount || 0) / TASTE_MIN_CONFIDENCE_N),
    last_update_date: date || null,
  };
}

/**
 * Gate a taste delta against the ledger's current weight: when the ledger has
 * been pushing a key down (weight < 1.0), halve positive taste deltas instead
 * of fighting it. Returns the gated delta.
 */
export function gateTasteDelta(delta, currentWeight) {
  if (delta > 0 && Number(currentWeight) < 1.0) return round3(delta / 2);
  return delta;
}

/**
 * Propose absolute weight targets from the taste profile. Positive-only: keys
 * with no taste share are left untouched (absence of bookmarks is not dislike).
 * Targets go through applyWeightChanges(), so the +-15%/day anchor clamp and
 * [0.5, 2.5] range still bind.
 */
export function proposeTasteTargets({ tasteProfile, weights }) {
  const proposal = { topic_weights: {}, hook_weights: {}, format_weights: {} };
  const confidence = clamp(0, 1, Number(tasteProfile?.confidence ?? 0));
  if (confidence <= 0) return proposal;
  const groups = [
    ["topic_weights", tasteProfile?.topics],
    ["hook_weights", tasteProfile?.hooks],
    ["format_weights", tasteProfile?.formats],
  ];
  for (const [group, shares] of groups) {
    const current = weights?.[group] || {};
    const keys = Object.keys(current);
    if (keys.length === 0) continue;
    const uniform = 1 / keys.length;
    for (const key of keys) {
      const share = Number(shares?.[key] || 0);
      if (share <= 0) continue;
      const raw = (share - uniform) * TASTE_GAIN * confidence;
      if (raw <= 0) continue;
      const gated = gateTasteDelta(clamp(-TASTE_MAX, TASTE_MAX, raw), current[key]);
      if (gated <= 0) continue;
      proposal[group][key] = round3(Number(current[key]) + gated);
    }
  }
  return proposal;
}
