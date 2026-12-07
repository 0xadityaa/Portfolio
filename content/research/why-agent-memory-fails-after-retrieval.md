# Research note: Why Good Retrieval Still Fails

## Core thesis

Most engineering teams treat long-term agent memory as a vector search and reranking problem, assuming that surfacing the right chunk solves accuracy. Across Hivemind's LoCoMo (`n = 400` live staging with Sonnet sub-agents, `n = 1,536` offline harness with Llama-3.3-70B) and LongMemEval (`n = 78` end-to-end knowledge updates) evaluations, identical retrieval still leaves large accuracy gaps in four places outside ranking: unanchored relative timestamps in retrieved payloads, arrival-time writes scrambling changed facts, overly aggressive write/read supersession dropping distinct events, and multi-hop evidence annotated by inference rather than lexical overlap.

## Primary sources and artifact index

- Public benchmark corpora: [LoCoMo](https://arxiv.org/abs/2402.17753) (Maharana et al., 2024) and [LongMemEval](https://arxiv.org/abs/2410.10813) (Wu et al., 2024).
- Hivemind context engine documentation and evidence page: [gethivemind.xyz](https://gethivemind.xyz) and [Hivemind evidence docs](https://gethivemind.xyz/docs/concepts/evidence).
- Prior benchmark post on this site: [Why Does AI Forget You?](/blog/why-ai-tools-forget-you).
- Reproducible analysis script and inputs: [`analyze.mjs`](https://github.com/0xadityaa/blogs/blob/main/content/research/why-agent-memory-fails-after-retrieval/analyze.mjs) and [`benchmark_runs.json`](https://github.com/0xadityaa/blogs/blob/main/content/research/why-agent-memory-fails-after-retrieval/benchmark_runs.json).
- Computed statistical tables and p values: [`results.md`](https://github.com/0xadityaa/blogs/blob/main/content/research/why-agent-memory-fails-after-retrieval/results.md).
- Statistical methods: [Wilson score interval](https://en.wikipedia.org/wiki/Binomial_proportion_confidence_interval#Wilson_score_interval) and [exact binomial sign test](https://en.wikipedia.org/wiki/Sign_test).
- API pricing reference: [Anthropic pricing](https://platform.claude.com/docs/en/about-claude/pricing) (Sonnet 5.5 at $2.00 per 1M input tokens, copied 2026-11-14).

## Claims and sources

| Claim / Measurement | Source | Nature | Checked |
| --- | --- | --- | --- |
| Live LoCoMo n=400 at identical 72.0% retrieval (473 tok/q): 59.3% (237/400) -> 76.5% (306/400); temporal 27.3% (27/99) -> 88.9% (88/99); paired 78 fixed / 9 broken (p = 7.47e-15) | [`results.md`](https://github.com/0xadityaa/blogs/blob/main/content/research/why-agent-memory-fails-after-retrieval/results.md) | Own measurement | 2026-12-07 |
| Header-rule ablation on 400 questions (70B): undated temporal 64.3% (54/84) -> dates without rule 64.3% (54/84) -> dates + resolution sentence 71.4% (60/84) | [`results.md`](https://github.com/0xadityaa/blogs/blob/main/content/research/why-agent-memory-fails-after-retrieval/results.md) | Own measurement | 2026-12-07 |
| Full LoCoMo temporal n=321 (70B): 66.4% (213/321) -> 77.6% (249/321); paired 54 fixed / 18 broken (p = 2.57e-5) | [`results.md`](https://github.com/0xadityaa/blogs/blob/main/content/research/why-agent-memory-fails-after-retrieval/results.md) | Own measurement | 2026-12-07 |
| LongMemEval knowledge-update write path (n=78): arrival-time undated 70.5% (55/78) vs capturedAt dated 79.5% (62/78; 7 fixed / 0 broken, p = 0.0156); newest-first arrival 78.2% (61/78) | [`results.md`](https://github.com/0xadityaa/blogs/blob/main/content/research/why-agent-memory-fails-after-retrieval/results.md) | Own measurement | 2026-12-07 |
| Naive recency header rule ("later one is current", n=72): 72.2% (52/72) -> 69.4% (50/72), reverted | [`results.md`](https://github.com/0xadityaa/blogs/blob/main/content/research/why-agent-memory-fails-after-retrieval/results.md) | Own measurement | 2026-12-07 |
| Write-time cosine >= 0.92 dedup retired 312 memories (62 true evidence); adding >= 0.5 shared content-word check cut it to 94 retired (3 evidence) | [`results.md`](https://github.com/0xadityaa/blogs/blob/main/content/research/why-agent-memory-fails-after-retrieval/results.md) | Own measurement | 2026-12-07 |
| Read-time numeric supersession dropped 646 memories (85 evidence across 79/1,536 questions); adding shared-word guard cut drops to 135 (5 evidence across 5 questions) | [`results.md`](https://github.com/0xadityaa/blogs/blob/main/content/research/why-agent-memory-fails-after-retrieval/results.md) | Own measurement | 2026-12-07 |
| Multi-hop cat-1 full-evidence ceiling (n=78): limit=10 25.6% (481 tok) -> limit=30 29.5% (1,088 tok); rewriteQuery 23.1%; decompose 26.9% | [`results.md`](https://github.com/0xadityaa/blogs/blob/main/content/research/why-agent-memory-fails-after-retrieval/results.md) | Own measurement | 2026-12-07 |
| Full 1,536 LoCoMo depth curve: limit=10 (540 tok, 78.2% recall, 79.4% QA), limit=20 (914 tok, 82.7% recall, 82.9% QA), limit=40 (1,392 tok, 85.7% recall, 83.8% QA) | [`results.md`](https://github.com/0xadityaa/blogs/blob/main/content/research/why-agent-memory-fails-after-retrieval/results.md) | Own measurement | 2026-12-07 |

## Caveats and scope

1. The author built Hivemind; category 5 adversarial questions (446 items) are excluded in standard retrieval/QA splits, matching the prior benchmark post.
2. Live staging 400-question Sonnet runs used Claude Code sub-agents (Sonnet answering, Haiku judging), while full 1,536 and LongMemEval knowledge-update ablations used offline Llama-3.3-70B.
3. Monthly dollar figures use uncached Sonnet 5.5 input token pricing ($2.00 per 1M input tokens) across query retrieval budgets, ignoring output tokens, embedding calls, and prompt caching.
