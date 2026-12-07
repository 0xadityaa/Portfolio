#!/usr/bin/env node
/**
 * Substack reply watch (read + draft only).
 *
 * Substack has no official write API: posting, Notes, and comment replies all
 * require a signed-in browser session, which CI cannot and should not hold.
 * This script uses only public, unauthenticated endpoints: the reader profile
 * feed lists Aditya's recent Notes, and each Note page's embedded preload data
 * carries its comment counts. When a thread has unanswered replies, it drafts
 * a tone reply into the ledger (kind `substack_reply_draft`) for the morning
 * approval queue; posting stays a manual one-click paste on the Note URL.
 * The next sweep re-checks on-site state, so handled threads leave the queue.
 *
 * Usage:
 *   node scripts/factory/substack-watch.mjs [--dry-run]
 * Env:
 *   SUBSTACK_STUB=1          use fixture threads instead of the network
 *   SUBSTACK_USER_ID=...      override the profile id (default 174709555)
 *   SUBSTACK_HANDLE=...       override the handle (default 0xadityaa)
 */
import fs from "node:fs";
import path from "node:path";
import { checkProseText } from "../check-social.mjs";
import { parseJsonBlock, runCliPrompt } from "./cli-llm.mjs";
import { torontoDate } from "./daily-plan.mjs";
import { buildEvidenceIndex, findRelevantEvidence } from "./evidence-index.mjs";
import { REPLY_VOICE_EXAMPLES, REPLY_VOICE_RULES } from "./reply-voice.mjs";

const LEDGER_PATH = path.join(process.cwd(), "content", "analytics", "ledger.json");
const SELF_ID = Number(process.env.SUBSTACK_USER_ID || 174709555);
const HANDLE = process.env.SUBSTACK_HANDLE || "0xadityaa";
const MAX_NOTE_AGE_DAYS = 14;
const MAX_DRAFTS_PER_RUN = 6;
const MAX_REPLY_CHARS = 800;
const SPAM_RX = /\b(airdrop|giveaway|dm me|whatsapp|telegram|crypto|solana|follow back|check my bio|100x)\b/i;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function readJson(p, fallback) {
  if (!fs.existsSync(p)) return fallback;
  return JSON.parse(fs.readFileSync(p, "utf8"));
}

function writeJson(p, data) {
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, JSON.stringify(data, null, 2) + "\n");
}

async function getJson(url) {
  const res = await fetch(url, { headers: { "user-agent": "portfolio-factory/1.0" } });
  if (!res.ok) throw new Error(`GET ${url} failed (${res.status})`);
  return res.json();
}

async function getHtml(url) {
  const res = await fetch(url, { headers: { "user-agent": "portfolio-factory/1.0" } });
  if (!res.ok) throw new Error(`GET ${url} failed (${res.status})`);
  return res.text();
}

function stubThreads() {
  const now = new Date().toISOString();
  return [
    {
      note_url: `https://substack.com/@${HANDLE}/note/c-999001`,
      note_id: "c-999001",
      comments: [
        { id: 7001, author: "stubreader", user_id: 424242, created_at: now, text: "How does the 5-minute cache window interact with bursty traffic?" },
      ],
    },
  ];
}

/** Embedded preload JSON always carries per-item comment counts. */
function preloadCounts(html) {
  const m = html.match(/<script type="application\/json" id="preloads-json">(.*?)<\/script>/s);
  if (!m) return null;
  try {
    const flat = m[1];
    const cc = flat.match(/"comment_count":(\d+)/);
    const child = flat.match(/"child_comment_count":(\d+)/);
    return { comment_count: cc ? Number(cc[1]) : 0, child_comment_count: child ? Number(child[1]) : 0 };
  } catch {
    return null;
  }
}

/**
 * Best-effort comment extraction from embedded JSON blobs: objects carrying
 * a body plus a user id. Shape varies; anything unparseable is skipped and
 * the thread is flagged for manual review instead of drafted.
 */
function extractComments(html) {
  const out = [];
  const seen = new Set();
  const re = /\{[^{}]*"body"\s*:\s*"((?:[^"\\]|\\.)*)"[^{}]*\}/g;
  let m;
  while ((m = re.exec(html)) !== null) {
    const obj = m[0];
    const idM = obj.match(/"id"\s*:\s*(\d+)/);
    const userM = obj.match(/"user_id"\s*:\s*(\d+)/);
    const parentM = obj.match(/"parent_comment_id"\s*:\s*(null|\d+)/);
    const dateM = obj.match(/"created_at"\s*:\s*"([^"]+)"/) || obj.match(/"date"\s*:\s*"([^"]+)"/);
    if (!idM || !userM) continue;
    const id = Number(idM[1]);
    if (seen.has(id)) continue;
    seen.add(id);
    let text = m[1];
    try {
      text = JSON.parse(`"${m[1]}"`);
    } catch {
      continue;
    }
    out.push({
      id,
      user_id: Number(userM[1]),
      parent_comment_id: parentM && parentM[1] !== "null" ? Number(parentM[1]) : null,
      created_at: dateM ? dateM[1] : null,
      text: String(text).replace(/\s+/g, " ").trim(),
    });
  }
  return out.filter((c) => c.text.length > 0);
}

