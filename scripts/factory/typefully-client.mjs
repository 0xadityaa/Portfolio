import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { zonedToUtc } from "../lib/schedule.mjs";

const API_BASE = "https://api.typefully.com/v2";
const DEFAULT_SOCIAL_SET = "364514";
const DEFAULT_CFG = path.join(os.homedir(), ".config", "typefully", "config.json");

function resolveApiKey() {
  if (process.env.TYPEFULLY_API_KEY) return process.env.TYPEFULLY_API_KEY.trim();
  if (fs.existsSync(DEFAULT_CFG)) {
    const cfg = JSON.parse(fs.readFileSync(DEFAULT_CFG, "utf8"));
    if (cfg.apiKey) return String(cfg.apiKey).trim();
  }
  throw new Error("Missing TYPEFULLY_API_KEY or ~/.config/typefully/config.json");
}

function authHeaders() {
  return {
    Authorization: `Bearer ${resolveApiKey()}`,
    "Content-Type": "application/json",
  };
}

async function apiJson(method, endpoint, body = null) {
  const res = await fetch(`${API_BASE}${endpoint}`, {
    method,
    headers: authHeaders(),
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  const data = text ? JSON.parse(text) : {};
  if (!res.ok) {
    throw new Error(`Typefully ${method} ${endpoint} failed (${res.status}): ${JSON.stringify(data)}`);
  }
  return data;
}

/**
 * List drafts with explicit offset pagination (works around typefully.js ignoring --offset).
 */
export async function listDrafts({ status = "scheduled", socialSetId = DEFAULT_SOCIAL_SET } = {}) {
  const all = [];
  for (let offset = 0; offset < 500; offset += 50) {
    const page = await apiJson(
      "GET",
      `/social-sets/${socialSetId}/drafts?status=${encodeURIComponent(status)}&limit=50&offset=${offset}`
    );
    if (!page.results?.length) break;
    all.push(...page.results);
    if (!page.next) break;
  }
  return all;
}

export async function uploadMedia(filePath, socialSetId = DEFAULT_SOCIAL_SET) {
  const fileName = path.basename(filePath).replace(/[^a-zA-Z0-9._-]/g, "_");
  const presigned = await apiJson("POST", `/social-sets/${socialSetId}/media/upload`, {
    file_name: fileName,
  });

  const buffer = fs.readFileSync(filePath);
  const putRes = await fetch(presigned.upload_url, {
    method: "PUT",
    body: buffer,
  });
  if (!putRes.ok) {
    throw new Error(`Typefully media S3 upload failed (${putRes.status})`);
  }

  const start = Date.now();
  while (Date.now() - start < 60_000) {
    const statusRes = await apiJson("GET", `/social-sets/${socialSetId}/media/${presigned.media_id}`);
    if (statusRes.status === "ready") return presigned.media_id;
    if (statusRes.status === "error" || statusRes.status === "failed") {
      throw new Error(`Typefully media processing failed: ${JSON.stringify(statusRes)}`);
    }
    await new Promise((r) => setTimeout(r, 1500));
  }
  throw new Error("Timed out waiting for Typefully media upload");
}

/**
 * Compute the next UTC ISO timestamp aligned to preferred Toronto hours [9, 14, 19]
 * with at least `minGapHours` spacing away from existing scheduled drafts.
 */
export async function nextOptimalSlot({
  preferredHoursToronto = [9, 14, 19],
  minGapHours = 4.5,
  socialSetId = DEFAULT_SOCIAL_SET,
} = {}) {
  const scheduled = await listDrafts({ status: "scheduled", socialSetId });
  const occupiedMs = scheduled
    .map((d) => new Date(d.scheduled_date || 0).getTime())
    .filter((t) => Number.isFinite(t) && t > 0);

  const minGapMs = minGapHours * 3600 * 1000;
  const now = Date.now();
  // Walk up to 14 days ahead in 1-hour increments and pick the earliest Toronto target hour not colliding.
  for (let hOffset = 1; hOffset <= 24 * 14; hOffset++) {
    const candidate = new Date(now + hOffset * 3600 * 1000);
    candidate.setUTCMinutes(12, 0, 0);
    const torontoHour = Number(
      new Intl.DateTimeFormat("en-CA", {
        timeZone: "America/Toronto",
        hour: "2-digit",
        hour12: false,
      }).format(candidate)
    );
    if (!preferredHoursToronto.includes(torontoHour)) continue;
    const t = candidate.getTime();
    if (occupiedMs.every((occ) => Math.abs(occ - t) >= minGapMs)) {
      return candidate.toISOString();
    }
  }
  return "next-free-slot";
}

export async function listScheduledTimes(socialSetId = DEFAULT_SOCIAL_SET) {
  const scheduled = await listDrafts({ status: "scheduled", socialSetId });
  return scheduled
    .map((d) => new Date(d.scheduled_date || 0).getTime())
    .filter((t) => Number.isFinite(t) && t > 0)
    .sort((a, b) => a - b);
}

/**
 * Pick a UTC ISO slot on `date` near `hourToronto` (`:12`) that respects `minGapHours`
 * away from every timestamp in `scheduledMs`, shifting within +-2h in [7..22] Toronto.
 */
export function pickPlanSlot({
  date,
  hourToronto,
  minGapHours = 2,
  scheduledMs = [],
  now = new Date(),
} = {}) {
  const minGapMs = minGapHours * 3600 * 1000;
  const minFutureMs = now.getTime() + 10 * 60 * 1000;
  for (const offset of [0, 1, -1, 2, -2]) {
    const h = Number(hourToronto) + offset;
    if (h < 7 || h > 22) continue;
    const hh = String(h).padStart(2, "0");
    const slot = zonedToUtc(date, `${hh}:12`);
    const t = slot.getTime();
    if (!Number.isFinite(t) || t <= minFutureMs) continue;
    if (scheduledMs.every((occ) => Math.abs(occ - t) >= minGapMs)) {
      return slot.toISOString();
    }
  }
  return null;
}

export async function ensureTag(tagName, socialSetId = DEFAULT_SOCIAL_SET) {
  const existing = await apiJson("GET", `/social-sets/${socialSetId}/tags?limit=50`);
  if (existing.results?.some((t) => t.slug === tagName || t.name === tagName)) return tagName;
  await apiJson("POST", `/social-sets/${socialSetId}/tags`, { name: tagName });
  return tagName;
}

export async function createScheduledPost({
  xPosts,
  substackNote = null,
  mediaIds = [],
  substackMediaIds = mediaIds.slice(0, 1),
  quotePostUrl = null,
  replyToUrl = null,
  title = null,
  tags = [],
  publishAt = "next-free-slot",
  socialSetId = DEFAULT_SOCIAL_SET,
}) {
  const xArray = xPosts.map((text, idx) => {
    const entry = { text };
    if (idx === 0 && mediaIds.length > 0) entry.media_ids = mediaIds;
    if (idx === 0 && quotePostUrl) entry.quote_post_url = quotePostUrl;
    return entry;
  });

  const platforms = {
    x: {
      enabled: true,
      posts: xArray,
      ...(replyToUrl ? { settings: { reply_to_url: replyToUrl } } : {}),
    },
  };

  if (substackNote) {
    platforms.substack = {
      enabled: true,
      posts: [{ text: substackNote, ...(substackMediaIds.length > 0 ? { media_ids: substackMediaIds.slice(0, 1) } : {}) }],
    };
  }

  for (const tag of tags) await ensureTag(tag, socialSetId);

  return apiJson("POST", `/social-sets/${socialSetId}/drafts`, {
    platforms,
    ...(title ? { draft_title: title } : {}),
    ...(tags.length ? { tags } : {}),
    publish_at: publishAt,
  });
}

export async function createScheduledXArticle({
  markdown,
  coverMediaId = null,
  title = null,
  tags = [],
  publishAt = "next-free-slot",
  socialSetId = DEFAULT_SOCIAL_SET,
}) {
  for (const tag of tags) await ensureTag(tag, socialSetId);
  return apiJson("POST", `/social-sets/${socialSetId}/drafts`, {
    platforms: {
      x_article: {
        content_markdown: markdown,
        ...(coverMediaId ? { cover_media_id: coverMediaId } : {}),
      },
    },
    ...(title ? { draft_title: title } : {}),
    ...(tags.length ? { tags } : {}),
    publish_at: publishAt,
  });
}
