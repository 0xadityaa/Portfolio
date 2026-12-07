#!/usr/bin/env node
/**
 * Launcher: schedules the one strong launch for each freshly scheduled blog post.
 *
 * For every post whose publishedAt is within [now - 2d, now + 8d], has a new-format
 * content/research/<slug>/social.md and is not yet fully recorded in
 * content/analytics/launches.json, it creates these Typefully drafts (Toronto time,
 * relative to the publish day D0; slots already in the past are skipped and logged):
 *
 *   D0    12:00  X Article (cover = card PNG, figures uploaded as PNG embeds)
 *   D0    17:00  Launch thread + link reply, card on post 1, Substack Note
 *   D0+2  09:30  Long post (single X post)
 *   D0+7  19:00  Follow-up 1
 *   D0+14 19:00  Follow-up 2
 *
 * A piece is final once it has a draft id or a skip reason. Skips caused by an API error
 * are marked `retry` and tried again on the next run; to retry any other skip, delete its
 * entry from launches.json.
 *
 * Usage:
 *   node scripts/factory/launch-posts.mjs [--dry-run] [--slug <slug>] [--now <iso>] [--dump-dir <dir>]
 *
 * --dry-run   no uploads, no Typefully writes, no launches.json writes; prints the full plan.
 * --now       pretend it is this instant (to test the window).
 * --dump-dir  also write each X Article markdown to <dir>/<slug>.article.md.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { validateSocialPayload } from "../check-social.mjs";
import { absolutize, loadPosts, publishTime, SITE_URL } from "../lib/posts.mjs";
import { zonedToUtc } from "../lib/schedule.mjs";
import { buildDataCardSvg, renderSvgToPng } from "./render-card-png.mjs";
import { createScheduledPost, createScheduledXArticle, uploadMedia } from "./typefully-client.mjs";

const LAUNCHES_PATH = path.join(process.cwd(), "content", "analytics", "launches.json");
// Live posts relaunched on X: [{ "slug": "...", "date": "YYYY-MM-DD" }]. The date is D0 (Toronto).
const RELAUNCH_PATH = path.join(process.cwd(), "content", "analytics", "relaunch-queue.json");
const RESEARCH_DIR = path.join(process.cwd(), "content", "research");
const PUBLIC_DIR = path.join(process.cwd(), "public");
const REPO_TREE = "https://github.com/0xadityaa/Portfolio/tree/main/content/research";
const TAG = "factory-launch";
const DAY_MS = 86_400_000;
const WINDOW_BEFORE_DAYS = 2;
const WINDOW_AFTER_DAYS = 8;

function readJson(p, fallback) {
  if (!fs.existsSync(p)) return fallback;
  return JSON.parse(fs.readFileSync(p, "utf8"));
}

function writeJson(p, data) {
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, JSON.stringify(data, null, 2) + "\n");
}

// ---------------------------------------------------------------------------
// social.md parsing
// ---------------------------------------------------------------------------

/** Split a social.md into { lowercased heading: body }. */
function parseSections(markdown) {
  const sections = {};
  let key = null;
  for (const line of markdown.replace(/\r\n/g, "\n").split("\n")) {
    const heading = line.match(/^##\s+(.+?)\s*$/);
    if (heading) {
      key = heading[1].toLowerCase();
      sections[key] = [];
    } else if (key) {
      sections[key].push(line);
    }
  }
  return Object.fromEntries(Object.entries(sections).map(([k, v]) => [k, v.join("\n").trim()]));
}

function findSection(sections, prefix) {
  const key = Object.keys(sections).find((k) => k.startsWith(prefix));
  return key ? sections[key] : "";
}

/** Returns null for old-format files that have no `## Launch thread`. */
export function parseSocial(markdown) {
  const sections = parseSections(markdown);
  const launch = findSection(sections, "launch thread");
  if (!launch) return null;

  const thread = launch
    .split(/^\s*-{3,}\s*$/m)
    .map((post) => post.replace(/\[image:[^\]]*\]/gi, "").replace(/\n{3,}/g, "\n\n").trim())
    .filter(Boolean);

  const articleBlock = findSection(sections, "x article");
  const articleTitle = (articleBlock.match(/^\s*title:\s*(.+?)\s*$/im) || [])[1] || "";

  // "1. (+7 days) text"; continuation lines join the previous item.
  const followUps = [];
  for (const line of findSection(sections, "follow").split("\n")) {
    const item = line.match(/^\s*(\d+)[.)]\s*(?:\(\+\s*(\d+)\s*days?\)\s*)?(.*)$/i);
    if (item) {
      followUps.push({ index: Number(item[1]), days: item[2] ? Number(item[2]) : null, text: item[3].trim() });
    } else if (line.trim() && followUps.length) {
      followUps[followUps.length - 1].text += `\n${line.trim()}`;
    }
  }
  followUps.forEach((f, i) => {
    if (f.days == null) f.days = i === 0 ? 7 : 14;
  });

  return {
    card: findSection(sections, "card"),
    thread,
    linkReply: findSection(sections, "link reply"),
    longPost: findSection(sections, "long post"),
    articleTitle,
    followUps,
    substackNote: findSection(sections, "substack note"),
  };
}

