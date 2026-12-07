import fs from "node:fs";
import path from "node:path";
import matter from "gray-matter";
import { SITE_URL } from "../lib/posts.mjs";

const BLOG_DIR = path.join(process.cwd(), "content", "blog");
const RESEARCH_DIR = path.join(process.cwd(), "content", "research");
const IMAGES_DIR = path.join(process.cwd(), "public", "images", "blog");

function extractShortBullets(markdown) {
  const match = markdown.match(/##\s+The short version\s*\n([\s\S]*?)(?:\n##\s|$)/i);
  if (!match) return [];
  return match[1]
    .split(/\r?\n/)
    .map((line) => line.replace(/^[-*]\s+/, "").trim())
    .filter(Boolean);
}

function extractClaimsFromResearch(slug) {
  const notePath = path.join(RESEARCH_DIR, `${slug}.md`);
  if (!fs.existsSync(notePath)) return [];
  const raw = fs.readFileSync(notePath, "utf8");
  const claims = [];
  for (const line of raw.split(/\r?\n/)) {
    if (!line.startsWith("|")) continue;
    if (line.includes("---")) continue;
    const cells = line.split("|").map((c) => c.trim()).filter(Boolean);
    if (cells.length >= 2 && !/^Claim$/i.test(cells[0])) {
      claims.push({ claim: cells[0], source: cells[1] || "" });
    }
  }
  return claims.slice(0, 12);
}

function extractSvgs(markdown) {
  const matches = [...markdown.matchAll(/!\[[^\]]*\]\((\/images\/blog\/[^)\s"]+)/g)];
  return matches
    .map((m) => m[1])
    .filter((rel) => rel.endsWith(".svg") && fs.existsSync(path.join(process.cwd(), "public", rel)));
}

/**
 * Load all published blog posts and their linked research claims + SVG figures.
 */
export function buildEvidenceIndex() {
  if (!fs.existsSync(BLOG_DIR)) return [];
  const entries = [];
  for (const file of fs.readdirSync(BLOG_DIR).sort()) {
    if (!file.endsWith(".md")) continue;
    const slug = file.replace(/\.md$/, "");
    const raw = fs.readFileSync(path.join(BLOG_DIR, file), "utf8");
    const { data, content } = matter(raw);
    if (data.draft === true) continue;
    // Never cite a post before it is live: its link would 404 and it would leak the launch.
    const published = new Date(String(data.publishedAt).includes("T") ? data.publishedAt : `${data.publishedAt}T12:00:00Z`);
    if (!(published.getTime() <= Date.now())) continue;

    entries.push({
      slug,
      title: String(data.socialTitle || data.title || slug),
      siteTitle: String(data.title || slug),
      summary: String(data.summary || ""),
      tags: Array.isArray(data.tags) ? data.tags.map(String) : [],
      url: `${SITE_URL}/blog/${slug}`,
      publishedAt: String(data.publishedAt || ""),
      shortBullets: extractShortBullets(content),
      claims: extractClaimsFromResearch(slug),
      svgs: extractSvgs(content),
      imagesDirExists: fs.existsSync(IMAGES_DIR),
    });
  }
  return entries;
}

/**
 * Score published posts against query text so quotes and replies cite verified
 * numbers Aditya already ran.
 */
export function findRelevantEvidence(queryText, index, limit = 3) {
  const tokens = new Set(
    String(queryText || "")
      .toLowerCase()
      .replace(/[^a-z0-9\s-]/g, " ")
      .split(/\s+/)
      .filter((t) => t.length >= 3)
  );
  if (tokens.size === 0) return index.slice(0, limit);

  const scored = index.map((item) => {
    const haystack = [
      item.title,
      item.summary,
      item.tags.join(" "),
      item.shortBullets.join(" "),
    ]
      .join(" ")
      .toLowerCase();

    let hits = 0;
    for (const tok of tokens) {
      if (haystack.includes(tok)) hits += 1;
    }
    return { item, hits };
  });

  return scored
    .filter((x) => x.hits > 0)
    .sort((a, b) => b.hits - a.hits)
    .slice(0, limit)
    .map((x) => x.item);
}
