#!/usr/bin/env node
/**
 * Autonomous X Reply-Back Engine (`engage.mjs`).
 * Reads recent mentions & replies on @0xadityaa's published tweets, filters spam/bots,
 * likes pure gratitude acknowledgements, and answers real questions or pushback
 * using Aditya's casual, sharp reply voice + verified local evidence.
 *
 * Usage:
 *   node scripts/factory/engage.mjs [--dry-run]
 * Env:
 *   ENGAGE_STUB_X=1   use sample mention fixtures instead of calling X (offline check)
 */
import fs from "node:fs";
import path from "node:path";
import { validateSocialPayload } from "../check-social.mjs";
import { parseJsonBlock, runCliPrompt } from "./cli-llm.mjs";
import { HARD_CEILINGS, readTodayPlan, torontoDate } from "./daily-plan.mjs";
import { buildEvidenceIndex, findRelevantEvidence } from "./evidence-index.mjs";
import { REPLY_VOICE_EXAMPLES, REPLY_VOICE_RULES } from "./reply-voice.mjs";
import { createXClient, checkSafetyBudget } from "./x-client.mjs";

const LEDGER_PATH = path.join(process.cwd(), "content", "analytics", "ledger.json");
const WEIGHTS_PATH = path.join(process.cwd(), "content", "analytics", "strategy-weights.json");
const OWN_HANDLE = "0xadityaa";
const MAX_AGE_MS = 72 * 3600_000;
const REPLY_GAP_MS = 65_000;
const SPAM_RX = /\b(airdrop|giveaway|dm me|whatsapp|telegram|crypto|solana|follow back|check my bio|100x)\b|0x[a-f0-9]{24}/i;
const ACK_TOKEN_RX = /\b(thanks|thank you|thx|ty|appreciate it|appreciate this|appreciate|bookmarked|bookmark|saved this|saved|great read|good read|great post|good point|helpful|super helpful|noted|cheers|nice|awesome|solid|agree|agreed|true)\b/gi;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function readJson(p, fallback) {
  if (!fs.existsSync(p)) return fallback;
  return JSON.parse(fs.readFileSync(p, "utf8"));
}

function writeJson(p, data) {
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, JSON.stringify(data, null, 2) + "\n");
}

function isOnlyLinks(text) {
  const stripped = String(text || "")
    .replace(/@\w+/g, "")
    .replace(/https?:\/\/\S+/gi, "")
    .trim();
  return stripped.length < 4;
}

function isPureAck(text) {
  const raw = String(text || "");
  if (raw.includes("?")) return false;
  const trimmed = raw.replace(/@\w+/g, "").trim();
  if (!trimmed || trimmed.length > 70) return false;
  const leftover = trimmed.replace(ACK_TOKEN_RX, "").replace(/[,.;:!?\-\s]+/g, "");
  return leftover.length === 0;
}

function extractMentionsFromRest(payload) {
  const tweets = payload?.globalObjects?.tweets || {};
  const users = payload?.globalObjects?.users || {};
  const out = [];
  for (const t of Object.values(tweets)) {
    const u = users[t.user_id_str] || {};
    const author = u.screen_name || "";
    const text = t.full_text || t.text || "";
    if (!t.id_str || !author) continue;
    out.push({
      id: String(t.id_str),
      conversation_id: String(t.conversation_id_str || t.id_str),
      in_reply_to_id: t.in_reply_to_status_id_str || null,
      author,
      followers: Number(u.followers_count ?? 0),
      text,
      created_at: t.created_at || "",
      source: "mentions",
    });
  }
  return out;
}

function extractRepliesFromThread(payload) {
  const instr = payload?.data?.threaded_conversation_with_injections_v2?.instructions || [];
  const out = [];
  for (const ins of instr) {
    for (const entry of ins.entries || []) {
      const eid = entry.entryId || "";
      if (!eid.startsWith("conversationthread")) continue;
      for (const it of entry.content?.items || []) {
        const res = it.item?.itemContent?.tweet_results?.result;
        const lg = res?.legacy;
        const userCore = res?.core?.user_results?.result?.core;
        const userLegacy = res?.core?.user_results?.result?.legacy;
        const author = userCore?.screen_name || userLegacy?.screen_name || "";
        if (!lg?.id_str || !author) continue;
        out.push({
          id: String(lg.id_str),
          conversation_id: String(lg.conversation_id_str || lg.id_str),
          in_reply_to_id: lg.in_reply_to_status_id_str || null,
          author,
          followers: Number(userLegacy?.followers_count ?? 0),
          text: lg.full_text || "",
          created_at: lg.created_at || "",
          source: "thread",
        });
      }
    }
  }
  return out;
}

