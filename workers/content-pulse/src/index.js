/**
 * 24/7 Edge Pulse Radar (Cloudflare Workers Cron).
 * Runs every 30 minutes to watch Hacker News AI/LLM stories and ArXiv RSS,
 * then dispatches GitHub Actions `content-factory-pulse` when a fresh breakout hits.
 */

const NICHE_RE = /\b(mcp|agent|agents|memory|rag|eval|evals|caching|kv cache|llm|inference|harness|quantization|context window|claude|gemini|openai)\b/i;

async function findFreshHnBreakout(env) {
  const res = await fetch("https://hacker-news.firebaseio.com/v0/topstories.json");
  if (!res.ok) return null;
  const ids = (await res.json()).slice(0, 20);
  const nowSec = Math.floor(Date.now() / 1000);

  for (const id of ids) {
    const itemRes = await fetch(`https://hacker-news.firebaseio.com/v0/item/${id}.json`);
    if (!itemRes.ok) continue;
    const item = await itemRes.json();
    if (!item?.title || !NICHE_RE.test(item.title)) continue;
    const ageHours = (nowSec - Number(item.time || nowSec)) / 3600;
    if (ageHours > 6 || Number(item.score || 0) < 40) continue;

    const key = `hn:${id}`;
    if (env.PULSE_KV) {
      const seen = await env.PULSE_KV.get(key);
      if (seen) continue;
      await env.PULSE_KV.put(key, "1", { expirationTtl: 60 * 60 * 48 });
    }
    return { id: key, title: item.title, score: item.score, url: item.url || `https://news.ycombinator.com/item?id=${id}` };
  }
  return null;
}

async function dispatchFactory(env, reason) {
  if (!env.GITHUB_DISPATCH_TOKEN) {
    return { ok: false, reason: "Missing GITHUB_DISPATCH_TOKEN secret" };
  }
  const repo = env.GITHUB_REPO || "0xadityaa/Portfolio";
  const res = await fetch(`https://api.github.com/repos/${repo}/dispatches`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${env.GITHUB_DISPATCH_TOKEN}`,
      Accept: "application/vnd.github+json",
      "User-Agent": "content-pulse-worker/1.0",
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      event_type: "content-factory-pulse",
      client_payload: {
        mode: "pulse",
        source: "cloudflare-worker",
        trigger_reason: reason,
      },
    }),
  });
  return { ok: res.ok, status: res.status };
}

export default {
  async scheduled(_event, env, ctx) {
    ctx.waitUntil(
      (async () => {
        const breakout = await findFreshHnBreakout(env);
        if (breakout) {
          await dispatchFactory(env, breakout);
        }
      })()
    );
  },

  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === "/health") {
      return Response.json({ ok: true, service: "content-pulse" });
    }
    if (request.method === "POST" && url.pathname === "/trigger") {
      if (!env.TRIGGER_SECRET || request.headers.get("x-trigger-secret") !== env.TRIGGER_SECRET) {
        return new Response("Unauthorized", { status: 401 });
      }
      const res = await dispatchFactory(env, { manual: true });
      return Response.json(res);
    }
    return new Response("Not found", { status: 404 });
  },
};