// ---------------------------------------------------------------------------
// Card
// ---------------------------------------------------------------------------

/**
 * Heuristic card spec from the `## Card` prose. Hero = first quoted string with a digit.
 * Quoted "a / b" strings become bars (pct = a / b); other quoted strings label them.
 * Falls back to the post's socialTitle when the section has no quoted numbers.
 */
export function cardSpec(cardText, post) {
  const quoted = [...String(cardText).matchAll(/["\u201c]([^"\u201d]{1,70})["\u201d]/g)].map((m) => m[1].trim());
  const withDigit = quoted.filter((q) => /\d/.test(q) && !/\.\.\.|\?/.test(q));
  let hero = withDigit.find((q) => q.length <= 20) || "";
  let longHero = "";
  if (!hero && withDigit[0]) {
    // A sentence, not a stat: lead with its first number and keep the sentence as the subline.
    const number = withDigit[0].match(/[$]?\d[\d.,]*(?:\s*to\s*\d[\d.,]*)?\s*(?:%|x|points?|tokens?|ms)?/i);
    hero = number ? number[0].trim() : withDigit[0];
    longHero = withDigit[0];
  }
  if (!hero) hero = String(post.data.socialTitle || post.data.title);
  const ratios = quoted.filter((q) => /^\$?[\d.,]+%?\s*\/\s*\$?[\d.,]+%?$/.test(q));
  const rest = quoted.filter((q) => q !== hero && q !== longHero && !ratios.includes(q) && !/^(order|slot)\b/i.test(q));
  const barLabels = rest.filter((q) => q.length <= 22);
  const num = (s) => Number(String(s).replace(/[^\d.]/g, ""));
  const bars = (ratios.length > 1 ? ratios : []).slice(0, 3).map((q, i) => {
    const [a, b] = q.split("/");
    return { label: barLabels[i] || "", valueText: q, pct: num(b) > 0 ? (num(a) / num(b)) * 100 : 50, highlight: i === 0 };
  });
  const subline = longHero || rest.find((q) => q.length > 22) || "Measured, with code and data in the post";
  return {
    heroStat: hero.slice(0, 28),
    headline: String(post.data.title || post.data.socialTitle).slice(0, 72),
    subline: subline.slice(0, 80),
    bars,
  };
}

// ---------------------------------------------------------------------------
// Blog body -> X Article markdown
// ---------------------------------------------------------------------------

const TEX_SYMBOLS = {
  to: "→", rightarrow: "→", cdot: "·", times: "×", approx: "≈", leq: "<=", le: "<=",
  geq: ">=", ge: ">=", neq: "!=", ne: "!=", varepsilon: "\u03b5", tau: "\u03c4", dots: "...", bigl: "", bigr: "", in: "in", sum: "Σ", prod: "Π", infty: "infinity", pm: "±", mid: "|",
  lVert: "||", rVert: "||", Delta: "Δ", delta: "δ", alpha: "α", beta: "β", gamma: "γ",
  lambda: "λ", mu: "μ", sigma: "σ", theta: "θ", epsilon: "ε", pi: "π",
  left: "", right: "", quad: " ", qquad: " ",
};

/** LaTeX (the subset the posts use) to readable plain text: 0.95^{14} -> 0.95^14. */
export function texToPlain(tex) {
  let s = String(tex).trim().replace(/\\\{/g, "\u0001").replace(/\\\}/g, "\u0002");
  let prev;
  do {
    prev = s;
    s = s
      .replace(/\\(?:text|mathrm|mathbf|mathit|operatorname|textbf)\{([^{}]*)\}/g, "$1")
      .replace(/\\frac\{([^{}]*)\}\{([^{}]*)\}/g, (_m, a, b) => {
        const wrap = (t) => (/^[\w.]+$/.test(t.trim()) ? t.trim() : `(${t.trim()})`);
        return `${wrap(a)}/${wrap(b)}`;
      })
      .replace(/\\hat\{([^{}]*)\}/g, "$1-hat")
      .replace(/\\bar\{([^{}]*)\}/g, "$1-bar")
      .replace(/\\sqrt\{([^{}]*)\}/g, "sqrt($1)")
      .replace(/([_^])\{([^{}]*)\}/g, (_m, op, body) =>
        /^[\w.]+$/.test(body.trim()) ? `${op}${body.trim()}` : `${op}(${body.trim()})`
      );
  } while (s !== prev);
  s = s
    .replace(/\\\|/g, "||")
    .replace(/\\[,;:! ]/g, " ")
    .replace(/\\([a-zA-Z]+)/g, (_m, name) => (name in TEX_SYMBOLS ? TEX_SYMBOLS[name] : name))
    .replace(/[{}]/g, "")
    .replace(/\u0001/g, "{")
    .replace(/\u0002/g, "}");
  return s.replace(/[ \t]+/g, " ").trim();
}

function convertMath(markdown) {
  const out = [];
  let inCode = false;
  let block = null;
  for (const line of markdown.split("\n")) {
    if (block === null && /^\s*(```|~~~)/.test(line)) inCode = !inCode;
    if (inCode) {
      out.push(line);
      continue;
    }
    if (/^\s*\$\$\s*$/.test(line)) {
      if (block === null) {
        block = [];
      } else {
        out.push(texToPlain(block.join(" ")));
        block = null;
      }
      continue;
    }
    if (block !== null) {
      block.push(line);
      continue;
    }
    out.push(line.replace(/\$\$(.+?)\$\$/g, (_m, tex) => texToPlain(tex)));
  }
  return out.join("\n");
}

function splitRow(line) {
  return line.trim().replace(/^\|/, "").replace(/\|$/, "").split("|").map((c) => c.trim());
}

/** X Articles have no tables: one bullet per row, "Col: value; Col: value". */
function convertTables(markdown) {
  const lines = markdown.split("\n");
  const out = [];
  let inCode = false;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (/^\s*(```|~~~)/.test(line)) inCode = !inCode;
    const next = lines[i + 1] || "";
    if (!inCode && /^\s*\|/.test(line) && /^\s*\|?\s*:?-{3,}:?\s*(\|\s*:?-{3,}:?\s*)*\|?\s*$/.test(next)) {
      const header = splitRow(line);
      i += 2;
      while (i < lines.length && /^\s*\|/.test(lines[i])) {
        const cells = splitRow(lines[i]);
        out.push(`- ${header.map((h, c) => `${h}: ${cells[c] ?? ""}`).join("; ")}`);
        i++;
      }
      i--;
      continue;
    }
    out.push(line);
  }
  return out.join("\n");
}

function plainCaption(caption) {
  return String(caption || "").replace(/\[([^\]]+)\]\([^)]*\)/g, "$1").replace(/`/g, "").trim();
}

/**
 * Convert a blog body into X Article markdown. `resolveImage(src)` returns a Typefully
 * media id (or a placeholder in dry runs); when it throws or returns null the figure is
 * replaced by a line linking to the blog post.
 */
export async function bodyToArticle({ body, title, slug, resolveImage }) {
  const postUrl = `${SITE_URL}/blog/${slug}`;
  let md = body.replace(/\r\n/g, "\n").trim();
  md = md.replace(/^##\s+The short version\s*\n+/im, "");
  md = convertTables(convertMath(md));

  const out = [];
  let inCode = false;
  for (const line of md.split("\n")) {
    if (/^\s*(```|~~~)/.test(line)) inCode = !inCode;
    const img = !inCode && line.match(/^!\[(.*?)\]\((\S+?)(?:\s+"(.*)")?\)\s*$/);
    if (!img) {
      out.push(line);
      continue;
    }
    const [, alt, src, caption] = img;
    const note = plainCaption(caption) || alt;
    let mediaId = null;
    try {
      mediaId = await resolveImage(src);
    } catch (err) {
      console.warn(`  figure ${src} replaced by a link: ${err.message}`);
    }
    if (mediaId) {
      out.push(`<typ:media media_id="${mediaId}" />`, "", note ? `*${note}*` : "");
    } else {
      out.push(`*Figure: ${note} The chart is in the [full post](${postUrl}).*`);
    }
  }

  const closing = `The full post, with every figure and the caveats, is at ${postUrl}. The code, data and raw outputs are in the repo: ${REPO_TREE}/${slug}`;
  return `# ${title}\n\n${absolutize(out.join("\n")).replace(/\n{3,}/g, "\n\n").trim()}\n\n${closing}\n`;
}

