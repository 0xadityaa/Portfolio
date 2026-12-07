## Card
Hero "27.3% -> 88.9%" in #D97757 next to #FAF9F5 on #30302E, with "Temporal undated" "27/99", "Capture date + rule" "88/99", and "400 LoCoMo questions at identical 72.0% retrieval, Sonnet answerer". Reuse public/images/blog/memory-read-path-gaps.svg if it fits.

## Launch thread
If your AI agent retrieves the right memory and still gets the answer wrong, tuning vector search won't save you. Across 400 LoCoMo questions at an identical 72.0% retrieval hit rate, stamping capture dates and adding one sentence lifted temporal accuracy from 27.3% to 88.9%.

[image: card]
---
The retrieval set didn't change by a single memory. Without a calendar date in each provenance tag, "yesterday" and "last year" were evaluated as unanchored relative phrases, so Sonnet failed 72 of 99 temporal questions even when the right turn sat in the prompt.
---
The date alone still failed. In a 70B control on 400 questions, adding calendar dates without the resolution sentence kept temporal accuracy flat at 64.3%. Adding one rule pushed the full 321-question temporal split from 66.4% to 77.6% (p = 2.57e-5).
---
The write path fails for the same clock reason. On 78 LongMemEval knowledge-update tasks, stamping imported memories at arrival time scored 70.5%. Stamping real `capturedAt` event times hit 79.5% (p = 0.0156), and held 78.2% even when sessions were replayed newest-first.
---
Meanwhile, naive dedup silently erased true evidence. Cosine >= 0.92 at write time retired 62 real LoCoMo evidence turns, and numeric read-time overwrite dropped 85. Requiring >= 0.5 shared content words cut false evidence drops to 3 and 5 turns (over 94% less evidence loss).
---
Before touching embeddings or prompts, stamp true capture dates on writes, instruct the reader how to resolve relative time, require word overlap on overwrites, and remember that inference gaps won't yield to `limit=40`.

## Link reply
Full breakdown, failed experiments (including query decomposition and recency headers), and 3-volume cost math: <BLOG_URL>
Benchmark data and analysis script: https://github.com/0xadityaa/blogs/tree/main/content/research/why-agent-memory-fails-after-retrieval

## Long post
Improving your vector index won't rescue an agent memory layer that mangles clocks and overwrites valid facts.

When I checked Hivemind's hybrid search on 400 LoCoMo questions, retrieval hit the right memory 72.0% of the time in both passes, yet one change on the read path moved overall accuracy from 59.3% to 76.5% (78 fixed, 9 broken, p = 7.47e-15).

What broke once retrieval succeeded:

-> Relative time without calendar dates: temporal accuracy sat at 27.3% (27/99) with "47d ago" tags and jumped to 88.9% (88/99) with capture dates plus one header rule. Dates without the rule moved zero points (64.3%).
-> Arrival-clock writes: on 78 LongMemEval update questions, arrival-time ingest scored 70.5% vs 79.5% with real `capturedAt` (p = 0.0156), holding 78.2% newest-first.
-> Naive deduplication: cosine >= 0.92 retired 62 real LoCoMo evidence turns, and numeric read-time overwrite dropped 85. Requiring >= 0.5 shared words cut losses to 3 and 5 turns (over 94% reduction).
-> Inference gaps: query rewriting (23.1%) and decomposition (26.9%) barely moved multi-hop coverage past 25.6%, because humans infer links missing from keywords.

Limits: LoCoMo and LongMemEval splits, and I built Hivemind. Before buying a heavier reranker, inspect the exact assembled prompt your model receives.

## X Article
Title: Why Good Retrieval Still Fails
Host post: If your agent retrieves the right memory and still misses the answer, ranking is rarely the bug.
Here are four post-retrieval failure modes measured across LoCoMo and LongMemEval, including why one header sentence lifted temporal accuracy from 27.3% to 88.9% at unchanged retrieval.

## Follow-ups
1. (+7 days) "Just ask the model to trust the newer memory." Tested that on 72 LongMemEval update questions: adding a recency rule in the prompt header actually dropped accuracy from 72.2% to 69.4%, because older context carried details the latest turn didn't repeat.
2. (+14 days) Multi-hop misses are rarely solved by retrieval depth. Bumping LoCoMo's depth cap from 10 to 30 memories more than doubled payload tokens (481 to 1,088) while full evidence coverage moved from 25.6% to 29.5%. Query decomposition hit 26.9%.

## Substack Note
Everyone building agent memory obsesses over vector recall and rerankers. In our LoCoMo and LongMemEval runs on Hivemind, the biggest accuracy swings happened after the right memories had already been retrieved.

Holding retrieval completely constant at 72.0% across 400 LoCoMo questions, Sonnet scored 27.3% on temporal questions when tags showed relative ages like "47d ago". Stamping the capture date beside each memory plus one header sentence telling the reader to resolve relative time pushed temporal accuracy to 88.9% (overall 59.3% to 76.5%, p = 7.47e-15). Without that single header sentence, dates moved nothing (64.3% -> 64.3% in a 70B check).

On the write side, stamping events at arrival time rather than source time dropped changed-fact accuracy from 79.5% to 70.5%, and cosine >= 0.92 dedup quietly retired 62 true evidence turns until we required shared content words.

If your agent still forgets even when the chunk is in Postgres or Vectorize, print the exact assembled prompt first: <BLOG_URL>
