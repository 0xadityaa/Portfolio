---
title: Is Exact Match Lying?
socialTitle: 'If your eval uses exact match, it fails 18% of correct answers'
publishedAt: '2026-12-11T14:00:00Z'
summary: >-
  Exact match fails 18% of correct human answers. Token F1 at 0.5 fixes most of
  that, then passes 74 of 100 hand-written near-miss wrong answers.
tags:
  - ai
  - evals
  - nlp
devto_url: >-
  https://dev.to/0xadityaa/if-your-eval-uses-exact-match-it-fails-18-of-correct-answers-242h
crosspost_issue: 'https://github.com/0xadityaa/Portfolio/issues/192'
---

Take a person who answered a question correctly and grade them with exact match. **18% of the time, the metric marks them wrong.** I scored people against other people to find that out.

Softer metrics fix that and let wrong answers through: 74 of the 100 wrong answers I wrote by hand passed token F1 at 0.5.

If your eval grades answers against a reference string, whether it's QA, RAG or extraction, the metric you picked is quietly choosing which kind of wrong you accept.

**How you score against a reference decides what "accuracy" means. Exact match fails one correct answer in five. The softer metrics that fix it wave through wrong answers that look right, so pick the metric by the failure you can least afford.**

[SQuAD](https://arxiv.org/abs/1606.05250) is a reading-comprehension set where crowdworkers answered each question from the same Wikipedia paragraph. Every question in the [v1.1 dev set](https://rajpurkar.github.io/SQuAD-explorer/) has at least two of those answers, usually three. So I let one human play the model: its answer is the prediction, and the others are the reference. I ran that for all 34,723 answers. The code and raw output are [in the repo](https://github.com/0xadityaa/blogs/tree/main/content/research/exact-match-would-fail-the-humans-too).

## The short version

- Exact match marked 18.0% of correct human answers wrong (95% interval 16.3 to 20.0). With one reference instead of two or three, it was 32.7%.
- Token F1 at 0.5 failed 5.6% of them, and passed 74 of my 100 hand-written wrong answers.
- Embedding cosine at 0.90 failed 11.9% and passed 37 of 100. I found no threshold under 10% on both.
- Of 50 exact-match failures I read by hand, 43 were extra or missing words. Only 4 were real disagreements.

## What did I score, and with what?

Three metrics, each keeping the best match across references. Exact match uses the [official v1.1 script's](https://github.com/allenai/bi-att-flow/blob/master/squad/evaluate-v1.1.py) normalising: lowercase, strip punctuation and articles, then compare strings. Token F1 is word overlap, from the same script. Cosine is the angle between embeddings of the two answer strings from [bge-small-en-v1.5](https://huggingface.co/BAAI/bge-small-en-v1.5), run on CPU. The scoring lives in [`run.py`](https://github.com/0xadityaa/blogs/blob/main/content/research/exact-match-would-fail-the-humans-too/run.py), and the tables and intervals come from [`analyze.py`](https://github.com/0xadityaa/blogs/blob/main/content/research/exact-match-would-fail-the-humans-too/analyze.py).

Before trusting any of it, I checked my scorer against the paper. The paper has humans at 80.3 exact match and 90.5 F1 on the v1.0 dev set. The same protocol on v1.1 gives 81.7 and 91.2, close enough for me to believe the scorer.

## Why does exact match fail so many right answers?

Because it punishes length, not wrongness. Token F1 fails 5.6% of correct answers at a 0.5 threshold and 13.4% at 0.8. Cosine fails 5.8% at 0.80, 11.9% at 0.90 and 16.3% at 0.95. Exact match fails 18.0%.

To see what's inside that 18%, I picked 50 exact-match failures at random, one per question, and read them ([the sample](https://github.com/0xadityaa/blogs/blob/main/content/research/exact-match-would-fail-the-humans-too/results/handcheck_sample.json), [my labels](https://github.com/0xadityaa/blogs/blob/main/content/research/exact-match-would-fail-the-humans-too/handcheck.json)). Of those, 43 were the same answer with words added or dropped: "Fowler" against "Bennie Fowler", "1529" against "October 1529", "80 million adherents" against "80 million". One was formatting, two were different spans that both answer the question, and only four were real disagreements, such as a generic "PVR" where the references say the brand, "Sky+". The SQuAD paper says [the same](https://arxiv.org/abs/1606.05250): mismatches come mostly from non-essential phrases.

Four in 50 is 8%, with a wide interval (3 to 19%). That's roughly 1.4% of all answers. The other 16 points or so are the metric.

It gets worse, because most eval sets have one reference, not two or three. Score a person against one other person, and exact match fails **32.7%**.

## So just use a softer metric?

It swaps one error for another. To price the swap, I wrote 100 wrong answers into [`adversarial.jsonl`](https://github.com/0xadityaa/blogs/blob/main/content/research/exact-match-would-fail-the-humans-too/adversarial.jsonl): ten each of wrong year, wrong number, negation, wrong qualifier ("ionic bond" for "covalent bond"), same-type entity ("Lyon" for "Paris"), wrong unit, flipped direction, near name ("Henry VII" for "Henry VIII"), reversed roles, and one wrong detail inside a long answer.

I wrote them to sit close to the truth, on purpose, which favours my thesis. As a contrast, I paired every question with a random answer from another article, and nothing passed, on any metric (0.0%). Softness only hurts on near misses.

![Paired bars for five scoring rules: share of correct human answers failed, and of 100 hand-written wrong answers passed. Exact match 18% and 0; F1 at 0.5 5.6% and 74; F1 at 0.8 13.4% and 23; cosine at 0.90 11.9% and 37; cosine at 0.95 16.3% and 17.](/images/blog/exact-match-vs-wrong-answers.svg "34,723 human answers (leave-one-out) and 100 hand-written near-miss wrong answers, bge-small-en-v1.5 for cosine. Numbers from [`analysis.txt`](https://github.com/0xadityaa/blogs/blob/main/content/research/exact-match-would-fail-the-humans-too/results/analysis.txt).")

Exact match let through none of the 100. F1 at 0.5 let through 74, and 23 at 0.8. Cosine let through 69 at 0.80, 37 at 0.90 and 17 at 0.95. By type, out of 10 each:

| Wrong answer type | Exact match | F1 at 0.8 | Cosine at 0.90 |
| --- | --- | --- | --- |
| Reversed roles | 0 | 10 | 10 |
| Wrong detail in a long answer | 0 | 7 | 7 |
| Wrong unit | 0 | 0 | 9 |
| Negation | 0 | 4 | 5 |
| Flipped direction | 0 | 2 | 2 |
| Wrong number | 0 | 0 | 2 |
| Wrong qualifier | 0 | 0 | 1 |
| Near name | 0 | 0 | 1 |
| Wrong year | 0 | 0 | 0 |
| Same-type entity | 0 | 0 | 0 |

Each metric is blind somewhere different. "Caesar stabbed Brutus" scores 1.0 F1 against "Brutus stabbed Caesar", because F1 counts words, not order. Embeddings treat "828 metres" and "828 feet" as near twins: 9 of 10 unit swaps got through. Both metrics rejected "Lyon" for "Paris" every time. The full output is in [`analysis.txt`](https://github.com/0xadityaa/blogs/blob/main/content/research/exact-match-would-fail-the-humans-too/results/analysis.txt).

So is there a setting that dodges both problems?

## Is there a threshold that works?

No. Think of a smoke alarm: the sensitive one screams at toast, the dull one sleeps through the fire. I swept both metrics. The best single cosine threshold, the one that minimises the worse of the two error rates, is 0.96. It fails 17.6% of correct answers and lets 14% of wrong ones through. F1 at 0.9 lands in the same place (17.0% and 14%). No setting got under 10% on both.

![Scatter of correct answers failed against wrong answers passed across thresholds. Cosine and F1 both fall from the top left to the bottom right; nothing reaches the corner under 10% on both axes.](/images/blog/exact-match-threshold-sweep.svg "Cosine thresholds 0.80 to 0.98 and F1 thresholds 0.1 to 1.0, same data as above. Sweeps are in [`analysis.txt`](https://github.com/0xadityaa/blogs/blob/main/content/research/exact-match-would-fail-the-humans-too/results/analysis.txt).")

Cosine isn't clueless. A random correct human answer scores above a random wrong one 89.7% of the time (87.0% for F1). The two distributions overlap, so any cut-off gives something up.

Others got here first. The authors of [Tomayto, Tomahto](https://arxiv.org/abs/2202.07654) published over 23,000 human judgments on SQuAD and say, in the abstract, that token-level measures underestimate system performance and that F1 gives a false impression of graduality. [BERTScore](https://arxiv.org/abs/1904.09675) claims, in its abstract, to be more robust than older metrics on adversarial paraphrases. I didn't run it.

## Where I'd stop trusting this post

- **A strict metric with a steady bias can be fine.** Exact match is free, reproducible and needs no model, and if every system takes the same penalty, the ranking can survive. The SQuAD paper reports both metrics for every system it ranks. Model judges cost more, which [a 2024 paper on cheap answer-equivalence](https://arxiv.org/abs/2402.11161) calls out in its abstract. I didn't test whether rankings survive.
- **I wrote the wrong answers myself.** 100 items from one writer, close to the truth, give an interval of about nine points either way, the [same sampling problem](/blog/your-eval-set-is-too-small-to-tell) as any small eval. A real model's mistakes may sit nearer the truth, or nearer nonsense.
- **Reference counts differ.** The human rates use up to five references per question and my wrong answers use one. With one reference each, failure rates on right answers rise: exact match 32.7%, F1 at 0.5 12.4%, cosine at 0.90 24.0%. The trade gets worse, not better. I didn't redo the threshold sweep that way.
- **One embedding model, bare strings, one reader.** I embedded answers alone, with no question, and the [bge-small model card](https://huggingface.co/BAAI/bge-small-en-v1.5) says its scores mostly fall between 0.6 and 1, so the cosine numbers depend on that model's habits. The hand-check is my call on 50 items: 4 of 50 is a rough size.

## The takeaway

Before you trust an accuracy number, write down which wrong answer it would pass and which right one it would fail. Then read 50 of its disagreements. If a wrong answer costs more than a missed right one (money, units, medicine), stay strict and accept the false failures. If failing right answers is what hurts, go softer, and add separate checks for numbers, negation and order.

If someone shows me a test on real model outputs where exact match and F1 rank systems the way human judges do, I'll change this advice. Until then, read the disagreements.
