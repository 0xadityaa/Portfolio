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

/** Phrases that make a reply read like a memo instead of a person (Aditya, 2026-12-07). */
const STIFF_REPLY = [
  /^(great|nice|interesting|love this|spot on|this\b|so true|agreed\b)/i,
  /\bworth (applying|noting|checking|considering)\b/i,
  /\bi'd (want|also|add)\b/i,
  /\bthe right target\b/i,
  /\bquietly\b/i,
  /\bsame lesson\b/i,
  /\bas someone who\b/i,
  /\bmy (blog|post|research|article)\b/i,
  /!/,
];

/** Openers that put the experimenter before the reader. */
const LAB_NOTEBOOK_OPENER = /^(in my (simulation|test|experiment|benchmark)|i expected|i guessed|i simulated)\b/i;

/** Approximate X weighted character count (URLs count as 23 chars). */
export function xWeightedLength(text) {
  const withoutUrls = String(text || "").replace(/https?:\/\/\S+/g, "X".repeat(23));
  return withoutUrls.length;
}

export function checkProseText(text, label, errors, { allowDashesInQuotes = true } = {}) {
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
 *   kind: "post" | "short" | "long" | "thread" | "carousel" | "quote" | "reply" | "x_article" | "article",
 *   posts?: string[],
 *   substackNote?: string,
 *   articleMarkdown?: string,
 *   minLongChars?: number,
 *   mediaCount?: number
 * }
 */
