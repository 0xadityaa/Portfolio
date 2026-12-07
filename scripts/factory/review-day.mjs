#!/usr/bin/env node
/**
 * End-of-day review loop.
 *
 * Runs nightly after evolve.mjs. Collects the Toronto day's published posts and
 * outbound replies, refreshes metrics through FxTwitter (no cookie calls for
 * metrics), snapshots the account, asks Claude for a bounded review, applies it
 * with deterministic guardrails, and writes tomorrow's daily plan.
 *
 * Usage:
 *   node scripts/factory/review-day.mjs [--dry-run] [--date YYYY-MM-DD]
 *
 * Env:
 *   REVIEW_STUB_LLM=fail|junk   skip the Claude call (exercises the fallback path)
 *   REVIEW_SKIP_X=1             do not make the one X cookie call (followers)
 *   REVIEW_VERIFIED_FOLLOWERS=1 also page the follower list for a verified count
 *
 * Docs: docs/review-loop.md
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseJsonBlock, runCliJson } from "./cli-llm.mjs";
import { proposeTasteTargets, updateTasteProfile } from "./taste.mjs";
import { listDrafts } from "./typefully-client.mjs";
import { createXClient, enrichWithFxTwitter, getUserSafe } from "./x-client.mjs";

const FALLBACK_LOCAL_BOOKMARKS = path.join(os.homedir(), ".local", "share", "x-mcp", "x-bookmarks-mcp", "data", "bookmarks.json");

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const ANALYTICS = path.join(ROOT, "content", "analytics");
const LEDGER_PATH = path.join(ANALYTICS, "ledger.json");
const WEIGHTS_PATH = path.join(ANALYTICS, "strategy-weights.json");
const VIP_PATH = path.join(ANALYTICS, "vip-watchlist.json");
const PLAN_PATH = path.join(ANALYTICS, "daily-plan.json");
const RELAUNCH_PATH = path.join(ANALYTICS, "relaunch-queue.json");
const LAUNCHES_PATH = path.join(ANALYTICS, "launches.json");
const REVIEWS_DIR = path.join(ANALYTICS, "reviews");
const BOOKMARKS_SEEN_PATH = path.join(ANALYTICS, "bookmarks-seen.json");
const TASTE_PATH = path.join(ANALYTICS, "taste-profile.json");
const BLOG_DIR = path.join(ROOT, "content", "blog");

const FORMATS = ["short", "long", "thread", "carousel", "quote", "article"];
const NOTE_FORMATS = ["note", "note_image"];
const normFormat = (f) => (f === "single" || f === "followup" ? "short" : f === "x_article" ? "article" : FORMATS.includes(f) ? f : null);
const WEIGHT_MAX_STEP = 0.15;
const WEIGHT_MIN = 0.5;
const WEIGHT_MAX = 2.5;
const VERIFIED_TARGET = 500;
const FX_GAP_MS = 320;

const args = process.argv.slice(2);
const DRY = args.includes("--dry-run");
const dateArgIdx = args.indexOf("--date");
const DATE_ARG = dateArgIdx >= 0 ? args[dateArgIdx + 1] : null;

// ---------- small helpers ----------

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function readJson(p, fallback) {
  try {
    return JSON.parse(fs.readFileSync(p, "utf8"));
  } catch {
    return fallback;
  }
}

function writeJson(p, data) {
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, JSON.stringify(data, null, 2) + "\n");
}

const clamp = (min, max, v) => Math.max(min, Math.min(max, v));
const round = (n, d = 3) => Number(Number(n).toFixed(d));
const num = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);
const noDashes = (s) => String(s ?? "").replace(/\s*[—–]\s*/g, ", ").trim();

function torontoParts(d) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Toronto",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(new Date(d));
  const g = (t) => parts.find((p) => p.type === t)?.value;
  const hour = Number(g("hour")) % 24;
  return { date: `${g("year")}-${g("month")}-${g("day")}`, hour, minute: Number(g("minute")), frac: hour + Number(g("minute")) / 60 };
}

function addDays(dateStr, n) {
  const d = new Date(`${dateStr}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

function weekdayOf(dateStr) {
  return new Date(`${dateStr}T12:00:00Z`).getUTCDay(); // 0 = Sunday
}

function isoWeek(dateStr) {
  const d = new Date(`${dateStr}T12:00:00Z`);
  const day = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - day);
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  const week = Math.ceil(((d - yearStart) / 86400000 + 1) / 7);
  return `${d.getUTCFullYear()}-W${String(week).padStart(2, "0")}`;
}

function tweetIdFromUrl(url) {
  return String(url || "").split("/status/")[1]?.split(/[?/]/)[0] || null;
}

// ---------- daily-plan.mjs (owned by the growth-loop agent), imported dynamically ----------

async function loadPlanModule() {
  try {
    const mod = await import("./daily-plan.mjs");
    if (typeof mod.defaultPlan !== "function") throw new Error("defaultPlan missing");
    return { mod, source: "daily-plan.mjs" };
  } catch (err) {
    return { mod: null, source: `local fallback (${String(err.message).split("\n")[0]})` };
  }
}

const LOCAL_CEILINGS = { factoryPosts: 4, repliesPerDay: 24, repliesPerCycle: 4, replyBacksPerDay: 15, minGapHours: 2 };

function resolveCeilings(mod) {
  const c = { ...LOCAL_CEILINGS };
  const h = mod?.HARD_CEILINGS;
  if (h && typeof h === "object") {
    for (const [k, v] of Object.entries(h)) {
      if (typeof v !== "number") continue;
      const key = k.toLowerCase();
      if (key === "reply_backs_per_day") c.replyBacksPerDay = Math.min(c.replyBacksPerDay, v);
      else if (key === "replies_per_cycle") c.repliesPerCycle = Math.min(c.repliesPerCycle, v);
      else if (key === "replies_per_day") c.repliesPerDay = Math.min(c.repliesPerDay, v);
      else if (key === "factory_posts_per_day") c.factoryPosts = Math.min(c.factoryPosts, v);
      else if (key === "min_gap_hours") c.minGapHours = Math.max(c.minGapHours, v);
    }
  }
  return c;
}

// ---------- blog posts and launch calendar ----------

function loadBlog() {
  const posts = [];
  for (const f of fs.existsSync(BLOG_DIR) ? fs.readdirSync(BLOG_DIR) : []) {
    if (!f.endsWith(".md")) continue;
    const src = fs.readFileSync(path.join(BLOG_DIR, f), "utf8");
    const front = src.split(/^---\s*$/m)[1] || "";
    const publishedAt = front.match(/^publishedAt:\s*['"]?([^'"\n]+)['"]?/m)?.[1];
    if (!publishedAt) continue;
    posts.push({ slug: f.replace(/\.md$/, ""), publishedAt, date: torontoParts(publishedAt).date });
  }
  return posts;
}

function launchCalendar(day, blog) {
  const relaunch = readJson(RELAUNCH_PATH, { relaunches: [] }).relaunches || [];
  const launchPost = blog.find((p) => p.date === day) || null;
  const relaunchEntry = relaunch.find((r) => r.date === day) || null;
  const launches = readJson(LAUNCHES_PATH, { launches: {} }).launches || {};
  // Hours (Toronto, fractional) already taken by launch pieces on `day`.
  const occupied = [];
  for (const entry of Object.values(launches)) {
    for (const piece of Object.values(entry.pieces || {})) {
      if (!piece.scheduledAt) continue;
      const t = torontoParts(piece.scheduledAt);
      if (t.date === day) occupied.push(t.frac);
    }
  }
  const slug = launchPost?.slug || relaunchEntry?.slug || null;
  if (slug && occupied.length === 0) occupied.push(12, 17); // article 12:00, thread 17:00
  return {
    kind: launchPost ? "launch" : relaunchEntry ? "relaunch" : null,
    slug,
    occupied: [...new Set(occupied)].sort((a, b) => a - b),
  };
}

// ---------- collect ----------

function classify(draft) {
  const tags = draft.tags || [];
  const title = String(draft.draft_title || "");
  if (tags.includes("factory-launch") || /^launch \//.test(title)) {
    const [, slug, piece] = title.split(" / ");
    const p = (piece || "").trim();
    return { source: "launch", piece: p || "launch", slug: (slug || "").trim() || null, format: p === "article" ? "article" : p.startsWith("followup") ? "short" : normFormat(p) };
  }
  if (tags.includes("factory-auto") || /^factory \//.test(title)) {
    return { source: "factory", piece: "factory", slug: null, format: null };
  }
  return { source: "other", piece: "other", slug: null, format: null };
}

async function collectDay(day, ledger) {
  const out = new Map(); // tweet_id -> record
  let typefullyError = null;
  try {
    const published = await listDrafts({ status: "published" });
    for (const d of published) {
      const when = d.published_at || d.x_post_published_at;
      if (!when || torontoParts(when).date !== day) continue;
      const tid = tweetIdFromUrl(d.x_published_url);
      if (!tid) continue;
      const c = classify(d);
      out.set(tid, {
        tweet_id: tid,
        url: d.x_published_url,
        kind: c.source === "launch" ? "launch" : "post",
        source: c.source,
        piece: c.piece,
        slug: c.slug,
        title: d.draft_title || "",
        preview: String(d.preview || "").slice(0, 140),
        format: c.format,
        hook_style: null,
        topic: c.slug,
        published_at: when,
        typefully_draft_id: d.id,
      });
    }
  } catch (err) {
    typefullyError = err.message;
  }

  for (const item of ledger.items || []) {
    if (torontoParts(item.created_at).date !== day) continue;
    const tid = item.tweet_id ? String(item.tweet_id) : tweetIdFromUrl(item.url);
    const kind = item.kind;
    if (!["post", "quote", "reply", "reply_back"].includes(kind)) continue;
    if (!tid) continue; // scheduled but not yet published
    const base = {
      tweet_id: tid,
      url: item.url || `https://x.com/0xadityaa/status/${tid}`,
      kind: kind === "quote" ? "post" : kind,
      source: kind === "reply" || kind === "reply_back" ? kind : "factory",
      format: normFormat(item.format) || (kind === "quote" ? "quote" : null),
      hook_style: item.hook_style || null,
      topic: item.topic || null,
      target_author: item.target_author || null,
      focus_slug: item.focus_slug || null,
      published_at: item.created_at,
      ledger_id: item.id,
    };
    const prev = out.get(tid);
    const cleaned = Object.fromEntries(Object.entries(base).filter(([k, v]) => v != null && k !== "source" && k !== "kind"));
    out.set(tid, prev ? { ...prev, ...cleaned, source: prev.source === "other" ? base.source : prev.source } : base);
  }

  const records = [...out.values()].sort((a, b) => String(a.published_at).localeCompare(String(b.published_at)));
  return { records, typefullyError };
}

