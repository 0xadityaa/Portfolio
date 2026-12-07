/**
 * The day's plan: one focus, a few factory posts, a Substack Note, reply budgets.
 * The end-of-day review writes content/analytics/daily-plan.json for the next
 * Toronto day; when it is missing or stale, `defaultPlan` builds one deterministically.
 * Contract: docs/content-strategy.md ("24/7 Serverless Autonomous Loop").
 */
import fs from "node:fs";
import path from "node:path";
import { loadPosts, publishTime } from "../lib/posts.mjs";
import { zonedToUtc } from "../lib/schedule.mjs";

const ANALYTICS = path.join(process.cwd(), "content", "analytics");
const PLAN_PATH = path.join(ANALYTICS, "daily-plan.json");

export const FORMATS = ["short", "long", "thread", "carousel", "quote", "article"];
export const NOTE_KINDS = ["note", "note_image"];

/** Enforced by every reader, whatever the plan says. */
export const HARD_CEILINGS = {
  factory_posts_per_day: 1,
  replies_per_day: 6,
  replies_per_cycle: 4,
  reply_backs_per_day: 15,
  reply_backs_per_run: 5,
  reply_backs_per_conversation_per_day: 2,
  min_gap_hours: 2,
  articles_per_week: 1,
  long_max_chars: 1500,
  carousel_max_images: 4,
};

const DAY_MS = 86_400_000;

function readJson(p, fallback) {
  try {
    return JSON.parse(fs.readFileSync(p, "utf8"));
  } catch {
    return fallback;
  }
}

export function torontoDate(now = new Date()) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Toronto", dateStyle: "short" }).format(now);
}

export function addDays(date, days) {
  return new Date(new Date(`${date}T12:00:00Z`).getTime() + days * DAY_MS).toISOString().slice(0, 10);
}

/** Strategy-weights topic key for a post. */
export function topicOfPost(post) {
  const tags = (post.data?.tags || []).map((t) => String(t).toLowerCase());
  const hay = `${post.slug} ${tags.join(" ")}`;
  if (/\bmcp\b|every-mcp/.test(hay)) return "mcp-context-cost";
  if (/caching|cache|cost|inference|quantization|cheap/.test(hay)) return "inference-caching-cost";
  if (/evals?\b|judge|exact-match|determinis|sampling|temperature/.test(hay)) return "llm-evals-reliability";
  if (/memory|forget|retrieval|rag\b|agents?\b|context|step/.test(hay)) return "agent-memory-harnesses";
  if (/docs-for-agents|llms-txt/.test(hay)) return "docs-for-agents";
  if (/distributed|microservice|reliability|retry|jitter/.test(hay)) return "distributed-systems";
  return null;
}

function livePosts(cutoff) {
  return loadPosts()
    .filter((p) => p.data.draft !== true)
    .map((p) => ({ ...p, publishedMs: publishTime(p.data.publishedAt).getTime(), topic: topicOfPost(p) }))
    .filter((p) => Number.isFinite(p.publishedMs) && p.publishedMs <= cutoff.getTime());
}

function endOfTorontoDay(date) {
  return new Date(zonedToUtc(addDays(date, 1), "00:00").getTime() - 1);
}

function itemDate(item) {
  return item.plan_date || (item.created_at ? torontoDate(new Date(item.created_at)) : null);
}

/** slug -> most recent date it was the focus, from the ledger plus past launch and relaunch days. */
function focusHistory(date, ledger, relaunches, posts) {
  const last = new Map();
  const note = (slug, d) => {
    if (!slug || !d || d >= date) return;
    if (!last.has(slug) || last.get(slug) < d) last.set(slug, d);
  };
  for (const item of ledger.items || []) note(item.focus_slug, itemDate(item));
  for (const r of relaunches) note(r.slug, r.date);
  for (const p of posts) note(p.slug, torontoDate(new Date(p.publishedMs)));
  return last;
}

function launchFor(date, relaunches, posts) {
  const fresh = posts.find((p) => torontoDate(new Date(p.publishedMs)) === date);
  if (fresh) return { post: fresh, reason: "launch day" };
  const re = relaunches.find((r) => r.date === date);
  const post = re && posts.find((p) => p.slug === re.slug);
  return post ? { post, reason: "relaunch day" } : null;
}

