#!/usr/bin/env node
/**
 * dev.to reply sweep (read + draft only).
 *
 * dev.to's key API is read-only for comments: POST /api/comments returns 404
 * for normal accounts, so nothing here can post. This script detects unanswered
 * comments on Aditya's articles and drafts tone replies into the ledger
 * (kind `devto_reply_draft`) for the morning approval queue. Posting is a
 * manual one-click paste on the comment URL; the next sweep re-checks on-site
 * state, so pasted replies leave the queue automatically.
 *
 * Usage:
 *   node scripts/factory/engage-devto.mjs [--dry-run]
 * Env:
 *   DEVTO_STUB=1   use fixture comments instead of the network (offline check)
 */
import fs from "node:fs";
import path from "node:path";
import matter from "gray-matter";
import { checkProseText } from "../check-social.mjs";
import { parseJsonBlock, runCliPrompt } from "./cli-llm.mjs";
import { torontoDate } from "./daily-plan.mjs";
import { buildEvidenceIndex, findRelevantEvidence } from "./evidence-index.mjs";
import { REPLY_VOICE_EXAMPLES, REPLY_VOICE_RULES } from "./reply-voice.mjs";

const LEDGER_PATH = path.join(process.cwd(), "content", "analytics", "ledger.json");
const BLOG_DIR = path.join(process.cwd(), "content", "blog");
const OWN_USERNAME = "0xadityaa";
const DEVTO_API = "https://dev.to/api";
const MAX_COMMENT_AGE_DAYS = 7;
const MAX_DRAFTS_PER_RUN = 6;
const MAX_REPLY_CHARS = 1200;
const SPAM_RX = /\b(airdrop|giveaway|dm me|whatsapp|telegram|crypto|solana|follow back|check my bio|100x)\b|0x[a-f0-9]{24}/i;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function readJson(p, fallback) {
  if (!fs.existsSync(p)) return fallback;
  return JSON.parse(fs.readFileSync(p, "utf8"));
}

function writeJson(p, data) {
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, JSON.stringify(data, null, 2) + "\n");
}

function stripHtml(html) {
  return String(html || "")
    .replace(/<[^>]+>/g, " ")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ")
    .trim();
}

function devtoSlug(url) {
  const m = String(url || "").match(/^https?:\/\/dev\.to\/[^/]+\/(.+?)\/?$/);
  return m ? m[1] : null;
}

async function apiJson(url) {
  const res = await fetch(url, { headers: { "user-agent": "portfolio-factory/1.0" } });
  if (!res.ok) throw new Error(`dev.to GET ${url} failed (${res.status})`);
  return res.json();
}

function stubComments() {
  const now = new Date().toISOString();
  return [
    {
      article: { url: "https://dev.to/0xadityaa/stub-post-abc1", title: "Stub post" },
      id_code: "stub1",
      created_at: now,
      author: "stubreader",
      text: "Does the 24k token figure include tool result payloads, or just the schemas?",
    },
    {
      article: { url: "https://dev.to/0xadityaa/stub-post-abc1", title: "Stub post" },
      id_code: "stub2",
      created_at: now,
      author: "thanksfan",
      text: "Thanks, bookmarked!",
    },
  ];
}

function repliedByMe(comment) {
  for (const child of comment.children || []) {
    if (child?.user?.username?.toLowerCase() === OWN_USERNAME) return true;
    if (repliedByMe(child)) return true;
  }
  return false;
}

function* unansweredLeaves(comment) {
  const kids = comment.children || [];
  if (kids.length === 0) {
    if (comment?.user?.username?.toLowerCase() !== OWN_USERNAME) yield comment;
    return;
  }
  if (repliedByMe(comment)) return; // I already answered somewhere in this subtree
  for (const k of kids) yield* unansweredLeaves(k);
}

function isSubstantive(text) {
  const t = String(text || "").trim();
  if (t.length < 20) return false;
  if (/\b(thanks|thank you|thx|great post|nice post|bookmarked|helpful)\b/i.test(t) && !/\?/.test(t) && t.length < 80) return false;
  return true;
}

function buildDevtoPrompt(item, evidence) {
  return `You are Aditya (@0xadityaa), answering a comment on your dev.to article "${item.article.title}".
Comment by @${item.author}: "${item.text}"

Verified facts from your published benchmarks (cite a number ONLY if it directly answers their point):
${JSON.stringify(evidence, null, 2)}

${REPLY_VOICE_RULES}
- dev.to allows a longer reply than X: up to a few short paragraphs (${MAX_REPLY_CHARS} chars max), markdown (code, short lists) welcome. Still no wind-up, no plugs for your other posts.
- Directly answer their question, concede a fair point, or push back with a concrete condition or number.
- If there is nothing useful or technical to respond to, return {"skip": true}.

${REPLY_VOICE_EXAMPLES}

Return ONLY JSON: {"reply": "text"} or {"skip": true}`;
}

