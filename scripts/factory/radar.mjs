#!/usr/bin/env node
/**
 * Autonomous Trend, Outlier & VIP Reply Radar.
 * Polls X niche queries + VIP watchlist, Hacker News, and ArXiv, then matches
 * findings against verified measurements in content/blog & content/research.
 *
 * Usage:
 *   node scripts/factory/radar.mjs [--dry-run] [--out /tmp/factory-radar.json]
 */
import fs from "node:fs";
import path from "node:path";
import { buildEvidenceIndex, findRelevantEvidence } from "./evidence-index.mjs";
import { createXClient, enrichWithFxTwitter, getUserRecentTweets } from "./x-client.mjs";

const WATCHLIST_PATH = path.join(process.cwd(), "content", "analytics", "vip-watchlist.json");
const WEIGHTS_PATH = path.join(process.cwd(), "content", "analytics", "strategy-weights.json");
const SEEN_PATH = path.join(process.cwd(), "content", "analytics", "seen-trends.json");

const NICHE_KEYWORDS = /\b(mcp|agent|agents|memory|rag|eval|evals|caching|kv cache|llm|inference|harness|quantization|context window|claude|gemini|openai|token)\b/i;

function readJson(filePath, fallback) {
  if (!fs.existsSync(filePath)) return fallback;
  return JSON.parse(fs.readFileSync(filePath, "utf8"));
}

async function fetchHackerNewsSignals(limit = 25) {
  try {
    const idsRes = await fetch("https://hacker-news.firebaseio.com/v0/topstories.json");
    if (!idsRes.ok) return [];
    const ids = (await idsRes.json()).slice(0, limit);
    const items = await Promise.all(
      ids.map(async (id) => {
        try {
          const r = await fetch(`https://hacker-news.firebaseio.com/v0/item/${id}.json`);
          return r.ok ? await r.json() : null;
        } catch {
          return null;
        }
      })
    );
    return items
      .filter((it) => it && it.title && NICHE_KEYWORDS.test(it.title))
      .map((it) => ({
        source: "hackernews",
        id: `hn:${it.id}`,
        title: it.title,
        url: it.url || `https://news.ycombinator.com/item?id=${it.id}`,
        score: Number(it.score || 0) + Number(it.descendants || 0) * 1.5,
      }));
  } catch {
    return [];
  }
}

async function fetchArxivSignals() {
  try {
    const res = await fetch("https://rss.arxiv.org/rss/cs.AI+cs.CL");
    if (!res.ok) return [];
    const xml = await res.text();
    const items = [...xml.matchAll(/<item>[\s\S]*?<title><!\[CDATA\[([\s\S]*?)\]\]><\/title>[\s\S]*?<link>(.*?)<\/link>/g)];
    return items
      .slice(0, 30)
      .map((m) => ({ title: m[1].replace(/\s+/g, " ").trim(), url: m[2].trim() }))
      .filter((it) => NICHE_KEYWORDS.test(it.title))
      .slice(0, 6)
      .map((it) => ({
        source: "arxiv",
        id: `arxiv:${it.url.split("/").pop()}`,
        title: it.title,
        url: it.url,
        score: 60,
      }));
  } catch {
    return [];
  }
}

async function fetchGrokTrendCheck(candidates) {
  const apiKey = process.env.XAI_API_KEY;
  if (!apiKey || candidates.length === 0) return null;
  try {
    const res = await fetch("https://api.x.ai/v1/chat/completions", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: "grok-3-mini",
        messages: [
          {
            role: "system",
            content: "Rank the top 3 trending AI engineering / agent infra items below by debate intensity and practitioner utility. Return JSON: {\"top_ids\": [...], \"angle\": \"...\"}.",
          },
          {
            role: "user",
            content: JSON.stringify(candidates.slice(0, 8)),
          },
        ],
        temperature: 0.2,
      }),
    });
    if (!res.ok) return null;
    const data = await res.json();
    return data?.choices?.[0]?.message?.content || null;
  } catch {
    return null;
  }
}

function scoreXCandidate(tweet, topicWeights) {
  const views = Math.max(tweet.views || 0, 1);
  const followers = Math.max(tweet.followers || 100, 1);
  const likes = Math.max(tweet.likes || 0, 1);
  const bmLike = (tweet.bookmarks || 0) / likes;
  const vf = views / followers;
  let topicBoost = 1.0;
  for (const [topic, weight] of Object.entries(topicWeights || {})) {
    const kw = topic.split("-")[0];
    if (tweet.text.toLowerCase().includes(kw)) topicBoost = Math.max(topicBoost, weight);
  }
  const ageHours = tweet.created_at
    ? Math.max(1, (Date.now() - new Date(tweet.created_at).getTime()) / 3600_000)
    : 12;
  if (ageHours > 44) return 0; // Respect 48h X novelty decay window
  const freshness = Math.max(0.2, 1 - ageHours / 48);
  const verifiedBoost = tweet.author_verified ? 1.3 : 0.85;
  const tierBoost = followers >= 500 && followers <= 60_000 ? 1.15 : 1.0;
  return Number(((vf * 10 + Math.log10(views) * 20) * (1 + bmLike) * topicBoost * freshness * verifiedBoost * tierBoost).toFixed(2));
}

