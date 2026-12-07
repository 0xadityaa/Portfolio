#!/usr/bin/env node
/**
 * Multi-Provider Serverless Content Factory Orchestrator.
 * Reads today's `daily-plan.json` (or `defaultPlan`), schedules at most one planned
 * multi-format X post (and one daily Substack Note when no launch thread owns one),
 * renders 1-4 PNG cards/figures, runs rate-paced VIP outbound replies, and persists ledger.
 *
 * Usage:
 *   node scripts/factory/orchestrate-cycle.mjs --mode pulse|daily|pillar [--dry-run]
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { validateSocialPayload } from "../check-social.mjs";
import { parseJsonBlock, runCliPrompt } from "./cli-llm.mjs";
import { HARD_CEILINGS, launchThreadOn, readTodayPlan, topicOfPost, torontoDate } from "./daily-plan.mjs";
import { buildEvidenceIndex } from "./evidence-index.mjs";
import { runRadar } from "./radar.mjs";
import { buildDataCardSvg, renderSvgToPng } from "./render-card-png.mjs";
import { REPLY_VOICE_EXAMPLES, REPLY_VOICE_RULES } from "./reply-voice.mjs";
import {
  createScheduledPost,
  createScheduledXArticle,
  listScheduledTimes,
  nextOptimalSlot,
  pickPlanSlot,
  uploadMedia,
} from "./typefully-client.mjs";
import { createXClient, checkSafetyBudget, sendReplySafe } from "./x-client.mjs";

const LEDGER_PATH = path.join(process.cwd(), "content", "analytics", "ledger.json");
const WEIGHTS_PATH = path.join(process.cwd(), "content", "analytics", "strategy-weights.json");
const SEEN_PATH = path.join(process.cwd(), "content", "analytics", "seen-trends.json");
const OUTLIERS_PATH = path.join(process.cwd(), "content", "analytics", "outlier-queue.json");
const PUBLIC_DIR = path.join(process.cwd(), "public");
const SUBSTACK_DIR = path.join(process.cwd(), "content", "substack");

/**
 * Recurring series grammar per pillar. Series branding compounds across posts
 * (followers learn to save the next one); one-off hooks do not. The ledger
 * records the series so the nightly review can track series-level saves.
 */
export const SERIES_BY_TOPIC = {
  "agent-memory-harnesses": "why memory fails",
  "mcp-context-cost": "the token bill",
  "llm-evals-reliability": "your eval is lying",
  "inference-caching-cost": "the cheap model trap",
  "docs-for-agents": "docs for agents",
  "distributed-systems": "the bill for scale",
};

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function readJson(p, fallback) {
  if (!fs.existsSync(p)) return fallback;
  return JSON.parse(fs.readFileSync(p, "utf8"));
}

function writeJson(p, data) {
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, JSON.stringify(data, null, 2) + "\n");
}

function torontoHour(now = new Date()) {
  return Number(
    new Intl.DateTimeFormat("en-CA", {
      timeZone: "America/Toronto",
      hour: "2-digit",
      hour12: false,
    }).format(now)
  ) % 24;
}

function resolveFocusEvidence(plan, evidenceIndex, fallbackTarget) {
  const focusSlug = plan?.focus?.slug;
  if (focusSlug) {
    const exact = evidenceIndex.find((e) => e.slug === focusSlug);
    if (exact) return exact;
  }
  const focusTopic = plan?.focus?.topic;
  if (focusTopic) {
    const byTopic = evidenceIndex.find((e) => topicOfPost({ slug: e.slug, data: { tags: e.tags } }) === focusTopic);
    if (byTopic) return byTopic;
  }
  return fallbackTarget?.evidence?.[0] || evidenceIndex[0] || null;
}

