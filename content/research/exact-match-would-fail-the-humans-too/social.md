## Card
Hero "18.0% of right answers failed" on a 1200x675 PNG, with a split comparison under it: false failures 18.0% / 5.6% / 11.9% against wrong answers passed 0 / 74 / 37 of 100, for exact match / token F1 at 0.5 / cosine at 0.90. Palette #30302E / #FAF9F5, #D97757 on the 74. No title text. Reuse public/images/blog/exact-match-vs-wrong-answers.svg, which draws the same pairs.

## Launch thread
If your eval uses exact match, it fails 18% of correct answers. Switch to token F1 at 0.5 and it passes 74 of 100 wrong ones. I scored SQuAD's crowdworkers against each other, then wrote 100 near-miss wrong answers to see what gets through.

[image: the card]
---
Exact match marked 18.0% of correct human answers wrong (95% interval 16.3 to 20.0). With one reference instead of two or three, it was 32.7%.
---
I read 50 of those failures. 43 were the same answer with words added or dropped, like "Fowler" against "Bennie Fowler". Only 4 were real disagreements. The metric punishes length, not wrongness.
---
Softer metrics fail fewer right answers and pass more wrong ones. Token F1 at 0.5 failed 5.6% and passed 74 of 100 wrong answers. Embedding cosine at 0.90 failed 11.9% and passed 37.
---
No threshold got under 10% on both. Pick the metric by the failure you can least afford, then read 50 of its disagreements.

## Link reply
The full comparison, the 100 hand-written wrong answers and the threshold sweep: <BLOG_URL> and the code at https://github.com/0xadityaa/Portfolio/tree/main/content/research/exact-match-would-fail-the-humans-too

## Long post (for when X Premium is active)
Exact match marks 18% of correct human answers wrong, so if your eval grades against a reference string, part of your accuracy gap is the metric. I scored 34,723 SQuAD human answers against each other.

With one reference instead of two or three, exact match failed 32.7%. Softer metrics fix that and let wrong answers through.

What I found:
→ of 50 exact-match failures I read, 43 were extra or missing words and 4 were real disagreements
→ token F1 at 0.5 failed 5.6% of correct answers and passed 74 of my 100 hand-written wrong answers
→ embedding cosine at 0.90 failed 11.9% and passed 37
→ no threshold got under 10% on both

I wrote the 100 wrong answers myself, close to the truth, so a real model's mistakes may sit nearer or further. Write down which wrong answer your metric passes, then read 50 of its disagreements.

## X Article
Title: Exact Match Fails Right Answers, F1 Passes Wrong
Host post: If your eval grades against a reference string, the metric decides which kind of wrong you accept.
I scored 34,723 human answers: exact match failed 18.0% of correct ones, and token F1 passed 74 of 100 wrong ones.

## Follow-ups
1. (+7 days) "Exact match is fine if every system takes the same penalty." It can be, and I did not test whether rankings survive. But 43 of the 50 failures I read were extra or missing words, so the penalty falls on verbose answers, not wrong ones.
2. (+14 days) The rule: if a wrong answer costs more than a missed right one, stay strict and accept the false failures. If failing right answers hurts, go softer and add separate checks for numbers, negation and order. The best single cosine threshold, 0.96, still failed 17.6%.

## Substack Note
If your eval grades answers against a reference string, the metric you picked is quietly choosing which kind of wrong you accept. I scored 34,723 SQuAD human answers against each other: exact match marked 18.0% of correct answers wrong, and 32.7% when each had a single reference.

I read 50 of those failures. 43 were the same answer with words added or dropped, and only 4 were real disagreements. Softer metrics fix that and let wrong answers through. Token F1 at 0.5 passed 74 of 100 near-miss wrong answers I wrote by hand, and embedding cosine at 0.90 passed 37. No threshold got under 10% on both.

I wrote the wrong answers myself, so a real model's mistakes may sit elsewhere. Read 50 of your metric's disagreements before you trust its accuracy number.

<BLOG_URL>