function buildEngagePrompt(item, evidence) {
  return `You are Aditya (@0xadityaa), answering someone who replied to or mentioned you on X.
Incoming message from @${item.author} (${item.followers} followers):
"${item.text}"

Verified facts from your published benchmarks (cite a number ONLY if it directly answers their point, never plug URLs or say "my post/blog"):
${JSON.stringify(evidence, null, 2)}

${REPLY_VOICE_RULES}
- Directly answer their question, concede a fair point, or push back sharply with a concrete condition or number.
- If there is nothing useful or technical to respond to, return {"skip": true}.

${REPLY_VOICE_EXAMPLES}

Return ONLY JSON: {"reply": "text"} or {"skip": true}`;
}

async function collectCandidates({ x, ledger, now }) {
  if (process.env.ENGAGE_STUB_X === "1") {
    return {
      warning: null,
      candidates: [
        {
          id: "9990001",
          conversation_id: "9990000",
          author: "testdev",
          followers: 420,
          text: "@0xadityaa Does the 24k MCP token tax hold if you only connect 2 servers?",
          created_at: now.toISOString(),
          source: "stub",
        },
        {
          id: "9990002",
          conversation_id: "9990000",
          author: "reader2",
          followers: 150,
          text: "@0xadityaa bookmarked, thanks!",
          created_at: now.toISOString(),
          source: "stub",
        },
      ],
    };
  }

  const raw = [];
  let warning = null;
  try {
    const mentions = await x.getMentions(25);
    raw.push(...extractMentionsFromRest(mentions));
  } catch (err) {
    warning = `getMentions failed: ${String(err.message).split("\n")[0]}`;
  }

  const cutoffMs = now.getTime() - MAX_AGE_MS;
  const ownRecentIds = (ledger.items || [])
    .filter((i) => i.tweet_id && (i.kind === "post" || i.kind === "quote" || i.kind === "reply") && new Date(i.created_at).getTime() >= cutoffMs)
    .slice(-3)
    .map((i) => String(i.tweet_id));

  for (const tid of ownRecentIds) {
    try {
      await sleep(1800);
      const thread = await x.getTweet(tid);
      raw.push(...extractRepliesFromThread(thread));
    } catch (err) {
      warning = warning || `getTweet(${tid}) failed: ${String(err.message).split("\n")[0]}`;
    }
  }

  return { warning, candidates: raw };
}

