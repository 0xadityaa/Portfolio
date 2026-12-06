#!/usr/bin/env node
/**
 * Validates social drafts and X Article payloads against voice, packaging,
 * and anti-bait guardrails before scheduling or publishing.
 *
 * Usage:
 *   node scripts/check-social.mjs --file payload.json
 *   node scripts/check-social.mjs --self-test
 */
import fs from "node:fs";
import path from "node:path";

const BANNED_PHRASES = [
  "hot take",
  "the hard way",
  "nobody talks about",
  "nobody blogs about",
  "game changer",
  "game-changer",
  "everyone and their dog",
  "let's dive in",
  "in today's",
  "thank me later",
  "vibecoders",
  "is cooked",
  "i'm begging you",
];

const DM_BAIT_PATTERNS = [
  /\breply\b[^\n.!?]{0,40}\bdm\b/i,
  /\bcomment\b[^\n.!?]{0,40}\bsend\b/i,
  /\bdrop a\b[^\n.!?]{0,30}\bdm\b/i,
];

/** Approximate X weighted character count (URLs count as 23 chars). */
export function xWeightedLength(text) {
  const withoutUrls = String(text || "").replace(/https?:\/\/\S+/g, "X".repeat(23));
  return withoutUrls.length;
}

function checkProseText(text, label, errors, { allowDashesInQuotes = true } = {}) {
  const raw = String(text || "");
  const unquoted = allowDashesInQuotes ? raw.replace(/^>.*$/gm, "") : raw;
  if (/[—–]/.test(unquoted)) {
    errors.push(`${label}: contains an em or en dash; use a comma, colon, or period`);
  }
  const lower = raw.toLowerCase();
  for (const phrase of BANNED_PHRASES) {
    if (lower.includes(phrase)) {
      errors.push(`${label}: contains banned phrase "${phrase}"`);
    }
  }
  for (const rx of DM_BAIT_PATTERNS) {
    if (rx.test(raw)) {
      errors.push(`${label}: contains banned comment-to-DM bait (${rx})`);
    }
  }
  if (/[\u{1F300}-\u{1FAFF}]/u.test(raw)) {
    errors.push(`${label}: contains emoji; house voice prohibits emoji`);
  }
}

/**
 * Validate a structured social payload:
 * {
 *   kind: "post" | "thread" | "quote" | "reply" | "x_article",
 *   posts?: string[],
 *   substackNote?: string,
 *   articleMarkdown?: string
 * }
 */
export function validateSocialPayload(payload) {
  const errors = [];
  if (!payload || typeof payload !== "object") {
    return ["Payload must be a JSON object"];
  }

  const kind = payload.kind || "post";
  if (kind === "x_article") {
    const md = String(payload.articleMarkdown || "").trim();
    if (!md) {
      errors.push("x_article: articleMarkdown is required");
    } else {
      const firstLine = md.split(/\r?\n/).find((l) => l.trim().length > 0) || "";
      if (!/^#\s+\S+/.test(firstLine)) {
        errors.push("x_article: first non-empty line must be `# Title`");
      }
      const noCode = md.replace(/```[\s\S]*?```/g, "");
      checkProseText(noCode, "x_article", errors);
    }
    return errors;
  }

  const posts = Array.isArray(payload.posts) ? payload.posts : [];
  if (posts.length === 0) {
    errors.push(`${kind}: posts array must contain at least 1 entry`);
  }

  posts.forEach((post, index) => {
    const label = `${kind}.posts[${index}]`;
    const str = String(post || "").trim();
    if (!str) {
      errors.push(`${label}: post is empty`);
      return;
    }
    if (xWeightedLength(str) > 280 && kind !== "long") {
      errors.push(`${label}: exceeds 280 X chars (${xWeightedLength(str)})`);
    }
    // Keep external URLs out of posts[0] on standalone/threads/quotes; allow links in reply continuations (posts[1+]) or explicit reply-with-evidence only when <=1 URL and not the opener hook.
    if (index === 0 && kind !== "reply" && /https?:\/\/\S+/i.test(str)) {
      errors.push(`${label}: external link belongs in a follow-up reply, never in posts[0]`);
    }
    checkProseText(str, label, errors, { allowDashesInQuotes: false });
  });

  if (payload.substackNote) {
    const note = String(payload.substackNote).trim();
    if (note.length > 10000) {
      errors.push("substackNote: exceeds 10,000 char Substack Note limit");
    }
    checkProseText(note, "substackNote", errors, { allowDashesInQuotes: true });
  }

  return errors;
}

function runSelfTest() {
  const valid = validateSocialPayload({
    kind: "thread",
    posts: [
      "If you run 10 MCP servers, your model reads 23,895 tokens of tool menus before your question.",
      "Benchmark and setup script: https://www.0xadityaa.dev/blog/every-mcp-server-taxes-every-prompt",
    ],
    substackNote: "Ten MCP servers cost 23,895 prompt tokens before you type a word.",
  });
  if (valid.length > 0) {
    throw new Error(`Expected valid payload to pass, got: ${valid.join("; ")}`);
  }

  const badLink = validateSocialPayload({
    kind: "post",
    posts: ["Read this https://www.0xadityaa.dev/blog/foo"],
  });
  if (badLink.length === 0) throw new Error("Expected link in posts[0] to fail");

  const badBait = validateSocialPayload({
    kind: "post",
    posts: ["Reply EVAL and I'll DM it to you."],
  });
  if (badBait.length === 0) throw new Error("Expected DM bait to fail");

  const badDash = validateSocialPayload({
    kind: "x_article",
    articleMarkdown: "# Title\n\nThis uses an em dash — bad.",
  });
  if (badDash.length === 0) throw new Error("Expected em dash in x_article to fail");

  console.log("social:check self-test passed.");
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const args = process.argv.slice(2);
  const fileIdx = args.indexOf("--file");
  if (fileIdx >= 0) {
    const filePath = path.resolve(args[fileIdx + 1]);
    const payload = JSON.parse(fs.readFileSync(filePath, "utf8"));
    const errors = validateSocialPayload(payload);
    if (errors.length > 0) {
      console.error(errors.join("\n"));
      process.exit(1);
    }
    console.log(`${filePath}: passes social:check.`);
  } else {
    runSelfTest();
  }
}
