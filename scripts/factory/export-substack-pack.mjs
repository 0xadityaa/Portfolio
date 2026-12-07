#!/usr/bin/env node
/**
 * Exports Substack-ready newsletter issues (`issue.md`) and 1200px retina PNG
 * figures (`figures/*.png`) into content/substack/<slug>/ for flagship posts.
 *
 * Usage:
 *   node scripts/factory/export-substack-pack.mjs [--slug <slug>] [--limit <n>] [--all] [--out-dir <dir>]
 */
import fs from "node:fs";
import path from "node:path";
import { absolutize, loadPosts, publishTime, SITE_URL } from "../lib/posts.mjs";
import { cardSpec, parseSocial, texToPlain } from "./launch-posts.mjs";
import { buildDataCardSvg, renderSvgToPng } from "./render-card-png.mjs";

const RESEARCH_DIR = path.join(process.cwd(), "content", "research");
const PUBLIC_DIR = path.join(process.cwd(), "public");
const DEFAULT_OUT = path.join(process.cwd(), "content", "substack");

const FLAGSHIP_SLUGS = [
  "why-agent-memory-fails-after-retrieval",
  "every-mcp-server-taxes-every-prompt",
  "95-percent-per-step-is-a-coin-flip-by-step-14",
  "prompt-caching-rewards-boring-prompts",
  "what-4-bit-quantization-actually-costs",
  "your-context-window-is-a-memory-bill",
  "why-ai-tools-forget-you",
];

const args = process.argv.slice(2);
const argAfter = (flag) => (args.includes(flag) ? args[args.indexOf(flag) + 1] : null);
const ONLY_SLUG = argAfter("--slug");
const LIMIT = Number(argAfter("--limit") || 7);
const ALL = args.includes("--all");
const OUT_DIR = path.resolve(argAfter("--out-dir") || DEFAULT_OUT);

function cleanDashesOutsideQuotes(text) {
  return String(text || "")
    .split("\n")
    .map((line) => (line.trimStart().startsWith(">") ? line : line.replace(/\s*[—–]\s*/g, ", ")))
    .join("\n");
}

function convertMathForSubstack(markdown) {
  const out = [];
  let inCode = false;
  let block = null;
  for (const line of String(markdown || "").split("\n")) {
    if (block === null && /^\s*(```|~~~)/.test(line)) inCode = !inCode;
    if (inCode) {
      out.push(line);
      continue;
    }
    if (/^\s*\$\$\s*$/.test(line)) {
      if (block === null) block = [];
      else {
        out.push(`\`${texToPlain(block.join(" "))}\``);
        block = null;
      }
      continue;
    }
    if (block !== null) {
      block.push(line);
      continue;
    }
    out.push(line.replace(/\$\$(.+?)\$\$/g, (_m, tex) => `\`${texToPlain(tex)}\``));
  }
  return out.join("\n");
}

