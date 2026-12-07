/** Shared helpers for calling the agent CLIs and parsing their JSON answers. */
import { execFileSync } from "node:child_process";

export function parseJsonBlock(rawText) {
  const txt = String(rawText || "").trim();
  const fenced = txt.match(/```json\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1].trim() : txt;
  const firstBrace = candidate.indexOf("{");
  const lastBrace = candidate.lastIndexOf("}");
  if (firstBrace < 0 || lastBrace <= firstBrace) {
    throw new Error("Model output did not contain valid JSON");
  }
  return JSON.parse(candidate.slice(firstBrace, lastBrace + 1));
}

const OPTS = { encoding: "utf8", maxBuffer: 4 * 1024 * 1024, timeout: 180_000 };

export function runCliPrompt(provider, prompt) {
  if (provider === "claude") return execFileSync("claude", ["-p", prompt], OPTS);
  if (provider === "gemini") {
    try {
      return execFileSync("gemini", ["--skip-trust", "-p", prompt], OPTS);
    } catch {
      return execFileSync("claude", ["-p", prompt], OPTS);
    }
  }
  if (provider === "opencode") {
    try {
      return execFileSync("opencode", ["run", prompt], OPTS);
    } catch {
      return execFileSync("claude", ["-p", prompt], OPTS);
    }
  }
  throw new Error(`Unknown CLI provider: ${provider}`);
}