async function refreshMetrics(records) {
  let failed = 0;
  for (const r of records) {
    const m = await enrichWithFxTwitter("0xadityaa", r.tweet_id);
    await sleep(FX_GAP_MS);
    if (!m) {
      failed += 1;
      r.metrics = null;
      continue;
    }
    r.metrics = {
      views: m.views,
      likes: m.likes,
      replies: m.replies,
      retweets: m.retweets,
      bookmarks: m.bookmarks,
      bm_per_1k_views: m.views > 0 ? round((m.bookmarks / m.views) * 1000, 2) : 0,
      checked_at: new Date().toISOString(),
    };
    if (!r.preview && m.text) r.preview = m.text.slice(0, 140);
  }
  return failed;
}

async function accountSnapshot(ledger) {
  const notes = [];
  let followers = ledger.account?.followers ?? null;
  let following = ledger.account?.following ?? null;
  let statuses = null;
  let verifiedFollowers = null;
  let isBlueVerified = null;
  if (process.env.REVIEW_SKIP_X === "1") {
    notes.push("X call skipped (REVIEW_SKIP_X=1); follower count carried from the ledger");
  } else {
    try {
      const x = createXClient();
      const me = await getUserSafe(x, "0xadityaa");
      followers = me.followers;
      following = me.following;
      statuses = me.statuses;
      isBlueVerified = me.is_blue_verified;
      if (process.env.REVIEW_VERIFIED_FOLLOWERS === "1" && followers <= 100) {
        const page = await x.getFollowersPage(me.rest_id, 100);
        const withFlag = page.items.filter((u) => typeof u.is_blue_verified === "boolean");
        if (!page.next_cursor && withFlag.length === page.items.length && page.items.length > 0) {
          verifiedFollowers = withFlag.filter((u) => u.is_blue_verified).length;
        } else {
          notes.push("verified count skipped: follower list is paged or the SDK omits the verification flag");
        }
      } else {
        notes.push("verified-follower count not collected (the SDK's follower list omits the verification flag)");
      }
    } catch (err) {
      notes.push(`X profile call failed: ${String(err.message).split("\n")[0]}`);
    }
  }
  const override = ledger.account?.verified_followers_override;
  if (typeof override === "number") {
    verifiedFollowers = override;
    notes.push("verified_followers taken from ledger.account.verified_followers_override");
  }
  if (isBlueVerified === true) notes.push("profile carries the Premium check");
  if (isBlueVerified === false) notes.push("profile does not show the Premium check");
  return { followers, following, statuses, verified_followers: verifiedFollowers, is_blue_verified: isBlueVerified, notes };
}

// ---------- compute ----------

const sum = (arr, f) => arr.reduce((a, x) => a + num(f(x)), 0);

function groupStats(records, keyFn) {
  const g = {};
  for (const r of records) {
    const k = keyFn(r);
    if (!k) continue;
    g[k] = g[k] || { n: 0, views: 0, likes: 0, bookmarks: 0, replies: 0 };
    g[k].n += 1;
    g[k].views += num(r.metrics?.views);
    g[k].likes += num(r.metrics?.likes);
    g[k].bookmarks += num(r.metrics?.bookmarks);
    g[k].replies += num(r.metrics?.replies);
  }
  for (const v of Object.values(g)) v.bm_per_1k_views = v.views > 0 ? round((v.bookmarks / v.views) * 1000, 2) : 0;
  return g;
}

