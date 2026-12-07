# Agent Memory Post-Retrieval and Write-Path Benchmark Artifacts

Benchmark summaries and reproducible statistics script for **Why Good Retrieval Still Fails** (`why-agent-memory-fails-after-retrieval`).

## Files

- `benchmark_runs.json`: Sanitized counts from the Hivemind LoCoMo (`n = 400`, `n = 1,536`, temporal `n = 321`) and LongMemEval knowledge-update (`n = 78`) evaluations, plus multi-hop retrieval sweeps and uncached Sonnet 5.5 token pricing parameters.
- `analyze.mjs`: Dependency-free Node script that recomputes Wilson 95% confidence intervals, exact two-sided binomial sign-test `p` values, category deltas, and 3-volume monthly input bills.
- `results.md`: Exact stdout capture from `analyze.mjs`.

## Reproduce

```bash
git clone https://github.com/0xadityaa/blogs.git
cd blogs
node content/research/why-agent-memory-fails-after-retrieval/analyze.mjs
```
