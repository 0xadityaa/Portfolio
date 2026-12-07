## Card
Hero "92.4% = 92.4%" with two labelled bars beneath, "BM25 + reranker 862 ms" in clay and "RRF fusion 59 ms" in ink, and the line "same 1,675 questions". Reuse the idea of `public/images/blog/reranker-latency-vs-recall.svg` (note: that SVG still shows 864 ms and needs 862). 1200x675, palette #30302E / #FAF9F5 / #D97757, no title text.

## Launch thread
If your RAG pipeline has a reranker, here is what it bought me over plain rank fusion on 1,675 questions: 92.4% recall each. The reranker took 862 ms a query. Fusion took 59. It starts to pay when only one to four chunks reach the model.
---
The two pipelines: BM25 plus a 22.7M-parameter cross-encoder reranking the top 20, against reciprocal rank fusion of BM25 and bge-small with no reranker. SQuAD dev questions, 256-token chunks, 2,000-token context. Latency is one query at a time on 4 CPU threads.
---
Where the reranker earns its place is a tight context. Its lift over RRF: +0.9 points at 2,000 tokens (interval includes zero), +2.4 at 1,000 tokens, +3.6 at 500. For the single best chunk, RRF alone is right 63.0% of the time and reranked it is 72.1%.
---
It also breaks answers. After RRF the reranker rescued 58 questions and flipped 43 that were already right. Net 15 of 1,675. Reranking 50 chunks instead of 20 took 2.5 times as long and added 0.0 points on RRF.
---
Fuse first: a few lines of code and one query embedding recovered 1.2 of the full pipeline's 2.1-point gain over BM25. Add a reranker when one to four chunks reach the model or the top result is the one that matters. At eight chunks or more, measure before paying 862 ms.

## Link reply
The full comparison, with the latency table and where I would stop trusting it: <BLOG_URL> and the code and cached scores: https://github.com/0xadityaa/Portfolio/tree/main/content/research/a-reranker-ties-fusion-at-15-times-the-latency

## Long post (for when X Premium is active)
A cross-encoder reranker against plain rank fusion, on 1,675 SQuAD questions: both scored 92.4% recall at a 2,000-token context.

The reranker pipeline took 862 ms a query on 4 CPU threads. BM25 plus bge-small plus fusion took 59. What else I measured:

→ the reranker's lift over fusion was 0.9 points [-0.5, 2.1] at 2,000 tokens, 2.4 at 1,000 and 3.6 at 500
→ for the single best chunk, 63.0% right with fusion and 72.1% with the reranker
→ it rescued 58 questions and flipped 43 that fusion had right
→ reranking 50 chunks instead of 20 cost 2.5 times the time and added 0.0 points

So the reranker is an ordering tool. It matters when one to four chunks reach the model and matters less when eight do.

Caveat: the reranker was trained on MS MARCO, SQuAD rewards keyword matching, and my CPU was loaded, so the 15 times will shrink on a GPU. Run your own top 20 through a cross-encoder and compare it with fusion at your real chunk count.

## X Article
Title: What a Reranker Buys Over Rank Fusion
Host post: Your RAG pipeline adds a reranker and the query gets 15 times slower. On 1,675 questions it matched plain rank fusion at 92.4% recall.
The article covers where it does pay off, with the latency table and the interval for each budget.

## Follow-ups
1. (+7 days) The objection was that SQuAD flatters keyword search. Fair: the reranker's 0.9-point lift at 2,000 tokens has an interval of -0.5 to 2.1. It was 3.6 points at 500 tokens, so the answer depends on how many chunks you send.
2. (+14 days) The rule I apply: fuse BM25 and an embedding model first, then measure a reranker at your real chunk count. At 862 ms for 20 chunks on CPU, it needs a gap you can see.

## Substack Note
92.4% against 92.4%. On 1,675 SQuAD questions at a 2,000-token context, BM25 plus a cross-encoder reranker scores the same recall as plain reciprocal rank fusion of BM25 and an embedding model. The reranker takes 862 ms per query on 4 CPU threads. The fusion takes 59.

The reranker's lift over fusion is 0.9 points, with an interval from -0.5 to 2.1. It does earn its place when the context is small: at 1,000 tokens it adds 2.4 points to fusion, at 500 tokens 3.6, and for the single best chunk 9.1. It also flips answers: 58 rescued, 43 broken.

I wrote up pool depth, the weak-retriever case and where I would stop trusting the result, with code and raw output.

<BLOG_URL>