function computeStats({ day, records, history, snapshot, ledger }) {
  const posts = records.filter((r) => r.kind === "launch" || r.kind === "post");
  const replies = records.filter((r) => r.kind === "reply");
  const replyBacks = records.filter((r) => r.kind === "reply_back");
  const measured = posts.filter((r) => r.metrics);

  const totals = {
    posts: posts.length,
    launch_pieces: posts.filter((r) => r.source === "launch").length,
    factory_posts: posts.filter((r) => r.source === "factory").length,
    replies: replies.length,
    reply_backs: replyBacks.length,
    views: sum(measured, (r) => r.metrics.views),
    likes: sum(measured, (r) => r.metrics.likes),
    bookmarks: sum(measured, (r) => r.metrics.bookmarks),
    replies_received: sum(measured, (r) => r.metrics.replies),
  };
  totals.bm_per_1k_views = totals.views > 0 ? round((totals.bookmarks / totals.views) * 1000, 2) : 0;

  const byAuthor = {};
  for (const r of replies) {
    const a = String(r.target_author || "unknown").replace(/^@/, "");
    byAuthor[a] = byAuthor[a] || { replies: 0, likes: 0, replies_earned: 0, views: 0 };
    byAuthor[a].replies += 1;
    byAuthor[a].likes += num(r.metrics?.likes);
    byAuthor[a].replies_earned += num(r.metrics?.replies);
    byAuthor[a].views += num(r.metrics?.views);
  }
  const replyYield = {
    sent: replies.length,
    likes: sum(replies, (r) => r.metrics?.likes),
    replies_earned: sum(replies, (r) => r.metrics?.replies),
    views: sum(replies, (r) => r.metrics?.views),
    by_author: byAuthor,
  };

  const rank = (r) => num(r.metrics?.views) + 25 * num(r.metrics?.bookmarks) + 5 * num(r.metrics?.likes);
  const sorted = [...measured].sort((a, b) => rank(b) - rank(a));
  const pick = (r) => (r ? { url: r.url, source: r.source, piece: r.piece, preview: r.preview, ...r.metrics } : null);

  // Follower deltas against history (last entry strictly before `day`, and the one ~7 days earlier).
  const prior = (history || []).filter((h) => h.date < day).sort((a, b) => a.date.localeCompare(b.date));
  const followers = snapshot.followers;
  const prev1 = prior[prior.length - 1] || null;
  const cutoff7 = addDays(day, -7);
  const prev7 = [...prior].reverse().find((h) => h.date <= cutoff7) || prior[0] || null;
  const delta1 = prev1 && followers != null ? followers - prev1.followers : null;
  const delta7 = prev7 && followers != null ? followers - prev7.followers : null;

  const verified = snapshot.verified_followers;
  const progress = {
    target_verified_followers: VERIFIED_TARGET,
    verified_followers: verified,
    followers,
    pct_of_target: verified != null ? round((verified / VERIFIED_TARGET) * 100, 1) : null,
    followers_pct_of_target_upper_bound: followers != null ? round((followers / VERIFIED_TARGET) * 100, 1) : null,
    remaining_verified: verified != null ? Math.max(0, VERIFIED_TARGET - verified) : null,
  };

  return {
    totals,
    by_format: groupStats(measured, (r) => r.format || "unclassified"),
    by_hook_style: groupStats(measured, (r) => r.hook_style),
    by_topic: groupStats(measured, (r) => r.topic),
    by_source: groupStats(measured, (r) => (r.source === "launch" ? `launch:${r.piece}` : r.source)),
    reply_yield: replyYield,
    reply_back_count: replyBacks.length,
    best_post: pick(sorted[0]),
    worst_post: sorted.length > 1 ? pick(sorted[sorted.length - 1]) : null,
    follower_delta_1d: delta1,
    follower_delta_7d: delta7,
    progress,
    ledger_followers: ledger.account?.followers ?? null,
  };
}

// ---------- bookmarks (signal only; never copy prose or cite numbers as ours) ----------

const TOPIC_KEYWORDS = {
  "mcp-context-cost": /\bmcp\b|tool (call|schema|definition)|context cost|token (bill|cost)/i,
  "agent-memory-harnesses": /\bmemory\b|harness|agent loop|long.?running agent|\bagents?\b/i,
  "llm-evals-reliability": /\bevals?\b|judge|exact.?match|determinis|sampling|temperature/i,
  "inference-caching-cost": /caching|semantic cache|quantization|4-bit|cost|cheap/i,
  "docs-for-agents": /llms\.txt|docs for agents|markdown twin/i,
  "distributed-systems": /microservice|event.?driven|jitter|retry|latency/i,
};

