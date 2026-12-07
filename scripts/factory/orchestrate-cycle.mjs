#!/usr/bin/env node
/**
 * Multi-Provider Serverless Content Factory Orchestrator.
 * Stages:
 *   1. Radar (X/Grok + HN + ArXiv -> verified evidence match)
 *   2. Claude Pro (`claude -p`): research & verified numerical brief
 *   3. Gemini Pro (`gemini -p` with Claude fallback): packaging, copy, PNG card spec
 *   4. OpenCode Go / Linter + Publisher: `social:check`, Typefully upload/schedule, paced replies
 *
 * Usage:
 *   node scripts/factory/orchestrate-cycle.mjs --mode pulse|daily|pillar [--dry-run]
 */
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { validateSocialPayload } from "../check-social.mjs";
import { buildEvidenceIndex } from "./evidence-index.mjs";
import { runRadar } from "./radar.mjs";
import { buildDataCardSvg, renderSvgToPng } from "./render-card-png.mjs";
import {
  createScheduledPost,
  createScheduledXArticle,
  nextOptimalSlot,
  uploadMedia,
} from "./typefully-client.mjs";
import { createXClient, checkSafetyBudget, sendReplySafe } from "./x-client.mjs";

const LEDGER_PATH = path.join(process.cwd(), "content", "analytics", "ledger.json");
const WEIGHTS_PATH = path.join(process.cwd(), "content", "analytics", "strategy-weights.json");
const SEEN_PATH = path.join(process.cwd(), "content", "analytics", "seen-trends.json");
const OUTLIERS_PATH = path.join(process.cwd(), "content", "analytics", "outlier-queue.json");
const SUBSTACK_DIR = path.join(process.cwd(), "content", "substack");

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function readJson(p, fallback) {
  if (!fs.existsSync(p)) return fallback;
  return JSON.parse(fs.readFileSync(p, "utf8"));
}

function writeJson(p, data) {
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, JSON.stringify(data, null, 2) + "\n");
}