export async function runRadar({
  maxVipAccounts = 6,
  vipPriorities = [],
  focusTopic = null,
  dryRun = false,
} = {}) {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const watchlist = readJson(WATCHLIST_PATH, { accounts: [] });
  const weights = readJson(WEIGHTS_PATH, { topic_weights: {} });
  const seen = new Set(readJson(SEEN_PATH, { ids: [] }).ids || []);
  const evidenceIndex = buildEvidenceIndex();
  const prioritySet = new Set((vipPriorities || []).map((h) => String(h).replace(/^@/, "").toLowerCase()));

  const [hnSignals, arxivSignals] = await Promise.all([
    fetchHackerNewsSignals(20),
    fetchArxivSignals(),
  ]);

  const xCandidates = [];
  let xWarning = null;
  try {
    const x = createXClient();
    const vipSorted = [...watchlist.accounts]
      .sort((a, b) => {
        const ap = prioritySet.has(a.handle.toLowerCase()) ? 1 : 0;
        const bp = prioritySet.has(b.handle.toLowerCase()) ? 1 : 0;
        if (bp !== ap) return bp - ap;
        if (focusTopic) {
          const am = (a.topics || []).includes(focusTopic) ? 1 : 0;
          const bm = (b.topics || []).includes(focusTopic) ? 1 : 0;
          if (bm !== am) return bm - am;
        }
        const aw = (a.weight || 1) * (a.verified === false ? 0.85 : 1.1);
        const bw = (b.weight || 1) * (b.verified === false ? 0.85 : 1.1);
        return bw - aw;
      })
      .slice(0, dryRun ? 2 : maxVipAccounts);

    let xCallIndex = 0;
    for (const vip of vipSorted) {
      try {
        if (xCallIndex > 0) await sleep(1500);
        xCallIndex++;
        const tweets = await getUserRecentTweets(x, vip.handle, 4);
        for (const t of tweets.slice(0, 2)) {
          if (seen.has(`x:${t.id}`)) continue;
          const enriched = await enrichWithFxTwitter(vip.handle, t.id);
          if (!enriched) continue;
          const score = scoreXCandidate(enriched, weights.topic_weights);
          if (score > 0) {
            xCandidates.push({
              ...enriched,
              format: enriched.detected_format,
              source: "vip",
              vip_tier: vip.tier,
              score,
              evidence: findRelevantEvidence(enriched.text, evidenceIndex, 2),
            });
          }
        }
      } catch {
        // Keep moving if one handle search hits transient empty/rate limit
      }
    }

    const queries = [
      '"MCP" tokens min_faves:20',
      '"agent memory" min_faves:25',
      '"prompt caching" min_faves:20',
      '"LLM eval" OR "LLM judge" min_faves:20',
    ];
    const querySubset = dryRun ? queries.slice(0, 1) : queries.slice(0, 2);
    for (const q of querySubset) {
      try {
        if (xCallIndex > 0) await sleep(1500);
        xCallIndex++;
        const res = await x.search(q, 8, "Top");
        for (const t of res.slice(0, 4)) {
          if (seen.has(`x:${t.id}`)) continue;
          const enriched = await enrichWithFxTwitter(t.author, t.id);
          if (!enriched) continue;
          const score = scoreXCandidate(enriched, weights.topic_weights);
          if (score > 0) {
            xCandidates.push({
              ...enriched,
              format: enriched.detected_format,
              source: "search",
              score,
              evidence: findRelevantEvidence(enriched.text, evidenceIndex, 2),
            });
          }
        }
      } catch {}
    }
  } catch (err) {
    xWarning = err.message;
  }

  // Deduplicate X candidates by tweet ID
  const uniqueX = [...new Map(xCandidates.map((c) => [c.id, c])).values()].sort((a, b) => b.score - a.score);
  const formatDistribution = {};
  for (const c of uniqueX) {
    const f = c.format || "short";
    formatDistribution[f] = (formatDistribution[f] || 0) + 1;
  }

  const replyOpportunities = uniqueX
    .filter((c) => c.evidence.length > 0 || c.source === "vip")
    .slice(0, 8);

  const quoteOpportunities = uniqueX
    .filter((c) => c.views >= 2500 && c.evidence.length > 0)
    .slice(0, 3);

  const pillarCandidates = [
    ...hnSignals.filter((h) => !seen.has(h.id)),
    ...arxivSignals.filter((a) => !seen.has(a.id)),
  ]
    .sort((a, b) => b.score - a.score)
    .slice(0, 5)
    .map((item) => ({
      ...item,
      evidence: findRelevantEvidence(item.title, evidenceIndex, 2),
    }));

  const grokNote = dryRun ? null : await fetchGrokTrendCheck([...quoteOpportunities, ...pillarCandidates]);

  return {
    generatedAt: new Date().toISOString(),
    xWarning,
    grokNote,
    format_distribution: formatDistribution,
    quote_opportunities: quoteOpportunities,
    reply_opportunities: replyOpportunities,
    pillar_candidates: pillarCandidates,
  };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const dryRun = process.argv.includes("--dry-run");
  const outIdx = process.argv.indexOf("--out");
  const outPath = outIdx >= 0 ? process.argv[outIdx + 1] : null;
  const result = await runRadar({ dryRun });
  if (outPath) {
    fs.writeFileSync(outPath, JSON.stringify(result, null, 2));
    console.log(`Radar wrote ${outPath}`);
  } else {
    console.log(
      JSON.stringify(
        {
          generatedAt: result.generatedAt,
          xWarning: result.xWarning,
          quotes: result.quote_opportunities.length,
          replies: result.reply_opportunities.length,
          pillars: result.pillar_candidates.length,
          topQuote: result.quote_opportunities[0]?.url || null,
          topReply: result.reply_opportunities[0]?.url || null,
          topPillar: result.pillar_candidates[0]?.title || null,
        },
        null,
        2
      )
    );
  }
}