function pickPlannedSlot(plan, ledger, now) {
  const today = plan.date;
  const hourNow = torontoHour(now);
  const items = Array.isArray(ledger.items) ? ledger.items : [];
  const planned = Array.isArray(plan.factory_posts) ? plan.factory_posts : [];

  const remaining = planned
    .map((entry, idx) => ({ ...entry, planIndex: idx }))
    .filter((entry) => !items.some((i) => i.plan_date === today && i.plan_index === entry.planIndex));

  if (remaining.length === 0) return { slot: null, remainingCount: 0 };
  // Prefer slots whose scheduled hour is due or within 1h; else queue the next upcoming one today.
  const dueOrSoon = remaining.find((r) => r.hour <= hourNow + 1);
  return { slot: dueOrSoon || remaining[0], remainingCount: remaining.length, remaining };
}

function shouldAttachSubstackNote(plan, plannedSlot, remainingSlots, ledger) {
  if (!plan?.substack_note) return false;
  if (launchThreadOn(plan.date)) return false;
  const items = Array.isArray(ledger.items) ? ledger.items : [];
  if (items.some((i) => i.plan_date === plan.date && i.has_substack_note)) return false;
  if (!plannedSlot) return true;
  if (!Array.isArray(remainingSlots) || remainingSlots.length <= 1) return true;
  const targetHour = plan.substack_note.hour ?? 10;
  const thisDist = Math.abs(plannedSlot.hour - targetHour);
  const closerExists = remainingSlots.some(
    (s) => s.planIndex !== plannedSlot.planIndex && Math.abs(s.hour - targetHour) < thisDist
  );
  return !closerExists;
}

function buildResearchPrompt(mode, format, plan, target, evidence) {
  return `You are Stage 2 Research Agent for @0xadityaa (Aditya Negandhi).
Mode: ${mode} | Planned format: ${format}
Today's focus: ${JSON.stringify(plan.focus)}
Recent lessons from end-of-day review: ${JSON.stringify(plan.lessons || [])}

Target opportunity (quote/trend if any):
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
  "topic_tag": "${plan.focus?.topic || "agent-memory-harnesses"}",
  "hook_style": "number_contrast|reader_wallet_stake|counterintuitive_measurement|myth_plus_count|decision_threshold|from_scratch_build|definition_plus_answer|post_teardown|time_bound_clock"
}`;
}

