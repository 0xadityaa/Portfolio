import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { XClient } from "x-agent-sdk";

const DEFAULT_AUTH_FILE = path.join(os.homedir(), ".config", "x-access", "auth.json");

export function loadXCredentials() {
  let authToken = process.env.X_AUTH_TOKEN || process.env.AUTH_TOKEN || "";
  let ct0 = process.env.X_CT0 || process.env.CT0 || "";

  if ((!authToken || !ct0) && fs.existsSync(DEFAULT_AUTH_FILE)) {
    const raw = JSON.parse(fs.readFileSync(DEFAULT_AUTH_FILE, "utf8"));
    authToken = authToken || raw.auth_token || "";
    ct0 = ct0 || raw.ct0 || "";
  }

  if (!authToken || !ct0) {
    throw new Error("Missing X credentials (set X_AUTH_TOKEN & X_CT0 or ~/.config/x-access/auth.json)");
  }
  return { authToken: String(authToken).trim(), ct0: String(ct0).trim() };
}

export function createXClient() {
  const { authToken, ct0 } = loadXCredentials();
  return new XClient({ authToken, ct0, retries: 2 });
}

export async function getUserSafe(x, handle) {
  const clean = String(handle || "").replace(/^@/, "");
  const res = await x.getUser(clean);
  return {
    rest_id: res.rest_id,
    handle: res.core?.screen_name || res.legacy?.screen_name || clean,
    name: res.core?.name || res.legacy?.name || clean,
    followers: Number(res.legacy?.followers_count ?? 0),
    following: Number(res.legacy?.friends_count ?? 0),
    statuses: Number(res.legacy?.statuses_count ?? 0),
    is_blue_verified: Boolean(res.is_blue_verified),
  };
}

/**
 * Use SearchTimeline (`from:<handle>`) instead of UserTweets to avoid the
 * rotated UserTweets GraphQL schema error in x-agent-sdk v0.2.3.
 */
export async function getUserRecentTweets(x, handle, count = 15) {
  const clean = String(handle || "").replace(/^@/, "");
  return x.search(`from:${clean}`, count, "Latest");
}

export function detectTweetFormat(t) {
  if (!t || typeof t !== "object") return "short";
  if (t.article) return "article";
  const mediaCount = Number(t.media?.all?.length || t.media?.photos?.length || t.media?.videos?.length || 0);
  if (mediaCount >= 2) return "carousel";
  if (t.quote) return "quote";
  const text = String(t.text || "");
  if (t.is_note_tweet || text.length > 300) return "long";
  if (/\b(1\/\d+|thread)\b/i.test(text)) return "thread";
  return "short";
}

export async function enrichWithFxTwitter(handle, tweetId) {
  const clean = String(handle || "").replace(/^@/, "");
  const url = clean
    ? `https://api.fxtwitter.com/${clean}/status/${tweetId}`
    : `https://api.fxtwitter.com/status/${tweetId}`;
  try {
    const res = await fetch(url, { headers: { "user-agent": "portfolio-factory/1.0" } });
    if (!res.ok) return null;
    const data = await res.json();
    if (!data?.tweet) return null;
    const t = data.tweet;
    const text = t.text || "";
    const mediaCount = Number(t.media?.all?.length || t.media?.photos?.length || t.media?.videos?.length || 0);
    return {
      id: String(t.id),
      url: t.url || `https://x.com/${clean}/status/${tweetId}`,
      author: t.author?.screen_name || clean,
      followers: Number(t.author?.followers ?? 0),
      author_verified: Boolean(t.author?.verification?.verified),
      verification_type: t.author?.verification?.type || null,
      text,
      created_at: t.created_at || "",
      views: Number(t.views ?? 0),
      likes: Number(t.likes ?? 0),
      replies: Number(t.replies ?? 0),
      retweets: Number(t.retweets ?? 0),
      bookmarks: Number(t.bookmarks ?? 0),
      media_count: mediaCount,
      has_article: Boolean(t.article),
      is_note_tweet: Boolean(t.is_note_tweet),
      text_length: text.length,
      detected_format: detectTweetFormat(t),
    };
  } catch {
    return null;
  }
}

function toTorontoDateStr(input) {
  if (!input) return "";
  try {
    return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Toronto", dateStyle: "short" }).format(new Date(input));
  } catch {
    return String(input).slice(0, 10);
  }
}

function sameTorontoDay(isoA, isoB) {
  return toTorontoDateStr(isoA) === toTorontoDateStr(isoB);
}

/**
 * Check daily reply/reply_back/quote/post quotas and author cooldowns against ledger items.
 */
export function checkSafetyBudget({ actionKind, targetAuthor, targetTweetId, ledger, caps }) {
  const nowIso = new Date().toISOString();
  const items = Array.isArray(ledger?.items) ? ledger.items : [];

  if (targetTweetId && items.some((i) => i.target_tweet_id === String(targetTweetId) && i.kind === actionKind)) {
    return { allowed: false, reason: `Already acted on tweet ${targetTweetId}` };
  }

  const todayCount = items.filter((i) => i.kind === actionKind && sameTorontoDay(i.created_at, nowIso)).length;
  const maxAllowed =
    actionKind === "reply"
      ? caps.max_replies_per_day ?? 24
      : actionKind === "reply_back"
        ? caps.max_reply_backs_per_day ?? 15
        : actionKind === "quote"
          ? caps.max_quotes_per_day ?? 2
          : caps.max_posts_per_day ?? 4;

  if (todayCount >= maxAllowed) {
    return { allowed: false, reason: `Daily cap reached for ${actionKind} (${todayCount}/${maxAllowed})` };
  }

  if (actionKind === "reply" && targetAuthor) {
    const cooldownMs = (caps.author_reply_cooldown_hours ?? 24) * 3600 * 1000;
    const cleanTarget = targetAuthor.replace(/^@/, "").toLowerCase();
    const recentSameAuthor = items.find(
      (i) =>
        i.kind === "reply" &&
        String(i.target_author || "").replace(/^@/, "").toLowerCase() === cleanTarget &&
        Date.now() - new Date(i.created_at).getTime() < cooldownMs
    );
    if (recentSameAuthor) {
      return { allowed: false, reason: `Author cooldown active for @${cleanTarget}` };
    }
  }

  return { allowed: true };
}

export async function sendReplySafe(x, { tweetId, targetAuthor, text, ledger, caps, dryRun = false }) {
  const check = checkSafetyBudget({
    actionKind: "reply",
    targetAuthor,
    targetTweetId: tweetId,
    ledger,
    caps,
  });
  if (!check.allowed) {
    return { skipped: true, reason: check.reason };
  }
  if (dryRun) {
    return { dryRun: true, tweetId, targetAuthor, text };
  }
  const postedId = await x.reply(String(tweetId), text);
  return {
    postedId: String(postedId),
    url: `https://x.com/0xadityaa/status/${postedId}`,
  };
}
