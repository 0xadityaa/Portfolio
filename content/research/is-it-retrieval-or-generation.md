# Is It Retrieval or Generation?

- Topic issue: none (series post 18, backlog order 10)
- Format: essay
- Thesis: corrected by an AI labeller's read of every flagged answer, a small local RAG pipeline's wrong answers split about evenly between retrieval misses (the answer was never in the context) and generation misses (it was, and the reader missed it), so neither "fix retrieval" nor "get a better model" is the obvious first move.
- Reader: an engineer who has a RAG pipeline, has tuned chunk size or a reranker on recall, and has never read a sample of its wrong answers.

## What this adds

- [Seven Failure Points When Engineering a Retrieval Augmented Generation System](https://arxiv.org/abs/2401.05856) (Barnett et al., 2024): per its abstract, 7 failure points drawn from three case studies. I read only the abstract.
- [RAGChecker](https://arxiv.org/abs/2408.08067) (Ru et al., 2024): per its abstract, diagnostic metrics for both the retrieval and generation modules. I read only the abstract and didn't run its metrics.
- The two earlier posts on this retriever (chunk size, reranker), which measure hits and never read an answer.

What this post adds: a confusion table (answer in context by answer right) for one fully local, reproducible pipeline, every wrong answer labelled and published, the grader's own errors counted in both directions, and a test (gold chunk alone) of whether distractors explain the reader's misses.

## Artifact

`content/research/is-it-retrieval-or-generation/`. Expectation: `EXPECTATION.txt`, written 2026-11-27 before any reader ran.

Commands, environment, load averages and the changes from the plan are in the artifact README. Raw output: `results/analysis.txt`, `results/reader_*.jsonl`.

Headline output (200 questions, top 2 chunks of 256 tokens, Qwen2.5-1.5B-Instruct, F1 of at least 0.5):

- Hit rate 81.0% [75.0, 85.8] (162/200); accuracy 62.5% [55.6, 68.9]; accuracy with the answer in context 75.3% [68.1, 81.3] (122/162); without 7.9% [2.7, 20.8] (3/38).
- 75 wrong: 40 generation, 35 retrieval as graded. Corrected (AI labels): 12 of the 75 were right (10 generation, 2 retrieval); of the 21 answers passed on F1 without an exact match, 4 were wrong (all with the answer in context), 1 arguable. So 67 wrong: 33 retrieval, 34 generation.
- Retrieval misses: 24 right article but wrong paragraph, 6 no anchor in the question, 3 wrong article, 1 chunk lost its subject, 1 answer split by a chunk edge. 11 of 35 had a retrieved chunk directly next to the gold chunk. Gold chunk in the top 4 for 20 of the 38 questions without the answer in context, in the top 8 for 26.
- Generation misses (the 40 flagged): 25 wrong span in the gold chunk, 10 the reader was right and the grader failed, 3 copied from the other chunk, 2 said "not in the context". Gold chunk alone: 5 of the 30 real generation misses came out right, 25 still wrong.
- Abstention: 1.2% (2/162) when the answer was in context, 15.8% (6/38) when it was not. Closed book: 9.7% [5.8, 15.6] on 145 questions.

Did the expectation hold? Hit rate yes (guessed 90% at four chunks, 91.0% measured on the same 200). In-context accuracy yes (guessed 75%, 75.3%). Out-of-context accuracy was close (guessed 10 to 15%, 7.9%). Abstention under 20% yes. The split no: guessed two thirds generation, measured 53% as graded and 51% after correction (34 of 67). Guessed retrieval misses would be mostly boundary and lookalike: lookalike yes, boundary no (1 of 35). Guessed generation misses would mostly be a span from the wrong chunk: no, 25 of 30 came from the right chunk.

## Claims and sources

| Claim | Source | Tier | Checked |
| --- | --- | --- | --- |
| SQuAD v1.1 dev has 48 articles, questions written from a paragraph | https://arxiv.org/abs/1606.05250 | 1 | 2026-11-27 |
| Barnett et al. give "7 failure points", from three case studies | https://arxiv.org/abs/2401.05856 (abstract) | 1 | 2026-11-27 |
| RAGChecker offers diagnostic metrics for retrieval and generation modules | https://arxiv.org/abs/2408.08067 (abstract) | 1 | 2026-11-27 |
| Qwen2.5-1.5B-Instruct is the reader | https://huggingface.co/Qwen/Qwen2.5-1.5B-Instruct | 1 | 2026-11-27 |
| Boundary cut 3.2% of questions at 64 tokens, no overlap | content/blog/chunk-size-is-a-hyperparameter-you-never-tuned.md | his | 2026-11-27 |
| F1 at 0.5 fails 5.6% of correct answers and passes wrong near misses | content/blog/exact-match-would-fail-the-humans-too.md | his | 2026-11-27 |
| Counter: a two-bin split is too coarse for RAG failures | https://arxiv.org/abs/2401.05856 | 1 | 2026-11-27 |
| Every other number | content/research/is-it-retrieval-or-generation/results/analysis.txt | his | 2026-11-28 |

## From Aditya

Nothing new. The first-person verbs in the post describe the artifact. The labelling was done by an AI model (Claude) in one pass, and the post says so.

## Outline

1. Hook: 75 marked wrong, 12 were right. Thesis in bold: 33 retrieval, 34 generation corrected.
2. The short version.
3. What I ran: pipeline, why two chunks (the timing test), the expectation.
4. Where the 200 landed: confusion table, intervals, closed book, the two ceilings.
5. Were all 75 wrong: the grader's errors both ways. Figure: the split as graded and corrected.
6. Retrieval misses by label; the rank and neighbour numbers.
7. Generation misses by label; abstention; the gold-chunk test. Figure: labels.
8. Where I'd stop trusting this post: one reader, two bins, 200 questions, SQuAD and a 1.5B reader.
9. The takeaway: label 50 failures with two questions each.

## Style.md's six things

1. Thesis in the first 150 words: the bold sentence, third paragraph.
2. Artifact: the failure analysis and labels, linked from the post.
3. Numbers with sources: counts and intervals from `analysis.txt`; no prices.
4. Links as evidence trail: SQuAD, BM25, RRF, bge-small, the cross-encoder, Qwen, Barnett, RAGChecker and four earlier posts.
5. Limits: "Where I'd stop trusting this post", strongest objection (two bins are coarse) first after the labeller.
6. Ending that adds: the 50-failure rule and the two-chunks-to-four estimate.

## Open questions

- The labels were made by an AI model. Aditya may want to label a sample himself or rewrite the sentence that says so.
- The post says "I ran" for the experiment. Confirm that is how he wants it described.

## Left out

- Hybrid weights, the 4-chunk reader run (too slow for the budget), a prompt that forbids abstaining, and a bigger reader (Qwen2.5-3B) to see whether the generation share shrinks.
