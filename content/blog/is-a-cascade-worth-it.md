---
title: Is a Cascade Worth It?
socialTitle: >-
  A small model in front of a big one saved 4% of compute and cost 3.6 accuracy
  points
publishedAt: '2027-01-06T14:00:00Z'
summary: >-
  A 0.5B-first cascade on 112 trivia questions saved at most 4% of compute for a
  3.6-point loss, and its confidence picked no better than chance.
tags:
  - ai
  - llm
  - cost
---

Qwen2.5-0.5B costs 29% of a Qwen2.5-1.5B call before it says a word, so a cascade that asks the small model first only costs less than always calling the 1.5B if it escalates fewer than 71% of questions. I replayed one on 112 trivia questions, with the 1.5B taking over when the 0.5B isn't sure. At a confidence threshold of 0.1 it saved 10% of the compute and lost 5.4 points of accuracy. Sending each question straight to one model or the other, no cascade at all, was 3.2 points ahead at the same compute.

This is the thing I said I'd measure next at the end of [Does It Know It's Wrong?](/blog/does-it-know-its-wrong), where the 0.5B's confidence looked useful on its own. A cheap model that can hand hard questions upward is the pitch for every cascade, including the one in [Is the Cheap Model Cheaper?](/blog/the-cheap-model-is-not-always-cheaper), which assumed the check was reliable. Here the check is a real number from a real model. If you run a small model in front of a big one, this is the bill you're signing up for.

**On this pair, a cascade that escalates on the 0.5B's confidence did no better than escalating at random, and the best one that cost less than always calling the 1.5B saved 4% of the compute and scored 3.6 points lower. The 0.5B's low confidence marks questions that are hard for the 1.5B too.**

## The short version

- The 0.5B call costs 28.9% of a 1.5B call here, so a cascade only costs less than always-1.5B if it escalates fewer than 71% of questions.
- The best confidence cascade under that line scored 23.2% against the 1.5B's 26.8% and saved 4% of the compute, a best case picked on the same questions.
- At every escalation rate from 20% to 90%, confidence differed from random escalation by between -1.4 and +1.3 points, and every interval crossed zero. An answer-length router was no different.
- A perfect router would reach 29.5% at 0.46 of the cost, so the cascade idea isn't the problem. The 0.5B's signal is.

## How I replayed it

