#!/usr/bin/env node
/**
 * Builds, validates, and publishes/schedules @0xadityaa's flagship 4-card
 * "Start Here" conversion post on X via Typefully.
 *
 * Usage:
 *   node scripts/factory/publish-start-here.mjs [--dry-run] [--publish] [--schedule <iso|now>] [--out-dir <dir>]
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { validateSocialPayload, xWeightedLength } from "../check-social.mjs";
import { buildDataCardSvg, renderSvgToPng } from "./render-card-png.mjs";
import { createScheduledPost, uploadMedia } from "./typefully-client.mjs";

const LEDGER_PATH = path.join(process.cwd(), "content", "analytics", "ledger.json");
const args = process.argv.slice(2);
const PUBLISH = args.includes("--publish");
const FORCE = args.includes("--force");
const schedIdx = args.indexOf("--schedule");
// Typefully blocks publish_at="now" on drafts containing URLs (X anti-spam rule); schedule 5m ahead by default.
const SCHEDULE_AT = schedIdx >= 0 ? args[schedIdx + 1] : new Date(Date.now() + 5 * 60_000).toISOString();
const outIdx = args.indexOf("--out-dir");
const OUT_DIR = outIdx >= 0 ? path.resolve(args[outIdx + 1]) : null;

const CARDS = [
  {
    file: "01-mcp-token-tax.png",
    heroStat: "23,895 tokens",
    headline: "Ten MCP servers eat your prompt",
    subline: "92% of a 2,000-token prompt goes to tool definitions every turn",
    bars: [
      { label: "10 MCP servers loaded (chrome-devtools alone: 6,751)", valueText: "23,895 tok (92%)", pct: 92, highlight: true },
      { label: "Your actual user prompt", valueText: "2,000 tok (8%)", pct: 8, highlight: false },
    ],
  },
  {
    file: "02-agent-loop-decay.png",
    heroStat: "48.8% at step 14",
    headline: "A 95% per-step agent flips a coin",
    subline: "Compound odds (0.95^14) across 20,000 simulated multi-step runs",
    bars: [
      { label: "Checkpoints every 5 steps (20 steps, transient faults)", valueText: "100.0%", pct: 100, highlight: true },
      { label: "95% per step, no retries (step 14 coin flip)", valueText: "48.8%", pct: 49, highlight: false },
      { label: "95% per step, no retries (step 20)", valueText: "35.5%", pct: 36, highlight: false },
    ],
  },
  {
    file: "03-prompt-caching-breakeven.png",
    heroStat: "2.8 req/hr",
    headline: "When a 5-min prompt cache loses",
    subline: "Sonnet 5.5 input bill delta vs uncached, plus timestamp order test",
    bars: [
      { label: "Timestamp at bottom of system prompt (cacheable)", valueText: "98.4%", pct: 98, highlight: true },
      { label: "Timestamp at top of system prompt (cacheable)", valueText: "35.7%", pct: 36, highlight: false },
      { label: "1 req/hr bill vs steady (-87.7%)", valueText: "+14.1% cost", pct: 60, highlight: false },
    ],
  },
  {
    file: "04-quantization-group-size.png",
    heroStat: "17 -> 10.8M ppl",
    headline: "One setting decides if 4-bit works",
    subline: "Qwen2.5-0.5B perplexity; 1% of input channels carry 38.4% of error",
    bars: [
      { label: "fp16 baseline (131.4 GiB at 70B)", valueText: "17.17 ppl", pct: 17, highlight: false },
      { label: "int4 groups of 128 (+19%, 37.0 GiB at 70B)", valueText: "20.49 ppl", pct: 20, highlight: true },
      { label: "int4 per-matrix (single scale)", valueText: "10,816,108 ppl", pct: 100, highlight: false },
    ],
  },
];

const MAIN_POST = [
  "If you ship agents or pay an LLM token bill, bookmark this before scaling your stack.",
  "",
  "Every week I benchmark one part of the AI stack from scratch and publish the runnable script, raw logs, and break-even math alongside the write-up. No benchmark claims without the repo to reproduce them.",
  "",
  "Four measurements that changed what I ship:",
  "",
  "1. MCP tool schemas eat your context window before you type. Booting 10 popular MCP servers adds 23,895 tokens to every turn, 92% of a 2,000-token prompt. At 20k calls a day on Sonnet 5.5, that menu alone is $28,674 a month uncached.",
  "",
  "2. Per-step reliability lies in multi-step agents. Chain 14 tool calls that each work 95% of the time and the run finishes cleanly 48.8% of the time (0.95^14). Checkpoints every 5 steps finished 100.0% of transient 20-step runs and beat tuning the model to 99%.",
  "",
  "3. Prompt caching loses money on low-traffic prefixes. Below 2.8 requests an hour on a 5-minute cache, write fees outrun read savings (+14.1% bill at 1 req/hr vs -87.7% at steady load). One timestamp at the top of a system prompt cut cacheable share from 98.4% to 35.7%.",
  "",
  "4. Naive 4-bit quantization breaks small models. Per-matrix rounding took Qwen2.5-0.5B from perplexity 17.17 to 10,816,108, while group size 128 held it at 20.49 (+19%). Just 1% of input channels carried 38.4% of the error.",
  "",
  "Links to the posts, RSS feed, runnable code, and weekly deep-dive issues are in the reply below.",
].join("\n");

const LINK_REPLY = [
  "All essays and RSS: https://www.0xadityaa.dev/blog",
  "Runnable scripts and raw data: https://github.com/0xadityaa/blogs",
  "Weekly newsletter issues: https://substack.com/@0xadityaa",
].join("\n");

function readLedger() {
  if (!fs.existsSync(LEDGER_PATH)) return { account: {}, items: [] };
  return JSON.parse(fs.readFileSync(LEDGER_PATH, "utf8"));
}

async function main() {
  const errors = validateSocialPayload({
    kind: "long",
    minLongChars: 700,
    posts: [MAIN_POST, LINK_REPLY],
  });
  const replyWeighted = xWeightedLength(LINK_REPLY);
  if (replyWeighted > 280) {
    errors.push(`LINK_REPLY exceeds 280 weighted X chars (${replyWeighted})`);
  }
  if (MAIN_POST.length > 4000) {
    errors.push(`MAIN_POST exceeds X Premium long limit (${MAIN_POST.length})`);
  }
  if (errors.length > 0) {
    throw new Error(`social:check failed:\n${errors.join("\n")}`);
  }

  const workDir = OUT_DIR || fs.mkdtempSync(path.join(os.tmpdir(), "start-here-cards-"));
  fs.mkdirSync(workDir, { recursive: true });
  const rendered = [];
  for (const card of CARDS) {
    const svg = buildDataCardSvg(card);
    const outPath = path.join(workDir, card.file);
    const res = renderSvgToPng({ svgString: svg, outPath });
    const magic = fs.readFileSync(outPath).subarray(0, 4).toString("hex");
    if (magic !== "89504e47" || res.bytes < 10_000) {
      throw new Error(`Rendered PNG invalid for ${card.file}: ${magic}, ${res.bytes} bytes`);
    }
    rendered.push({ ...card, outPath, bytes: res.bytes });
  }

  if (!PUBLISH) {
    console.log(
      JSON.stringify(
        {
          dryRun: true,
          mainChars: MAIN_POST.length,
          replyWeightedChars: replyWeighted,
          cards: rendered.map((c) => ({ file: c.file, bytes: c.bytes })),
          scheduleAt: SCHEDULE_AT,
        },
        null,
        2
      )
    );
    if (!OUT_DIR) fs.rmSync(workDir, { recursive: true, force: true });
    return;
  }

  const ledger = readLedger();
  const existing = (ledger.items || []).find((i) => i.slug === "start-here-pinned");
  if (existing && !FORCE) {
    console.log(JSON.stringify({ skipped: true, reason: "already recorded in ledger.json", existing }, null, 2));
    if (!OUT_DIR) fs.rmSync(workDir, { recursive: true, force: true });
    return;
  }

  const mediaIds = [];
  for (const card of rendered) {
    mediaIds.push(await uploadMedia(card.outPath));
  }

  const draft = await createScheduledPost({
    xPosts: [MAIN_POST, LINK_REPLY],
    mediaIds,
    title: "pinned / start-here / 4-card benchmarks",
    tags: ["factory-launch"],
    publishAt: SCHEDULE_AT,
  });

  // Poll briefly if publishAt === "now" to capture x_published_url if Typefully publishes synchronously.
  let finalDraft = draft;
  if (SCHEDULE_AT === "now" && !draft.x_published_url) {
    const cfgPath = path.join(os.homedir(), ".config", "typefully", "config.json");
    const apiKey = process.env.TYPEFULLY_API_KEY || JSON.parse(fs.readFileSync(cfgPath, "utf8")).apiKey;
    for (let i = 0; i < 4; i++) {
      await new Promise((r) => setTimeout(r, 3000));
      const res = await fetch(`https://api.typefully.com/v2/social-sets/364514/drafts/${draft.id}`, {
        headers: { Authorization: `Bearer ${apiKey}` },
      });
      if (res.ok) {
        finalDraft = await res.json();
        if (finalDraft.x_published_url || finalDraft.status === "published") break;
      }
    }
  }

  ledger.items = ledger.items || [];
  ledger.items.push({
    id: `start-here-${Date.now()}`,
    kind: "post",
    source: "pinned",
    slug: "start-here-pinned",
    format: "long",
    hook_style: "reader_wallet_stake",
    topic: "start-here",
    typefully_draft_id: finalDraft.id,
    url: finalDraft.x_published_url || null,
    scheduled_at: finalDraft.scheduled_date || SCHEDULE_AT,
    created_at: new Date().toISOString(),
  });
  ledger.updatedAt = new Date().toISOString();
  fs.writeFileSync(LEDGER_PATH, JSON.stringify(ledger, null, 2) + "\n");

  if (!OUT_DIR) fs.rmSync(workDir, { recursive: true, force: true });
  console.log(
    JSON.stringify(
      {
        published: true,
        draftId: finalDraft.id,
        status: finalDraft.status,
        url: finalDraft.x_published_url || null,
        scheduledDate: finalDraft.scheduled_date || null,
        mediaIds,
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