function formatSpecInstructions(format, liveUrl, attachNote, noteConfig, isPillar) {
  const noteField = attachNote
    ? `"substack_note": "${noteConfig?.kind === "note_image" ? "<=600 char visual companion Substack Note" : "<=800 char text-only Substack Note"} highlighting the core measured finding and ${liveUrl || "https://www.0xadityaa.dev"}",`
    : `"substack_note": null,`;

  if (format === "carousel") {
    return `- Format is CAROUSEL (2 to 4 PNG slides). Keep posts[0] to 1 to 3 tight punchy lines (<=240 chars total, NO https:// URL) so the images carry the technical detail. Put live blog URL in posts[1] (<=260 chars).
- Supply "carousel_cards": 2 to 3 structured card objects so up to 4 retina PNG slides can be uploaded cleanly.
Return ONLY valid JSON:
{
  "title_candidates": ["5 concise titles"],
  "chosen_title": "best title",
  "posts": ["1 to 3 lines <=240 chars with hero tension/number (NO URL)", "optional <=260 char evidence/code URL reply"],
  ${noteField}
  "card": { "heroStat": "hero number", "headline": "<=8 words", "subline": "<=10 words", "bars": [{ "label": "A", "valueText": "x", "pct": 90, "highlight": true }, { "label": "B", "valueText": "y", "pct": 20, "highlight": false }] },
  "carousel_cards": [
    { "heroStat": "slide 2 number", "headline": "Where it breaks", "subline": "Condition or threshold", "bars": [] },
    { "heroStat": "slide 3 fix", "headline": "What to measure instead", "subline": "Practical threshold", "bars": [] }
  ]
}`;
  }

  if (format === "long") {
    return `- Format is LONG (X Premium single long post): posts[0] MUST be 750 to 1,350 characters, zero URLs in posts[0], paragraph-spaced prose with exact measured numbers, boundary condition, and concrete takeaway. Put live blog URL in posts[1] (<=260 chars).
Return ONLY valid JSON:
{
  "title_candidates": ["5 concise titles"],
  "chosen_title": "best title",
  "posts": ["750-1350 char standalone technical essay post (NO URL)", "optional <=260 char evidence URL reply"],
  ${noteField}
  "card": { "heroStat": "hero number", "headline": "<=8 words", "subline": "<=10 words", "bars": [{ "label": "Baseline", "valueText": "val", "pct": 90, "highlight": true }, { "label": "Alternative", "valueText": "val", "pct": 15, "highlight": false }] }
}`;
  }

  if (format === "thread") {
    return `- Format is THREAD: 3 to 5 posts, each <=260 chars. NO URL in posts[0]. Keep sentences flowing cleanly (not >40% 1-4 word fragments). Put live blog URL in the final post.
- Include one numbered 1/2/3 mechanism list using the measured numbers (a list of mechanisms, never a findings summary). Numbered mechanism lists are the highest-save shape observed.
Return ONLY valid JSON:
{
  "title_candidates": ["5 concise titles"],
  "chosen_title": "best title",
  "posts": ["post 1 hook <=260 chars (NO URL)", "post 2 mechanism/numbers", "post 3 limit/condition", "final post takeaway + ${liveUrl || "https://www.0xadityaa.dev"}"],
  ${noteField}
  "card": { "heroStat": "hero number", "headline": "<=8 words", "subline": "<=10 words", "bars": [{ "label": "Baseline", "valueText": "val", "pct": 90, "highlight": true }, { "label": "Alternative", "valueText": "val", "pct": 15, "highlight": false }] }
}`;
  }

  if (format === "article" || isPillar) {
    return `- Format is ARTICLE: long-form X Article (800-1400 words) plus launch host post. Start x_article_markdown with "# Title\\n\\n...".
Return ONLY valid JSON:
{
  "title_candidates": ["5 concise titles"],
  "chosen_title": "best title",
  "posts": ["<=260 char host opener (NO URL)", "<=260 char reply with live URL"],
  ${noteField}
  "x_article_markdown": "# Title\\n\\n800-1400 word technical article with measured numbers, limits, and verified URLs",
  "substack_issue_markdown": "# Title\\n\\n2-line builder context + full Substack newsletter edition",
  "card": { "heroStat": "hero number", "headline": "<=8 words", "subline": "<=10 words", "bars": [{ "label": "Baseline", "valueText": "val", "pct": 90, "highlight": true }, { "label": "Alternative", "valueText": "val", "pct": 15, "highlight": false }] }
}`;
  }

  // short or quote
  return `- Format is ${format.toUpperCase()}: posts[0] <= 260 chars (sharp standalone technical claim or response, NO URL in posts[0]). Optional posts[1] <= 260 chars with verified blog link (${liveUrl || "none"}).
Return ONLY valid JSON:
{
  "title_candidates": ["5 concise titles"],
  "chosen_title": "best title",
  "posts": ["<=260 char hook + measured claim (NO URL)", "optional <=260 char follow-up with verified URL"],
  ${noteField}
  "card": { "heroStat": "hero number", "headline": "<=8 words", "subline": "<=10 words", "bars": [{ "label": "Baseline", "valueText": "val", "pct": 90, "highlight": true }, { "label": "Alternative", "valueText": "val", "pct": 15, "highlight": false }] }
}`;
}

