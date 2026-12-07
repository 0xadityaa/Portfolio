#!/usr/bin/env node
/**
 * Self-Evolving Analytics Loop.
 * Pulls live metrics from Typefully + FxTwitter + X profile, scores hook/topic/slot
 * performance by Bookmarks/View and Bookmarks/Likes, updates strategy-weights.json,
 * and queues 5x outlier clones + 60-day reruns.
 *
 * Usage:
 *   node scripts/factory/evolve.mjs [--dry-run]
 */
import fs from "node:fs";
import path from "node:path";
import { listDrafts } from "./typefully-client.mjs";
import { createXClient, enrichWithFxTwitter, getUserSafe } from "./x-client.mjs";

const LEDGER_PATH = path.join(process.cwd(), "content", "analytics", "ledger.json");
const WEIGHTS_PATH = path.join(process.cwd(), "content", "analytics", "strategy-weights.json");
const OUTLIERS_PATH = path.join(process.cwd(), "content", "analytics", "outlier-queue.json");

const WEIGHT_MIN = 0.5;
const WEIGHT_MAX = 2.5;
const WEIGHT_MAX_STEP = 0.15;
const ALL_FORMATS = ["short", "long", "thread", "carousel", "quote", "article", "note", "note_image"];

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function torontoDate(d = new Date()) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Toronto", dateStyle: "short" }).format(d);
}

function readJson(p, fallback) {
  if (!fs.existsSync(p)) return fallback;
  return JSON.parse(fs.readFileSync(p, "utf8"));
}

function writeJson(p, data) {
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, JSON.stringify(data, null, 2) + "\n");
}

function clamp(min, max, val) {
  return Math.max(min, Math.min(max, val));
}

