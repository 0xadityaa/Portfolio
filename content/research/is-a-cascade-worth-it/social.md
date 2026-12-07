## Card
Hero "28.9%" in clay (#D97757) with the line "a 0.5B call as a share of a 1.5B call" and underneath "break-even: escalate under 71%", on a #30302E background with #FAF9F5 text, 1200x675, no title text. Reuse the straight line and cascade curve from public/images/blog/cascade-vs-split.svg as a small inset.

## Launch thread
If you put a small model in front of a big one, the small model's own cost is the first bill: a 0.5B call is 28.9% of a 1.5B call, so the cascade only saves money if it escalates under 71% of questions. On 112 trivia questions, mine saved 4% at best and lost 3.6 points.

[image: the card]
---
The 0.5B is confident (0.2 or higher) on 21% of the questions and right on 6 of those 23. So the router is stuck before accuracy even enters, because keeping 29% of questions means accepting answers the small model was unsure of.
---
Against escalating at random at the same rate, the 0.5B's confidence was worth between -1.4 and +1.3 points at every rate from 20% to 90%, and every interval crossed zero. A router that escalates long answers did as well, and it needs no probabilities.
---
Low confidence marks hard questions, and hard for the 0.5B is hard for the 1.5B too: it is right on 4 of the 29 least-confident questions, 14%, against 27% overall. A perfect router would score 29.5% at 0.46 of the cost, so the idea holds and this signal does not.

## Link reply
The replay, the sweep and the router comparison on all 112 questions: <BLOG_URL> and https://github.com/0xadityaa/Portfolio/tree/main/content/research/is-a-cascade-worth-it

## Long post (for when X Premium is active)
A 0.5B model costs 28.9% of a 1.5B call before it says a word, so a small-first cascade only costs less than always calling the 1.5B if it escalates fewer than 71% of questions. I replayed one on 112 trivia questions.

At a confidence threshold of 0.1 it saved 10% of the compute and lost 5.4 points of accuracy. The best cascade that cost less than always-1.5B scored 23.2% against 26.8% and saved 4%.

→ The 0.5B is confident (0.2 or higher) on 21% of questions
→ Its confidence beats random escalation by -1.4 to +1.3 points, every interval crossing zero
→ An answer-length router did as well, with no probabilities
→ The 1.5B is right on 4 of the 29 least-confident questions, 14%, against 27% overall

Low confidence marks questions that are hard for both models, so you send the big model its worst inputs. A perfect router would reach 29.5% at 0.46 of the cost, so the idea is sound and the signal is the problem.

The best point on my curve was picked on the same 112 questions, which flatters the cascade; compare your own router with escalating at random at the same rate before you build.

## X Article
Title: What a Small-First Cascade Really Costs
Host post: If a small model answers first in your stack, you pay for it on every question before the big model is called.
In mine that was 28.9% of a big call, and its confidence picked no better than random. Here is the arithmetic and the sweep.

## Follow-ups
1. (+7 days) Is the router just a weak one? An answer-length router matched the 0.5B's confidence, and a perfect router would reach 29.5% at 0.46 of the cost. The signal is the problem, not the cascade idea.
2. (+14 days) Before you build a cascade, measure the share of traffic the small model answers confidently and correctly. If it is below the small model's relative cost (28.9% here), the big model alone wins.

## Substack Note
A Qwen2.5-0.5B call costs 28.9% of a 1.5B call on the same trivia question, in parameter-flops. That number decides whether a small-first cascade can ever pay: it has to skip the big model on more than 29% of questions before accuracy enters at all.

I replayed one on 112 questions. At a confidence threshold of 0.1 it used 90% of the compute and lost 5.4 points. The best cascade that cost less than always calling the 1.5B saved 4% and scored 3.6 points lower, a best case picked on the same questions. Against escalating at random, the 0.5B's confidence was worth between -1.4 and +1.3 points, every interval crossing zero, and a router that escalates long answers did as well.

Low confidence marks hard questions, and hard for the small model is hard for the big one. A perfect router would reach 29.5% at 0.46 of the cost, so the idea is fine. This signal isn't.

<BLOG_URL>
