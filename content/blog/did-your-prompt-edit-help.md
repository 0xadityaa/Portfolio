---
title: Did Your Prompt Edit Help?
socialTitle: >-
  A whitespace-only prompt edit gained 3 of 300 cases. My real edit gained 7 and
  broke 6
publishedAt: '2027-01-11T14:00:00Z'
summary: >-
  A whitespace-only prompt edit netted +3 cases of 300 (p = 0.38). Two actual
  edits netted +6 and +7. Calling a 2-point change takes about 1,000 cases.
tags:
  - ai
  - evals
  - prompting
---

A prompt edit that changed only whitespace netted +3 cases out of 300 (p = 0.38). The edit I meant, one sentence of category definitions, took accuracy from 67.0% to 69.3% on 300 news articles: seven more cases right, +7 net (p = 0.17). A persona edit netted +6 (p = 0.11).

The whitespace edit was a control, the same prompt with doubled spaces and a trailing newline, a change no reader would notice. At 300 cases I can't tell either real edit from it, and under the total the definitions edit fixed 13 cases and broke 6. Five of the 6 it broke were ordinary World stories (Iraq, Lebanon, Israel, Afghanistan, a coup crackdown) that the model now filed under Business, and if your eval reports one accuracy number, those 6 are invisible.

**A 2-point prompt edit is a handful of cases moving each way. A whitespace-only edit scored +3 at p = 0.38, so 300 cases can't separate the edits from a no-op, and calling a 2-point change takes about 1,000. Diff the suite case by case: the broken list is what the average hides.**

This is a sequel to [Is Your Eval Too Small?](/blog/your-eval-set-is-too-small-to-tell), which simulated a noisy 3-point gain. This time I used real outputs and counted the flips.

## The short version

- An edit that changed only whitespace flipped 5 of 300 cases and netted +3 (4 fixed, 1 broken, McNemar p = 0.38). The definitions edit netted +7 (13 fixed, 6 broken, p = 0.17) and a persona +6 (8 fixed, 2 broken, p = 0.11). None clears 0.05.
- Definitions took Qwen2.5-0.5B from 67.0% to 69.3% on 300 AG News articles, persona to 69.0%. Only 2 cases flipped under both, so two similar scores were two different sets of cases.
- A stub prompt lost 17.7 points, 6 fixed against 59 broken, and 100 cases are enough to catch that (98%).
- With these flips, a 300-case test detects the definitions and persona edits 28% and 37% of the time. About 1,000 cases gets 80% and 93%.

## How did I count the flips?

