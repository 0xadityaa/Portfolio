---
title: Why Good Retrieval Still Fails
socialTitle: 'Your agent found the memory and still missed: 27% to 89% from one date'
publishedAt: '2026-12-07T14:00:00Z'
summary: >-
  Finding the right note is half of agent memory. Stamping real dates, one
  prompt rule, and a dedup guard lifted temporal answers from 27.3% to 88.9%.
tags:
  - ai
  - agents
  - memory
  - retrieval
devto_url: >-
  https://dev.to/0xadityaa/your-agent-found-the-memory-and-still-missed-27-to-89-from-one-date-3p59
crosspost_issue: 'https://github.com/0xadityaa/Portfolio/issues/190'
---

Your memory layer can fetch the exact right note and still hand your user a wrong answer. In a 400-question [LoCoMo](https://arxiv.org/abs/2402.17753) run against [Hivemind](https://gethivemind.xyz), my hybrid search hit the supporting turn 72.0% of the time in both passes, yet temporal accuracy jumped from 27.3% to 88.9% without changing a single retrieved memory.

Back in [Why Does AI Forget You?](/blog/why-ai-tools-forget-you), I showed that hybrid keyword and vector search found the right note 79.5% of the time across 1,536 questions using 465 tokens instead of 18,853. That was only half the system. **Once a memory layer finds the right row, end-to-end accuracy is governed by clocks, payload framing, and overwrite guards.**

Over a week of offline ablations and live staging runs, I traced the remaining misses to four bugs outside the ranker: relative ages with no calendar anchor, arrival-time ingest scrambling updates, deduplication rules deleting distinct events, and multi-hop evidence annotated by inference rather than wording. All summary counts sit in [`benchmark_runs.json`](https://github.com/0xadityaa/blogs/blob/main/content/research/why-agent-memory-fails-after-retrieval/benchmark_runs.json), verified by [`analyze.mjs`](https://github.com/0xadityaa/blogs/blob/main/content/research/why-agent-memory-fails-after-retrieval/analyze.mjs) and saved in [`results.md`](https://github.com/0xadityaa/blogs/blob/main/content/research/why-agent-memory-fails-after-retrieval/results.md).

## The short version

- At an identical 72.0% retrieval rate across 400 LoCoMo questions (`473` mean tokens), stamping calendar dates plus one resolution rule moved Sonnet temporal accuracy from 27.3% (`27/99`) to 88.9% (`88/99`), lifting overall accuracy from 59.3% to 76.5% (`p = 7.47e-15`).
- Calendar dates alone moved zero points on a 400-question Llama-3.3-70B check (`64.3%` both ways). Only adding the one-sentence resolution instruction pushed the 321-question temporal split from 66.4% to 77.6% (`p = 2.57e-5`).
- On 78 [LongMemEval](https://arxiv.org/abs/2410.10813) knowledge-update questions, dating writes at arrival scored 70.5% (`55/78`). Passing original `capturedAt` timestamps hit 79.5% (`62/78`, `p = 0.0156`), and held 78.2% even when sessions arrived newest first.
- Requiring at least 50% shared content words before retiring a duplicate cut falsely dropped LoCoMo evidence turns from `62` to `3` at write time and from `85` to `5` at read time, over 94% less evidence loss.

## How saved memories fail after search succeeds

Look at a sticky note on your desk that says "Started the migration last week." Without Tuesday's date in the margin, that sentence means nothing on any future day.

When we ingested LoCoMo into Hivemind's document endpoint for live staging runs with Sonnet answering and Haiku judging, every historical turn landed stamped with the current clock. Provenance tags read `"2h ago"` next to chats written months apart. Retrieval hit a ground-truth turn on 72.0% of 400 questions, yet Sonnet missed 72 of 99 temporal questions with unanchored answers like `"Yesterday"` or `"Last year"` inside the [context window](https://platform.claude.com/docs/en/build-with-claude/context-windows).

![At an unchanged 72.0% retrieval rate across 400 LoCoMo questions, stamping capture dates plus one resolution rule lifted temporal accuracy from 27.3% to 88.9% and overall accuracy from 59.3% to 76.5%.](/images/blog/memory-read-path-gaps.svg "Live staging 400-question LoCoMo run (72.0% any-evidence retrieval unchanged, 473 tokens/query). Counts and Wilson 95% intervals in [`results.md`](https://github.com/0xadityaa/blogs/blob/main/content/research/why-agent-memory-fails-after-retrieval/results.md).")

Rebuilding the same retrieved turns with each memory's true session date plus one resolution line changed zero rows returned by [BM25](https://en.wikipedia.org/wiki/Okapi_BM25) or vector search. Yet overall accuracy jumped 17.2 points (`78` fixed vs `9` broken, exact [sign test](https://en.wikipedia.org/wiki/Sign_test) `p = 7.47e-15`), while multi-hop held at 46.2% (`36/78`).

| LoCoMo category (`n = 400`) | Undated payload | Capture date + rule | Delta |
| --- | --- | --- | --- |
| Temporal (`n = 99`) | 27.3% (`27/99`) | 88.9% (`88/99`) | +61.6 pp |
| Multi-hop (`n = 78`) | 46.2% (`36/78`) | 46.2% (`36/78`) | +0.0 pp |
| Open-domain (`n = 23`) | 56.5% (`13/23`) | 69.6% (`16/23`) | +13.0 pp |
| Single-hop (`n = 200`) | 80.5% (`161/200`) | 83.0% (`166/200`) | +2.5 pp |
| Total (`n = 400`) | 59.3% (`237/400`) | 76.5% (`306/400`) | +17.2 pp |

## Dates alone moved zero points

If I had stopped after adding timestamps to each tag like `[claude-code, 2026-09-24, 3d ago]`, I would have shipped a fix that did nothing.

On 400 offline Llama-3.3-70B questions (`75.3%` recall, `444` tokens/query), undated provenance scored 64.3% (`54/84`) on temporal items. Adding ISO calendar dates without changing the header scored 64.3% again (`76.5%` overall vs `77.5%`). Only adding one sentence instructing the model to resolve relative phrases against each line's date lifted temporal accuracy to 71.4% (`60/84`).

Across all 321 temporal questions, accuracy rose from 66.4% (`213/321`, [Wilson 95% CI](https://en.wikipedia.org/wiki/Binomial_proportion_confidence_interval#Wilson_score_interval) `61.0%` to `71.3%`) to 77.6% (`249/321`, `54` fixed vs `18` broken, `p = 2.57e-5`). Structured brackets help little unless one plain rule tells the model how to read them.

## When your write clock scrambles changed facts

Read-side timestamps only work if the write path recorded when the fact happened, not when a background queue flushed it.

In production, imports arrive in batches, clients flush offline queues, and histories arrive out of order. On 78 LongMemEval knowledge-update questions run through Hivemind's write path (`analyze.mjs` prints every CI in [`results.md`](https://github.com/0xadityaa/blogs/blob/main/content/research/why-agent-memory-fails-after-retrieval/results.md)), arrival-time writes scored 70.5% (`55/78`) at 100% recall. Stamping `capturedAt` hit 79.5% (`62/78`, `7` fixed vs `0` broken, `p = 0.0156`), and held 78.2% (`61/78`) even newest first.

My read-side experiment here failed. Telling the model that later records replace older ones dropped accuracy across 72 LongMemEval update questions from 72.2% (`52/72`) to 69.4% (`50/72`), because newer turns skipped context only stated earlier. I reverted it that afternoon.

## Why dedup silently deleted valid memories

Counting missing answers was only half the audit. The rest came from watching the store retire memories that were never duplicates.

At write time, Hivemind treated two stored notes from the same speaker with embedding [cosine similarity](https://en.wikipedia.org/wiki/Cosine_similarity) `>= 0.92` as a restatement and retired the earlier one. Across LoCoMo, that rule retired `312` memories, `62` of which were ground-truth evidence turns for future questions: two different pride parades, separate steps in a long project, and distinct replies by another person. Requiring at least half of non-trivial content words to overlap before retiring dropped total retirements from `312` to `94` and cut evidence losses from `62` turns to `3`, a 95.2% reduction in lost evidence.

The same bug hid on the read path. A filter meant to suppress stale numeric updates dropped any older memory from the same speaker whenever a newer co-retrieved line contained a different number. Across all 1,536 LoCoMo questions, that rule silently removed `646` retrieved memories and broke `79` questions (`85` ground-truth evidence turns erased). Requiring the changed numbers to share a content word cut drops from `646` to `135`, evidence turns lost from `85` to `5` (-94.1%), and broken questions from `79` to `5`.

![Requiring shared content words cut true LoCoMo evidence turns lost to false supersession from 62 to 3 at write time and from 85 to 5 at read time.](/images/blog/memory-supersession-guards.svg "LoCoMo write-time cosine deduplication (>= 0.92) and read-time numeric conflict checks before vs after adding shared content-word guards. Raw totals in [`benchmark_runs.json`](https://github.com/0xadityaa/blogs/blob/main/content/research/why-agent-memory-fails-after-retrieval/benchmark_runs.json).")

Notice why neither bug shows up in unit tests for embeddings or BM25. Both mechanisms sit downstream of ranking, silently deleting valid rows while every retrieval metric looks green.

## What higher limits and query splitting bought

Only one failure category in our 400-question Sonnet split refused to budge after fixing timestamps and supersession: multi-hop questions stayed at 46.2%.

When I inspected all 78 category-1 questions in that split, only `20/78` (`25.6%`) had every required evidence turn present inside the `limit = 10` payload (`481` mean tokens), `34/78` had partial evidence, and `24/78` had zero. Raising the depth limit and running shipped query expansions barely shifted that ceiling:

| Retrieval setup (`n = 78` cat 1) | Full evidence present | Mean payload tokens |
| --- | --- | --- |
| `limit = 10` baseline | 25.6% (`20/78`) | 481 |
| `limit = 15` | 25.6% (`20/78`) | 656 |
| `limit = 20` | 28.2% (`22/78`) | 816 |
| `limit = 30` | 29.5% (`23/78`) | 1,088 |
| `limit = 10 + rewriteQuery` | 23.1% (`18/78`) | 479 |
| `limit = 10 + decompose` | 26.9% (`21/78`) | 483 |

Tripling the budget past a thousand tokens added just three complete questions, and wiring multi-query decomposition added one. Reading the missed ground-truth turns by hand explained why: one question asked `"What is Caroline's identity?"` with truth `"Transgender woman"`, and the sole annotated turn read `"The transgender stories were so inspiring!"` Embeddings cannot retrieve words that were only implied between two speakers, and paraphrasing the query cannot manufacture tokens absent from the store.

Across all 1,536 non-adversarial LoCoMo questions, raising default depth from `limit = 10` (`540` tokens, `79.4%` QA) to `limit = 20` (`914` tokens, `82.9%` QA) was still worthwhile because multi-hop jumped `65.6%` to `72.0%`. Doubling again to `limit = 40` (`1,392` tokens) added less than a single point (`82.9%` to `83.8%`) for 52% more input tokens.

## Where the token bill sits across three volumes

Token budgets only feel abstract until you multiply them by traffic. On Sonnet 5.5 uncached input pricing ($2.00 per million tokens, copied `2026-11-14` from [Anthropic pricing](https://platform.claude.com/docs/en/about-claude/pricing)), shipping `limit = 20` takes $$\frac{914}{18{,}853} = 4.8\%$$ of the input budget spent pasting full conversations (`18,853` tokens from the earlier benchmark), while capturing `82.9%` QA accuracy across all 1,536 questions:

| Memory strategy | Tokens / query | Recall (`1,536`) | QA (`1,536`) | 1k q/mo | 50k q/mo | 1M q/mo |
| --- | --- | --- | --- | --- | --- | --- |
| Packed (`limit = 10`) | 540 | 78.2% | 79.4% | $1.08 | $54.00 | $1,080.00 |
| Shipped (`limit = 20`) | 914 | 82.7% | 82.9% | $1.83 | $91.40 | $1,828.00 |
| Deep (`limit = 40`) | 1,392 | 85.7% | 83.8% | $2.78 | $139.20 | $2,784.00 |
| Full history paste | 18,853 | 99.7% | n/a | $37.71 | $1,885.30 | $37,706.00 |

Moving from `limit = 20` to `limit = 40` costs an extra $956.00 a month at 1M queries for a 0.9-point accuracy gain, whereas pasting full history pushes uncached input spend to $37,706.00 before accounting for [lost-in-the-middle degradation](https://arxiv.org/abs/2307.03172) or multi-turn growth.

## Where I'd stop trusting this post

**I built the engine under test.** Every run came from Hivemind's staging API and offline harness, documented with caveats on [the Hivemind evidence page](https://gethivemind.xyz/docs/concepts/evidence). Your own database triggers or prompt templates will shift the exact percentages, even when the failure modes match.

**Chat corpora amplify date math.** LoCoMo tests personal dialogues full of `"last Sunday"` and `"next month"`. A repository memory store holding function signatures, stack versions, and ADRs will see less lift from timestamp headers and more risk from out-of-order ingestion and duplicate merges.

**Different evaluators split the ablations.** The `27.3% -> 88.9%` result used Sonnet sub-agents answering against staging HTTP responses judged by Haiku (`n = 400`), while the full 1,536 sweep, temporal ablation (`n = 321`), and knowledge-update e2e test (`n = 78`) used offline Llama-3.3-70B under strict judging. Adversarial unanswerable questions (`category 5`, `446` items) were excluded across all splits to stay comparable with prior runs.

**Pricing excludes caching and answer tokens.** The monthly dollar table isolates uncached input tokens for retrieved memory payloads on Sonnet 5.5. Prompt caching, tool definitions, system prompts, and generated completions change total spend, and I did not benchmark latency impact for write-time LLM extraction.

## The takeaway

When an agent forgets a fact that is already sitting in its database, engineers almost always rebuild embeddings, swap rerankers, or stuff `k = 40` chunks into the prompt. Look at the order that actually moved numbers in our measurements: preserve original `capturedAt` dates at ingest, add one header sentence explaining how to resolve relative times, and gate deduplication and overwrites on shared words before retuning retrieval.

Run this check on ten failed queries in your own logs today: print the exact string handed to the model after formatting, and count how many misses already contain the right fact with a broken date or a truncated sibling memory. If ranking isn't what broke the answer, a better embedding model won't fix it.
