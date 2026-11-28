## Thread
A small RAG pipeline got 75 of 200 answers marked wrong. 12 were right, and 4 marked right were wrong. Corrected, the 67 wrong split 33 retrieval misses to 34 generation misses. An AI model (Claude) did the relabelling, in one pass.

[image: /images/blog/rag-failures-split.svg]
---
Retrieval: the answer was in the 2 chunks for 81.0% of questions. With it, the reader was right 75.3% of the time. Without it, 7.9% (3 of 38).
---
By the AI labels, 24 of 35 flagged retrieval misses were the right article and the wrong paragraph. 6 questions had no anchor at all ("Where did these uprisings take place?"). In 11 of the 35, a retrieved chunk sat directly next to the gold chunk.
---
Generation: 25 of 40 flagged misses, the reader grabbed a neighbouring fact from the right chunk (AI label). Asked who knocked the ball out of Manning's hand, it named the player who had sacked Newton earlier in the same chunk.
---
Side test, gold chunk only: 5 of the 30 genuine generation misses came out right (F1 check, unread), 25 stayed wrong. Extra chunks explain little. The reader is the cause. Every label is published.

Full post: <BLOG_URL>
Code and data: https://github.com/0xadityaa/Portfolio/tree/main/content/research/is-it-retrieval-or-generation

## Singles
12 of the 75 answers my RAG grader marked wrong were right: "6" for "six", "William Hanna and Joseph Barbera" for "Hanna-Barbera". 4 it passed were wrong: "182 million tons" for 43 million. Fixing both moved the generation share of failures from 53% to 51%.
---
Asked what red algae have that green chloroplasts lack, a 1.5B reader named what green chloroplasts have. The right chunk was in front of it. 25 of the 40 flagged generation misses were this (AI labels): right chunk, wrong fact.
---
Side test: closed book, no context at all, a 1.5B model got 9.7% of the first 145 SQuAD questions right. With the answer missing from its 2 chunks, it got 7.9%. Retrieval that misses leaves the reader guessing.
---
When the answer was in the context, the reader said "not in the context" 1.2% of the time. When it wasn't, 15.8%. That is a weak signal to build an abstention rule on.
---
Going from 2 chunks to 4 would have put the gold chunk in the context for 20 of the 38 misses, for double the prompt. A perfect retriever lifts accuracy 12.8 points. A perfect reader, 18.5.

## Link post
After correcting the grader, a small RAG pipeline's 67 wrong answers split 33 retrieval misses to 34 generation misses.

Label 50 of your own failures before you tune anything.

<BLOG_URL>

[image: /images/blog/rag-failures-split.svg]

## Question
When your RAG pipeline gets a question wrong, do you check whether the answer was in the retrieved context, or do you start by changing the prompt?

## Substack Note
A small RAG pipeline answered 200 SQuAD questions and 75 came back marked wrong. Then an AI model (Claude) read the answers one by one, in a single pass with no second reader, and 12 of the 75 were right: "6" for "six", "William Hanna and Joseph Barbera" for "Hanna-Barbera". Four answers the grader passed were wrong.

Corrected, 67 answers were wrong. 33 were retrieval misses, where the answer never reached the model. 34 were generation misses, where it did. That is close to an even split, so neither "fix retrieval" nor "buy a better model" was the obvious first move.

By those labels, 24 of the 35 flagged retrieval misses were the right article and the wrong paragraph. And in a side test with only the gold chunk, 25 of the 30 genuine generation misses were still wrong, so distractor chunks weren't the main cause.

Every label is published with the code.

<BLOG_URL>