export function validateSocialPayload(payload) {
  const errors = [];
  if (!payload || typeof payload !== "object") {
    return ["Payload must be a JSON object"];
  }

  const rawKind = payload.kind || "post";
  const kind = rawKind === "short" ? "post" : rawKind === "article" ? "x_article" : rawKind;
  if (kind === "question") {
    // Asking a small audience for their data reads as an empty room (11 views a question, Dec 2026).
    errors.push("question: question-only posts are retired; state the finding and let replies ask");
    return errors;
  }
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
    if (kind === "long") {
      if (str.length > 1500) {
        errors.push(`${label}: exceeds 1,500 chars (${str.length})`);
      }
      if (payload.minLongChars != null && index === 0 && str.length < payload.minLongChars) {
        errors.push(`${label}: shorter than ${payload.minLongChars} chars (${str.length})`);
      }
    } else if (xWeightedLength(str) > 280) {
      errors.push(`${label}: exceeds 280 X chars (${xWeightedLength(str)})`);
    }
    // Keep external URLs out of posts[0] on standalone/threads/quotes; allow links in reply continuations (posts[1+]) or explicit reply-with-evidence only when <=1 URL and not the opener hook.
    if (index === 0 && kind !== "reply" && /https?:\/\/\S+/i.test(str)) {
      errors.push(`${label}: external link belongs in a follow-up reply, never in posts[0]`);
    }
    if (index === 0 && kind !== "reply" && LAB_NOTEBOOK_OPENER.test(str)) {
      errors.push(`${label}: opens like a lab notebook; lead with the reader's stake or the finding, then say what you ran`);
    }
    checkProseText(str, label, errors, { allowDashesInQuotes: false });
  });

  if (kind === "carousel") {
    if (posts.length > 2) {
      errors.push(`carousel: at most 2 posts (carousel body + optional link reply), got ${posts.length}`);
    }
    const lines = String(posts[0] || "")
      .split(/\r?\n/)
      .filter((l) => l.trim().length > 0);
    if (lines.length > 4) {
      errors.push(`carousel.posts[0]: ${lines.length} non-empty lines; keep to 1-3 tight lines so images carry the detail`);
    }
    if (payload.mediaCount != null && (payload.mediaCount < 2 || payload.mediaCount > 4)) {
      errors.push(`carousel: mediaCount must be 2 to 4 (got ${payload.mediaCount})`);
    }
  }

  if (kind === "thread" && posts.length > 1) {
    const sentences = posts.join(" ").split(/(?<=[.!?])\s+/).filter((t) => /\w/.test(t));
    const short = sentences.filter((t) => t.split(/\s+/).length <= 4).length;
    if (sentences.length >= 6 && short / sentences.length > 0.4) {
      errors.push(`${kind}: ${short} of ${sentences.length} sentences are four words or fewer; join the fragments into sentences`);
    }
  }

  if (kind === "reply") {
    for (const [index, post] of posts.entries()) {
      const str = String(post || "").trim();
      if (str.length > 200) errors.push(`reply.posts[${index}]: ${str.length} characters; a reply is one thought, 200 at most`);
      const urls = str.match(/https?:\/\/\S+/gi) || [];
      if (urls.length > 1) {
        errors.push(`reply.posts[${index}]: at most one link per reply (found ${urls.length})`);
      } else if (urls.length === 1) {
        const at = str.indexOf(urls[0]);
        // The one reply shape that beats all others is agree-and-extend with a named
        // free artifact plus its link. Legalize exactly that; keep the ban on bare
        // links, early links, and plugs. (Dec 2026 follow research.)
        const namesArtifact =
          /free|open source|github|docs|paper|benchmark|dataset|repro|template|guide|checklist|arxiv/i.test(str) ||
          /[A-Z][a-z]+[A-Z][A-Za-z]+/.test(str);
        if (at < 20 || !namesArtifact) {
          errors.push(`reply.posts[${index}]: links only for a named free artifact, never bare or early in the reply`);
        }
      }
      for (const rx of STIFF_REPLY) {
        if (rx.test(str)) errors.push(`reply.posts[${index}]: reads like a memo (${rx}); say it like a person`);
      }
    }
  }

  if ((kind === "post" || kind === "short") && posts.length > 1 && /https?:\/\/\S+/i.test(String(posts[1] || ""))) {
    // A teaser opener with the payload in the link leaks a small account's few viewers
    // off-platform for zero saves. The number, mechanism, or question lives in posts[0].
    const opener = String(posts[0] || "").trim();
    const words = opener.split(/\s+/).filter(Boolean).length;
    if (!/\d/.test(opener) && !/\?/.test(opener) && words < 25) {
      errors.push(`${kind}.posts[0]: teaser-only opener with the payload in the link; put the number, mechanism, or question in posts[0]`);
    }
  }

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

  const validShort = validateSocialPayload({
    kind: "short",
    posts: ["Your eval set of 20 cases has a confidence interval wider than the gain you are shipping."],
  });
  if (validShort.length > 0) {
    throw new Error(`Expected valid short payload to pass, got: ${validShort.join("; ")}`);
  }

  const longBody = "Your eval suite passed 85% yesterday, then lost 6 points this morning on the same prompts. ".repeat(9);
  const validLong = validateSocialPayload({ kind: "long", minLongChars: 700, posts: [longBody] });
  if (validLong.length > 0) {
    throw new Error(`Expected valid long payload to pass, got: ${validLong.join("; ")}`);
  }
  const shortLong = validateSocialPayload({ kind: "long", minLongChars: 700, posts: ["Too short for factory long."] });
  if (shortLong.length === 0) throw new Error("Expected under-length long payload with minLongChars to fail");

  const validCarousel = validateSocialPayload({
    kind: "carousel",
    mediaCount: 3,
    posts: [
      "Ten MCP servers tax every turn with 23,895 tokens before you ask anything.\nHere is the token curve across 1 to 10 servers.",
      "Code and full benchmark: https://www.0xadityaa.dev/blog/every-mcp-server-taxes-every-prompt",
    ],
  });
  if (validCarousel.length > 0) {
    throw new Error(`Expected valid carousel to pass, got: ${validCarousel.join("; ")}`);
  }
  const badCarousel = validateSocialPayload({
    kind: "carousel",
    mediaCount: 1,
    posts: ["One image is not a carousel."],
  });
  if (badCarousel.length === 0) throw new Error("Expected 1-image carousel to fail");

  const validArticleAlias = validateSocialPayload({
    kind: "article",
    articleMarkdown: "# Ten MCP Servers Tax Every Turn\n\nMeasured across 11 servers.",
  });
  if (validArticleAlias.length > 0) {
    throw new Error(`Expected article alias to pass, got: ${validArticleAlias.join("; ")}`);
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

  const badOpener = validateSocialPayload({
    kind: "post",
    posts: ["In my simulation, a 0.5B judge picked A every time."],
  });
  if (badOpener.length === 0) throw new Error("Expected lab-notebook opener to fail");

  const badQuestion = validateSocialPayload({ kind: "question", posts: ["How big is your eval set?"] });
  if (badQuestion.length === 0) throw new Error("Expected question-only post to fail");

  const stiffReply = validateSocialPayload({
    kind: "reply",
    posts: ["Evals that target where frontier models still fail are the right target. Same lesson from MCP."],
  });
  if (stiffReply.length === 0) throw new Error("Expected a memo-style reply to fail");
  const goodReply = validateSocialPayload({
    kind: "reply",
    posts: ["per-step scores lie. 95% a step is a coin flip by step 14, score the whole run"],
  });
  if (goodReply.length > 0) {
    throw new Error(`Expected a casual reply to pass, got: ${goodReply.join("; ")}`);
  }
  const artifactReply = validateSocialPayload({
    kind: "reply",
    posts: ["agree. nvidia auto-ontology is free and open source here: https://example.com/auto-ontology"],
  });
  if (artifactReply.length > 0) {
    throw new Error(`Expected a named-artifact reply link to pass, got: ${artifactReply.join("; ")}`);
  }
  const bareLinkReply = validateSocialPayload({
    kind: "reply",
    posts: ["this is cool https://example.com/thing"],
  });
  if (bareLinkReply.length === 0) throw new Error("Expected a bare-link reply to fail");
  const teaserPost = validateSocialPayload({
    kind: "short",
    posts: ["backend engineering in ten pages, worth a look", "https://www.0xadityaa.dev/blog/foo"],
  });
  if (teaserPost.length === 0) throw new Error("Expected a teaser-only opener with link follow-up to fail");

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