function classifyBookmark(b) {
  const text = String(b?.text || "");
  const links = b?.links || b?.urls || [];
  const hasArticleUrl = links.some((u) => String(u?.expanded || u?.url || u).includes("/i/article"));
  const mediaCount = Array.isArray(b?.media) ? b.media.length : Number(b?.media?.all?.length || 0);
  let format = "short";
  if (b?.article || hasArticleUrl) format = "article";
  else if (mediaCount >= 2) format = "carousel";
  else if (b?.quoted || b?.quotedTweet) format = "quote";
  else if (b?.thread || /\b(1\/\d+|thread)\b/i.test(text)) format = "thread";
  else if (text.length > 300) format = "long";

  const head = text.split("\n").slice(0, 2).join(" ");
  let hook_style = "other";
  if (/^\s*(if you|your |every |stop |don't )/i.test(head)) hook_style = "reader_wallet_stake";
  else if (/\d+[x%]|\d+,\d+/.test(head) && /\bvs\b|instead|actually|turns out/i.test(head)) hook_style = "number_contrast";
  else if (/i measured|i built|after running|we ran|benchmark/i.test(head)) hook_style = "counterintuitive_measurement";
  else if (/how to|from scratch|i wrote|step by step/i.test(head)) hook_style = "from_scratch_build";
  else if (/myth|lie|wrong|stop/i.test(head)) hook_style = "myth_plus_count";

  let topic = "other";
  const hay = `${b?.article?.title || ""} ${text}`;
  for (const [k, rx] of Object.entries(TOPIC_KEYWORDS)) {
    if (rx.test(hay)) {
      topic = k;
      break;
    }
  }
  const author = String(b?.author?.handle || b?.author?.username || b?.author?.screen_name || "").replace(/^@/, "");
  return { id: String(b?.id || ""), author, format, hook_style, topic };
}

function tally(arr, key) {
  const out = {};
  for (const x of arr) {
    const k = x[key];
    if (!k) continue;
    out[k] = (out[k] || 0) + 1;
  }
  return out;
}

function collectBookmarks({ day }) {
  const srcPath = process.env.REVIEW_BOOKMARKS_JSON || (fs.existsSync(FALLBACK_LOCAL_BOOKMARKS) ? FALLBACK_LOCAL_BOOKMARKS : null);
  const seenData = readJson(BOOKMARKS_SEEN_PATH, { updatedAt: null, items: [] });
  seenData.items = Array.isArray(seenData.items) ? seenData.items : [];

  if (!srcPath || !fs.existsSync(srcPath)) {
    return {
      source: "none",
      new_count: 0,
      total_seen: seenData.items.length,
      by_format: {},
      by_hook: {},
      by_topic: {},
      authors: [],
      seenData,
      recentWeekItems: [],
    };
  }

  let raw = {};
  try {
    raw = JSON.parse(fs.readFileSync(srcPath, "utf8"));
  } catch {
    return { source: srcPath, parse_error: true, new_count: 0, total_seen: seenData.items.length, by_format: {}, by_hook: {}, by_topic: {}, authors: [], seenData, recentWeekItems: [] };
  }

  const rawItems = Array.isArray(raw.items) ? raw.items : Object.values(raw.items || {});
  const seenIds = new Set(seenData.items.map((x) => String(x.id)));
  const added = [];
  for (const b of rawItems) {
    const cls = classifyBookmark(b);
    if (!cls.id || seenIds.has(cls.id)) continue;
    seenIds.add(cls.id);
    const rec = { ...cls, seen_at: day };
    seenData.items.push(rec);
    added.push(rec);
  }
  seenData.items = seenData.items.slice(-1000);
  seenData.updatedAt = new Date().toISOString();

  const weekStart = addDays(day, -6);
  const recentWeekItems = seenData.items.filter((x) => !x.seen_at || x.seen_at >= weekStart);
  const pool = added.length > 0 ? added : recentWeekItems.slice(-40);
  const authorCounts = tally(pool, "author");
  const authors = Object.entries(authorCounts)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 12)
    .map(([h]) => h);

  return {
    source: path.basename(srcPath),
    new_count: added.length,
    total_seen: seenData.items.length,
    by_format: tally(pool, "format"),
    by_hook: tally(pool, "hook_style"),
    by_topic: tally(pool, "topic"),
    authors,
    seenData,
    recentWeekItems,
  };
}

function buildBookmarkWeekReport({ week, day, bookmarkSignals }) {
  const items = bookmarkSignals.recentWeekItems || [];
  const fmtRows = Object.entries(tally(items, "format")).sort((a, b) => b[1] - a[1]).map(([k, v]) => [k, v]);
  const hookRows = Object.entries(tally(items, "hook_style")).sort((a, b) => b[1] - a[1]).map(([k, v]) => [k, v]);
  const topicRows = Object.entries(tally(items, "topic")).sort((a, b) => b[1] - a[1]).map(([k, v]) => [k, v]);
  const authRows = Object.entries(tally(items, "author")).sort((a, b) => b[1] - a[1]).slice(0, 10).map(([k, v]) => [`@${k}`, v]);
  return [
    `# Bookmark signals week ${week}`,
    "",
    `Window ending ${day}. Classified ${items.length} bookmarked posts (signal only; never copy wording or external metrics).`,
    "",
    "## Formats",
    "",
    fmtRows.length ? table(fmtRows, ["Format", "Count"]) : "none",
    "",
    "## Hooks",
    "",
    hookRows.length ? table(hookRows, ["Hook pattern", "Count"]) : "none",
    "",
    "## Topics",
    "",
    topicRows.length ? table(topicRows, ["Topic", "Count"]) : "none",
    "",
    "## Top bookmarked accounts",
    "",
    authRows.length ? table(authRows, ["Author", "Saves"]) : "none",
    "",
  ].join("\n");
}

// ---------- plan: fallback, sanitize, spacing ----------

function topWeighted(weights, n = 1) {
  return Object.entries(weights || {})
    .sort((a, b) => b[1] - a[1])
    .slice(0, n)
    .map(([k]) => k);
}

function localDefaultPlan(date, weights, vip, liveSlugs) {
  const topics = topWeighted(weights.topic_weights, 1);
  const hooks = topWeighted(weights.hook_weights, 2);
  const hours = (weights.slot_hours_toronto || [9, 14, 19]).slice(0, 2);
  return {
    version: 1,
    date,
    generatedAt: new Date().toISOString(),
    generatedBy: "default",
    focus: { slug: liveSlugs[0] || null, topic: topics[0] || null, reason: "top weighted evergreen", angle: "Push the single reader stake of the focus post." },
    factory_posts: [
      { hour: hours[0] ?? 9, format: "short", hook_style: hooks[0] || "reader_wallet_stake", angle: "Lead with the reader stake." },
      { hour: hours[1] ?? 14, format: "long", hook_style: hooks[1] || "number_contrast", angle: "Answer the strongest objection with one number." },
    ],
  substack_note: { hour: 10, angle: "One concrete observation from the focus post." },
  reply_budget: 6,
  reply_back_budget: 12,
    vip_focus: (vip.accounts || []).slice(0, 4).map((a) => a.handle),
    lessons: [],
  };
}

function enforceSpacing(posts, occupied, minGap) {
  const kept = [];
  const taken = [...occupied];
  for (const p of [...posts].sort((a, b) => a.hour - b.hour)) {
    let h = p.hour;
    let placed = false;
    for (let shift = 0; shift <= 3 && !placed; shift++) {
      const cand = p.hour + shift;
      if (cand > 21) break;
      if (taken.every((t) => Math.abs(t - cand) >= minGap)) {
        h = cand;
        placed = true;
      }
    }
    if (!placed) continue;
    taken.push(h);
    kept.push({ ...p, hour: h });
  }
  return kept;
}

const FORMAT_FAMILY_A = ["carousel", "thread"];
const FORMAT_FAMILY_B = ["short", "long"];

/** No format more than twice a day; over today+tomorrow at least one carousel/thread and one short/long. */
function enforceFormatMix(posts, todaysPlan, weights) {
  const notes = [];
  const out = posts.map((p) => ({ ...p }));
  const fw = weights.format_weights || {};
  const best = (list, avoid) => [...list].filter((f) => f !== avoid).sort((a, b) => (fw[b] ?? 1) - (fw[a] ?? 1))[0];
  const counts = () => out.reduce((m, p) => ((m[p.format] = (m[p.format] || 0) + 1), m), {});
  for (const f of Object.keys(counts())) {
    let seen = 0;
    for (const p of out) {
      if (p.format !== f) continue;
      seen += 1;
      if (seen > 2) {
        const alt = best(FORMATS.filter((x) => x !== "article" && (counts()[x] || 0) < 2), f);
        if (alt) { notes.push(`format ${f} capped at 2 a day, one post became ${alt}`); p.format = alt; }
      }
    }
  }
  const yday = (todaysPlan?.factory_posts || []).map((p) => normFormat(p.format));
  const has = (fam) => out.some((p) => fam.includes(p.format)) || yday.some((f) => fam.includes(f));
  const swap = (fam, from) => {
    if (!out.length) return;
    const victim = [...out].reverse().find((p) => from.includes(p.format)) || out[out.length - 1];
    const next = best(fam);
    notes.push(`format mix: ${victim.format} became ${next} to keep ${fam.join("/")} in rotation`);
    victim.format = next;
  };
  if (!has(FORMAT_FAMILY_A)) swap(FORMAT_FAMILY_A, FORMAT_FAMILY_B);
  if (!has(FORMAT_FAMILY_B)) swap(FORMAT_FAMILY_B, FORMAT_FAMILY_A);
  return { posts: out, notes };
}

function sanitizePlan({ raw, date, cal, ceilings, weights, vip, liveSlugs, base, generatedBy, todaysPlan }) {
  const topicKeys = Object.keys(weights.topic_weights || {});
  const hookKeys = Object.keys(weights.hook_weights || {});
  const vipHandles = new Set((vip.accounts || []).map((a) => a.handle.toLowerCase()));
  const r = raw && typeof raw === "object" ? raw : {};
  const adjustments = [];

  const focusIn = r.focus && typeof r.focus === "object" ? r.focus : {};
  let slug = typeof focusIn.slug === "string" ? focusIn.slug : null;
  let reason = typeof focusIn.reason === "string" ? noDashes(focusIn.reason).slice(0, 80) : base.focus.reason;
  if (cal.slug) {
    if (slug !== cal.slug) adjustments.push(`focus forced to ${cal.slug} (${cal.kind} day)`);
    slug = cal.slug;
    reason = cal.kind === "launch" ? "launch day" : "relaunch day";
  } else if (!slug || !liveSlugs.includes(slug)) {
    if (slug) adjustments.push(`focus slug "${slug}" is not a live post, using ${base.focus.slug}`);
    slug = base.focus.slug;
  }
  const topic = topicKeys.includes(focusIn.topic) ? focusIn.topic : base.focus.topic;
  const focus = { slug, topic, reason, angle: noDashes(focusIn.angle || base.focus.angle).slice(0, 240) };

  let posts = (Array.isArray(r.factory_posts) ? r.factory_posts : [])
    .map((p) => ({
      hour: Math.round(num(p?.hour)),
      format: normFormat(p?.format),
      hook_style: hookKeys.includes(p?.hook_style) ? p.hook_style : null,
      angle: noDashes(p?.angle || "").slice(0, 240),
    }))
    .filter((p) => p.hour >= 7 && p.hour <= 21 && p.format && p.hook_style && p.angle);
  if (!posts.length) posts = base.factory_posts;
  if (posts.length > ceilings.factoryPosts) adjustments.push(`factory_posts cut to ${ceilings.factoryPosts}`);
  posts = posts.slice(0, ceilings.factoryPosts);
  const mixed = enforceFormatMix(posts, todaysPlan, weights);
  if (mixed.notes.length) adjustments.push(...mixed.notes);
  posts = mixed.posts;
  const spaced = enforceSpacing(posts, cal.occupied, ceilings.minGapHours);
  if (spaced.length !== posts.length || spaced.some((p, i) => p.hour !== posts[i]?.hour)) adjustments.push("factory post hours moved or dropped to keep 2h from other posts");

  const sn = r.substack_note;
  let substack = base.substack_note;
  if (sn === null && r.substack_note !== undefined) substack = null;
  else if (sn && typeof sn === "object" && sn.angle) {
    const noteKind = NOTE_FORMATS.includes(sn.kind || sn.format) ? (sn.kind || sn.format) : "note";
    substack = { hour: clamp(7, 21, Math.round(num(sn.hour) || 10)), kind: noteKind, angle: noDashes(sn.angle).slice(0, 240) };
  }

  const bud = (v, fallback, max) => clamp(0, max, Number.isFinite(Number(v)) ? Math.round(Number(v)) : fallback);
  const reply_budget = bud(r.reply_budget, base.reply_budget, ceilings.repliesPerDay);
  const reply_back_budget = bud(r.reply_back_budget, base.reply_back_budget, ceilings.replyBacksPerDay);
  if (num(r.reply_budget) > ceilings.repliesPerDay) adjustments.push(`reply_budget clamped to ${ceilings.repliesPerDay}`);
  if (num(r.reply_back_budget) > ceilings.replyBacksPerDay) adjustments.push(`reply_back_budget clamped to ${ceilings.replyBacksPerDay}`);

  const vipFocus = (Array.isArray(r.vip_focus) ? r.vip_focus : [])
    .map((h) => String(h).replace(/^@/, ""))
    .filter((h) => /^[A-Za-z0-9_]{1,15}$/.test(h))
    .filter((h) => vipHandles.has(h.toLowerCase()))
    .slice(0, 6);

  const lessons = (Array.isArray(r.lessons) ? r.lessons : [])
    .map((l) => noDashes(l).slice(0, 220))
    .filter(Boolean)
    .slice(0, 5);

  return {
    plan: {
      version: 1,
      date,
      generatedAt: new Date().toISOString(),
      generatedBy,
      focus,
      factory_posts: spaced,
      substack_note: substack,
      reply_budget,
      reply_back_budget,
      vip_focus: vipFocus.length ? vipFocus : base.vip_focus,
      lessons: lessons.length ? lessons : base.lessons,
    },
    adjustments,
  };
}

// ---------- weights and watchlist ----------

function applyWeightChanges({ proposal, weights, day }) {
  const applied = [];
  const startOfDay = weights.day_start && weights.day_start.date === day ? weights.day_start : null;
  for (const group of ["topic_weights", "hook_weights", "format_weights"]) {
    const props = proposal?.[group];
    if (!props || typeof props !== "object") continue;
    for (const [key, want] of Object.entries(props)) {
      if (group === "format_weights" && !(key in (weights[group] || {})) && FORMATS.includes(key)) weights[group] = { ...(weights[group] || {}), [key]: 1.0 };
      if (!(key in (weights[group] || {}))) continue; // never invent keys
      const target = Number(want);
      if (!Number.isFinite(target)) continue;
      const cur = weights[group][key];
      const anchor = startOfDay?.[group]?.[key] ?? cur;
      const next = round(clamp(WEIGHT_MIN, WEIGHT_MAX, clamp(anchor * (1 - WEIGHT_MAX_STEP), anchor * (1 + WEIGHT_MAX_STEP), target)));
      if (next !== cur) {
        weights[group][key] = next;
        applied.push(`${group}.${key}: ${cur} -> ${next}`);
      }
    }
  }
  return applied;
}

function applyWatchlistChanges({ proposal, vip, ledger, bookmarkSignals, day }) {
  const applied = [];
  const accounts = vip.accounts || [];
  const have = new Set(accounts.map((a) => a.handle.toLowerCase()));
  const seenTargets = new Set([
    ...(ledger.items || []).map((i) => String(i.target_author || "").replace(/^@/, "").toLowerCase()).filter(Boolean),
    ...((bookmarkSignals?.authors || []).map((h) => String(h).replace(/^@/, "").toLowerCase()).filter(Boolean)),
  ]);
  const cutoff = Date.now() - 7 * 86400000;

  const adds = (Array.isArray(proposal?.watchlist_add) ? proposal.watchlist_add : []).slice(0, 3);
  for (const a of adds) {
    const handle = String(a?.handle ?? a).replace(/^@/, "");
    if (!/^[A-Za-z0-9_]{1,15}$/.test(handle) || have.has(handle.toLowerCase()) || handle.toLowerCase() === "0xadityaa") continue;
    if (!seenTargets.has(handle.toLowerCase())) continue; // only handles actually seen in our threads
    accounts.push({ handle, tier: "small-breakout", topics: Array.isArray(a?.topics) ? a.topics.slice(0, 3).map(String) : [], weight: 1.0, added: day });
    have.add(handle.toLowerCase());
    applied.push(`watchlist +@${handle}`);
  }

  const drops = (Array.isArray(proposal?.watchlist_drop) ? proposal.watchlist_drop : []).slice(0, 3);
  for (const d of drops) {
    const handle = String(d?.handle ?? d).replace(/^@/, "").toLowerCase();
    const entry = accounts.find((a) => a.handle.toLowerCase() === handle);
    if (!entry || entry.tier === "anchor" || accounts.length <= 12) continue;
    const mine = (ledger.items || []).filter((i) => i.kind === "reply" && String(i.target_author || "").replace(/^@/, "").toLowerCase() === handle && new Date(i.created_at).getTime() >= cutoff);
    const yieldTotal = sum(mine, (i) => num(i.metrics?.likes) + num(i.metrics?.replies));
    if (mine.length < 2 || yieldTotal > 0) continue; // need real attempts and zero yield
    accounts.splice(accounts.indexOf(entry), 1);
    applied.push(`watchlist -@${entry.handle} (0 yield over ${mine.length} replies in 7 days)`);
  }
  vip.accounts = accounts;
  return applied;
}

// ---------- LLM ----------

function buildReviewPrompt({ day, tomorrow, stats, records, weights, vip, lastReviews, cal, liveSlugs, ceilings, todaysPlan, bookmarkSignals, tasteProfile }) {
  const compactRecords = records.map((r) => ({
    kind: r.kind, source: r.source, piece: r.piece, format: r.format, hook_style: r.hook_style, topic: r.topic,
    target_author: r.target_author, preview: r.preview, ...(r.metrics ? { views: r.metrics.views, likes: r.metrics.likes, bookmarks: r.metrics.bookmarks, replies: r.metrics.replies } : {}),
  }));
  const compactBookmarks = bookmarkSignals
    ? {
        new_count: bookmarkSignals.new_count,
        by_format: bookmarkSignals.by_format,
        by_hook: bookmarkSignals.by_hook,
        by_topic: bookmarkSignals.by_topic,
        authors: bookmarkSignals.authors,
      }
    : null;
  const compactTaste = tasteProfile
    ? {
        confidence: tasteProfile.confidence,
        topics: tasteProfile.topics,
        formats: tasteProfile.formats,
        hooks: tasteProfile.hooks,
        top_authors: tasteProfile.top_authors,
      }
    : null;
  return `You are the end-of-day analyst for @0xadityaa's X account. Goal: 500 verified followers for X monetization. The account is small (tens of followers), so read small numbers with care and say when a sample is too small to conclude.

Review the Toronto day ${day} and plan ${tomorrow}. Return ONLY one JSON object, no prose, no code fences.

TODAY'S DATA
${JSON.stringify({ stats, items: compactRecords }, null, 1)}

BOOKMARK SIGNALS (inspiration/priors ONLY; never copy text or cite external numbers as ours)
${JSON.stringify(compactBookmarks)}

TASTE PROFILE (14-day EMA of what Aditya saves; context for lessons ONLY, never copy text.
Code applies the bounded taste deltas separately; do not propose taste changes.)
${JSON.stringify(compactTaste)}

PLAN THAT RAN TODAY
${JSON.stringify(todaysPlan)}

CURRENT strategy-weights (topic_weights, hook_weights, format_weights)
${JSON.stringify({ topic_weights: weights.topic_weights, hook_weights: weights.hook_weights, format_weights: weights.format_weights })}

VIP WATCHLIST handles
${JSON.stringify((vip.accounts || []).map((a) => `${a.handle}:${a.tier}`))}

LAST REVIEWS (newest last)
${JSON.stringify(lastReviews)}

TOMORROW
${JSON.stringify({ date: tomorrow, launch_or_relaunch: cal.kind ? { kind: cal.kind, slug: cal.slug } : null, hours_already_taken_by_launch_pieces: cal.occupied, live_post_slugs: liveSlugs.slice(0, 40) })}

HARD LIMITS (code enforces them, so stay inside): at most ${ceilings.factoryPosts} factory_posts, hours 7 to 21 Toronto, at least 2 hours from any other post; no format more than twice a day; across today and tomorrow keep at least one carousel or thread and one short or long; reply_budget at most ${ceilings.repliesPerDay}; reply_back_budget at most ${ceilings.replyBacksPerDay}; each weight may move at most 15 percent per day; if tomorrow is a launch or relaunch day the focus slug is that post. formats: ${FORMATS.join("|")}. note kinds: ${NOTE_FORMATS.join("|")}. hook_style must be a key of hook_weights. topic must be a key of topic_weights. You may not change voice rules, posts, or published content. No em dashes or en dashes anywhere.

JSON schema:
{
 "what_worked": ["..."], "what_didnt": ["..."],
 "lessons": ["3 to 5 short lessons the generators should apply tomorrow"],
 "weight_changes": {
  "topic_weights": {"<existing key>": <new value>},
  "hook_weights": {"<existing key>": <new value>},
  "format_weights": {"short|long|thread|carousel|quote|article|note|note_image": <new value>}
 },
 "plan": {
  "focus": {"slug": "<live slug or null>", "topic": "<topic key>", "reason": "...", "angle": "one sentence stake"},
  "factory_posts": [{"hour": 9, "format": "${FORMATS.join("|")}", "hook_style": "<key>", "angle": "..."}],
  "substack_note": {"hour": 10, "kind": "note|note_image", "angle": "..."} or null,
  "reply_budget": 6, "reply_back_budget": 12,
  "vip_focus": ["handles from the watchlist"]
 },
 "watchlist_add": [{"handle": "...", "topics": ["..."]}],
 "watchlist_drop": ["handles with zero yield over 7 days"]
}`;
}

async function askReview(promptArgs) {
  const stub = process.env.REVIEW_STUB_LLM;
  if (stub === "fail") throw new Error("LLM stubbed to fail (REVIEW_STUB_LLM=fail)");
  const parsed =
    stub === "junk"
      ? parseJsonBlock("I could not produce JSON, sorry.")
      : runCliJson("claude", buildReviewPrompt(promptArgs), { timeoutMs: 240_000 });
  if (!parsed || typeof parsed !== "object" || !parsed.plan) throw new Error("review JSON missing plan");
  return parsed;
}

// ---------- reports ----------

function fmt(v, d = 0) {
  return v == null ? "n/a" : Number(v).toFixed(d);
}

function signed(v) {
  return v == null ? "n/a" : v > 0 ? `+${v}` : String(v);
}

function postLine(p) {
  if (!p) return "none";
  return `[${p.preview || p.url}](${p.url}) (${p.source}${p.piece && p.piece !== p.source ? `/${p.piece}` : ""}): ${p.views} views, ${p.likes} likes, ${p.bookmarks} bookmarks, ${p.replies} replies`;
}

function table(rows, headers) {
  const head = `| ${headers.join(" | ")} |\n| ${headers.map(() => "---").join(" | ")} |`;
  return [head, ...rows.map((r) => `| ${r.join(" | ")} |`)].join("\n");
}

function buildReport({ day, tomorrow, stats, snapshot, bookmarkSignals, tasteProfile, review, plan, applied, mode, notes }) {
  const t = stats.totals;
  const lines = [];
  lines.push(`# Daily review ${day}`, "");
  lines.push(`Generated by review-day (${mode}). Plan written for ${tomorrow}.`, "");
  lines.push("## Numbers", "");
  lines.push(
    table(
      [
        ["Posts (launch / factory)", `${t.posts} (${t.launch_pieces} / ${t.factory_posts})`],
        ["Views", fmt(t.views)],
        ["Likes", fmt(t.likes)],
        ["Bookmarks", fmt(t.bookmarks)],
        ["Bookmarks per 1,000 views", fmt(t.bm_per_1k_views, 2)],
        ["Replies received on posts", fmt(t.replies_received)],
        ["Outbound replies", fmt(t.replies)],
        ["Reply-backs", fmt(t.reply_backs)],
        ["Followers", `${fmt(snapshot.followers)} (1d ${signed(stats.follower_delta_1d)}, 7d ${signed(stats.follower_delta_7d)})`],
      ],
      ["Metric", "Value"]
    ),
    ""
  );
  lines.push("## Best and worst post", "", `Best: ${postLine(stats.best_post)}`, "", `Worst: ${postLine(stats.worst_post)}`, "");

  const grp = (title, g) => {
    const rows = Object.entries(g).sort((a, b) => b[1].views - a[1].views).map(([k, v]) => [k, v.n, v.views, v.likes, v.bookmarks, v.bm_per_1k_views]);
    return rows.length ? [`### ${title}`, "", table(rows, ["Group", "Posts", "Views", "Likes", "Bookmarks", "Bm/1k views"]), ""] : [];
  };
  lines.push("## Breakdown", "", ...grp("By source", stats.by_source), ...grp("By format", stats.by_format), ...grp("By hook style", stats.by_hook_style), ...grp("By topic", stats.by_topic));

  const ry = stats.reply_yield;
  lines.push("## Reply yield", "", `${ry.sent} outbound replies earned ${ry.likes} likes, ${ry.replies_earned} replies, ${ry.views} views. Reply-backs: ${stats.reply_back_count}.`, "");
  const authorRows = Object.entries(ry.by_author).sort((a, b) => b[1].likes + b[1].replies_earned - (a[1].likes + a[1].replies_earned)).map(([a, v]) => [`@${a}`, v.replies, v.likes, v.replies_earned, v.views]);
  if (authorRows.length) lines.push(table(authorRows, ["Target", "Replies", "Likes", "Replies earned", "Views"]), "");

  const p = stats.progress;
  lines.push("## Progress to 500 verified followers", "");
  lines.push(
    p.verified_followers != null
      ? `${p.verified_followers} verified of ${p.target_verified_followers} (${p.pct_of_target}%), ${p.remaining_verified} to go.`
      : `Verified count unknown. ${fmt(p.followers)} total followers is ${p.followers_pct_of_target_upper_bound}% of ${p.target_verified_followers} as an upper bound.`,
    ""
  );
  if (snapshot.notes.length) lines.push(...snapshot.notes.map((n) => `- ${n}`), "");

  lines.push("## What worked", "", ...(review.what_worked?.length ? review.what_worked.map((x) => `- ${x}`) : ["- no model analysis (fallback plan)"]), "");
  lines.push("## What did not", "", ...(review.what_didnt?.length ? review.what_didnt.map((x) => `- ${x}`) : ["- no model analysis (fallback plan)"]), "");
  if (bookmarkSignals) {
    lines.push(
      "## Bookmark signals",
      "",
      `New classified: ${bookmarkSignals.new_count} (total tracked: ${bookmarkSignals.total_seen}, source: ${bookmarkSignals.source}).`,
      `Formats: ${JSON.stringify(bookmarkSignals.by_format)} | Hooks: ${JSON.stringify(bookmarkSignals.by_hook)} | Topics: ${JSON.stringify(bookmarkSignals.by_topic)}`,
      ""
    );
  }
  if (tasteProfile) {
    lines.push(
      "## Taste signals",
      "",
      `Taste confidence ${tasteProfile.confidence} (${(tasteProfile.top_authors || []).length} top authors in window).`,
      `Topics: ${JSON.stringify(tasteProfile.topics)} | Formats: ${JSON.stringify(tasteProfile.formats)}`,
      ""
    );
  }
  lines.push("## Lessons", "", ...(plan.lessons.length ? plan.lessons.map((x) => `- ${x}`) : ["- none"]), "");
  lines.push("## Changes applied", "", ...(applied.length ? applied.map((x) => `- ${x}`) : ["- none"]), "");
  lines.push(`## Plan for ${tomorrow}`, "", "```json", JSON.stringify(plan, null, 2), "```", "");
  if (notes.length) lines.push("## Run notes", "", ...notes.map((n) => `- ${n}`), "");
  return lines.join("\n");
}

function buildWeekReport(week, dayFiles) {
  const days = dayFiles.map((f) => readJson(f, null)).filter(Boolean).sort((a, b) => a.date.localeCompare(b.date));
  const rows = days.map((d) => [d.date, d.stats.totals.posts, d.stats.totals.views, d.stats.totals.likes, d.stats.totals.bookmarks, d.stats.totals.replies, d.stats.totals.reply_backs, d.snapshot.followers ?? "n/a"]);
  const tot = (f) => days.reduce((a, d) => a + num(f(d)), 0);
  const first = days[0]?.snapshot.followers;
  const last = days[days.length - 1]?.snapshot.followers;
  const lessons = [...new Set(days.flatMap((d) => d.plan?.lessons || []))].slice(-8);
  const best = days.map((d) => d.stats.best_post).filter(Boolean).sort((a, b) => b.views - a.views)[0];
  return [
    `# Week ${week}`,
    "",
    `${days.length} daily reviews: ${days[0]?.date} to ${days[days.length - 1]?.date}.`,
    "",
    table(rows, ["Date", "Posts", "Views", "Likes", "Bookmarks", "Replies", "Reply-backs", "Followers"]),
    "",
    `Totals: ${tot((d) => d.stats.totals.views)} views, ${tot((d) => d.stats.totals.likes)} likes, ${tot((d) => d.stats.totals.bookmarks)} bookmarks, ${tot((d) => d.stats.totals.replies)} outbound replies, ${tot((d) => d.stats.totals.reply_backs)} reply-backs.`,
    `Followers: ${first ?? "n/a"} to ${last ?? "n/a"} (${first != null && last != null ? signed(last - first) : "n/a"}).`,
    best ? `Best post of the week: ${postLine(best)}` : "",
    "",
    "## Lessons carried",
    "",
    ...(lessons.length ? lessons.map((l) => `- ${l}`) : ["- none"]),
    "",
  ].join("\n");
}

// ---------- main ----------

async function main() {
  const now = new Date();
  const day = DATE_ARG || torontoParts(now).date;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) throw new Error(`bad --date: ${DATE_ARG}`);
  const tomorrow = addDays(day, 1);
  const notes = [];

  const { mod, source: planSource } = await loadPlanModule();
  if (!mod) notes.push(`daily-plan.mjs not importable, used local default plan and ceilings: ${planSource}`);
  const ceilings = resolveCeilings(mod);

  const ledger = readJson(LEDGER_PATH, { account: {}, items: [] });
  ledger.account = ledger.account || {};
  ledger.items = ledger.items || [];
  const weights = readJson(WEIGHTS_PATH, { topic_weights: {}, hook_weights: {}, format_weights: {} });
  weights.format_weights = weights.format_weights || {};
  for (const f of [...FORMATS, ...NOTE_FORMATS]) {
    if (typeof weights.format_weights[f] !== "number") weights.format_weights[f] = 1.0;
  }
  const vip = readJson(VIP_PATH, { accounts: [] });
  const bookmarkSignals = collectBookmarks({ day });
  const tasteProfile = updateTasteProfile({
    profile: readJson(TASTE_PATH, null),
    byTopic: bookmarkSignals.by_topic,
    byHook: bookmarkSignals.by_hook,
    byFormat: bookmarkSignals.by_format,
    authors: bookmarkSignals.authors,
    itemCount: (bookmarkSignals.recentWeekItems || []).length,
    date: day,
  });

  // 1. collect
  const { records, typefullyError } = await collectDay(day, ledger);
  if (typefullyError) notes.push(`Typefully read failed: ${typefullyError}`);
  const metricFailures = await refreshMetrics(records);
  if (metricFailures) notes.push(`${metricFailures} of ${records.length} tweets had no FxTwitter metrics`);
  const snapshot = await accountSnapshot(ledger);

  // 2. compute
  const stats = computeStats({ day, records, history: ledger.account.history, snapshot, ledger });

  // plan inputs
  const blog = loadBlog();
  const liveSlugs = blog.filter((p) => new Date(p.publishedAt) <= now || p.date <= tomorrow).sort((a, b) => b.publishedAt.localeCompare(a.publishedAt)).map((p) => p.slug);
  const cal = launchCalendar(tomorrow, blog);
  const relaunchQueue = readJson(RELAUNCH_PATH, { relaunches: [] }).relaunches || [];
  const nextRelaunch = relaunchQueue.find((r) => r.date >= tomorrow && liveSlugs.includes(r.slug));
  let baseDefault;
  try {
    baseDefault = mod ? mod.defaultPlan(tomorrow) : null;
  } catch (err) {
    notes.push(`defaultPlan threw: ${err.message}`);
  }
  if (!baseDefault || typeof baseDefault !== "object" || !Array.isArray(baseDefault.factory_posts)) {
    baseDefault = localDefaultPlan(tomorrow, weights, vip, nextRelaunch ? [nextRelaunch.slug] : liveSlugs);
  }
  baseDefault.focus = baseDefault.focus || { slug: null, topic: topWeighted(weights.topic_weights)[0] || null, reason: "top weighted evergreen", angle: "" };
  baseDefault.vip_focus = baseDefault.vip_focus || [];
  baseDefault.lessons = baseDefault.lessons || [];

  const readPlan = readJson(PLAN_PATH, null);
  const todaysPlan = readPlan?.date === day ? readPlan : null;
  const lastReviews = fs.existsSync(REVIEWS_DIR)
    ? fs.readdirSync(REVIEWS_DIR).filter((f) => /^\d{4}-\d{2}-\d{2}\.json$/.test(f) && f.slice(0, 10) < day).sort().slice(-7).map((f) => {
        const j = readJson(path.join(REVIEWS_DIR, f), {});
        return { date: j.date, totals: j.stats?.totals, follower_delta_1d: j.stats?.follower_delta_1d, lessons: j.plan?.lessons, mode: j.mode };
      })
    : [];

  // 3. review (LLM) with deterministic fallback
  let review = {};
  let mode = "llm";
  try {
    review = await askReview({ day, tomorrow, stats, records, weights, vip, lastReviews, cal, liveSlugs, ceilings, todaysPlan, bookmarkSignals, tasteProfile });
  } catch (err) {
    mode = "fallback";
    notes.push(`LLM review failed, deterministic plan used: ${String(err.message).split("\n")[0]}`);
    review = {};
  }

  const applied = [];
  const { plan, adjustments } = sanitizePlan({
    raw: mode === "llm" ? review.plan : baseDefault,
    date: tomorrow,
    cal,
    ceilings,
    weights,
    vip,
    liveSlugs,
    base: baseDefault,
    generatedBy: "review-day",
    todaysPlan,
  });
  applied.push(...adjustments.map((a) => `guardrail: ${a}`));
  if (mode === "llm") {
    if (review.lessons?.length) plan.lessons = review.lessons.map((l) => noDashes(l).slice(0, 220)).slice(0, 5);
    applied.push(...applyWeightChanges({ proposal: review.weight_changes, weights, day }));
    // Taste proposes, ledger disposes: deterministic bounded nudges from what Aditya
    // saves, applied after the ledger-driven changes through the same +-15% clamp.
    const tasteTargets = proposeTasteTargets({ tasteProfile, weights });
    const tasteApplied = applyWeightChanges({ proposal: tasteTargets, weights, day });
    applied.push(...tasteApplied.map((a) => `taste: ${a}`));
    tasteProfile.taste_deltas_applied = [...(tasteProfile.taste_deltas_applied || []), ...tasteApplied.map((a) => `${day}: ${a}`)].slice(-60);
    applied.push(...applyWatchlistChanges({ proposal: review, vip, ledger, bookmarkSignals, day }));
    // The vip_focus guard ran before watchlist edits; re-check against the final list.
    const finalHandles = new Set(vip.accounts.map((a) => a.handle.toLowerCase()));
    plan.vip_focus = plan.vip_focus.filter((h) => finalHandles.has(h.toLowerCase()));
  } else {
    applied.push("fallback: default plan, weights as left by evolve.mjs, watchlist unchanged");
  }
  plan.lessons = (plan.lessons || []).map((l) => noDashes(l).slice(0, 220)).slice(0, 5);

  // 4. outputs
  const snapshotRow = {
    date: day,
    followers: snapshot.followers,
    following: snapshot.following,
    verified_followers: snapshot.verified_followers,
    posts: stats.totals.posts,
    replies: stats.totals.replies,
    reply_backs: stats.totals.reply_backs,
    views: stats.totals.views,
    likes: stats.totals.likes,
    bookmarks: stats.totals.bookmarks,
    notes: snapshot.notes,
  };
  const reportMd = buildReport({ day, tomorrow, stats, snapshot, bookmarkSignals, tasteProfile, review, plan, applied, mode, notes });
  const rawJson = {
    date: day,
    mode,
    plan_source: planSource,
    generatedAt: now.toISOString(),
    snapshot: snapshotRow,
    stats,
    bookmark_signals: {
      new_count: bookmarkSignals.new_count,
      total_seen: bookmarkSignals.total_seen,
      by_format: bookmarkSignals.by_format,
      by_hook: bookmarkSignals.by_hook,
      by_topic: bookmarkSignals.by_topic,
      authors: bookmarkSignals.authors,
    },
    taste_profile: tasteProfile,
    items: records,
    review,
    plan,
    applied,
    notes,
  };

  const weekFile = weekdayOf(day) === 0 ? `week-${isoWeek(day)}.md` : null;
  const bookmarkWeekFile = weekdayOf(day) === 0 ? `bookmarks-${isoWeek(day)}.md` : null;

  if (DRY) {
    console.log("=== DRY RUN: nothing written ===");
    console.log(JSON.stringify(plan, null, 2));
    console.log("\n=== REPORT ===\n");
    console.log(reportMd);
    if (weekFile) console.log(`(would also write reviews/${weekFile})`);
    if (bookmarkWeekFile) console.log(`(would also write reviews/${bookmarkWeekFile})`);
    return;
  }

  ledger.account.history = [...(ledger.account.history || []).filter((h) => h.date !== day), snapshotRow].sort((a, b) => a.date.localeCompare(b.date));
  if (snapshot.followers != null) ledger.account.followers = snapshot.followers;
  if (snapshot.following != null) ledger.account.following = snapshot.following;
  // Persist refreshed metrics onto ledger items so evolve sees them too.
  for (const r of records) {
    const item = ledger.items.find((i) => String(i.tweet_id || tweetIdFromUrl(i.url)) === r.tweet_id);
    if (item && r.metrics) item.metrics = { ...(item.metrics || {}), views: r.metrics.views, likes: r.metrics.likes, bookmarks: r.metrics.bookmarks, replies: r.metrics.replies, retweets: r.metrics.retweets, checked_at: r.metrics.checked_at };
  }
  ledger.updatedAt = now.toISOString();
  weights.updatedAt = now.toISOString();
  vip.updatedAt = now.toISOString();

  writeJson(LEDGER_PATH, ledger);
  writeJson(WEIGHTS_PATH, weights);
  writeJson(VIP_PATH, vip);
  writeJson(TASTE_PATH, tasteProfile);
  writeJson(PLAN_PATH, plan);
  if (bookmarkSignals.seenData) writeJson(BOOKMARKS_SEEN_PATH, bookmarkSignals.seenData);
  fs.mkdirSync(REVIEWS_DIR, { recursive: true });
  fs.writeFileSync(path.join(REVIEWS_DIR, `${day}.md`), reportMd);
  writeJson(path.join(REVIEWS_DIR, `${day}.json`), rawJson);
  if (weekFile) {
    const week = isoWeek(day);
    const files = [];
    for (let i = 6; i >= 0; i--) {
      const f = path.join(REVIEWS_DIR, `${addDays(day, -i)}.json`);
      if (fs.existsSync(f)) files.push(f);
    }
    fs.writeFileSync(path.join(REVIEWS_DIR, weekFile), buildWeekReport(week, files));
  }
  if (bookmarkWeekFile) {
    const week = isoWeek(day);
    fs.writeFileSync(
      path.join(REVIEWS_DIR, bookmarkWeekFile),
      buildBookmarkWeekReport({ week, day, bookmarkSignals })
    );
  }
  console.log(JSON.stringify({ day, tomorrow, mode, posts: stats.totals.posts, replies: stats.totals.replies, followers: snapshot.followers, applied: applied.length, notes }, null, 2));
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