async function main() {
  const dryRun = process.argv.includes("--dry-run");
  const now = new Date();
  const today = torontoDate(now);
  const stub = process.env.DEVTO_STUB === "1";

  const ledger = readJson(LEDGER_PATH, { account: {}, items: [] });
  ledger.items = ledger.items || [];
  const evidenceIndex = buildEvidenceIndex();
  const alreadyDrafted = new Set(
    ledger.items.filter((i) => i.kind === "devto_reply_draft").map((i) => String(i.target_comment_id))
  );

  const warnings = [];
  let leaves = [];
  if (stub) {
    leaves = stubComments();
  } else {
    const posts = [];
    for (const f of fs.readdirSync(BLOG_DIR)) {
      if (!f.endsWith(".md")) continue;
      const { data } = matter(fs.readFileSync(path.join(BLOG_DIR, f), "utf8"));
      if (data.draft === true || !data.devto_url) continue;
      posts.push({ slug: f.replace(/\.md$/, ""), devto_url: String(data.devto_url), publishedAt: String(data.publishedAt || "") });
    }
    posts.sort((a, b) => b.publishedAt.localeCompare(a.publishedAt));
    for (const p of posts.slice(0, 8)) {
      const slug = devtoSlug(p.devto_url);
      if (!slug) continue;
      try {
        await sleep(1000); // dev.to rate-limits bursts; pace the sweep
        const article = await apiJson(`${DEVTO_API}/articles/${OWN_USERNAME}/${slug}`);
        await sleep(1000);
        const tree = await apiJson(`${DEVTO_API}/comments?a_id=${article.id}`);
        for (const top of tree || []) {
          for (const leaf of unansweredLeaves(top)) {
            const created = Date.parse(leaf.created_at);
            if (Number.isFinite(created) && now.getTime() - created > MAX_COMMENT_AGE_DAYS * 86_400_000) continue;
            leaves.push({
              article: { url: p.devto_url, title: article.title || p.slug },
              id_code: String(leaf.id_code || leaf.id),
              comment_id: leaf.id,
              created_at: leaf.created_at,
              author: leaf?.user?.username || "unknown",
              text: stripHtml(leaf.body_html || leaf.body_markdown),
            });
          }
        }
      } catch (err) {
        warnings.push(`${p.slug}: ${String(err.message).split("\n")[0]}`);
      }
    }
  }

  const candidates = leaves.filter(
    (l) =>
      l.author.toLowerCase() !== OWN_USERNAME &&
      !alreadyDrafted.has(String(l.id_code)) &&
      !alreadyDrafted.has(String(l.comment_id)) &&
      !SPAM_RX.test(l.text) &&
      isSubstantive(l.text)
  );

  const actions = [];
  let drafted = 0;
  for (const c of candidates.slice(0, MAX_DRAFTS_PER_RUN)) {
    const evidence = findRelevantEvidence(c.text, evidenceIndex, 2);
    let replyJson;
    try {
      replyJson = parseJsonBlock(runCliPrompt("claude", buildDevtoPrompt(c, evidence)));
    } catch (err) {
      actions.push({ comment: c.id_code, action: "llm_error", error: String(err.message).split("\n")[0] });
      continue;
    }
    if (!replyJson || replyJson.skip || !replyJson.reply) {
      actions.push({ comment: c.id_code, action: "skipped_by_model" });
      continue;
    }
    const text = String(replyJson.reply).trim();
    const errs = [];
    if (text.length > MAX_REPLY_CHARS) errs.push(`reply: ${text.length} chars; keep under ${MAX_REPLY_CHARS}`);
    checkProseText(text, "reply", errs);
    if (errs.length > 0) {
      actions.push({ comment: c.id_code, action: "rejected_by_linter", errors: errs });
      continue;
    }
    const commentUrl = `${c.article.url}#comment-${c.id_code}`;
    if (dryRun) {
      actions.push({ comment: c.id_code, author: c.author, action: "would_draft", draft: text, url: commentUrl });
    } else {
      ledger.items.push({
        id: `devto-draft:${c.id_code}`,
        kind: "devto_reply_draft",
        text,
        target_comment_id: String(c.comment_id ?? c.id_code),
        target_comment_code: String(c.id_code),
        target_author: c.author,
        article_url: c.article.url,
        comment_url: commentUrl,
        plan_date: today,
        created_at: now.toISOString(),
        needs_approval: true,
      });
      drafted++;
      actions.push({ comment: c.id_code, author: c.author, action: "drafted", url: commentUrl });
    }
  }

  if (!dryRun) {
    ledger.updatedAt = now.toISOString();
    writeJson(LEDGER_PATH, ledger);
  }
  console.log(JSON.stringify({ dryRun, today, scannedLeaves: leaves.length, candidates: candidates.length, drafted, warnings, actions }, null, 2));
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