function pickFocus(date, { posts, weights, ledger, relaunches }) {
  const launch = launchFor(date, relaunches, posts);
  if (launch) return { post: launch.post, reason: launch.reason, launch: true };

  const history = focusHistory(date, ledger, relaunches, posts);
  const near = new Set(
    relaunches.filter((r) => Math.abs(new Date(r.date) - new Date(date)) <= 3 * DAY_MS).map((r) => r.slug)
  );
  const topicWeights = weights.topic_weights || {};
  const topics = Object.keys(topicWeights).sort((a, b) => topicWeights[b] - topicWeights[a] || a.localeCompare(b));
  const cooldownFrom = addDays(date, -5);

  const options = [];
  for (const topic of topics) {
    const inTopic = posts
      .filter((p) => p.topic === topic && !near.has(p.slug))
      .sort(
        (a, b) =>
          b.publishedMs - a.publishedMs ||
          String(history.get(a.slug) || "").localeCompare(String(history.get(b.slug) || "")) ||
          a.slug.localeCompare(b.slug)
      );
    if (inTopic.length === 0) continue;
    options.push({ topic, post: inTopic[0], last: history.get(inTopic[0].slug) || "" });
  }
  if (options.length === 0) return null;
  const fresh = options.find((o) => o.last < cooldownFrom);
  const chosen = fresh || [...options].sort((a, b) => a.last.localeCompare(b.last))[0];
  return { post: chosen.post, reason: "top weighted evergreen", launch: false };
}

function weightedOrder(keys, weights, penalty = {}) {
  return [...keys].sort(
    (a, b) =>
      (weights[b] ?? 1) / (1 + (penalty[b] || 0)) - (weights[a] ?? 1) / (1 + (penalty[a] || 0)) ||
      keys.indexOf(a) - keys.indexOf(b)
  );
}

function recentCounts(ledger, key, date, days = 3) {
  const from = addDays(date, -days);
  const out = {};
  for (const item of ledger.items || []) {
    const d = itemDate(item);
    if (!d || d < from || d >= date || !item[key]) continue;
    out[item[key]] = (out[item[key]] || 0) + 1;
  }
  return out;
}

/** Mix rules: at most two of one format a day, always one visual (carousel or thread) and one text (short or long). */
function pickFormats(count, date, formatWeights, ledger) {
  const recent = recentCounts(ledger, "format", date);
  const flip = Number(date.slice(-2)) % 2; // alternate ties so the same format does not lead every day
  const orderIn = (keys) => {
    const ordered = weightedOrder(keys, formatWeights, recent);
    return flip && ordered.length > 1 && (formatWeights[ordered[0]] ?? 1) === (formatWeights[ordered[1]] ?? 1) &&
      (recent[ordered[0]] || 0) === (recent[ordered[1]] || 0)
      ? [ordered[1], ordered[0], ...ordered.slice(2)]
      : ordered;
  };
  if (count <= 1) {
    // One post a day: rotate the text and visual families by date so save-meant
    // visual formats keep shipping (small accounts need an image or a list).
    return [flip ? orderIn(["carousel", "thread"])[0] : orderIn(["short", "long"])[0]];
  }
  const chosen = [orderIn(["short", "long"])[0], orderIn(["carousel", "thread"])[0]];
  if (count > 2) {
    const used = Object.fromEntries(chosen.map((f) => [f, 1]));
    const pool = ["short", "long", "thread", "carousel", "quote"].filter((f) => (used[f] || 0) < 2);
    const penalty = Object.fromEntries(pool.map((f) => [f, (recent[f] || 0) + (used[f] || 0) * 2]));
    chosen.push(weightedOrder(pool, formatWeights, penalty)[0]);
  }
  return chosen.slice(0, count);
}

function pickHooks(count, hookWeights, ledger, date) {
  const recent = recentCounts(ledger, "hook_style", date);
  const keys = Object.keys(hookWeights).filter((k) => k !== "end_thread_peer_question");
  return weightedOrder(keys, hookWeights, Object.fromEntries(keys.map((k) => [k, (recent[k] || 0) * 0.5]))).slice(0, count);
}

const ANGLE_TURNS = [
  "the headline number and what it costs the reader",
  "the condition where it stops holding",
  "what to do instead, as a threshold the reader can check",
];

/** True when a launch or relaunch thread (which carries a Substack Note) is scheduled that day. */
export function launchThreadOn(date) {
  const launches = readJson(path.join(ANALYTICS, "launches.json"), { launches: {} }).launches || {};
  return Object.values(launches).some((l) => {
    const at = l?.pieces?.thread?.scheduledAt;
    return at && torontoDate(new Date(at)) === date;
  });
}

