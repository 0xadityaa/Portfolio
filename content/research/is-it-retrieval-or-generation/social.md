## Thread
A small RAG pipeline got 75 of 200 answers marked wrong. 12 of those were right. Read by hand, the 67 truly wrong split 33 retrieval misses to 34 generation misses. Qwen2.5-1.5B reading the top 2 chunks.

[image: /images/blog/rag-failures-split.svg]
---
Retrieval: the answer was in the 2 chunks for 81.0% of questions. With it, the reader was right 75.3% of the time. Without it, 7.9% (3 of 38).
---
24 of 35 retrieval misses were the right article and the wrong paragraph. 6 questions had no anchor at all ("Where did these uprisings take place?"). In 11 of the 35, a retrieved chunk sat directly next to the gold chunk.
---
Generation: 25 times the reader grabbed a neighbouring fact from the right chunk. Asked who knocked the ball out of Manning's hand, it named the player who sacked someone else a few lines later.
---
Gold chunk only, no distractors: 5 of the 30 generation misses came out right, 25 stayed wrong. The reader is the cause, not extra chunks. One AI model made every label in one pass, and they're published.

Full post: <BLOG_URL>
Code and data: https://github.com/0xadityaa/Portfolio/tree/main/content/research/is-it-retrieval-or-generation

## Singles
12 of the 75 answers my RAG grader marked wrong were right: "6" for "six", "William Hanna and Joseph Barbera" for "Hanna-Barbera". 4 it passed were wrong: "182 million tons" for 43 million. Fixing both moved the generation share of failures from 53% to 51%.
---
Asked what red algae have that green chloroplasts lack, a 1.5B reader named what green chloroplasts have. The right chunk was in front of it. 25 of 40 generation misses were this: right chunk, wrong fact.
---
Closed book, no context at all, a 1.5B model got 9.7% of SQuAD questions right. With the answer missing from its 2 chunks, it got 7.9%. Retrieval that misses leaves the reader guessing.
---
When the answer was in the context, the reader said "not in the context" 1.2% of the time. When it wasn't, 15.8%. That is a weak signal to build an abstention rule on.
---
Going from 2 chunks to 4 would have put the gold chunk in the context for 20 of the 38 misses, for double the prompt. A perfect retriever lifts accuracy 12.8 points. A perfect reader, 18.5.

## Link post
75 wrong answers from a small RAG pipeline: 12 were right, and the other 67 split 33 retrieval to 34 generation.

Label 50 of your own failures before you tune anything.

<BLOG_URL>

[image: /images/blog/rag-failures-split.svg]

## Question
When your RAG pipeline gets a question wrong, do you check whether the answer was in the retrieved context, or do you start by changing the prompt?

## Substack Note
A small RAG pipeline answered 200 SQuAD questions and 75 came back marked wrong. Then the answers got read one by one, and 12 of the 75 were right: "6" for "six", "William Hanna and Joseph Barbera" for "Hanna-Barbera". Four answers the grader passed were wrong, like "182 million tons" for 43 million.

Corrected, 67 answers were wrong. 33 were retrieval misses, where the answer never reached the model. 34 were generation misses, where it did. That is close to an even split, so neither "fix retrieval" nor "buy a better model" was the obvious first move.

Two details stuck. 24 of the 35 retrieval misses were the right article and the wrong paragraph. And when I gave the reader only the gold chunk, 25 of 30 generation misses were still wrong, so distractor chunks weren't the cause.

One AI model made the labels, in one pass, and every one is published with the code.

<BLOG_URL>
