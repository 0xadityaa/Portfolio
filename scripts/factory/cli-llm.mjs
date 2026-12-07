/** Shared helpers for calling the agent CLIs and parsing their JSON answers. */
import { execFileSync } from "node:child_process";

export function parseJsonBlock(rawText) {
  const txt = String(rawText || "").trim();
  const fenced = txt.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1].trim() : txt;
  const firstBrace = candidate.indexOf("{");
  const lastBrace = candidate.lastIndexOf("}");
  if (firstBrace < 0 || lastBrace <= firstBrace) {
    throw new Error("Model output did not contain valid JSON");
  }
  return JSON.parse(candidate.slice(firstBrace, lastBrace + 1));
}

const FALLBACK_ORDERS = {
  claude: ["claude", "gemini", "opencode"],
  gemini: ["gemini", "claude", "opencode"],
  opencode: ["opencode", "claude", "gemini"],
};

const RUNNERS = {
  claude: (prompt, opts) => execFileSync("claude", ["-p", prompt], opts),
  gemini: (prompt, opts) => execFileSync("gemini", ["--skip-trust", "-p", prompt], opts),
  opencode: (prompt, opts) => execFileSync("opencode", ["run", prompt], opts),
};

function buildExecOpts(opts = {}) {
  return {
    encoding: "utf8",
    maxBuffer: 4 * 1024 * 1024,
    timeout: Number(opts.timeoutMs ?? 180_000),
  };
}

function getChain(provider) {
  const chain = FALLBACK_ORDERS[provider];
  if (!chain) {
    throw new Error(`Unknown CLI provider: ${provider}`);
  }
  return chain;
}

/** Run a prompt against `provider`, falling back across all configured agent CLIs on failure. */
export function runCliPrompt(provider, prompt, opts = {}) {
  const chain = getChain(provider);
  const execOpts = buildExecOpts(opts);
  const errors = [];

  for (const name of chain) {
    try {
      const out = RUNNERS[name](prompt, execOpts);
      if (String(out || "").trim()) return out;
      errors.push(`${name}: empty output`);
    } catch (err) {
      errors.push(`${name}: ${String(err?.message || err).split("\n")[0]}`);
    }
  }

  throw new Error(`All CLI providers failed (${errors.join("; ")})`);
}

/**
 * Run a prompt and parse JSON from the output, falling back to the next CLI if a
 * provider exits 0 with a non-JSON quota/rate-limit banner or malformed output.
 */
export function runCliJson(provider, prompt, opts = {}) {
  const chain = getChain(provider);
  const execOpts = buildExecOpts(opts);
  const errors = [];

  for (const name of chain) {
    try {
      const raw = RUNNERS[name](prompt, execOpts);
      return parseJsonBlock(raw);
    } catch (err) {
      errors.push(`${name}: ${String(err?.message || err).split("\n")[0]}`);
    }
  }

  throw new Error(`All CLI providers failed to return valid JSON (${errors.join("; ")})`);
}