export function defaultPlan(date, { now = new Date() } = {}) {
  const weights = readJson(path.join(ANALYTICS, "strategy-weights.json"), {});
  const ledger = readJson(path.join(ANALYTICS, "ledger.json"), { items: [] });
  const watch = readJson(path.join(ANALYTICS, "vip-watchlist.json"), { accounts: [] });
  const relaunches = readJson(path.join(ANALYTICS, "relaunch-queue.json"), { relaunches: [] }).relaunches || [];
  // A post launching later on `date` is live for that day's plan; `now` only matters for past dates.
  const cutoff = new Date(Math.max(endOfTorontoDay(date).getTime(), 0));
  const posts = livePosts(cutoff);

  const focus = pickFocus(date, { posts, weights, ledger, relaunches });
  const launchDay = Boolean(focus?.launch) || launchThreadOn(date);
  const count = Math.min(launchDay ? 2 : 3, HARD_CEILINGS.factory_posts_per_day);
  const hours = launchDay ? [10, 14] : [9, 14, 19];

  const formatWeights = weights.format_weights || {};
  const formats = pickFormats(count, date, formatWeights, ledger);
  const hooks = pickHooks(count, weights.hook_weights || { number_contrast: 1 }, ledger, date);
  const angleBase = focus
    ? String(focus.post.data.socialTitle || focus.post.data.title || focus.post.slug)
    : "the measured trade-off behind the day's topic";

  const noteKinds = weightedOrder(NOTE_KINDS, formatWeights);
  const noteKind = Number(date.slice(-2)) % 2 && (formatWeights.note ?? 1) === (formatWeights.note_image ?? 1) ? noteKinds[1] : noteKinds[0];

  const topic = focus?.post.topic || null;
  const vip = (watch.accounts || [])
    .filter((a) => !topic || (a.topics || []).includes(topic))
    .sort((a, b) => (b.weight || 1) - (a.weight || 1))
    .slice(0, 5)
    .map((a) => a.handle);

  return {
    version: 1,
    date,
    generatedAt: now.toISOString(),
    generatedBy: "default",
    focus: {
      slug: focus?.post.slug || null,
      topic,
      reason: focus?.reason || "no live post",
      angle: `Push the stake in: ${angleBase}`,
    },
    factory_posts: formats.map((format, i) => ({
      hour: hours[i] ?? hours[hours.length - 1],
      format,
      hook_style: hooks[i] || "number_contrast",
      angle: `${angleBase}: ${ANGLE_TURNS[i % ANGLE_TURNS.length]}`,
    })),
    substack_note: launchThreadOn(date) || focus?.launch
      ? null
      : { hour: 10, kind: noteKind, angle: `One concrete number behind: ${angleBase}` },
    reply_budget: 6,
    reply_back_budget: 12,
    vip_focus: vip,
    lessons: [],
  };
}

/** Clamp a plan read from disk to the hard ceilings and known enums. */
export function normalizePlan(raw) {
  const plan = { ...raw };
  const posts = Array.isArray(raw.factory_posts) ? raw.factory_posts : [];
  plan.factory_posts = posts.slice(0, HARD_CEILINGS.factory_posts_per_day).map((p) => ({
    ...p,
    hour: Math.min(23, Math.max(0, Number(p.hour) || 9)),
    format: FORMATS.includes(p.format) ? p.format : p.format === "single" ? "short" : "short",
  }));
  const note = raw.substack_note;
  const noteKind = note ? (note.kind || note.format) : null;
  plan.substack_note = note
    ? {
        hour: Math.min(21, Math.max(7, Math.round(Number(note.hour) || 10))),
        kind: NOTE_KINDS.includes(noteKind) ? noteKind : "note",
        angle: String(note.angle || ""),
      }
    : null;
  plan.reply_budget = Math.min(HARD_CEILINGS.replies_per_day, Math.max(0, Number(raw.reply_budget ?? 18)));
  plan.reply_back_budget = Math.min(HARD_CEILINGS.reply_backs_per_day, Math.max(0, Number(raw.reply_back_budget ?? 12)));
  plan.vip_focus = Array.isArray(raw.vip_focus) ? raw.vip_focus.map((h) => String(h).replace(/^@/, "")) : [];
  plan.lessons = Array.isArray(raw.lessons) ? raw.lessons.map(String).slice(0, 12) : [];
  return plan;
}

/** Today's plan (Toronto date of `now`): the review's file when it is for today, else the default. */
export function readTodayPlan(now = new Date()) {
  const date = torontoDate(now);
  const raw = readJson(PLAN_PATH, null);
  if (raw && raw.version === 1 && raw.date === date && Array.isArray(raw.factory_posts) && raw.focus) {
    const plan = normalizePlan(raw);
    // A plan must never focus on a post that is not live yet.
    if (plan.focus.slug) {
      const post = loadPosts().find((p) => p.slug === plan.focus.slug);
      if (!post || post.data.draft === true || publishTime(post.data.publishedAt).getTime() > endOfTorontoDay(date).getTime()) {
        return defaultPlan(date, { now });
      }
    }
    return plan;
  }
  return defaultPlan(date, { now });
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const arg = process.argv[2];
  const now = arg ? zonedToUtc(arg, "12:00") : new Date();
  console.log(JSON.stringify(readTodayPlan(now), null, 2));
}