No model ran for this post. The [calibration post](/blog/does-it-know-its-wrong) already has both models' answers to the same 112 closed-book [TriviaQA](https://arxiv.org/abs/1705.03551) questions, each answer's token probabilities, and my hand-corrected grades ([`overrides.json`](https://github.com/0xadityaa/Portfolio/blob/main/content/research/does-it-know-its-wrong/results/overrides.json) holds the corrections). A cascade is then bookkeeping: for each question, take the 0.5B's answer if its confidence clears a threshold, otherwise take the 1.5B's. [`cascade.py`](https://github.com/0xadityaa/Portfolio/blob/main/content/research/is-a-cascade-worth-it/cascade.py) does that for every threshold, and [`pairs.csv`](https://github.com/0xadityaa/Portfolio/blob/main/content/research/is-a-cascade-worth-it/results/pairs.csv) lists the 112 rows it used.

The confidence is the probability of the whole answer, the product of its token probabilities. The cost is compute, because there's no API price for a local pair and I won't invent one. For each call I count about two flops per parameter per token: the model body over every prompt and generated token, plus the output layer over every generated token.

$$\text{flops} = 2\,\bigl(N_{\text{body}}\,(P + G) + N_{\text{head}}\,G\bigr)$$

Here $$P$$ is the prompt length (51 tokens on average) and $$G$$ the answer length. The parameter counts come from the model configs and match the cards for the [0.5B](https://huggingface.co/Qwen/Qwen2.5-0.5B-Instruct) (0.36B non-embedding) and the [1.5B](https://huggingface.co/Qwen/Qwen2.5-1.5B-Instruct) (1.31B). I ignore attention over a 60-token context and padding. Everything below is relative to always calling the 1.5B, which costs 1.00. Intervals are 2,000 bootstrap resamples over questions.

## What does the 0.5B cost before it answers?

29% of a 1.5B call, every time. A cascade runs the small model on every question and the big one on the escalated share $$e$$, so with $$c_s$$ the small model's share of a big call:

$$\text{compute} = c_s + e \qquad e < 1 - c_s = 1 - 0.289 = 71.1\%$$

The 0.5B is a receptionist who charges 29% of the doctor's fee to say "go on in". It pays for itself only if the doctor is skipped for more than 29% of patients. The 0.5B is confident (0.2 or higher) on only 23 of 112 questions, 21%, and it's right on 6 of them. Keeping 29% of questions means accepting answers the 0.5B itself was unsure of, so the router is stuck before accuracy even enters.

## Where does the cascade land?

Under the straight line. The line connects always-0.5B (11.6% right, compute 0.29) to always-1.5B (26.8% right, compute 1.00): send a random share of questions to each model and nothing else. Nearly every confidence cascade sits below it, though no gap is clearly more than noise.

![Accuracy against compute on 112 questions. The straight line from always-0.5B at 0.29 and 11.6 percent to always-1.5B at 1.00 and 26.8 percent sits above the 0.5B confidence cascade curve, and above a cascade that escalates on answer length. A perfect router reaches 29.5 percent at 0.46.](/images/blog/cascade-vs-split.svg "112 TriviaQA questions, Qwen2.5-0.5B then Qwen2.5-1.5B, hand-corrected grades, one point per distinct confidence value. Compute is relative to always-1.5B at 1.00. The cross is an oracle that escalates only where the 1.5B is right and the 0.5B isn't. Produced by [`make_figs.py`](https://github.com/0xadityaa/Portfolio/blob/main/content/research/is-a-cascade-worth-it/make_figs.py) from [`cascade.json`](https://github.com/0xadityaa/Portfolio/blob/main/content/research/is-a-cascade-worth-it/results/cascade.json).")

The rows below are the sweep, with the full output in [`cascade.txt`](https://github.com/0xadityaa/Portfolio/blob/main/content/research/is-a-cascade-worth-it/results/cascade.txt).

| 0.5B confidence below | Escalated | Compute | Accuracy (95% interval) | Against straight line |
| --- | --- | --- | --- | --- |
| never (always 0.5B) | 0% | 0.29 | 11.6% (5.4 to 17.9) | 0.0 |
| 0.01 | 26% | 0.56 | 15.2% (8.9 to 22.3) | -2.3 (-5.9 to +1.2) |
| 0.05 | 46% | 0.76 | 19.6% (12.5 to 27.7) | -1.9 (-6.4 to +2.2) |
| 0.1 | 61% | 0.90 | 21.4% (14.3 to 29.5) | -3.2 (-7.9 to +1.5) |
| 0.2 | 80% | 1.08 | 22.3% (14.3 to 30.4) | -4.5 (-8.9 to 0.0) |
| 0.3 | 88% | 1.16 | 24.1% (16.1 to 32.1) | -2.7 (-6.2 to 0.0) |
| 0.5 | 96% | 1.24 | 25.0% (17.0 to 33.0) | -1.8 (-4.5 to 0.0) |
| always 1.5B | n/a | 1.00 | 26.8% (18.8 to 34.8) | n/a |

From a threshold of 0.2 up, the cascade costs more than always-1.5B and scores lower, so it's dominated outright. Below that, it saves compute by giving up accuracy at roughly the rate a random split would, a little faster on paper. Each gap is within noise on 112 questions, though most lean the same way, and I'd written down the opposite: a 1 to 4 point win over random escalation ([`EXPECTATION.txt`](https://github.com/0xadityaa/Portfolio/blob/main/content/research/is-a-cascade-worth-it/EXPECTATION.txt), written before the run).

## Does confidence pick better than chance?

Not that I can measure. Hold the escalation rate fixed, escalate the least confident share, and compare against escalating the same share at random. The gap runs from -1.4 to +1.3 points across eight rates, and each interval crosses zero.

The obvious rival is answer length, since the calibration post found the 0.5B's confidence adds -0.01 AUROC over shortness alone (-0.14 to 0.13). So the second router escalates when the 0.5B's answer is long, because its rambling answers are the wrong ones: all 10 of its answers that hit the 16-token cap were wrong. At a 60% escalation rate, confidence minus length is -1.8 points (-5.4 to +1.8). Confidence was no better than length, which needs no probabilities.

![Dot and whisker plot of accuracy gain over escalating at random at eight escalation rates from 20 to 90 percent, for the 0.5B confidence router and the answer-length router. Every interval spans zero.](/images/blog/routing-vs-chance.svg "Same 112 questions and hand-corrected grades. Each dot is the accuracy of the router minus the accuracy of escalating the same share at random, with ties split evenly; whiskers are 95% bootstrap intervals. Source: [`cascade.json`](https://github.com/0xadityaa/Portfolio/blob/main/content/research/is-a-cascade-worth-it/results/cascade.json).")

With the automatic grader from the calibration post instead of my corrections, the same comparison gives confidence minus length of -3.7 (-8.1 to 0.0) at 30% and -1.7 (-5.4 to +2.1) at 70%. That's the same story, and the 30% interval only just touches zero.

## Why doesn't low confidence mean "ask the big one"?

Because a question the 0.5B can't answer is often one the 1.5B can't answer either. Here is how the two models do within each band of the 0.5B's confidence.

| 0.5B confidence | Questions | 0.5B right | 1.5B right |
| --- | --- | --- | --- |
| under 0.01 | 29 | 0 | 4 |
| 0.01 to 0.05 | 22 | 1 | 6 |
| 0.05 to 0.1 | 17 | 2 | 4 |
| 0.1 to 0.2 | 21 | 4 | 5 |
| 0.2 to 0.5 | 18 | 4 | 7 |
| 0.5 or more | 5 | 2 | 4 |

The 1.5B is right on 4 of the 29 least-confident questions, 14%, against 27% overall, and 4 of 5 of the most confident. The 0.5B's confidence predicts whether the 1.5B is right with AUROC 0.64 (0.52 to 0.76). Among the 99 questions the 0.5B got wrong, 20 were rescued by the 1.5B, and the 0.5B's confidence ranks those rescues above the rest at 0.55 (0.41 to 0.70), a coin flip. The 0.5B's signal measures how hard a question is, and the difficulty is shared. Routing the hardest questions upward sends the 1.5B its worst inputs.

The cascade idea itself holds up. A router that knew which 20 questions the 1.5B would rescue would escalate 18% of questions, cost 0.46 and score 29.5%, ahead of the 1.5B alone, because the 0.5B is right on 3 questions the 1.5B misses. That router needs a signal the 0.5B's own probabilities don't carry.

## Where I'd stop trusting this post

**112 questions is the whole sample.** [Kadavath and colleagues](https://arxiv.org/abs/2207.05221) say in their abstract that larger models are well calibrated on multiple choice and true/false questions, and a bigger first tier could carry a routing signal this one doesn't. The intervals here run from a few points either side of zero, so a real gain of 2 or 3 points over random routing is not ruled out, only unseen. The reasoning in [Is Your Eval Too Small?](/blog/your-eval-set-is-too-small-to-tell) applies to every row above.

**One pair, one task, one signal.** The ratio between models sets the break-even. By the same arithmetic, a pair 10x apart in size has a small model costing about 10%, not 29%, and can escalate up to 90% before it loses (a calculation, not a run). Real cascades such as [FrugalGPT](https://arxiv.org/abs/2305.05176) report matching GPT-4 at much lower cost (per its abstract; I didn't test it) using a learned scorer, not raw token probabilities. I tried one signal.

**Compute isn't latency or price.** An escalated question waits for two models in a row, and I counted flops, not seconds or dollars. I made no dollar claim: that needs current prices for a named pair.

**The best points are picked in sample.** The 3.6-point loss is the best confidence cascade that costs less than always-1.5B, chosen on the same 112 questions, so it flatters the cascade. The best gap above the straight line anywhere on the curve was +0.7 points at a threshold of 0.0007.

## The takeaway

Before you build a cascade, measure the share of your traffic the small model answers confidently and correctly. If that share is below the small model's relative cost, the cascade loses to just calling the big model, whatever the router does. Then check the router against escalating at random, at the same rate.

If someone shows me a pair where the small model's confidence beats random routing by a clear margin on a few hundred graded questions, I'll update. I'd like to measure next whether a router that reads the question, rather than the small model's answer, fares any better.
