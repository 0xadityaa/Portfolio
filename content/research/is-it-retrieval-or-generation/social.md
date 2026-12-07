## Card
Hero "33 | 34" in clay (#D97757) as a split bar on #30302E with #FAF9F5 text, 1200x675, no title text. Left label "answer never in context", right label "answer in context, reader got it wrong", small footnote "67 wrong of 200, after correcting 12 grader errors". Reuse the stacked bars in public/images/blog/rag-failures-split.svg as the base.

## Launch thread
Before you tune your RAG pipeline, check whether the answer was in the retrieved chunks. In mine, 67 of 200 answers were wrong: 33 never had the answer in context, and 34 had it sitting right there.

[image: the card]
---
The answer was in the top two chunks for 81.0% of questions. When it was, the reader got 75.3% right. When it was not, 7.9%, which is 3 of 38 questions. A perfect retriever adds 12.8 points and a perfect reader adds 18.5.
---
Retrieval misses were mostly the right article and the wrong paragraph: 24 of the 35 flagged. Generation misses were mostly a neighbouring fact from the right chunk: 25 of the 40 flagged, like naming the player who sacked Newton when asked who stripped Manning.
---
Is it just the extra chunk distracting the reader? I reran the genuine generation misses with only the gold chunk. 5 of 30 came out right and 25 stayed wrong, so the reader is most of the cause. Label 50 of your own failures before you pick a fix.

## Link reply
Every label, the grader check and the code for the 200 questions: <BLOG_URL> and https://github.com/0xadityaa/Portfolio/tree/main/content/research/is-it-retrieval-or-generation

## Long post (for when X Premium is active)
A small RAG pipeline got 75 of 200 answers marked wrong, and the fix depends on which half you are looking at. Corrected, 67 were wrong: 33 never had the answer in the context and 34 had it right there.

The pipeline is BM25 and an embedding model fused, a reranker on top, and a 1.5B model reading the top two chunks (615 tokens). An AI model read every flagged answer and found that 12 of the 75 were right and 4 of the passed answers were wrong.

→ The answer was in the context for 81.0% of questions
→ With it there, the reader was right 75.3% of the time, and 7.9% without it
→ Retrieval misses: mostly the right article, the wrong paragraph (24 of 35 flagged)
→ Generation misses: mostly a neighbouring fact from the right chunk (25 of 40 flagged)

Giving the reader only the gold chunk fixed 5 of the 30 genuine generation misses, so extra chunks are a small part of the cause.

One AI reader labelled all of this in a single pass, so a few judgement calls could shift the split; before you tune anything, label 50 of your own failures and ask whether the answer was in the context.

## X Article
Title: Retrieval or Generation? Label 50 Failures
Host post: When your RAG answer is wrong, do you know whether the answer was ever in the context?
In mine, 33 of 67 wrong answers never had it and 34 did. Here is how to run the same check on your own failures.

## Follow-ups
1. (+7 days) The objection I get is that extra chunks distract the reader. With only the gold chunk in the prompt, 5 of 30 genuine generation misses came out right and 25 stayed wrong.
2. (+14 days) Rule for RAG debugging: for each wrong answer, ask whether the answer was in the retrieved context, then whether the reader gets it right with only the gold chunk. My 67 split 33 to 34.

## Substack Note
A small RAG pipeline answered 200 SQuAD questions, and the grader marked 75 of them wrong. Then Claude, an AI model, read every flagged answer in one pass with no second reader, and 12 of the 75 were right: "6" for "six", "William Hanna and Joseph Barbera" for "Hanna-Barbera". Four answers the grader passed were wrong.

Corrected, 67 answers were wrong. 33 were retrieval misses, where the answer never reached the model, and 34 were generation misses, where it did. Neither "fix retrieval" nor "buy a better model" was the obvious first move.

By those labels, 24 of the 35 flagged retrieval misses were the right article and the wrong paragraph. In a side test with only the gold chunk, 25 of the 30 genuine generation misses were still wrong, so distractor chunks were not the main cause. Every label is published with the code.

<BLOG_URL>