function buildPackagingPrompt({ mode, format, hookStyle, angle, researchBrief, target, weights, liveUrl, attachNote, noteConfig, lessons }) {
  const isPillar = mode === "pillar";
  return `You are Stage 3 Packaging & Writing Agent for @0xadityaa.
Planned format: ${format} | Preferred hook_style: ${hookStyle || researchBrief.hook_style}
Planned angle: ${angle || researchBrief.angle}
Review lessons to apply today: ${JSON.stringify(lessons || [])}

Voice rules (strict):
- First person, technical, blunt, witty, never weird.
- Zero em dashes or en dashes (use commas, colons, or periods).
- Zero emoji, zero exclamation marks in body prose, zero banned stock phrases ("hot take", "game changer", "let's dive in", "thank me later", "vibecoders", "nobody talks about").
- Zero DM/comment bait ("Reply X and I'll DM").
- Do NOT put any https:// URL inside posts[0]; put source/blog links in posts[1+] only.
- Lead posts[0] with "you" or a concrete token/latency/dollar stake (never "In my simulation...").

Research brief:
${JSON.stringify(researchBrief, null, 2)}

Target URL (if quoting): ${format === "quote" ? target?.url || "none" : "none"}
Current hook weights: ${JSON.stringify(weights.hook_weights)}

${formatSpecInstructions(format, liveUrl, attachNote, noteConfig, isPillar)}`;
}