// ---------------------------------------------------------------------------
// Scheduling
// ---------------------------------------------------------------------------

function torontoDate(instant) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Toronto", dateStyle: "short" }).format(instant);
}

function addDays(date, days) {
  return new Date(new Date(`${date}T12:00:00Z`).getTime() + days * DAY_MS).toISOString().slice(0, 10);
}

function draftTitle(slug, piece) {
  const prefix = "launch / ";
  const suffix = ` / ${piece}`;
  return `${prefix}${slug.slice(0, 80 - prefix.length - suffix.length)}${suffix}`;
}

function planPost(post, social, now) {
  const slug = post.slug;
  const d0 = torontoDate(post.launchAt);
  const at = (days, time) => zonedToUtc(addDays(d0, days), time);
  const blogUrl = `${SITE_URL}/blog/${slug}`;
  const fill = (text) => String(text).replace(/<BLOG_URL>/g, blogUrl);

  const pieces = [
    { piece: "article", when: at(0, "12:00"), kind: "x_article", title: social.articleTitle || post.data.socialTitle || post.data.title },
    {
      piece: "thread",
      when: at(0, "17:00"),
      kind: "thread",
      posts: social.linkReply ? [...social.thread, fill(social.linkReply)] : [...social.thread],
      substackNote: social.substackNote ? fill(social.substackNote) : null,
    },
  ];
  if (social.longPost) pieces.push({ piece: "long", when: at(2, "09:30"), kind: "long", posts: [fill(social.longPost)] });
  for (const f of social.followUps.slice(0, 2)) {
    if (f.text) pieces.push({ piece: `followup-${f.index}`, when: at(f.days, "19:00"), kind: "post", posts: [fill(f.text)] });
  }
  return pieces.map((p) => ({ ...p, past: p.when.getTime() <= now.getTime() + 60_000 }));
}

