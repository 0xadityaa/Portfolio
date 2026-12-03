## Thread

I replayed a small-first cascade on 112 trivia questions. Qwen2.5-0.5B answers, Qwen2.5-1.5B steps in when the 0.5B's confidence is under 0.1.

Against always calling the 1.5B, it saved 10% of the compute and lost 5.4 points of accuracy. Not worth it. Why ↓

[image: /images/blog/cascade-vs-split.svg]
---
The 0.5B costs 28.9% of a 1.5B call before it says a word. So the cascade only costs less than always calling the 1.5B if it escalates under 71% of questions.

The 0.5B is confident (0.2 or more) on 21% of them.
---
Against escalating at random at the same rate, confidence is worth -1.4 to +1.3 points across eight rates, every interval crossing zero.

A router that just escalates long answers did as well. No probabilities needed.
---
Why: low confidence means a hard question, and hard for the 0.5B is hard for the 1.5B. It is right on 4 of the 29 least-confident questions, 14%, against 27% overall.

You are sending it its worst inputs.
---
A perfect router would score 29.5% at 0.46 of the cost, so the cascade idea holds. This signal doesn't. Test yours against random escalation before you build.

Full post: <BLOG_URL>
Code and data: https://github.com/0xadityaa/Portfolio/tree/main/content/research/is-a-cascade-worth-it

## Singles

28.9%. That is what a 0.5B call costs next to a 1.5B call on the same trivia question.

A small-first cascade has to skip the big model on more than 29% of questions just to break even. Mine skipped 21% confidently.
---
At a 0.1 confidence threshold, a 0.5B-then-1.5B cascade used 0.90 of the 1.5B's compute and scored 21.4% to its 26.8%.

Sending each question straight to one model, no cascade, got 24.6% at the same compute. That gap is within noise on 112 questions.
---
I expected the 0.5B's confidence to beat random escalation by 1 to 4 points. It was between -1.4 and +1.3, with every interval spanning zero on 112 questions.

Wrong, and written down before I ran it.
---
All 10 of the 0.5B's answers that ran to the 16-token cap were wrong. Confidence was no better than escalating long answers.

The cheaper signal tied the one that needed token probabilities.
---
The 1.5B rescued 20 of the 0.5B's 99 misses. The 0.5B's confidence ranked those rescues above the rest with AUROC 0.55, a coin flip.

Its confidence says when it is probably wrong. It tells you little about when the bigger model would be right.

## Link post

A 0.5B-first cascade saved at most 4% of compute at a 3.6-point loss versus always calling the 1.5B, a best case picked on the same questions. Its confidence picked no better than random. A perfect router would score 29.5% at 0.46 of the cost.

<BLOG_URL>

[image: /images/blog/cascade-vs-split.svg]

## Question

If you run a small model in front of a big one, what share of your traffic does the small model answer correctly, and have you compared your router with escalating at random?

## Substack Note

28.9% is what a Qwen2.5-0.5B call costs next to a 1.5B call on the same trivia question, in parameter-flops. That number decides whether a small-first cascade can ever pay: it has to skip the big model on more than 29% of questions before accuracy enters at all.

I replayed one on the calibration post's 112 questions. At a threshold of 0.1 it used 90% of the compute and lost 5.4 points. The best cascade that cost less than always calling the 1.5B scored 3.6 points lower, a best case picked on the same questions. Against escalating at random, the 0.5B's confidence was worth between -1.4 and +1.3 points, every interval crossing zero, and a router that escalates long answers did as well.

Low confidence marks hard questions, and hard for the small model is hard for the big one. A perfect router would reach 29.5% at 0.46 of the cost, so the idea is fine. This signal isn't.

<BLOG_URL>