function buildSubstackPrompt(item, evidence) {
  return `You are Aditya (@${HANDLE}), answering a reply on your Substack Note.
Comment by ${item.author}: "${item.text}"

Verified facts from your published benchmarks (cite a number ONLY if it directly answers their point):
${JSON.stringify(evidence, null, 2)}

${REPLY_VOICE_RULES}
- Substack allows a longer reply than X: up to a few short paragraphs (${MAX_REPLY_CHARS} chars max). Still no wind-up, no plugs.
- Directly answer their question, concede a fair point, or push back with a concrete condition or number.
- If there is nothing useful or technical to respond to, return {"skip": true}.

${REPLY_VOICE_EXAMPLES}

Return ONLY JSON: {"reply": "text"} or {"skip": true}`;
}

async function main() {
  const dryRun = process.argv.includes("--dry-run");
  const now = new Date();
  const today = torontoDate(now);
  const stub = process.env.SUBSTACK_STUB === "1";

  const ledger = readJson(LEDGER_PATH, { account: {}, items: [] });
  ledger.items = ledger.items || [];
  const evidenceIndex = buildEvidenceIndex();
  const alreadyDrafted = new Set(
    ledger.items
      .filter((i) => i.kind === "substack_reply_draft")
      .map((i) => String(i.target_comment_id))
  );
  const alreadyFlagged = new Set(
    ledger.items.filter((i) => i.kind === "substack_thread").map((i) => String(i.note_id))
  );

  const warnings = [];
  const threads = [];
  if (stub) {
    threads.push(...stubThreads());
  } else {
    let feed;
    try {
      feed = await getJson(`https://substack.com/api/v1/reader/feed/profile/${SELF_ID}?limit=10`);
    } catch (err) {
      warnings.push(`feed: ${String(err.message).split("\n")[0]}`);
    }
    const notes = (feed?.items || []).filter((it) => {
      if (!String(it.entity_key || "").startsWith("c-")) return false;
      const ts = Date.parse(it?.context?.timestamp);
      if (Number.isFinite(ts) && now.getTime() - ts > MAX_NOTE_AGE_DAYS * 86_400_000) return false;
      const users = it?.context?.users || [];
      return users.some((u) => Number(u.id) === SELF_ID || u.handle === HANDLE);
    });
    for (const n of notes.slice(0, 6)) {
      const noteId = String(n.entity_key);
      const noteUrl = `https://substack.com/@${HANDLE}/note/${noteId}`;
      try {
        await sleep(600);
        const html = await getHtml(noteUrl);
        const counts = preloadCounts(html);
        if (!counts || counts.comment_count + counts.child_comment_count === 0) continue;
        const comments = extractComments(html).filter((c) => c.user_id !== SELF_ID);
        threads.push({ note_url: noteUrl, note_id: noteId, comments, counts });
      } catch (err) {
        warnings.push(`${noteId}: ${String(err.message).split("\n")[0]}`);
      }
    }
  }

  const actions = [];
  let drafted = 0;
  for (const t of threads) {
    if ((t.comments || []).length === 0) {
      // Replies exist but text is not extractable without a session: flag once.
      if (!dryRun && !alreadyFlagged.has(t.note_id)) {
        ledger.items.push({
          id: `substack-thread:${t.note_id}`,
          kind: "substack_thread",
          note_url: t.note_url,
          note_id: t.note_id,
          plan_date: today,
          created_at: now.toISOString(),
          note: "Replies detected but text needs a signed-in read; review manually.",
        });
      }
      actions.push({ note: t.note_id, action: "flagged_for_manual_review", url: t.note_url });
      continue;
    }
    for (const c of t.comments.slice(0, MAX_DRAFTS_PER_RUN - drafted)) {
      if (drafted >= MAX_DRAFTS_PER_RUN) break;
      const key = String(c.id);
      if (alreadyDrafted.has(key) || SPAM_RX.test(c.text) || c.text.length < 20) continue;
      const evidence = findRelevantEvidence(c.text, evidenceIndex, 2);
      let replyJson;
      try {
        replyJson = parseJsonBlock(
          runCliPrompt("claude", buildSubstackPrompt({ ...c, author: `user-${c.user_id}` }, evidence))
        );
      } catch (err) {
        actions.push({ comment: c.id, action: "llm_error", error: String(err.message).split("\n")[0] });
        continue;
      }
      if (!replyJson || replyJson.skip || !replyJson.reply) {
        actions.push({ comment: c.id, action: "skipped_by_model" });
        continue;
      }
      const text = String(replyJson.reply).trim();
      const errs = [];
      if (text.length > MAX_REPLY_CHARS) errs.push(`reply: ${text.length} chars; keep under ${MAX_REPLY_CHARS}`);
      checkProseText(text, "reply", errs);
      if (errs.length > 0) {
        actions.push({ comment: c.id, action: "rejected_by_linter", errors: errs });
        continue;
      }
      if (dryRun) {
        actions.push({ comment: c.id, action: "would_draft", draft: text, url: t.note_url });
      } else {
        ledger.items.push({
          id: `substack-draft:${c.id}`,
          kind: "substack_reply_draft",
          text,
          target_comment_id: key,
          target_author: `user-${c.user_id}`,
          note_url: t.note_url,
          plan_date: today,
          created_at: now.toISOString(),
          needs_approval: true,
        });
        drafted++;
        actions.push({ comment: c.id, action: "drafted", url: t.note_url });
      }
    }
  }

  if (!dryRun) {
    ledger.updatedAt = now.toISOString();
    writeJson(LEDGER_PATH, ledger);
  }
  console.log(JSON.stringify({ dryRun, today, threads: threads.length, drafted, warnings, actions }, null, 2));
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
