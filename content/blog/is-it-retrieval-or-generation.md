---
title: 'Is It Retrieval or Generation?'
socialTitle: "Before you tune your RAG: 33 failures lacked the answer, 34 had it in context"
publishedAt: '2027-01-25'
summary: >-
  A small RAG pipeline's 67 wrong answers split 33 retrieval misses to 34 generation misses, once an AI model read the 75 the grader flagged.
tags:
  - ai
  - rag
  - retrieval
  - evals
draft: true
---

A small local RAG pipeline answered 200 questions, and **67 of its answers were wrong: 33 never had the answer in the context, and 34 had it sitting right there.** Neither "fix retrieval" nor "get a better model" is the obvious first move, because whichever you pick, you leave about half the failures where they were.

The pipeline is BM25 and an embedding model fused, a reranker on top, and a 1.5B model reading the top two chunks. The grader first marked 75 answers wrong, and that count was off in both directions: 12 of those 75 were right, or arguably right, and 4 of the answers it passed were wrong. Fixing both turns a split of 35 and 40 into 33 and 34.

This is the third post on the same retriever. [Did You Tune Chunk Size?](/blog/chunk-size-is-a-hyperparameter-you-never-tuned) picked the chunks and [Do You Need a Reranker?](/blog/a-reranker-ties-fusion-at-15-times-the-latency) picked the ranking, and I reused both unchanged. Neither measured an answer: a "hit" meant a chunk contained the gold span. This post adds the reader.

## The short version

- With two chunks (615 tokens), the answer was in the context for 81.0% of 200 questions. The reader got 75.3% of those right, and 7.9% of the rest.
- As graded, 35 of the 75 wrong answers were retrieval misses and 40 were generation misses. Claude's read found that 12 of the 75 were right and 4 of the "right" answers were wrong. That makes 33 and 34.
- By Claude's labels, retrieval misses are mostly the right article and the wrong paragraph (24 of the 35 flagged). Generation misses are mostly the reader grabbing a neighbouring fact from the right chunk (25 of the 40 flagged).
- Side result: giving the reader only the gold chunk fixed 5 of the 30 flagged generation misses that were truly wrong. The other 25 stayed wrong with no distractors in sight.

## What I ran