function renderFiguresAndRewrite(markdown, slugDir) {
  const figDir = path.join(slugDir, "figures");
  fs.mkdirSync(figDir, { recursive: true });
  const exported = [];
  const outLines = [];
  let inCode = false;

  for (const line of markdown.split("\n")) {
    if (/^\s*(```|~~~)/.test(line)) inCode = !inCode;
    const img = !inCode && line.match(/^!\[(.*?)\]\((\S+?)(?:\s+"(.*)")?\)\s*$/);
    if (!img) {
      outLines.push(line);
      continue;
    }
    const [, alt, src, caption] = img;
    const cleanSrc = src.replace(/^https?:\/\/(?:www\.)?0xadityaa\.dev/, "");
    const relAsset = cleanSrc.replace(/^\/+/, "");
    const absAsset = path.join(PUBLIC_DIR, relAsset);
    const baseName = path.basename(relAsset, path.extname(relAsset));
    const pngName = `${baseName}.png`;
    const pngPath = path.join(figDir, pngName);

    if (fs.existsSync(absAsset) && /\.svg$/i.test(absAsset)) {
      renderSvgToPng({ svgPath: absAsset, outPath: pngPath });
      exported.push(pngName);
    } else if (fs.existsSync(absAsset) && /\.(png|jpe?g|webp)$/i.test(absAsset)) {
      const destOrig = path.join(figDir, path.basename(absAsset));
      fs.copyFileSync(absAsset, destOrig);
      exported.push(path.basename(absAsset));
    }

    const note = (caption || alt || "").replace(/\[([^\]]+)\]\([^)]*\)/g, "$1").trim();
    outLines.push(`[Upload figure: figures/${pngName}]`);
    if (note) outLines.push(`*${note}*`);
  }

  return { body: outLines.join("\n"), figures: exported };
}

function renderCoverCard(post, slugDir) {
  const socialPath = path.join(RESEARCH_DIR, post.slug, "social.md");
  let spec = {
    heroStat: post.data.title.slice(0, 24),
    headline: post.data.socialTitle || post.data.title,
    subline: post.data.summary || "Measured benchmark with code and raw outputs",
    bars: [],
  };
  if (fs.existsSync(socialPath)) {
    const parsed = parseSocial(fs.readFileSync(socialPath, "utf8"));
    if (parsed?.card) {
      spec = cardSpec(parsed.card, post);
    }
  }
  const svg = buildDataCardSvg(spec);
  const outPath = path.join(slugDir, "figures", "cover-card.png");
  renderSvgToPng({ svgString: svg, outPath });
  return "cover-card.png";
}

function selectPosts(allPosts) {
  const clean = allPosts.filter((p) => !p.data.draft && p.data.syndicate !== false);
  if (ONLY_SLUG) {
    const found = clean.find((p) => p.slug === ONLY_SLUG);
    if (!found) throw new Error(`Post not found or draft/non-syndicated: ${ONLY_SLUG}`);
    return [found];
  }
  if (ALL) {
    return [...clean].sort((a, b) => publishTime(b.data.publishedAt) - publishTime(a.data.publishedAt));
  }
  const bySlug = new Map(clean.map((p) => [p.slug, p]));
  const picked = [];
  for (const s of FLAGSHIP_SLUGS) {
    if (bySlug.has(s)) picked.push(bySlug.get(s));
  }
  for (const p of [...clean].sort((a, b) => publishTime(b.data.publishedAt) - publishTime(a.data.publishedAt))) {
    if (picked.length >= LIMIT) break;
    if (!picked.some((x) => x.slug === p.slug)) picked.push(p);
  }
  return picked.slice(0, LIMIT);
}

function main() {
  const posts = selectPosts(loadPosts());
  fs.mkdirSync(OUT_DIR, { recursive: true });
  const indexRows = [];

  for (const post of posts) {
    const slugDir = path.join(OUT_DIR, post.slug);
    fs.mkdirSync(slugDir, { recursive: true });
    const title = cleanDashesOutsideQuotes(post.data.socialTitle || post.data.title);
    const subtitle = cleanDashesOutsideQuotes(post.data.summary || "");
    const rawBody = absolutize(convertMathForSubstack(post.content.trim()));
    const { body, figures } = renderFiguresAndRewrite(rawBody, slugDir);
    const coverName = renderCoverCard(post, slugDir);

    const artifactNoteDir = path.join(RESEARCH_DIR, post.slug);
    const artifactUrl = fs.existsSync(artifactNoteDir)
      ? `https://github.com/0xadityaa/blogs/tree/main/content/research/${post.slug}`
      : `https://github.com/0xadityaa/blogs/blob/main/content/blog/${post.slug}.md`;

    const issueText = cleanDashesOutsideQuotes(
      [
        `# ${title}`,
        "",
        `> ${subtitle}`,
        "",
        `Originally published at ${SITE_URL}/blog/${post.slug}. Cover image: \`figures/${coverName}\`. Runnable code and raw data: ${artifactUrl}.`,
        "",
        body.trim(),
        "",
        "---",
        "",
        `Read future benchmarks first on [Substack](https://substack.com/@0xadityaa) or at [${SITE_URL}/blog](${SITE_URL}/blog).`,
        "",
      ]
        .join("\n")
        .replace(/\n{3,}/g, "\n\n")
    );

    fs.writeFileSync(path.join(slugDir, "issue.md"), issueText);
    const pubDate = publishTime(post.data.publishedAt).toISOString().slice(0, 10);
    indexRows.push({
      slug: post.slug,
      date: pubDate,
      title,
      figuresCount: figures.length + 1,
    });
  }

  const readmeLines = [
    "# Substack Issue Pack",
    "",
    "Ready-to-paste Substack newsletter editions paired with 1200px retina PNG figures (`figures/`). Substack has no publishing API (`docs/publishing.md`), so paste `issue.md` into the Substack editor at `https://substack.com/@0xadityaa` and upload each referenced PNG from `figures/`.",
    "",
    "| Target date | Slug | Edition title | PNG assets |",
    "| --- | --- | --- | --- |",
    ...indexRows.map((r) => `| ${r.date} | [${r.slug}](${r.slug}/issue.md) | ${r.title.replace(/\|/g, "\\|")} | ${r.figuresCount} |`),
    "",
  ];
  fs.writeFileSync(path.join(OUT_DIR, "README.md"), readmeLines.join("\n"));

  console.log(JSON.stringify({ exported: indexRows.length, outDir: OUT_DIR, slugs: indexRows.map((r) => r.slug) }, null, 2));
}

main();