function parseJsonBlock(rawText) {
  const txt = String(rawText || "").trim();
  const fenced = txt.match(/```json\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1].trim() : txt;
  const firstBrace = candidate.indexOf("{");
  const lastBrace = candidate.lastIndexOf("}");
  if (firstBrace < 0 || lastBrace <= firstBrace) {
    throw new Error("Model output did not contain valid JSON");
  }
  return JSON.parse(candidate.slice(firstBrace, lastBrace + 1));
}

function runCliPrompt(provider, prompt) {
  if (provider === "claude") {
    return execFileSync("claude", ["-p", prompt], {
      encoding: "utf8",
      maxBuffer: 4 * 1024 * 1024,
      timeout: 180_000,
    });
  }
  if (provider === "gemini") {
    try {
      return execFileSync("gemini", ["--skip-trust", "-p", prompt], {
        encoding: "utf8",
        maxBuffer: 4 * 1024 * 1024,
        timeout: 180_000,
      });
    } catch {
      return execFileSync("claude", ["-p", prompt], {
        encoding: "utf8",
        maxBuffer: 4 * 1024 * 1024,
        timeout: 180_000,
      });
    }
  }
  if (provider === "opencode") {
    try {
      return execFileSync("opencode", ["run", prompt], {
        encoding: "utf8",
        maxBuffer: 4 * 1024 * 1024,
        timeout: 180_000,
      });
    } catch {
      return execFileSync("claude", ["-p", prompt], {
        encoding: "utf8",
        maxBuffer: 4 * 1024 * 1024,
        timeout: 180_000,
      });
    }
  }
  throw new Error(`Unknown CLI provider: ${provider}`);
}

function buildResearchPrompt(mode, target, evidence) {
  return `You are Stage 2 Research Agent for @0xadityaa (Aditya Negandhi).
Mode: ${mode}
Target opportunity:
${JSON.stringify(target, null, 2)}

Verified local evidence from Aditya's published benchmarks:
${JSON.stringify(evidence, null, 2)}

Rules:
- Use ONLY numbers and claims explicitly verified in the local evidence above or directly observable in the target text. Never invent metrics, experiments, or anecdotes.
- Identify the strongest counter-argument or boundary condition.
- Return ONLY JSON:
{
  "angle": "one sharp technical claim someone can disagree with",
  "reader_stake": "what this costs the reader in tokens, latency, or dollars",
  "verified_facts": ["fact with exact number + source URL"],
  "limit": "one concrete condition where this stops holding",
  "topic_tag": "agent-memory-harnesses|mcp-context-cost|llm-evals-reliability|inference-caching-cost|docs-for-agents|distributed-systems",
  "hook_style": "number_contrast|reader_wallet_stake|counterintuitive_measurement|myth_plus_count|decision_threshold|from_scratch_build|definition_plus_answer|post_teardown|time_bound_clock"
}`;
}

function buildPackagingPrompt(mode, researchBrief, target, weights) {
  const isPillar = mode === "pillar";
  return `You are Stage 3 Packaging & Writing Agent for @0xadityaa.
Voice rules (strict):
- First person, technical, blunt, witty, never weird.
- Zero em dashes or en dashes (use commas, colons, or periods).
- Zero emoji, zero exclamation marks in body prose, zero banned stock phrases ("hot take", "game changer", "let's dive in", "thank me later", "vibecoders", "nobody talks about").
- Zero DM/comment bait ("Reply X and I'll DM").
- Do NOT put any https:// URL inside posts[0]; put source/blog links in posts[1] (or omit for standalone single).
- Replace "I" with "you" or a dollar/token stake in the first line of posts[0].

Research brief:
${JSON.stringify(researchBrief, null, 2)}

Target URL (if quoting): ${target?.url || "none"}
Current top weights: ${JSON.stringify(weights.hook_weights)}

Return ONLY valid JSON:
{
  "title_candidates": ["10 YouTube-style titles"],
  "chosen_title": "best title",
  "posts": ["<=260 char hook + mechanism opener (NO URL)", "optional <=260 char follow-up with number/limit + evidence URL"],
  "substack_note": "<=800 char single Substack Note with concrete takeaway and site link",
  ${isPillar ? `"x_article_markdown": "# Title\\n\\nFull long-form X Article (800-1500 words) with numbered sections, Limits, and verified URLs",
  "substack_issue_markdown": "# Title\\n\\n2-line builder context + full Substack newsletter edition",` : ""}
  "card": {
    "heroStat": "short big number e.g. 23,895 tokens",
    "headline": "max 8 words summarizing the stake",
    "subline": "measurement condition in <=10 words",
    "bars": [
      { "label": "Baseline", "valueText": "val", "pct": 90, "highlight": true },
      { "label": "Alternative", "valueText": "val", "pct": 15, "highlight": false }
    ]
  }
}`;
}

function buildReplyPrompt(candidate) {
  return `You are Aditya (@0xadityaa), a software engineer who measures LLM bills, agent failures and evals, replying on X.
Write ONE reply to this post, the way he would type it on his phone between builds.

Post by @${candidate.author}: ${candidate.text}

Things he has actually measured (use one ONLY if it fits this post naturally, never as a plug):
${JSON.stringify(candidate.evidence)}

Voice:
- Casual and sharp. Talk like a dev friend in the replies, not a consultant writing a memo.
- One thought. Usually 60 to 160 characters, never over 200.
- Lead with the point, a reaction, or a pointed question. No wind-up, no summary of their post.
- Lowercase start is fine. Contractions are good. Dry humour is good. Plain words.
- A number is welcome when it lands the point ("95% a step is a coin flip by step 14"), not as a citation.
- Never: "Great post", "This", "Worth", "I'd want", "I'd also", "the right target", "quietly", "Same lesson", "As someone who", "Interesting", "Love this", "Spot on", emojis, hashtags, links, em or en dashes, exclamation marks.
- Never mention his blog, his posts or "my research". Never invent an experience.
- If he has nothing sharp to add, skip. A skipped reply costs nothing; a bland one costs his reputation.

Examples of the voice:
- To a post about an evals hackathon: "would pay to see a track that only scores tool calls. that's where my agents actually fall over"
- To "evaluate agents per step": "per-step scores lie. 95% a step is a coin flip by step 14, score the whole run"
- To "just add more MCP servers": "every server ships its whole tool menu into the prompt. ten of them and you're paying for 24k tokens before hello"
- To "prompt caching makes everything cheap": "only if the traffic is steady. one request an hour and the 5 min cache makes the bill bigger"
- To a giveaway or announcement with no technical claim: skip

Return ONLY JSON: {"reply": "text"} or {"skip": true}`;
}

function sanitizeCardSpec(card, fallbackTitle) {
  return {
    heroStat: String(card?.heroStat || "Measured").slice(0, 28),
    headline: String(card?.headline || fallbackTitle || "Production AI Trade-off").slice(0, 72),
    subline: String(card?.subline || "Measured benchmark artifact").slice(0, 80),
    bars: Array.isArray(card?.bars) ? card.bars : [],
  };
}

function recordLedgerItem(ledger, entry) {
  ledger.items = Array.isArray(ledger.items) ? ledger.items : [];
  ledger.items.push(entry);
  ledger.updatedAt = new Date().toISOString();
  writeJson(LEDGER_PATH, ledger);
}

async function main() {
  const args = process.argv.slice(2);
  const modeIdx = args.indexOf("--mode");
  const mode = modeIdx >= 0 ? args[modeIdx + 1] : "daily";
  const dryRun = args.includes("--dry-run");

  const weights = readJson(WEIGHTS_PATH, { safety_caps: {}, slot_hours_toronto: [9, 14, 19] });
  const ledger = readJson(LEDGER_PATH, { account: { followers: 33 }, items: [] });
  const seen = readJson(SEEN_PATH, { updatedAt: new Date().toISOString(), ids: [] });
  const outliers = readJson(OUTLIERS_PATH, { outliers: [], reruns: [] });
  const caps = weights.safety_caps || {};

  const radar = await runRadar({ maxVipAccounts: mode === "pulse" ? 5 : 8, dryRun });
  const quoteTarget = radar.quote_opportunities[0] || null;
  const fallbackEvidence = buildEvidenceIndex()[0] || null;

  if (dryRun) {
    console.log(
      JSON.stringify(
        {
          dryRun: true,
          mode,
          quoteCandidate: quoteTarget?.url || null,
          replyCandidates: radar.reply_opportunities.map((r) => r.url),
          pillarCandidate: radar.pillar_candidates[0]?.title || fallbackEvidence?.title || null,
          pendingOutliers: outliers.outliers?.length || 0,
        },
        null,
        2
      )
    );
    return;
  }

  // Stage 2 & 3: Create and schedule primary post/quote/pillar if budget allows
  const postBudget = checkSafetyBudget({
    actionKind: quoteTarget && mode !== "pillar" ? "quote" : "post",
    ledger,
    caps,
  });

  if (postBudget.allowed && (quoteTarget || mode === "pillar" || outliers.outliers?.length > 0 || fallbackEvidence)) {
    const target = mode === "pillar" ? (radar.pillar_candidates[0] || fallbackEvidence) : (quoteTarget || fallbackEvidence);
    const evidence = target?.evidence || (fallbackEvidence ? [fallbackEvidence] : []);

    const researchRaw = runCliPrompt("claude", buildResearchPrompt(mode, target, evidence));
    const research = parseJsonBlock(researchRaw);

    const pkgRaw = runCliPrompt("gemini", buildPackagingPrompt(mode, research, target, weights));
    const pkg = parseJsonBlock(pkgRaw);

    // Stage 4a: Validate via social:check before touching Typefully
    const payloadErrors = validateSocialPayload({
      kind: mode === "pillar" ? "thread" : quoteTarget ? "quote" : "post",
      posts: pkg.posts,
      substackNote: pkg.substack_note,
    });

    if (payloadErrors.length > 0) {
      // One OpenCode / Claude repair attempt
      const repairPrompt = `Fix these social linter errors cleanly without inventing facts, and return the repaired JSON with identical schema:\nErrors: ${payloadErrors.join("; ")}\nOriginal JSON:\n${JSON.stringify(pkg)}`;
      const repaired = parseJsonBlock(runCliPrompt("opencode", repairPrompt));
      const recheck = validateSocialPayload({
        kind: mode === "pillar" ? "thread" : quoteTarget ? "quote" : "post",
        posts: repaired.posts,
        substackNote: repaired.substack_note,
      });
      if (recheck.length > 0) {
        throw new Error(`Aborted autonomous publish after repair failure: ${recheck.join("; ")}`);
      }
      Object.assign(pkg, repaired);
    }

    // Render PNG card & upload to Typefully
    const cardPath = path.join(os.tmpdir(), `factory-card-${Date.now()}.png`);
    renderSvgToPng({ svgString: buildDataCardSvg(sanitizeCardSpec(pkg.card, pkg.chosen_title)), outPath: cardPath });
    const mediaId = await uploadMedia(cardPath);
    fs.unlinkSync(cardPath);

    const publishAt = await nextOptimalSlot({
      preferredHoursToronto: weights.slot_hours_toronto || [9, 14, 19],
    });

    const created = await createScheduledPost({
      xPosts: pkg.posts,
      substackNote: pkg.substack_note,
      mediaIds: [mediaId],
      quotePostUrl: mode !== "pillar" && quoteTarget ? quoteTarget.url : null,
      title: `factory / ${research.topic_tag} / ${pkg.chosen_title}`.slice(0, 80),
      tags: ["factory-auto"],
      publishAt,
    });

    recordLedgerItem(ledger, {
      id: `tf:${created.id}`,
      kind: mode !== "pillar" && quoteTarget ? "quote" : "post",
      typefully_draft_id: created.id,
      target_tweet_id: quoteTarget?.id || null,
      topic: research.topic_tag,
      hook_style: research.hook_style,
      scheduled_for: publishAt,
      created_at: new Date().toISOString(),
    });

    if (mode === "pillar" && pkg.x_article_markdown) {
      const articleErrs = validateSocialPayload({
        kind: "x_article",
        articleMarkdown: pkg.x_article_markdown,
      });
      if (articleErrs.length === 0) {
        try {
          const articleDraft = await createScheduledXArticle({
            markdown: pkg.x_article_markdown,
            coverMediaId: mediaId,
            title: `factory / x_article / ${pkg.chosen_title}`.slice(0, 80),
            tags: ["factory-auto"],
            publishAt,
          });
          recordLedgerItem(ledger, {
            id: `tf:${articleDraft.id}`,
            kind: "x_article",
            typefully_draft_id: articleDraft.id,
            topic: research.topic_tag,
            hook_style: research.hook_style,
            scheduled_for: publishAt,
            created_at: new Date().toISOString(),
          });
        } catch (err) {
          console.warn("x_article skipped (activate X Premium to enable):", err.message);
        }
      }
      if (pkg.substack_issue_markdown) {
        fs.mkdirSync(SUBSTACK_DIR, { recursive: true });
        const slug = String(pkg.chosen_title || "pillar")
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, "-")
          .replace(/^-|-$/g, "")
          .slice(0, 48);
        const subFile = path.join(SUBSTACK_DIR, `${new Date().toISOString().slice(0, 10)}-${slug}.md`);
        fs.writeFileSync(subFile, pkg.substack_issue_markdown.trim() + "\n");
      }
    }

    if (quoteTarget) {
      seen.ids.push(`x:${quoteTarget.id}`);
    }
  }

  // Stage 4b: Execute paced VIP replies via x-agent
  let repliesSent = 0;
  const maxRepliesRun = caps.max_replies_per_run ?? 3;
  try {
    const x = createXClient();
    for (const candidate of radar.reply_opportunities) {
      if (repliesSent >= maxRepliesRun) break;
      const budget = checkSafetyBudget({
        actionKind: "reply",
        targetAuthor: candidate.author,
        targetTweetId: candidate.id,
        ledger,
        caps,
      });
      if (!budget.allowed) continue;

      const replyJson = parseJsonBlock(runCliPrompt("claude", buildReplyPrompt(candidate)));
      if (!replyJson || replyJson.skip || !replyJson.reply) continue;
      const replyErrs = validateSocialPayload({ kind: "reply", posts: [replyJson.reply] });
      if (replyErrs.length > 0) {
        console.warn(`reply to @${candidate.author} rejected: ${replyErrs.join("; ")}`);
        continue;
      }

      if (repliesSent > 0) {
        await sleep((caps.min_reply_gap_sec ?? 90) * 1000);
      }
      const res = await sendReplySafe(x, {
        tweetId: candidate.id,
        targetAuthor: candidate.author,
        text: replyJson.reply,
        ledger,
        caps,
        dryRun: false,
      });
      if (res.postedId) {
        repliesSent++;
        seen.ids.push(`x:${candidate.id}`);
        recordLedgerItem(ledger, {
          id: `reply:${res.postedId}`,
          kind: "reply",
          tweet_id: res.postedId,
          url: res.url,
          target_tweet_id: candidate.id,
          target_author: candidate.author,
          topic: candidate.evidence?.[0]?.tags?.[0] || "ai-eng",
          created_at: new Date().toISOString(),
        });
      }
    }
  } catch (err) {
    console.warn("Reply stage warning:", err.message);
  }

  seen.ids = seen.ids.slice(-1000);
  seen.updatedAt = new Date().toISOString();
  writeJson(SEEN_PATH, seen);

  console.log(JSON.stringify({ ok: true, mode, repliesSent, ledgerItems: ledger.items.length }));
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