The corpus is the 48 [SQuAD v1.1](https://arxiv.org/abs/1606.05250) dev articles in 256-token chunks, 1,314 of them. The retriever is the best one from the two earlier posts: [BM25](https://doi.org/10.1561/1500000019) and [bge-small](https://huggingface.co/BAAI/bge-small-en-v1.5) fused with [reciprocal rank fusion](https://dl.acm.org/doi/10.1145/1571941.1572114), then a [MiniLM cross-encoder](https://huggingface.co/cross-encoder/ms-marco-MiniLM-L-6-v2) reordering the top 20. The top two chunks go to [Qwen2.5-1.5B-Instruct](https://huggingface.co/Qwen/Qwen2.5-1.5B-Instruct), greedy, on 4 CPU threads, with an instruction to answer in the shortest phrase or reply "not in the context". The questions are the first 200 of the reranker post's seeded sample. The code is [`retrieve.py`](https://github.com/0xadityaa/Portfolio/blob/main/content/research/is-it-retrieval-or-generation/retrieve.py), [`read.py`](https://github.com/0xadityaa/Portfolio/blob/main/content/research/is-it-retrieval-or-generation/read.py) and [`analyze.py`](https://github.com/0xadityaa/Portfolio/blob/main/content/research/is-it-retrieval-or-generation/analyze.py), and every raw answer is in [`reader_rag.jsonl`](https://github.com/0xadityaa/Portfolio/blob/main/content/research/is-it-retrieval-or-generation/results/reader_rag.jsonl).

I planned 300 questions and four chunks, but a timing test at about 1,100 tokens took 17 to 40 seconds a question, so I cut to two chunks and 200. "Correct" means token F1 of at least 0.5 against any gold answer, the rule from [Is Exact Match Lying?](/blog/exact-match-would-fail-the-humans-too). It passes some wrong answers and fails some right ones, so the labels below check it.

Two side arms ran on subsets: no context at all, on the first 145 questions, and the gold chunk alone, on the flagged generation misses. I wrote my guesses in [`EXPECTATION.txt`](https://github.com/0xadityaa/Portfolio/blob/main/content/research/is-it-retrieval-or-generation/EXPECTATION.txt) first. The hit rate held (90% guessed at four chunks, 91.0% measured). The split did not: I guessed two thirds generation misses.

## Where the 200 questions landed

| | Right | Wrong | Total |
| --- | --- | --- | --- |
| Answer in the 2 chunks | 122 | 40 | 162 |
| Answer not in them | 3 | 35 | 38 |
| Total | 125 | 75 | 200 |

The retriever put the gold span in the context for 81.0% of questions (95% interval 75.0 to 85.8). Accuracy was 62.5% [55.6, 68.9]. When the answer was in the context the reader was right 75.3% of the time [68.1, 81.3]. When it wasn't, 7.9% [2.7, 20.8], which is three questions. In the closed-book side arm, the same model with no context got 9.7% [5.8, 15.6] of the first 145 questions, graded by F1 alone. That is close to the 7.9% above, so without the text the reader is guessing.

Two ceilings follow. A perfect retriever, with the reader unchanged, gives 75.3%, up 12.8 points. A perfect reader on the 162 questions that had the answer gives 81.0%, up 18.5.

## Were all 75 really wrong?

No. Claude, an AI model, read every flagged answer in one pass, with no second reader, and 12 were right or arguably right. The reader wrote "6" for "six" and "William Hanna and Joseph Barbera" for "Hanna-Barbera". Two of the 12 are arguable calls, counted as right: "take Fort Duquesne" for "dislodge the French" (question 36) and a Huguenot answer (question 86).

The grader also errs the other way, which is what [Is Exact Match Lying?](/blog/exact-match-would-fail-the-humans-too) said it would. Of the 21 answers that passed on F1 without matching exactly, Claude found 16 right, 4 wrong and 1 arguable. "182 million tons" passed for 43 million, and "polynomial-time algorithms" passed for "exponential-time". All four wrong passes had the answer in the context, so they count as generation misses. Accuracy goes from 62.5% as graded to 66.5% corrected, and the split of wrong answers goes from 35 and 40 to **33 and 34**.

![Two stacked bars. As graded, 75 wrong answers: 35 retrieval misses and 40 generation misses. After an AI model read each one, 67 wrong answers: 33 retrieval misses and 34 generation misses. Twelve right answers came out of the wrong pile and four wrong answers went in.](/images/blog/rag-failures-split.svg "200 SQuAD questions, top 2 chunks, Qwen2.5-1.5B-Instruct. Claude's labels, one pass, no second reader, in [`labels.tsv`](https://github.com/0xadityaa/Portfolio/blob/main/content/research/is-it-retrieval-or-generation/labels.tsv) and [`grader_check_labels.tsv`](https://github.com/0xadityaa/Portfolio/blob/main/content/research/is-it-retrieval-or-generation/grader_check_labels.tsv); tallies in [`analysis.txt`](https://github.com/0xadityaa/Portfolio/blob/main/content/research/is-it-retrieval-or-generation/results/analysis.txt).")

## What the retrieval misses look like

By Claude's labels, mostly the right article and the wrong paragraph: 24 of the 35 flagged (22 of the 33 after the grader fix). The retriever found the Civil disobedience article and returned two chunks about the subject, and the sentence with the answer sat in a chunk ranked 12th. Six questions had no anchor at all ("Where did these uprisings take place?"). Three came from the wrong article, one chunk had lost the name the question used (it began mid-sentence at "folk-rock group", and "Lindisfarne" was in the chunk before), and one answer was cut in half by a chunk edge. The chunk post measured that cost at 3.2% of questions at 64 tokens; here it hit 1 in 200.

The ranks price the fix more cheaply than the labels do. Of the 38 questions without the answer in context, the gold chunk sat in the top 4 for 20 and in the top 8 for 26. In 11 of the 35 flagged misses, one of the two chunks I returned was the chunk directly next to the gold chunk. The retriever was in the right place, like a librarian who pulls the right book and opens it one page early.

## What the generation misses look like

By the same labels, the reader grabbed the wrong fact from the right chunk 25 times, out of the 40 flagged generation misses. Asked who knocked the ball out of Manning's hand, it named DeMarcus Ware, who had sacked Newton earlier in the same chunk. Asked for the outcome of a tree sit, it gave the duration, 738 days, from the same sentence. Asked what red algae have that green chloroplasts lack, it named what green chloroplasts have. Three answers were copied from the other chunk, and two answers were "not in the context" when it was.

Abstention is worth a pause. When the answer was in the context, the reader abstained 1.2% of the time (2 of 162). When it wasn't, 15.8% (6 of 38). It barely says "I don't know" when it should, so "not in the context" is not a signal to rely on from a model this size. [Does It Know It's Wrong?](/blog/does-it-know-its-wrong) looks at a signal that works better.

Maybe the extra chunk confused it. As a side test, I reran the 40 flagged generation misses with only the gold chunk in the prompt. Ten were the grader's own mistakes, so the result is on the other 30 (the four wrong passes were not rerun). **Five came out right, and 25 were still wrong.** With nothing else to distract it, the 1.5B reader fumbled five sixths of the questions it had already fumbled, and two of the five wins were answers copied from the other chunk. The distractor chunk is a small part of the cause. The reader is the rest.

![Horizontal bars of Claude's labels for the 75 answers marked wrong. Retrieval misses: 24 right article but wrong paragraph, 6 with no anchor in the question, 3 wrong article, 1 chunk that lost its subject, 1 answer split by a chunk edge. Generation misses: 25 wrong span in the gold chunk, 10 right answers the grader failed, 3 copied from the other chunk, 2 abstentions.](/images/blog/rag-failures-by-label.svg "Claude's labels from [`labels.tsv`](https://github.com/0xadityaa/Portfolio/blob/main/content/research/is-it-retrieval-or-generation/labels.tsv), counted in [`analysis.txt`](https://github.com/0xadityaa/Portfolio/blob/main/content/research/is-it-retrieval-or-generation/results/analysis.txt). The four wrong answers the grader passed are not in this chart.")

## Where I'd stop trusting this post

**One reader made the labels.** Claude, an AI model, in one pass, with no agreement score and no person checking its rows. Several are judgement calls (the arguable ones are questions 36, 86, 130 and 187 in the files), and moving the 12 graded-wrong answers back changes the split.

**Two bins are a coarse tool.** [Barnett et al.](https://arxiv.org/abs/2401.05856) list "7 failure points" for a RAG system, from three case studies, and [RAGChecker](https://arxiv.org/abs/2408.08067) argues for diagnostic metrics on both modules. My count can't see prompts, ingestion or bad questions, such as the six with no anchor.

**200 questions is a small sample.** The retrieval share of the 75 flagged answers is 46.7%, with an interval of 35.8 to 57.8. An even split sits well inside it. If you want the sample-size arithmetic, [Is Your Eval Too Small?](/blog/your-eval-set-is-too-small-to-tell) has it.

**SQuAD is the easy case, and the reader is small.** The questions were written with the paragraph open, and a 1.5B model is a weak reader. A stronger reader would push wrong answers toward retrieval. The side arms are partial, and the gold-chunk wins were judged by F1 alone, never read. I didn't test four chunks or another prompt.

## The takeaway

Before you tune anything, label 50 failures and ask two questions of each: was the answer in the context, and would the reader get it right with only the gold chunk? It's a short script and an afternoon. Mine split 33 to 34. If yours is lopsided, you know which half to spend the week on.

On my numbers, going from two chunks to four would have put the gold chunk in the context for 20 of the 38 misses, for double the prompt, and at its 75.3% in-context accuracy the reader would get about 15 of those 20. If someone shows me a pipeline where a better reader fixes the bulk of the misses, I'll go and look at their grader first.
