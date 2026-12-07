#!/usr/bin/env node
/**
 * Mirrors blog articles, research notes, benchmark artifacts, and figures
 * from private 0xadityaa/Portfolio into public 0xadityaa/blogs.
 *
 * Usage:
 *   node scripts/sync-public-blogs.mjs --target-dir /path/to/blogs
 *   node scripts/sync-public-blogs.mjs --push [--ssh] [--dry-run]
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import matter from "gray-matter";
import { loadPosts, publishTime, SITE_URL } from "./lib/posts.mjs";

const ROOT = process.cwd();
const PUBLIC_REPO_SLUG = "0xadityaa/blogs";

const args = process.argv.slice(2);
const DRY_RUN = args.includes("--dry-run");
const PUSH = args.includes("--push");
const USE_SSH = args.includes("--ssh");
const targetIdx = args.indexOf("--target-dir");
const TARGET_ARG = targetIdx >= 0 ? path.resolve(args[targetIdx + 1]) : null;

function walkFiles(dir, base = dir) {
  const out = [];
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      out.push(...walkFiles(full, base));
    } else if (entry.isFile()) {
      out.push({ abs: full, rel: path.relative(base, full).replace(/\\/g, "/") });
    }
  }
  return out;
}

function stripCrosspostIssue(rawMarkdown) {
  const parsed = matter(rawMarkdown);
  if (parsed.data.crosspost_issue === undefined) return rawMarkdown;
  const cleanData = { ...parsed.data };
  delete cleanData.crosspost_issue;
  return matter.stringify(parsed.content, cleanData);
}

function pruneEmptyDirs(dir) {
  if (!fs.existsSync(dir)) return;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      const sub = path.join(dir, entry.name);
      pruneEmptyDirs(sub);
      if (fs.readdirSync(sub).length === 0) fs.rmdirSync(sub);
    }
  }
}

function artifactCell(slug) {
  const dirRel = path.posix.join("content/research", slug);
  const noteRel = path.posix.join("content/research", `${slug}.md`);
  const parts = [];
  if (fs.existsSync(path.join(ROOT, dirRel))) parts.push(`[code & data](${dirRel}/)`);
  if (fs.existsSync(path.join(ROOT, noteRel))) parts.push(`[note](${noteRel})`);
  return parts.length ? parts.join(", ") : "-";
}

function buildPublicReadme(now = new Date()) {
  const posts = loadPosts()
    .filter((p) => !p.data.draft && publishTime(p.data.publishedAt) <= now)
    .sort((a, b) => publishTime(b.data.publishedAt) - publishTime(a.data.publishedAt));

  const rows = posts.map((p) => {
    const date = publishTime(p.data.publishedAt).toISOString().slice(0, 10);
    const title = String(p.data.title || p.slug).replace(/\|/g, "\\|");
    const mdLink = `[markdown](content/blog/${p.slug}.md)`;
    const siteLink = `[article](${SITE_URL}/blog/${p.slug})`;
    const artifacts = artifactCell(p.slug);
    return `| ${date} | ${title} | ${siteLink} (${mdLink}) | ${artifacts} |`;
  });

  return [
    "# 0xadityaa.dev Articles and Research Artifacts",
    "",
    `Public mirror of engineering posts, research notes, benchmark scripts, raw data, and SVG figures published at [0xadityaa.dev/blog](${SITE_URL}/blog).`,
    "",
    "Each folder under `content/research/<slug>/` holds the self-contained scripts, datasets, and raw outputs referenced in the matching post.",
    "",
    "## Published articles",
    "",
    "| Date | Title | Links | Research & artifacts |",
    "| --- | --- | --- | --- |",
    ...rows,
    "",
    "## Directory layout",
    "",
    "- `content/blog/`: Markdown sources for published articles.",
    "- `content/research/`: Research notes, runnable scripts, and raw measurement files.",
    "- `public/images/blog/`: SVG charts and diagrams referenced in articles.",
    "",
  ].join("\n");
}

function collectMirrorFiles() {
  const entries = new Map();
  const draftSlugs = new Set();

  for (const p of loadPosts()) {
    if (p.data.draft) {
      draftSlugs.add(p.slug);
      continue;
    }
    const raw = fs.readFileSync(p.filePath, "utf8");
    const cleaned = stripCrosspostIssue(raw);
    entries.set(`content/blog/${p.slug}.md`, Buffer.from(cleaned, "utf8"));
  }

  const researchRoot = path.join(ROOT, "content", "research");
  for (const file of walkFiles(researchRoot)) {
    const base = path.basename(file.rel);
    if (base === "social.md" || base.startsWith(".")) continue;
    const topSeg = file.rel.split("/")[0].replace(/\.md$/, "");
    if (draftSlugs.has(topSeg)) continue;
    entries.set(`content/research/${file.rel}`, fs.readFileSync(file.abs));
  }

  const imagesRoot = path.join(ROOT, "public", "images", "blog");
  for (const file of walkFiles(imagesRoot)) {
    if (path.basename(file.rel).startsWith(".")) continue;
    entries.set(`public/images/blog/${file.rel}`, fs.readFileSync(file.abs));
  }

  entries.set("README.md", Buffer.from(buildPublicReadme(), "utf8"));
  return entries;
}

function syncIntoDir(targetDir) {
  const desired = collectMirrorFiles();
  const managedPrefixes = ["content/blog/", "content/research/", "public/images/blog/"];
  let written = 0;
  let removed = 0;

  for (const prefix of managedPrefixes) {
    const dir = path.join(targetDir, prefix);
    for (const existing of walkFiles(dir)) {
      const rel = `${prefix}${existing.rel}`;
      if (!desired.has(rel)) {
        if (!DRY_RUN) fs.unlinkSync(existing.abs);
        removed++;
      }
    }
    if (!DRY_RUN) pruneEmptyDirs(dir);
  }

  for (const [rel, buf] of desired.entries()) {
    const dest = path.join(targetDir, rel);
    const same = fs.existsSync(dest) && Buffer.compare(fs.readFileSync(dest), buf) === 0;
    if (same) continue;
    if (!DRY_RUN) {
      fs.mkdirSync(path.dirname(dest), { recursive: true });
      fs.writeFileSync(dest, buf);
    }
    written++;
  }

  return { totalFiles: desired.size, written, removed };
}

function runGit(cwd, gitArgs, envExtra = {}) {
  return execFileSync("git", gitArgs, {
    cwd,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
    env: { ...process.env, ...envExtra },
  }).trim();
}

function pushMirror() {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "blogs-sync-"));
  const remoteUrl =
    USE_SSH || process.env.BLOGS_DEPLOY_KEY
      ? `git@github.com:${PUBLIC_REPO_SLUG}.git`
      : `https://github.com/${PUBLIC_REPO_SLUG}.git`;

  let keyFile = null;
  const gitEnv = {};
  try {
    if (process.env.BLOGS_DEPLOY_KEY && !process.env.GIT_SSH_COMMAND) {
      keyFile = path.join(os.tmpdir(), `blogs-key-${process.pid}`);
      fs.writeFileSync(keyFile, `${process.env.BLOGS_DEPLOY_KEY.trim()}\n`, { mode: 0o600 });
      gitEnv.GIT_SSH_COMMAND = `ssh -i ${keyFile} -o IdentitiesOnly=yes -o StrictHostKeyChecking=accept-new`;
    }

    runGit(os.tmpdir(), ["clone", "--depth", "1", remoteUrl, tmpDir], gitEnv);
    runGit(tmpDir, ["checkout", "-B", "main"], gitEnv);
    const stats = syncIntoDir(tmpDir);
    const status = runGit(tmpDir, ["status", "--porcelain"], gitEnv);
    if (!status) {
      console.log(JSON.stringify({ ...stats, pushed: false, reason: "already up to date" }));
      return;
    }
    if (DRY_RUN) {
      console.log(JSON.stringify({ ...stats, pushed: false, dryRun: true }));
      return;
    }
    runGit(tmpDir, ["config", "user.name", "0xadityaa"], gitEnv);
    runGit(tmpDir, ["config", "user.email", "negandhi.aditya@gmail.com"], gitEnv);
    runGit(tmpDir, ["add", "-A"], gitEnv);
    runGit(tmpDir, ["commit", "-m", "chore(sync): mirror blog posts and research artifacts"], gitEnv);
    runGit(tmpDir, ["push", "-u", "origin", "main"], gitEnv);
    console.log(JSON.stringify({ ...stats, pushed: true }));
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
    if (keyFile) fs.rmSync(keyFile, { force: true });
  }
}

if (TARGET_ARG) {
  const stats = syncIntoDir(TARGET_ARG);
  console.log(JSON.stringify({ ...stats, targetDir: TARGET_ARG, dryRun: DRY_RUN }));
} else if (PUSH) {
  pushMirror();
} else {
  const desired = collectMirrorFiles();
  console.log(JSON.stringify({ totalFiles: desired.size, dryRun: true }));
}