function buildReplyPrompt(candidate) {
  return `You are Aditya (@0xadityaa), a software engineer who measures LLM bills, agent failures and evals, replying on X.
Write ONE reply to this post, the way he would type it on his phone between builds.

Post by @${candidate.author}: ${candidate.text}

Things he has actually measured (use one ONLY if it fits this post naturally, never as a plug):
${JSON.stringify(candidate.evidence)}

${REPLY_VOICE_RULES}
- If he has nothing sharp to add, skip. A skipped reply costs nothing; a bland one costs his reputation.

${REPLY_VOICE_EXAMPLES}
- To a giveaway, announcement, hiring pitch, or joke with no technical claim: skip
- "Nice, very interesting!" plus nothing else: skip (agreement with no mechanism, number, counterpoint, or artifact)
- A post that only deserves a link to a paid book or course: skip (a plug is not a reply)

Task: write ONE reply, 40 words at most (hard). Open with the point, never with agreement.
It MUST contain exactly one of: (i) a mechanism from the evidence, (ii) a measured number with its condition, (iii) a concrete counterexample or failure mode, (iv) a named free artifact.
If the post is an announcement, joke, or hiring pitch, or you have none of (i) through (iv), return {"skip": true}.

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

async function renderAndUploadMedia({ format, pkg, focusEvidence }) {
  const mediaIds = [];
  const tempFiles = [];
  try {
    const primaryPath = path.join(os.tmpdir(), `factory-card-${Date.now()}-0.png`);
    renderSvgToPng({
      svgString: buildDataCardSvg(sanitizeCardSpec(pkg.card, pkg.chosen_title)),
      outPath: primaryPath,
    });
    tempFiles.push(primaryPath);
    mediaIds.push(await uploadMedia(primaryPath));

    if (format === "carousel") {
      // Attach up to 2 blog SVG figures converted to PNG, then fill with carousel_cards up to 4 slides total.
      const svgs = Array.isArray(focusEvidence?.svgs) ? focusEvidence.svgs : [];
      for (const relSvg of svgs.slice(0, 2)) {
        if (mediaIds.length >= HARD_CEILINGS.carousel_max_images) break;
        const absSvg = path.join(PUBLIC_DIR, relSvg.replace(/^\//, ""));
        if (!fs.existsSync(absSvg)) continue;
        const figOut = path.join(os.tmpdir(), `factory-fig-${Date.now()}-${mediaIds.length}.png`);
        renderSvgToPng({ svgPath: absSvg, outPath: figOut });
        tempFiles.push(figOut);
        mediaIds.push(await uploadMedia(figOut));
      }
      const extraCards = Array.isArray(pkg.carousel_cards) ? pkg.carousel_cards : [];
      for (const extra of extraCards) {
        if (mediaIds.length >= HARD_CEILINGS.carousel_max_images) break;
        const cardOut = path.join(os.tmpdir(), `factory-card-${Date.now()}-${mediaIds.length}.png`);
        renderSvgToPng({
          svgString: buildDataCardSvg(sanitizeCardSpec(extra, pkg.chosen_title)),
          outPath: cardOut,
        });
        tempFiles.push(cardOut);
        mediaIds.push(await uploadMedia(cardOut));
      }
      if (mediaIds.length < 2) {
        const fallbackCard = path.join(os.tmpdir(), `factory-card-${Date.now()}-fallback.png`);
        renderSvgToPng({
          svgString: buildDataCardSvg({
            heroStat: pkg.card?.heroStat || "Detail",
            headline: "Measured trade-off breakdown",
            subline: focusEvidence?.title || pkg.chosen_title || "Benchmark comparison",
            bars: pkg.card?.bars || [],
          }),
          outPath: fallbackCard,
        });
        tempFiles.push(fallbackCard);
        mediaIds.push(await uploadMedia(fallbackCard));
      }
    }
  } finally {
    for (const f of tempFiles) {
      try { fs.unlinkSync(f); } catch {}
    }
  }
  return mediaIds;
}

async function main() {
  const args = process.argv.slice(2);
  const modeIdx = args.indexOf("--mode");
  const mode = modeIdx >= 0 ? args[modeIdx + 1] : "daily";
  const dryRun = args.includes("--dry-run");
  const now = new Date();

  const plan = readTodayPlan(now);
  const weights = readJson(WEIGHTS_PATH, { safety_caps: {}, slot_hours_toronto: [9, 14, 19] });
  const ledger = readJson(LEDGER_PATH, { account: { followers: 33 }, items: [] });
  const seen = readJson(SEEN_PATH, { updatedAt: now.toISOString(), ids: [] });
  const outliers = readJson(OUTLIERS_PATH, { outliers: [], reruns: [] });
  const caps = {
    ...(weights.safety_caps || {}),
    human_approval_for_replies: weights.safety_caps?.human_approval_for_replies ?? true,
    max_posts_per_day: Math.min(weights.safety_caps?.max_posts_per_day ?? HARD_CEILINGS.factory_posts_per_day, HARD_CEILINGS.factory_posts_per_day),
    max_replies_per_day: Math.min(plan.reply_budget ?? HARD_CEILINGS.replies_per_day, weights.safety_caps?.max_replies_per_day ?? HARD_CEILINGS.replies_per_day, HARD_CEILINGS.replies_per_day),
    max_replies_per_run: Math.min(weights.safety_caps?.max_replies_per_run ?? HARD_CEILINGS.replies_per_cycle, HARD_CEILINGS.replies_per_cycle),
  };

  const radar = await runRadar({
    maxVipAccounts: mode === "pulse" ? 5 : 8,
    vipPriorities: plan.vip_focus || [],
    focusTopic: plan.focus?.topic || null,
    dryRun,
  });

  const evidenceIndex = buildEvidenceIndex();
  const focusEvidence = resolveFocusEvidence(plan, evidenceIndex, radar.quote_opportunities[0]);
  const focusTopic = plan.focus?.topic || topicOfPost({ slug: focusEvidence?.slug || "", data: { tags: focusEvidence?.tags || [] } });

  // Filter quote targets to ones matching today's focus topic (or verified live evidence overlap).
  const quoteTarget =
    radar.quote_opportunities.find((q) =>
      q.evidence?.some((ev) => ev.slug === focusEvidence?.slug || topicOfPost({ slug: ev.slug, data: { tags: ev.tags } }) === focusTopic)
    ) ||
    radar.quote_opportunities[0] ||
    null;

  const vipPrioritySet = new Set((plan.vip_focus || []).map((h) => String(h).replace(/^@/, "").toLowerCase()));
  const prioritizedReplies = [...radar.reply_opportunities].sort((a, b) => {
    const ap = vipPrioritySet.has(String(a.author || "").toLowerCase()) ? 1 : 0;
    const bp = vipPrioritySet.has(String(b.author || "").toLowerCase()) ? 1 : 0;
    if (bp !== ap) return bp - ap;
    return (b.score || 0) - (a.score || 0);
  });

  const { slot: plannedSlot, remaining: remainingSlots } = pickPlannedSlot(plan, ledger, now);
  const attachNote = shouldAttachSubstackNote(plan, plannedSlot, remainingSlots, ledger);

  if (dryRun) {
    console.log(
      JSON.stringify(
        {
          dryRun: true,
          mode,
          plan: {
            date: plan.date,
            generatedBy: plan.generatedBy,
            focus: plan.focus,
            nextPlannedSlot: plannedSlot || null,
            remainingPlannedToday: remainingSlots?.length || 0,
            attachSubstackNote: attachNote ? plan.substack_note : null,
            replyBudget: caps.max_replies_per_day,
            vipFocus: plan.vip_focus,
          },
          radarFormatDistribution: radar.format_distribution,
          quoteCandidate: quoteTarget?.url || null,
          replyCandidates: prioritizedReplies.slice(0, caps.max_replies_per_run).map((r) => ({
            author: r.author,
            format: r.format,
            url: r.url,
          })),
          pillarCandidate: focusEvidence?.title || radar.pillar_candidates[0]?.title || null,
          pendingOutliers: outliers.outliers?.length || 0,
        },
        null,
        2
      )
    );
    return;
  }

  // Stage 2 & 3: Schedule at most ONE planned multi-format post (or pulse quote) per cycle
  const weekAgoMs = now.getTime() - 7 * 86_400_000;
  const recentFactoryArticles = (ledger.items || []).filter(
    (i) => (i.kind === "x_article" || i.format === "article") && new Date(i.created_at).getTime() >= weekAgoMs
  ).length;

  let chosenFormat = mode === "pulse" ? "quote" : mode === "pillar" ? "article" : plannedSlot?.format || null;
  if (chosenFormat === "quote" && !quoteTarget) chosenFormat = mode === "pulse" ? null : "short";
  if (chosenFormat === "article" && recentFactoryArticles >= HARD_CEILINGS.articles_per_week) chosenFormat = "long";

  const postBudget = checkSafetyBudget({
    actionKind: chosenFormat === "quote" ? "quote" : "post",
    ledger,
    caps,
  });

  if (chosenFormat && postBudget.allowed && focusEvidence) {
    const scheduledMs = await listScheduledTimes();
    const desiredHour = mode === "pulse" ? Math.min(22, Math.max(7, torontoHour(now) + 1)) : plannedSlot?.hour ?? 14;
    const publishAt =
      pickPlanSlot({
        date: plan.date,
        hourToronto: desiredHour,
        minGapHours: HARD_CEILINGS.min_gap_hours,
        scheduledMs,
        now,
      }) || (mode === "pillar" ? await nextOptimalSlot({ minGapHours: HARD_CEILINGS.min_gap_hours }) : null);

    if (publishAt) {
      const targetForPrompt = chosenFormat === "quote" ? quoteTarget : mode === "pillar" ? (radar.pillar_candidates[0] || focusEvidence) : focusEvidence;
      const evidencePayload = focusEvidence ? [focusEvidence] : targetForPrompt?.evidence || [];
      const researchRaw = runCliPrompt("claude", buildResearchPrompt(mode, chosenFormat, plan, targetForPrompt, evidencePayload));
      const research = parseJsonBlock(researchRaw);

      const pkgRaw = runCliPrompt(
        "gemini",
        buildPackagingPrompt({
          mode,
          format: chosenFormat,
          hookStyle: plannedSlot?.hook_style,
          angle: plannedSlot?.angle || plan.focus?.angle,
          researchBrief: research,
          target: quoteTarget,
          weights,
          liveUrl: focusEvidence.url,
          attachNote,
          noteConfig: plan.substack_note,
          lessons: plan.lessons,
        })
      );
      const pkg = parseJsonBlock(pkgRaw);

      const mediaIds = await renderAndUploadMedia({ format: chosenFormat, pkg, focusEvidence });

      const validationArgs = {
        kind: chosenFormat,
        posts: pkg.posts,
        substackNote: attachNote ? pkg.substack_note : null,
        articleMarkdown: pkg.x_article_markdown,
        minLongChars: chosenFormat === "long" ? 700 : undefined,
        mediaCount: chosenFormat === "carousel" ? mediaIds.length : undefined,
      };
      let payloadErrors = validateSocialPayload(validationArgs);
      if (payloadErrors.length > 0) {
        const repairPrompt = `Fix these social linter errors cleanly without inventing facts, and return JSON with identical schema:\nErrors: ${payloadErrors.join("; ")}\nOriginal JSON:\n${JSON.stringify(pkg)}`;
        const repaired = parseJsonBlock(runCliPrompt("opencode", repairPrompt));
        const recheck = validateSocialPayload({
          ...validationArgs,
          posts: repaired.posts,
          substackNote: attachNote ? repaired.substack_note : null,
          articleMarkdown: repaired.x_article_markdown,
        });
        if (recheck.length > 0) {
          throw new Error(`Aborted autonomous publish after repair failure: ${recheck.join("; ")}`);
        }
        Object.assign(pkg, repaired);
      }

      if (chosenFormat === "article") {
        const createdArt = await createScheduledXArticle({
          markdown: pkg.x_article_markdown,
          coverMediaId: mediaIds[0],
          title: `factory / article / ${pkg.chosen_title}`.slice(0, 80),
          tags: ["factory-auto"],
          publishAt,
        });
        recordLedgerItem(ledger, {
          id: `tf:${createdArt.id}`,
          kind: "x_article",
          format: "article",
          typefully_draft_id: createdArt.id,
          topic: focusTopic || research.topic_tag,
          series: SERIES_BY_TOPIC[focusTopic || research.topic_tag] || null,
          hook_style: plannedSlot?.hook_style || research.hook_style,
          focus_slug: focusEvidence.slug,
          plan_date: plan.date,
          ...(plannedSlot ? { plan_index: plannedSlot.planIndex } : {}),
          has_substack_note: false,
          scheduled_for: publishAt,
          created_at: now.toISOString(),
        });
        if (pkg.substack_issue_markdown) {
          fs.mkdirSync(SUBSTACK_DIR, { recursive: true });
          const slug = String(pkg.chosen_title || focusEvidence.slug)
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, "-")
            .replace(/^-|-$/g, "")
            .slice(0, 48);
          fs.writeFileSync(path.join(SUBSTACK_DIR, `${plan.date}-${slug}.md`), pkg.substack_issue_markdown.trim() + "\n");
        }
      } else {
        const noteText = attachNote ? pkg.substack_note || null : null;
        const substackMediaIds = noteText && plan.substack_note?.kind === "note_image" ? [mediaIds[0]] : [];
        const created = await createScheduledPost({
          xPosts: pkg.posts,
          substackNote: noteText,
          mediaIds,
          substackMediaIds,
          quotePostUrl: chosenFormat === "quote" && quoteTarget ? quoteTarget.url : null,
          title: `factory / ${chosenFormat} / ${pkg.chosen_title}`.slice(0, 80),
          tags: ["factory-auto"],
          publishAt,
        });
        recordLedgerItem(ledger, {
          id: `tf:${created.id}`,
          kind: chosenFormat === "quote" ? "quote" : "post",
          format: chosenFormat,
          typefully_draft_id: created.id,
          target_tweet_id: chosenFormat === "quote" && quoteTarget ? quoteTarget.id : null,
          topic: focusTopic || research.topic_tag,
          series: SERIES_BY_TOPIC[focusTopic || research.topic_tag] || null,
          hook_style: plannedSlot?.hook_style || research.hook_style,
          focus_slug: focusEvidence.slug,
          plan_date: plan.date,
          ...(plannedSlot ? { plan_index: plannedSlot.planIndex } : {}),
          has_substack_note: Boolean(noteText),
          ...(noteText ? { substack_note_kind: plan.substack_note?.kind || "note" } : {}),
          scheduled_for: publishAt,
          created_at: now.toISOString(),
        });
      }

      if (chosenFormat === "quote" && quoteTarget) seen.ids.push(`x:${quoteTarget.id}`);
    } else {
      console.log(`Skipping scheduled post for ${plan.date}: no collision-free >=${HARD_CEILINGS.min_gap_hours}h slot remaining today.`);
    }
  }

  // Stage 4b: paced VIP replies via x-agent.
  // Outbound replies are drafted for human approval, never auto-sent: the Dec 2026
  // session lock showed automated reply volume pattern-matches as bot behavior.
  // Inbound reply-backs (engage.mjs) stay live; answering mentions is expected.
  const requireApproval = caps.human_approval_for_replies ?? true;
  let repliesSent = 0;
  let draftsQueued = 0;
  const maxRepliesRun = caps.max_replies_per_run ?? HARD_CEILINGS.replies_per_cycle;
  try {
    const x = requireApproval ? null : createXClient();
    for (const candidate of prioritizedReplies) {
      if (repliesSent + draftsQueued >= maxRepliesRun) break;
      const alreadyTargeted = (ledger.items || []).some(
        (i) =>
          (i.kind === "reply" || i.kind === "reply_draft") &&
          String(i.target_tweet_id) === String(candidate.id)
      );
      if (alreadyTargeted) continue;
      if (requireApproval) {
        const draftsToday = (ledger.items || []).filter(
          (i) => i.kind === "reply_draft" && (i.plan_date || torontoDate(new Date(i.created_at))) === plan.date
        ).length;
        if (draftsToday >= (caps.max_replies_per_day ?? 6)) break;
      } else {
        const budget = checkSafetyBudget({
          actionKind: "reply",
          targetAuthor: candidate.author,
          targetTweetId: candidate.id,
          ledger,
          caps,
        });
        if (!budget.allowed) continue;
      }

      const replyJson = parseJsonBlock(runCliPrompt("claude", buildReplyPrompt(candidate)));
      if (!replyJson || replyJson.skip || !replyJson.reply) continue;
      const replyErrs = validateSocialPayload({ kind: "reply", posts: [replyJson.reply] });
      if (replyErrs.length > 0) {
        console.warn(`reply to @${candidate.author} rejected: ${replyErrs.join("; ")}`);
        continue;
      }

      if (requireApproval) {
        draftsQueued++;
        seen.ids.push(`x:${candidate.id}`);
        recordLedgerItem(ledger, {
          id: `reply-draft:${candidate.id}`,
          kind: "reply_draft",
          format: "reply",
          text: replyJson.reply,
          target_tweet_id: String(candidate.id),
          target_author: candidate.author,
          focus_slug: focusEvidence?.slug || null,
          plan_date: plan.date,
          topic: candidate.evidence?.[0]?.tags?.[0] || focusTopic || "ai-eng",
          created_at: new Date().toISOString(),
          needs_approval: true,
        });
        continue;
      }

      if (repliesSent > 0) await sleep((caps.min_reply_gap_sec ?? 90) * 1000);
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
          format: "reply",
          tweet_id: res.postedId,
          url: res.url,
          target_tweet_id: candidate.id,
          target_author: candidate.author,
          focus_slug: focusEvidence?.slug || null,
          plan_date: plan.date,
          topic: candidate.evidence?.[0]?.tags?.[0] || focusTopic || "ai-eng",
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

  console.log(JSON.stringify({ ok: true, mode, planDate: plan.date, focus: focusEvidence?.slug, repliesSent, draftsQueued, ledgerItems: ledger.items.length }));
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