async function main() {
  const args = process.argv.slice(2);
  const dryRun = args.includes("--dry-run");
  const argAfter = (flag) => (args.includes(flag) ? args[args.indexOf(flag) + 1] : null);
  const onlySlug = argAfter("--slug");
  const dumpDir = argAfter("--dump-dir");
  const now = argAfter("--now") ? new Date(argAfter("--now")) : new Date();

  const launches = readJson(LAUNCHES_PATH, { version: 1, launches: {} });
  launches.launches = launches.launches || {};
  const save = () => {
    if (dryRun) return;
    launches.updatedAt = new Date().toISOString();
    writeJson(LAUNCHES_PATH, launches);
  };

  const from = now.getTime() - WINDOW_BEFORE_DAYS * DAY_MS;
  const to = now.getTime() + WINDOW_AFTER_DAYS * DAY_MS;
  const relaunchDates = new Map(
    (readJson(RELAUNCH_PATH, { relaunches: [] }).relaunches || []).map((r) => [r.slug, r.date])
  );
  const posts = loadPosts()
    .filter((p) => !p.data.draft && (!onlySlug || p.slug === onlySlug))
    .map((p) => {
      // A queued relaunch replaces the publish day as D0, but only once the post is live by then.
      const published = publishTime(p.data.publishedAt);
      const relaunch = relaunchDates.get(p.slug);
      const relaunchAt = relaunch ? zonedToUtc(relaunch, "09:00") : null;
      p.launchAt = relaunchAt && relaunchAt >= published ? relaunchAt : published;
      return p;
    })
    .filter((p) => {
      const t = p.launchAt.getTime();
      return t >= from && t <= to;
    })
    .sort((a, b) => a.launchAt - b.launchAt);

  const summary = [];

  for (const post of posts) {
    const slug = post.slug;
    const socialPath = path.join(RESEARCH_DIR, slug, "social.md");
    if (!fs.existsSync(socialPath)) continue;
    const social = parseSocial(fs.readFileSync(socialPath, "utf8"));
    if (!social) continue;

    const record = launches.launches[slug] || { publishedAt: post.data.publishedAt, pieces: {}, skipped: {} };
    record.pieces = record.pieces || {};
    record.skipped = record.skipped || {};
    const todo = planPost(post, social, now).filter(
      (p) => !record.pieces[p.piece] && !(record.skipped[p.piece] && !record.skipped[p.piece].retry)
    );
    if (todo.length === 0) continue;

    console.log(`\n== ${slug} (publishes ${post.data.publishedAt}) ==`);
    const skip = (piece, reason, retry = false) => {
      console.log(`  skip ${piece}: ${reason}`);
      record.skipped[piece] = { reason, at: new Date().toISOString(), ...(retry ? { retry: true } : {}) };
    };

    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "launch-"));
    const uploads = new Map();
    const spec = cardSpec(social.card, post);
    const cardSvg = buildDataCardSvg(spec);
    // Render + upload once per image, reuse the media id across pieces.
    const upload = async (key, render) => {
      if (!uploads.has(key)) {
        const file = path.join(tmp, `${key.replace(/[^\w.-]/g, "_")}.png`);
        render(file);
        uploads.set(key, await uploadMedia(file));
      }
      return uploads.get(key);
    };
    const cardMedia = () => upload("card", (file) => renderSvgToPng({ svgString: cardSvg, outPath: file }));
    const figureMedia = (src) => {
      const svgPath = path.join(PUBLIC_DIR, src.replace(/^\//, ""));
      if (!/\.svg$/i.test(svgPath) || !fs.existsSync(svgPath)) throw new Error(`not a local SVG: ${src}`);
      return upload(`fig-${path.basename(svgPath, ".svg")}`, (file) => renderSvgToPng({ svgPath, outPath: file }));
    };
    const placeholderMedia = async (src) => `<media:fig-${path.basename(src, ".svg")}>`;
    if (dryRun) console.log(`  card spec: ${JSON.stringify(spec)}`);

    for (const item of todo) {
      const label = `${item.piece} @ ${item.when.toISOString()}`;
      const title = draftTitle(slug, item.piece);
      if (item.past) {
        skip(item.piece, `slot ${item.when.toISOString()} already in the past`);
        continue;
      }
      try {
        let draft = null;
        if (item.kind === "x_article") {
          // Validate first with placeholder media ids so a bad body costs no uploads.
          const preview = await bodyToArticle({ body: post.content, title: item.title, slug, resolveImage: placeholderMedia });
          const errors = validateSocialPayload({ kind: "x_article", articleMarkdown: preview });
          if (errors.length) {
            skip(item.piece, `social:check failed: ${errors.join("; ")}`);
            continue;
          }
          if (dumpDir) {
            fs.mkdirSync(dumpDir, { recursive: true });
            fs.writeFileSync(path.join(dumpDir, `${slug}.article.md`), preview);
          }
          if (dryRun) {
            console.log(`  PLAN ${label} [${title}] cover=<media:card>\n${preview.replace(/^/gm, "    | ")}`);
            continue;
          }
          const coverMediaId = await cardMedia();
          const markdown = await bodyToArticle({ body: post.content, title: item.title, slug, resolveImage: figureMedia });
          const finalErrors = validateSocialPayload({ kind: "x_article", articleMarkdown: markdown });
          if (finalErrors.length) {
            skip(item.piece, `social:check failed: ${finalErrors.join("; ")}`);
            continue;
          }
          draft = await createScheduledXArticle({
            markdown,
            coverMediaId,
            title,
            tags: [TAG],
            publishAt: item.when.toISOString(),
          });
        } else {
          const errors = validateSocialPayload({ kind: item.kind, posts: item.posts, substackNote: item.substackNote });
          if (errors.length) {
            skip(item.piece, `social:check failed: ${errors.join("; ")}`);
            continue;
          }
          if (dryRun) {
            console.log(
              `  PLAN ${label} [${title}] media=${item.piece === "thread" ? "<media:card> on post 1" : "none"}\n` +
                item.posts.map((t, i) => `    post ${i + 1}: ${t.replace(/\n/g, "\n            ")}`).join("\n") +
                (item.substackNote ? `\n    substack: ${item.substackNote.replace(/\n/g, "\n              ")}` : "")
            );
            continue;
          }
          draft = await createScheduledPost({
            xPosts: item.posts,
            substackNote: item.substackNote,
            mediaIds: item.piece === "thread" ? [await cardMedia()] : [],
            title,
            tags: [TAG],
            publishAt: item.when.toISOString(),
          });
        }
        record.pieces[item.piece] = { draftId: draft.id, scheduledFor: item.when.toISOString(), title };
        delete record.skipped[item.piece];
        console.log(`  scheduled ${label} -> draft ${draft.id}`);
        launches.launches[slug] = record;
        save(); // after every draft, so a crash never reschedules one
      } catch (err) {
        skip(item.piece, `error: ${err.message}`, true);
      }
    }

    fs.rmSync(tmp, { recursive: true, force: true });
    if (!dryRun) {
      record.updatedAt = new Date().toISOString();
      launches.launches[slug] = record;
      save();
    }
    summary.push({ slug, scheduled: Object.keys(record.pieces), skipped: Object.keys(record.skipped) });
  }

  console.log(`\n${JSON.stringify({ ok: true, dryRun, postsInWindow: posts.length, launches: summary })}`);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
