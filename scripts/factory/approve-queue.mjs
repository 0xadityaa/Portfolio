#!/usr/bin/env node
/**
 * Approve queued reply drafts and schedule them as Typefully replies.
 *
 * The morning digest lists pending drafts with short codes; Aditya approves by
 * code, and this script schedules each approved reply through Typefully
 * (`reply_to_url`) at staggered Toronto slots so they go out paced through
 * the day. Nothing is ever auto-sent: only drafts Aditya approved are touched.
 *
 * Usage:
 *   node scripts/factory/approve-queue.mjs --list
 *   node scripts/factory/approve-queue.mjs --approve <code...> [--dry-run]
 *
 * Codes are the last 6 digits of the target tweet id (shown in the digest);
 * full ledger ids (`reply-draft:<tweetId>`) are also accepted.
 */
import fs from "node:fs";
import path from "node:path";
import { torontoDate } from "./daily-plan.mjs";
import {
  createScheduledPost,
  listScheduledTimes,
  pickPlanSlot,
} from "./typefully-client.mjs";
import { validateSocialPayload } from "../check-social.mjs";

const LEDGER_PATH = path.join(process.cwd(), "content", "analytics", "ledger.json");

// Staggered daytime Toronto send hours for approved replies.
const REPLY_SEND_HOURS = [10, 12, 14, 16, 18, 20];

function readLedger() {
  try {
    return JSON.parse(fs.readFileSync(LEDGER_PATH, "utf8"));
  } catch {
    return { items: [] };
  }
}

function writeLedger(ledger) {
  fs.mkdirSync(path.dirname(LEDGER_PATH), { recursive: true });
  fs.writeFileSync(LEDGER_PATH, JSON.stringify(ledger, null, 2) + "\n");
}

export function shortCode(item) {
  return String(item.target_tweet_id || "").slice(-6);
}

export function pendingDrafts(ledger) {
  return (ledger.items || [])
    .filter((i) => i.kind === "reply_draft" && i.needs_approval && !i.typefully_draft_id)
    .sort((a, b) => String(a.created_at).localeCompare(String(b.created_at)));
}

function matchDrafts(pending, refs) {
  const byCode = new Map(pending.map((d) => [shortCode(d), d]));
  const byId = new Map(pending.map((d) => [String(d.id), d]));
  const matched = [];
  const missing = [];
  for (const ref of refs) {
    const d = byId.get(String(ref)) || byCode.get(String(ref).slice(-6));
    if (d) matched.push(d);
    else missing.push(ref);
  }
  return { matched, missing };
}

async function main() {
  const args = process.argv.slice(2);
  const dryRun = args.includes("--dry-run");
  const ledger = readLedger();
  const pending = pendingDrafts(ledger);

  if (args.includes("--list") || pending.length === 0 && !args.includes("--approve")) {
    if (pending.length === 0) {
      console.log("No X reply drafts awaiting approval.");
      return;
    }
    console.log("X reply drafts (approve by code to schedule via Typefully):");
    for (const d of pending) {
      console.log(`[${shortCode(d)}] @${d.target_author} :: ${d.text}`);
      console.log(`    target: https://x.com/${d.target_author}/status/${d.target_tweet_id} | drafted: ${d.created_at}`);
    }
    const devto = (ledger.items || []).filter((i) => i.kind === "devto_reply_draft" && i.needs_approval && !i.pasted);
    if (devto.length > 0) {
      console.log("dev.to drafts (manual one-click paste; the key API cannot post comments):");
      for (const d of devto) {
        console.log(`[${d.target_comment_code}] @${d.target_author} :: ${d.text}`);
        console.log(`    paste at: ${d.comment_url}`);
      }
    }
    const subs = (ledger.items || []).filter((i) => i.kind === "substack_reply_draft" && i.needs_approval);
    if (subs.length > 0) {
      console.log("Substack drafts (manual one-click paste; no write API):");
      for (const d of subs) {
        console.log(`[substack-${d.target_comment_id}] ${d.text}`);
        console.log(`    paste at: ${d.note_url}`);
      }
    }
    const flagged = (ledger.items || []).filter((i) => i.kind === "substack_thread" && !i.dismissed);
    for (const f of flagged) {
      console.log(`Substack thread needs a signed-in read: ${f.note_url}`);
    }
    return;
  }

  const approveIdx = args.indexOf("--approve");
  if (approveIdx < 0) {
    console.error("Usage: approve-queue.mjs --list | --approve <code...> [--dry-run]");
    process.exit(1);
  }
  const refs = args.slice(approveIdx + 1).filter((a) => !a.startsWith("--"));
  const { matched, missing } = matchDrafts(pending, refs);
  for (const m of missing) console.warn(`No pending draft matches "${m}", skipping.`);

  const today = torontoDate(new Date());
  const scheduledMs = await listScheduledTimes();
  const plan = [];
  for (const d of matched) {
    const errs = validateSocialPayload({ kind: "reply", posts: [d.text] });
    if (errs.length > 0) {
      console.warn(`[${shortCode(d)}] fails social:check now, skipping: ${errs.join("; ")}`);
      continue;
    }
    let slot = null;
    for (const h of REPLY_SEND_HOURS) {
      slot = pickPlanSlot({ date: today, hourToronto: h, minGapHours: 2, scheduledMs, now: new Date() });
      if (slot) break;
    }
    if (!slot) {
      console.warn(`[${shortCode(d)}] no collision-free Toronto slot left today, skipping.`);
      continue;
    }
    scheduledMs.push(new Date(slot).getTime());
    plan.push({ draft: d, slot });
  }

  if (dryRun) {
    for (const { draft, slot } of plan) {
      console.log(`[dry-run] would schedule [${shortCode(draft)}] @${draft.target_author} at ${slot}`);
    }
    return;
  }

  for (const { draft, slot } of plan) {
    const targetUrl = `https://x.com/${draft.target_author}/status/${draft.target_tweet_id}`;
    const created = await createScheduledPost({
      xPosts: [draft.text],
      replyToUrl: targetUrl,
      title: `reply / @${draft.target_author} / approved`.slice(0, 80),
      tags: ["factory-reply-approved"],
      publishAt: slot,
    });
    Object.assign(draft, {
      needs_approval: false,
      status: "scheduled",
      typefully_draft_id: created.id,
      scheduled_for: slot,
      scheduled_at: new Date().toISOString(),
      reply_to_url: targetUrl,
    });
    console.log(`Scheduled [${shortCode(draft)}] @${draft.target_author} at ${slot} (typefully ${created.id})`);
  }
  writeLedger(ledger);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
