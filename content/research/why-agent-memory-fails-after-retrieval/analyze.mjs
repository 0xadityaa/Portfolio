#!/usr/bin/env node
/**
 * Recomputes Wilson 95% intervals, exact two-sided binomial sign tests, and
 * 3-volume uncached token costs from benchmark_runs.json.
 *
 * Usage:
 *   node content/research/why-agent-memory-fails-after-retrieval/analyze.mjs
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const DIR = path.dirname(fileURLToPath(import.meta.url));
const data = JSON.parse(fs.readFileSync(path.join(DIR, "benchmark_runs.json"), "utf8"));

function wilson(ok, n, z = 1.959963984540054) {
  if (!n) return [0, 0, 0];
  const p = ok / n;
  const denom = 1 + (z * z) / n;
  const center = (p + (z * z) / (2 * n)) / denom;
  const half = (z * Math.sqrt((p * (1 - p) + (z * z) / (4 * n)) / n)) / denom;
  return [p * 100, (center - half) * 100, (center + half) * 100];
}

function signTestP(fixed, broken) {
  const n = fixed + broken;
  if (n === 0) return 1;
  const k = Math.min(fixed, broken);
  let comb = 1;
  let tail = Math.pow(0.5, n);
  for (let i = 1; i <= k; i++) {
    comb = (comb * (n - i + 1)) / i;
    tail += comb * Math.pow(0.5, n);
  }
  return Math.min(1, 2 * tail);
}

const pctStr = (ok, n) => {
  const [m, lo, hi] = wilson(ok, n);
  return `${m.toFixed(1)}% (${ok}/${n}, 95% CI ${lo.toFixed(1)}% to ${hi.toFixed(1)}%)`;
};

const usd = (n) => `$${n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const lines = [];
lines.push("# Agent Memory Post-Retrieval & Write-Path Benchmark Analysis", "");

const s = data.sonnet_400_live_temporal;
lines.push("## 1. Same 72.0% retrieval, before vs after date stamping + header rule (Sonnet, n=400)", "");
lines.push(`- Overall undated: ${pctStr(s.nodates.total.ok, s.nodates.total.n)}`);
lines.push(`- Overall dated + header sentence: ${pctStr(s.dated_with_rule.total.ok, s.dated_with_rule.total.n)}`);
lines.push(`- Paired sign test: ${s.paired_fixed} fixed, ${s.paired_broken} broken, p = ${signTestP(s.paired_fixed, s.paired_broken).toExponential(2)}`);
lines.push("");
lines.push("| LoCoMo category | Undated | Dated + rule | Delta (pp) |");
lines.push("| --- | --- | --- | --- |");
for (const [k, label] of [
  ["temporal", "Temporal (n=99)"],
  ["multi_hop", "Multi-hop (n=78)"],
  ["open_domain", "Open-domain (n=23)"],
  ["single_hop", "Single-hop (n=200)"],
]) {
  const a = s.nodates.categories[k];
  const b = s.dated_with_rule.categories[k];
  const pa = (a.ok / a.n) * 100;
  const pb = (b.ok / b.n) * 100;
  const sign = pb - pa >= 0 ? "+" : "";
  lines.push(`| ${label} | ${pa.toFixed(1)}% (${a.ok}/${a.n}) | ${pb.toFixed(1)}% (${b.ok}/${b.n}) | ${sign}${(pb - pa).toFixed(1)} |`);
}

const l = data.llama70b_temporal_controls;
lines.push("", "## 2. Header-sentence ablation & full temporal confirmation (Llama-3.3-70B)", "");
lines.push(`- 400-question temporal (n=${l.locomo_400_ablation.temporal_n}): undated ${((l.locomo_400_ablation.undated.temporal_ok / 84) * 100).toFixed(1)}% -> dates alone ${((l.locomo_400_ablation.dated_no_header_rule.temporal_ok / 84) * 100).toFixed(1)}% -> dates + header rule ${((l.locomo_400_ablation.dated_with_header_rule.temporal_ok / 84) * 100).toFixed(1)}%`);
lines.push(`- Full LoCoMo temporal (n=${l.locomo_321_full_temporal.n}): ${pctStr(l.locomo_321_full_temporal.baseline_ok, l.locomo_321_full_temporal.n)} -> ${pctStr(l.locomo_321_full_temporal.dated_ok, l.locomo_321_full_temporal.n)} (${l.locomo_321_full_temporal.paired_fixed} fixed / ${l.locomo_321_full_temporal.paired_broken} broken, p = ${signTestP(l.locomo_321_full_temporal.paired_fixed, l.locomo_321_full_temporal.paired_broken).toExponential(2)})`);

const ku = data.knowledge_update_e2e;
lines.push("", "## 3. Changed facts through write pipeline (LongMemEval knowledge-update, n=78)", "");
lines.push(`- Undated arrival-time writes: ${pctStr(ku.undated.ok, ku.undated.n)} (${ku.undated.supersessions_per_q} supersessions/q)`);
lines.push(`- Source capture time (capturedAt), in order: ${pctStr(ku.dated_in_order.ok, ku.dated_in_order.n)} (${ku.paired_undated_to_dated.fixed} fixed / ${ku.paired_undated_to_dated.broken} broken, p = ${signTestP(ku.paired_undated_to_dated.fixed, ku.paired_undated_to_dated.broken).toFixed(4)})`);
lines.push(`- Source capture time (capturedAt), newest-first arrival: ${pctStr(ku.dated_newest_first.ok, ku.dated_newest_first.n)} (${ku.paired_inorder_to_reversed.fixed} fixed / ${ku.paired_inorder_to_reversed.broken} broken vs in-order)`);
lines.push(`- Rejected naive recency header (n=${ku.failed_recency_header_control_n72.n}): ${((ku.failed_recency_header_control_n72.baseline_ok / 72) * 100).toFixed(1)}% -> ${((ku.failed_recency_header_control_n72.recency_rule_ok / 72) * 100).toFixed(1)}%`);

const g = data.false_supersession_guards;
const wRed = ((1 - g.write_time_cosine_092_locomo.after_shared_word_05.evidence_retired / g.write_time_cosine_092_locomo.before.evidence_retired) * 100).toFixed(1);
const rRed = ((1 - g.read_time_numeric_overwrite_locomo_1536.after_shared_word.evidence_removed / g.read_time_numeric_overwrite_locomo_1536.before.evidence_removed) * 100).toFixed(1);
lines.push("", "## 4. False supersession & dedup guards on LoCoMo", "");
lines.push(`- Write-time cosine >= 0.92: ${g.write_time_cosine_092_locomo.before.retired_total} retired (${g.write_time_cosine_092_locomo.before.evidence_retired} true evidence) -> shared-word guard: ${g.write_time_cosine_092_locomo.after_shared_word_05.retired_total} retired (${g.write_time_cosine_092_locomo.after_shared_word_05.evidence_retired} true evidence, -${wRed}% evidence loss)`);
lines.push(`- Read-time numeric overwrite: ${g.read_time_numeric_overwrite_locomo_1536.before.removed_total} removed (${g.read_time_numeric_overwrite_locomo_1536.before.evidence_removed} evidence across ${g.read_time_numeric_overwrite_locomo_1536.before.questions_hurt}/${g.read_time_numeric_overwrite_locomo_1536.before.questions_total} questions) -> shared-word guard: ${g.read_time_numeric_overwrite_locomo_1536.after_shared_word.removed_total} removed (${g.read_time_numeric_overwrite_locomo_1536.after_shared_word.evidence_removed} evidence across ${g.read_time_numeric_overwrite_locomo_1536.after_shared_word.questions_hurt} questions, -${rRed}% evidence loss)`);

lines.push("", "## 5. Multi-hop full-evidence coverage ceiling (LoCoMo category 1, n=78)", "");
for (const row of data.multihop_coverage_cat1.sweeps) {
  lines.push(`- ${row.config}: ${((row.full_evidence_ok / 78) * 100).toFixed(1)}% (${row.full_evidence_ok}/78) at ${row.mean_tokens} mean tokens`);
}

const fc = data.full_corpus_depth_vs_cost;
lines.push("", `## 6. Uncached input token cost at 3 volumes (Sonnet 5.5 $${fc.sonnet_5_5_input_usd_per_1m.toFixed(2)}/1M input tokens, checked ${fc.sonnet_pricing_checked})`, "");
lines.push("| Strategy | Tok/query | Recall | QA (n=1,536) | 1k q/mo | 50k q/mo | 1M q/mo |");
lines.push("| --- | --- | --- | --- | --- | --- | --- |");
for (const arm of fc.arms) {
  const costs = fc.monthly_query_volumes.map((q) => usd((arm.tok_per_q * q * fc.sonnet_5_5_input_usd_per_1m) / 1_000_000));
  lines.push(`| ${arm.label} | ${arm.tok_per_q.toLocaleString("en-US")} | ${arm.recall_pct}% | ${arm.qa_pct != null ? `${arm.qa_pct}%` : "n/a"} | ${costs.join(" | ")} |`);
}

console.log(lines.join("\n"));