async function main() {
  const dryRun = process.argv.includes("--dry-run");
  const now = new Date();
  const today = torontoDate(now);

  const plan = readTodayPlan(now);
  const weights = readJson(WEIGHTS_PATH, { safety_caps: {} });
  const ledger = readJson(LEDGER_PATH, { account: { followers: 33 }, items: [] });
  const evidenceIndex = buildEvidenceIndex();

  const maxDaily = Math.min(
    plan.reply_back_budget ?? HARD_CEILINGS.reply_backs_per_day,
    weights.safety_caps?.max_reply_backs_per_day ?? HARD_CEILINGS.reply_backs_per_day,
    HARD_CEILINGS.reply_backs_per_day
  );
  const caps = { ...(weights.safety_caps || {}), max_reply_backs_per_day: maxDaily };

  const x = process.env.ENGAGE_STUB_X === "1" ? null : createXClient();
  const { warning, candidates } = await collectCandidates({ x, ledger, now });

  const actedIds = new Set(
    (ledger.items || [])
      .filter((i) => i.target_tweet_id && (i.kind === "reply_back" || i.kind === "like_ack"))
      .map((i) => String(i.target_tweet_id))
  );

  const convoCountsToday = {};
  for (const i of ledger.items || []) {
    if (i.kind === "reply_back" && i.conversation_id && torontoDate(new Date(i.created_at)) === today) {
      convoCountsToday[i.conversation_id] = (convoCountsToday[i.conversation_id] || 0) + 1;
    }
  }

  const cutoffMs = now.getTime() - MAX_AGE_MS;
  const deduped = [...new Map(candidates.map((c) => [c.id, c])).values()];
  const filtered = deduped.filter((c) => {
    if (!c.id || !c.author) return false;
    if (c.author.toLowerCase() === OWN_HANDLE) return false;
    if (actedIds.has(c.id)) return false;
    if (c.text.startsWith("RT @")) return false;
    if (c.followers <= 0) return false;
    if (isOnlyLinks(c.text) || SPAM_RX.test(c.text)) return false;
    const ts = Date.parse(c.created_at);
    if (Number.isFinite(ts) && ts < cutoffMs) return false;
    return true;
  });

  const actions = [];
  let sentCount = 0;

  for (const c of filtered) {
    if (isPureAck(c.text)) {
      if (dryRun) {
        actions.push({ id: c.id, author: c.author, text: c.text, action: "would_like" });
        continue;
      }
      if (x) {
        await sleep(3000);
        try {
          await x.like(c.id);
          ledger.items.push({
            id: `like:${c.id}`,
            kind: "like_ack",
            target_tweet_id: c.id,
            target_author: c.author,
            conversation_id: c.conversation_id,
            created_at: new Date().toISOString(),
          });
          actions.push({ id: c.id, author: c.author, action: "liked" });
        } catch (err) {
          console.warn(`like failed (${c.id}): ${err.message}`);
        }
      }
      continue;
    }

    if (sentCount >= HARD_CEILINGS.reply_backs_per_run) continue;
    if ((convoCountsToday[c.conversation_id] || 0) >= HARD_CEILINGS.reply_backs_per_conversation_per_day) continue;
    const budget = checkSafetyBudget({ actionKind: "reply_back", targetAuthor: c.author, targetTweetId: c.id, ledger, caps });
    if (!budget.allowed) continue;

    const evidence = findRelevantEvidence(c.text, evidenceIndex, 2);
    let replyJson;
    try {
      replyJson = parseJsonBlock(runCliPrompt("claude", buildEngagePrompt(c, evidence)));
    } catch (err) {
      actions.push({ id: c.id, author: c.author, text: c.text, action: "llm_error", error: String(err.message).split("\n")[0] });
      continue;
    }

    if (!replyJson || replyJson.skip || !replyJson.reply) {
      actions.push({ id: c.id, author: c.author, text: c.text, action: "skipped_by_model" });
      continue;
    }

    const errs = validateSocialPayload({ kind: "reply", posts: [replyJson.reply] });
    if (errs.length > 0) {
      actions.push({ id: c.id, author: c.author, text: c.text, action: "rejected_by_linter", errors: errs });
      continue;
    }

    if (dryRun) {
      actions.push({ id: c.id, author: c.author, text: c.text, action: "would_reply_back", draft: replyJson.reply });
      sentCount++;
      convoCountsToday[c.conversation_id] = (convoCountsToday[c.conversation_id] || 0) + 1;
      continue;
    }

    if (x) {
      if (sentCount > 0) await sleep(REPLY_GAP_MS);
      const postedId = await x.reply(String(c.id), replyJson.reply);
      const tid = String(postedId);
      ledger.items.push({
        id: `reply_back:${tid}`,
        kind: "reply_back",
        format: "reply",
        tweet_id: tid,
        url: `https://x.com/${OWN_HANDLE}/status/${tid}`,
        target_tweet_id: c.id,
        target_author: c.author,
        conversation_id: c.conversation_id,
        focus_slug: plan.focus?.slug || null,
        plan_date: today,
        created_at: new Date().toISOString(),
      });
      sentCount++;
      convoCountsToday[c.conversation_id] = (convoCountsToday[c.conversation_id] || 0) + 1;
      actions.push({ id: c.id, author: c.author, action: "replied_back", tweet_id: tid });
    }
  }

  if (!dryRun) {
    ledger.updatedAt = new Date().toISOString();
    writeJson(LEDGER_PATH, ledger);
  }

  console.log(
    JSON.stringify(
      {
        dryRun,
        today,
        maxReplyBacksPerDay: maxDaily,
        warning,
        scannedRaw: candidates.length,
        filtered: filtered.length,
        actions,
      },
      null,
      2
    )
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
