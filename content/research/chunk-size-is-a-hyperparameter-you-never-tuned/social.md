## Card
Hero "Chunk size: 5 to 6 points. Retriever: 2 points." as two horizontal bars of recall change on a 1200x675 PNG, the chunk size bar in #D97757 and the retriever bar in #FAF9F5 on #30302E, no title text. Reuse public/images/blog/chunk-size-vs-retriever.svg, which already draws this pair.

## Launch thread
If your RAG pipeline uses 512-token chunks, you probably copied them from a tutorial, and that setting moves recall more than your retriever does. Chunk size: 5 to 6 points. Swapping the retriever: 2. Measured on 10,570 questions at an equal 2,000-token context.

[image: the card]
---
The trap first. At a fixed k of 5, BM25 recall climbs from 76.6% at 64-token chunks to 95.3% at 1,024. Bigger chunks look like a win until you see they send 16 times more text.
---
Hold the context at about 2,000 tokens and BM25 goes flat: 91.1% at 128, 92.2% at 256, 91.7% at 512. The embedding model peaks at 64 to 128 and falls to 73.1% at 512.
---
Each at its best size, BM25 got 92.2% and the embedder 90.1%, a 2.1-point gap. The spread across chunk sizes was 5.3 points for BM25 and 5.9 for the embedder, over the sizes it reads in full.
---
Check your embedder's input limit first: 43% of 512-token chunks run past bge-small's. Then sweep 128, 256 and 512 at a fixed token budget instead of a fixed k, and try 15% overlap at the small end.

## Link reply
The full sweep, with the equal-budget table and the overlap results: <BLOG_URL> and the code at https://github.com/0xadityaa/Portfolio/tree/main/content/research/chunk-size-is-a-hyperparameter-you-never-tuned

## Long post (for when X Premium is active)
Your RAG chunk size moves recall more than your choice of retriever does. I swept five chunk sizes, two retrievers and two overlaps on 10,570 SQuAD questions.

At an equal 2,000-token context, chunk size moved recall 5 to 6 points. Swapping BM25 for an embedding model, each at its best size, moved it 2.1.

What I found:
→ at a fixed k of 5, BM25 recall rises from 76.6% to 95.3% with bigger chunks, because it sends 16 times more text
→ at equal tokens, BM25 is flat from 128 to 512 (91.1%, 92.2%, 91.7%)
→ the embedding model peaks at 64 to 128 and falls to 73.1% at 512
→ 15% overlap gave 64-token chunks 4 to 5 points for 18% more chunks to index

SQuAD flatters BM25, so the 2.1-point gap could close or flip on messier questions. Run 128, 256 and 512 on your own retriever at a fixed token budget and see where yours peaks.

## X Article
Title: Chunk Size Beats Your Choice of Retriever
Host post: You picked your RAG retriever with care and copied your chunk size from a tutorial.
Across 10,570 questions, chunk size moved recall 5 to 6 points and the retriever moved it 2. Here is the equal-budget sweep.

## Follow-ups
1. (+7 days) "Bigger chunks just win." Only at a fixed k, where BM25 recall@5 climbs from 76.6% to 95.3% by sending 16 times more text. Hold the budget at 2,000 tokens and BM25 is flat from 128 to 512, and the embedder falls to 73.1% at 512.
2. (+14 days) The rule: score chunk sizes at a fixed token budget, not a fixed k, and check your embedder's input limit before you sweep. At 512 tokens, 43% of chunks run past bge-small's limit, and it never sees their tails.

## Substack Note
Your RAG pipeline's chunk size probably came from a tutorial, and it moves recall more than your retriever does. Across 10,570 SQuAD questions, changing chunk size moved recall 5 to 6 points. Swapping the retriever, each at its best size, moved it 2.1.

The trap is the fixed k. BM25's recall@5 climbs from 76.6% to 95.3% as chunks grow, but it sends 16 times more text. Hold the context at 2,000 tokens and BM25 is flat from 128 to 512 tokens, while a small embedding model peaks at 64 to 128 and falls to 73.1% at 512. Part of that fall is its input limit: 43% of 512-token chunks run past it.

Fifteen percent overlap gave 64-token chunks 4 to 5 points for 18% more chunks to index. SQuAD flatters BM25, so rerun the sweep on your own questions.

<BLOG_URL>