function median(nums) {
  if (!nums.length) return 0;
  const sorted = [...nums].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

function ensureFormatWeights(weights) {
  weights.format_weights = weights.format_weights || {};
  for (const f of ALL_FORMATS) {
    if (typeof weights.format_weights[f] !== "number") {
      weights.format_weights[f] = 1.0;
    }
  }
}

async function main() {
  const dryRun = process.argv.includes("--dry-run");
  const ledger = readJson(LEDGER_PATH, { account: { followers: 33 }, items: [] });
  const weights = readJson(WEIGHTS_PATH, { topic_weights: {}, hook_weights: {}, format_weights: {} });
  const outlierQueue = readJson(OUTLIERS_PATH, { outliers: [], reruns: [] });
  ensureFormatWeights(weights);

  const today = torontoDate(new Date());
  if (!weights.day_start || weights.day_start.date !== today) {
    weights.day_start = {
      date: today,
      topic_weights: { ...(weights.topic_weights || {}) },
      hook_weights: { ...(weights.hook_weights || {}) },
      format_weights: { ...(weights.format_weights || {}) },
    };
  }

  let liveFollowers = ledger.account?.followers ?? 33;

  if (!dryRun) {
    // 1. Update live follower count
    try {
      const x = createXClient();
      const me = await getUserSafe(x, "0xadityaa");
      liveFollowers = me.followers;
      ledger.account.followers = liveFollowers;
    } catch (err) {
      console.warn("Follower sync warning:", err.message);
    }

    // 2. Match Typefully published drafts back to tweet IDs
    try {
      const published = await listDrafts({ status: "published" });
      const byDraftId = new Map(published.map((d) => [d.id, d]));
      for (const item of ledger.items) {
        if (!item.tweet_id && item.typefully_draft_id) {
          const match = byDraftId.get(item.typefully_draft_id);
          const url = match?.x_published_url || "";
          const tid = url.split("/status/")[1]?.split("?")[0];
          if (tid) {
            item.tweet_id = tid;
            item.url = url;
          }
        }
      }
    } catch (err) {
      console.warn("Typefully published sync warning:", err.message);
    }

    // 3. Refresh live view/bookmark/like metrics via FxTwitter
    const cutoffMs = Date.now() - 65 * 24 * 3600 * 1000;
    for (const item of ledger.items) {
      if (!item.tweet_id) continue;
      if (new Date(item.created_at).getTime() < cutoffMs) continue;
      const m = await enrichWithFxTwitter("0xadityaa", item.tweet_id);
      await sleep(300);
      if (!m) continue;
      item.metrics = {
        views: m.views,
        likes: m.likes,
        bookmarks: m.bookmarks,
        replies: m.replies,
        retweets: m.retweets,
        bm_per_view: m.views > 0 ? Number((m.bookmarks / m.views).toFixed(4)) : 0,
        bm_per_like: m.likes > 0 ? Number((m.bookmarks / m.likes).toFixed(2)) : 0,
        checked_at: new Date().toISOString(),
      };
    }
  }

  // 4. Score & evolve topic/hook/format weights using observed metrics (capped +-15% from day_start)
  const measuredPosts = ledger.items.filter((i) => i.kind !== "reply" && i.kind !== "reply_back" && i.kind !== "like_ack" && i.metrics?.views > 0);
  const medViews = median(measuredPosts.map((i) => i.metrics.views)) || 30;

  const groupLift = (keyFn) => {
    const groups = {};
    for (const item of measuredPosts) {
      const label = keyFn(item);
      if (!label) continue;
      groups[label] = groups[label] || [];
      const lift = (item.metrics.views / Math.max(medViews, 1)) * (1 + (item.metrics.bm_per_view || 0) * 50);
      groups[label].push(lift);
    }
    return groups;
  };

  const applyBoundedLift = (groupName, lifts) => {
    weights[groupName] = weights[groupName] || {};
    const anchorGroup = weights.day_start?.[groupName] || {};
    for (const [k, vals] of Object.entries(lifts)) {
      if (!(k in weights[groupName])) continue;
      const avgLift = vals.reduce((a, b) => a + b, 0) / vals.length;
      const prev = weights[groupName][k] ?? 1.0;
      const anchor = anchorGroup[k] ?? prev;
      const target = prev * 0.7 + avgLift * 0.3;
      const bounded = clamp(anchor * (1 - WEIGHT_MAX_STEP), anchor * (1 + WEIGHT_MAX_STEP), target);
      weights[groupName][k] = Number(clamp(WEIGHT_MIN, WEIGHT_MAX, bounded).toFixed(3));
    }
  };

  if (measuredPosts.length >= 3 && !dryRun) {
    applyBoundedLift("topic_weights", groupLift((i) => i.topic));
    applyBoundedLift("hook_weights", groupLift((i) => i.hook_style));
    applyBoundedLift("format_weights", groupLift((i) => i.format === "single" ? "short" : i.format));
    const noteLifts = groupLift((i) => i.substack_note_kind || null);
    applyBoundedLift("format_weights", noteLifts);

    // Detect >=3x outliers for 5x variations + 60-day reruns
    const seenOutliers = new Set(outlierQueue.outliers.map((o) => o.id));
    const seenReruns = new Set(outlierQueue.reruns.map((r) => r.id));
    for (const item of measuredPosts) {
      const isOutlier = item.metrics.views >= Math.max(500, medViews * 3) || item.metrics.bm_per_view >= 0.015;
      if (isOutlier && !seenOutliers.has(item.id)) {
        outlierQueue.outliers.push({
          id: item.id,
          url: item.url,
          topic: item.topic,
          views: item.metrics.views,
          bookmarks: item.metrics.bookmarks,
          variations_remaining: 5,
        });
      }
      const ageDays = (Date.now() - new Date(item.created_at).getTime()) / (24 * 3600 * 1000);
      if (ageDays >= 60 && item.metrics.views >= medViews && !seenReruns.has(item.id)) {
        outlierQueue.reruns.push({
          id: item.id,
          url: item.url,
          topic: item.topic,
          views: item.metrics.views,
          done: false,
        });
      }
    }
  }

  const summary = {
    updatedAt: new Date().toISOString(),
    dryRun,
    followers: liveFollowers,
    trackedItems: ledger.items.length,
    measuredPosts: measuredPosts.length,
    medianViews: medViews,
    queuedOutliers: outlierQueue.outliers.length,
    queuedReruns: outlierQueue.reruns.length,
  };

  if (!dryRun) {
    ledger.updatedAt = summary.updatedAt;
    weights.updatedAt = summary.updatedAt;
    outlierQueue.updatedAt = summary.updatedAt;
    writeJson(LEDGER_PATH, ledger);
    writeJson(WEIGHTS_PATH, weights);
    writeJson(OUTLIERS_PATH, outlierQueue);
  }

  console.log(JSON.stringify(summary, null, 2));
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