I ran [Qwen2.5-0.5B-Instruct](https://huggingface.co/Qwen/Qwen2.5-0.5B-Instruct) on CPU, 4 threads, on [AG News](https://huggingface.co/datasets/fancyzhx/ag_news): a headline and blurb, four labels (World, Sports, Business, Technology). I took 300 test articles, 75 per label, cut to 300 characters. As in [Is Few-Shot Worth the Tokens?](/blog/is-few-shot-worth-the-tokens), nothing is generated. At the answer position I read the logits of the four label words and take the highest. Zero examples, the model's own chat template, and a baseline instruction at 67.0%, neither ceiling nor floor.

The machine was shared, so I logged the load ([`load.log`](https://github.com/0xadityaa/Portfolio/blob/main/content/research/did-your-prompt-edit-help/load.log)); the run took 15 minutes.

I wrote down three edits before scoring ([`EXPECTATION.txt`](https://github.com/0xadityaa/Portfolio/blob/main/content/research/did-your-prompt-edit-help/EXPECTATION.txt)) so I couldn't pick winners afterwards: add a one-line definition per category, prefix a news-editor persona, and cut the instruction to a stub. I added a control, the baseline text with doubled spaces and a trailing newline. All prompts are in [`run.py`](https://github.com/0xadityaa/Portfolio/blob/main/content/research/did-your-prompt-edit-help/run.py).

Every arm scores the same articles, so each article gets a verdict under each prompt. Call a case **fixed** if the baseline got it wrong and the edit gets it right, and **broken** the other way round. Results from [`output.txt`](https://github.com/0xadityaa/Portfolio/blob/main/content/research/did-your-prompt-edit-help/output.txt):

| Edit | Accuracy | Fixed | Broken | Net | Flips | McNemar p |
| --- | --- | --- | --- | --- | --- | --- |
| Baseline | 67.0% | | | | | |
| Definitions | 69.3% | 13 | 6 | +7 | 6.3% | 0.17 |
| Persona | 69.0% | 8 | 2 | +6 | 3.3% | 0.11 |
| Whitespace only | 68.0% | 4 | 1 | +3 | 1.7% | 0.38 |
| Stub prompt | 49.3% | 6 | 59 | -53 | 21.7% | below 0.001 |

I tested four arms against one baseline with no correction for multiple comparisons. A Bonferroni cutoff would be 0.0125, and only the stub clears it.

[McNemar's test](https://en.wikipedia.org/wiki/McNemar%27s_test) ignores the cases both prompts got right or both got wrong. It asks whether fixed and broken split evenly, an exact binomial test on the flips. With $$b$$ broken and $$c$$ fixed, the statistic is:

$$
z = \frac{c - b}{\sqrt{b + c}}
$$

Quinn McNemar [published it in 1947](https://doi.org/10.1007/BF02295996). For definitions, $$z = 7 / \sqrt{19} = 1.6$$. You need about 2 to call it. (The p-values in the table use the exact binomial, not this form.)

![Cases fixed and broken against the baseline prompt on 300 articles. Adding definitions fixed 13 and broke 6, net plus 7. Adding a persona fixed 8 and broke 2. Extra whitespace fixed 4 and broke 1. Cutting the prompt to a stub fixed 6 and broke 59.](/images/blog/prompt-edit-flips.svg "Fixed and broken cases per edit against the baseline, 300 AG News articles, Qwen2.5-0.5B-Instruct. From [`output.txt`](https://github.com/0xadityaa/Portfolio/blob/main/content/research/did-your-prompt-edit-help/output.txt), drawn by [`make_figures.py`](https://github.com/0xadityaa/Portfolio/blob/main/content/research/did-your-prompt-edit-help/make_figures.py).")

## What does a +2-point edit move?

Fewer than I expected. I had written down that edits would flip 10% to 20% of cases. They flipped 3% and 6%, so the net is a large share of the flips (37% for definitions, 60% for the persona). The trouble is that 19 flips can't separate 13 against 6 from a fair coin, and the bootstrap interval on the net runs from -0.3 to +5.3 points.

The flips follow class boundaries. The baseline over-calls Business: it gets 97% of Business articles right and only 32% of Technology. Definitions fix 11 Technology cases and break none. They also break 5 of 75 World articles, the Lebanon and Israel kind, and fix 1. A +2.3 average is Technology up 11, World down 4. [`flipcheck.py`](https://github.com/0xadityaa/Portfolio/blob/main/content/research/did-your-prompt-edit-help/flipcheck.py) prints it for any two versions, with every broken case. The output is in [`flipcheck.txt`](https://github.com/0xadityaa/Portfolio/blob/main/content/research/did-your-prompt-edit-help/flipcheck.txt).

The cases that flip are the ones the model was barely deciding. The median gap between the top two label logits is 0.40 on the 19 definition flips and 2.38 on the 281 that held. Picture coins balanced on their edges: any push tips some, and which ones depends on the push. Only 2 cases flipped under both definitions and the persona. Two edits with similar scores are two different test results.

## Can a change nobody can see flip cases?

Yes. The doubled spaces and trailing newline changed the model's answer on 7 articles and the correctness of 5. One article, a story about French Muslim leaders appealing for two journalists held in Iraq, was right under the baseline and wrong under the whitespace edit, the definitions and the stub prompt. The control scored +1.0 point and p = 0.38, against +2.3 at p = 0.17 and +2.0 at p = 0.11 for the two edits. At 300 cases the score doesn't separate a rewrite from a no-op.

This isn't sampling noise. I re-ran the baseline arm from scratch, and all 300 predictions matched ([`rerun-check.txt`](https://github.com/0xadityaa/Portfolio/blob/main/content/research/did-your-prompt-edit-help/rerun-check.txt)): fp32, batch size 1, one machine. The flips come from the text. In [Is Temperature Zero Deterministic?](/blog/is-temperature-zero-deterministic) the noise comes from batching and precision instead, and a regression suite on a hosted API has both sources. [Sclar et al.](https://arxiv.org/abs/2310.11324) report that formatting changes alone move accuracy by up to 76 points on LLaMA-2-13B (their abstract).

## What about the edit that actually hurt?

The stub prompt lost 17.7 points: 59 broken, 6 fixed, and the model now says Business for nearly everything it used to split correctly (24 World, 23 Technology and 12 Sports articles moved to Business). A 100-case test catches that 98% of the time. Big regressions are cheap to see and small changes are expensive.

## How many cases does it take?

Both counts scale with the number of cases $$N$$, so $$z$$ grows as $$\sqrt{N}$$. For 80% power at a two-sided 5% significance level, you need $$z$$ about 2.8, the sum of the normal quantiles 1.96 (for $$\alpha = 0.05$$) and 0.84 (for 80% power). Setting $$z = 2.8$$ gives:

$$
N \approx \frac{7.85 \times \text{flip rate}}{\text{net change}^2}
$$

Both rates are fractions of cases, and $$7.85 = (1.96 + 0.84)^2$$. This is the standard McNemar sample-size formula with a small net-squared term dropped (keeping it gives 911 for definitions). For definitions (6.3% flips, +2.3 net) that is 914 cases. For the persona, 655.

I checked it by simulation. I resampled the 300 cases up to each size, kept the measured share of fixed, broken and unchanged cases, and counted how often the exact test rejected ([`analyze.py`](https://github.com/0xadityaa/Portfolio/blob/main/content/research/did-your-prompt-edit-help/analyze.py)). At 300 cases the test calls definitions real 28% of the time, even if the measured effect is the true one. At 1,000 it's 80%.

![Chance that a McNemar test calls an edit real against the number of test cases. Definitions reach 80 percent at about 1,000 cases and 28 percent at 300. The persona reaches 93 percent at 1,000. The stub prompt is caught 98 percent of the time at 100.](/images/blog/prompt-edit-power.svg "Share of 4,000 resampled test sets per size where exact McNemar rejects at 5%, using each edit's measured fixed and broken rates. From [`output.txt`](https://github.com/0xadityaa/Portfolio/blob/main/content/research/did-your-prompt-edit-help/output.txt).")

With only 19 flips behind the curve, trust the shape more than the points. The planning table uses the formula directly:

| Net change | 5% flips | 10% flips | 20% flips |
| --- | --- | --- | --- |
| 1 point | 3,925 | 7,850 | 15,700 |
| 2 points | 982 | 1,963 | 3,925 |
| 3 points | 437 | 873 | 1,745 |
| 5 points | 157 | 314 | 628 |

Halve the gain and you need four times the cases, the same scaling as in [Is Your Eval Too Small?](/blog/your-eval-set-is-too-small-to-tell). The difference is that the flip rate, not the whole suite, now sits in the numerator, because pairing removes every case both prompts agree on. In 100-case resamples, definitions showed a positive net 76% of the time (zero 11%, negative 13%) but reached p below 0.05 in only 6%, about one time in sixteen.

## Where I'd stop trusting this post

**One 0.5B model, one task.** A bigger model may flip fewer cases or more. [Miller](https://arxiv.org/abs/2411.00640) works the error-bar maths for frontier models on standard benchmarks, which I didn't.

**Three edits I picked, one control, and a stub that is a strawman.** I declared them first, but they are my guesses at what people try. The control is one no-op, and another might score -3. With no multiple-comparison correction, none of the three small edits would survive one.

**Plug-in power rests on few flips.** The curve treats 13 against 6 as truth, and the bootstrap interval says the real net could be zero. The planning table is the safer read.

**Logit scoring is not generation.** I can't see formatting failures, refusals or rambling. And real suite cases aren't independent: ten questions from one document flip together.

## The takeaway

Diff every prompt change case by case before you look at the average, and read the broken list. Then size the call: cases needed is about 8 times the flip rate divided by the net change squared. At a few percent of flips and a 2-point change, that is 650 to 1,000 cases. Under that, ship the edit for a reason you can name, not for a score. A regression over 10 points needs only 100.

If someone shows me a 300-case suite that reliably calls a 2-point prompt change on a model this size, I'll happily eat my words. Until then I'm reading the flips.
